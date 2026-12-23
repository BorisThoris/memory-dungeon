// The board's cards (cards/mod.rs): every quad of every card, in one instanced draw.
// Colours come in as sRGB and are blended by the target: `soft` makes a see-through colour look as it does on a
// 2D canvas, which blends the sRGB numbers themselves.

const PI: f32 = 3.14159265;
const CARD: vec2<f32> = vec2<f32>(0.74, 1.08);
// The card atlas (atlas.rs).
const ATLAS: f32 = 2048.0;
const CELL: vec2<f32> = vec2<f32>(204.0, 292.0);
const GUTTER: f32 = 8.0;
const CONTENT: vec2<f32> = vec2<f32>(188.0, 276.0);
const PANEL: vec2<f32> = vec2<f32>(188.0, 214.0);
const COLUMNS: u32 = 10u;
// The camera's distance, in card widths: smaller turns a card more boldly.
const EYE: f32 = 6.0;

struct Globals {
    viewport: vec2<f32>,
    time: f32,
    // 1 when the target is not an sRGB format, so the shader encodes the output itself.
    encode_srgb: f32,
};

@group(0) @binding(0) var<uniform> g: Globals;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var smooth_sampler: sampler;
@group(0) @binding(3) var marks: texture_2d<f32>;

struct CardIn {
    @location(0) center: vec2<f32>,
    @location(1) size: vec2<f32>,
    // Turn, tilt, lift, pitch.
    @location(2) pose: vec4<f32>,
    @location(3) area: vec4<f32>,
    @location(4) uv: vec4<f32>,
    @location(5) params: vec2<f32>,
    @location(6) color: vec4<f32>,
    @location(7) glow: vec4<f32>,
    @location(8) kind: u32,
};

struct CardOut {
    @builtin(position) pos: vec4<f32>,
    // Where on the card, 0..1, and where in the texture.
    @location(0) at: vec2<f32>,
    @location(1) uv: vec2<f32>,
    // The mark's own two numbers, then the quad's half size in card units.
    @location(2) @interpolate(flat) params: vec4<f32>,
    @location(3) @interpolate(flat) color: vec4<f32>,
    @location(4) @interpolate(flat) glow: vec4<f32>,
    @location(5) @interpolate(flat) kind: u32,
    // How far the card has turned from facing the player, -PI/2 .. PI/2.
    @location(6) @interpolate(flat) angle: f32,
    // Where in the quad, -1..1.
    @location(7) corner: vec2<f32>,
};

@vertex
fn vs_card(@builtin(vertex_index) vi: u32, c: CardIn) -> CardOut {
    let corner = vec2<f32>(f32(vi & 1u), f32((vi >> 1u) & 1u));
    let at = c.area.xy + corner * c.area.zw;
    let angle = (c.pose.x - select(0.0, 1.0, c.pose.x > 0.5)) * PI;
    let flat_at = (at - 0.5) * c.size;
    // Turned about its upright, then leaned back about its middle.
    var p = vec3<f32>(flat_at.x * cos(angle), flat_at.y, flat_at.x * sin(angle));
    p = vec3<f32>(p.x, p.y * cos(c.pose.w), p.z - p.y * sin(c.pose.w));
    let grown = p.xy * (1.0 + c.pose.z + 0.08 * abs(sin(c.pose.x * PI)));
    let s = sin(c.pose.y);
    let k = cos(c.pose.y);
    let w = 1.0 + p.z / (EYE * c.size.x);
    let offset = vec2<f32>(grown.x * k - grown.y * s, grown.x * s + grown.y * k) / w;
    let ndc = (c.center + offset) / g.viewport * 2.0 - 1.0;
    var out: CardOut;
    // Times w, so the picture is squeezed as the card recedes.
    out.pos = vec4<f32>(ndc.x * w, -ndc.y * w, 0.0, w);
    out.at = at;
    // A face's picture is its dark panel, which covers this part of the card (bake-cards' table).
    let part = select(vec4<f32>(0.0, 0.0, 1.0, 1.0), vec4<f32>(0.0547, 0.0455, 0.8906, 0.9091), (c.kind & 0xffu) == 2u);
    out.uv = c.uv.xy + (corner - part.xy) / part.zw * c.uv.zw;
    out.params = vec4<f32>(c.params, c.area.zw * CARD * 0.5);
    out.color = c.color;
    out.glow = c.glow;
    out.kind = c.kind;
    out.angle = angle;
    out.corner = corner * 2.0 - 1.0;
    return out;
}

fn linear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}

// The alpha that, blended in linear light, looks as `a` does on a canvas: a dark film darkens more, a pale one less.
fn soft(rgb: vec3<f32>, a: f32) -> f32 {
    let light = clamp(dot(rgb, vec3<f32>(0.3, 0.59, 0.11)), 0.0, 1.0);
    return mix(1.0 - pow(1.0 - a, 2.2), pow(a, 1.6), pow(light, 0.6));
}

fn finish(rgb: vec3<f32>, a: f32, added: f32) -> vec4<f32> {
    var c = rgb;
    if (g.encode_srgb > 0.5) {
        c = pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2));
    }
    return vec4<f32>(c * a, a * (1.0 - added));
}

fn rounded(p: vec2<f32>, half: vec2<f32>, radius: f32) -> f32 {
    let r = min(radius, min(half.x, half.y));
    let q = abs(p) - half + r;
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn cell_uv(cell: u32, uv: vec2<f32>, size: vec2<f32>) -> vec2<f32> {
    let origin = vec2<f32>(f32(cell % COLUMNS), f32(cell / COLUMNS)) * CELL + GUTTER;
    return (origin + uv * size) / ATLAS;
}

fn atlas_at(cell: u32, uv: vec2<f32>, size: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec4<f32> {
    let k = size / ATLAS;
    return textureSampleGrad(atlas, smooth_sampler, cell_uv(cell, uv, size), dx * k, dy * k);
}

// The hairlines of an element's back (cardBackInk.ts): a rosette round the rune, a rule inside the border, hatching in
// two corners. Lines keep their weight on a small card by the pixel's own width.
fn back_ink(p: vec2<f32>, code: f32, px: f32) -> f32 {
    let whole = floor(code);
    let petals = 5.0 + whole % 4.0;
    let hatch_at = (floor(whole / 4.0) * 0.25 + 0.125) * PI;
    let phase = fract(code) * 2.0 * PI;
    let w = 0.0022;
    let q = vec2<f32>(p.x, p.y + 0.0216);
    let r = length(q);
    let theta = atan2(-q.y, q.x);
    var ink = 0.0;
    for (var strand = 0; strand < 2; strand = strand + 1) {
        let ring = 0.178 + 0.014 * sin(petals * theta + phase + f32(strand) * PI / petals);
        ink = max(ink, 1.0 - smoothstep(w * 0.4, w + px, abs(r - ring)));
    }
    let b = abs(p) - (CARD * 0.5 - vec2<f32>(0.088));
    let box = length(max(b, vec2<f32>(0.0))) + min(max(b.x, b.y), 0.0) - 0.026;
    ink = max(ink, (1.0 - smoothstep(w * 0.4, w + px, abs(box))) * 0.8);
    let dir = vec2<f32>(cos(hatch_at), sin(hatch_at));
    let corner = step(1.34, abs(p.x) / (CARD.x * 0.5) + abs(p.y) / (CARD.y * 0.5)) * step(0.0, -p.x * p.y * sign(dir.x)) * step(box, -0.008);
    let hatch = abs(fract(dot(vec2<f32>(p.x, -p.y), vec2<f32>(-dir.y, dir.x)) / 0.016) - 0.5) * 0.016;
    return max(ink, corner * (1.0 - smoothstep(w * 0.3, w + px, hatch)) * 0.55);
}

fn hash(p: vec2<f32>) -> f32 {
    return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.547);
}

fn noise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let top = mix(hash(i), hash(i + vec2<f32>(1.0, 0.0)), u.x);
    let low = mix(hash(i + vec2<f32>(0.0, 1.0)), hash(i + vec2<f32>(1.0, 1.0)), u.x);
    return mix(top, low, u.y);
}

fn cracks(p: vec2<f32>, amount: f32, px: f32) -> f32 {
    let bent = p + 0.05 * vec2<f32>(noise(p * 14.0), noise(p * 14.0 + 7.0));
    let line = abs(noise(bent * 6.0) - 0.5) / 6.0;
    let from_edge = max(abs(p.x) / 0.37, abs(p.y) / 0.54);
    let reach = smoothstep(1.0 - amount, 1.15 - amount * 0.9, from_edge);
    return (1.0 - smoothstep(0.002, 0.005 + px, line)) * reach;
}

fn ink_color(suit: u32) -> vec3<f32> {
    if (suit == 1u) { return vec3<f32>(1.0, 0.824, 0.471); }
    if (suit == 2u) { return vec3<f32>(0.784, 0.961, 1.0); }
    if (suit == 3u) { return vec3<f32>(0.863, 0.980, 0.588); }
    return vec3<f32>(1.0);
}

@fragment
fn fs_card(in: CardOut) -> @location(0) vec4<f32> {
    let dx = dpdx(in.at);
    let dy = dpdy(in.at);
    let udx = dpdx(in.uv);
    let udy = dpdy(in.uv);
    let kind = in.kind & 0xffu;
    // Card units from the middle, and one pixel in them.
    let p = (in.at - 0.5) * CARD;
    let px = max(length(vec2<f32>(dx.x, dy.x)) * CARD.x, length(vec2<f32>(dx.y, dy.y)) * CARD.y);
    // A turning card's light: the side that comes forward brightens, and a gleam runs over it.
    let turned = sin(in.angle);
    let gleam = exp(-pow((in.at.x - 0.5 + in.at.y * 0.25 - 0.125) * 3.0 + turned * 2.2, 2.0) * 3.0) * abs(turned) * 0.55;
    let light = 1.0 - 0.45 * abs(turned) + 0.3 * turned * (in.at.x - 0.5);

    if (kind <= 2u) {
        var c: vec3<f32>;
        var cut: f32;
        let suit = (in.kind >> 8u) & 7u;
        if (kind == 1u) {
            let back = textureSampleGrad(marks, smooth_sampler, in.uv, udx, udy);
            c = mix(back.rgb, linear(ink_color(suit)), back_ink(p, in.params.x, px));
            if (in.params.y > 0.0) {
                // The Colossus: its stone cracks from the edges inwards with every hit, and the element shines through.
                let crack = cracks(p, in.params.y, px);
                c = mix(c, linear(ink_color(suit)) * 1.4, crack);
            }
            // The painted back shows round the element's, as it does under it in the game.
            let under = atlas_at(0u, in.at, CONTENT, dx, dy).rgb;
            c = mix(under, c, back.a);
        } else if (kind == 0u) {
            c = atlas_at(0u, in.at, CONTENT, dx, dy).rgb;
        } else {
            c = atlas_at(1u, in.at, CONTENT, dx, dy).rgb;
            let panelled = (in.kind & 2048u) != 0u;
            if (panelled) {
                let panel = textureSampleGrad(marks, smooth_sampler, in.uv, udx, udy);
                // Only the panel's own box: its uv leaves the sheet's picture beyond it.
                let inside = step(abs(p.x), 0.329) * step(abs(p.y), 0.489);
                c = mix(c, panel.rgb, soft(panel.rgb, panel.a * 0.93) * inside);
            }
            // The illustration (cardIllustrationRect.ts), cropped to fill its window, darker towards its edges.
            let w0 = vec2<f32>(0.13, 0.11);
            let w1 = vec2<f32>(0.87, 0.69);
            let span = (w1 - w0) * CARD;
            let fill = PANEL.x / PANEL.y / (span.x / span.y);
            let crop = select(vec2<f32>(1.0 / fill, 1.0), vec2<f32>(1.0, fill), fill < 1.0);
            let q = (in.at - w0) / (w1 - w0);
            let puv = clamp((q - 0.5) * crop + 0.5, vec2<f32>(0.0), vec2<f32>(1.0));
            let k = crop / (w1 - w0);
            var art = atlas_at(in.kind >> 16u, puv, PANEL, dx * k, dy * k).rgb;
            let mid = (w0 + w1) * 0.5 * CARD - CARD * 0.5;
            let away = length(p - mid);
            let reach = max(span.x, span.y) * 0.58;
            art = art * (1.0 - 0.5 * smoothstep(reach * 0.66, reach, away));
            let window = rounded(p - mid, span * 0.5, 0.024);
            c = mix(c, art, 0.95 * clamp(0.5 - window / px, 0.0, 1.0));
            if (panelled) {
                c = c * (1.0 - 0.35 * smoothstep(0.2, 0.52, length(p - vec2<f32>(0.0, -0.19))));
            }
        }
        // The art is a card on black: its own rounded outline is cut out here.
        let outline = rounded(p, vec2<f32>(0.3367, 0.5324) * vec2<f32>(1.06, 1.0), 0.026);
        cut = clamp(0.5 - outline / px, 0.0, 1.0);
        if (in.glow.a > 0.0) {
            // The element's quiet rim (ElementCardMaterial.tsx).
            let e = abs(in.at * 2.0 - 1.0) - vec2<f32>(0.84, 0.88);
            let d = length(max(e, vec2<f32>(0.0))) + min(max(e.x, e.y), 0.0) - 0.08;
            let aa = max(px * 2.7, 0.004);
            let edge = 1.0 - smoothstep(0.015 - aa, 0.015 + aa, abs(d + 0.025));
            c = mix(c, linear(in.glow.rgb), edge * in.glow.a);
        }
        c = c * linear(in.color.rgb) * light + vec3<f32>(1.0, 0.92, 0.75) * gleam;
        return finish(c, cut * in.color.a, 0.0);
    }
    if (kind == 3u) {
        let m = textureSampleGrad(marks, smooth_sampler, in.uv, udx, udy);
        let rgb = m.rgb * linear(in.color.rgb);
        return finish(rgb * light, soft(rgb, m.a * in.color.a), 0.0);
    }
    if (kind == 4u) {
        let d = abs(rounded(p, CARD * 0.5 + in.params.x, 0.094 + in.params.x * 0.4)) - in.params.y;
        return finish(linear(in.color.rgb), soft(in.color.rgb, clamp(0.5 - d / px, 0.0, 1.0) * in.color.a), 0.0);
    }
    if (kind == 5u) {
        // The strokes of `paintEmpowered`, wide and faint to thin and full.
        let d = abs(rounded(p, CARD * 0.5 - 0.023, 0.057));
        var a = 0.0;
        a = a + 0.22 * (1.0 - smoothstep(0.040, 0.054, d));
        a = a + (1.0 - a) * 0.45 * (1.0 - smoothstep(0.022, 0.033, d));
        a = a + (1.0 - a) * 0.8 * (1.0 - smoothstep(0.011, 0.018, d));
        a = a + (1.0 - a) * (1.0 - smoothstep(0.003, 0.009, d));
        let breath = select(0.7 + 0.3 * sin(g.time * 3.2), 0.95, in.params.x > 0.5);
        return finish(linear(in.color.rgb), pow(a, 1.6) * breath * in.color.a, 1.0);
    }
    if (kind == 8u) {
        // Fire round the card: tongues that climb from its edge. `params` is how much of it there is and its own clock.
        let d = rounded(p, vec2<f32>(0.36, 0.53), 0.05);
        let flow = vec2<f32>(p.x * 9.0, p.y * 7.0 + in.params.y);
        let n = noise(flow) * 0.65 + noise(flow * 2.3 + 3.0) * 0.35;
        // It reaches higher over the top edge than at the sides.
        let up = 0.55 + 0.9 * smoothstep(0.1, -0.55, p.y);
        let reach = 0.13 * in.params.x * up;
        let body = 1.0 - smoothstep(0.0, 1.0, d / max(reach, 0.001) + (n - 0.35) * 1.5);
        let inside = smoothstep(-0.075, -0.005, d);
        let a = body * inside * clamp(in.params.x * 1.4, 0.0, 1.0) * in.color.a;
        let hot = mix(linear(in.color.rgb), linear(in.glow.rgb), clamp(body * n * 1.5, 0.0, 1.0));
        return finish(hot * 1.3, a, 0.75);
    }
    if (kind == 9u) {
        // A soft round light, adding to what is under it.
        let r = clamp(1.0 - length(in.corner), 0.0, 1.0);
        return finish(linear(in.color.rgb), r * r * in.color.a, 1.0);
    }
    let unit = in.params.zw;
    if (kind == 6u) {
        // The quad holds the box and its soft edge.
        let d = rounded(in.corner * unit, unit - in.params.y, in.params.x);
        let a = select(clamp(0.5 - d / px, 0.0, 1.0), 1.0 - smoothstep(-in.params.y, in.params.y, d), in.params.y > 0.0);
        return finish(linear(in.color.rgb), soft(in.color.rgb, a * in.color.a), 0.0);
    }
    let d = (abs(in.corner.x) + abs(in.corner.y) - 1.0) * min(unit.x, unit.y);
    return finish(linear(in.color.rgb), clamp(0.5 - d / px, 0.0, 1.0) * in.color.a, 0.0);
}
