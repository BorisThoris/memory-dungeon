//! The cards' pipeline, its textures and its instance buffer.

use super::CardInstance;
use crate::renderer::instance_buffer;
use std::mem::size_of;

pub struct CardDraw {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    marks: wgpu::TextureView,
    bind_group: wgpu::BindGroup,
    buffer: wgpu::Buffer,
    capacity: usize,
    /// What the buffer holds: a still board is not uploaded again.
    held: Vec<CardInstance>,
}

fn bind(device: &wgpu::Device, layout: &wgpu::BindGroupLayout, globals: &wgpu::Buffer, atlas: &wgpu::TextureView, sampler: &wgpu::Sampler, marks: &wgpu::TextureView) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("cards"),
        layout,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: globals.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(atlas) },
            wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(sampler) },
            wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(marks) },
        ],
    })
}

impl CardDraw {
    pub fn new(device: &wgpu::Device, format: wgpu::TextureFormat, globals: &wgpu::Buffer, atlas: &wgpu::TextureView, marks: &wgpu::TextureView) -> Self {
        let entry = |binding, visibility, ty| wgpu::BindGroupLayoutEntry { binding, visibility, ty, count: None };
        let texture = wgpu::BindingType::Texture {
            sample_type: wgpu::TextureSampleType::Float { filterable: true },
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        };
        let uniform = wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("cards"),
            entries: &[
                entry(0, wgpu::ShaderStages::VERTEX_FRAGMENT, uniform),
                entry(1, wgpu::ShaderStages::FRAGMENT, texture),
                entry(2, wgpu::ShaderStages::FRAGMENT, wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering)),
                entry(3, wgpu::ShaderStages::FRAGMENT, texture),
            ],
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("cards"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("cards.wgsl"),
            source: wgpu::ShaderSource::Wgsl(include_str!("cards.wgsl").into()),
        });
        let attributes = wgpu::vertex_attr_array![
            0 => Float32x2, 1 => Float32x2, 2 => Float32x4, 3 => Float32x4, 4 => Unorm16x4, 5 => Float32x2,
            6 => Unorm8x4, 7 => Unorm8x4, 8 => Uint32
        ];
        let over = wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha, operation: wgpu::BlendOperation::Add };
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("cards"),
            layout: Some(&device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some("cards"),
                bind_group_layouts: &[Some(&layout)],
                immediate_size: 0,
            })),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_card"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: size_of::<CardInstance>() as u64,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &attributes,
                })],
            },
            primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleStrip, ..Default::default() },
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_card"),
                compilation_options: Default::default(),
                // The shader gives colours already times their alpha; light that only adds gives an alpha of 0.
                targets: &[Some(wgpu::ColorTargetState { format, blend: Some(wgpu::BlendState { color: over, alpha: over }), write_mask: wgpu::ColorWrites::ALL })],
            }),
            multiview_mask: None,
            cache: None,
        });
        let bind_group = bind(device, &layout, globals, atlas, &sampler, marks);
        CardDraw {
            pipeline,
            layout,
            sampler,
            marks: marks.clone(),
            bind_group,
            buffer: instance_buffer(device, "cards", 64 * size_of::<CardInstance>()),
            capacity: 64,
            held: Vec::new(),
        }
    }

    pub fn bind(&mut self, device: &wgpu::Device, globals: &wgpu::Buffer, atlas: &wgpu::TextureView, marks: Option<wgpu::TextureView>) {
        self.marks = marks.unwrap_or_else(|| self.marks.clone());
        self.bind_group = bind(device, &self.layout, globals, atlas, &self.sampler, &self.marks);
    }

    pub fn set(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, cards: &[CardInstance]) {
        if bytemuck::cast_slice::<_, u8>(cards) == bytemuck::cast_slice::<_, u8>(&self.held) {
            return;
        }
        if cards.len() > self.capacity {
            self.capacity = cards.len().next_power_of_two();
            self.buffer = instance_buffer(device, "cards", self.capacity * size_of::<CardInstance>());
        }
        queue.write_buffer(&self.buffer, 0, bytemuck::cast_slice(cards));
        self.held.clear();
        self.held.extend_from_slice(cards);
    }

    pub fn draw(&self, pass: &mut wgpu::RenderPass) {
        if self.held.is_empty() {
            return;
        }
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &self.bind_group, &[]);
        pass.set_vertex_buffer(0, self.buffer.slice(..));
        pass.draw(0..4, 0..self.held.len() as u32);
    }
}
