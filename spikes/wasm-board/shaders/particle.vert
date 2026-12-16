#version 300 es
in vec2 a_quad;
in vec4 a_p; // x, y, size, life
uniform vec2 u_view;
out float v_life; out vec2 v_q;
void main() {
    vec2 px = a_p.xy + a_quad * a_p.z * 2.0;
    gl_Position = vec4(px.x / u_view.x * 2.0 - 1.0, 1.0 - px.y / u_view.y * 2.0, 0.0, 1.0);
    v_life = a_p.w; v_q = a_quad;
}
