//! The spike's wasm module: the board simulation and a raw WebGL2 renderer, both in Rust.
//! JS only owns the rAF loop and hands in the canvas and the card atlas.
pub mod sim;

use sim::{BoardSim, CARD_FLOATS, MAX_PARTICLES, N, PARTICLE_FLOATS};
use wasm_bindgen::prelude::*;
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlBuffer, WebGlProgram, WebGlVertexArrayObject};

fn program(gl: &Gl, vs: &str, fs: &str) -> Result<WebGlProgram, JsValue> {
    let p = gl.create_program().ok_or("program")?;
    for (kind, src) in [(Gl::VERTEX_SHADER, vs), (Gl::FRAGMENT_SHADER, fs)] {
        let s = gl.create_shader(kind).ok_or("shader")?;
        gl.shader_source(&s, src);
        gl.compile_shader(&s);
        if !gl.get_shader_parameter(&s, Gl::COMPILE_STATUS).as_bool().unwrap_or(false) {
            return Err(gl.get_shader_info_log(&s).unwrap_or_default().into());
        }
        gl.attach_shader(&p, &s);
    }
    gl.link_program(&p);
    Ok(p)
}

#[wasm_bindgen]
pub struct Spike {
    sim: BoardSim,
    gl: Gl,
    card_prog: WebGlProgram,
    part_prog: WebGlProgram,
    card_vao: WebGlVertexArrayObject,
    part_vao: WebGlVertexArrayObject,
    card_buf: WebGlBuffer,
    part_buf: WebGlBuffer,
}

#[wasm_bindgen]
impl Spike {
    #[wasm_bindgen(constructor)]
    pub fn new(canvas: HtmlCanvasElement, atlas: HtmlCanvasElement, seed: u32, cell_w: f64, cell_h: f64) -> Result<Spike, JsValue> {
        let opts = js_sys::Object::new();
        js_sys::Reflect::set(&opts, &"antialias".into(), &false.into())?;
        js_sys::Reflect::set(&opts, &"alpha".into(), &false.into())?;
        let gl: Gl = canvas.get_context_with_context_options("webgl2", &opts)?.ok_or("webgl2")?.dyn_into()?;
        let card_prog = program(&gl, include_str!("../../shaders/card.vert"), include_str!("../../shaders/card.frag"))?;
        let part_prog = program(&gl, include_str!("../../shaders/particle.vert"), include_str!("../../shaders/particle.frag"))?;
        let quad = gl.create_buffer().ok_or("buffer")?;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&quad));
        let quad_data: [f32; 12] = [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5];
        unsafe { gl.buffer_data_with_array_buffer_view(Gl::ARRAY_BUFFER, &js_sys::Float32Array::view(&quad_data), Gl::STATIC_DRAW); }
        let tex = gl.create_texture();
        gl.bind_texture(Gl::TEXTURE_2D, tex.as_ref());
        gl.tex_image_2d_with_u32_and_u32_and_html_canvas_element(Gl::TEXTURE_2D, 0, Gl::RGBA as i32, Gl::RGBA, Gl::UNSIGNED_BYTE, &atlas)?;
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MIN_FILTER, Gl::LINEAR as i32);
        gl.tex_parameteri(Gl::TEXTURE_2D, Gl::TEXTURE_MAG_FILTER, Gl::LINEAR as i32);

        let make_vao = |prog: &WebGlProgram, buf: &WebGlBuffer, attrs: &[(&str, i32)], stride: i32| -> Result<WebGlVertexArrayObject, JsValue> {
            let v = gl.create_vertex_array().ok_or("vao")?;
            gl.bind_vertex_array(Some(&v));
            gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&quad));
            let q = gl.get_attrib_location(prog, "a_quad") as u32;
            gl.enable_vertex_attrib_array(q);
            gl.vertex_attrib_pointer_with_i32(q, 2, Gl::FLOAT, false, 0, 0);
            gl.bind_buffer(Gl::ARRAY_BUFFER, Some(buf));
            for (name, offset) in attrs {
                let loc = gl.get_attrib_location(prog, name) as u32;
                gl.enable_vertex_attrib_array(loc);
                gl.vertex_attrib_pointer_with_i32(loc, 4, Gl::FLOAT, false, stride * 4, offset * 4);
                gl.vertex_attrib_divisor(loc, 1);
            }
            gl.bind_vertex_array(None);
            Ok(v)
        };
        let card_buf = gl.create_buffer().ok_or("buffer")?;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&card_buf));
        gl.buffer_data_with_i32(Gl::ARRAY_BUFFER, (N * CARD_FLOATS * 4) as i32, Gl::DYNAMIC_DRAW);
        let part_buf = gl.create_buffer().ok_or("buffer")?;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&part_buf));
        gl.buffer_data_with_i32(Gl::ARRAY_BUFFER, (MAX_PARTICLES * PARTICLE_FLOATS * 4) as i32, Gl::DYNAMIC_DRAW);
        let card_vao = make_vao(&card_prog, &card_buf, &[("a_i0", 0), ("a_i1", 4)], CARD_FLOATS as i32)?;
        let part_vao = make_vao(&part_prog, &part_buf, &[("a_p", 0)], PARTICLE_FLOATS as i32)?;
        let (w, h) = (canvas.width() as f32, canvas.height() as f32);
        gl.use_program(Some(&card_prog));
        gl.uniform2f(gl.get_uniform_location(&card_prog, "u_view").as_ref(), w, h);
        gl.uniform2f(gl.get_uniform_location(&card_prog, "u_cell").as_ref(), cell_w as f32, cell_h as f32);
        gl.uniform1f(gl.get_uniform_location(&card_prog, "u_atlasCols").as_ref(), 32.0);
        gl.use_program(Some(&part_prog));
        gl.uniform2f(gl.get_uniform_location(&part_prog, "u_view").as_ref(), w, h);
        gl.enable(Gl::BLEND);
        Ok(Spike { sim: BoardSim::new(seed, cell_w, cell_h), gl, card_prog, part_prog, card_vao, part_vao, card_buf, part_buf })
    }

    pub fn set_phase(&mut self, phase: i32) { self.sim.phase = phase; }

    /// Simulates one tick only (no drawing): the rules-side cost on its own.
    pub fn step(&mut self) { self.sim.step(); }

    /// One frame: a simulation tick, then two instanced draws.
    pub fn frame(&mut self) {
        self.sim.step();
        let gl = &self.gl;
        gl.clear_color(0.06, 0.05, 0.08, 1.0);
        gl.clear(Gl::COLOR_BUFFER_BIT);
        gl.use_program(Some(&self.card_prog));
        gl.blend_func(Gl::SRC_ALPHA, Gl::ONE_MINUS_SRC_ALPHA);
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.card_buf));
        unsafe { gl.buffer_sub_data_with_i32_and_array_buffer_view(Gl::ARRAY_BUFFER, 0, &js_sys::Float32Array::view(&self.sim.cards)); }
        gl.bind_vertex_array(Some(&self.card_vao));
        gl.draw_arrays_instanced(Gl::TRIANGLES, 0, 6, N as i32);
        let count = self.sim.particle_count;
        if count > 0 {
            gl.use_program(Some(&self.part_prog));
            gl.blend_func(Gl::ONE, Gl::ONE);
            gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.part_buf));
            unsafe { gl.buffer_sub_data_with_i32_and_array_buffer_view(Gl::ARRAY_BUFFER, 0, &js_sys::Float32Array::view(&self.sim.particles[..count * PARTICLE_FLOATS])); }
            gl.bind_vertex_array(Some(&self.part_vao));
            gl.draw_arrays_instanced(Gl::TRIANGLES, 0, 6, count as i32);
        }
        gl.bind_vertex_array(None);
    }

    pub fn checksum(&self) -> u32 { self.sim.checksum() }
    pub fn particle_count(&self) -> u32 { self.sim.particle_count as u32 }
    pub fn pops(&self) -> i32 { self.sim.pops }
    pub fn combo(&self) -> i32 { self.sim.combo }
    pub fn turns(&self) -> i32 { self.sim.turns }
}

/// A board simulation without a canvas, for the headless determinism check against `web/sim.ts`.
#[wasm_bindgen]
pub struct HeadlessSim(BoardSim);

#[wasm_bindgen]
impl HeadlessSim {
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, cell_w: f64, cell_h: f64) -> HeadlessSim { HeadlessSim(BoardSim::new(seed, cell_w, cell_h)) }
    pub fn set_phase(&mut self, phase: i32) { self.0.phase = phase; }
    pub fn step(&mut self) { self.0.step(); }
    pub fn checksum(&self) -> u32 { self.0.checksum() }
}
