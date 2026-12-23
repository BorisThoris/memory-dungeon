// Memory Dungeon's two pipelines: the board (one instanced draw, a card per instance, four vertices each) and the
// HUD (solid quads, glyphs from the 8x8 font, images from the atlas).

const PI: f32 = 3.14159265;
// Atlas geometry (atlas.rs): 2048 square, cells 204x292 with an 8-texel gutter, 10 columns.
const ATLAS: f32 = 2048.0;
const CELL: vec2<f32> = vec2<f32>(204.0, 292.0);
const GUTTER: f32 = 8.0;
const CONTENT: vec2<f32> = vec2<f32>(188.0, 276.0);
const PANEL: vec2<f32> = vec2<f32>(188.0, 214.0);
const COLUMNS: u32 = 10u;
// Card plane aspect (CARD_PLANE_HEIGHT / CARD_PLANE_WIDTH).
const CARD_ASPECT: f32 = 1.4594595;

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

fn cell_uv(cell: u32, uv: vec2<f32>, size: vec2<f32>) -> vec2<f32> {
    let origin = vec2<f32>(f32(cell % COLUMNS), f32(cell / COLUMNS)) * CELL + GUTTER;
    return (origin + uv * size) / ATLAS;
}

// Distance from a rounded box's edge, negative inside.
fn rounded(p: vec2<f32>, half: vec2<f32>, radius: f32) -> f32 {
    let r = min(radius, min(half.x, half.y));
    let q = abs(p) - half + r;
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// ---- the board ----

struct CardIn {
    @location(0) center: vec2<f32>,
    @location(1) size: vec2<f32>,
    // x: 0 = face down .. 1 = face up; y: tilt in radians.
    @location(2) flip_tilt: vec2<f32>,
    // x: back cell, y: panel cell.
    @location(3) cells: vec2<u32>,
    // Up to eight ASCII characters of the card's symbol, little-endian.
    @location(4) label: vec2<u32>,
    @location(5) tint: vec4<f32>,
    @location(6) glow: vec4<f32>,
};

struct CardOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) @interpolate(flat) cells: vec2<u32>,
    @location(2) @interpolate(flat) label: vec2<u32>,
    @location(3) tint: vec4<f32>,
    @location(4) glow: vec4<f32>,
    @location(5) @interpolate(flat) face: f32,
};

@vertex
fn vs_card(@builtin(vertex_index) vi: u32, c: CardIn) -> CardOut {
    let corner = vec2<f32>(f32(vi & 1u), f32((vi >> 1u) & 1u));
    let local = (corner - 0.5) * c.size;
    let squash = max(abs(cos(c.flip_tilt.x * PI)), 0.02);
    let lift = 1.0 + 0.08 * sin(c.flip_tilt.x * PI);
    let p = vec2<f32>(local.x * squash, local.y) * lift;
    let s = sin(c.flip_tilt.y);
    let k = cos(c.flip_tilt.y);
    var out: CardOut;
    out.pos = to_clip(c.center + vec2<f32>(p.x * k - p.y * s, p.x * s + p.y * k));
    out.uv = corner;
    out.cells = c.cells;
    out.label = c.label;
    out.tint = c.tint;
    out.glow = c.glow;
    out.face = select(0.0, 1.0, c.flip_tilt.x > 0.5);
    return out;
}

fn label_char(label: vec2<u32>, i: u32) -> u32 {
    let word = select(label.y, label.x, i < 4u);
    return (word >> ((i % 4u) * 8u)) & 0xffu;
}

@fragment
fn fs_card(in: CardOut) -> @location(0) vec4<f32> {
    let uv = in.uv;
    // Every sample is taken up front, in uniform control flow, then chosen.
    let back = textureSample(atlas, atlas_sampler, cell_uv(in.cells.x, uv, CONTENT));
    let frame = textureSample(atlas, atlas_sampler, cell_uv(1u, uv, CONTENT));
    let w0 = vec2<f32>(0.165, 0.125);
    let w1 = vec2<f32>(0.835, 0.585);
    let puv = clamp((uv - w0) / (w1 - w0), vec2<f32>(0.0), vec2<f32>(1.0));
    let panel = textureSample(atlas, atlas_sampler, cell_uv(in.cells.y, puv, PANEL));

    var n = 0u;
    for (var i = 0u; i < 8u; i = i + 1u) {
        if (label_char(in.label, i) != 0u) { n = i + 1u; }
    }
    let th = min(0.12, 0.74 / (max(f32(n), 1.0) * CARD_ASPECT));
    let tw = th * CARD_ASPECT;
    let x0 = 0.5 - tw * f32(n) * 0.5;
    let y0 = 0.725 - th * 0.5;
    let gx = (uv.x - x0) / tw;
    let gy = (uv.y - y0) / th;
    let ci = u32(clamp(floor(gx), 0.0, 7.0));
    let code = label_char(in.label, ci);
    let fuv = (vec2<f32>(f32(code % 16u), f32(code / 16u)) + clamp(vec2<f32>(fract(gx), gy), vec2<f32>(0.0), vec2<f32>(0.999))) * 8.0 / GLYPHS;
    let glyph = textureSampleLevel(font, font_sampler, fuv, 0.0).r;
    let in_text = select(0.0, 1.0, gx >= 0.0 && gx < f32(n) && gy >= 0.0 && gy < 1.0);

    // The art is a card on black: its own rounded outline is cut out here, in card widths.
    let outline = rounded((uv - 0.5) * vec2<f32>(1.0, CARD_ASPECT), vec2<f32>(0.455, 0.493 * CARD_ASPECT), 0.035);
    let edge = -outline;
    let cut = clamp(0.5 - outline / max(fwidth(outline), 0.0001), 0.0, 1.0);
    let window_mask = smoothstep(0.0, 0.012, min(min(uv.x - w0.x, w1.x - uv.x), min(uv.y - w0.y, w1.y - uv.y)));
    var face = vec4<f32>(mix(frame.rgb, panel.rgb, window_mask), frame.a);
    face = vec4<f32>(mix(face.rgb, vec3<f32>(0.98, 0.84, 0.48), glyph * in_text), face.a);

    var c = select(back, face, in.face > 0.5);
    c = vec4<f32>(c.rgb * in.tint.rgb, c.a * in.tint.a * cut);
    let rim = (1.0 - smoothstep(0.012, 0.05, edge)) * in.glow.a;
    c = vec4<f32>(mix(c.rgb, in.glow.rgb, rim), c.a);
    return encode(c);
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
