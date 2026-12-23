// The HUD: solid quads, glyphs from the font sheet, images from the atlas. The cards are cards/cards.wgsl.

struct Globals {
    viewport: vec2<f32>,
    time: f32,
    // 1 when the target is not an sRGB format, so the shader encodes the output itself.
    encode_srgb: f32,
};

@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var atlas_sampler: sampler;
@group(0) @binding(3) var font: texture_2d<f32>;
@group(0) @binding(4) var font_sampler: sampler;
@group(0) @binding(5) var art: texture_2d<f32>;
// The glyph sheet's side (renderer.rs, GLYPH_SHEET); the 8x8 font is its top-left 128x64.
const GLYPHS: f32 = 2048.0;

fn to_clip(p: vec2<f32>) -> vec4<f32> {
    let ndc = p / g.viewport * 2.0 - 1.0;
    return vec4<f32>(ndc.x, -ndc.y, 0.0, 1.0);
}

fn encode(c: vec4<f32>) -> vec4<f32> {
    if (g.encode_srgb > 0.5) {
        return vec4<f32>(pow(max(c.rgb, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), c.a);
    }
    return c;
}

// Distance from a rounded box's edge, negative inside.
fn rounded(p: vec2<f32>, half: vec2<f32>, radius: f32) -> f32 {
    let r = min(radius, min(half.x, half.y));
    let q = abs(p) - half + r;
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// ---- the HUD ----

struct UiIn {
    @location(0) rect: vec4<f32>,
    @location(1) uv: vec4<f32>,
    @location(2) color: vec4<f32>,
    // 0 solid, 1 glyph (font), 2 image (atlas), 3 rounded box, 4 its outline, 5 UI art.
    @location(3) kind: u32,
};

struct UiOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
    @location(2) @interpolate(flat) kind: u32,
    // A rounded box's radius, line width and size, in pixels.
    @location(3) @interpolate(flat) box: vec4<f32>,
    @location(4) corner: vec2<f32>,
};

@vertex
fn vs_ui(@builtin(vertex_index) vi: u32, q: UiIn) -> UiOut {
    let corner = vec2<f32>(f32(vi & 1u), f32((vi >> 1u) & 1u));
    var out: UiOut;
    out.pos = to_clip(q.rect.xy + corner * q.rect.zw);
    out.uv = q.uv.xy + corner * q.uv.zw;
    out.color = q.color;
    out.kind = q.kind;
    out.box = q.uv;
    out.corner = corner;
    return out;
}

@fragment
fn fs_ui(in: UiOut) -> @location(0) vec4<f32> {
    let glyph = textureSampleLevel(font, font_sampler, in.uv, 0.0).r;
    let image = textureSampleLevel(atlas, atlas_sampler, in.uv, 0.0);
    let picture = textureSample(art, atlas_sampler, in.uv);
    var c = in.color;
    if (in.kind == 1u) {
        c = vec4<f32>(c.rgb, c.a * glyph);
    } else if (in.kind == 2u) {
        c = image * c;
    } else if (in.kind == 3u || in.kind == 4u) {
        let size = in.box.zw;
        let d = rounded((in.corner - 0.5) * size, size * 0.5, in.box.x);
        var cover = clamp(0.5 - d, 0.0, 1.0);
        if (in.kind == 4u) {
            cover = min(cover, clamp(d + in.box.y + 0.5, 0.0, 1.0));
        }
        c = vec4<f32>(c.rgb, c.a * cover);
    } else if (in.kind == 5u) {
        c = picture * c;
    }
    return encode(c);
}
