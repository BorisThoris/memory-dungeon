import { describe, expect, it } from 'vitest';
import { createDefaultSaveData } from './save-data';
import { normalizeSteamRunStats, steamRunStatEntries, steamRunStatsFromSave } from './steam-stats';

describe('Steam stats from the profile (SR-B4)', () => {
    it('reads a fresh profile as all zeros', () => {
        expect(steamRunStatsFromSave(createDefaultSaveData())).toEqual({
            runsFinished: 0,
            deepestFloor: 0,
            wardenClears: 0
        });
    });

    it('sends the profile totals: runs, the deepest floor and Warden falls', () => {
        const save = createDefaultSaveData();
        const stats = steamRunStatsFromSave({
            ...save,
            playerStats: {
                ...save.playerStats!,
                runsFinished: 12,
                descent: {
                    bestDepth: 2,
                    deepestActId: 'abyss',
                    deepestDreadTierId: null,
                    deepestFloor: 61,
                    wardenClears: 2
                }
            }
        });
        expect(stats).toEqual({ runsFinished: 12, deepestFloor: 61, wardenClears: 2 });
        expect(steamRunStatEntries(stats)).toEqual([
            ['STAT_RUNS_FINISHED', 12],
            ['STAT_DEEPEST_FLOOR', 61],
            ['STAT_WARDEN_CLEARS', 2]
        ]);
    });

    it('distrusts whatever the renderer sends', () => {
        expect(normalizeSteamRunStats({ runsFinished: 3.9, deepestFloor: Number.POSITIVE_INFINITY, wardenClears: -1 })).toEqual({
            runsFinished: 3,
            deepestFloor: 0,
            wardenClears: 0
        });
        expect(normalizeSteamRunStats('nonsense')).toEqual({ runsFinished: 0, deepestFloor: 0, wardenClears: 0 });
        expect(normalizeSteamRunStats({ runsFinished: 1e12 }).runsFinished).toBe(2_147_483_647);
    });
});
