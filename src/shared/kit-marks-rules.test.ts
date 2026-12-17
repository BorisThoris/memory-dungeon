import { describe, expect, it } from 'vitest';
import type { RunState } from './contracts';
import { createNewRun } from './game';
import { createDefaultSaveData, normalizeUnknownSaveData } from './save-data';
import { MAX_DEPTH } from './depth-rules';
import { withFastDescent } from './descent-pace-rules';
import { STARTING_KITS } from './starting-kit-rules';
import { KIT_MARK_STARTS, kitMarkFromRun, kitMarkLine, normalizeKitMarks, recordKitMark, startsUnmarkedAt } from './kit-marks-rules';

/** A finished run with this start and Depth, ended for `reason`. */
const finished = (reason: RunState['runEndReason'], extra: Partial<RunState> = {}): RunState => {
    const base = createNewRun(0, { runSeed: 5151 });
    return { ...base, status: 'gameOver', runEndReason: reason, ...extra };
};

describe('kit marks (2026-12-17)', () => {
    it('keeps a mark for the plain start and every shipped kit, and no other', () => {
        expect(KIT_MARK_STARTS).toEqual(['plain', ...STARTING_KITS.map((kit) => kit.id)]);
        expect(KIT_MARK_STARTS).not.toContain('lamplighter');
    });

    it('a run earns its start’s mark at its Depth once the Warden falls: the win, or Endless gone on from it', () => {
        expect(kitMarkFromRun(finished('warden_cleared', { depth: 4, startingKit: 'seer' }))).toEqual({ start: 'seer', depth: 4 });
        expect(kitMarkFromRun(finished('rent_unpaid', { endless: true, wardenOutcome: 'fell', depth: 2 }))).toEqual({ start: 'plain', depth: 2 });
        expect(kitMarkFromRun(finished('miss_budget', { depth: 4, startingKit: 'seer' }))).toBeNull();
        // A run that keeps no record keeps no mark.
        expect(kitMarkFromRun(withFastDescent(finished('warden_cleared')))).toBeNull();
        expect(kitMarkFromRun(finished('warden_cleared', { passAndPlay: { seats: [], activeSeatIndex: 0 } as unknown as RunState['passAndPlay'] }))).toBeNull();
    });

    it('a mark only rises, and survives a save round trip', () => {
        let save = recordKitMark(createDefaultSaveData(), finished('warden_cleared', { depth: 3, startingKit: 'sapper' }));
        expect(save.playerStats?.kitMarks).toEqual({ sapper: 3 });
        const shallower = recordKitMark(save, finished('warden_cleared', { depth: 1, startingKit: 'sapper' }));
        expect(shallower).toBe(save);
        save = recordKitMark(save, finished('warden_cleared', { depth: 0 }));
        expect(save.playerStats?.kitMarks).toEqual({ sapper: 3, plain: 0 });
        const loaded = normalizeUnknownSaveData(JSON.parse(JSON.stringify(save)));
        expect(loaded.playerStats?.kitMarks).toEqual({ sapper: 3, plain: 0 });
        expect(normalizeUnknownSaveData(JSON.parse(JSON.stringify(createDefaultSaveData()))).playerStats?.kitMarks).toBeUndefined();
    });

    it('a damaged mark is dropped, never invented', () => {
        expect(normalizeKitMarks({ plain: 2, seer: 2.5, sapper: -1, purse: MAX_DEPTH + 1, lamplighter: 3, nobody: 4, gilded: '5', spare: MAX_DEPTH })).toEqual({ plain: 2, spare: MAX_DEPTH });
        expect(normalizeKitMarks(null)).toEqual({});
        expect(normalizeKitMarks([1, 2])).toEqual({});
    });

    it('names the starts still unmarked at a Depth, and says each mark in words', () => {
        const marks = { plain: 5, seer: 2 };
        expect(startsUnmarkedAt(marks, 3)).toEqual(KIT_MARK_STARTS.filter((start) => start !== 'plain'));
        expect(startsUnmarkedAt(marks, 0)).toEqual(KIT_MARK_STARTS.filter((start) => start !== 'plain' && start !== 'seer'));
        expect(kitMarkLine(marks, 'seer')).toBe('Marked: the Warden fell to this start at Depth 2.');
        expect(kitMarkLine({ plain: 0 }, 'plain')).toBe('Marked: the Warden fell to this start.');
        expect(kitMarkLine(marks, 'purse')).toBe('The Warden has not fallen to this start.');
    });
});
