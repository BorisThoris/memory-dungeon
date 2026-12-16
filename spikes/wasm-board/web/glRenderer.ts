/* Raw WebGL2 renderer in TypeScript: two instanced draws a frame, the same calls `rust/src/lib.rs` makes. */
import cardVert from '../shaders/card.vert';
import cardFrag from '../shaders/card.frag';
import particleVert from '../shaders/particle.vert';
import particleFrag from '../shaders/particle.frag';
import { CARD_FLOATS, MAX_PARTICLES, N, PARTICLE_FLOATS } from './sim';

const ATLAS_COLS = 32;

const program = (gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
};

export class GlRenderer {
    private gl: WebGL2RenderingContext;
    private cardProg: WebGLProgram; private partProg: WebGLProgram;
    private cardVao: WebGLVertexArrayObject; private partVao: WebGLVertexArrayObject;
    private cardBuf: WebGLBuffer; private partBuf: WebGLBuffer;

    constructor(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement, private cellW: number, private cellH: number) {
        const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })!;
        this.gl = gl;
        this.cardProg = program(gl, cardVert, cardFrag);
        this.partProg = program(gl, particleVert, particleFrag);
        const quad = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, -.5, .5, .5, -.5, .5, .5]), gl.STATIC_DRAW);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const vao = (prog: WebGLProgram, buf: WebGLBuffer, attrs: [string, number][], stride: number) => {
            const v = gl.createVertexArray()!;
            gl.bindVertexArray(v);
            gl.bindBuffer(gl.ARRAY_BUFFER, quad);
            const q = gl.getAttribLocation(prog, 'a_quad');
            gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            for (const [name, offset] of attrs) {
                const loc = gl.getAttribLocation(prog, name);
                gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride * 4, offset * 4);
                gl.vertexAttribDivisor(loc, 1);
            }
            gl.bindVertexArray(null);
            return v;
        };
        this.cardBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cardBuf);
        gl.bufferData(gl.ARRAY_BUFFER, N * CARD_FLOATS * 4, gl.DYNAMIC_DRAW);
        this.partBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
        gl.bufferData(gl.ARRAY_BUFFER, MAX_PARTICLES * PARTICLE_FLOATS * 4, gl.DYNAMIC_DRAW);
        this.cardVao = vao(this.cardProg, this.cardBuf, [['a_i0', 0], ['a_i1', 4]], CARD_FLOATS);
        this.partVao = vao(this.partProg, this.partBuf, [['a_p', 0]], PARTICLE_FLOATS);
        gl.useProgram(this.cardProg);
        gl.uniform2f(gl.getUniformLocation(this.cardProg, 'u_view'), canvas.width, canvas.height);
        gl.uniform2f(gl.getUniformLocation(this.cardProg, 'u_cell'), this.cellW, this.cellH);
        gl.uniform1f(gl.getUniformLocation(this.cardProg, 'u_atlasCols'), ATLAS_COLS);
        gl.useProgram(this.partProg);
        gl.uniform2f(gl.getUniformLocation(this.partProg, 'u_view'), canvas.width, canvas.height);
        gl.enable(gl.BLEND);
    }

    draw(cards: Float32Array, particles: Float32Array, particleCount: number): void {
        const gl = this.gl;
        gl.clearColor(.06, .05, .08, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.cardProg);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cardBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, cards);
        gl.bindVertexArray(this.cardVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, N);
        if (particleCount > 0) {
            gl.useProgram(this.partProg);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, particles, 0, particleCount * PARTICLE_FLOATS);
            gl.bindVertexArray(this.partVao);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, particleCount);
        }
        gl.bindVertexArray(null);
    }
}
