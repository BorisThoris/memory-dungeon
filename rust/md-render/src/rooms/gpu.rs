//! Paints a room's draw list with wgpu. The list goes into an offscreen picture first, blended in sRGB-encoded values
//! as the TS game's 2D canvas blends them, then `present` lays the picture on the screen behind the board.
//!
//! Every pipeline is built in `new` and run once by `warm_up`; every texture is uploaded on the loading screen.
//! Nothing is created in play except the offscreen picture when the window changes size, and a larger instance buffer.

use super::ambient::CELL_SIZE;
use super::draw::*;
use super::life::RoomId;
use super::pack::{self, RoomArt, SharedArt, SheetLayout, Texels, COIN_CELL, SHARED_SIZE};
use crate::atlas::Image;
use bytemuck::{Pod, Zeroable};
use std::ops::Range;
use std::rc::Rc;

/// The most pixels the picture holds (`SCENE_CANVAS_PIXEL_BUDGET`); a larger screen shows it scaled up.
const PIXEL_BUDGET: f64 = 3_700_000.0;
/// The picture's format: not an sRGB one, so blending happens on the encoded values.
const PICTURE: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const MAX_FOGS: usize = 8;
/// Lightning's points: three channels of a bolt (65) and two branches (17 each) are 297.
const MAX_POINTS: usize = 512;

// `kind` in rooms.wgsl.
const BASE: u32 = 0;
const SHEET: u32 = 1;
const SHARED: u32 = 2;
const GLOW: u32 = 3;
const FOG: u32 = 4;
const STROKE: u32 = 5;
const PATH: u32 = 6;

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
struct Quad {
    center: [f32; 2],
    axes: [f32; 4],
    span: [f32; 4],
    color: [f32; 4],
    params: [f32; 4],
    kind: [u32; 2],
}

#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
struct FogUniform {
    bank_a: [f32; 4],
    bank_b: [f32; 4],
    strength: [f32; 4],
    band: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Globals {
    size: [f32; 2],
    linear_out: f32,
    pad: f32,
}

/// How the plate sits on the screen: covering it, drifting a little and turning with the pointer when alive
/// (`scenePlate.module.css`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PlateView {
    /// The screen in pixels.
    pub size: (u32, u32),
    /// Where the player looks, -1..1 each way; zero on a phone and under reduced motion.
    pub look: (f64, f64),
    /// How far the slow push in has got, 1 to 1.035.
    pub zoom: f64,
}

impl PlateView {
    /// The view after `alive_ms` of play; a room that is not alive does not drift.
    pub fn new(size: (u32, u32), look: (f64, f64), alive_ms: Option<f64>) -> PlateView {
        let zoom = alive_ms.map_or(1.0, |ms| {
            // Out over 48 s and back, easing at both ends (CSS `ease-in-out`, close enough as a cosine).
            1.0 + 0.035 * super::clock::breath(ms, 96_000.0)
        });
        PlateView { size, look, zoom }
    }

    /// The plate's left, top, width and height in the picture's pixels.
    fn plate(&self, (w, h): (u32, u32)) -> [f64; 4] {
        let (w, h) = (w as f64, h as f64);
        let pw = w.max(h * PLATE_ASPECT);
        let ph = pw / PLATE_ASPECT;
        // The CSS scales the plate after it is centred, so the push in runs toward the top left.
        let z = self.zoom;
        let left = w / 2.0 + pw / 2.0 - z * pw - z * self.look.0 * 0.006 * pw;
        let top = h / 2.0 + ph / 2.0 - z * ph - z * self.look.1 * 0.004 * ph;
        [left, top, z * pw, z * ph]
    }
}

struct RoomTextures {
    bind_group: wgpu::BindGroup,
    sheet_size: [f32; 2],
    base_size: [f32; 2],
    layout: SheetLayout,
}

struct Picture {
    view: wgpu::TextureView,
    size: (u32, u32),
    page: wgpu::BindGroup,
}

pub struct RoomRenderer {
    /// Over, lighter, screen.
    blends: [wgpu::RenderPipeline; 3],
    page: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    page_layout: wgpu::BindGroupLayout,
    clamped: wgpu::Sampler,
    tiled: wgpu::Sampler,
    globals: wgpu::Buffer,
    fogs: wgpu::Buffer,
    points: wgpu::Buffer,
    quads: wgpu::Buffer,
    quad_capacity: usize,
    shared: wgpu::TextureView,
    fog: wgpu::TextureView,
    /// One for each room in `RoomId::ALL`'s order; blank until its art is set.
    rooms: Vec<RoomTextures>,
    picture: Option<Picture>,
    linear_out: bool,
    surface_format: wgpu::TextureFormat,
}

/// The picture for a screen: its size, or less when that is past the budget.
fn picture_size((w, h): (u32, u32)) -> (u32, u32) {
    let (w, h) = (w.max(1) as f64, h.max(1) as f64);
    let scale = (PIXEL_BUDGET / (w * h)).sqrt().min(1.0);
    (((w * scale) as u32).max(1), ((h * scale) as u32).max(1))
}

fn room_index(room: RoomId) -> usize {
    RoomId::ALL.iter().position(|r| *r == room).unwrap()
}

fn upload(device: &wgpu::Device, queue: &wgpu::Queue, label: &str, levels: &[Image]) -> wgpu::TextureView {
    let extent = |i: &Image| wgpu::Extent3d { width: i.width, height: i.height, depth_or_array_layers: 1 };
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: extent(&levels[0]),
        mip_level_count: levels.len() as u32,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: PICTURE,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    for (level, image) in levels.iter().enumerate() {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &texture, mip_level: level as u32, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            &image.rgba,
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(image.width * 4), rows_per_image: Some(image.height) },
            extent(image),
        );
    }
    texture.create_view(&Default::default())
}

fn buffer(device: &wgpu::Device, label: &str, size: usize, usage: wgpu::BufferUsages) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor { label: Some(label), size: size as u64, usage: usage | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false })
}

fn uniform_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
        ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None },
        count: None,
    }
}

fn texture_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
        count: None,
    }
}

fn sampler_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry { binding, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None }
}

/// The blend of a canvas composite mode over premultiplied colours.
fn blend_state(blend: Blend) -> wgpu::BlendState {
    use wgpu::{BlendComponent, BlendFactor, BlendOperation};
    let add = |dst| BlendComponent { src_factor: BlendFactor::One, dst_factor: dst, operation: BlendOperation::Add };
    match blend {
        Blend::Over => wgpu::BlendState { color: add(BlendFactor::OneMinusSrcAlpha), alpha: add(BlendFactor::OneMinusSrcAlpha) },
        Blend::Lighter => wgpu::BlendState { color: add(BlendFactor::One), alpha: add(BlendFactor::One) },
        Blend::Screen => wgpu::BlendState { color: add(BlendFactor::OneMinusSrc), alpha: add(BlendFactor::OneMinusSrcAlpha) },
    }
}

/// A draw list as quads: what the GPU is handed for one frame.
#[derive(Default)]
struct Batches {
    quads: Vec<Quad>,
    fogs: Vec<FogUniform>,
    points: Vec<Point>,
    /// Quads drawn together: the room whose textures they need and how they blend.
    runs: Vec<(usize, Blend, Range<u32>)>,
}

impl RoomRenderer {
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue, surface_format: wgpu::TextureFormat) -> Self {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("rooms.wgsl"), source: wgpu::ShaderSource::Wgsl(include_str!("rooms.wgsl").into()) });
        let bind_layout = |label, entries: &[wgpu::BindGroupLayoutEntry]| device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: Some(label), entries });
        let layout = bind_layout(
            "room",
            &[uniform_entry(0), uniform_entry(1), uniform_entry(2), texture_entry(3), texture_entry(4), texture_entry(5), texture_entry(6), sampler_entry(7), sampler_entry(8)],
        );
        let page_layout = bind_layout("page", &[uniform_entry(0), texture_entry(1), sampler_entry(2)]);
        let attributes = wgpu::vertex_attr_array![0 => Float32x2, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4, 4 => Float32x4, 5 => Uint32x2];
        let quad_buffers = [Some(wgpu::VertexBufferLayout { array_stride: std::mem::size_of::<Quad>() as u64, step_mode: wgpu::VertexStepMode::Instance, attributes: &attributes })];
        let pipeline = |label: &str, bindings: &wgpu::BindGroupLayout, names: (&str, &str), strip: bool, format, blend| {
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: Some(label), bind_group_layouts: &[Some(bindings)], immediate_size: 0 });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState { module: &shader, entry_point: Some(names.0), compilation_options: Default::default(), buffers: if strip { &quad_buffers } else { &[] } },
                primitive: wgpu::PrimitiveState {
                    topology: if strip { wgpu::PrimitiveTopology::TriangleStrip } else { wgpu::PrimitiveTopology::TriangleList },
                    ..Default::default()
                },
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some(names.1),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState { format, blend, write_mask: wgpu::ColorWrites::ALL })],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let blends = [("room over", Blend::Over), ("room lighter", Blend::Lighter), ("room screen", Blend::Screen)]
            .map(|(label, blend)| pipeline(label, &layout, ("vs_room", "fs_room"), true, PICTURE, Some(blend_state(blend))));
        let page = pipeline("room page", &page_layout, ("vs_page", "fs_page"), false, surface_format, None);
        let sampler = |label, address, mipmap_filter| {
            device.create_sampler(&wgpu::SamplerDescriptor {
                label: Some(label),
                address_mode_u: address,
                address_mode_v: address,
                mag_filter: wgpu::FilterMode::Linear,
                min_filter: wgpu::FilterMode::Linear,
                mipmap_filter,
                ..Default::default()
            })
        };
        let blank = || upload(device, queue, "blank room", &[Image { width: 1, height: 1, rgba: vec![0; 4] }]);
        let uniform = wgpu::BufferUsages::UNIFORM;
        let mut renderer = RoomRenderer {
            blends,
            page,
            clamped: sampler("room", wgpu::AddressMode::ClampToEdge, wgpu::MipmapFilterMode::Linear),
            tiled: sampler("room fog", wgpu::AddressMode::Repeat, wgpu::MipmapFilterMode::Nearest),
            globals: buffer(device, "room globals", std::mem::size_of::<Globals>(), uniform),
            fogs: buffer(device, "room fogs", MAX_FOGS * std::mem::size_of::<FogUniform>(), uniform),
            points: buffer(device, "room lightning", MAX_POINTS * 8, uniform),
            quads: buffer(device, "room quads", 1024 * std::mem::size_of::<Quad>(), wgpu::BufferUsages::VERTEX),
            quad_capacity: 1024,
            shared: blank(),
            fog: blank(),
            rooms: Vec::new(),
            picture: None,
            linear_out: surface_format.is_srgb(),
            surface_format,
            layout,
            page_layout,
        };
        for _ in RoomId::ALL {
            let textures = renderer.textures(device, &blank(), &blank(), ([1.0; 2], [1.0; 2]), SheetLayout::default());
            renderer.rooms.push(textures);
        }
        renderer
    }

    fn textures(&self, device: &wgpu::Device, base: &wgpu::TextureView, sheet: &wgpu::TextureView, sizes: ([f32; 2], [f32; 2]), layout: SheetLayout) -> RoomTextures {
        let view = |binding, view| wgpu::BindGroupEntry { binding, resource: wgpu::BindingResource::TextureView(view) };
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("room"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: self.globals.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: self.fogs.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 2, resource: self.points.as_entire_binding() },
                view(3, base),
                view(4, sheet),
                view(5, &self.shared),
                view(6, &self.fog),
                wgpu::BindGroupEntry { binding: 7, resource: wgpu::BindingResource::Sampler(&self.clamped) },
                wgpu::BindGroupEntry { binding: 8, resource: wgpu::BindingResource::Sampler(&self.tiled) },
            ],
        });
        RoomTextures { bind_group, base_size: sizes.0, sheet_size: sizes.1, layout }
    }

    /// Uploads what every room shares. Call it before `set_room`: a room's bindings hold these textures.
    pub fn set_shared(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, art: &SharedArt) {
        self.shared = upload(device, queue, "room specks and coin", &art.sheet);
        self.fog = upload(device, queue, "room fog", std::slice::from_ref(&art.fog));
    }

    /// Uploads one room's painting and its sheet of lights.
    pub fn set_room(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, art: RoomArt) {
        let base = upload(device, queue, art.room.name(), &art.base);
        let sheet = upload(device, queue, art.room.name(), std::slice::from_ref(&art.sheet));
        let size = |i: &Image| [i.width as f32, i.height as f32];
        let textures = self.textures(device, &base, &sheet, (size(&art.base[0]), size(&art.sheet)), art.layout);
        self.rooms[room_index(art.room)] = textures;
    }

    /// Runs every pipeline once, with a draw of every kind, into small targets: on GL a program can still link at its
    /// first draw, and that must not be in play.
    pub fn warm_up(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("room warm-up"),
            size: wgpu::Extent3d { width: 8, height: 8, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: self.surface_format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let mut batches = Batches { fogs: vec![FogUniform { bank_a: [0.0, 0.0, 1.0, 1.0], bank_b: [0.0, 0.0, 1.0, 1.0], ..Default::default() }], points: vec![[0.0; 2]; 2], ..Default::default() };
        for blend in [Blend::Over, Blend::Lighter, Blend::Screen] {
            for kind in BASE..=PATH {
                let quad = Quad { center: [4.0; 2], axes: [4.0, 0.0, 0.0, 4.0], span: [0.0, 0.0, 1.0, 1.0], color: [1.0; 4], params: [0.5; 4], kind: [kind, if kind == PATH { 2 << 16 } else { 0 }] };
                batches.push(0, blend, quad);
            }
        }
        let mut encoder = device.create_command_encoder(&Default::default());
        self.encode(device, queue, &mut encoder, (8, 8), &batches);
        self.present(&mut encoder, &target.create_view(&Default::default()));
        queue.submit([encoder.finish()]);
        self.picture = None;
    }

    /// Paints a frame's draws into the picture, making the picture the screen's size first if that has changed.
    pub fn paint(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, draws: &[Draw], view: &PlateView) {
        let size = picture_size(view.size);
        let batches = self.batch(draws, view, size);
        self.encode(device, queue, encoder, size, &batches);
    }

    /// Makes the picture for a screen, so the first frame of play does not.
    pub fn prepare(&mut self, device: &wgpu::Device, screen: (u32, u32)) {
        self.make_picture(device, picture_size(screen));
    }

    fn make_picture(&mut self, device: &wgpu::Device, size: (u32, u32)) {
        if self.picture.as_ref().is_some_and(|p| p.size == size) {
            return;
        }
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("room picture"),
            size: wgpu::Extent3d { width: size.0, height: size.1, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: PICTURE,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let view = texture.create_view(&Default::default());
        let page = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("room page"),
            layout: &self.page_layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: self.globals.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&self.clamped) },
            ],
        });
        self.picture = Some(Picture { view, size, page });
    }

    fn encode(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, size: (u32, u32), batches: &Batches) {
        self.make_picture(device, size);
        if batches.quads.len() > self.quad_capacity {
            self.quad_capacity = batches.quads.len().next_power_of_two();
            self.quads = buffer(device, "room quads", self.quad_capacity * std::mem::size_of::<Quad>(), wgpu::BufferUsages::VERTEX);
        }
        let globals = Globals { size: [size.0 as f32, size.1 as f32], linear_out: if self.linear_out { 1.0 } else { 0.0 }, pad: 0.0 };
        queue.write_buffer(&self.globals, 0, bytemuck::bytes_of(&globals));
        queue.write_buffer(&self.quads, 0, bytemuck::cast_slice(&batches.quads));
        queue.write_buffer(&self.fogs, 0, bytemuck::cast_slice(&batches.fogs));
        // Two points to a vector, so the last one may need a partner.
        let mut points: Vec<[f32; 2]> = batches.points.iter().map(|p| [p[0] as f32, p[1] as f32]).collect();
        points.resize(points.len().next_multiple_of(2), [0.0; 2]);
        queue.write_buffer(&self.points, 0, bytemuck::cast_slice(&points));

        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("room"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &self.picture.as_ref().unwrap().view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
            })],
            ..Default::default()
        });
        pass.set_vertex_buffer(0, self.quads.slice(..));
        for (room, blend, range) in &batches.runs {
            pass.set_pipeline(&self.blends[*blend as usize]);
            pass.set_bind_group(0, &self.rooms[*room].bind_group, &[]);
            pass.draw(0..4, range.clone());
        }
    }

    /// Lays the picture on the screen, over whatever was there. The board is drawn after it, without clearing.
    pub fn present(&self, encoder: &mut wgpu::CommandEncoder, target: &wgpu::TextureView) {
        let Some(picture) = &self.picture else { return };
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("room page"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&self.page);
        pass.set_bind_group(0, &picture.page, &[]);
        pass.draw(0..3, 0..1);
    }

    fn batch(&self, draws: &[Draw], view: &PlateView, size: (u32, u32)) -> Batches {
        let mut out = Batches::default();
        let plate = view.plate(size);
        let at = |x: f64, y: f64| [plate[0] + x * plate[2], plate[1] + y * plate[3]];
        // Strokes that share their points (a bolt's halo and its core) share them on the GPU too.
        let mut paths: Vec<(Rc<[Point]>, u32)> = Vec::new();
        let mut room = 0;
        for draw in draws.iter().filter(|d| d.alpha() > ALPHA_FLOOR) {
            let alpha = draw.alpha().min(1.0) as f32;
            match draw {
                Draw::Image(d) => {
                    let Some((r, kind, span, texture, rect)) = self.place(d) else { continue };
                    if let Some(r) = r {
                        room = r;
                    }
                    let shift = (view.look.0 * d.depth * 0.0045, view.look.1 * d.depth * 0.003);
                    let (cx, cy) = rect.center();
                    let center = at(cx - shift.0, cy - shift.1);
                    let (w, h) = (rect.w * plate[2], rect.h * plate[3]);
                    let (hw, hh) = (w / 2.0 * d.scale_x, h / 2.0 * d.scale_y);
                    let (sin, cos) = d.rotate.sin_cos();
                    // Texels to a pixel decide how small a copy of the picture to read.
                    let texels = (span[2] as f64 * span[3] as f64 / (4.0 * hw * hh).abs().max(1e-6)).sqrt();
                    let lod = texels.log2().clamp(0.0, if kind == SHEET { 0.0 } else if kind == BASE { 3.0 } else { 6.0 });
                    let margin = 0.5 * lod.ceil().exp2() as f32;
                    let uv = [span[0] / texture[0], span[1] / texture[1], (span[0] + span[2]) / texture[0], (span[1] + span[3]) / texture[1]];
                    let quad = Quad {
                        center: center.map(|v| v as f32),
                        axes: [cos * hw, sin * hw, -sin * hh, cos * hh].map(|v| v as f32),
                        span: uv,
                        color: [d.brightness as f32, d.brightness as f32, d.brightness as f32, alpha],
                        params: [lod as f32, margin / texture[0], margin / texture[1], 0.0],
                        kind: [kind, 0],
                    };
                    out.push_seen(size, room, d.blend, quad);
                }
                Draw::Glow(d) => {
                    // The ellipse's own box, or the whole plate when its rim is not clear.
                    let (cx, cy, hw, hh) = if d.stops[2] > 0.0 { (0.5, 0.5, 0.5, 0.5) } else { (d.cx, d.cy, d.rx, d.ry) };
                    let span = [(cx - hw - d.cx) / d.rx, (cy - hh - d.cy) / d.ry, (cx + hw - d.cx) / d.rx, (cy + hh - d.cy) / d.ry];
                    let [r, g, b] = d.color.map(|c| c as f32 / 255.0);
                    let quad = Quad {
                        center: at(cx, cy).map(|v| v as f32),
                        axes: [(hw * plate[2]) as f32, 0.0, 0.0, (hh * plate[3]) as f32],
                        span: span.map(|v| v as f32),
                        color: [r, g, b, alpha],
                        params: [d.stops[0] as f32, d.stops[1] as f32, d.stops[2] as f32, d.mid as f32],
                        kind: [GLOW, 0],
                    };
                    out.push_seen(size, room, d.blend, quad);
                }
                Draw::Fog(d) if out.fogs.len() < MAX_FOGS => {
                    let bank = |b: &FogBank| [b.offset_x.rem_euclid(1.0) as f32, b.offset_y.rem_euclid(1.0) as f32, b.tile_w as f32, b.tile_h as f32];
                    out.fogs.push(FogUniform {
                        bank_a: bank(&d.banks[0]),
                        bank_b: bank(&d.banks[1]),
                        strength: [d.banks[0].alpha as f32, d.banks[1].alpha as f32, 0.0, 0.0],
                        band: d.band.map(|v| v as f32),
                    });
                    let (y0, y1) = (d.band[0], d.band[3]);
                    let quad = Quad {
                        center: at(0.5, (y0 + y1) / 2.0).map(|v| v as f32),
                        axes: [(plate[2] / 2.0) as f32, 0.0, 0.0, ((y1 - y0) / 2.0 * plate[3]) as f32],
                        span: [0.0, y0 as f32, 1.0, y1 as f32],
                        color: [1.0, 1.0, 1.0, alpha],
                        params: [0.0; 4],
                        kind: [FOG, out.fogs.len() as u32 - 1],
                    };
                    out.push_seen(size, room, Blend::Lighter, quad);
                }
                Draw::Fog(_) => debug_assert!(false, "more than {MAX_FOGS} fogs in a frame"),
                Draw::Line(d) => {
                    let half = (d.width * plate[3]).max(0.5) / 2.0;
                    let [r, g, b] = d.color.map(|c| c as f32 / 255.0);
                    let color = [r, g, b, alpha];
                    match &d.strokes {
                        Strokes::Segments(segments) => {
                            for [a, b] in segments {
                                let (a, b) = (at(a[0], a[1]), at(b[0], b[1]));
                                let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
                                let length = dx.hypot(dy).max(1e-6);
                                let (ux, uy) = (dx / length, dy / length);
                                let (along, across) = (length / 2.0 + half + 1.0, half + 1.0);
                                let quad = Quad {
                                    center: [((a[0] + b[0]) / 2.0) as f32, ((a[1] + b[1]) / 2.0) as f32],
                                    axes: [ux * along, uy * along, -uy * across, ux * across].map(|v| v as f32),
                                    span: [-along, -across, along, across].map(|v| v as f32),
                                    color,
                                    params: [(length / 2.0) as f32, half as f32, 0.0, 0.0],
                                    kind: [STROKE, 0],
                                };
                                out.push_seen(size, room, d.blend, quad);
                            }
                        }
                        Strokes::Path(points) => {
                            let first = match paths.iter().find(|(p, _)| Rc::ptr_eq(p, points)) {
                                Some((_, first)) => *first,
                                None if out.points.len() + points.len() <= MAX_POINTS => {
                                    let first = out.points.len() as u32;
                                    out.points.extend(points.iter().map(|p| at(p[0], p[1])));
                                    paths.push((points.clone(), first));
                                    first
                                }
                                None => {
                                    debug_assert!(false, "more than {MAX_POINTS} points of lightning in a frame");
                                    continue;
                                }
                            };
                            let on = &out.points[first as usize..first as usize + points.len()];
                            let reach = half + 1.0;
                            let span = on.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |s, p| {
                                [s[0].min(p[0] - reach), s[1].min(p[1] - reach), s[2].max(p[0] + reach), s[3].max(p[1] + reach)]
                            });
                            let quad = Quad {
                                center: [((span[0] + span[2]) / 2.0) as f32, ((span[1] + span[3]) / 2.0) as f32],
                                axes: [((span[2] - span[0]) / 2.0) as f32, 0.0, 0.0, ((span[3] - span[1]) / 2.0) as f32],
                                span: span.map(|v| v as f32),
                                color,
                                params: [0.0, half as f32, 0.0, 0.0],
                                kind: [PATH, first | (points.len() as u32) << 16],
                            };
                            out.push_seen(size, room, d.blend, quad);
                        }
                    }
                }
            }
        }
        out
    }

    /// Where an image draw's picture is: the room whose textures it needs (none: any), the texture, the texels it
    /// shows, that texture's size, and its box on the plate.
    #[allow(clippy::type_complexity)]
    fn place(&self, d: &ImageDraw) -> Option<(Option<usize>, u32, Texels, [f32; 2], RectF)> {
        let shared = [SHARED_SIZE.0 as f32, SHARED_SIZE.1 as f32];
        Some(match d.src {
            Source::Base(room) => {
                let i = room_index(room);
                let size = self.rooms[i].base_size;
                let c = d.crop;
                (Some(i), BASE, [c.x as f32 * size[0], c.y as f32 * size[1], c.w as f32 * size[0], c.h as f32 * size[1]], size, d.rect)
            }
            Source::Glow(room, family) => {
                let i = room_index(room);
                // Only its lit part is in the sheet; the draw is of the whole plate.
                let (texels, lit) = self.rooms[i].layout.glows.get(family)?;
                (Some(i), SHEET, *texels, self.rooms[i].sheet_size, *lit)
            }
            Source::GlowBlurred(room, family) => {
                let i = room_index(room);
                (Some(i), SHEET, *self.rooms[i].layout.blurred.get(family)?, self.rooms[i].sheet_size, d.rect)
            }
            Source::Part(room, part) => {
                let i = room_index(room);
                (Some(i), SHEET, *self.rooms[i].layout.parts.get(part)?.get(d.frame.0 as usize)?, self.rooms[i].sheet_size, d.rect)
            }
            Source::Ambient(cell) => {
                let (_, x, y, frames) = cell.def();
                let size = CELL_SIZE as f32;
                (None, SHARED, [(x + d.frame.0 % frames * CELL_SIZE) as f32, y as f32, size, size], shared, d.rect)
            }
            Source::Coin => {
                let [x, y] = pack::coin_cell(d.frame.0);
                (None, SHARED, [x as f32, y as f32, COIN_CELL as f32, COIN_CELL as f32], shared, d.rect)
            }
        })
    }
}

impl Batches {
    fn push(&mut self, room: usize, blend: Blend, quad: Quad) {
        let at = self.quads.len() as u32;
        self.quads.push(quad);
        match self.runs.last_mut() {
            Some((r, b, range)) if *r == room && *b == blend => range.end = at + 1,
            _ => self.runs.push((room, blend, at..at + 1)),
        }
    }

    /// Pushes a quad if any of it is on the screen (a phone shows a quarter of the plate).
    fn push_seen(&mut self, (w, h): (u32, u32), room: usize, blend: Blend, quad: Quad) {
        let [cx, cy] = quad.center;
        let (rx, ry) = (quad.axes[0].abs() + quad.axes[2].abs(), quad.axes[1].abs() + quad.axes[3].abs());
        if cx + rx > 0.0 && cx - rx < w as f32 && cy + ry > 0.0 && cy - ry < h as f32 {
            self.push(room, blend, quad);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_plate_covers_every_screen_and_drifts_without_uncovering_an_edge() {
        for size in [(1280, 800), (390, 844), (844, 390), (3840, 2160)] {
            for ms in [0.0, 24_000.0, 48_000.0, 96_000.0] {
                let [x, y, w, h] = PlateView::new(size, (0.0, 0.0), Some(ms)).plate(size);
                assert!(x <= 1e-6 && y <= 1e-6, "{size:?} at {ms}");
                assert!(x + w >= size.0 as f64 - 1e-6 && y + h >= size.1 as f64 - 1e-6, "{size:?} at {ms}");
                assert!((w / h - PLATE_ASPECT).abs() < 1e-9);
            }
        }
    }
}
