import { describe, expect, it } from 'vitest';
import type { RunState, SaveData } from './contracts';
import { createNewRun } from './game';
import { createDefaultSaveData } from './save-data';
import { recordDescent } from './descent-record';
import { recordKitMark } from './kit-marks-rules';
import { DEPTH_RUNGS, MAX_DEPTH } from './depth-rules';
import { descentLengthFor } from './descent-length-rules';
import { FEATS, featTag } from './feat-unlocks';
import { withFastDescent } from './descent-pace-rules';
import { WARDEN_EPILOGUES, endgameChaseRows, showsEndgameChase, wardenEpilogue } from './endgame-chase';

const won = (depth: number, extra: Partial<RunState> = {}): RunState => {
    const base = createNewRun(0, { runSeed: 7373 });
    const floor = descentLengthFor(base.runRulesVersion);
    return { ...base, status: 'gameOver', runEndReason: 'warden_cleared', wardenOutcome: 'cleared', depth, board: { ...base.board!, level: floor }, stats: { ...base.stats, highestLevel: floor }, ...extra };
};

/** The profile as the run left it: the Descent's record and the kit marks written. */
const after = (run: RunState, save: SaveData = createDefaultSaveData()): SaveData => recordKitMark(recordDescent(save, run), run);

describe('what waits below (2026-12-17)', () => {
    it('shows only after a felled Warden, on a run that keeps a record', () => {
        expect(showsEndgameChase(won(0))).toBe(true);
        expect(showsEndgameChase({ runEndReason: 'rent_unpaid', endless: true })).toBe(true);
        expect(showsEndgameChase({ runEndReason: 'miss_budget' })).toBe(false);
        expect(showsEndgameChase(withFastDescent(won(0)))).toBe(false);
    });

    it('names the Depth the win opened, its rule, the starts unmarked, Endless and the open feats', () => {
        const run = won(2, { startingKit: 'seer' });
        const rows = endgameChaseRows(run, after(run));
        const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
        expect(byId.next_depth?.value).toBe(`Depth 3: ${DEPTH_RUNGS[2]!.name}`);
        expect(byId.next_depth?.detail).toBe(DEPTH_RUNGS[2]!.line);
        expect(byId.kit_marks?.value).toMatch(/^1 of \d+ starts marked at Depth 2$/);
        expect(byId.kit_marks?.detail).toContain('No kit');
        expect(byId.kit_marks?.detail).not.toContain('Seer');
        expect(byId.endless?.value).toBe('Not yet walked');
        expect(byId.feats?.value).toBe(`${FEATS.length} of ${FEATS.length}`);
        expect(byId.feats?.detail).toContain(FEATS[0]!.condition);
    });

    it('at the ladder’s end says every Depth is open; past the Warden it names Endless’s best; with every feat it drops the row', () => {
        const run = won(MAX_DEPTH, { endless: true, runEndReason: 'rent_unpaid', board: { ...won(0).board!, level: 70 }, stats: { ...won(0).stats, highestLevel: 70 } });
        const save = { ...after(run), unlocks: [...(after(run).unlocks ?? []), ...FEATS.map((feat) => featTag(feat.id))] };
        const rows = endgameChaseRows(run, save);
        const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
        expect(byId.next_depth?.value).toBe('Every Depth is open');
        expect(byId.endless?.value).toBe('Deepest: floor 70');
        expect(byId.feats).toBeUndefined();
    });

    it('has an epilogue for every Depth, each its own, and Endless adds the way down', () => {
        expect(WARDEN_EPILOGUES).toHaveLength(MAX_DEPTH + 1);
        expect(new Set(WARDEN_EPILOGUES).size).toBe(MAX_DEPTH + 1);
        expect(wardenEpilogue({ depth: 3 })).toBe(WARDEN_EPILOGUES[3]);
        expect(wardenEpilogue({ depth: 3, endless: true, runEndReason: 'rent_unpaid' })).toBe(`${WARDEN_EPILOGUES[3]} Then you went on, until the depths collected.`);
        expect(wardenEpilogue({ depth: 3, endless: true, runEndReason: 'miss_budget' })).toBe(`${WARDEN_EPILOGUES[3]} Then you went on, into Endless.`);
    });
});
