//! The wgpu side: the atlas and font textures, the two pipelines, the instance buffers and one render pass a frame.
//! Every pipeline is created in `Renderer::new` and drawn once by `warm_up`, both during the loading screen, so
//! nothing compiles or links in play (on GL a program can still link lazily at its first draw).

use crate::atlas::{self, Image};
use bytemuck::{Pod, Zeroable};

/// One card on the board: the whole board is one instanced draw of these.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub struct CardInstance {
    pub center: [f32; 2],
    pub size: [f32; 2],
    /// 0 = face down .. 1 = face up.
    pub flip: f32,
    pub tilt: f32,
    pub back_cell: u32,
    pub panel_cell: u32,
    /// Up to eight ASCII characters of the symbol, little-endian.
    pub label: [u32; 2],
    /// Linear RGBA multiplier.
    pub tint: [u8; 4],
    /// Rim colour; alpha is its strength.
    pub glow: [u8; 4],
}

impl CardInstance {
    pub fn pack_label(text: &str) -> [u32; 2] {
        let mut bytes = [0u8; 8];
        for (slot, b) in bytes.iter_mut().zip(text.bytes().filter(|b| b.is_ascii() && !b.is_ascii_control())) {
            *slot = b;
        }
        [u32::from_le_bytes(bytes[0..4].try_into().unwrap()), u32::from_le_bytes(bytes[4..8].try_into().unwrap())]
    }
}

pub const UI_SOLID: u32 = 0;
pub const UI_GLYPH: u32 = 1;
pub const UI_IMAGE: u32 = 2;
/// A filled rounded box: `uv` is its radius, 0, width and height in pixels.
pub const UI_ROUND: u32 = 3;
/// A rounded box's outline, drawn inside its edge: `uv` is its radius, line width, width and height in pixels.
pub const UI_STROKE: u32 = 4;
/// A picture from the UI art sheet.
pub const UI_ART: u32 = 5;

/// The glyph sheet's side. Its first rows hold the 8x8 font; md-ui rasterises its typefaces into the rest.
pub const GLYPH_SHEET: u32 = 2048;
pub const GLYPH_SHEET_RESERVED: u32 = 64;

/// One HUD quad: a solid rectangle, a glyph or an atlas image.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub struct UiInstance {
    pub rect: [f32; 4],
    pub uv: [f32; 4],
    pub color: [u8; 4],
    pub kind: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Globals {
    viewport: [f32; 2],
    time: f32,
    encode_srgb: f32,
}

/// The 8x8 font (`font8x8`, public-domain glyphs, MIT crate) as a 128x64 R8 texture: 16 x 8 glyphs, ASCII 0..127.
pub fn font_texels() -> Vec<u8> {
    let mut texels = vec![0u8; 128 * 64];
    for (code, rows) in font8x8::legacy::BASIC_LEGACY.iter().enumerate() {
        let (gx, gy) = ((code % 16) * 8, (code / 16) * 8);
        for (y, row) in rows.iter().enumerate() {
            for x in 0..8 {
                if row >> x & 1 == 1 {
                    texels[(gy + y) * 128 + gx + x] = 255;
                }
            }
        }
    }
    texels
}

/// The UV rectangle of a glyph in the font texture.
pub fn glyph_uv(c: char) -> [f32; 4] {
    let code = if c.is_ascii() { c as u32 } else { b'?' as u32 };
    [(code % 16) * 8, (code / 16) * 8, 8, 8].map(|v| v as f32 / GLYPH_SHEET as f32)
}

/// The UV rectangle of an atlas cell's content.
pub fn cell_uv(cell: u32) -> [f32; 4] {
    let (x, y) = atlas::cell_origin(cell);
    let s = atlas::ATLAS_SIZE as f32;
    [x as f32 / s, y as f32 / s, atlas::CONTENT_W as f32 / s, atlas::CONTENT_H as f32 / s]
}

pub struct Renderer {
    card_pipeline: wgpu::RenderPipeline,
    ui_pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    atlas_sampler: wgpu::Sampler,
    font: wgpu::Texture,
    font_view: wgpu::TextureView,
    /// The card atlas and the UI art sheet, kept to bind again when the other changes.
    atlas_view: wgpu::TextureView,
    art_view: wgpu::TextureView,
    font_sampler: wgpu::Sampler,
    bind_group: wgpu::BindGroup,
    globals: wgpu::Buffer,
    cards: wgpu::Buffer,
    card_capacity: usize,
    card_count: u32,
    ui: wgpu::Buffer,
    ui_capacity: usize,
    ui_count: u32,
    /// Draw over what is already on the target (the painted room) instead of clearing it.
    keep: bool,
    format: wgpu::TextureFormat,
}

fn upload_atlas(device: &wgpu::Device, queue: &wgpu::Queue, base: &Image, mips: &[Image]) -> wgpu::TextureView {
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("card atlas"),
        size: wgpu::Extent3d { width: base.width, height: base.height, depth_or_array_layers: 1 },
        mip_level_count: 1 + mips.len() as u32,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8UnormSrgb,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    for (level, image) in std::iter::once(base).chain(mips.iter()).enumerate() {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &texture, mip_level: level as u32, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            &image.rgba,
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(image.width * 4), rows_per_image: Some(image.height) },
            wgpu::Extent3d { width: image.width, height: image.height, depth_or_array_layers: 1 },
        );
    }
    texture.create_view(&Default::default())
}

#[allow(clippy::too_many_arguments)]
fn make_bind_group(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    globals: &wgpu::Buffer,
    atlas: &wgpu::TextureView,
    atlas_sampler: &wgpu::Sampler,
    font: &wgpu::TextureView,
    font_sampler: &wgpu::Sampler,
    art: &wgpu::TextureView,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("board"),
        layout,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: globals.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(atlas) },
            wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(atlas_sampler) },
            wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(font) },
            wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::Sampler(font_sampler) },
            wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::TextureView(art) },
        ],
    })
}

fn instance_buffer(device: &wgpu::Device, label: &str, bytes: usize) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(label),
        size: bytes.max(256) as u64,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

impl Renderer {
    /// Creates both pipelines for `format`, the font and a 1x1 placeholder atlas; `set_atlas` swaps in the real one.
    /// This is the loading screen's first step: it can draw text before the card art has arrived.
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue, format: wgpu::TextureFormat) -> Self {
        let font_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("font"),
            size: wgpu::Extent3d { width: GLYPH_SHEET, height: GLYPH_SHEET, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::R8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &font_tex, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            &font_texels(),
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(128), rows_per_image: Some(64) },
            wgpu::Extent3d { width: 128, height: 64, depth_or_array_layers: 1 },
        );
        let atlas_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("atlas"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });
        let font_sampler = device.create_sampler(&wgpu::SamplerDescriptor { label: Some("font"), ..Default::default() });
        let globals = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("globals"),
            size: std::mem::size_of::<Globals>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let tex_entry = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let sampler_entry = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("board"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None },
                    count: None,
                },
                tex_entry(1),
                sampler_entry(2),
                tex_entry(3),
                sampler_entry(4),
                tex_entry(5),
            ],
        });
        let font_view = font_tex.create_view(&Default::default());
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("board"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("shaders.wgsl"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shaders.wgsl").into()),
        });
        let card_attrs = wgpu::vertex_attr_array![
            0 => Float32x2, 1 => Float32x2, 2 => Float32x2, 3 => Uint32x2, 4 => Uint32x2, 5 => Unorm8x4, 6 => Unorm8x4
        ];
        let ui_attrs = wgpu::vertex_attr_array![0 => Float32x4, 1 => Float32x4, 2 => Unorm8x4, 3 => Uint32];
        let pipeline = |label: &str, vs: &str, fs: &str, stride: usize, attrs: &[wgpu::VertexAttribute]| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(label),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState {
                    module: &shader,
                    entry_point: Some(vs),
                    compilation_options: Default::default(),
                    buffers: &[Some(wgpu::VertexBufferLayout {
                        array_stride: stride as u64,
                        step_mode: wgpu::VertexStepMode::Instance,
                        attributes: attrs,
                    })],
                },
                primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleStrip, ..Default::default() },
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some(fs),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format,
                        blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let card_pipeline = pipeline("board", "vs_card", "fs_card", std::mem::size_of::<CardInstance>(), &card_attrs);
        let ui_pipeline = pipeline("hud", "vs_ui", "fs_ui", std::mem::size_of::<UiInstance>(), &ui_attrs);
        let placeholder = Image { width: 1, height: 1, rgba: vec![255; 4] };
        let atlas_view = upload_atlas(device, queue, &placeholder, &[]);
        let art_view = upload_atlas(device, queue, &placeholder, &[]);
        let bind_group = make_bind_group(device, &layout, &globals, &atlas_view, &atlas_sampler, &font_view, &font_sampler, &art_view);
        Renderer {
            card_pipeline,
            ui_pipeline,
            layout,
            atlas_sampler,
            font: font_tex,
            font_view,
            atlas_view,
            art_view,
            font_sampler,
            bind_group,
            globals,
            cards: instance_buffer(device, "cards", 64 * std::mem::size_of::<CardInstance>()),
            card_capacity: 64,
            card_count: 0,
            ui: instance_buffer(device, "hud", 256 * std::mem::size_of::<UiInstance>()),
            ui_capacity: 256,
            ui_count: 0,
            keep: false,
            format,
        }
    }

    fn rebind(&mut self, device: &wgpu::Device) {
        self.bind_group = make_bind_group(
            device, &self.layout, &self.globals, &self.atlas_view, &self.atlas_sampler, &self.font_view, &self.font_sampler, &self.art_view,
        );
    }

    /// Uploads the card atlas and its mip chain (built here, by a box filter) and binds it.
    pub fn set_atlas(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, image: &Image) {
        self.atlas_view = upload_atlas(device, queue, image, &atlas::mip_chain(image));
        self.rebind(device);
    }

    /// Uploads the UI art sheet with its first two mips: its icons keep a border that wide clear.
    pub fn set_ui_art(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, image: &Image) {
        let mips: Vec<Image> = atlas::mip_chain(image).into_iter().take(2).collect();
        self.art_view = upload_atlas(device, queue, image, &mips);
        self.rebind(device);
    }

    /// Uploads rows `from..to` of the glyph sheet (`GLYPH_SHEET` bytes a row).
    pub fn set_glyph_rows(&self, queue: &wgpu::Queue, sheet: &[u8], from: u32, to: u32) {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &self.font, mip_level: 0, origin: wgpu::Origin3d { x: 0, y: from, z: 0 }, aspect: wgpu::TextureAspect::All },
            &sheet[(from * GLYPH_SHEET) as usize..(to * GLYPH_SHEET) as usize],
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(GLYPH_SHEET), rows_per_image: Some(to - from) },
            wgpu::Extent3d { width: GLYPH_SHEET, height: to - from, depth_or_array_layers: 1 },
        );
    }

    /// Draws one card and one HUD quad into a small offscreen target of the surface's format, so both pipelines have
    /// run once before the first frame of play.
    pub fn warm_up(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        let target = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("warm-up"),
            size: wgpu::Extent3d { width: 8, height: 8, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: self.format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let view = target.create_view(&Default::default());
        self.set_cards(device, queue, &[CardInstance { center: [4.0, 4.0], size: [6.0, 8.0], flip: 1.0, tint: [255; 4], ..Default::default() }]);
        self.set_ui(device, queue, &[UiInstance { rect: [0.0, 0.0, 8.0, 8.0], color: [255; 4], ..Default::default() }]);
        let mut encoder = device.create_command_encoder(&Default::default());
        self.render(queue, &mut encoder, &view, (8, 8), 0.0, wgpu::Color::BLACK);
        queue.submit([encoder.finish()]);
        self.card_count = 0;
        self.ui_count = 0;
    }

    pub fn set_cards(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, cards: &[CardInstance]) {
        if cards.len() > self.card_capacity {
            self.card_capacity = cards.len().next_power_of_two();
            self.cards = instance_buffer(device, "cards", self.card_capacity * std::mem::size_of::<CardInstance>());
        }
        queue.write_buffer(&self.cards, 0, bytemuck::cast_slice(cards));
        self.card_count = cards.len() as u32;
    }

    pub fn set_ui(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, quads: &[UiInstance]) {
        if quads.len() > self.ui_capacity {
            self.ui_capacity = quads.len().next_power_of_two();
            self.ui = instance_buffer(device, "hud", self.ui_capacity * std::mem::size_of::<UiInstance>());
        }
        queue.write_buffer(&self.ui, 0, bytemuck::cast_slice(quads));
        self.ui_count = quads.len() as u32;
    }

    /// Whether `render` draws over what is on the target or clears it first (the default).
    pub fn keep_background(&mut self, keep: bool) {
        self.keep = keep;
    }

    /// One pass: clear (or keep the background), the board in one instanced draw, then the HUD in one more.
    pub fn render(&self, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, view: &wgpu::TextureView, viewport: (u32, u32), time: f32, clear: wgpu::Color) {
        let globals = Globals {
            viewport: [viewport.0 as f32, viewport.1 as f32],
            time,
            encode_srgb: if self.format.is_srgb() { 0.0 } else { 1.0 },
        };
        queue.write_buffer(&self.globals, 0, bytemuck::bytes_of(&globals));
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("frame"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations { load: if self.keep { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(clear) }, store: wgpu::StoreOp::Store },
            })],
            ..Default::default()
        });
        pass.set_bind_group(0, &self.bind_group, &[]);
        if self.card_count > 0 {
            pass.set_pipeline(&self.card_pipeline);
            pass.set_vertex_buffer(0, self.cards.slice(..));
            pass.draw(0..4, 0..self.card_count);
        }
        if self.ui_count > 0 {
            pass.set_pipeline(&self.ui_pipeline);
            pass.set_vertex_buffer(0, self.ui.slice(..));
            pass.draw(0..4, 0..self.ui_count);
        }
    }
}

/// Software adapters the game must never render on (`~/.claude/CLAUDE.md`, "render on the RTX 3090").
pub fn is_software_adapter(info: &wgpu::AdapterInfo) -> bool {
    let name = info.name.to_ascii_lowercase();
    info.device_type == wgpu::DeviceType::Cpu
        || ["llvmpipe", "lavapipe", "softpipe", "swiftshader", "swrast", "warp", "basic render"].iter().any(|s| name.contains(s))
}
