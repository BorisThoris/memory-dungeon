import type { DailyMusicNote, DailyMusicPiece, DailyMusicTimbre, DailyMusicVoice } from '../../shared/daily-music-composer';
import { DAILY_MUSIC_SAMPLE_RATE as SAMPLE_RATE, finishDailyLoop, type DailyLoopTake } from './dailyMusicFinish';

/**
 * The day's piece made sound (`daily-music-composer.ts` writes it). Rendered once, offline, into a
 * buffer the music element loops like any recorded track - so the crossfade, the music volume, the
 * fever duck and every silence the realm loops had carry over unchanged (`gameplayMusic.ts`).
 *
 * The instruments are built here rather than sampled: a pad of detuned saws through a soft filter,
 * plucks and marimba-like woods with fast decays, FM bells, a reed, a warm sine-and-triangle lead,
 * a sub bass and a light kit, then a room and a gentle compressor. Each realm's timbre picks the
 * lead's voice.
 *
 * **It has to be quick**, because a player's six pieces render while the game boots. The first
 * version gave every note its own filter, panner and reverb send and ran a convolution room over
 * the whole loop: 6.6 to 26 seconds a piece in a browser (2026-10-18). Now each voice owns one
 * bus - its filter, its place in the stereo field, its share of the room - and a note is only its
 * oscillators and an envelope; the room is a Schroeder reverb run over the rendered loop afterwards,
 * circularly, so it rings across the seam.
 *
 * The loop is seamless: the piece is rendered with a tail for the releases, and the tail is folded
 * back onto the head, so the end flows into the start the way the bars do.
 */

const TAIL_SECONDS = 2.5;

const midiHz = (pitch: number): number => 440 * 2 ** ((pitch - 69) / 12);

type BusName = DailyMusicVoice | 'padL' | 'padR' | 'arpL' | 'arpR' | 'bellL' | 'bellR';

interface Renderer {
    ctx: OfflineAudioContext;
    buses: Map<BusName, AudioNode>;
    noise: AudioBuffer;
}

/** A bus: an optional filter, a pan, a level, into the compressor. Made once per voice. */
const makeBus = (ctx: OfflineAudioContext, into: AudioNode, pan: number, level: number, filter?: { type: BiquadFilterType; hz: number; q?: number }): AudioNode => {
    const gain = ctx.createGain();
    gain.gain.value = level;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    panner.connect(into);
    if (!filter) return gain;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter.type;
    biquad.frequency.value = filter.hz;
    biquad.Q.value = filter.q ?? 0.7;
    biquad.connect(gain);
    return biquad;
};

const envelope = (gain: GainNode, at: number, attack: number, peak: number, hold: number, release: number): void => {
    const g = gain.gain;
    g.setValueAtTime(0.0001, at);
    g.linearRampToValueAtTime(peak, at + attack);
    g.setValueAtTime(peak, at + Math.max(attack, hold));
    g.exponentialRampToValueAtTime(0.0001, at + Math.max(attack, hold) + release);
};

const osc = (r: Renderer, type: OscillatorType, hz: number, at: number, stop: number, detuneCents = 0): OscillatorNode => {
    const o = r.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    if (detuneCents) o.detune.value = detuneCents;
    o.start(at);
    o.stop(stop);
    return o;
};

/** A note's envelope into its bus. */
const voiceGain = (r: Renderer, bus: BusName, at: number, attack: number, peak: number, hold: number, release: number): GainNode => {
    const gain = r.ctx.createGain();
    envelope(gain, at, attack, peak, hold, release);
    gain.connect(r.buses.get(bus)!);
    return gain;
};

/** An FM pair: a carrier and a modulator whose index falls away, for bells and the glass lead. */
const fm = (r: Renderer, hz: number, at: number, stop: number, ratio: number, index: number, indexDecay: number): OscillatorNode => {
    const carrier = osc(r, 'sine', hz, at, stop);
    const modulator = osc(r, 'sine', hz * ratio, at, stop);
    const depth = r.ctx.createGain();
    depth.gain.setValueAtTime(hz * index, at);
    depth.gain.exponentialRampToValueAtTime(Math.max(1, hz * index * 0.05), at + indexDecay);
    modulator.connect(depth);
    depth.connect(carrier.frequency);
    return carrier;
};

const playLead = (r: Renderer, note: DailyMusicNote, at: number, seconds: number, timbre: DailyMusicTimbre): void => {
    const hz = midiHz(note.pitch);
    const level = note.velocity;
    if (timbre === 'glass') {
        const release = Math.max(1.4, seconds * 1.5);
        fm(r, hz, at, at + release + 0.1, 3.5, 2.2, 0.6).connect(voiceGain(r, 'lead', at, 0.005, level, 0.02, release));
        return;
    }
    if (timbre === 'wood') {
        const g = voiceGain(r, 'lead', at, 0.004, level * 1.2, 0.01, 0.5 + Math.min(0.5, seconds * 0.3));
        osc(r, 'sine', hz, at, at + 1.2).connect(g);
        const partial = r.ctx.createGain();
        partial.gain.setValueAtTime(0.5, at);
        partial.gain.exponentialRampToValueAtTime(0.001, at + 0.08);
        osc(r, 'sine', hz * 4, at, at + 0.12).connect(partial);
        partial.connect(g);
        return;
    }
    const stop = at + seconds + 0.45;
    if (timbre === 'reed') {
        osc(r, 'square', hz, at, stop).connect(voiceGain(r, 'lead', at, 0.06, level * 0.7, seconds, 0.3));
    } else if (timbre === 'electric') {
        const g = voiceGain(r, 'lead', at, 0.01, level * 0.6, seconds, 0.25);
        osc(r, 'sawtooth', hz, at, stop, -6).connect(g);
        osc(r, 'sawtooth', hz, at, stop, 6).connect(g);
    } else {
        // Warm: a triangle with a sine an octave up.
        const g = voiceGain(r, 'lead', at, 0.025, level, seconds, 0.35);
        osc(r, 'triangle', hz, at, stop).connect(g);
        const octave = r.ctx.createGain();
        octave.gain.value = 0.25;
        osc(r, 'sine', hz * 2, at, stop).connect(octave);
        octave.connect(g);
    }
};

const playNoise = (r: Renderer, bus: BusName, at: number, level: number, decay: number): void => {
    const source = r.ctx.createBufferSource();
    source.buffer = r.noise;
    source.connect(voiceGain(r, bus, at, 0.002, level, 0.004, decay));
    source.start(at, (at * 7.3) % 1.5, decay + 0.05);
};

const scheduleNote = (r: Renderer, piece: DailyMusicPiece, note: DailyMusicNote, index: number, secondsPerBeat: number): void => {
    const at = note.beat * secondsPerBeat;
    const seconds = Math.max(0.05, note.length * secondsPerBeat);
    const hz = midiHz(note.pitch);
    switch (note.voice) {
        case 'pad': {
            const stop = at + seconds + 1.5;
            osc(r, 'sawtooth', hz, at, stop, -7).connect(voiceGain(r, 'padL', at, 1.1, note.velocity, seconds, 1.3));
            osc(r, 'sawtooth', hz, at, stop, 7).connect(voiceGain(r, 'padR', at, 1.1, note.velocity, seconds, 1.3));
            return;
        }
        case 'bass': {
            const g = voiceGain(r, 'bass', at, 0.012, note.velocity, seconds * 0.85, 0.16);
            osc(r, 'sine', hz, at, at + seconds + 0.25).connect(g);
            const tri = r.ctx.createGain();
            tri.gain.value = 0.35;
            osc(r, 'triangle', hz, at, at + seconds + 0.25).connect(tri);
            tri.connect(g);
            return;
        }
        case 'lead':
            return playLead(r, note, at, seconds, piece.timbre);
        case 'arp':
            osc(r, 'triangle', hz, at, at + 0.4).connect(voiceGain(r, index % 2 === 0 ? 'arpL' : 'arpR', at, 0.003, note.velocity, 0.01, 0.3));
            return;
        case 'bell':
            fm(r, hz, at, at + 2.7, 2.0, 1.6, 1.2).connect(voiceGain(r, index % 2 === 0 ? 'bellL' : 'bellR', at, 0.004, note.velocity, 0.02, 2.5));
            return;
        case 'kick': {
            const o = osc(r, 'sine', 120, at, at + 0.32);
            o.frequency.setValueAtTime(120, at);
            o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
            o.connect(voiceGain(r, 'kick', at, 0.003, note.velocity, 0.02, 0.26));
            return;
        }
        case 'hat':
            return playNoise(r, 'hat', at, note.velocity, 0.045);
        case 'shaker':
            return playNoise(r, 'shaker', at, note.velocity, 0.07);
        case 'rim':
            return playNoise(r, 'rim', at, note.velocity, 0.05);
    }
};

const makeNoise = (ctx: BaseAudioContext): AudioBuffer => {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x9e37;
    for (let i = 0; i < length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
};

/** Seconds one loop of the piece lasts. */
export const dailyPieceSeconds = (piece: DailyMusicPiece): number => (piece.loopBeats * 60) / piece.bpm;

/** How wet each realm's room is: the glass and the reed in a bigger hall than the kit. */
const ROOM_WET: Readonly<Record<DailyMusicTimbre, number>> = { warm: 0.28, glass: 0.42, reed: 0.34, wood: 0.26, electric: 0.22 };

/** A worker that finishes takes (`dailyMusicFinish.worker.ts`), or null where there is none. */
const startFinishWorker = (): Worker | null => {
    if (typeof Worker === 'undefined') return null;
    try {
        return new Worker(new URL('./dailyMusicFinish.worker.ts', import.meta.url), { type: 'module' });
    } catch {
        return null;
    }
};

/** A worker that never answers leaves its realm on the recorded loop rather than holding the boot. */
const FINISH_WORKER_TIMEOUT_MS = 120_000;

/**
 * Finish a take off the main thread. The room and the levelling run over every sample of both channels:
 * seconds of script a piece on a phone-class CPU, six pieces while the game boots, so on the RT7 tablet
 * they were the multi-second frames of the menu and the first floors (`docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md` §10).
 * A worker runs the same code; where there is no worker it runs here, as before.
 */
const finishOffThread = (take: DailyLoopTake): Promise<Blob> => {
    const worker = startFinishWorker();
    if (!worker) return Promise.resolve(finishDailyLoop(take));
    return new Promise<Blob>((resolve, reject) => {
        let settled = false;
        const settle = (finish: () => void): void => {
            if (settled) return;
            settled = true;
            globalThis.clearTimeout(timer);
            worker.terminate();
            finish();
        };
        const timer = globalThis.setTimeout(() => settle(() => reject(new Error('daily music worker timed out'))), FINISH_WORKER_TIMEOUT_MS);
        worker.onmessage = (event: MessageEvent<{ wav?: Blob; error?: string }>) => settle(() => {
            if (event.data.wav) resolve(event.data.wav);
            else reject(new Error(event.data.error ?? 'daily music worker failed'));
        });
        // A worker that cannot start (a blocked script, a missing chunk) finishes the take here instead.
        worker.onerror = (event) => {
            event.preventDefault();
            settle(() => {
                try {
                    resolve(finishDailyLoop(take));
                } catch (error) {
                    reject(error);
                }
            });
        };
        worker.postMessage(take);
    });
};

/** Render the piece to a seamless, levelled loop, as a WAV blob. */
export const renderDailyPiece = async (piece: DailyMusicPiece): Promise<Blob> => {
    const loopSeconds = dailyPieceSeconds(piece);
    const ctx = new OfflineAudioContext(2, Math.ceil((loopSeconds + TAIL_SECONDS) * SAMPLE_RATE), SAMPLE_RATE);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.25;
    compressor.connect(ctx.destination);
    const leadFilter = piece.timbre === 'reed' ? 1700 : piece.timbre === 'electric' ? 2200 : 3200;
    const buses = new Map<BusName, AudioNode>([
        ['padL', makeBus(ctx, compressor, -0.45, 0.03, { type: 'lowpass', hz: 1100, q: 0.6 })],
        ['padR', makeBus(ctx, compressor, 0.45, 0.03, { type: 'lowpass', hz: 1100, q: 0.6 })],
        ['bass', makeBus(ctx, compressor, 0, 0.22, { type: 'lowpass', hz: 420 })],
        ['lead', makeBus(ctx, compressor, 0, 0.11, piece.timbre === 'glass' || piece.timbre === 'wood' ? undefined : { type: 'lowpass', hz: leadFilter })],
        ['arpL', makeBus(ctx, compressor, -0.32, 0.07, { type: 'lowpass', hz: 2800 })],
        ['arpR', makeBus(ctx, compressor, 0.32, 0.07, { type: 'lowpass', hz: 2800 })],
        ['bellL', makeBus(ctx, compressor, -0.3, 0.06)],
        ['bellR', makeBus(ctx, compressor, 0.3, 0.06)],
        ['kick', makeBus(ctx, compressor, 0, 0.32)],
        ['hat', makeBus(ctx, compressor, 0.18, 0.05, { type: 'highpass', hz: 7200 })],
        ['shaker', makeBus(ctx, compressor, -0.2, 0.06, { type: 'bandpass', hz: 5200, q: 1.2 })],
        ['rim', makeBus(ctx, compressor, 0.1, 0.12, { type: 'bandpass', hz: 1900, q: 6 })]
    ]);
    const renderer: Renderer = { ctx, buses, noise: makeNoise(ctx) };
    const secondsPerBeat = 60 / piece.bpm;
    piece.notes.forEach((note, index) => scheduleNote(renderer, piece, note, index, secondsPerBeat));
    const rendered = await ctx.startRendering();
    return finishOffThread({
        left: rendered.getChannelData(0),
        right: rendered.getChannelData(1),
        loopSamples: Math.round(loopSeconds * SAMPLE_RATE),
        wet: ROOM_WET[piece.timbre]
    });
};
