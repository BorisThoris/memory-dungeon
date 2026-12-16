#version 300 es
precision mediump float;
in float v_life; in vec2 v_q;
out vec4 o;
void main() {
    float d = 1.0 - length(v_q) * 2.0;
    o = vec4(mix(vec3(1., .2, .05), vec3(1., .85, .3), v_life) * max(d, 0.0) * v_life, 0.0);
}
