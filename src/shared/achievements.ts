import type { AchievementId, RunState, SaveData } from './contracts';
import { ACHIEVEMENT_CATALOG, type AchievementCodexEntry } from './mechanics-encyclopedia';
import { runRecord } from './run-record-guards';
import { runNonNegativeInteger } from './run-number-guards';
import { DESCENT_ACTS, ENDLESS_CYCLE_FLOOR_COUNT, type DescentActId } from './floor-mutator-schedule';
import { MAX_DEPTH, runDepth } from './depth-rules';
import { ACHIEVEMENT_IDS } from './save-data';
import { missesLeft } from './miss-bank';
import { normalizeSessionStats, TILE_TRAIT_COUNT_KINDS } from './session-stats-rules';
import { descentFloorFor } from './descent-length-rules';
import { normalizeStartingKitsCleared, runStartingKit, STARTING_KITS, type StartingKitId } from './starting-kit-rules';
import { isCountedDailyRun } from './daily-seed';
import { heldRelicIds, RELIC_SLOTS } from './run-relic-rules';
import { PENDULUM_PER_FLOOR } from './relic-pool-loom';
import { isKeeperFloor } from './keeper-rules';
import { isCartographerFloor } from './cartographer-rules';
import { isWardenFloor } from './warden-rules';

/** Run-score milestones, in points. Named for the Codex copy and the tests; the ids they unlock are older than the numbers. */
export const SCORE_MILESTONE_FIRST = 10_000;
export const SCORE_MILESTONE_SECOND = 100_000;

export type AchievementDefinition = AchievementCodexEntry;

/** Pairs one break has to take: four, the Fever cap (`BREAK_PAIR_CAP`) since the pop was capped on 2026-09-23. */
export const CHUNK_SIX_PAIRS = 4;

/** A ripple worth an achievement: the pop, a partner's clump, and that partner's clump. */
export const CHAIN_REACTION_WAVES = 3;

/**
 * The repeat-play ladder, at the spacing of the only comparable product that publishes one.
 *
 * `docs/MARKET_SURVEY.md` §3: across nine products almost every published statistic is a one-time
 * lifetime unlock, which cannot separate a player who did something once from one who did it five
 * hundred times. Luck be a Landlord is the exception, and its curve - 41.1% at 5 wins, 30.8% at 10,
 * 8.1% at 25, 2.2% at 50, 0.9% at 100 - is the only real engagement data in public anywhere in the
 * survey. The shape is the finding: a near-fourfold fall between 10 and 25, then a long flat tail.
 *
 * These rungs are that spacing, so after launch this game's own curve can be read against the one
 * that exists. They are instrumentation, not content: nothing in the game unlocks behind them.
 */
export const RUNS_FINISHED_THRESHOLDS: ReadonlyArray<readonly [AchievementId, number]> = [
    ['ACH_RUNS_FIVE', 5],
    ['ACH_RUNS_TEN', 10],
    ['ACH_RUNS_TWENTY_FIVE', 25],
    ['ACH_RUNS_FIFTY', 50],
    ['ACH_RUNS_HUNDRED', 100]
] as const;

/** The act bosses' floors and the Warden's, from the Descent's own acts (`floor-mutator-schedule.ts`). */
const actBossFloor = (id: DescentActId): number => DESCENT_ACTS.find((act) => act.id === id)!.bossFloor!;
export const REACH_FLOORS: ReadonlyArray<readonly [AchievementId, number]> = [
    ['ACH_REACH_KEEPER', actBossFloor('living_dungeon')],
    ['ACH_REACH_CARTOGRAPHER', actBossFloor('deep')],
    ['ACH_REACH_WARDEN', actBossFloor('abyss')]
];

/** The Warden felled at every fifth Depth (`depth-rules.ts`). */
export const DEPTH_ACHIEVEMENTS: ReadonlyArray<readonly [AchievementId, number]> = [
    ['ACH_DEPTH_FIVE', 5],
    ['ACH_DEPTH_TEN', 10],
    ['ACH_DEPTH_FIFTEEN', 15],
    ['ACH_DEPTH_TWENTY', MAX_DEPTH]
];

/*
 * The variety pass (2026-12-12, `docs/product/ACHIEVEMENTS_VARIETY_2026-12-12.md`). Each is a statement about play with a
 * feature that had none: a kit, Today's descent, the ban list, a full set of relics, relics acting together, the Pendulum.
 * None asks for a day in a row or a number of days: missing a day costs nothing (thesis §25.1.3).
 */
/** Different relics that have to act on one floor for `ACH_RELIC_CHORUS`. */
export const RELIC_CHORUS_RELICS = 3;

/** The kits a profile has cleared a floor with, this run's included once it has cleared one. */
export const startingKitsClearedWith = (run: Pick<RunState, 'startingKit' | 'stats'>, saveData: Pick<SaveData, 'playerStats'>): StartingKitId[] => {
    const kit = runStartingKit(run);
    const saved = normalizeStartingKitsCleared(saveData.playerStats?.startingKitsCleared);
    return kit && normalizeSessionStats(run.stats).levelsCleared >= 1 ? normalizeStartingKitsCleared([...saved, kit]) : saved;
};

/**
 * The profile with this run's kit counted toward `ACH_KIT_EVERY`: only a run that counts achievements (not practice, a
 * shared table, the test pace or a debug run) and only once it has cleared a floor. Unchanged otherwise.
 */
export const mergeStartingKitCleared = (saveData: SaveData, run: RunState): SaveData => {
    if (!run.achievementsEnabled) return saveData;
    const before = normalizeStartingKitsCleared(saveData.playerStats?.startingKitsCleared);
    const after = startingKitsClearedWith(run, saveData);
    if (after.length === before.length) return saveData;
    const playerStats = saveData.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] };
    return { ...saveData, playerStats: { ...playerStats, startingKitsCleared: after } };
};

/** The most different relics that acted on any one floor of the run, from the run's own trigger count. */
export const mostRelicsActingOnOneFloor = (run: Pick<RunState, 'relicTriggerTotals'>): number => {
    const byFloor = new Map<number, Set<string>>();
    for (const total of run.relicTriggerTotals ?? []) {
        if (runNonNegativeInteger(total.times) <= 0) continue;
        const ids = byFloor.get(total.floor) ?? new Set<string>();
        ids.add(total.id);
        byFloor.set(total.floor, ids);
    }
    return Math.max(0, ...[...byFloor.values()].map((ids) => ids.size));
};

/** The most times the Pendulum lit a partner on any one floor of the run. */
export const mostPendulumLightsOnOneFloor = (run: Pick<RunState, 'relicTriggerTotals'>): number =>
    Math.max(0, ...(run.relicTriggerTotals ?? []).filter((total) => total.id === 'pendulum').map((total) => runNonNegativeInteger(total.times)));

/*
 * The mastery pass (2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`): playing well where nothing asked it
 * yet. Each reads state the run already carries and none asks for a count of sessions. A "clean" floor is one cleared with
 * no miss on it (`LevelResult.mistakes`); powers are allowed, which keeps them apart from Perfect Memory.
 */
/** Links of one chain for `ACH_CHAIN_THIRTY`. */
export const CHAIN_MASTERY_LINKS = 30;
/** Mutators live on one floor cleared without a miss, for `ACH_THREE_MUTATORS_NO_MISS`. */
export const MUTATORS_ON_A_CLEAN_FLOOR = 3;
/** Turns under the floor's par, for `ACH_PAR_FIFTEEN_UNDER`. */
export const TURNS_UNDER_PAR = 15;
/**
 * The smallest Zone whose every pair has to be matched for `ACH_ZONE_FOUR_PERFECT`: a Legendary one
 * (`ZONE_PAIRS_AT_LEGENDARY`, written here because `zone-rules.ts` pulls in the turn engine; the test holds them equal).
 */
export const PERFECT_ZONE_PAIRS = 4;
/** A realm's attunement depth (the travel door's numeral), for `ACH_REALM_DEPTH_TEN`. */
export const REALM_DEPTH_MASTERY = 10;
/** Gold one floor's clear pays (`LevelResult.goldEarned`), for `ACH_FLOOR_GOLD_HUNDRED`. */
export const FLOOR_GOLD_MASTERY = 100;

/**
 * The floor this state has just cleared, or null: the run stands on the cleared board, whose result is the last one.
 * After the descent `lastLevelResult` still names the floor before, so a rule about "the floor" asks for this.
 */
export const justClearedResult = (run: Pick<RunState, 'status' | 'board' | 'lastLevelResult'>): NonNullable<RunState['lastLevelResult']> | null => {
    const result = run.lastLevelResult;
    if (run.status !== 'levelComplete' || !result || !run.board || result.level !== run.board.level) return null;
    return result;
};

/** The deepest attunement the run holds in any one realm. */
export const deepestRealmAttunement = (run: Pick<RunState, 'realmAttunement'>): number =>
    Math.max(0, ...Object.values(run.realmAttunement ?? {}).map((level) => runNonNegativeInteger(level)));

/** Re-export encyclopedia copy (single source of truth). */
export const ACHIEVEMENT_BY_ID: Record<AchievementId, AchievementDefinition> = ACHIEVEMENT_CATALOG;

export const ACHIEVEMENTS: AchievementDefinition[] = ACHIEVEMENT_IDS.map((id) => ACHIEVEMENT_BY_ID[id]);

export interface AchievementProgressRow {
    id: AchievementId;
    earned: boolean;
}

export interface AchievementProgressSummary {
    earned: number;
    total: number;
}

export const getAchievementProgressRows = (input: unknown): AchievementProgressRow[] => {
    const state = runRecord(input);
    return ACHIEVEMENT_IDS.map((id) => ({ id, earned: state[id] === true }));
};

export const getAchievementProgressSummary = (input: unknown): AchievementProgressSummary => {
    const rows = getAchievementProgressRows(input);
    return {
        earned: rows.filter((row) => row.earned).length,
        total: rows.length
    };
};

export const evaluateAchievementUnlocks = (run: RunState, saveData: SaveData): AchievementId[] => {
    if (!run.achievementsEnabled) {
        return [];
    }

    const unlocked: AchievementId[] = [];
    const stats = normalizeSessionStats(run.stats);

    if (stats.levelsCleared >= 1 && !saveData.achievements.ACH_FIRST_CLEAR) {
        unlocked.push('ACH_FIRST_CLEAR');
    }

    if (stats.highestLevel >= 5 && !saveData.achievements.ACH_LEVEL_FIVE) {
        unlocked.push('ACH_LEVEL_FIVE');
    }

    /*
     * Gen 181: the score milestones are a new record season. Under multiplicative scoring and the
     * floor-end bonus a clean player banks about a thousand by floor two and ten thousand by floor
     * seven, so the two milestones sit at ten and a hundred thousand - mid-run and deep-run - and
     * keep their ids, which save data holds. Their Steam API names state the real thresholds
     * (`steam-achievement-api-names.ts`, SR-B1).
     */
    if (stats.totalScore >= SCORE_MILESTONE_FIRST && !saveData.achievements.ACH_SCORE_THOUSAND) {
        unlocked.push('ACH_SCORE_THOUSAND');
    }

    if (
        run.lastLevelResult?.perfect &&
        !saveData.achievements.ACH_PERFECT_CLEAR &&
        !run.powersUsedThisRun
    ) {
        unlocked.push('ACH_PERFECT_CLEAR');
    }

    /*
     * Gen 183: the id is a Steam API name and stays. Since 2026-09-23 the achievement is "Last
     * Miss Standing" - the floor cleared with the miss bank already empty, so one more miss on it
     * would have ended the run.
     */
    if (
        run.lastLevelResult != null &&
        runNonNegativeInteger(run.lastLevelResult.mistakes) > 0 &&
        missesLeft(run) === 0 &&
        !saveData.achievements.ACH_LAST_LIFE
    ) {
        unlocked.push('ACH_LAST_LIFE');
    }

    if (
        run.gameMode === 'endless' &&
        stats.highestLevel >= 10 &&
        !saveData.achievements.ACH_ENDLESS_TEN
    ) {
        unlocked.push('ACH_ENDLESS_TEN');
    }

    /*
     * The rules below point at the rest of the game. Each reads state the run already carries, so
     * none of them needs its own counter: a player who never draws a warden simply never trips the
     * warden one, and the achievement list on the store page is what tells them it is there.
     */
    const award = (id: AchievementId, earned: boolean): void => {
        if (earned && !saveData.achievements[id]) {
            unlocked.push(id);
        }
    };

    /*
     * Repeat play. `runsFinished` is the profile's lifetime count and it has already been
     * incremented for this run by the time the unlocks are evaluated - the run that takes a player
     * to five is the run that unlocks the fifth-run achievement, not the sixth.
     */
    const runsFinished = runNonNegativeInteger(saveData.playerStats?.runsFinished);
    for (const [id, threshold] of RUNS_FINISHED_THRESHOLDS) {
        award(id, runsFinished >= threshold);
    }

    award('ACH_ENDLESS_CYCLE', run.gameMode === 'endless' && stats.highestLevel >= ENDLESS_CYCLE_FLOOR_COUNT);
    award('ACH_ENDLESS_TWENTY', run.gameMode === 'endless' && stats.highestLevel >= 20);
    award('ACH_SCORE_TEN_THOUSAND', stats.totalScore >= SCORE_MILESTONE_SECOND);
    award('ACH_STREAK_TEN', runNonNegativeInteger(stats.bestStreak) >= 10);
    // Every trait kind matched at least once. Five of nine used to be enough; with four kinds left
    // the scholar has to have met all of them.
    award(
        'ACH_TRAIT_SCHOLAR',
        TILE_TRAIT_COUNT_KINDS.every((kind) => runNonNegativeInteger(stats.tileTraitMatches?.[kind]) > 0)
    );
    award('ACH_NO_POWERS_TEN', runNonNegativeInteger(saveData.playerStats?.bestFloorNoPowers) >= 10);
    // The chain loop's own four: reached through play a fixture proves (achievement-reachability.test.ts).
    award('ACH_FIRST_FEVER', runNonNegativeInteger(run.feverBreaksThisRun) >= 1);
    award('ACH_CHUNK_SIX', runNonNegativeInteger(run.biggestChunkPairs) >= CHUNK_SIX_PAIRS);
    award('ACH_EXTREME_FEVER', run.lastLevelResult?.momentumBonusTier === 'fever');
    award('ACH_NOTHING_HELD_IT', runNonNegativeInteger(run.chunkDropsThisRun) >= 1);
    award('ACH_CHAIN_REACTION', runNonNegativeInteger(run.bestRippleThisRun) >= CHAIN_REACTION_WAVES);

    // The reach curve (DGE-028): the boss floors stood on, the Warden felled, Endless entered, and the
    // Warden felled at every fifth Depth. Each reads state a Classic run already carries.
    for (const [id, floor] of REACH_FLOORS) {
        // The shorter Descent (`descent-length-rules.ts`): the boss floor stood on is the content floor reached.
        award(id, descentFloorFor(stats.highestLevel, run.runRulesVersion) >= floor);
    }
    const wardenFelled = run.wardenOutcome === 'cleared';
    award('ACH_WARDEN_FELLED', wardenFelled);
    award('ACH_ENDLESS_ENTERED', wardenFelled && run.endless === true);
    for (const [id, depth] of DEPTH_ACHIEVEMENTS) {
        award(id, wardenFelled && runDepth(run) >= depth);
    }

    // The variety pass (2026-12-12): each reads state the run or the profile already carries.
    const contentFloor = descentFloorFor(stats.highestLevel, run.runRulesVersion);
    const [keeper, , warden] = REACH_FLOORS.map(([, floor]) => floor) as [number, number, number];
    award('ACH_KIT_KEEPER', runStartingKit(run) !== null && contentFloor >= keeper);
    const kitsCleared = new Set(startingKitsClearedWith(run, saveData));
    award('ACH_KIT_EVERY', STARTING_KITS.every((kit) => kitsCleared.has(kit.id)));
    // Today's descent: the day's first attempt only (`isCountedDailyRun`), so a replay of the board earns nothing.
    const countedDaily = isCountedDailyRun(run);
    award('ACH_DAILY_CLEAR', countedDaily && stats.levelsCleared >= 1);
    award('ACH_DAILY_WARDEN', countedDaily && contentFloor >= warden);
    // The ban list the run kept (`relic-ban-rules.ts`): a list the rules emptied is no list.
    award('ACH_BANNED_WARDEN', wardenFelled && (run.relicBans?.length ?? 0) > 0);
    award('ACH_FULL_HANDS', heldRelicIds(run).length >= RELIC_SLOTS);
    award('ACH_RELIC_CHORUS', mostRelicsActingOnOneFloor(run) >= RELIC_CHORUS_RELICS);
    award('ACH_PENDULUM_FULL', mostPendulumLightsOnOneFloor(run) >= PENDULUM_PER_FLOOR);

    // The mastery pass (2026-12-16): the floor just cleared, without a miss where it says so.
    const cleared = justClearedResult(run);
    const clean = cleared !== null && runNonNegativeInteger(cleared.mistakes) === 0;
    award('ACH_KEEPER_NO_MISS', clean && isKeeperFloor(run.board));
    award('ACH_CARTOGRAPHER_NO_MISS', clean && isCartographerFloor(run.board));
    award('ACH_WARDEN_NO_MISS', clean && isWardenFloor(run.board));
    award('ACH_THREE_MUTATORS_NO_MISS', clean && new Set(run.activeMutators ?? []).size >= MUTATORS_ON_A_CLEAN_FLOOR);
    award('ACH_CONFLUENCE_NO_MISS', clean && run.realmSecondaryId != null);
    award(
        'ACH_PAR_FIFTEEN_UNDER',
        cleared !== null && cleared.parTurns != null && cleared.turnsTaken != null && cleared.parTurns - cleared.turnsTaken >= TURNS_UNDER_PAR
    );
    award('ACH_FLOOR_GOLD_HUNDRED', cleared !== null && runNonNegativeInteger(cleared.goldEarned) >= FLOOR_GOLD_MASTERY);
    award('ACH_CHAIN_THIRTY', Math.max(runNonNegativeInteger(run.bestChainThisRun), runNonNegativeInteger(run.bestChainThisFloor)) >= CHAIN_MASTERY_LINKS);
    const zone = run.lastZone;
    award(
        'ACH_ZONE_FOUR_PERFECT',
        zone != null && zone.pairs >= PERFECT_ZONE_PAIRS && zone.matched >= zone.pairs && runNonNegativeInteger(zone.missed) === 0
    );
    award('ACH_REALM_DEPTH_TEN', deepestRealmAttunement(run) >= REALM_DEPTH_MASTERY);

    return unlocked;
};
