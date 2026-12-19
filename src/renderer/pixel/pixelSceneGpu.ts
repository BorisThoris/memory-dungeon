import { BAYER4, PIXEL_DREAD_TABLE, PIXEL_LADDER, PIXEL_RGB, PIXEL_TINT_TABLE } from './pixelPalette';

/**
 * The pixel room's lighting on the GPU (WebGL2). The scene draws each frame as palette indices on the CPU, which is
 * cheap, and lists its lamps; this shader does the per-pixel work: every lamp's light, the palette-ladder rung with
 * its thin dithered seam, the coloured tints, dread, and the final colour. It computes exactly what
 * `PixelRealmScene`'s CPU fallback does, so a device without WebGL2 sees the same room.
 *
 * Lamps arrive in a float texture (x, y, radius, strength) with their tint in a second row, in the order the scene
 * lit them: a tint is decided lamp by lamp, as on the CPU.
 */
export const MAX_GPU_LAMPS = 512;

const VERTEX = `#version 300 es
in vec2 pos;
void main() { gl_Position = vec4(pos, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D indices;
uniform highp sampler2D lamps;
uniform highp usampler2D lut;
uniform int lampCount;
uniform int height;
uniform float amb;
uniform float flash;
uniform float dread;
uniform float spread;
uniform bool lighting;
const int BAYER[16] = int[16](${BAYER4.join(', ')});
out vec4 colour;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  p.y = height - 1 - p.y;
  int ix = int(texelFetch(indices, p, 0).r);
  float b = 0.5 + ((float(BAYER[(p.y & 3) * 4 + (p.x & 3)]) + 0.5) / 16.0 - 0.5) * spread;
  float l = 0.0;
  float tw = 0.0;
  int tid = 0;
  vec2 here = vec2(p);
  for (int i = 0; i < ${MAX_GPU_LAMPS}; i++) {
    if (i >= lampCount) break;
    vec4 lamp = texelFetch(lamps, ivec2(i, 0), 0);
    vec2 d = here - lamp.xy;
    float d2 = dot(d, d) / (lamp.z * lamp.z);
    if (d2 >= 1.0) continue;
    float v = lamp.w * (1.0 - d2);
    l += v;
    float ti = texelFetch(lamps, ivec2(i, 1), 0).r;
    if (ti >= 0.0 && v > tw * 0.6) {
      tw = max(tw, v);
      tid = int(ti);
    }
  }
  int rung = 3;
  if (lighting) {
    rung = int(clamp(floor(amb + min(l, 3.2) + 3.0 + b), 0.0, 4.0));
    if (rung > 3 && flash < 0.5 && l < 2.8) rung = 3;
  }
  int c = int(texelFetch(lut, ivec2(ix, rung), 0).r);
  if (lighting && tw > 0.0 && b < min(0.85, tw * 0.55)) c = int(texelFetch(lut, ivec2(c, 5 + tid), 0).r);
  if (dread > 0.0 && b < dread) c = int(texelFetch(lut, ivec2(c, 15), 0).r);
  uvec4 rgb = texelFetch(lut, ivec2(c, 16), 0);
  colour = vec4(vec3(rgb.rgb) / 255.0, 1.0);
}`;

/** Rows of the lookup texture: 0-4 the ladder's rungs, 5-14 the tints, 15 dread, 16 the palette's RGB. */
const LUT_ROWS = 17;

export interface GpuShadeFrame {
  indices: Uint8Array;
  lamps: Float32Array;
  lampCount: number;
  amb: number;
  flash: number;
  dread: number;
  spread: number;
  lighting: boolean;
}

export class PixelSceneGpu {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly indexTex: WebGLTexture;
  private readonly lampTex: WebGLTexture;
  private readonly lutTex: WebGLTexture;
  private readonly uniforms: Record<string, WebGLUniformLocation | null>;

  /** A GPU renderer on `canvas`, or null where WebGL2 is missing or the shader will not build. */
  static create(canvas: HTMLCanvasElement, width: number, height: number): PixelSceneGpu | null {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;
    try {
      return new PixelSceneGpu(gl, width, height);
    } catch {
      return null;
    }
  }

  private constructor(
    gl: WebGL2RenderingContext,
    private readonly width: number,
    private readonly height: number
  ) {
    this.gl = gl;
    this.program = link(gl, VERTEX, FRAGMENT);
    gl.useProgram(this.program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(this.program, 'pos');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    this.indexTex = texture(gl, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, width, height, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, null);
    this.lampTex = texture(gl, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX_GPU_LAMPS, 2, 0, gl.RGBA, gl.FLOAT, null);
    this.lutTex = texture(gl, 2);
    const n = PIXEL_RGB.length;
    const lut = new Uint8Array(n * LUT_ROWS * 4);
    const put = (row: number, col: number, r: number, g = 0, b = 0): void => {
      lut.set([r, g, b, 255], (row * n + col) * 4);
    };
    for (let c = 0; c < n; c++) {
      for (let rung = 0; rung < 5; rung++) put(rung, c, PIXEL_LADDER[c][rung]);
      PIXEL_TINT_TABLE.forEach((table, t) => put(5 + t, c, table[c]));
      put(15, c, PIXEL_DREAD_TABLE[c]);
      put(16, c, ...PIXEL_RGB[c]);
    }
    if (PIXEL_TINT_TABLE.length > 10) throw new Error('pixel scene gpu: too many tints');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, n, LUT_ROWS, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, lut);

    const names = ['indices', 'lamps', 'lut', 'lampCount', 'height', 'amb', 'flash', 'dread', 'spread', 'lighting'];
    this.uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(this.program, name)]));
    gl.uniform1i(this.uniforms.indices, 0);
    gl.uniform1i(this.uniforms.lamps, 1);
    gl.uniform1i(this.uniforms.lut, 2);
    gl.uniform1i(this.uniforms.height, height);
    gl.viewport(0, 0, width, height);
  }

  render(frame: GpuShadeFrame): void {
    const { gl, uniforms: u } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.indexTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, gl.RED_INTEGER, gl.UNSIGNED_BYTE, frame.indices);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lampTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_GPU_LAMPS, 2, gl.RGBA, gl.FLOAT, frame.lamps);
    gl.uniform1i(u.lampCount, Math.min(MAX_GPU_LAMPS, frame.lampCount));
    gl.uniform1f(u.amb, frame.amb);
    gl.uniform1f(u.flash, frame.flash);
    gl.uniform1f(u.dread, frame.dread);
    gl.uniform1f(u.spread, frame.spread);
    gl.uniform1i(u.lighting, frame.lighting ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** What the browser calls the GPU, for the fail-closed checks of headless captures. */
  rendererName(): string {
    const info = this.gl.getExtension('WEBGL_debug_renderer_info');
    return info ? String(this.gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  }
}

function texture(gl: WebGL2RenderingContext, unit: number): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('pixel scene gpu: no texture');
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const compile = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('pixel scene gpu: no shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'compile');
    return shader;
  };
  const program = gl.createProgram();
  if (!program) throw new Error('pixel scene gpu: no program');
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
  return program;
}
