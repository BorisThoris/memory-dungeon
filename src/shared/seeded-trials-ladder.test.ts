import { describe, expect, it } from 'vitest';
import type { RunState } from './contracts';
import { createNewRun } from './game';
import { createDefaultSaveData } from './save-data';
import { emptyDescentRecord, recordDescent } from './descent-record';
import { descentLengthFor } from './descent-length-rules';
import { summarizeDescent } from './descent-run-summary';
import { endgameChaseRows } from './endgame-chase';

/**
 * A seeded trial or an authored challenge sets its own Depth, so its win opens one rung past the profile's ladder at most
 * (`recordDescent`). What the results screen says the win opened must agree with what the record kept.
 */
const wonAt = (depth: number, extra: Partial<RunState> = {}): RunState => {
    const base = createNewRun(0, { runSeed: 7373, depth });
    const floor = descentLengthFor(base.runRulesVersion);
    return { ...base, status: 'gameOver', runEndReason: 'warden_cleared', wardenOutcome: 'cleared', board: { ...base.board!, level: floor }, stats: { ...base.stats, highestLevel: floor }, ...extra };
};

describe('a trial or a challenge on a fresh ladder: the results agree with the record', () => {
    for (const [label, mark] of [
        ['the weekly trial', { dailySeed: { dateKey: '2026W52', counted: true } }],
        ['a challenge', { challengeId: 'the_long_dark' }]
    ] as const) {
        it(`${label} at Depth 4 opens Depth 1 and says Depth 1`, () => {
            const run = wonAt(4, mark);
            const kept = recordDescent(createDefaultSaveData(), run);
            expect(kept.playerStats?.descent?.bestDepth).toBe(1);
            expect(summarizeDescent(run, emptyDescentRecord()).firsts).toContain('Depth 1 opened');
            expect(summarizeDescent(run, emptyDescentRecord()).firsts.some((line) => line.includes('Depth 5'))).toBe(false);
            const next = endgameChaseRows(run, kept).find((row) => row.id === 'next_depth');
            expect(next?.value).toMatch(/^Depth 1: /u);
        });
    }

    it('a plain run keeps the old rule: the win at Depth n opens n + 1', () => {
        const run = wonAt(2);
        expect(summarizeDescent(run, emptyDescentRecord()).firsts).toContain('Depth 3 opened');
        expect(endgameChaseRows(run, recordDescent(createDefaultSaveData(), run)).find((row) => row.id === 'next_depth')?.value).toMatch(/^Depth 3: /u);
    });
});
