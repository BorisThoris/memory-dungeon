import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { PIXEL_RGB } from './pixelPalette';

/**
 * The board in the pixel palette. With Pixel art on, the board draws into a target at its pixel resolution
 * (`pixelBoardDpr`), then this pass puts every pixel on the nearest of the kit's 32 colours through a 4x4 ordered
 * dither, and cuts its alpha to in or out on the same dither. So everything the board draws (a card burning up,
 * running to water, sprouting, the sparks, the glows, a meteor) comes out in the palette with hard pixel edges,
 * without a pixel version of each effect's shader. Taking over the frame (`useFrame` priority 1) stops R3F's own
 * render; the pass draws the scene itself.
 */
const VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uScene;
uniform vec2 uSize;
uniform vec3 uPalette[${PIXEL_RGB.length}];
uniform float uSpread;

float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16];
  m[0] = 0.0; m[1] = 8.0; m[2] = 2.0; m[3] = 10.0;
  m[4] = 12.0; m[5] = 4.0; m[6] = 14.0; m[7] = 6.0;
  m[8] = 3.0; m[9] = 11.0; m[10] = 1.0; m[11] = 9.0;
  m[12] = 15.0; m[13] = 7.0; m[14] = 13.0; m[15] = 5.0;
  float v = 0.0;
  for (int k = 0; k < 16; k++) if (k == i) v = m[k];
  return (v + 0.5) / 16.0;
}

vec3 toSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 cell = floor(vUv * uSize);
  vec4 src = texture2D(uScene, (cell + 0.5) / uSize);
  float b = bayer4(cell);
  // The board blends onto a clear target, so its colour arrives multiplied by its alpha.
  if (src.a < 0.04 || src.a < b * 0.9) discard;
  vec3 colour = toSrgb(src.rgb / max(src.a, 0.001));
  colour += (b - 0.5) * uSpread;
  vec3 best = uPalette[0];
  float bestD = 1e9;
  for (int k = 0; k < ${PIXEL_RGB.length}; k++) {
    vec3 d = colour - uPalette[k];
    // Weighted toward green, as the eye is: keeps skin, gold and paper on the right rung.
    float dist = dot(d * d, vec3(0.30, 0.59, 0.11));
    if (dist < bestD) {
      bestD = dist;
      best = uPalette[k];
    }
  }
  gl_FragColor = vec4(best, 1.0);
}
`;

/** How far the dither nudges a colour before it is matched, as a share of full scale. */
const DITHER_SPREAD = 0.09;

export function PixelPalettePass() {
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);
  const pass = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, { depthBuffer: true });
    target.texture.minFilter = NearestFilter;
    target.texture.magFilter = NearestFilter;
    target.texture.generateMipmaps = false;
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uScene: { value: target.texture },
        uSize: { value: new Vector2(1, 1) },
        uPalette: { value: PIXEL_RGB.map(([r, g, b]) => new Vector3(r / 255, g / 255, b / 255)) },
        uSpread: { value: DITHER_SPREAD },
      },
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new Scene();
    scene.add(quad);
    return { target, material, quad, scene, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, []);

  useEffect(() => {
    const width = Math.max(1, Math.round(size.width * dpr));
    const height = Math.max(1, Math.round(size.height * dpr));
    pass.target.setSize(width, height);
    (pass.material.uniforms.uSize.value as Vector2).set(width, height);
  }, [pass, size.width, size.height, dpr]);

  useEffect(
    () => () => {
      pass.target.dispose();
      pass.material.dispose();
      pass.quad.geometry.dispose();
    },
    [pass]
  );

  useFrame((state) => {
    const renderer = state.gl;
    renderer.setRenderTarget(pass.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(state.scene, state.camera);
    renderer.setRenderTarget(null);
    renderer.clear(true, true, true);
    renderer.render(pass.scene, pass.camera);
  }, 1);

  return null;
}
