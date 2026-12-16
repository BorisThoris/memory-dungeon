#version 300 es
// One instanced quad per card: position, flip angle, pop scale, face, Fever glow, alpha, suit.
in vec2 a_quad;
in vec4 a_i0; // x, y, angle, scale
in vec4 a_i1; // face, glow, alpha, suit
uniform vec2 u_view;  // canvas size in px
uniform vec2 u_cell;  // cell size in px
uniform float u_atlasCols;
out vec2 v_uv;
out float v_glow;
out float v_alpha;
out float v_suit;
void main() {
    float c = cos(a_i0.z);
    bool showFace = c < 0.0;
    vec2 size = u_cell * 0.88 * a_i0.w;
    vec2 px = a_i0.xy + a_quad * size * vec2(abs(c), 1.0);
    gl_Position = vec4(px.x / u_view.x * 2.0 - 1.0, 1.0 - px.y / u_view.y * 2.0, 0.0, 1.0);
    float idx = showFace ? a_i1.x : 1024.0;
    vec2 cell = vec2(mod(idx, u_atlasCols), floor(idx / u_atlasCols));
    v_uv = (cell + a_quad + 0.5) / vec2(u_atlasCols, ceil(1025.0 / u_atlasCols));
    v_glow = a_i1.y; v_alpha = a_i1.z; v_suit = a_i1.w;
}
