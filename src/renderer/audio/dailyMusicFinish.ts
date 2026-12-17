/**
 * The day's piece made a loop, after the offline render (`dailyMusicRender.ts`): the tail folded onto the
 * head, a room run over it, the level matched to the realm loops, a WAV written. Plain script over the
 * samples, so it runs the same in the page or in a worker (`dailyMusicFinish.worker.ts`).
 */

export const DAILY_MUSIC_SAMPLE_RATE = 32_000;
/** The level the realm loops were matched to (-19.3 LUFS, `AGENTS.md`); RMS stands in for it here. */
const TARGET_RMS_DB = -20;

/** Fold the rendered tail back onto the head, so the loop's last releases ring into its first bar. */
export const foldLoop = (data: Float32Array, loopSamples: number): Float32Array => {
    const out = new Float32Array(loopSamples);
    for (let i = 0; i < data.length; i += 1) out[i % loopSamples]! += data[i]!;
    return out;
};

/**
 * A Schroeder room - four combs in parallel, two all-passes in series - run over the loop twice,
 * keeping the second pass, so the room's decay from the end of the loop is already ringing at its
 * start: the reverb is as seamless as the loop. `spread` offsets the delays for the second channel.
 */
export const loopReverb = (dry: Float32Array, sampleRate: number, wet: number, spread = 0): Float32Array => {
    const scale = sampleRate / 44_100;
    const [c0, c1, c2, c3] = [1557, 1617, 1491, 1422].map((d) => new Float32Array(Math.round((d + spread) * scale)));
    const [a0, a1] = [225, 556].map((d) => new Float32Array(Math.round((d + spread) * scale)));
    const feedback = 0.8;
    const damp = 0.25;
    const keep = 1 - damp;
    const length = dry.length;
    const out = new Float32Array(length);
    /*
     * The same filter, sample for sample, as a loop over the combs and all-passes as objects: each delay
     * line written out, in the same order and with the same arithmetic, so the output is bit for bit the
     * same (`dailyMusicRender.test.ts` keeps the old loop as an oracle). On a Mali tablet the object loop
     * took seconds a channel on the main thread, the run's worst frame (2026-12-17).
     */
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0, j0 = 0, j1 = 0;
    let l0 = 0, l1 = 0, l2 = 0, l3 = 0;
    const n0 = c0!.length, n1 = c1!.length, n2 = c2!.length, n3 = c3!.length, m0 = a0!.length, m1 = a1!.length;
    for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < length; i += 1) {
            const input = dry[i]! * 0.015;
            let sum = 0;
            let delayed = c0![i0]!;
            l0 = delayed * keep + l0 * damp;
            c0![i0] = input + l0 * feedback;
            i0 = i0 + 1 === n0 ? 0 : i0 + 1;
            sum += delayed;
            delayed = c1![i1]!;
            l1 = delayed * keep + l1 * damp;
            c1![i1] = input + l1 * feedback;
            i1 = i1 + 1 === n1 ? 0 : i1 + 1;
            sum += delayed;
            delayed = c2![i2]!;
            l2 = delayed * keep + l2 * damp;
            c2![i2] = input + l2 * feedback;
            i2 = i2 + 1 === n2 ? 0 : i2 + 1;
            sum += delayed;
            delayed = c3![i3]!;
            l3 = delayed * keep + l3 * damp;
            c3![i3] = input + l3 * feedback;
            i3 = i3 + 1 === n3 ? 0 : i3 + 1;
            sum += delayed;
            delayed = a0![j0]!;
            a0![j0] = sum + delayed * 0.5;
            j0 = j0 + 1 === m0 ? 0 : j0 + 1;
            sum = delayed - sum * 0.5;
            delayed = a1![j1]!;
            a1![j1] = sum + delayed * 0.5;
            j1 = j1 + 1 === m1 ? 0 : j1 + 1;
            sum = delayed - sum * 0.5;
            if (pass === 1) out[i] = dry[i]! + sum * wet;
        }
    }
    return out;
};

/** Level the loop to the realm loops' level, never past a safe peak. */
export const levelLoop = (channels: Float32Array[]): Float32Array[] => {
    let sumSquares = 0;
    let peak = 0;
    let count = 0;
    for (const data of channels) {
        for (const sample of data) {
            sumSquares += sample * sample;
            peak = Math.max(peak, Math.abs(sample));
        }
        count += data.length;
    }
    const rms = Math.sqrt(sumSquares / Math.max(1, count));
    if (rms <= 0) return channels;
    const gain = Math.min(10 ** (TARGET_RMS_DB / 20) / rms, 0.94 / Math.max(peak, 1e-6));
    for (const data of channels) for (let i = 0; i < data.length; i += 1) data[i]! *= gain;
    return channels;
};

/** 16-bit PCM WAV, the format the music element plays everywhere. */
export const encodeWav = (channels: readonly Float32Array[], sampleRate: number): Blob => {
    const frames = channels[0]?.length ?? 0;
    const bytes = 44 + frames * channels.length * 2;
    const view = new DataView(new ArrayBuffer(bytes));
    const text = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, bytes - 8, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels.length, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels.length * 2, true);
    view.setUint16(32, channels.length * 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, frames * channels.length * 2, true);
    let offset = 44;
    for (let i = 0; i < frames; i += 1) {
        for (const data of channels) {
            const sample = Math.max(-1, Math.min(1, data[i]!));
            view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
            offset += 2;
        }
    }
    return new Blob([view.buffer], { type: 'audio/wav' });
};

/** What the render hands on: its two channels, the loop's length in samples, how wet its room is. */
export interface DailyLoopTake {
    left: Float32Array;
    right: Float32Array;
    loopSamples: number;
    wet: number;
}

/** The rendered take made a loop: folded, roomed, levelled and encoded. The same wherever it runs. */
export const finishDailyLoop = ({ left, right, loopSamples, wet }: DailyLoopTake): Blob => {
    const channels = [left, right].map((data, channel) => loopReverb(foldLoop(data, loopSamples), DAILY_MUSIC_SAMPLE_RATE, wet, channel * 23));
    return encodeWav(levelLoop(channels), DAILY_MUSIC_SAMPLE_RATE);
};
