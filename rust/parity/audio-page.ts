/**
 * The browser half of the sound comparison (`render-audio.mts` builds it with Vite and runs it in headless Chrome).
 * It runs the game's own audio code, imported read-only from `src/`, on `OfflineAudioContext`: samples go into
 * buffers and are posted back to the driver. Nothing here opens an audio device.
 */
import { composeDailyPiece } from '../../src/shared/daily-music-composer';
import { renderDailyPiece } from '../../src/renderer/audio/dailyMusicRender';
import type { RealmId } from '../../src/shared/contracts';

/** Sends one file to the driver, which writes it into the corpus folder. */
export const save = async (name: string, body: BodyInit): Promise<void> => {
    const answer = await fetch(`/save/${name}`, { method: 'POST', body });
    if (!answer.ok) throw new Error(`could not save ${name}: ${answer.status}`);
};

const interleave = (buffer: AudioBuffer): Float32Array<ArrayBuffer> => {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    const out = new Float32Array(buffer.length * channels.length);
    channels.forEach((data, c) => data.forEach((value, i) => (out[i * channels.length + c] = value)));
    return out;
};

/** The takes the offline contexts render while `play` runs, copied before the game's code goes on with them. */
const capture = async <T>(play: () => Promise<T>): Promise<{ result: T; takes: Float32Array<ArrayBuffer>[] }> => {
    const original = OfflineAudioContext.prototype.startRendering;
    const takes: Float32Array<ArrayBuffer>[] = [];
    OfflineAudioContext.prototype.startRendering = async function (this: OfflineAudioContext) {
        const buffer = await original.call(this);
        takes.push(interleave(buffer));
        return buffer;
    };
    try {
        return { result: await play(), takes };
    } finally {
        OfflineAudioContext.prototype.startRendering = original;
    }
};

/** One day's piece through `renderDailyPiece`: the raw take and the finished WAV; `voices` keeps only those voices. */
const dailyPiece = async (salt: string, realm: RealmId | 'run', name: string, voices: readonly string[] | null): Promise<void> => {
    const piece = composeDailyPiece(salt, realm);
    const notes = voices ? piece.notes.filter((note) => voices.includes(note.voice)) : piece.notes;
    const { result, takes } = await capture(() => renderDailyPiece({ ...piece, notes }));
    if (takes.length !== 1) throw new Error(`${name}: ${takes.length} renders`);
    await save(`${name}.take.f32`, takes[0]!);
    await save(`${name}.wav`, result);
};

/** Small graphs of one node each, so a difference in a whole piece can be traced to the node that makes it. */
const probes: Record<string, { rate: number; seconds: number; build: (ctx: OfflineAudioContext) => void }> = {};

const source = (ctx: OfflineAudioContext, fill: (data: Float32Array) => void, seconds = 1): AudioBufferSourceNode => {
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
    fill(buffer.getChannelData(0));
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    return node;
};

for (const type of ['sine', 'triangle', 'square', 'sawtooth'] as const) {
    for (const hz of [82.4, 440.3, 1760, 5919.9]) {
        probes[`osc-${type}-${hz}`] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
            const o = ctx.createOscillator();
            o.type = type;
            o.frequency.value = hz;
            o.connect(ctx.destination);
            o.start(0);
        } };
    }
}
probes['osc-detuned-late'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    for (const [at, detune] of [[0.010_01, -7], [0.200_02, 7]] as const) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 220;
        o.detune.value = detune;
        o.connect(ctx.destination);
        o.start(at);
        o.stop(at + 0.1);
    }
} };
probes['osc-sweep'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, 0.02);
    o.frequency.exponentialRampToValueAtTime(42, 0.14);
    o.connect(ctx.destination);
    o.start(0.02);
    o.stop(0.34);
} };
probes['fm'] = { rate: 32_000, seconds: 1, build: (ctx) => {
    const carrier = ctx.createOscillator();
    carrier.frequency.value = 880;
    const modulator = ctx.createOscillator();
    modulator.frequency.value = 880 * 3.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(880 * 2.2, 0);
    depth.gain.exponentialRampToValueAtTime(880 * 2.2 * 0.05, 0.6);
    modulator.connect(depth);
    depth.connect(carrier.frequency);
    carrier.connect(ctx.destination);
    carrier.start(0);
    modulator.start(0);
} };
probes['envelope'] = { rate: 32_000, seconds: 1, build: (ctx) => {
    const one = source(ctx, (data) => data.fill(1));
    const g = ctx.createGain();
    const at = 0.050_01;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(0.8, at + 0.025);
    g.gain.setValueAtTime(0.8, at + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3 + 0.35);
    one.connect(g);
    g.connect(ctx.destination);
    one.start(0);
} };
for (const [name, type, hz, q] of [['lowpass', 'lowpass', 1100, 0.6], ['highpass', 'highpass', 7200, 0.7], ['bandpass', 'bandpass', 1900, 6]] as const) {
    probes[`biquad-${name}`] = { rate: 32_000, seconds: 0.25, build: (ctx) => {
        const impulse = source(ctx, (data) => (data[0] = 1));
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = hz;
        filter.Q.value = q;
        impulse.connect(filter);
        filter.connect(ctx.destination);
        impulse.start(0);
    } };
}
probes['pan'] = { rate: 32_000, seconds: 0.1, build: (ctx) => {
    const one = source(ctx, (data) => data.fill(1));
    const panner = ctx.createStereoPanner();
    panner.pan.value = -0.45;
    one.connect(panner);
    panner.connect(ctx.destination);
    one.start(0);
} };
/** Steps of a 220 Hz sine from quiet to loud and back: attack, hold, release and make-up gain. */
probes['compressor'] = { rate: 32_000, seconds: 3, build: (ctx) => {
    const tone = source(ctx, (data) => {
        const levels = [0.02, 0.9, 0.05, 0.4, 0, 0.7];
        for (let i = 0; i < data.length; i += 1) data[i] = Math.sin((2 * Math.PI * 220 * i) / 32_000) * levels[Math.min(5, Math.floor(i / 16_000))]!;
    }, 3);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.25;
    tone.connect(compressor);
    compressor.connect(ctx.destination);
    tone.start(0);
} };
/** Which sample a noise burst starts on, for a start time and an offset between samples: the buffer counts up. */
probes['buffer-offset'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    for (const at of [0.010_01, 0.100_02, 0.300_005]) {
        const ramp = source(ctx, (data) => data.forEach((_, i) => (data[i] = (i + 1) / 65_536)), 2);
        ramp.connect(ctx.destination);
        ramp.start(at, (at * 7.3) % 1.5, 0.05);
    }
} };

const runProbes = async (): Promise<string[]> => {
    for (const [name, probe] of Object.entries(probes)) {
        const ctx = new OfflineAudioContext(2, Math.round(probe.rate * probe.seconds), probe.rate);
        probe.build(ctx);
        await save(`probe-${name}.f32`, interleave(await ctx.startRendering()));
    }
    return Object.keys(probes);
};

Object.assign(window, { audioParity: { dailyPiece, runProbes } });
