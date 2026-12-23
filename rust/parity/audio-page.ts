/**
 * The browser half of the sound comparison (`render-audio.mts` builds it with Vite and runs it in headless Chrome).
 * It runs the game's own audio code, imported read-only from `src/`, on `OfflineAudioContext`: samples go into
 * buffers and are posted back to the driver. Nothing here opens an audio device.
 */
import { composeDailyPiece } from '../../src/shared/daily-music-composer';
import { DAILY_MUSIC_SAMPLE_RATE, foldLoop, levelLoop, loopReverb } from '../../src/renderer/audio/dailyMusicFinish';
import { dailyPieceSeconds, renderDailyPiece } from '../../src/renderer/audio/dailyMusicRender';
import { recordBed, recordCues, renderCues } from './audio-cues-page';
import { feverDuckEventId } from '../../src/renderer/audio/feverDuck';
import { musicGainFromSettings, resolveAdaptiveMusicState } from '../../src/renderer/audio/gameplayMusic';
import { resolutionGapDuckMultiplier } from '../../src/renderer/audio/resolutionGapDuck';
import { VIEW_STATES, type RealmId, type RunState, type RunStatus } from '../../src/shared/contracts';
import { runRealmId } from '../../src/shared/realm-rules';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';

/** Sends one file to the driver, which writes it into the corpus folder. */
const save = async (name: string, body: BodyInit): Promise<void> => {
    const answer = await fetch(`/save/${name}`, { method: 'POST', body });
    if (!answer.ok) throw new Error(`could not save ${name}: ${answer.status}`);
};

const weave = (channels: readonly Float32Array[]): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(channels[0]!.length * channels.length);
    channels.forEach((data, c) => data.forEach((value, i) => (out[i * channels.length + c] = value)));
    return out;
};

const interleave = (buffer: AudioBuffer): Float32Array<ArrayBuffer> =>
    weave(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)));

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

/**
 * One day's piece through `renderDailyPiece`: the raw take and the finished WAV; `voices` keeps only those voices.
 * For a whole piece also the loop as floats, before the WAV's 16 bits round a small difference away: `finishDailyLoop`
 * keeps it to itself, so its steps are run here with the wetness `ROOM_WET` gives each timbre.
 */
const ROOM_WET = { warm: 0.28, glass: 0.42, reed: 0.34, wood: 0.26, electric: 0.22 };
const dailyPiece = async (salt: string, realm: RealmId | 'run', name: string, voices: readonly string[] | null): Promise<void> => {
    const piece = composeDailyPiece(salt, realm);
    const notes = voices ? piece.notes.filter((note) => voices.includes(note.voice)) : piece.notes;
    const { result, takes } = await capture(() => renderDailyPiece({ ...piece, notes }));
    if (takes.length !== 1) throw new Error(`${name}: ${takes.length} renders`);
    await save(`${name}.take.f32`, takes[0]!);
    await save(`${name}.wav`, result);
    if (voices) return;
    const loopSamples = Math.round(dailyPieceSeconds(piece) * DAILY_MUSIC_SAMPLE_RATE);
    const sides = [0, 1].map((c) => takes[0]!.filter((_, i) => i % 2 === c));
    await save(`${name}.loop.f32`, weave(levelLoop(sides.map((data, c) => loopReverb(foldLoop(data, loopSamples), DAILY_MUSIC_SAMPLE_RATE, ROOM_WET[piece.timbre], c * 23)))));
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
/** The same three kinds of voice starting between two frames, by a fraction that differs for each. */
const LATE = [0.010_01, 0.100_02, 0.200_005, 0.300_027];
probes['late-sweep'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    for (const at of LATE) {
        const o = ctx.createOscillator();
        o.frequency.value = 120;
        o.frequency.setValueAtTime(120, at);
        o.frequency.exponentialRampToValueAtTime(42, at + 0.06);
        o.connect(ctx.destination);
        o.start(at);
        o.stop(at + 0.08);
    }
} };
probes['late-fm'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    for (const at of LATE) {
        const carrier = ctx.createOscillator();
        carrier.frequency.value = 880;
        const modulator = ctx.createOscillator();
        modulator.frequency.value = 880 * 3.5;
        const depth = ctx.createGain();
        depth.gain.setValueAtTime(880 * 2.2, at);
        depth.gain.exponentialRampToValueAtTime(880 * 2.2 * 0.05, at + 0.06);
        modulator.connect(depth);
        depth.connect(carrier.frequency);
        carrier.connect(ctx.destination);
        for (const o of [carrier, modulator]) {
            o.start(at);
            o.stop(at + 0.08);
        }
    }
} };
probes['late-noise'] = { rate: 32_000, seconds: 0.5, build: (ctx) => {
    let seed = 1;
    const noise = source(ctx, (data) => data.forEach((_, i) => (data[i] = (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647 - 0.5)), 2).buffer;
    for (const at of LATE) {
        const burst = ctx.createBufferSource();
        burst.buffer = noise;
        burst.connect(ctx.destination);
        burst.start(at, (at * 7.3) % 1.5, 0.05);
    }
} };
/** Starts a hair before and after a whole frame, where rounding decides which frame is the first. */
const EDGES = [2e-10, 1e-8, 1e-6, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, -2e-10, -1e-8, -1e-6, -1e-4, -1e-3, -1e-2].map((frames, i) => (3200 * (i + 1) + frames) / 32_000);
probes['edge-osc'] = { rate: 32_000, seconds: 1.8, build: (ctx) => {
    for (const at of EDGES) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 330;
        o.connect(ctx.destination);
        o.start(at);
        o.stop(at + 0.05);
    }
} };
probes['edge-noise'] = { rate: 32_000, seconds: 1.8, build: (ctx) => {
    for (const at of EDGES) {
        const ramp = source(ctx, (data) => data.forEach((_, i) => (data[i] = (i + 1) / 65_536)), 2);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5, at);
        g.gain.setValueAtTime(0.25, at + 0.01);
        ramp.connect(g);
        g.connect(ctx.destination);
        ramp.start(at, 0, 0.05);
    }
} };
/** Whole frames whose time, multiplied back by the rate, comes out just over or just under the frame. */
const ROUNDED = [7, 1014, 2028, 3999, 5071, 6142, 7994, 9001].map((k) => { let f = k; while ((f / 48_000) * 48_000 === f) f += 1; return f; });
probes['edge-param'] = { rate: 48_000, seconds: 0.25, build: (ctx) => {
    const one = source(ctx, (data) => data.fill(1));
    const g = ctx.createGain();
    ROUNDED.forEach((frame, i) => g.gain.setValueAtTime(i + 2, frame / 48_000));
    one.connect(g);
    g.connect(ctx.destination);
    one.start(0);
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

/**
 * What music each screen and run state calls for: every view with every status, floor tag and mutator count, then every
 * turn of three real runs. The turns bring their gameplay journal, which the Fever duck reads.
 */
const recordMusic = async (): Promise<number> => {
    const lines: string[] = [];
    const write = (view: (typeof VIEW_STATES)[number], hidden: boolean, run: RunState | null): void => {
        const kept = run && { ...run, board: run.board && { ...run.board, tiles: [] }, flipHistory: [], gameplayEventJournal: (run.gameplayEventJournal ?? []).slice(-6), gameplayCommandJournal: undefined, lastLevelResult: null };
        lines.push(JSON.stringify({ view, hidden, run: kept, state: resolveAdaptiveMusicState({ hidden, run, view }), fever: run ? feverDuckEventId(run) : null, gap: resolutionGapDuckMultiplier(run), realm: run ? runRealmId(run) : null }));
    };
    const turns: RunState[] = [];
    for (const player of ['careful', 'average', 'sloppy'] as const) {
        soakRun({ seed: 5, player: SOAK_PLAYERS[player], playerName: player, maxFloors: 10, observe: (_: RunState, after: RunState) => void turns.push(after) });
    }
    const base = turns[0]!;
    const statuses: (RunStatus | null)[] = [null, 'memorize', 'playing', 'resolving', 'paused', 'levelComplete', 'gameOver'];
    for (const view of VIEW_STATES) {
        for (const hidden of [false, true]) {
            for (const status of statuses) {
                for (const [floorTag, mutators] of [['normal', 0], ['normal', 1], ['normal', 2], ['boss', 0], ['breather', 3]] as const) {
                    write(view, hidden, status && { ...base, status, board: { ...base.board!, floorTag }, activeMutators: base.activeMutators.slice(0, 0).concat(Array.from({ length: mutators }, () => 'wide_recall' as never)) });
                }
            }
        }
    }
    for (const run of turns) write('playing', false, run);
    const gains = [-0.5, 0, 0.1, 0.33, 0.7, 1, 1.5].flatMap((master) => [0, 0.2, 0.74, 1, 2].map((music) => [master, music, musicGainFromSettings(master, music)]));
    lines.push(JSON.stringify({ gains }));
    await save('music.jsonl', `${lines.join('\n')}\n`);
    return lines.length - 1;
};

const runProbes = async (): Promise<string[]> => {
    for (const [name, probe] of Object.entries(probes)) {
        const ctx = new OfflineAudioContext(2, Math.round(probe.rate * probe.seconds), probe.rate);
        probe.build(ctx);
        await save(`probe-${name}.f32`, interleave(await ctx.startRendering()));
    }
    return Object.keys(probes);
};

Object.assign(window, { audioParity: { dailyPiece, runProbes, recordMusic, recordCues: (calls: number) => recordCues(save, calls), recordBed: () => recordBed(save), renderCues: () => renderCues(save) } });
