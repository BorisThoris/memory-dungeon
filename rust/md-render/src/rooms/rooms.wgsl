// The painted rooms. Pass 1 paints the draw list into an offscreen picture, blending the sRGB-encoded values as a 2D
// canvas does (the art was made for that). Pass 2 lays that picture on the screen under the page's ink.

struct Globals {
    // The offscreen picture's size in pixels.
    size: vec2<f32>,
    // 1 when the screen's format encodes sRGB itself, so pass 2 hands it linear light.
    linear_out: f32,
    pad: f32,
};
struct Fog {
    // Each bank of the tile: where it has slid to (tiles), and how big a tile is on the plate.
    bank_a: vec4<f32>,
    bank_b: vec4<f32>,
    // Each bank's strength.
    strength: vec4<f32>,
    // Where the band starts, is solid from and to, and ends.
    band: vec4<f32>,
};

@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var<uniform> fogs: array<Fog, 8>;
// Lightning's points in pixels, two to a vector.
@group(0) @binding(2) var<uniform> path: array<vec4<f32>, 256>;
@group(0) @binding(3) var base_tex: texture_2d<f32>;
@group(0) @binding(4) var sheet_tex: texture_2d<f32>;
@group(0) @binding(5) var shared_tex: texture_2d<f32>;
@group(0) @binding(6) var fog_tex: texture_2d<f32>;
@group(0) @binding(7) var clamped: sampler;
@group(0) @binding(8) var tiled: sampler;

const BASE: u32 = 0u;
const SHEET: u32 = 1u;
const SHARED: u32 = 2u;
const GLOW: u32 = 3u;
const FOG: u32 = 4u;
const STROKE: u32 = 5u;
const PATH: u32 = 6u;

struct In {
    @builtin(vertex_index) vi: u32,
    @location(0) center: vec2<f32>,
    // Half of the box's width and height, as vectors (so it can turn).
    @location(1) axes: vec4<f32>,
    // What `local` runs from and to over the box.
    @location(2) span: vec4<f32>,
    @location(3) color: vec4<f32>,
    @location(4) params: vec4<f32>,
    @location(5) kind: vec2<u32>,
};
struct Out {
    @builtin(position) pos: vec4<f32>,
    @location(0) local: vec2<f32>,
    @location(1) @interpolate(flat) span: vec4<f32>,
    @location(2) @interpolate(flat) color: vec4<f32>,
    @location(3) @interpolate(flat) params: vec4<f32>,
    @location(4) @interpolate(flat) kind: vec2<u32>,
};

@vertex
fn vs_room(in: In) -> Out {
    let corner = vec2<f32>(f32(in.vi & 1u), f32((in.vi >> 1u) & 1u));
    let c = corner * 2.0 - 1.0;
    let p = (in.center + in.axes.xy * c.x + in.axes.zw * c.y) / g.size * 2.0 - 1.0;
    var out: Out;
    out.pos = vec4<f32>(p.x, -p.y, 0.0, 1.0);
    out.local = mix(in.span.xy, in.span.zw, corner);
    out.span = in.span;
    out.color = in.color;
    out.params = in.params;
    out.kind = in.kind;
    return out;
}

// How much of a pixel a stroke covers: `d` from its middle, `half` its half width.
fn cover(d: f32, half: f32) -> f32 {
    return clamp(min(d + 0.5, half) - max(d - 0.5, -half), 0.0, 1.0);
}

fn to_segment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
    let ab = b - a;
    return distance(p, a + ab * clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0));
}

fn path_point(i: u32) -> vec2<f32> {
    let pair = path[i / 2u];
    return select(pair.zw, pair.xy, i % 2u == 0u);
}

// Premultiplied, sRGB-encoded.
@fragment
fn fs_room(in: Out) -> @location(0) vec4<f32> {
    let kind = in.kind.x;
    if (kind <= SHARED) {
        // params: the mip level, then half a texel of that level, the margin that keeps a sample inside its picture.
        let lod = in.params.x;
        let uv = clamp(in.local, in.span.xy + in.params.yz, max(in.span.xy + in.params.yz, in.span.zw - in.params.yz));
        var c: vec4<f32>;
        if (kind == BASE) {
            c = textureSampleLevel(base_tex, clamped, uv, lod);
        } else if (kind == SHEET) {
            c = textureSampleLevel(sheet_tex, clamped, uv, lod);
        } else {
            c = textureSampleLevel(shared_tex, clamped, uv, lod);
        }
        // Brighter, but never past the picture's own alpha: what CSS `brightness` does.
        return vec4<f32>(min(c.rgb * in.color.rgb, vec3<f32>(c.a)), c.a) * in.color.a;
    }
    if (kind == GLOW) {
        // params: alpha at the centre, at the middle stop and at the rim; where the middle stop is.
        let r = length(in.local);
        let mid = in.params.w;
        let near = mix(in.params.x, in.params.y, clamp(r / mid, 0.0, 1.0));
        let a = mix(near, in.params.z, clamp((r - mid) / (1.0 - mid), 0.0, 1.0)) * in.color.a;
        return vec4<f32>(in.color.rgb * a, a);
    }
    if (kind == FOG) {
        let f = fogs[in.kind.y];
        let a = textureSampleLevel(fog_tex, tiled, in.local / f.bank_a.zw + f.bank_a.xy, 0.0).rgb * f.strength.x;
        let b = textureSampleLevel(fog_tex, tiled, in.local / f.bank_b.zw + f.bank_b.xy, 0.0).rgb * f.strength.y;
        let y = in.local.y;
        let m = clamp((y - f.band.x) / (f.band.y - f.band.x), 0.0, 1.0) * clamp((f.band.w - y) / (f.band.w - f.band.z), 0.0, 1.0);
        let k = m * in.color.a;
        return vec4<f32>(min(a + b, vec3<f32>(1.0)), min(f.strength.x + f.strength.y, 1.0)) * k;
    }
    // Strokes: `local` is in pixels.
    var d: f32;
    if (kind == STROKE) {
        // params: half the segment's length. It lies along x.
        d = length(vec2<f32>(max(abs(in.local.x) - in.params.x, 0.0), in.local.y));
    } else {
        // The nearest of all its segments, so a bolt covers itself once however it doubles back.
        let first = in.kind.y & 0xffffu;
        let count = in.kind.y >> 16u;
        d = 1e6;
        var a = path_point(first);
        for (var i = 1u; i < count; i = i + 1u) {
            let b = path_point(first + i);
            d = min(d, to_segment(in.local, a, b));
            a = b;
        }
    }
    let k = cover(d, in.params.y) * in.color.a;
    return vec4<f32>(in.color.rgb * k, k);
}

// ---- pass 2: the picture on the page ----

@group(0) @binding(0) var<uniform> page: Globals;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var picture_sampler: sampler;

struct PageOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_page(@builtin(vertex_index) vi: u32) -> PageOut {
    let uv = vec2<f32>(f32((vi << 1u) & 2u), f32(vi & 2u));
    var out: PageOut;
    out.pos = vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
    out.uv = uv;
    return out;
}

// `--margin-ink`, #131111.
const INK: vec3<f32> = vec3<f32>(0.0745, 0.0667, 0.0667);

fn over(top: vec4<f32>, under: vec4<f32>) -> vec4<f32> {
    return top + under * (1.0 - top.a);
}

// `.stageBackdrop` in `GameScreen.module.css`: ink toward the head and the foot, a shade behind the board, the colour
// drawn in a little, and the whole faded into the page at its edges.
@fragment
fn fs_page(in: PageOut) -> @location(0) vec4<f32> {
    let uv = in.uv;
    var c = textureSampleLevel(picture, picture_sampler, uv, 0.0);
    let head = mix(0.85, 0.15, clamp(uv.y / 0.18, 0.0, 1.0));
    let foot = mix(0.15, 0.9, clamp((uv.y - 0.82) / 0.18, 0.0, 1.0));
    let ink = max(head, foot);
    c = over(vec4<f32>(INK * ink, ink), c);
    let shade = 0.38 * (1.0 - clamp(length((uv - vec2<f32>(0.5, 0.51)) / vec2<f32>(0.52, 0.44)), 0.0, 1.0));
    c = over(vec4<f32>(vec3<f32>(0.0471, 0.0627, 0.0863) * shade, shade), c);
    var rgb = c.rgb / max(c.a, 1e-4);
    let grey = dot(rgb, vec3<f32>(0.213, 0.715, 0.072));
    rgb = clamp(mix(vec3<f32>(grey), rgb, 0.8), vec3<f32>(0.0), vec3<f32>(1.0));
    rgb = clamp((rgb - 0.5) * 1.04 + 0.5, vec3<f32>(0.0), vec3<f32>(1.0));
    let r = length((uv - 0.5) / vec2<f32>(1.1, 1.0));
    let mask = mix(mix(1.0, 0.85, clamp((r - 0.2) / 0.35, 0.0, 1.0)), 0.0, clamp((r - 0.55) / 0.45, 0.0, 1.0));
    let out = mix(INK, rgb, c.a * mask);
    if (page.linear_out > 0.5) {
        return vec4<f32>(select(pow((out + 0.055) / 1.055, vec3<f32>(2.4)), out / 12.92, out <= vec3<f32>(0.04045)), 1.0);
    }
    return vec4<f32>(out, 1.0);
}
