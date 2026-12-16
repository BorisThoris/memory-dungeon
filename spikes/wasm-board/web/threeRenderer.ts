/*
 * The same board through three.js, without React: one instanced mesh for the cards and one for the
 * particles, the same shaders. This is candidate (a)'s "move the board off React" in its leanest form.
 */
import * as THREE from 'three';
import cardVert from '../shaders/card.vert';
import cardFrag from '../shaders/card.frag';
import particleVert from '../shaders/particle.vert';
import particleFrag from '../shaders/particle.frag';
import { CARD_FLOATS, MAX_PARTICLES, N, PARTICLE_FLOATS } from './sim';

const strip = (src: string) => src.replace(/^#version.*\n/, '');

export class ThreeRenderer {
    private renderer: THREE.WebGLRenderer;
    private scene = new THREE.Scene();
    private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private cardAttrs: THREE.InstancedInterleavedBuffer;
    private partAttrs: THREE.InstancedInterleavedBuffer;
    private partGeo: THREE.InstancedBufferGeometry;

    constructor(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement, cellW: number, cellH: number) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(canvas.width, canvas.height, false);
        this.renderer.setClearColor(new THREE.Color(.06, .05, .08), 1);
        const quad = new THREE.BufferAttribute(new Float32Array([-.5, -.5, .5, -.5, -.5, .5, -.5, .5, .5, -.5, .5, .5]), 2);
        const view = { value: new THREE.Vector2(canvas.width, canvas.height) };

        const tex = new THREE.CanvasTexture(atlas);
        tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
        const cardGeo = new THREE.InstancedBufferGeometry();
        cardGeo.setAttribute('a_quad', quad);
        // three takes a non-indexed draw's vertex count from `position`; the shaders never read it.
        cardGeo.setAttribute('position', quad);
        this.cardAttrs = new THREE.InstancedInterleavedBuffer(new Float32Array(N * CARD_FLOATS), CARD_FLOATS, 1);
        this.cardAttrs.setUsage(THREE.DynamicDrawUsage);
        cardGeo.setAttribute('a_i0', new THREE.InterleavedBufferAttribute(this.cardAttrs, 4, 0));
        cardGeo.setAttribute('a_i1', new THREE.InterleavedBufferAttribute(this.cardAttrs, 4, 4));
        cardGeo.instanceCount = N;
        const cardMat = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3, vertexShader: strip(cardVert), fragmentShader: strip(cardFrag), transparent: true, depthTest: false,
            uniforms: { u_view: view, u_cell: { value: new THREE.Vector2(cellW, cellH) }, u_atlasCols: { value: 32 }, u_atlas: { value: tex } }
        });
        const cards = new THREE.Mesh(cardGeo, cardMat);
        cards.frustumCulled = false;
        this.scene.add(cards);

        this.partGeo = new THREE.InstancedBufferGeometry();
        this.partGeo.setAttribute('a_quad', quad);
        this.partGeo.setAttribute('position', quad);
        this.partAttrs = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX_PARTICLES * PARTICLE_FLOATS), PARTICLE_FLOATS, 1);
        this.partAttrs.setUsage(THREE.DynamicDrawUsage);
        this.partGeo.setAttribute('a_p', new THREE.InterleavedBufferAttribute(this.partAttrs, 4, 0));
        const partMat = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3, vertexShader: strip(particleVert), fragmentShader: strip(particleFrag),
            transparent: true, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { u_view: view }
        });
        const parts = new THREE.Mesh(this.partGeo, partMat);
        parts.frustumCulled = false; parts.renderOrder = 1;
        this.scene.add(parts);
    }

    draw(cards: Float32Array, particles: Float32Array, particleCount: number): void {
        (this.cardAttrs.array as Float32Array).set(cards);
        this.cardAttrs.needsUpdate = true;
        (this.partAttrs.array as Float32Array).set(particles.subarray(0, particleCount * PARTICLE_FLOATS));
        this.partAttrs.clearUpdateRanges();
        this.partAttrs.addUpdateRange(0, Math.max(1, particleCount * PARTICLE_FLOATS));
        this.partAttrs.needsUpdate = true;
        this.partGeo.instanceCount = particleCount;
        this.renderer.render(this.scene, this.camera);
    }
}
