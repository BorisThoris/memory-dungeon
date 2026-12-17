import { describe, expect, it } from 'vitest';
import { composeDailyPiece, dailyMusicSalt } from '../../shared/daily-music-composer';
import { DAILY_MUSIC_SAMPLE_RATE, encodeWav, finishDailyLoop, foldLoop, levelLoop, loopReverb } from './dailyMusicFinish';
import { dailyPieceSeconds } from './dailyMusicRender';

describe('rendering the day’s piece', () => {
    it('folds the tail onto the head, so a release past the end rings into the start', () => {
        const rendered = new Float32Array([1, 0, 0, 0, 0.5, 0.25]);
        expect([...foldLoop(rendered, 4)]).toEqual([1.5, 0.25, 0, 0]);
    });

    it('rings the room across the seam: the loop’s start already carries the end’s reverb', () => {
        const dry = new Float32Array(8000);
        dry[7990] = 1;
        const wet = loopReverb(dry, 8000, 0.5);
        const head = wet.slice(0, 2000).reduce((sum, v) => sum + Math.abs(v), 0);
        expect(head).toBeGreaterThan(0);
        expect(wet[7990]).toBeCloseTo(1, 1);
    });

    it('levels a loop to the realm loops’ level, never past a safe peak', () => {
        const loud = new Float32Array(1000).map((_, i) => Math.sin(i / 5) * 0.9);
        const [levelled] = levelLoop([loud]);
        const rms = Math.sqrt(levelled!.reduce((sum, v) => sum + v * v, 0) / levelled!.length);
        expect(20 * Math.log10(rms)).toBeCloseTo(-20, 0);
        expect(Math.max(...levelled!.map(Math.abs))).toBeLessThanOrEqual(0.94 + 1e-6);
    });

    it('writes a 16-bit stereo WAV the music element can play', async () => {
        const wav = encodeWav([new Float32Array([0, 0.5]), new Float32Array([0, -0.5])], 32_000);
        const bytes = new DataView(await wav.arrayBuffer());
        expect(wav.type).toBe('audio/wav');
        expect(bytes.byteLength).toBe(44 + 2 * 2 * 2);
        expect(String.fromCharCode(bytes.getUint8(0), bytes.getUint8(1), bytes.getUint8(2), bytes.getUint8(3))).toBe('RIFF');
        expect(bytes.getUint16(22, true)).toBe(2);
        expect(bytes.getUint32(24, true)).toBe(32_000);
        expect(bytes.getInt16(48, true)).toBe(Math.trunc(0.5 * 0x7fff));
    });

    it('lasts sixteen bars at the piece’s tempo', () => {
        const piece = composeDailyPiece(dailyMusicSalt('p', '2026-10-18'), 'tide');
        expect(dailyPieceSeconds(piece)).toBeCloseTo((64 * 60) / piece.bpm, 6);
    });

    /** The room as it was written before 2026-12-17: the combs and all-passes as objects, looped over. */
    const objectLoopReverb = (dry: Float32Array, sampleRate: number, wet: number, spread = 0): Float32Array => {
        const scale = sampleRate / 44_100;
        const combState = [1557, 1617, 1491, 1422].map((d) => ({ buffer: new Float32Array(Math.round((d + spread) * scale)), index: 0, low: 0 }));
        const allState = [225, 556].map((d) => ({ buffer: new Float32Array(Math.round((d + spread) * scale)), index: 0 }));
        const out = new Float32Array(dry.length);
        for (let pass = 0; pass < 2; pass += 1) {
            for (let i = 0; i < dry.length; i += 1) {
                const input = dry[i]! * 0.015;
                let sum = 0;
                for (const comb of combState) {
                    const delayed = comb.buffer[comb.index]!;
                    comb.low = delayed * (1 - 0.25) + comb.low * 0.25;
                    comb.buffer[comb.index] = input + comb.low * 0.8;
                    comb.index = (comb.index + 1) % comb.buffer.length;
                    sum += delayed;
                }
                for (const ap of allState) {
                    const delayed = ap.buffer[ap.index]!;
                    ap.buffer[ap.index] = sum + delayed * 0.5;
                    ap.index = (ap.index + 1) % ap.buffer.length;
                    sum = delayed - sum * 0.5;
                }
                if (pass === 1) out[i] = dry[i]! + sum * wet;
            }
        }
        return out;
    };

    it('runs the room bit for bit as the loop over objects did', () => {
        let seed = 7;
        const noise = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff) * 2 - 1;
        for (const [length, wet, spread] of [[5000, 0.28, 0], [20_011, 0.42, 23], [3, 0.3, 23], [0, 0.2, 0]] as const) {
            const dry = new Float32Array(length).map(() => noise() * 0.6);
            const expected = objectLoopReverb(dry, DAILY_MUSIC_SAMPLE_RATE, wet, spread);
            const actual = loopReverb(dry, DAILY_MUSIC_SAMPLE_RATE, wet, spread);
            expect(actual.length).toBe(expected.length);
            expect(actual.every((v, i) => Object.is(v, expected[i]))).toBe(true);
        }
    });

    it('finishes a take into a loop of the right length, both channels roomed', async () => {
        const left = new Float32Array(9000).map((_, i) => Math.sin(i / 7) * 0.5);
        const right = new Float32Array(9000).map((_, i) => Math.cos(i / 9) * 0.5);
        const wav = finishDailyLoop({ left, right, loopSamples: 8000, wet: 0.3 });
        expect(wav.type).toBe('audio/wav');
        expect(wav.size).toBe(44 + 8000 * 2 * 2);
    });
});
