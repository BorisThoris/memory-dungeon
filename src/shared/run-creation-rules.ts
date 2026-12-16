import { MAX_DEPTH, depthHas } from './depth-rules';
import {
    GAME_RULES_VERSION,
    INITIAL_RECALL_FOCUS,
    INITIAL_REGION_SHUFFLE_CHARGES,
    INITIAL_SHUFFLE_CHARGES,
    type BoardState,
    type MutatorId,
    type RelicId,
    type RealmDoor,
    type RunState,
    type WeakerShuffleMode
} from './contracts';
import { filterMutatorsByContentLock, relicBansForBuild, startingKitForBuild } from './content-lock-state';
import { CHAOS_MUTATORS, pickFloorScheduleEntry, runFollowsFloorSchedule, scheduledFloorMutators } from './floor-mutator-schedule';
import { pickFloorCurio, seatFloorCurio } from './floor-curio-rules';
import { countFindablePairs } from './board-tile-generation-rules';
import { openingMissBank } from './miss-bank';
import { getMemorizeDurationForRun } from './scoring-rules';
import { createSessionStats } from './session-stats-rules';
import { createTimerState } from './run-timer-rules';
import { buildBoard } from './board-build-rules';
import { createPassAndPlayState } from './pass-and-play-rules';
import { enterRealmFloor, openingRealmDoor } from './realm-rules';
import { gateOmensFor, OMEN_DISCOVERY_FROM } from './run-signature-rules';
import { traitCharges } from './trait-sighting';
import { legalRelicBans } from './relic-ban-rules';
import { applyStartingKit, legalStartingKit, type StartingKitId } from './starting-kit-rules';

export interface CreateRunOptions {
    campPreference?: RunState['campPreference'];
    /** The Depths (`depth-rules.ts`): every rung up to this one in play. */
    depth?: number;
    runSeed?: number;
    gameMode?: RunState['gameMode'];
    activeMutators?: MutatorId[];
    practiceMode?: boolean;
    activeContract?: RunState['activeContract'];
    dailyDateKeyUtc?: string | null;
    puzzleId?: string | null;
    fixedBoard?: BoardState | null;
    /** Import / debug: use historical rules version for same tile order. */
    runRulesVersionOverride?: number;
    /** H4: add wild tile to generated boards. */
    enableWildJoker?: boolean;
    weakerShuffleMode?: WeakerShuffleMode;
    shuffleScoreTaxActive?: boolean;
    /** Hook powers: defaults on if undefined. */
    enablePeek?: boolean;
    resolveDelayMultiplier?: number;
    /** Wait for me on a miss (`RunState.waitOnMiss`); a Calm setup asks for it. */
    waitOnMiss?: boolean;
    echoFeedbackEnabled?: boolean;
    wildMenuRun?: boolean;
    /** First-run guidance: build floor 1 as ordinary real pairs so prompts never target specials. */
    onboardingSafeFirstFloor?: boolean;
    /** Seats for a same-device multiplayer run; omitted for every solo run. */
    passAndPlaySeats?: number | null;
    /**
     * The realm the run opens in (`realm-rules.ts`). Omitted: seeded, calm. Null: no realms, which
     * is what a fixed board gets unless it asks for one.
     */
    realm?: RealmDoor | null;
    /**
     * Runs the profile has finished (`playerStats.runsFinished`): from rules 92 they decide which omens the
     * Gate may draw (`run-signature-rules.ts`). Omitted, as for a shared seed or a table: the first ones.
     */
    runsFinished?: number;
    /**
     * The ban list (`relic-ban-rules.ts`): relics the run's stops never shelve. Held to the run's rules here, the one
     * place every start passes through (the sheet, a retry, a share key, the soak, the hall); kept only when it bans something.
     */
    relicBans?: readonly RelicId[];
    /**
     * The starting kit (`starting-kit-rules.ts`): a swap of the run's starting shape. Held to the run's rules here, as the ban
     * list is; a start that cannot pay for it (or a shared table) starts plain. Omitted or null: the plain start.
     */
    startingKit?: StartingKitId | null;
}

const randomRunSeed = (): number => Math.floor(Math.random() * 0x7fffffff);

export const createNewRun = (bestScore: number, options: CreateRunOptions = {}): RunState => {
    const runSeed = options.runSeed ?? randomRunSeed();
    const gameMode = options.gameMode ?? 'endless';
    const rulesVersion = options.runRulesVersionOverride ?? GAME_RULES_VERSION;
    // The build's content lock (`content-lock.ts`): the demo's held-back relics are its ban list and its kits are fewer. The full game passes both through.
    const relicBans = relicBansForBuild(options.relicBans);
    const startingKitAsked = startingKitForBuild(options.startingKit);
    let activeMutators = options.activeMutators ?? [];
    let initialFloorTag: BoardState['floorTag'] = 'normal';
    let initialFloorArchetypeId: BoardState['floorArchetypeId'] = null;
    let initialFeaturedObjectiveId: BoardState['featuredObjectiveId'] = null;
    let initialCycleFloor: number | null = null;
    const useOnboardingSafeFirstFloor = options.onboardingSafeFirstFloor === true && gameMode === 'endless';
    if (
        gameMode === 'endless' &&
        runFollowsFloorSchedule(gameMode, rulesVersion, options.wildMenuRun === true) &&
        !useOnboardingSafeFirstFloor &&
        // A Wild run arrives with its chaos set already chosen; any other preset set opts out.
        (activeMutators.length === 0 || options.wildMenuRun === true)
    ) {
        const entry = pickFloorScheduleEntry(runSeed, rulesVersion, 1, gameMode);
        activeMutators = filterMutatorsByContentLock(scheduledFloorMutators(entry.mutators, options.wildMenuRun === true));
        initialFloorTag = entry.floorTag;
        initialFloorArchetypeId = entry.floorArchetypeId;
        initialFeaturedObjectiveId = entry.featuredObjectiveId;
        initialCycleFloor = entry.cycleFloor;
    }
    const weakerShuffleMode: WeakerShuffleMode = options.weakerShuffleMode ?? 'full';
    const shuffleScoreTaxActive = options.shuffleScoreTaxActive ?? false;
    const enableWildJoker = options.enableWildJoker ?? false;
    const peekCharges = options.enablePeek === false ? 0 : 1;
    const builtBoard =
        options.fixedBoard ??
        buildBoard(1, {
            runSeed,
            runRulesVersion: rulesVersion,
            activeMutators: useOnboardingSafeFirstFloor ? [] : activeMutators,
            includeWildTile: enableWildJoker,
            floorTag: initialFloorTag,
            floorArchetypeId: initialFloorArchetypeId,
            featuredObjectiveId: initialFeaturedObjectiveId,
            cycleFloor: initialCycleFloor,
            gameMode: useOnboardingSafeFirstFloor ? undefined : gameMode,
            suppressFindables: useOnboardingSafeFirstFloor
        });

    const openingRealm =
        options.realm !== undefined ? options.realm : options.fixedBoard ? null : openingRealmDoor(runSeed);
    const realmEntry = enterRealmFloor({ runSeed, runRulesVersion: rulesVersion }, builtBoard, openingRealm);
    const board = realmEntry.board;

    const run: RunState = {
        status: 'memorize',
        runEndReason: null,
        passAndPlay:
            options.passAndPlaySeats != null ? createPassAndPlayState(options.passAndPlaySeats) : null,
        board,
        stats: createSessionStats(bestScore),
        achievementsEnabled: !options.practiceMode && options.passAndPlaySeats == null,
        debugUsed: false,
        debugPeekActive: false,
        // Depth 15 (`depth-rules.ts`): no shuffle charge to start.
        shuffleCharges: depthHas({ depth: options.passAndPlaySeats == null ? options.depth ?? 0 : 0 }, 'no_shuffle_start') ? 0 : INITIAL_SHUFFLE_CHARGES,
        pinnedTileIds: [],
        powersUsedThisRun: false,
        timerState: createTimerState({ memorizeRemainingMs: null }),
        lastLevelResult: null,
        lastRunSummary: null,
        runSeed,
        runRulesVersion: rulesVersion,
        ...(rulesVersion >= OMEN_DISCOVERY_FROM ? { gateOmens: gateOmensFor(runSeed, rulesVersion, options.runsFinished ?? 0) } : {}),
        ...(rulesVersion >= 64 && options.campPreference ? { campPreference: options.campPreference } : {}),
        // A shared table plays the game as it is: no Depth.
        ...(options.depth && options.passAndPlaySeats == null ? { depth: Math.min(MAX_DEPTH, Math.max(0, Math.floor(options.depth))) } : {}),
        // A shared table plays the game as it is: no ban list either. An empty list is no field, so the run is the one it was.
        ...(options.passAndPlaySeats == null && legalRelicBans(relicBans, rulesVersion).length > 0 ? { relicBans: legalRelicBans(relicBans, rulesVersion) } : {}),
        gameMode,
        shuffleNonce: 0,
        activeMutators,
        featuredObjectiveStreak: 0,
        activeContract: options.activeContract ?? null,
        practiceMode: options.practiceMode ?? false,
        dailyDateKeyUtc: options.dailyDateKeyUtc ?? null,
        puzzleId: options.puzzleId ?? null,
        stickyBlockIndex: null,
        flipHistory: [],
        peekCharges,
        // A normal run must let players try the bomb before reaching the first store.
        // Shared runs from older rules retain their original starting inventory.
        bombCharges: rulesVersion >= 51 ? 1 : 0,
        meteorCharges: 0,
        crucibleCharges: 0,
        stormGlassCharges: 0,
        misersPurseOffers: 0,
        stillBellCharges: 0,
        // Rules 115 (`trait-charge-rules.ts`): the trait charges, bought at the stop; none in hand at the start, no card seen yet.
        ...(traitCharges({ runRulesVersion: rulesVersion }) ? { sweepCharges: 0, inscribeCharges: 0, sightedTileIds: [], sweepsThisFloor: 0, inscriptionsThisFloor: 0 } : {}),
        meteorArmed: false,
        peekRevealedTileIds: [],
        undoUsesThisFloor: 1,
        gambitAvailableThisFloor: true,
        gambitThirdFlipUsed: false,
        wildMatchesRemaining: enableWildJoker ? 1 : 0,
        matchScoreMultiplier: 1,
        nBackMatchCounter: 0,
        nBackAnchorPairKey: null,
        anchorClaimsThisFloor: 0,
        matchedPairKeysThisRun: [],
        weakerShuffleMode,
        shuffleScoreTaxActive,
        resolveDelayMultiplier: options.resolveDelayMultiplier ?? 1,
        ...(options.waitOnMiss === true ? { waitOnMiss: true } : {}),
        echoFeedbackEnabled: options.echoFeedbackEnabled ?? true,
        wildMenuRun: options.wildMenuRun ?? false,
        shuffleUsedThisFloor: false,
        cursedMatchedEarlyThisFloor: false,
        matchResolutionsThisFloor: 0,
        flashPairCharges:
            options.practiceMode || options.wildMenuRun ? 1 : 0,
        flashPairRevealedTileIds: [],
        regionShuffleCharges: INITIAL_REGION_SHUFFLE_CHARGES,
        pinsPlacedCountThisRun: 0,
        findablesClaimedThisFloor: 0,
        findablesTotalThisFloor: countFindablePairs(board.tiles),
        recallFocus: INITIAL_RECALL_FOCUS,
        recallMatchesThisFloor: 0,
        recallMistakesThisFloor: 0,
        recallBonusScoreThisFloor: 0,
        forgottenTileIdsThisFloor: [],
        chunkBreaksThisFloor: 0,
        chunkPairsBrokenThisFloor: 0,
        chunkScoreThisFloor: 0,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        comboLinksCarried: 0,
        feverBreaksThisFloor: 0,
        bestChainThisFloor: 0,
        peakChainTierThisFloor: 'none',
        feverBreaksThisRun: 0,
        biggestChunkPairs: 0,
        bestChainThisRun: 0,
        peakChainTierThisRun: 'none',
        sharpFloorsThisRun: 0,
        feverFloorsThisRun: 0,
        chunkPairsDroppedThisFloor: 0,
        chunkDropsThisRun: 0,
        bestRippleThisFloor: 0,
        turnsThisFloor: 0,
        missBank: openingMissBank(options.passAndPlaySeats == null ? options.depth ?? 0 : 0),
        gold: 0,
        storePurchases: {},
        relics: [],
        largestChunkScoreThisFloor: 0,
        bestRippleThisRun: 0,
        magpieTheftsThisFloor: 0,
        voidSpewsThisFloor: 0,
        restlessDriftsThisFloor: 0,
        skittishFlinchesThisFloor: 0,
        wandererStepsThisFloor: 0,
        turncoatTurnsThisFloor: 0,
        hourglassesCaughtThisRun: 0,
        hourglassesSpentThisFloor: 0,
        colossusHitsThisFloor: 0,
        colossusSplitsThisFloor: 0,
        colossiFelledThisRun: 0,
        lastColossusEvent: null,
        lanternLitTileIds: [],
        lanternLightsThisFloor: 0,
        lookingGlassTurnsThisFloor: 0,
        heatPerkTurnsThisFloor: 0,
        zone: null,
        zonesThisRun: 0,
        zonePairsThisRun: 0,
        lastZone: null,
        shiftingSpotlightNonce: 0,
        realmReactionsThisRun: 0,
        realmFloorsThisRun: {},
        ...realmEntry.fields
    };

    // The starting kit swaps the plain start's tools, misses, gold or relic; none (or one the start cannot pay for) leaves it untouched.
    const kitId = options.passAndPlaySeats == null ? legalStartingKit(startingKitAsked, rulesVersion) : null;
    const kitted: RunState = (kitId ? applyStartingKit(run, kitId) : null) ?? run;

    const memorizeMs = getMemorizeDurationForRun(kitted, 1);

    /*
     * Floor one has a resident too — seated, not welcomed. If the opening floor had nobody, the
     * cast would be something a player only discovers on their second floor and the greet control
     * would open the run disabled, which reads as broken rather than as empty. It gets no arrival
     * gift for the reason `seatFloorCurio` gives: nothing announced them, so nothing can explain
     * the change. Say hello and they will tell you themselves.
     */
    return seatFloorCurio(
        { ...kitted, timerState: createTimerState({ memorizeRemainingMs: memorizeMs }) },
        pickFloorCurio(run.runSeed, 1, run.runRulesVersion)
    );
};

export const createWildRun = (bestScore: number, extra: Partial<CreateRunOptions> = {}): RunState =>
    createNewRun(bestScore, {
        enableWildJoker: true,
        wildMenuRun: true,
        activeMutators: [...CHAOS_MUTATORS],
        ...extra
    });
