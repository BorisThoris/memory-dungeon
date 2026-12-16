#version 300 es
precision mediump float;
in vec2 v_uv; in float v_glow; in float v_alpha; in float v_suit;
uniform sampler2D u_atlas;
out vec4 o;
void main() {
    vec4 t = texture(u_atlas, v_uv);
    vec3 tint = v_suit < 0.5 ? vec3(1.0, .45, .2) : v_suit < 1.5 ? vec3(.2, .6, 1.0) : v_suit < 2.5 ? vec3(.3, .9, .4) : vec3(.85, .8, .7);
    o = vec4(t.rgb + tint * v_glow * .35, t.a * v_alpha);
}
