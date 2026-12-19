import { FEAT_IDS, FEAT_OPTION_IDS, featOptionTag, featTag } from './feat-unlocks';
import { ENDLESS_UNLOCK_TAG, normalizeDescentRecord } from './descent-record';
import { normalizeReplayRecord } from './replay-record';
import { normalizeDailyRecord, normalizeWeeklyRecord } from './daily-seed';
import { normalizeChallengesCompleted } from './authored-challenges';
import { normalizeStartingKitsCleared } from './starting-kit-rules';
import { normalizeKitMarks } from './kit-marks-rules';
import { normalizePlaytestRuns } from './playtest-run-log';
import { normalizePlaytestMode, normalizePlaytestPredictions } from './playtest-answers';
import { isRelicId, RELIC_IDS } from './run-relic-rules';
import {
    MUTATOR_IDS,
    RESOLVE_DELAY_MULTIPLIER_MIN,
    SAVE_SCHEMA_VERSION,
    type AchievementId,
    type AchievementState,
    type ContractFlags,
    type GameMode,
    type MutatorId,
    type PlayerStatsPersisted,
    type CosmeticSlot,
    type RelicId,
    type RunEndReason,
    type RunSummary,
    type SaveData,
    type Settings
} from './contracts';
import { z } from 'zod';
import { DEFAULT_KEY_BINDINGS, normalizeKeyBindings } from './key-bindings';
import type { ChainTier } from './chain-tier-rules';
import { COSMETIC_IDS, COSMETIC_SLOTS, cosmeticSlotOfId, type CosmeticId } from './cosmetic-ids';
import { HONOR_UNLOCK_IDS } from './honor-unlock-ids';
import { runArray, runFilteredArray } from './run-array-guards';
import { isRunRecord } from './run-record-guards';
import { normalizeRunHistory } from './run-history-log';
import { runFiniteNumberOrFallback, runNonNegativeIntegerOrFallback } from './run-number-guards';
import { evaluateSaveMigrationGate, isRecognizedSaveSchemaVersion } from './version-gate';
import { normalizeGameplayJournalSnapshot } from './gameplay-journal';

export const DEFAULT_SETTINGS: Settings = {
    masterVolume: 0.8,
    musicVolume: 0.55,
    dailyMusicEnabled: true,
    sfxVolume: 0.8,
    displayMode: 'windowed',
    uiScale: 1,
    reduceMotion: false,
    screenShakeIntensity: 1,
    graphicsQuality: 'medium',
    boardScreenSpaceAA: 'auto',
    boardBloomEnabled: false,
    debugFlags: {
        showDebugTools: false,
        allowBoardReveal: false,
        disableAchievementsOnDebug: true
    },
    boardPresentation: 'standard',
    cameraViewportModePreference: 'auto',
    tileFocusAssist: false,
    resolveDelayMultiplier: 1,
    weakerShuffleMode: 'full',
    echoFeedbackEnabled: true,
    distractionChannelEnabled: false,
    shuffleScoreTaxEnabled: false,
    pairProximityHintsEnabled: true,
    seenCardMarksEnabled: false,
    highContrast: false,
    pixelArt: false,
    vibration: true,
    largerText: false,
    waitOnMiss: false,
    keyBindings: DEFAULT_KEY_BINDINGS
};

/** Every way a run can end (`RunEndReason`); anything else in a save reads as unknown. */
const RUN_END_REASONS: readonly RunEndReason[] = ['turn_ceiling', 'miss_budget', 'quit', 'contract', 'pass_and_play_final_floor', 'warden_cleared', 'rent_unpaid', 'slain'];
const isRunEndReason = (value: unknown): value is RunEndReason => RUN_END_REASONS.includes(value as RunEndReason);

const DISPLAY_MODE_VALUES = ['windowed', 'fullscreen'] as const satisfies readonly Settings['displayMode'][];
const GRAPHICS_QUALITY_VALUES = ['low', 'medium', 'high'] as const satisfies readonly Settings['graphicsQuality'][];
const BOARD_SCREEN_SPACE_AA_VALUES = ['auto', 'smaa', 'msaa', 'off'] as const satisfies readonly Settings['boardScreenSpaceAA'][];
const BOARD_PRESENTATION_VALUES = ['standard', 'spaghetti', 'breathing'] as const satisfies readonly Settings['boardPresentation'][];
const CAMERA_VIEWPORT_MODE_PREFERENCE_VALUES = [
    'auto',
    'always',
    'never'
] as const satisfies readonly Settings['cameraViewportModePreference'][];
const WEAKER_SHUFFLE_MODE_VALUES = ['full', 'rows_only'] as const satisfies readonly Settings['weakerShuffleMode'][];

type NumericSettingsKey =
    | 'masterVolume'
    | 'musicVolume'
    | 'sfxVolume'
    | 'uiScale'
    | 'screenShakeIntensity'
    | 'resolveDelayMultiplier';

/**
 * The slider's own travel. `uiScale` stops where the app stops applying it (`UI_SCALE_MAX` in
 * `src/renderer/uiScaleLimits.ts`): it used to run to 1.4 while the app never applied more than
 * 1.15, so the top fifth of the slider moved and changed nothing on screen. The two are held
 * together by `uiScaleLimits.test.ts` rather than by hope - this file is shared and must not import
 * the renderer.
 */
export const SETTINGS_NUMERIC_RANGES = {
    masterVolume: { min: 0, max: 1 },
    musicVolume: { min: 0, max: 1 },
    sfxVolume: { min: 0, max: 1 },
    uiScale: { min: 0.8, max: 1.2 },
    screenShakeIntensity: { min: 0, max: 1 },
    resolveDelayMultiplier: { min: RESOLVE_DELAY_MULTIPLIER_MIN, max: 2.5 }
} as const satisfies Record<NumericSettingsKey, { min: number; max: number }>;

export const ACHIEVEMENT_IDS = [
    'ACH_FIRST_CLEAR',
    'ACH_LEVEL_FIVE',
    'ACH_SCORE_THOUSAND',
    'ACH_PERFECT_CLEAR',
    'ACH_LAST_LIFE',
    'ACH_ENDLESS_TEN',
    'ACH_ENDLESS_CYCLE',
    'ACH_ENDLESS_TWENTY',
    'ACH_SCORE_TEN_THOUSAND',
    'ACH_STREAK_TEN',
    'ACH_TRAIT_SCHOLAR',
    'ACH_NO_POWERS_TEN',
    'ACH_FIRST_FEVER',
    'ACH_CHUNK_SIX',
    'ACH_EXTREME_FEVER',
    'ACH_NOTHING_HELD_IT',
    'ACH_CHAIN_REACTION',
    'ACH_RUNS_FIVE',
    'ACH_RUNS_TEN',
    'ACH_RUNS_TWENTY_FIVE',
    'ACH_RUNS_FIFTY',
    'ACH_RUNS_HUNDRED',
    'ACH_REACH_KEEPER',
    'ACH_REACH_CARTOGRAPHER',
    'ACH_REACH_WARDEN',
    'ACH_WARDEN_FELLED',
    'ACH_ENDLESS_ENTERED',
    'ACH_DEPTH_FIVE',
    'ACH_DEPTH_TEN',
    'ACH_DEPTH_FIFTEEN',
    'ACH_DEPTH_TWENTY',
    'ACH_KIT_KEEPER',
    'ACH_KIT_EVERY',
    'ACH_DAILY_CLEAR',
    'ACH_DAILY_WARDEN',
    'ACH_BANNED_WARDEN',
    'ACH_FULL_HANDS',
    'ACH_RELIC_CHORUS',
    'ACH_PENDULUM_FULL',
    'ACH_KEEPER_NO_MISS',
    'ACH_CARTOGRAPHER_NO_MISS',
    'ACH_WARDEN_NO_MISS',
    'ACH_CHAIN_THIRTY',
    'ACH_THREE_MUTATORS_NO_MISS',
    'ACH_PAR_FIFTEEN_UNDER',
    'ACH_ZONE_FOUR_PERFECT',
    'ACH_CONFLUENCE_NO_MISS',
    'ACH_REALM_DEPTH_TEN',
    'ACH_FLOOR_GOLD_HUNDRED'
] as const satisfies readonly AchievementId[];

export const createAchievementState = (): AchievementState =>
    ACHIEVEMENT_IDS.reduce<AchievementState>(
        (state, achievementId) => {
            state[achievementId] = false;
            return state;
        },
        {} as AchievementState
    );


const defaultPlayerStats = (): PlayerStatsPersisted => ({
    bestFloorNoPowers: 0,
    encorePairKeysLastRun: [],
    sharpFloors: 0,
    feverFloors: 0,
    runsFinished: 0
});

/**
 * How far a pre-counter profile's history may seed `runsFinished`. It is `RUN_HISTORY_LIMIT`'s
 * value written here rather than imported, because `run-history-log.ts` imports this module.
 * `save-data.test.ts` holds the two to the same number.
 */
export const RUN_HISTORY_SEED_CAP = 20;

const ACHIEVEMENT_ID_SET: ReadonlySet<string> = new Set(ACHIEVEMENT_IDS);
const MUTATOR_ID_SET: ReadonlySet<string> = new Set(MUTATOR_IDS);
const GAME_MODE_SET: ReadonlySet<string> = new Set(['endless']);
const VALID_UNLOCK_TAG_SET: ReadonlySet<string> = new Set([
    ...ACHIEVEMENT_IDS.map((id) => `achievement:${id}`),
    ...COSMETIC_IDS.map((id) => `cosmetic:${id}`),
    ...HONOR_UNLOCK_IDS.map((id) => `honor:${id}`),
    ENDLESS_UNLOCK_TAG,
    // Feats (`feat-unlocks.ts`, DGE-024): the feat, and the option it opens.
    ...FEAT_IDS.map(featTag),
    ...FEAT_OPTION_IDS.map(featOptionTag)
]);

const PERSISTED_COLLECTION_LIMITS = {
    encorePairKeys: 80,
    entryTextLength: 128,
    inspectedEntries: 1024,
    unlockTags: 128
} as const;

const isUnknownRecord = (value: unknown): value is Record<string, unknown> =>
    isRunRecord(value);

const isAchievementId = (value: unknown): value is AchievementId =>
    typeof value === 'string' && ACHIEVEMENT_ID_SET.has(value);

const isGameMode = (value: unknown): value is GameMode =>
    typeof value === 'string' && GAME_MODE_SET.has(value);

const isMutatorId = (value: unknown): value is MutatorId =>
    typeof value === 'string' && MUTATOR_ID_SET.has(value);


const finiteNonNegativeInteger = runNonNegativeIntegerOrFallback;

const finiteClampedNumber = (
    value: unknown,
    fallback: number,
    range: { readonly min: number; readonly max: number }
): number =>
    Math.min(range.max, Math.max(range.min, runFiniteNumberOrFallback(value, fallback)));

const normalizeAchievements = (input: unknown): AchievementState => {
    const out = createAchievementState();
    if (!isUnknownRecord(input)) {
        return out;
    }
    for (const id of ACHIEVEMENT_IDS) {
        out[id] = input[id] === true;
    }
    return out;
};

const normalizeUnlocks = (input: unknown): string[] => {
    const out = new Set<string>();
    for (const value of runArray<unknown>(input).slice(0, PERSISTED_COLLECTION_LIMITS.inspectedEntries)) {
        if (
            typeof value === 'string' &&
            value.length <= PERSISTED_COLLECTION_LIMITS.entryTextLength &&
            VALID_UNLOCK_TAG_SET.has(value)
        ) {
            out.add(value);
            if (out.size >= PERSISTED_COLLECTION_LIMITS.unlockTags) {
                break;
            }
        }
    }
    return [...out];
};

const normalizeStringLedger = (input: unknown, limit: number): string[] => {
    const out = new Set<string>();
    for (const value of runArray<unknown>(input).slice(0, PERSISTED_COLLECTION_LIMITS.inspectedEntries)) {
        if (
            typeof value === 'string' &&
            value.length > 0 &&
            value.length <= PERSISTED_COLLECTION_LIMITS.entryTextLength
        ) {
            out.add(value);
            if (out.size >= limit) {
                break;
            }
        }
    }
    return [...out];
};

const normalizeContractFlags = (input: unknown): ContractFlags | null => {
    if (
        !isUnknownRecord(input) ||
        typeof input.noShuffle !== 'boolean' ||
        (input.maxMismatches !== null &&
            (typeof input.maxMismatches !== 'number' || !Number.isFinite(input.maxMismatches)))
    ) {
        return null;
    }
    if (
        input.maxPinsTotalRun !== undefined &&
        input.maxPinsTotalRun !== null &&
        (typeof input.maxPinsTotalRun !== 'number' || !Number.isFinite(input.maxPinsTotalRun))
    ) {
        return null;
    }
    return {
        noShuffle: input.noShuffle,
        maxMismatches:
            input.maxMismatches === null ? null : finiteNonNegativeInteger(input.maxMismatches, 0),
        ...(input.maxPinsTotalRun === null
            ? { maxPinsTotalRun: null }
            : typeof input.maxPinsTotalRun === 'number'
              ? { maxPinsTotalRun: finiteNonNegativeInteger(input.maxPinsTotalRun, 0) }
              : {})
    };
};

export const normalizeRunSummary = (input: unknown): RunSummary | null => {
    if (!isUnknownRecord(input)) {
        return null;
    }
    const source = input;
    const totalScore = finiteNonNegativeInteger(source.totalScore, Number.NaN);
    const bestScore = finiteNonNegativeInteger(source.bestScore, Number.NaN);
    const levelsCleared = finiteNonNegativeInteger(source.levelsCleared, Number.NaN);
    const highestLevel = finiteNonNegativeInteger(source.highestLevel, Number.NaN);
    const bestStreak = finiteNonNegativeInteger(source.bestStreak, Number.NaN);
    const perfectClears = finiteNonNegativeInteger(source.perfectClears, Number.NaN);
    if ([totalScore, bestScore, levelsCleared, highestLevel, bestStreak, perfectClears].some((value) => !Number.isFinite(value))) {
        return null;
    }

    const runSeed = source.runSeed === undefined ? undefined : finiteNonNegativeInteger(source.runSeed, Number.NaN);
    const runRulesVersion =
        source.runRulesVersion === undefined ? undefined : finiteNonNegativeInteger(source.runRulesVersion, Number.NaN);
    const gameMode = isGameMode(source.gameMode) ? source.gameMode : undefined;
    const activeContract = normalizeContractFlags(source.activeContract);
    const activeMutators = Array.isArray(source.activeMutators)
        ? [...new Set(runFilteredArray(source.activeMutators, isMutatorId))]
        : undefined;
    const payoffPickupClaimedRaw =
        source.payoffPickupClaimed === undefined ? undefined : finiteNonNegativeInteger(source.payoffPickupClaimed, Number.NaN);
    const payoffPickupTotal =
        source.payoffPickupTotal === undefined ? undefined : finiteNonNegativeInteger(source.payoffPickupTotal, Number.NaN);
    const payoffPickupClaimed =
        typeof payoffPickupClaimedRaw === 'number' &&
        typeof payoffPickupTotal === 'number' &&
        Number.isFinite(payoffPickupClaimedRaw) &&
        Number.isFinite(payoffPickupTotal)
            ? Math.min(payoffPickupClaimedRaw, payoffPickupTotal)
            : payoffPickupClaimedRaw;
    const payoffPressureExtra =
        source.payoffPressureExtra === undefined ? undefined : finiteNonNegativeInteger(source.payoffPressureExtra, Number.NaN);
    const gameplayJournal = normalizeGameplayJournalSnapshot({
        gameplayCommandJournal: source.gameplayCommandJournal,
        gameplayEventJournal: source.gameplayEventJournal
    });
    // The chain's records are optional counters: absent on a summary from before the cascade,
    // kept when they read as whole numbers, dropped rather than rejected otherwise.
    const chainRecord = (value: unknown): number | undefined =>
        value === undefined ? undefined : finiteNonNegativeInteger(value, Number.NaN);
    const biggestChunk = chainRecord(source.biggestChunk);
    const bestChain = chainRecord(source.bestChain);
    const bestRipple = chainRecord(source.bestRipple);
    const sharpFloors = chainRecord(source.sharpFloors);
    const feverFloors = chainRecord(source.feverFloors);
    const peakChainTier =
        source.peakChainTier === 'none' ||
        source.peakChainTier === 'clean' ||
        source.peakChainTier === 'sharp' ||
        source.peakChainTier === 'fever'
            ? source.peakChainTier
            : undefined;

    return {
        totalScore,
        bestScore,
        levelsCleared,
        highestLevel,
        achievementsEnabled: source.achievementsEnabled === true,
        unlockedAchievements: Array.isArray(source.unlockedAchievements)
            ? [...new Set(source.unlockedAchievements.filter(isAchievementId))]
            : [],
        bestStreak,
        perfectClears,
        ...(Number.isFinite(biggestChunk) ? { biggestChunk } : {}),
        ...(Number.isFinite(bestChain) ? { bestChain } : {}),
        ...(Number.isFinite(bestRipple) ? { bestRipple } : {}),
        ...(Number.isFinite(sharpFloors) ? { sharpFloors } : {}),
        ...(Number.isFinite(feverFloors) ? { feverFloors } : {}),
        ...(peakChainTier ? { peakChainTier } : {}),
        ...(Number.isFinite(runSeed) ? { runSeed } : {}),
        ...(Number.isFinite(runRulesVersion) ? { runRulesVersion } : {}),
        ...(gameMode ? { gameMode } : {}),
        ...(activeMutators ? { activeMutators } : {}),
        ...(Number.isFinite(payoffPickupClaimed) ? { payoffPickupClaimed } : {}),
        ...(Number.isFinite(payoffPickupTotal) ? { payoffPickupTotal } : {}),
        ...(Number.isFinite(payoffPressureExtra) ? { payoffPressureExtra } : {}),
        ...(typeof source.practiceMode === 'boolean' ? { practiceMode: source.practiceMode } : {}),
        ...(typeof source.wildMenuRun === 'boolean' ? { wildMenuRun: source.wildMenuRun } : {}),
        // An assisted run (`runAssist.ts`) is kept off the global record by this flag, which the results screen reads
        // from the summary after the game-over round trip through here: it was dropped, so no run was ever kept off.
        ...(source.assisted === true ? { assisted: true } : {}),
        /*
         * How the run ended. It was never carried through here, so the real game-over path - which
         * round-trips the summary through this function - lost it every time, and the results screen
         * fell back to a line that never said why the run ended (Gen 263).
         */
        ...(isRunEndReason(source.runEndReason) ? { runEndReason: source.runEndReason } : {}),
        ...(source.activeContract === null
            ? { activeContract: null }
            : activeContract
              ? { activeContract }
              : {}),
        ...(gameplayJournal.commands.length > 0
            ? { gameplayCommandJournal: gameplayJournal.commands }
            : {}),
        ...(gameplayJournal.events.length > 0
            ? { gameplayEventJournal: gameplayJournal.events }
            : {})
    };
};

export const createDefaultSaveData = (): SaveData => ({
    schemaVersion: SAVE_SCHEMA_VERSION,
    bestScore: 0,
    achievements: createAchievementState(),
    settings: { ...DEFAULT_SETTINGS, debugFlags: { ...DEFAULT_SETTINGS.debugFlags } },
    onboardingDismissed: false,
    firstRunHelpDismissed: false,
    lastRunSummary: null,
    runHistory: [],
    playerStats: defaultPlayerStats(),
    unlocks: [],
    powersFtueSeen: false
});

const objectBoundarySchema = z.object({}).passthrough();
const unknownRecordBoundarySchema = z.preprocess(
    (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined,
    z.record(z.string(), z.unknown()).optional()
);

export const settingsBoundarySchema = z.object({
    boardBloomEnabled: z.unknown().optional(),
    boardPresentation: z.unknown().optional(),
    boardScreenSpaceAA: z.unknown().optional(),
    cameraViewportModePreference: z.unknown().optional(),
    debugFlags: unknownRecordBoundarySchema,
    displayMode: z.unknown().optional(),
    distractionChannelEnabled: z.unknown().optional(),
    echoFeedbackEnabled: z.unknown().optional(),
    graphicsQuality: z.unknown().optional(),
    masterVolume: z.unknown().optional(),
    musicVolume: z.unknown().optional(),
    dailyMusicEnabled: z.unknown().optional(),
    pairProximityHintsEnabled: z.unknown().optional(),
    seenCardMarksEnabled: z.unknown().optional(),
    reduceMotion: z.unknown().optional(),
    resolveDelayMultiplier: z.unknown().optional(),
    sfxVolume: z.unknown().optional(),
    shuffleScoreTaxEnabled: z.unknown().optional(),
    tileFocusAssist: z.unknown().optional(),
    uiScale: z.unknown().optional(),
    screenShakeIntensity: z.unknown().optional(),
    weakerShuffleMode: z.unknown().optional(),
    highContrast: z.unknown().optional(),
    pixelArt: z.unknown().optional(),
    vibration: z.unknown().optional(),
    largerText: z.unknown().optional(),
    waitOnMiss: z.unknown().optional(),
    keyBindings: z.unknown().optional()
});

type SettingsBoundary = z.output<typeof settingsBoundarySchema>;

export const saveDataBoundarySchema = objectBoundarySchema.extend({
    achievements: unknownRecordBoundarySchema,
    bestScore: z.unknown().optional(),
    firstRunHelpDismissed: z.unknown().optional(),
    lastRunSummary: z.unknown().optional(),
    memoryHelpNoteSeen: z.unknown().optional(),
    runHistory: z.unknown().optional(),
    onboardingDismissed: z.unknown().optional(),
    playerStats: unknownRecordBoundarySchema,
    powersFtueSeen: z.unknown().optional(),
    relicBans: z.unknown().optional(),
    equippedCosmetics: z.unknown().optional(),
    schemaVersion: z.unknown().optional(),
    settings: z.preprocess(
        (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : undefined,
        settingsBoundarySchema.optional()
    ),
    unlocks: z.unknown().optional()
});

const SETTINGS_BOUNDARY_KEYS: readonly string[] = settingsBoundarySchema.keyof().options;
const SAVE_DATA_BOUNDARY_KEYS: readonly string[] = saveDataBoundarySchema.keyof().options;

const hasRecognizedOwnField = (input: unknown, keys: readonly string[]): boolean =>
    isUnknownRecord(input) && keys.some((key) => Object.prototype.hasOwnProperty.call(input, key));

type SaveDataNormalizationInput = {
    schemaVersion?: unknown;
    bestScore?: unknown;
    achievements?: unknown;
    settings?: SettingsBoundary | Partial<Settings>;
    onboardingDismissed?: unknown;
    firstRunHelpDismissed?: unknown;
    lastRunSummary?: unknown;
    runHistory?: unknown;
    playerStats?: unknown;
    unlocks?: unknown;
    powersFtueSeen?: unknown;
    relicBans?: unknown;
    equippedCosmetics?: unknown;
    memoryHelpNoteSeen?: unknown;
};

const normalizeSettings = (input?: SettingsBoundary | Partial<Settings>): Settings => {
    const source = input ?? {};
    const debugFlags = isUnknownRecord(source.debugFlags) ? source.debugFlags : {};
    const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
        typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

    return {
        masterVolume: finiteClampedNumber(
            source.masterVolume,
            DEFAULT_SETTINGS.masterVolume,
            SETTINGS_NUMERIC_RANGES.masterVolume
        ),
        musicVolume: finiteClampedNumber(
            source.musicVolume,
            DEFAULT_SETTINGS.musicVolume,
            SETTINGS_NUMERIC_RANGES.musicVolume
        ),
        dailyMusicEnabled:
            typeof source.dailyMusicEnabled === 'boolean' ? source.dailyMusicEnabled : DEFAULT_SETTINGS.dailyMusicEnabled,
        sfxVolume: finiteClampedNumber(
            source.sfxVolume,
            DEFAULT_SETTINGS.sfxVolume,
            SETTINGS_NUMERIC_RANGES.sfxVolume
        ),
        displayMode: oneOf(source.displayMode, DISPLAY_MODE_VALUES, DEFAULT_SETTINGS.displayMode),
        uiScale: finiteClampedNumber(source.uiScale, DEFAULT_SETTINGS.uiScale, SETTINGS_NUMERIC_RANGES.uiScale),
        screenShakeIntensity: finiteClampedNumber(source.screenShakeIntensity, DEFAULT_SETTINGS.screenShakeIntensity, SETTINGS_NUMERIC_RANGES.screenShakeIntensity),
        reduceMotion: typeof source.reduceMotion === 'boolean' ? source.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
        graphicsQuality: oneOf(source.graphicsQuality, GRAPHICS_QUALITY_VALUES, DEFAULT_SETTINGS.graphicsQuality),
        boardScreenSpaceAA: oneOf(
            source.boardScreenSpaceAA,
            BOARD_SCREEN_SPACE_AA_VALUES,
            DEFAULT_SETTINGS.boardScreenSpaceAA
        ),
        boardBloomEnabled:
            typeof source.boardBloomEnabled === 'boolean'
                ? source.boardBloomEnabled
                : DEFAULT_SETTINGS.boardBloomEnabled,
        debugFlags: {
            showDebugTools:
                typeof debugFlags.showDebugTools === 'boolean'
                    ? debugFlags.showDebugTools
                    : DEFAULT_SETTINGS.debugFlags.showDebugTools,
            allowBoardReveal:
                typeof debugFlags.allowBoardReveal === 'boolean'
                    ? debugFlags.allowBoardReveal
                    : DEFAULT_SETTINGS.debugFlags.allowBoardReveal,
            disableAchievementsOnDebug:
                typeof debugFlags.disableAchievementsOnDebug === 'boolean'
                    ? debugFlags.disableAchievementsOnDebug
                    : DEFAULT_SETTINGS.debugFlags.disableAchievementsOnDebug
        },
        boardPresentation: oneOf(source.boardPresentation, BOARD_PRESENTATION_VALUES, DEFAULT_SETTINGS.boardPresentation),
        cameraViewportModePreference: oneOf(
            source.cameraViewportModePreference,
            CAMERA_VIEWPORT_MODE_PREFERENCE_VALUES,
            DEFAULT_SETTINGS.cameraViewportModePreference
        ),
        tileFocusAssist:
            typeof source.tileFocusAssist === 'boolean' ? source.tileFocusAssist : DEFAULT_SETTINGS.tileFocusAssist,
        resolveDelayMultiplier: finiteClampedNumber(
            source.resolveDelayMultiplier,
            DEFAULT_SETTINGS.resolveDelayMultiplier,
            SETTINGS_NUMERIC_RANGES.resolveDelayMultiplier
        ),
        weakerShuffleMode: oneOf(
            source.weakerShuffleMode,
            WEAKER_SHUFFLE_MODE_VALUES,
            DEFAULT_SETTINGS.weakerShuffleMode
        ),
        echoFeedbackEnabled:
            typeof source.echoFeedbackEnabled === 'boolean'
                ? source.echoFeedbackEnabled
                : DEFAULT_SETTINGS.echoFeedbackEnabled,
        distractionChannelEnabled:
            typeof source.distractionChannelEnabled === 'boolean'
                ? source.distractionChannelEnabled
                : DEFAULT_SETTINGS.distractionChannelEnabled,
        shuffleScoreTaxEnabled:
            typeof source.shuffleScoreTaxEnabled === 'boolean'
                ? source.shuffleScoreTaxEnabled
                : DEFAULT_SETTINGS.shuffleScoreTaxEnabled,
        pairProximityHintsEnabled:
            typeof source.pairProximityHintsEnabled === 'boolean'
                ? source.pairProximityHintsEnabled
                : DEFAULT_SETTINGS.pairProximityHintsEnabled,
        seenCardMarksEnabled: typeof source.seenCardMarksEnabled === 'boolean' ? source.seenCardMarksEnabled : false,
        highContrast: typeof source.highContrast === 'boolean' ? source.highContrast : false,
        pixelArt: typeof source.pixelArt === 'boolean' ? source.pixelArt : false,
        vibration: typeof source.vibration === 'boolean' ? source.vibration : true,
        largerText: typeof source.largerText === 'boolean' ? source.largerText : false,
        waitOnMiss: typeof source.waitOnMiss === 'boolean' ? source.waitOnMiss : false,
        keyBindings: normalizeKeyBindings(source.keyBindings)
    };
};

export const normalizeUnknownSaveData = (input: unknown): SaveData => {
    const parsed = saveDataBoundarySchema.safeParse(input);
    return normalizeSaveData(parsed.success ? parsed.data : null);
};

export const normalizeUnknownSaveDataOrThrow = (input: unknown): SaveData => {
    const parsed = saveDataBoundarySchema.safeParse(input);
    if (!parsed.success || !hasRecognizedOwnField(input, SAVE_DATA_BOUNDARY_KEYS)) {
        throw new TypeError('Save data must be an object with at least one recognized field.');
    }
    if (
        isRecognizedSaveSchemaVersion(parsed.data.schemaVersion) &&
        parsed.data.schemaVersion > SAVE_SCHEMA_VERSION
    ) {
        throw new TypeError('Save data uses a newer unsupported schema version.');
    }
    return normalizeSaveData(parsed.data);
};

export const normalizeUnknownSettings = (input: unknown): Settings => {
    const parsed = settingsBoundarySchema.safeParse(input);
    return normalizeSettings(parsed.success ? parsed.data : undefined);
};

/**
 * Settings that belong to one machine, not to the player (SR-A7, 2026-12-06). Steam Auto-Cloud
 * syncs the save file between a player's machines; a Deck and a desktop sharing one display mode,
 * graphics tier and UI scale would overwrite each other's on every launch. The desktop build keeps
 * these in a second, unsynced file (`MACHINE_STORE_NAME`, `src/main/saveRepository.ts`) and
 * writes the synced save without them; the web build has no cloud and keeps them in the save.
 */
export const MACHINE_LOCAL_SETTING_KEYS = ['displayMode', 'uiScale', 'graphicsQuality'] as const;
export type MachineLocalSettingKey = (typeof MACHINE_LOCAL_SETTING_KEYS)[number];
export type MachineLocalSettings = Partial<Pick<Settings, MachineLocalSettingKey>>;
/** The save as it syncs: everything but the machine-local settings. */
export type SyncedSaveData = Omit<SaveData, 'settings'> & { settings: Omit<Settings, MachineLocalSettingKey> };

/** The machine-local settings a stored value holds, each only when valid; anything else is dropped. */
export const normalizeMachineLocalSettings = (input: unknown): MachineLocalSettings => {
    if (!isUnknownRecord(input)) return {};
    const out: MachineLocalSettings = {};
    if (typeof input.displayMode === 'string' && (DISPLAY_MODE_VALUES as readonly string[]).includes(input.displayMode)) {
        out.displayMode = input.displayMode as Settings['displayMode'];
    }
    if (typeof input.uiScale === 'number' && Number.isFinite(input.uiScale)) {
        out.uiScale = finiteClampedNumber(input.uiScale, DEFAULT_SETTINGS.uiScale, SETTINGS_NUMERIC_RANGES.uiScale);
    }
    if (typeof input.graphicsQuality === 'string' && (GRAPHICS_QUALITY_VALUES as readonly string[]).includes(input.graphicsQuality)) {
        out.graphicsQuality = input.graphicsQuality as Settings['graphicsQuality'];
    }
    return out;
};

/** A save split into what syncs and what stays on this machine. */
export const splitMachineLocalSettings = (saveData: SaveData): { synced: SyncedSaveData; local: MachineLocalSettings } => {
    const { displayMode, uiScale, graphicsQuality, ...settings } = saveData.settings;
    return { synced: { ...saveData, settings }, local: { displayMode, uiScale, graphicsQuality } };
};

/**
 * A stored save with this machine's settings laid over its own, before it is normalised. A value
 * that is not a recognisable save is returned as it is, so the normaliser still refuses it.
 */
export const overlayMachineLocalSettings = (rawSave: unknown, local: unknown): unknown => {
    if (!hasRecognizedOwnField(rawSave, SAVE_DATA_BOUNDARY_KEYS) || !isUnknownRecord(rawSave)) return rawSave;
    const machine = normalizeMachineLocalSettings(local);
    if (Object.keys(machine).length === 0) return rawSave;
    const settings = isUnknownRecord(rawSave.settings) ? rawSave.settings : {};
    return { ...rawSave, settings: { ...settings, ...machine } };
};

/** A stored save's settings without the machine-local keys, or null when it holds none of them. */
export const withoutMachineLocalSettings = (rawSave: unknown): Record<string, unknown> | null => {
    if (!isUnknownRecord(rawSave) || !isUnknownRecord(rawSave.settings)) return null;
    const settings = rawSave.settings;
    if (!MACHINE_LOCAL_SETTING_KEYS.some((key) => Object.prototype.hasOwnProperty.call(settings, key))) return null;
    const rest: Record<string, unknown> = { ...settings };
    for (const key of MACHINE_LOCAL_SETTING_KEYS) delete rest[key];
    return { ...rawSave, settings: rest };
};

export const normalizeUnknownSettingsOrThrow = (input: unknown): Settings => {
    const parsed = settingsBoundarySchema.safeParse(input);
    if (!parsed.success || !hasRecognizedOwnField(input, SETTINGS_BOUNDARY_KEYS)) {
        throw new TypeError('Settings must be an object with at least one recognized field.');
    }
    return normalizeSettings(parsed.data);
};

export const normalizeSaveData = (input?: SaveDataNormalizationInput | null): SaveData => {
    const defaults = createDefaultSaveData();

    if (!input) {
        return defaults;
    }
    const migrationGate = evaluateSaveMigrationGate(input);

    const mergedAchievements = normalizeAchievements(input.achievements);
    const playerStatsDefaults = defaultPlayerStats();
    const psIn = isUnknownRecord(input.playerStats) ? input.playerStats : {};
    const playtestMode = normalizePlaytestMode(psIn.playtestMode);
    const lastRunSummary =
        migrationGate.keepLastRunSummary ? normalizeRunSummary(input.lastRunSummary) : defaults.lastRunSummary;

    return {
        schemaVersion: SAVE_SCHEMA_VERSION,
        bestScore: finiteNonNegativeInteger(input.bestScore, defaults.bestScore),
        achievements: mergedAchievements,
        settings: normalizeSettings(input.settings),
        onboardingDismissed: typeof input.onboardingDismissed === 'boolean' ? input.onboardingDismissed : defaults.onboardingDismissed,
        firstRunHelpDismissed:
            typeof input.firstRunHelpDismissed === 'boolean' ? input.firstRunHelpDismissed : defaults.firstRunHelpDismissed,
        lastRunSummary,
        /*
         * A history is a convenience, never a reason to reject a profile: an entry this build
         * cannot read is dropped and the rest of the save loads. `keepLastRunSummary` gates it
         * for the same reason it gates the summary — a migration that invalidates one invalidates
         * the other.
         */
        runHistory: migrationGate.keepLastRunSummary ? normalizeRunHistory(input.runHistory) : [],
        playerStats: {
            bestFloorNoPowers: finiteNonNegativeInteger(psIn.bestFloorNoPowers, playerStatsDefaults.bestFloorNoPowers),
            encorePairKeysLastRun: Array.isArray(psIn.encorePairKeysLastRun)
                ? normalizeStringLedger(psIn.encorePairKeysLastRun, PERSISTED_COLLECTION_LIMITS.encorePairKeys)
                : playerStatsDefaults.encorePairKeysLastRun,
            sharpFloors: finiteNonNegativeInteger(psIn.sharpFloors, 0),
            feverFloors: finiteNonNegativeInteger(psIn.feverFloors, 0),
            /*
             * A profile that predates this counter has no number to read, and its history is capped
             * at twenty - so the history's length is a FLOOR on how many runs it has finished, not
             * the count. Seeding from it is the honest choice between resetting a returning player
             * to zero and inventing a number: it undercounts anyone past twenty, and says so.
             */
            runsFinished: finiteNonNegativeInteger(
                psIn.runsFinished,
                Array.isArray(input.runHistory) ? Math.min(input.runHistory.length, RUN_HISTORY_SEED_CAP) : 0
            ),
            // The Descent (DGE-031): kept only when the save carries one, read back whole.
            ...(psIn.descent !== undefined ? { descent: normalizeDescentRecord(psIn.descent) } : {}),
            // Voluntary replay (R13): kept only when the save carries one, a damaged entry dropped.
            ...(psIn.replayRecord !== undefined ? { replayRecord: normalizeReplayRecord(psIn.replayRecord) } : {}),
            // Today's descent (`daily-seed.ts`): kept only when the save carries one, a damaged day dropped.
            ...(psIn.dailySeed !== undefined ? { dailySeed: normalizeDailyRecord(psIn.dailySeed) } : {}),
            // The weekly trial (`daily-seed.ts`): the daily's record with a week for a day, kept only when the save carries one.
            ...(psIn.weeklyTrial !== undefined ? { weeklyTrial: normalizeWeeklyRecord(psIn.weeklyTrial) } : {}),
            // Authored challenges (`authored-challenges.ts`): kept only when one is completed, an unknown id dropped.
            ...(normalizeChallengesCompleted(psIn.challengesCompleted).length > 0 ? { challengesCompleted: normalizeChallengesCompleted(psIn.challengesCompleted) } : {}),
            // The kits a floor was cleared with (`ACH_KIT_EVERY`): kept only when it names a shipped kit.
            ...(normalizeStartingKitsCleared(psIn.startingKitsCleared).length > 0
                ? { startingKitsCleared: normalizeStartingKitsCleared(psIn.startingKitsCleared) }
                : {}),
            // Kit marks (`kit-marks-rules.ts`): kept only when one start has a mark, a damaged entry dropped.
            ...(Object.keys(normalizeKitMarks(psIn.kitMarks)).length > 0 ? { kitMarks: normalizeKitMarks(psIn.kitMarks) } : {}),
            // The playtest's per-run record (ST-8): kept only when the save carries one, a damaged run dropped.
            ...(psIn.playtestRuns !== undefined ? { playtestRuns: normalizePlaytestRuns(psIn.playtestRuns) } : {}),
            // The self-guided playtest (ST-8): on only while the tester is in it; a damaged flag reads as off.
            ...(playtestMode ? { playtestMode } : {}),
            // Its R4 predictions: kept only when the save carries them, one per known relic.
            ...(psIn.playtestPredictions !== undefined
                ? { playtestPredictions: normalizePlaytestPredictions(psIn.playtestPredictions, isRelicId) }
                : {})
        },
        unlocks: normalizeUnlocks(input.unlocks),
        powersFtueSeen: typeof input.powersFtueSeen === 'boolean' ? input.powersFtueSeen : defaults.powersFtueSeen ?? false,
        // The menu's note on the helps for a weaker memory (`memoryHelpNote.ts`): written only once it is put away.
        ...(input.memoryHelpNoteSeen === true ? { memoryHelpNoteSeen: true } : {}),
        // The ban list (`relic-ban-rules.ts`): kept only when it names a relic; an unknown id or a repeat is dropped.
        // The rules' own limits (the cap, the rarities) are applied as each run starts, so a list stays the player's.
        ...(normalizeRelicBans(input.relicBans).length > 0 ? { relicBans: normalizeRelicBans(input.relicBans) } : {}),
        // The Collection's picks (`cosmetics.ts`): kept only when a slot names a cosmetic of that slot. Whether the save
        // still owns it is asked as the slot is drawn, so a pick survives a profile that lost and regained the unlock.
        ...(Object.keys(normalizeEquippedCosmetics(input.equippedCosmetics)).length > 0
            ? { equippedCosmetics: normalizeEquippedCosmetics(input.equippedCosmetics) }
            : {})
    };
};

const normalizeEquippedCosmetics = (input: unknown): Partial<Record<CosmeticSlot, CosmeticId>> => {
    if (!isUnknownRecord(input)) {
        return {};
    }
    const picks: Partial<Record<CosmeticSlot, CosmeticId>> = {};
    for (const slot of COSMETIC_SLOTS) {
        const id = input[slot];
        if (typeof id === 'string' && cosmeticSlotOfId(id) === slot) {
            picks[slot] = id as CosmeticId;
        }
    }
    return picks;
};

const normalizeRelicBans = (input: unknown): RelicId[] =>
    [...new Set(runArray<unknown>(input).slice(0, PERSISTED_COLLECTION_LIMITS.inspectedEntries).filter(isRelicId))].slice(0, RELIC_IDS.length);

/**
 * A cleared floor's chain record, folded into the profile: one Sharp floor when the chain reached
 * Sharp or better, one Fever floor when it reached Fever. Called once per clear; a floor whose
 * chain stayed below Sharp leaves the save untouched.
 */
export const mergeChainFloorStats = (save: SaveData, floorChainTier: ChainTier): SaveData => {
    if (floorChainTier !== 'sharp' && floorChainTier !== 'fever') {
        return save;
    }
    const ps = save.playerStats ?? defaultPlayerStats();
    return normalizeSaveData({
        ...save,
        playerStats: {
            ...ps,
            sharpFloors: runNonNegativeIntegerOrFallback(ps.sharpFloors, 0) + 1,
            feverFloors: runNonNegativeIntegerOrFallback(ps.feverFloors, 0) + (floorChainTier === 'fever' ? 1 : 0)
        }
    });
};

/**
 * One finished run, counted. Called once per run that reaches game over on a profile that records
 * (a shared table does not touch the save), beside the history append that cannot count this far.
 */
export const mergeRunsFinished = (save: SaveData): SaveData => {
    const ps = save.playerStats ?? defaultPlayerStats();
    return normalizeSaveData({
        ...save,
        playerStats: { ...ps, runsFinished: runNonNegativeIntegerOrFallback(ps.runsFinished, 0) + 1 }
    });
};

export const mergeBestFloorNoPowers = (save: SaveData, floor: number): SaveData => {
    const ps = save.playerStats ?? defaultPlayerStats();
    const nextFloor = finiteNonNegativeInteger(floor, 0);
    const bestFloorNoPowers = finiteNonNegativeInteger(ps.bestFloorNoPowers, 0);
    if (nextFloor <= bestFloorNoPowers) {
        return save;
    }
    return normalizeSaveData({
        ...save,
        playerStats: { ...ps, bestFloorNoPowers: nextFloor }
    });
};

export const mergeEncoreFromRun = (save: SaveData, pairKeys: string[]): SaveData => {
    const ps = save.playerStats ?? defaultPlayerStats();
    const unique = [...new Set(pairKeys)].slice(0, 80);
    return normalizeSaveData({
        ...save,
        playerStats: { ...ps, encorePairKeysLastRun: unique }
    });
};
