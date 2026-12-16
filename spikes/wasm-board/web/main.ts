/*
 * Spike host page: `?impl=wasm|ts|three`. Same canvas (1280 x 800, DPR 1), same atlas, same simulation,
 * same shaders; only the language of the simulation and the path to WebGL differ.
 * The harness drives it through `window.__spike` (setPhase, stats, checksum).
 */
import { BoardSim, COLS, ROWS } from './sim';

const started = performance.now();
const impl = new URLSearchParams(location.search).get('impl') ?? 'ts';
const W = 1280, H = 800, cellW = W / COLS, cellH = H / ROWS;
const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
document.body.style.margin = '0';
document.body.appendChild(canvas);

/** 1024 faces and one back, 32 px cells, 32 columns: drawn once, like a texture page of card art. */
const makeAtlas = (): HTMLCanvasElement => {
    const a = document.createElement('canvas');
    a.width = 32 * 32; a.height = 33 * 32;
    const g = a.getContext('2d')!;
    const suitColour = ['#7a2a14', '#14407a', '#1d5a26', '#5a5246'];
    for (let i = 0; i <= 1024; i += 1) {
        const x = (i % 32) * 32, y = Math.floor(i / 32) * 32;
        g.fillStyle = i === 1024 ? '#2b2238' : suitColour[i % 4]!;
        g.fillRect(x + 1, y + 1, 30, 30);
        g.fillStyle = i === 1024 ? '#c9a25a' : '#f3e6c8';
        g.font = '11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(i === 1024 ? '✦' : String(i), x + 16, y + 16);
    }
    return a;
};

interface Driver { setPhase(p: number): void; frame(): void; checksum(): number; particles(): number; pops(): number; combo(): number }

const boot = async (): Promise<Driver> => {
    const atlas = makeAtlas();
    if (impl === 'wasm') {
        const mod = await import('./pkg/board_spike.js');
        await mod.default();
        const spike = new mod.Spike(canvas, atlas, 4242, cellW, cellH);
        return { setPhase: (p) => spike.set_phase(p), frame: () => spike.frame(), checksum: () => spike.checksum(),
            particles: () => spike.particle_count(), pops: () => spike.pops(), combo: () => spike.combo() };
    }
    const sim = new BoardSim(4242, cellW, cellH);
    const renderer = impl === 'three'
        ? new (await import('./threeRenderer')).ThreeRenderer(canvas, atlas, cellW, cellH)
        : new (await import('./glRenderer')).GlRenderer(canvas, atlas, cellW, cellH);
    return { setPhase: (p) => { sim.phase = p; }, frame: () => { sim.step(); renderer.draw(sim.cards, sim.particles, sim.particleCount); },
        checksum: () => sim.checksum(), particles: () => sim.particleCount, pops: () => sim.pops, combo: () => sim.combo };
};

const driver = await boot();
const work: number[] = [];
let firstFrameAt = 0;
const loop = () => {
    const t = performance.now();
    driver.frame();
    work.push(performance.now() - t);
    if (!firstFrameAt) firstFrameAt = performance.now() - started;
    requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

(window as unknown as { __spike: unknown }).__spike = {
    impl,
    setPhase: (p: number) => driver.setPhase(p),
    resetWork: () => { work.length = 0; },
    /** JS-side cost of each frame (simulation + WebGL calls), not the frame interval. */
    work: () => { const s = [...work].sort((a, b) => a - b); const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
        return { n: s.length, p50: +q(.5).toFixed(3), p95: +q(.95).toFixed(3), max: +(s[s.length - 1] ?? 0).toFixed(2) }; },
    state: () => ({ checksum: driver.checksum(), particles: driver.particles(), pops: driver.pops(), combo: driver.combo(), firstFrameMs: firstFrameAt })
};
