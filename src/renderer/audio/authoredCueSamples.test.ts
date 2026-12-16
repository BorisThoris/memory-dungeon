import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewRun } from '../../shared/game';
import sfxManifest from '../assets/audio/sfx/manifest.json';

/**
 * The authored cues (2026-12-16, local ACE-Step): each recorded take plays ahead of the procedural cue it
 * sits on, and that cue stays as the fallback; a relic firing rings once per batch, never stacked.
 */
const sampled = vi.hoisted(() => ({ calls: [] as { key: string; gain: number; semitones?: number }[], decoded: true }));

vi.mock('./sampledSfx', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./sampledSfx')>();
    return {
        ...actual,
        tryPlaySampled: (key: string, gain: number, voicing?: { semitones?: number }) => {
            sampled.calls.push({ key, gain, semitones: voicing?.semitones });
            return sampled.decoded;
        }
    };
});

const { playDeepGameSfx, playRelicFireSfx, playStudyClosingTickSfx, resetRelicFireSfxForTests, RELIC_FIRE_SFX_GAP_MS } = await import('./gameSfx');

const run = createNewRun(0, { gameMode: 'endless', runSeed: 7 });
const AUTHORED = ['keeper-swap', 'cartographer-turn', 'spiral-seal', 'dread-climb', 'relic-fire', 'study-tick'] as const;

describe('the authored cue samples', () => {
    afterEach(() => {
        sampled.calls.length = 0;
        sampled.decoded = true;
        resetRelicFireSfxForTests();
    });

    it('are in the sfx manifest as natural one-shots with their files on disk', () => {
        const entries = sfxManifest.entries as Record<string, { file: string; envelope?: string }>;
        for (const key of AUTHORED) {
            expect(entries[key]?.envelope, key).toBe('natural');
            expect(fs.existsSync(path.resolve(process.cwd(), 'src/renderer/assets/audio/sfx', entries[key]!.file)), key).toBe(true);
        }
    });

    it('play the boss beats and the Dread climbing from their takes', () => {
        playDeepGameSfx(run, { ...run, keeperSwapsThisFloor: 1, cartographerTurnsThisFloor: 1 }, 1);
        const next = { ...run, board: { ...run.board!, level: 2 } };
        playDeepGameSfx(run, { ...next, dreadRagingFloors: 40, dreadWildFloors: 40 }, 1);
        const keys = sampled.calls.map((call) => call.key);
        expect(keys).toContain('keeper-swap');
        expect(keys).toContain('dread-climb');
    });

    it('climb the study tick two semitones a second', () => {
        playStudyClosingTickSfx(1, 3);
        playStudyClosingTickSfx(1, 1);
        expect(sampled.calls.map((call) => [call.key, call.semitones])).toEqual([
            ['study-tick', 0],
            ['study-tick', 4]
        ]);
    });

    it('ring a relic firing once inside the gap, louder for a big beat, and stay silent when muted', () => {
        expect(playRelicFireSfx(1, 'small', 1000)).toBe(true);
        expect(playRelicFireSfx(1, 'big', 1000 + RELIC_FIRE_SFX_GAP_MS - 1)).toBe(false);
        expect(playRelicFireSfx(1, 'big', 1000 + RELIC_FIRE_SFX_GAP_MS)).toBe(true);
        expect(playRelicFireSfx(0, 'big', 5000)).toBe(false);
        expect(sampled.calls.map((call) => call.gain)).toEqual([0.5, 0.9]);
    });
});
