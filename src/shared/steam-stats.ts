import type { SaveData, SteamRunStats } from './contracts';

/**
 * Steam stats (SR-B4): the few profile totals a Steam profile page, and later trading cards, can
 * read. Each needs a row on the Partner site (Stats & Achievements > Stats) with exactly this API
 * name, type INT, "Set by" Client, "Increment only" on. Until a row exists Steam answers `null` for
 * it and the game skips it quietly. `yarn steam:partner-config` prints the rows.
 */
export const STEAM_STAT_API_NAME: { readonly [K in keyof SteamRunStats]: string } = {
    runsFinished: 'STAT_RUNS_FINISHED',
    deepestFloor: 'STAT_DEEPEST_FLOOR',
    wardenClears: 'STAT_WARDEN_CLEARS'
};

/** What each stat counts, as the Partner-site "Display Name" column wants it. */
export const STEAM_STAT_DISPLAY_NAME: { readonly [K in keyof SteamRunStats]: string } = {
    runsFinished: 'Runs finished',
    deepestFloor: 'Deepest floor reached',
    wardenClears: 'Warden falls'
};

const STAT_KEYS = Object.keys(STEAM_STAT_API_NAME) as (keyof SteamRunStats)[];

const wholeNonNegative = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 2_147_483_647) : 0;

/** The totals as the profile holds them after a run is recorded. Missing records read as zero. */
export const steamRunStatsFromSave = (saveData: SaveData): SteamRunStats => ({
    runsFinished: wholeNonNegative(saveData.playerStats?.runsFinished),
    deepestFloor: wholeNonNegative(saveData.playerStats?.descent?.deepestFloor),
    wardenClears: wholeNonNegative(saveData.playerStats?.descent?.wardenClears)
});

/** Untrusted input from the renderer: every field a whole, non-negative int32, anything else zero. */
export const normalizeSteamRunStats = (value: unknown): SteamRunStats => {
    const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    return {
        runsFinished: wholeNonNegative(record.runsFinished),
        deepestFloor: wholeNonNegative(record.deepestFloor),
        wardenClears: wholeNonNegative(record.wardenClears)
    };
};

export const steamRunStatEntries = (stats: SteamRunStats): ReadonlyArray<readonly [string, number]> =>
    STAT_KEYS.map((key) => [STEAM_STAT_API_NAME[key], stats[key]] as const);
