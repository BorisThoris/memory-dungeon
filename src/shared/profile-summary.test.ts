import { describe, expect, it } from 'vitest';
import { createDefaultSaveData } from './save-data';
import { FEATURE_CLOUD_SAVE } from './feature-flags';
import { buildProfileSaveShellSummary, getProfileSummaryRows, getSaveTrustRows } from './profile-summary';

describe('REG-032 profile summary and save trust shell', () => {
    it('derives profile summary rows from real local save state', () => {
        const save = createDefaultSaveData();
        save.bestScore = 2400;
        save.playerStats = {
            ...save.playerStats!,
            sharpFloors: 3,
            bestFloorNoPowers: 5
        };
        save.unlocks = ['cosmetic:crest_daily_bronze'];

        const rows = getProfileSummaryRows(save);
        expect(rows.map((row) => row.id)).toContain('profile_level');
        expect(rows.find((row) => row.id === 'best_score')?.value).toBe('2,400');
        // The row names what was earned rather than counting it: this save owns the bronze crest,
        // so the crest has to appear by name somewhere a player can read it.
        const cosmeticRow = rows.find((row) => row.id === 'cosmetics');
        expect(cosmeticRow?.value).toBe('Seeker');
        expect(cosmeticRow?.source).toContain('Bronze Crest');
        expect(cosmeticRow?.source).toContain('1 owned');
        expect(rows.every((row) => row.source.length > 0)).toBe(true);
    });

    it('counts kept runs, not journal rows, and never more kept than finished', () => {
        // A fresh profile read "Recent runs kept 2 of 0 runs finished": the journal screen's two rows were counted.
        const fresh = getProfileSummaryRows(createDefaultSaveData()).find((row) => row.id === 'history');
        expect(fresh?.value).toBe('0');
        expect(fresh?.source).toBe('of 0 runs finished');
        // A save older than the counter: three runs kept, none counted.
        const old = createDefaultSaveData();
        old.runHistory = [{}, {}, {}] as unknown as NonNullable<typeof old.runHistory>;
        old.playerStats = { ...old.playerStats!, runsFinished: 0 };
        const oldRow = getProfileSummaryRows(old).find((row) => row.id === 'history');
        expect(oldRow?.value).toBe('3');
        expect(oldRow?.source).toBe('of 3 runs finished');
    });

    it('normalizes malformed best score before building profile summary rows', () => {
        const save = createDefaultSaveData();
        save.bestScore = Number.POSITIVE_INFINITY;

        const rows = getProfileSummaryRows(save);

        expect(rows.find((row) => row.id === 'best_score')?.value).toBe('0');
        expect(rows.map((row) => row.value).join(' ')).not.toMatch(/NaN|Infinity/);
    });

    it('counts earned honors separately from owned gameplay upgrades', () => {
        const save = createDefaultSaveData();
        save.bestScore = 2400;
        save.playerStats = {
            ...save.playerStats!,
            sharpFloors: 1,
            bestFloorNoPowers: 5
        };

        const summary = buildProfileSaveShellSummary(save);

        expect(summary.honorsEarned).toBe(3);
        expect(summary.honorMarks).toBeGreaterThan(0);
    });

    it('includes progression feedback for profile motivation copy', () => {
        const save = createDefaultSaveData();
        save.playerStats = {
            ...save.playerStats!,
            sharpFloors: 4,
            bestFloorNoPowers: 2
        };

        const summary = buildProfileSaveShellSummary(save);

        expect(summary).toMatchObject({
            difficultyTierLabel: 'Initiate tier',
            honorMarksToNextLevel: 4,
            nextMilestoneLabel: 'Adept tier',
            nextMilestoneProgressCopy: 'Adept tier at profile level 3 (4 honor marks).',
            nextHonorMarkSourceCopy: 'Clear one more Sharp floor for 1 honor mark.'
        });
        // The relic shrine's extra pick led the reward slot until the draft went (Gen 175).
        expect(summary.nextRewardTitle).not.toBe('Week of Archives');
        expect(summary.progressionMotivationCopy).toMatch(/^Next: /);
    });

    it('explains save scope, cloud deferral, export/import, backup, and reset behavior', () => {
        const rows = getSaveTrustRows(createDefaultSaveData());
        expect(rows.map((row) => row.id)).toEqual(['slot_scope', 'cloud_sync', 'export_import', 'backup', 'reset']);
        expect(rows.find((row) => row.id === 'cloud_sync')?.status).toBe('deferred');
        expect(rows.find((row) => row.id === 'reset')?.description).toMatch(/confirmation/i);
    });

    it('uses the product cloud-save feature gate for default save-trust copy', () => {
        /*
         * The flag is off unless a packaging step sets `VITE_FEATURE_CLOUD_SAVE=1`, which should
         * only happen once Steam Auto-Cloud is actually configured. What matters is that the copy
         * follows the flag in both directions rather than that the flag has one fixed value.
         */
        expect(FEATURE_CLOUD_SAVE).toBe(false);

        const off = buildProfileSaveShellSummary(createDefaultSaveData(), { cloudSaveAvailable: false });
        expect(off.cloudSyncState).toBe('not_available');
        expect(off.cloudSyncCopy).toMatch(/not available in this build/i);

        const on = buildProfileSaveShellSummary(createDefaultSaveData(), { cloudSaveAvailable: true });
        expect(on.cloudSyncState).not.toBe('not_available');
        expect(on.cloudSyncCopy).not.toMatch(/not available in this build/i);
    });

    it('keeps the explicit cloud availability override for platform-specific shells', () => {
        const rows = getSaveTrustRows(createDefaultSaveData(), { cloudSaveAvailable: true });

        expect(rows.find((row) => row.id === 'cloud_sync')).toEqual({
            id: 'cloud_sync',
            label: 'Cloud sync',
            status: 'active',
            description: 'Platform cloud sync is available for this profile.'
        });
    });
});
