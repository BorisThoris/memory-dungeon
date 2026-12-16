import { tr } from './i18n';
import { isEndlessUnlocked, normalizeDescentRecord } from './descent-record';
import { DESCENT_ACTS } from './floor-mutator-schedule';
import { DREAD_TIERS } from './dread-rules';
import { COSMETIC_CATALOG, getEquippedCosmeticId } from './cosmetics';
import { FEATURE_CLOUD_SAVE } from './feature-flags';
import { countEligibleHonors } from './honorUnlocks';
import { getMetaProgressionBoard, getMetaProgressionFeedback } from './meta-progression';
import { runNonNegativeInteger } from './run-number-guards';
import type { SaveData } from './contracts';

export type CloudSyncState = 'not_available' | 'available';

export interface ProfileSaveShellSummary {
    profileScope: 'single_local_profile';
    profileLevel: number;
    honorMarks: number;
    honorsEarned: number;
    difficultyTierLabel: string;
    honorMarksToNextLevel: number;
    nextMilestoneLabel: string | null;
    nextMilestoneProgressCopy: string;
    nextRewardTitle: string | null;
    nextRewardProgressCopy: string | null;
    nextHonorMarkSourceCopy: string | null;
    progressionMotivationCopy: string;
    cosmeticOwned: number;
    runHistoryEntries: number;
    runsFinished: number;
    sharpFloors: number;
    saveLocationCopy: string;
    cloudSyncState: CloudSyncState;
    cloudSyncCopy: string;
    exportCopy: string;
    importCopy: string;
    resetCopy: string;
}

export interface ProfileSummaryRow {
    id: 'profile_level' | 'honor_marks' | 'best_score' | 'cosmetics' | 'history' | 'runs_finished' | 'descent';
    label: string;
    value: string;
    source: string;
}

export interface SaveTrustRow {
    id: 'slot_scope' | 'cloud_sync' | 'export_import' | 'backup' | 'reset';
    label: string;
    status: 'active' | 'not_available' | 'deferred' | 'manual';
    description: string;
}

export const buildProfileSaveShellSummary = (
    save: SaveData,
    { cloudSaveAvailable = FEATURE_CLOUD_SAVE }: { cloudSaveAvailable?: boolean } = {}
): ProfileSaveShellSummary => {
    const board = getMetaProgressionBoard(save);
    const progression = getMetaProgressionFeedback(save);
    return {
        profileScope: 'single_local_profile',
        profileLevel: board.level,
        honorMarks: board.summary.honorMarks,
        honorsEarned: countEligibleHonors(save),
        difficultyTierLabel: progression.difficultyTierLabel,
        honorMarksToNextLevel: progression.honorMarksToNextLevel,
        nextMilestoneLabel: progression.nextMilestone?.label ?? null,
        nextMilestoneProgressCopy: progression.nextMilestoneCopy,
        nextRewardTitle: progression.nextReward?.title ?? null,
        nextRewardProgressCopy: progression.nextReward?.progressCopy ?? null,
        nextHonorMarkSourceCopy: progression.nextHonorMarkSource?.nextMarkCopy ?? null,
        progressionMotivationCopy: progression.motivationCopy,
        cosmeticOwned: board.summary.cosmeticOwned,
        // The runs the journal keeps (`save.runHistory`, capped). It counted the journal screen's rows once, which a
        // fresh profile has two of, and showed "2 of 0 runs finished".
        runHistoryEntries: Array.isArray(save.runHistory) ? save.runHistory.length : 0,
        // A save older than the counter kept runs it never counted: never fewer finished than kept.
        runsFinished: Math.max(runNonNegativeInteger(save.playerStats?.runsFinished), Array.isArray(save.runHistory) ? save.runHistory.length : 0),
        sharpFloors: runNonNegativeInteger(save.playerStats?.sharpFloors),
        saveLocationCopy: tr.s('One profile, saved on this device.'),
        cloudSyncState: cloudSaveAvailable ? 'available' : 'not_available',
        cloudSyncCopy: cloudSaveAvailable
            ? tr.s('Platform cloud sync is available for this profile.')
            : tr.s('Cloud sync is not available in this build, so your progress stays on this device.'),
        exportCopy: tr.s('Sharing a run shares only that run: never an account or personal details.'),
        importCopy: tr.s('Saves from older versions are brought up to date when the game loads them.'),
        resetCopy: tr.s('Reset to defaults changes only settings. Delete all progress, beside it, erases the profile after its own confirmation.')
    };
};

/** The label of whatever is equipped in a slot, or the slot's default when nothing is. */
const equippedCosmeticLabel = (save: SaveData, slot: 'title' | 'crest' | 'card_back'): string | null => {
    const id = getEquippedCosmeticId(save, slot);
    return id === null ? null : COSMETIC_CATALOG[id].label;
};

/** How deep this profile has been, and whether the Warden has fallen to it. */
const descentSummaryRow = (save: SaveData): ProfileSummaryRow => {
    const record = normalizeDescentRecord(save.playerStats?.descent);
    const act = DESCENT_ACTS.find((entry) => entry.id === record.deepestActId);
    const dread = DREAD_TIERS.find((tier) => tier.id === record.deepestDreadTierId);
    const warden = record.wardenClears > 0
        ? tr`The Warden fell ${record.wardenClears === 1 ? 'once' : tr`${record.wardenClears} times`}${isEndlessUnlocked(save) ? tr.s(' · Endless open') : ''}`
        : tr.s('The Warden still stands');
    // The Depths (DGE-025): the deepest one opened rides the Warden's words.
    const depths = record.bestDepth > 0 ? tr` · Depth ${record.bestDepth} open` : '';
    return {
        id: 'descent',
        label: tr.s('Deepest floor'),
        // A cell holds a short value (the landscape phone grid wraps on anything longer); the act, the
        // Warden and the Dread are the source line, which Settings shows under it.
        value: act ? String(record.deepestFloor) : tr.s('None'),
        source: act ? `${act.title} · ${warden}${depths}${dread ? tr` · Dread ${dread.name}` : ''}` : `${warden}${depths}`
    };
};

export const getProfileSummaryRows = (save: SaveData): ProfileSummaryRow[] => {
    const summary = buildProfileSaveShellSummary(save);
    // Cosmetics used to be a bare count here, which meant earning the Ascendant V title showed a
    // number going from 0 to 1 and never said what had been won. The count moves to the source
    // line and the names take the cell.
    const title = equippedCosmeticLabel(save, 'title');
    const crest = equippedCosmeticLabel(save, 'crest');
    const cardBack = equippedCosmeticLabel(save, 'card_back');
    return [
        { id: 'profile_level', label: tr.s('Profile level'), value: String(summary.profileLevel), source: tr.s('Honor marks') },
        { id: 'honor_marks', label: tr.s('Honor marks'), value: String(summary.honorMarks), source: tr.s('Achievements/dailies/mastery') },
        /* The source line is shown to the player under the value; it used to print the save field's name. */
        { id: 'best_score', label: tr.s('Best score'), value: runNonNegativeInteger(save.bestScore).toLocaleString('en-US'), source: tr.s('Highest single-run score') },
        {
            id: 'cosmetics',
            label: tr.s('Title'),
            value: title ?? tr.s('None'),
            source: tr`${crest ?? tr.s('No crest')} · ${cardBack ?? tr.s('Classic back')} · ${summary.cosmeticOwned} owned`
        },
        /*
         * Two different numbers on one row, because the difference is the point and a seventh row
         * does not fit: the journal holds the last twenty runs and the counter holds every run this
         * profile has ever finished. Showing only the first is how a player who has played two
         * hundred runs sees "20" and reads it as a total. It was a row of its own for one run of the
         * fit contract, which clipped an objective card on a phone - `runs_finished` stays in the
         * id union so the source line has a name, and the value lives beside the rows it corrects.
         */
        {
            id: 'history',
            label: tr.s('Recent runs kept'),
            value: String(summary.runHistoryEntries),
            source: tr`of ${summary.runsFinished} runs finished`
        },
        /*
         * The Descent (DGE-031) takes the sixth cell: the Sharp-floor count it held is the screen's subtitle
         * already, and a seventh row does not fit a phone (above).
         */
        descentSummaryRow(save)
    ];
};

export const getSaveTrustRows = (
    save: SaveData,
    options: { cloudSaveAvailable?: boolean } = {}
): SaveTrustRow[] => {
    const summary = buildProfileSaveShellSummary(save, options);
    return [
        {
            id: 'slot_scope',
            label: tr.s('Single local profile'),
            status: 'active',
            description: summary.saveLocationCopy
        },
        {
            id: 'cloud_sync',
            label: tr.s('Cloud sync'),
            status: summary.cloudSyncState === 'available' ? 'active' : 'deferred',
            description: summary.cloudSyncCopy
        },
        {
            id: 'export_import',
            label: tr.s('Sharing and older saves'),
            status: 'manual',
            description: `${summary.exportCopy} ${summary.importCopy}`
        },
        {
            id: 'backup',
            label: tr.s('Backups'),
            status: 'manual',
            description: tr.s('To keep a backup, or to play on another device, export your progress under About › Move progress.')
        },
        {
            id: 'reset',
            label: tr.s('Resetting'),
            status: 'manual',
            description: summary.resetCopy
        }
    ];
};
