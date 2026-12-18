import { bankKeeps, canCashIn, cashInCombo, comboCashInActive, comboPotHasValue, runComboPot } from './combo-cash-in-rules';
import { LEARNED_RULE_TABLE, mostMatchedSuit } from './learned-rule-rules';
import { applyFusion, availableFusions, interestFor, isSnowballRelicId, relicScoreFactors, relicScoreMultiplier } from './snowball-relic-rules';
import { descentActForLevel, type DescentActId } from './floor-mutator-schedule';
import { descentLengthFor } from './descent-length-rules';
import { dreadComposes, dreadPurchase, NO_DREAD_PURCHASE } from './dread-composition-rules';
import { MASK_MIN_PAIRS, maskCountFor } from './mask-rules';
import { gateOmenCount, runGateOmens } from './run-signature-rules';
import { SLEEPER_STOLEN_LEAVES_LIST_FROM, sleeperCountFor } from './sleeper-rules';
import { spiralHolds } from './spiral-rules';
import { canReprise, reprise, repriseTurnsFor } from './reprise-rules';
import { isCartographerFloor } from './cartographer-rules';
import { isKeeperFloor } from './keeper-rules';
import { canCarve, carve, CARVE_DIRECTIONS, carveLinksFor } from './carve-rules';
import { isWandererStepTurn, WANDERER_MIN_PAIRS, wandererCountFor, wandererFootprintCells } from './wanderer-rules';
import { BLUEPRINT_ORDER, offersBossDoors, runBlueprints } from './boss-reward-rules';
import { applyEvolution, availableEvolutions, EVOLUTION_RULES_FROM, EVOLUTIONS, evolutionRank, evolutionsRetired, footprintTurns, hasEvolution } from './relic-evolution-rules';
import { lastRelicTriggerSeq, relicTriggersSince } from './relic-trigger-log';
import { longLookMissesFrom110, RELIC_REWORK_FROM, relicShelvedAt } from './relic-rework-rules';
import { dialMaxLives, MOSS_HEART_LIVES, SECOND_WIND_FREE_MISSES, tideHeartFreeMisses } from './relic-decide-rules';
import { clearedOnStreak, GAMBLERS_PURSE_LIVES, gamblersPurseExtraCost, relicStreak, streakRelicOffered, TIDE_HEART_PAIRS_SHOWN } from './relic-streak-rules';
import { poolFloorLimits, poolRelicLive, RELIC_POOL_FAMILY, RELIC_POOL_READY } from './relic-pool-rules';
import { lodestoneArmed, plumbLineOpen, scoutsCordOpen, shareRowOrColumn } from './relic-pool-wayfinding';
import { fuseCordFirstMatch, POWDER_KEG_MISS_COST } from './relic-pool-kindling';
import { almanacOpen, gravediggersSpadeOpen, spadeRowSuit } from './relic-pool-workshop';
import { kinshipKnotOpen, kinshipKnotRowSuit, pendulumOnBeat, surveyorsChainLights, surveyorsChainTurned } from './relic-pool-loom';
import { cellsInLine, HARVEST_RELIC_IDS, harvestOpen, harvestTurned } from './relic-pool-harvest';
import { FORGE_RELIC_IDS } from './relic-pool-forge';
import { boardPoolLit, chalkMarkedTileIds } from './relic-pool-board';
import { BLOOD_PRICE_GOLD, CLEAN_SWEEP_GOLD, HOT_STREAK_MATCH_GOLD, HOT_STREAK_MISS_GOLD, MEND_THREAD_LIVES } from './relic-pool-risk';
import { runChainTier } from './chain-tier-rules';
import { relicDesign } from './relic-design-rules';
import { getMemorizeDurationForRun, isMissHeldForPlayer } from './scoring-rules';
import { foldDoorOpenFor, foldRoomOf } from './board-fold-rules';
import { tileCanBreakInChunk } from './chunk-break-rules';
import { applyStillBell, canRingStillBell } from './still-bell-rules';
import { dreadForRun, dreadTier } from './dread-rules';
import { awaitsWardenChoice, descendIntoEndless, isWardenFloor, WARDEN_FELL_PAIRS, wardenTestHolds } from './warden-rules';
import { endlessRentForFloor } from './endless-rent-rules';
import { canReleaseHold, canStartHold, heldPairCount, releaseHold, startHold } from './hold-rules';
import { parTurnsForRun } from './floor-par';
import { canTakeMisersPurse, takeMisersPurse } from './misers-purse-rules';
import { applyStormGlass, canBreakStormGlass } from './storm-glass-rules';
import { runNonNegativeInteger } from './run-number-guards';
import { applyCrucible, crucibleTargetTileId } from './crucible-rules';
import { applyBomb, applyPeek, applyShuffle, bombTargetTileId } from './board-power-actions';
import { applyInscribe, applySweep, inscribableTileIds, inscribeBlocked, sweepableTraits, sweepablePairs, SWEEP_TRAITS } from './trait-charge-rules';
import { sightedTileIds } from './trait-sighting';
import { COLOSSUS_BREAK_PAIRS, COLOSSUS_CHIPS_PER_HIT, COLOSSUS_MAX_SPLIT_PAIRS } from './colossus-rules';
import { GAME_RULES_VERSION, type BoardState, type RelicId, type RunState, type Tile, type TileSuit, type TileTraitKind } from './contracts';
import { inspectBoardFairness, allBoardCards } from './board-inspection';
import { advanceToNextLevel, createNewRun, createWildRun, flipTile, resolveBoardTurn } from './game';
import { STARTING_KITS, type StartingKitId } from './starting-kit-rules';
import { studyWithFlurry } from './flurry-rules';
import { applyMissBudget, comboMissesEarned, missBankCap,missBankGrantLastFloor, missesLeft } from './miss-bank';
import { runComboHeatPerks } from './combo-heat-perks';
import { hasMutator } from './mutators';
import { gildedChainGold, hasRelic, isCampUpgrade, usesCampUpgrades, heldRelicIds, isRelicId, relicRank, relicSlotsFull, RELIC_IDS, RELIC_SLOTS, RELIC_SLOTS_FROM } from './run-relic-rules';
import { createMulberry32, hashStringToSeed, pickRngIndex, shuffleWithRng } from './rng';
import { bannableRelics, legalRelicBans } from './relic-ban-rules';
import { buyStoreItem, isStocked, isStoreStopFloor, poolRelicShelved, rerollPrice, rerollStopShelf, rollStoreStock, runGold, sellRelic, setAsideRelic, stopShelfRelics, storeOffer, storePurchaseCount, type StoreItemId, type StoreOfferRow } from './run-store-rules';
import { canSetAsideRelic, noteStopShelfSeen, relicSellValue, resetStopShelfSeen, stopChoice } from './stop-choice-rules';
import { isRankedOffer, offerRank, RANKED_RELIC_IDS, rarityRanks } from './rarity-rank-rules';
import { scarceGold, STOP_INTEREST_CAP, STOP_INTEREST_PER } from './scarce-gold-rules';
import { essenceOf, focusOf, isElementalStoreId, storeElement } from './elemental-loot-rules';
import { TILE_SUITS } from './tile-suit-rules';
import { isSingletonUtilityPairKey, isWildPairKey } from './tile-identity';
import { canIgniteZone, igniteZone, isZoneActive, resolveZone, zoneFlipTile, zoneFlipsLeft } from './zone-rules';
import { boardHasTurnablePair, isTileFlipBlocked } from './realm-weather-rules';
import { elementWouldLand, tileCharge } from './element-alchemy-rules';
import { isStreakPrimed, runElementStreak } from './element-resonance-rules';
import { chooseRealmDoor, REALM_DOOR_COUNT } from './realm-rules';
import { isElementPairable, pendingTripleKey, turnTripleThird } from './match-rule-rules';
import { BLOCK_SOAK_INVARIANTS } from '../mechanics/soak-index';

/**
 * The run soak: whole runs, played by seeded random players, with the run's invariants checked after
 * every single action.
 *
 * Every other harness here plays floors - a board built fresh, played to its clear - and every
 * system added since 2026-09-23 lives *between* floors or across them: the miss bank's grants and
 * their three-floor shelf, gold, the store stop, purchases, bombs, relics. A floor harness cannot
 * see a grant that outlives its shelf, gold that goes negative after a purchase, or a store stop
 * that sells into a run the next floor then drops. This plays the run the way a player does -
 * `createNewRun`, study, turns, clear, shop at a stop, descend - through the game's own functions,
 * and stops at the first action that leaves the run in a state the rules say cannot exist.
 *
 * A failure names the seed, the floor, the action and the invariant, so it replays exactly.
 */
export interface SoakPlayer {
    /** Start from the Wild setup (a joker on the board) instead of a classic run. */
    readonly wild?: boolean;
    /** Share of turns the player flips two cards that do not match. */
    missRate: number;
    /** Share of turns, with a bomb in hand, the player bombs instead of turning the second card. */
    bombRate: number;
    /** Share of turns the player peeks first, when a peek is in hand. */
    peekRate: number;
    /** Share of turns the player shuffles first, when a shuffle is in hand. */
    shuffleRate: number;
    /** Share of turns the player ignites the Zone, when the combo allows it. */
    zoneRate: number;
    /**
     * Share of turns the player plays the elements (`element-resonance-rules.ts`): the backs show
     * every card's element, so they open on the element in hand until the streak is primed, and on a
     * different one once it is, which is the reaction and, since 2026-10-02, the only pop.
     */
    elementRate: number;
    /** Pairs held before a release (`hold-rules.ts`); three when unset. */
    readonly holdRelease?: number;
    /**
     * Plays with Wait for me on a miss (`RunState.waitOnMiss`, the setting or a Calm run). The soak resolves every
     * turn itself, so the hold changes nothing it measures; it is here so the invariant that a held miss always has
     * a way on meets the held misses of whole runs.
     */
    readonly waitOnMiss?: boolean;
    /** Share of turns the player carves when it can (`carve-rules.ts`); never when unset. */
    readonly carveRate?: number;
    /**
     * Cash in (`combo-cash-in-rules.ts`, the `?combo2=1` prototype): the run holds its combo's pay in a
     * pot, and the player banks half the times the pot holds at least this much score. Off when unset.
     */
    readonly cashInPot?: number;
    /**
     * An informed player (`INFORMED_SOAK_PLAYERS`): it turns cards from what it remembers seeing, and misses
     * only when it does not remember (or slips), instead of missing at `missRate` whatever it has seen.
     * `missRate` then only sets its wrong taps in a Flurry and on a Triples third.
     */
    readonly memory?: SoakMemoryModel;
    /**
     * How it shops at a stop: at random (unset), or by the fixed plan of `planStorePurchase`. `random-relic` and
     * `value` (R7, R14) take at most one relic a stop - a choice, so a pick rate when offered means something -
     * then buy consumables by the plan: `random-relic` takes any affordable relic at even odds, `value` the one
     * with the highest `relicValue` (measured gain in floors, `scripts/soak-relic-value.ts`), and none when every
     * value on the shelf is 0 or less.
     */
    readonly buyer?: 'planned' | 'random-relic' | 'value';
    /**
     * The ban list (`relic-ban-rules.ts`): the player starts every run banning up to this many relics, a random legal
     * list drawn from the seed on its own die (`soakRelicBans`), so the player's own dice are untouched. None when unset.
     */
    readonly bans?: number;
    /**
     * The starting kit (`starting-kit-rules.ts`): `'random'` starts every run with one of the shipped kits, drawn from the seed
     * on its own die (`soakStartingKit`), so the player's own dice are untouched; a kit id starts every run with that kit.
     */
    readonly kit?: 'random' | StartingKitId;
    /** The value buyer's table: floors a relic is worth, by id. */
    readonly relicValue?: Readonly<Partial<Record<RelicId, number>>>;
    /**
     * Measurement only (`yarn soak --ablate-store --buyer=value`, 2026-12-10): the planned buyer ranks relics by this table
     * (floors a relic is worth, by id; highest first) instead of by what they act on. Everything else of the plan stays: the
     * miss first, the blueprint's ingredients, rerolls, sells and set-asides, with "a relic it wants" read as one worth at
     * least `PLANNED_VALUE_WANTED` floors. Unset (every shipped caller), the plan is the category order, unchanged.
     */
    readonly plannedValues?: Readonly<Partial<Record<RelicId, number>>>;
    /**
     * ST-6: a planned buyer that goes for an evolution on purpose (`relic-evolution-rules.ts`). It takes the raging door
     * before every act boss (the blueprint), buys the ingredients of the next blueprint it can earn (the first, Lantern of
     * Recall, from the first stop) and their ranks up to the evolution's rank before any other relic, sets an ingredient it
     * cannot pay for aside, and rerolls a shelf that shows none it lacks. Its own door die, so the board's dice are the
     * planned buyer's until the first boss door. `'soft'`: the same doors, rerolls and set-asides, but it puts the ingredients first
     * and then shops by the plan, without saving its gold for them.
     */
    readonly evolve?: boolean | 'soft';
}

/** The player as an evolution chaser (ST-6): the planned buyer with `evolve` on. */
export const evolvingSoakPlayer = (player: SoakPlayer, mode: true | 'soft' = true): SoakPlayer => ({ ...player, buyer: 'planned', evolve: mode });

/**
 * How an informed player remembers. A card it sees is fixed in memory by chance, held until it is forgotten
 * (a chance every turn) or pushed out by newer cards past `capacity`, and lost the moment it moves (a shuffle,
 * the Keeper, a void's reshuffle): memory is of a place, not of a card id.
 */
export interface SoakMemoryModel {
    /** Cards held in mind at once; the oldest goes first. */
    readonly capacity: number;
    /** Study time it needs per card to fix one: a study of `ms` over `n` cards fixes each at `ms / (n * this)`. */
    readonly studyMsPerCard: number;
    /** The most a study can fix any one card, however long it is. */
    readonly studyCeiling: number;
    /** The chance a card it turns, peeks or sees lit is fixed. */
    readonly encodeSeen: number;
    /** The chance, every turn, that each remembered card is lost. */
    readonly forgetPerTurn: number;
    /** The chance it turns the wrong card although it remembers the partner. */
    readonly slip: number;
}

export const SOAK_PLAYERS: Readonly<Record<'careful' | 'average' | 'sloppy' | 'wild' | 'planned' | 'banker' | 'banning' | 'kitted', SoakPlayer>> = {
    careful: { waitOnMiss: true, missRate: 0.05, bombRate: 0.5, peekRate: 0.1, shuffleRate: 0.02, zoneRate: 0.5, elementRate: 0.9 },
    average: { missRate: 0.18, bombRate: 0.35, peekRate: 0.15, shuffleRate: 0.05, zoneRate: 0.5, elementRate: 0.6 },
    sloppy: { missRate: 0.4, bombRate: 0.25, peekRate: 0.2, shuffleRate: 0.08, zoneRate: 0.5, elementRate: 0.2 },
    wild: { wild: true, missRate: 0.18, bombRate: 0.35, peekRate: 0.15, shuffleRate: 0.05, zoneRate: 0.5, elementRate: 0.6 },
    /*
     * The player the Deep Game pack plays for (DGE-027): good but not perfect, who plans - holds for a
     * stack of five before releasing, so the new verbs meet every invariant in whole runs with the
     * stacks a player who waits would build. The plan also had it take raging doors; current runs
     * travel to a seeded realm with no door to choose, so there is nothing for it to take.
     */
    planned: { missRate: 0.1, bombRate: 0.4, peekRate: 0.1, shuffleRate: 0.02, zoneRate: 0.5, elementRate: 0.8, holdRelease: 5, carveRate: 0.15 },
    // The cash-in prototype's player: average, banking past a pot of 500 (the measured best, `tasks/back-to-the-base/01-cash-in.md`).
    banker: { missRate: 0.15, bombRate: 0.35, peekRate: 0.15, shuffleRate: 0.05, zoneRate: 0.5, elementRate: 0.6, cashInPot: 500 },
    // The ban list (`relic-ban-rules.ts`): an average player who bans as many relics as the rules let it, at random, every run.
    banning: { missRate: 0.18, bombRate: 0.35, peekRate: 0.15, shuffleRate: 0.05, zoneRate: 0.5, elementRate: 0.6, bans: 10 },
    // Starting kits (`starting-kit-rules.ts`): an average player who starts every run with a random shipped kit.
    kitted: { missRate: 0.18, bombRate: 0.35, peekRate: 0.15, shuffleRate: 0.05, zoneRate: 0.5, elementRate: 0.6, kit: 'random' }
};

/** A random shipped kit for a soak run (`starting-kit-rules.ts`), on a die of the seed's own so the player's dice are untouched. */
export const soakStartingKit = (seed: number): StartingKitId =>
    STARTING_KITS[pickRngIndex(createMulberry32(hashStringToSeed(`soak-kit:${seed}`)), STARTING_KITS.length)]!.id;

/**
 * A random legal ban list of up to `count` relics for a soak run (`relic-ban-rules.ts`): the bannable relics shuffled on a
 * die of the seed's own, then held to the rules, so a list the rules trim (a rarity kept, the cap) is trimmed as a player's is.
 */
export const soakRelicBans = (seed: number, count: number, rulesVersion: number = GAME_RULES_VERSION): RelicId[] => {
    const shuffled = shuffleWithRng(createMulberry32(hashStringToSeed(`soak-bans:${seed}`)), [...bannableRelics(rulesVersion)]);
    const kept: RelicId[] = [];
    for (const id of shuffled) {
        if (kept.length >= count) break;
        if (legalRelicBans([...kept, id], rulesVersion).length > kept.length) kept.push(id);
    }
    return legalRelicBans(kept, rulesVersion);
};

/*
 * The informed players (ST-0, `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`). The players above miss at a
 * fixed rate whatever they have seen, so a peek, a lit card or Long Look's longer study can never show value in
 * them. These remember (`SoakMemoryModel`), spend peeks when they hold no pair, bomb a card whose partner they
 * do not know, and shop by a fixed plan (`planStorePurchase`), the same plan in every arm of the store ablation
 * (`scripts/soak-store-ablation.ts`).
 *
 * Calibration (2026-11-27, rules of 63e6c16b, `yarn soak --ablate-store --legacy --seeds=200`, cap 60, store off):
 * informed-average 12.37 floors mean (median 12) against `average` 12.19 (12); informed-careful 18.82 (17) against
 * `careful` 20.84 (17). Getting there took near-perfect memory: with a human-sized model (8 cards held, a card
 * fixed per 600 ms of study) the average-like player cleared 4.9 floors, because the fixed-rate players miss as
 * often on a 22-pair floor as on a 4-pair one, and a player who remembers does not. Both careful players are
 * censored by a Spiral hall stall at floors 29 and 37 (the soak stops on a Spiral board that is empty and still
 * `playing`), 23% of informed-careful runs; their means read low by that much.
 */
export const INFORMED_SOAK_PLAYERS: Readonly<Record<'informed-average' | 'informed-careful', SoakPlayer>> = {
    'informed-average': {
        missRate: 0.18, bombRate: 0.6, peekRate: 0.8, shuffleRate: 0, zoneRate: 0.5, elementRate: 0.6, buyer: 'planned',
        memory: { capacity: 24, studyMsPerCard: 180, studyCeiling: 0.9, encodeSeen: 0.85, forgetPerTurn: 0.02, slip: 0.04 }
    },
    'informed-careful': {
        missRate: 0.05, bombRate: 0.6, peekRate: 0.8, shuffleRate: 0, zoneRate: 0.5, elementRate: 0.9, buyer: 'planned',
        memory: { capacity: 48, studyMsPerCard: 70, studyCeiling: 0.98, encodeSeen: 1, forgetPerTurn: 0.004, slip: 0.01 }
    }
};

/**
 * Which shelves a stop sells in the store ablation: everything, nothing, only consumables, or only relics. The
 * last three split the rules-113 store's gain (soak-only, the rules are untouched): `no-held-ranks` is the normal
 * store but the soak never buys a held camp relic's ranks from the row rules 113 added beside it (a relic still on
 * this stop's shelf ranks up as before); `no-choices` is the normal store but the soak never rerolls, sells or sets
 * aside; `no-ranks-no-choices` is both, so the two parts' overlap can be read.
 */
export type SoakStoreArm = 'normal' | 'none' | 'consumables' | 'relics' | 'no-held-ranks' | 'no-choices' | 'no-ranks-no-choices' | 'no-charges' | 'banned';
/**
 * `no-charges` (rules 115): the normal shelves without the Sweep and the Inscription, for the charges' paired difference.
 * `banned` (`relic-ban-rules.ts`): the normal store, the run started with a ban list (`soakRun`'s `relicBans`, which the
 * store ablation hands in); for the ban list's paired difference against `normal`.
 */
export const SOAK_STORE_ARMS: readonly SoakStoreArm[] = ['none', 'consumables', 'relics', 'normal', 'no-held-ranks', 'no-choices', 'no-ranks-no-choices', 'no-charges', 'banned'];

/** The arm's shelves: the split arms sell what `normal` sells. */
const shelfArm = (arm: SoakStoreArm): 'normal' | 'none' | 'consumables' | 'relics' =>
    arm === 'no-held-ranks' || arm === 'no-choices' || arm === 'no-ranks-no-choices' || arm === 'no-charges' || arm === 'banned' ? 'normal' : arm;
const armHidesHeldRanks = (arm: SoakStoreArm): boolean => arm === 'no-held-ranks' || arm === 'no-ranks-no-choices';
/** Whether the soak's players use the rules-113 stop's reroll, sale and set-aside in this arm. */
export const soakArmChooses = (arm: SoakStoreArm): boolean => arm !== 'no-choices' && arm !== 'no-ranks-no-choices';

/** A row rules 113 added: the ranks of a held camp relic sold beside it, not from a shelf place (`storeOffer`). */
export const isHeldRankRow = (run: RunState, row: Pick<StoreOfferRow, 'id'>): boolean =>
    stopChoice(run) && isCampUpgrade(row.id) && hasRelic(run, row.id) && !isStocked(run, row.id);

const armSells = (arm: SoakStoreArm, row: Pick<StoreOfferRow, 'kind' | 'id'>, run?: RunState): boolean => {
    if (run && armHidesHeldRanks(arm) && isHeldRankRow(run, row)) return false;
    if (arm === 'no-charges' && (row.id === 'sweep' || row.id === 'inscribe')) return false;
    const shelves = shelfArm(arm);
    return shelves === 'normal' || (shelves === 'relics' ? row.kind === 'relic' : shelves === 'consumables' ? row.kind !== 'relic' : false);
};

const median = (values: readonly number[]): number => {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

/** What a relic is bought for, in the planned buyer's order: lives first, score last (`relic-design-rules.ts`). */
const ACTS_ON_ORDER = ['lives', 'knowledge', 'mistakes', 'gold', 'score'] as const;
// Read on the run's rules: from rules 112 the Tide Heart acts on knowledge, and an older run's buyer ranks it as its rules did.
const actsOnRank = (id: RelicId, rulesVersion?: number): number => {
    const actsOn = relicDesign(id, rulesVersion)?.actsOn;
    // A relic with no design entry yet sits between gold and score.
    return actsOn === undefined ? 3.5 : ACTS_ON_ORDER.indexOf(actsOn);
};

/** A relic's measured floors in the planned buyer's value table (`plannedValues`) at which it counts as wanted: `flagRelicValues`' useless line. */
const PLANNED_VALUE_WANTED = 0.5;
type PlannedValues = SoakPlayer['plannedValues'];
/** The planned buyer's rank of a relic, lower first: by what it acts on, or by its measured value when the player carries a table. */
const plannedRank = (id: RelicId, run: RunState, values: PlannedValues): number => (values ? -(values[id] ?? 0) : actsOnRank(id, run.runRulesVersion));
/** Whether the planned buyer wants a relic enough to reroll for it, set it aside or sell for it: lives, knowledge or mistakes, or by the table. */
const plannedWants = (id: RelicId, run: RunState, values: PlannedValues): boolean => (values ? (values[id] ?? 0) >= PLANNED_VALUE_WANTED : actsOnRank(id, run.runRulesVersion) <= 2);

/** Whether a row would help a run that is short of lives: a miss, a peek, a bomb, or a relic for lives, mistakes or knowledge. */
const rowHelpsSurvive = (row: StoreOfferRow, rulesVersion?: number): boolean =>
    row.id === 'miss' || row.id === 'peek' || row.id === 'bomb' || (isRelicId(row.id) && actsOnRank(row.id, rulesVersion) <= 2);

/**
 * What the evolution chaser (ST-6) still needs: the ingredients of the first evolution it can still make (in blueprint
 * order, so the blueprint the next raging door gives counts before it drops), each not held or below the evolution's rank.
 * Empty when no evolution is left to make, or none is offered on the run's rules.
 */
/** Whether the run's rules offer no evolution at all: before rules 77, or retired from rules 116. */
const availableEvolutionsRetired = (run: RunState): boolean => (run.runRulesVersion ?? 0) < EVOLUTION_RULES_FROM || evolutionsRetired(run);

const evolverWants = (run: RunState): RelicId[] => {
    if (availableEvolutionsRetired(run)) return [];
    const evolved = new Set(run.evolutions ?? []);
    const declined = new Set(run.declinedEvolutions ?? []);
    const firstsSpent = new Set(EVOLUTIONS.filter((recipe) => evolved.has(recipe.id)).map((recipe) => recipe.from[0]));
    const target = BLUEPRINT_ORDER.map((id) => EVOLUTIONS.find((recipe) => recipe.id === id)!)
        .find((recipe) => !evolved.has(recipe.id) && !declined.has(recipe.id) && !firstsSpent.has(recipe.from[0]));
    if (!target) return [];
    return target.from.filter((id) => !hasRelic(run, id) || relicRank(run, id) < evolutionRank(run));
};

/** Whether the chaser takes this ingredient's offer: any, before rules 116; from rules 116 only one found at the evolution's rank or rarer, since a held relic never grows. */
const evolverTakesOffer = (run: RunState, id: RelicId): boolean => !isRankedOffer(run, id) || offerRank(run, id) >= evolutionRank(run);

/**
 * The planned buyer's next purchase at a stop, or null to stop shopping. No dice: the same shelf and purse buy
 * the same thing. A miss first when the bank is two or more below its cap; then relics, the ingredients of a
 * blueprint held first (toward an evolution), then by what they act on, then the cheaper; then a miss when
 * below cap, a peek while it holds fewer than three, and one bomb. `values` (measurement only, `plannedValues`) ranks the
 * relics by measured value instead of by what they act on.
 */
export const planStorePurchase = (run: RunState, arm: SoakStoreArm, evolve: boolean | 'soft' = false, values?: PlannedValues): StoreOfferRow | null => {
    const rows = storeOffer(run).filter((row) => row.blocked === null && armSells(arm, row, run));
    const find = (id: StoreItemId) => rows.find((row) => row.id === id) ?? null;
    const left = missesLeft(run);
    if (left != null && left <= missBankCap(run) - 2 && find('miss')) return find('miss');
    const wanted = evolve ? new Set<RelicId>(evolverWants(run).filter((id) => evolverTakesOffer(run, id)))
        : new Set<RelicId>(EVOLUTIONS.filter((recipe) => runBlueprints(run).includes(recipe.id) && !hasEvolution(run, recipe.id)).flatMap((recipe) => recipe.from));
    // The evolution chaser (ST-6) saves its gold for the ingredients and their ranks until both stand at the evolution's rank.
    if (evolve === true && wanted.size > 0) return rows.find((row) => isRelicId(row.id) && wanted.has(row.id) && evolverTakesOffer(run, row.id)) ?? null;
    const relics = rows
        .filter((row): row is StoreOfferRow & { id: RelicId } => isRelicId(row.id))
        .sort((a, b) => Number(wanted.has(b.id)) - Number(wanted.has(a.id)) || plannedRank(a.id, run, values) - plannedRank(b.id, run, values) || a.price - b.price || RELIC_IDS.indexOf(a.id) - RELIC_IDS.indexOf(b.id));
    if (relics[0]) return relics[0];
    if (find('miss')) return find('miss');
    if (run.peekCharges < 3 && find('peek')) return find('peek');
    if (run.bombCharges < 1 && find('bomb')) return find('bomb');
    // The trait charges (rules 115): one of each in hand, bought with what the plan above leaves.
    if (runNonNegativeInteger(run.sweepCharges) < 1 && find('sweep')) return find('sweep');
    if (runNonNegativeInteger(run.inscribeCharges) < 1 && find('inscribe')) return find('inscribe');
    return null;
};

/**
 * The trait a soak player sweeps at the top of a turn (rules 115), or null to keep the charge: Heavy first, whose miss costs
 * a second life (unless the Lead Apron is held), then the trait with the most face-down pairs, never one a held relic pays
 * for (the Conduit Coil's Conduit, the Stasis Anchor's Stasis). Spent only with four pairs or more left, so it thins a board.
 */
export const soakSweepTrait = (run: RunState): TileTraitKind | null => {
    const traits = sweepableTraits(run).filter((trait) => !(trait === 'conduit' && hasRelic(run, 'conduit_coil')) && !(trait === 'stasis' && hasRelic(run, 'stasis_anchor')));
    if (traits.length === 0 || !run.board || run.board.pairCount - run.board.matchedPairs < 4) return null;
    if (traits.includes('heavy') && !hasRelic(run, 'lead_apron')) return 'heavy';
    return [...traits].sort((a, b) => sweepablePairs(run, b).length - sweepablePairs(run, a).length || SWEEP_TRAITS.indexOf(a) - SWEEP_TRAITS.indexOf(b))[0]!;
};

/** The pair and trait a soak player inscribes (rules 115): the trait a held relic pays for (Conduit, then Stasis), else Echo, on the first pair it can mark. */
export const soakInscription = (run: RunState): { tileId: string; trait: TileTraitKind } | null => {
    const tileId = inscribableTileIds(run)[0];
    if (!tileId) return null;
    const trait: TileTraitKind = hasRelic(run, 'conduit_coil') ? 'conduit' : hasRelic(run, 'stasis_anchor') ? 'stasis' : 'echo';
    return { tileId, trait };
};

/**
 * The one relic a `random-relic` or `value` buyer takes at a stop (R7, R14), or null. `roll` is the buyer's own
 * die, never the player's, so a stop's choice does not move the turns after it.
 */
export const chooseStopRelic = (run: RunState, player: SoakPlayer, arm: SoakStoreArm, roll: () => number): (StoreOfferRow & { id: RelicId }) | null => {
    const relics = storeOffer(run).filter((row): row is StoreOfferRow & { id: RelicId } => row.blocked === null && armSells(arm, row, run) && isRelicId(row.id));
    if (relics.length === 0) return null;
    if (player.buyer === 'random-relic') return relics[pickRngIndex(roll, relics.length)]!;
    const valueOf = (id: RelicId): number => player.relicValue?.[id] ?? 0;
    const best = [...relics].sort((a, b) => valueOf(b.id) - valueOf(a.id) || a.price - b.price || RELIC_IDS.indexOf(a.id) - RELIC_IDS.indexOf(b.id))[0]!;
    return valueOf(best.id) > 0 ? best : null;
};

/**
 * ST-4 (rules 114): each ready pool relic (`RELIC_POOL_READY`, the new relics, not the reworked Hearts) and the stops it was
 * bought at across `reports`, gifts not counted. Grows as the families mark relics ready; the soak test requires every
 * count above 0 (`run-soak.test.ts`).
 */
export const soakPoolPurchases = (reports: readonly Pick<SoakRunReport, 'relicLedger'>[]): Array<{ id: RelicId; bought: number }> =>
    [...RELIC_POOL_READY]
        .filter((id) => id in RELIC_POOL_FAMILY)
        .map((id) => ({ id, bought: reports.reduce((sum, report) => sum + (report.relicLedger[id]?.gifted ? 0 : (report.relicLedger[id]?.boughtAtStops ?? 0)), 0) }));

/** Every relic a stop on these rules can put on its shelf: the union of the seeded draws over many seeds and stops. */
export const storeRelicPool = (rulesVersion: number = GAME_RULES_VERSION): RelicId[] => {
    const seen = new Set<RelicId>();
    // Measurement only: an unseen-first shelf experiment's last run must not steer this probe of the pool.
    resetStopShelfSeen();
    // Every other draw on a streak (rules 112, `relic-streak-rules.ts`), so the relics only a streak shelves are counted too.
    for (let seed = 1; seed <= 400; seed += 1) for (const id of rollStoreStock(seed * 7_919, 3 * (1 + (seed % 13)), [], rulesVersion, seed % 2 === 0)) if (isRelicId(id)) seen.add(id);
    return RELIC_IDS.filter((id) => seen.has(id));
};

/**
 * How the soak decides a relic has paid for itself (R9: "a relic pays within a floor or two"). Floors to payback
 * are counted from the floor it was bought after (the stop's floor) to the floor this first happens on.
 * - `trigger`: its first entry in the trigger log (`relic-trigger-log.ts`): a light, a reveal, a life, a free miss.
 * - `slot` (Deep Pockets, a passive with no trigger): the first miss that leaves the bank below the slots it adds,
 *   on a floor where the bank has stood above the cap the run would have had without it - the miss a run without
 *   the relic could not have paid (an estimate: it does not replay the bank without the slot).
 * - `study` (Long Look): the first study that ran longer than it would have without it.
 * - `gold` (Gilded Chain, Interest Coin): the first gold it pays (a rung of the chain, a stop's interest). Gold
 *   only buys depth at a later stop, so this is when it starts paying, not when it pays back its price.
 * - `score` (Minted Halo, Glass Crown): the first resolve on which its score factor is above 1. Score does not end a
 *   run, so this pays in score only.
 */
export type SoakPaybackKind = 'trigger' | 'slot' | 'study' | 'gold' | 'score';
export const SOAK_PAYBACK_KIND: Readonly<Partial<Record<RelicId, SoakPaybackKind>>> = {
    deep_pockets: 'slot',
    long_look: 'study',
    gilded_chain: 'gold',
    interest_coin: 'gold',
    minted_halo: 'score',
    glass_crown: 'score'
};
/**
 * From rules 110 (`relic-rework-rules.ts`) Long Look and Deep Pockets log what they do (a miss's partners lit; a miss
 * paid from the life Deep Pockets adds), so they pay by `trigger` like every relic that logs.
 */
export const SOAK_PAYBACK_KIND_FROM_110: Readonly<Partial<Record<RelicId, SoakPaybackKind>>> = { ...SOAK_PAYBACK_KIND, deep_pockets: 'trigger', long_look: 'trigger' };
export const soakPaybackKind = (id: RelicId, rulesVersion: number = GAME_RULES_VERSION): SoakPaybackKind =>
    (rulesVersion >= RELIC_REWORK_FROM ? SOAK_PAYBACK_KIND_FROM_110 : SOAK_PAYBACK_KIND)[id] ?? 'trigger';

/**
 * What a relic's value is counted in (R7, rules 110): floors cleared for a relic that acts on lives, mistakes or
 * knowledge; gold earned for a gold relic and score for a score relic (`RELIC_DESIGN.actsOn`). Gold is plentiful
 * while the store sells what it does and score ends no run, so a gold or score relic is judged by what it acts on.
 */
export type SoakRelicMeasure = 'floors' | 'gold' | 'score';
export const soakRelicMeasure = (id: RelicId): SoakRelicMeasure => {
    const actsOn = relicDesign(id)?.actsOn;
    return actsOn === 'gold' ? 'gold' : actsOn === 'score' ? 'score' : 'floors';
};

/** One relic's measured value (R7): paired gains of runs given it against the same runs without, in its `measure` (floors when unset). */
export interface SoakRelicValue {
    id: RelicId;
    measure?: SoakRelicMeasure;
    mean: number;
    low: number;
    high: number;
    median: number;
    better: number;
    same: number;
    worse: number;
}

/**
 * The R7 flags, from each relic's paired gain and its bootstrap 95% interval, each relic set against the relics
 * counted in the same measure (`soakRelicMeasure`): floors against floors, gold against gold.
 * - **dominant**: its mean gain is more than twice the median relic's mean gain (the median floored at
 *   `DOMINANT_MEDIAN_FLOOR` floors, so a pool of near-zero relics does not flag noise) **and** its interval's low
 *   end is above the next-best relic's mean - it beats the field by more than chance. Only a relic counted in
 *   floors can dominate: the gold and score pieces are two each, greed pieces beside the main course (R2), and
 *   a relic that is always taken is one that always buys depth.
 * - **useless**: its interval reaches 0, or, counted in floors, its mean gain is under `USELESS_GAIN` floors.
 */
export const DOMINANT_MEDIAN_FLOOR = 0.25;
export const USELESS_GAIN = 0.5;
export const flagRelicValues = (values: readonly SoakRelicValue[]): Array<SoakRelicValue & { flag: 'dominant' | 'useless' | null }> => {
    const measureOf = (value: SoakRelicValue): SoakRelicMeasure => value.measure ?? 'floors';
    return values.map((value) => {
        const peers = values.filter((other) => measureOf(other) === measureOf(value));
        const medianGain = Math.max(DOMINANT_MEDIAN_FLOOR, median(peers.map((other) => other.mean)));
        const nextBest = Math.max(Number.NEGATIVE_INFINITY, ...peers.filter((other) => other.id !== value.id).map((other) => other.mean));
        const dominant = measureOf(value) === 'floors' && value.mean > 2 * medianGain && value.low > nextBest;
        const useless = value.low <= 0 || (measureOf(value) === 'floors' && value.mean < USELESS_GAIN);
        return { ...value, flag: dominant ? 'dominant' : useless ? 'useless' : null };
    });
};

/** The Descent's act a run's floor belongs to (R14), or `endless` past the Warden. */
export const soakActOf = (level: number, rulesVersion: number | undefined): DescentActId | 'endless' =>
    level > descentLengthFor(rulesVersion) ? 'endless' : descentActForLevel(level, rulesVersion).id;

interface Remembered {
    readonly cell: number;
    readonly pairKey: string;
    readonly seenAt: number;
}

/** What an informed player remembers on the floor it is playing (`SoakMemoryModel`). */
class SoakMemory {
    private cards = new Map<string, Remembered>();
    /** Every card it has seen face up on this floor, remembered or not. */
    readonly seen = new Set<string>();
    private clock = 0;
    private rng: () => number = () => 0;

    constructor(private readonly model: SoakMemoryModel) {}

    newFloor(rng: () => number): void {
        this.cards.clear();
        this.seen.clear();
        this.clock = 0;
        this.rng = rng;
    }

    private fix(board: BoardState, id: string, chance: number): void {
        const cell = board.tiles.findIndex((tile) => tile.id === id);
        const tile = board.tiles[cell];
        if (!tile || isGone(tile) || isSingletonUtilityPairKey(tile.pairKey)) return;
        this.seen.add(id);
        if (this.rng() >= chance) return;
        this.cards.delete(id);
        this.cards.set(id, { cell, pairKey: tile.pairKey, seenAt: this.clock });
        // Past capacity the oldest goes: the Map keeps insertion order, and a re-seen card was moved to the end.
        while (this.cards.size > this.model.capacity) this.cards.delete(this.cards.keys().next().value!);
    }

    /** A card it saw for a moment (its own flip, a peek, a lit card, a relic's reveal). */
    see(board: BoardState, ids: readonly string[]): void {
        for (const id of ids) this.fix(board, id, this.model.encodeSeen);
    }

    /** The study: every face shown for `ms`, each card fixed by the time it had, in an order of its own. */
    study(board: BoardState, ms: number): void {
        const cards = board.tiles.filter((tile) => tile.state === 'hidden' && !isSingletonUtilityPairKey(tile.pairKey)).map((tile) => tile.id);
        if (cards.length === 0) return;
        const chance = Math.min(this.model.studyCeiling, ms / (cards.length * this.model.studyMsPerCard));
        for (let index = cards.length - 1; index > 0; index -= 1) {
            const swap = pickRngIndex(this.rng, index + 1);
            [cards[index], cards[swap]] = [cards[swap]!, cards[index]!];
        }
        for (const id of cards) this.fix(board, id, chance);
    }

    /** A turn passed: each remembered card may be lost. */
    tick(): void {
        this.clock += 1;
        for (const id of [...this.cards.keys()]) if (this.rng() < this.model.forgetPerTurn) this.cards.delete(id);
    }

    get size(): number {
        return this.cards.size;
    }

    /** Whether it remembers this face-down card where it lies now. */
    holds(board: BoardState, id: string): boolean {
        const card = this.cards.get(id);
        const tile = card ? board.tiles[card.cell] : undefined;
        return tile != null && tile.id === id && tile.pairKey === card!.pairKey && tile.state === 'hidden' && !isTileFlipBlocked(tile);
    }

    /** The cards of `pool` it remembers. */
    remembered(board: BoardState, pool: readonly Tile[]): Tile[] {
        return pool.filter((tile) => this.holds(board, tile.id));
    }

    /** Pairs it remembers both halves of, among `pool`. */
    knownPairs(board: BoardState, pool: readonly Tile[]): Array<[Tile, Tile]> {
        const byKey = new Map<string, Tile[]>();
        for (const tile of this.remembered(board, pool)) byKey.set(tile.pairKey, [...(byKey.get(tile.pairKey) ?? []), tile]);
        return [...byKey.values()].filter((halves) => halves.length >= 2).map((halves) => [halves[0]!, halves[1]!]);
    }
}

/**
 * Where a run's gold came from (ST-1): the combo's rungs as they were climbed, the combo's clear bonus (rules 111,
 * `scarce-gold-rules.ts`), the rest of the floor clear, the stop's interest, and everything else (the board's
 * weather and odd cards, the Colossus, a boss's purse, the Gilded Chain).
 */
export type SoakGoldSource = 'combo' | 'comboClear' | 'clear' | 'interest' | 'board';
export const SOAK_GOLD_SOURCES: readonly SoakGoldSource[] = ['combo', 'comboClear', 'clear', 'interest', 'board'];

/** One stop, as the run arrived at it (ST-1): its gold against the shelf's prices, and what could help. */
export interface SoakStopRecord {
    /** 0 for the run's first stop. */
    index: number;
    floor: number;
    /** Floors cleared when the stop opened: a run that ends with this many died on the very next floor. */
    clearsAtStop: number;
    gold: number;
    /** Median price of the relics on the shelf not already owned or maxed; 0 when there were none. */
    medianRelicPrice: number;
    /** The prices of those relics, in shelf order (ST-1). */
    relicPrices: number[];
    /** Median price of every row on the shelf. */
    medianPrice: number;
    affordableRelics: number;
    /** Affordable rows that help a run short of lives: a miss below cap, a peek, a bomb, a lives/mistakes/knowledge relic. */
    helpfulAffordable: number;
    bank: number | null;
    cap: number;
    /** The act the stop's floor belongs to (R14). */
    act: DescentActId | 'endless';
    /** The relics on the shelf, not owned or maxed (R14). */
    shelf: RelicId[];
    /** The relics bought here (a gift included), and the affordable ones on sale that were passed over. */
    bought: RelicId[];
    passed: RelicId[];
}

/** One relic over one run (R14): on how many shelves, bought or not, over what, and when it first fired. */
export interface SoakRelicRecord {
    offered: number;
    affordable: number;
    /** Purchases (a ranked relic can be bought again at one stop), and stops it was bought at. */
    bought: number;
    boughtAtStops: number;
    /** The other affordable relics on the shelf each time it was bought. */
    over: Partial<Record<RelicId, number>>;
    boughtFloor: number | null;
    firstTriggerFloor: number | null;
    triggers: number;
    heldAtEnd: boolean;
    /** R9: the floor it first paid on, by `soakPaybackKind` (`SOAK_PAYBACK_KIND`); null while it never has. */
    paybackFloor: number | null;
    /** Given free at the first stop (`giftRelic`), not bought. */
    gifted: boolean;
    /**
     * A gamble (`RelicDesign.downside`, R10): what it won, of that what a miss spent, and what it cost over the run - lives
     * for the Gambler's Purse (rules 112), gold for Hot Streak (rules 114, which spends nothing).
     */
    won: number;
    spent: number;
    lost: number;
}

/** What an informed player knew when it turned (G8 bypass). */
export interface SoakMemoryReport {
    /** Turns it flipped a remembered partner, and turns it slipped although it remembered. */
    rememberedTurns: number;
    slips: number;
    /** Turns it guessed the second card, and the guesses that matched. */
    guessTurns: number;
    guessMatches: number;
    /** Pairs that left the board in play, those of which it remembered no half at the turn's start, and those it had never seen. */
    pairsGone: number;
    unrememberedPairs: number;
    unseenPairs: number;
    /** G8 with the trait charges (rules 115): pairs gone on a turn's resolve (matched, or popped by it), and those with a half never seen. A bomb's, a sweep's or a melt's pair is not counted here. */
    pairsMatched: number;
    unseenMatched: number;
    peeks: number;
    /** Cards a study fixed, summed, and studies. */
    studyFixed: number;
    studies: number;
}

export interface SoakViolation {
    seed: number;
    player: string;
    floor: number;
    step: number;
    action: string;
    invariant: string;
}

export interface SoakRunReport {
    seed: number;
    player: string;
    /** The ban list the run kept (`relic-ban-rules.ts`): empty when it banned nothing. */
    relicBans: RelicId[];
    /** The starting kit the run started with (`starting-kit-rules.ts`): absent for a plain start. */
    startingKit?: StartingKitId;
    /** The seeded trial or authored challenge the run played (`soakRun`'s `trial`): absent for any other run. */
    trial?: string;
    floorsCleared: number;
    turns: number;
    ended: string;
    purchases: number;
    bombsUsed: number;
    /** The trait charges (rules 115): bought, and spent on the board. */
    sweepsBought: number;
    /** Rules 116 (`rarity-rank-rules.ts`): ranked relics bought, by the rank (rarity) of the offer: [common, uncommon, rare]. */
    rankedOffersBought: [number, number, number];
    /** Rules 116: ranked offers on the shelves the run's stops opened with, and of them the ones the purse could pay for, by rank. */
    rankedOffersShown: [number, number, number];
    rankedOffersAffordable: [number, number, number];
    sweepsUsed: number;
    inscriptionsBought: number;
    inscriptionsUsed: number;
    /** Curios matched (`curio-rules.ts`) and crucibles melted, every one the run was given. */
    curiosClaimed: number;
    cruciblesUsed: number;
    /** Storm glasses broken (`storm-glass-rules.ts`), every one the run was given. */
    stormGlassesBroken: number;
    /** True when the run carried the Miser's Purse (`curio-rules.ts`) at its end. */
    carriedMisersPurse: boolean;
    /** Still bells rung (`still-bell-rules.ts`), whenever the realm held cards. */
    stillBellsRung: number;
    /** The Hold (`hold-rules.ts`): releases made, and pairs the releases popped. */
    holdsReleased: number;
    holdPairsPopped: number;
    /** The most pairs one release held (the planned player waits for five). */
    largestRelease: number;
    /** Boss rewards (`boss-reward-rules.ts`): blueprints held at the end, and boss doors walked through. */
    blueprints: number;
    bossDoorsTaken: number;
    /** The complete Warden (`warden-rules.ts`): met as the test, felled by a release of twelve, and the boards it dealt again. */
    wardenTests: number;
    wardensFelled: number;
    wardenDealsAgain: number;
    /** The Flurry (`flurry-rules.ts`): pairs grabbed in deep floors' studies. */
    flurryGrabs: number;
    /** The relics that grow (`snowball-relic-rules.ts`): bought at the stop, and the largest multiplier a run's build reached. */
    growingRelics: number;
    peakRelicMultiplier: number;
    /** Carve (`carve-rules.ts`): carves set, and carves a pop spent. */
    carves: number;
    carvesSpent: number;
    /** Masks (`mask-rules.ts`): masks dealt onto floors, and dropped by a first flip. */
    masksDealt: number;
    masksDropped: number;
    /** Sleepers (`sleeper-rules.ts`): woken, and kept down by a chain. */
    sleepersWoken: number;
    sleepersKeptDown: number;
    /** The Spiral (`spiral-rules.ts`): its floors survived, and its rings sealed. */
    spiralFloors: number;
    spiralRings: number;
    /** The dungeon learns you (`learned-rule-rules.ts`): floors told a rule. */
    learnedRules: number;
    /** The Dread spends (`dread-composition-rules.ts`): family pairs and masks it bought. */
    dreadBuys: number;
    /** The Keeper of Halls (`keeper-rules.ts`): its floors met, and its swaps. */
    keeperFloors: number;
    keeperSwaps: number;
    /** The Cartographer (`cartographer-rules.ts`): its floors met, and its turns. */
    cartographerFloors: number;
    cartographerTurns: number;
    /** Reprise (`reprise-rules.ts`): Reprises pressed. */
    reprises: number;
    /** Relic evolutions bought, and by which floor the first came (`relic-evolution-rules.ts`). */
    evolutions: number;
    /** Fusions bought at the stop (`snowball-relic-rules.ts`, rules 102). */
    fusions: number;
    /** Relics that grew awake (rules 103). */
    awakened: number;
    firstEvolutionFloor: number | null;
    /** The deepest Dread tier the run reached (`dread-rules.ts`), as its index in `DREAD_TIERS`. */
    dreadTierPeak: number;
    /** Every rise in the purse, summed: gold paid at floor clears. */
    goldEarned: number;
    /** The run's score when it ended (R7: a score relic is judged by it). */
    finalScore: number;
    /** The gold the combo's rungs paid (`combo-pay-rules.ts`, rules 106). */
    comboGoldPaid: number;
    /** ST-1: the run's income by where it came from (`SoakGoldSource`), summed to `goldEarned`. */
    goldBySource: Record<SoakGoldSource, number>;
    /** The gold the run held when it ended: what it never spent. */
    goldAtEnd: number;
    /** Every rise in misses left, summed: floor grants, chain grants and bought misses. */
    missesGranted: number;
    relicsBought: number;
    focusesForged: number;
    essenceFound: number;
    /** Misses that opened the void and spat new pairs onto a reshuffled board. */
    voidSpews: number;
    /** The Colossus (`colossus-rules.ts`): boss floors it stood over, hits landed on it, times it fell, times it split. */
    colossiRaised: number;
    colossusHits: number;
    colossiFelled: number;
    colossusSplits: number;
    /** The odd cards (`odd-card-rules.ts`): floors dealt a Turncoat, times one turned, floors dealt an Hourglass, prizes caught, and Hourglasses that ran out. */
    turncoatFloors: number;
    /** The Wanderers (`wanderer-rules.ts`): floors dealt with them, and the steps they took. */
    wandererFloors: number;
    /** The Fold (`board-fold-rules.ts`): floors dealt as two rooms. */
    foldFloors: number;
    /** Layers (`board-layers-rules.ts`): floors dealt two decks deep, and cards that rose into a cleared cell. */
    layerFloors: number;
    layerCardsRisen: number;
    wandererSteps: number;
    turncoatTurns: number;
    hourglassFloors: number;
    hourglassesCaught: number;
    hourglassesSpent: number;
    /** Jokers spent: every fall in wildMatchesRemaining. */
    wildMatches: number;
    /** Matches resolved with a heat perk on: every rise in heatPerkTurnsThisFloor. */
    heatPerkTurns: number;
    /** Zones ignited, and pairs matched inside them. */
    zones: number;
    zonePairs: number;
    /** Cash in (`?combo2=1`): banks made, and pots a miss took. Only the banker plays it. */
    cashIns: number;
    potsLost: number;
    /** The realms (`realm-rules.ts`): weather events, reactions (the sway tipping a floor), fires doused and burnt out, vines cut, cards frozen, doors walked through. */
    realmWeather: number;
    realmReactions: number;
    realmDoused: number;
    realmBurnouts: number;
    realmVinesCut: number;
    realmFrozen: number;
    /** A raging realm striking back at a miss (`resolveRealmBacklash`). */
    realmBacklashes: number;
    /** The sway tipping a floor into another realm (`realm-sway-rules.ts`). */
    realmTips: number;
    /** Matched groups casting their element on the board (`element-group-rules.ts`). */
    elementCasts: number;
    /** Elemental alchemy (`element-alchemy-rules.ts`): cards that drank their own element, and elements a card put out. */
    elementEmpowered: number;
    elementNeutralized: number;
    /** Resonance (`element-resonance-rules.ts`): reactions two elements made, and the deepest stack, charge and realm depth a run reached. */
    elementReactions: number;
    /** Pairs a reaction burst off the floor: the only pop a realm floor has. */
    elementBurstPairs: number;
    elementResonancePeak: number;
    elementChargePeak: number;
    realmDepthPeak: number;
    realmDoors: number;
    /** Peak weather (every third weather event of a floor), and floors played at a confluence of two realms. */
    realmPeaks: number;
    realmConfluences: number;
    /** What realm floors sent on: attunements earned, floors studied through smoke, floors opened in the cold. */
    realmAttunements: number;
    realmSmokeFloors: number;
    realmChillFloors: number;
    /** Which shelves the stops sold (`SoakStoreArm`). */
    storeArm: SoakStoreArm;
    /** Every stop the run reached (ST-1), and the stop at which it came to hold four relics. */
    stops: SoakStopRecord[];
    fourthRelicStop: number | null;
    /** Every relic in `RELIC_IDS` (R14), and any a trigger names. */
    relicLedger: Partial<Record<RelicId, SoakRelicRecord>>;
    /** Evolutions the planned buyer could have bought at a stop, and bought. */
    evolutionsOffered: number;
    /** Every stop a real choice (rules 113, `stop-choice-rules.ts`): absent on older rules, so their reports read as they did. */
    stopChoice?: SoakStopChoiceTally;
    /** The bank as each floor opened, against its cap. */
    floorStarts: Array<{ floor: number; bank: number | null; cap: number; pairs: number }>;
    /** The floor the run died on: its pairs, the bank it opened with and its cap, and the misses it paid. */
    deathFloor: { floor: number; pairs: number; bankAtStart: number | null; cap: number; missesPaid: number } | null;
    /** Only for an informed player. */
    memory: SoakMemoryReport | null;
    violations: SoakViolation[];
}

/** One soak invariant: `null` when it holds after the action, the reason when it does not. */
export type SoakCheck = (before: RunState | null, after: RunState, action: string) => string | null;
type Check = SoakCheck;


/** Pairs over every card the floor was dealt: a second deck’s and the cards a rising one took the cell of count too (`board-layers-rules.ts`). */
const pairsOf = (board: BoardState): Map<string, Tile[]> => {
    const byPair = new Map<string, Tile[]>();
    for (const tile of allBoardCards(board).filter((card) => !isSingletonUtilityPairKey(card.pairKey))) byPair.set(tile.pairKey, [...(byPair.get(tile.pairKey) ?? []), tile]);
    return byPair;
};

const isGone = (tile: Tile): boolean => tile.state === 'matched' || tile.state === 'removed';

const nonNegativeInteger = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Every invariant, in the order a failure is most useful to read. */
/** What the players did with the rules-113 stop's choices (`stop-choice-rules.ts`). */
export interface SoakStopChoiceTally {
    /** Stops on rules 113 or later. */
    stops: number;
    /** Stops where the player rerolled, sold or set a relic aside. */
    stopsWithChoice: number;
    /** Stops where it rerolled, sold, or set a relic aside (each counted once a stop). */
    stopsRerolled: number;
    stopsSold: number;
    stopsSetAside: number;
    rerolls: number;
    rerollGold: number;
    sells: number;
    sellGold: number;
    setAsides: number;
    /** Stops that opened with a relic set aside at the last one, and those relics bought there. */
    returned: number;
    returnedBought: number;
    /** Stops where the run held a relic; of those, stops whose shelf held a relic that works with one; and relics bought that did. */
    stopsHolding: number;
    worksWithOffered: number;
    worksWithBought: number;
    /** Ranks bought from the row rules 113 added beside a held camp relic (`isHeldRankRow`), and the gold paid; Deep Pockets' share. */
    heldRankBuys: number;
    heldRankGold: number;
    heldRankDeepPockets: number;
}

const emptyStopChoiceTally = (): SoakStopChoiceTally => ({ stops: 0, stopsWithChoice: 0, stopsRerolled: 0, stopsSold: 0, stopsSetAside: 0, stopsHolding: 0, rerolls: 0, rerollGold: 0, sells: 0, sellGold: 0, setAsides: 0, returned: 0, returnedBought: 0, worksWithOffered: 0, worksWithBought: 0, heldRankBuys: 0, heldRankGold: 0, heldRankDeepPockets: 0 });

/** Whether this is the step that opened a stop: the clear onto a stop floor. */
const opensStop = (before: RunState | null, run: RunState, action: string): boolean =>
    before != null && before.status !== 'levelComplete' && run.status === 'levelComplete' && isStoreStopFloor(run.board?.level) && action !== 'reroll';

/** The invariants written here, plus those of the mechanic blocks (`src/mechanics/<name>/soak.ts`). */
export const SOAK_INVARIANTS: Readonly<Record<string, Check>> = {
    /*
     * Wait for me on a miss (`isMissHeldForPlayer`): no clock runs, so the turn must always have a way on. Going on
     * (a missed card tapped, or Go on) is `resolveBoardTurn`, which has to leave `resolving`.
     */
    'a miss held for the player always goes on when asked': (_before, run) => {
        if (!isMissHeldForPlayer(run)) return null;
        const on = resolveBoardTurn(run);
        return on.status !== 'resolving' ? null : 'going on from a held miss left the turn resolving';
    },
    // Rules 113 (`stop-choice-rules.ts`): every stop a real choice.
    'gold never negative after a reroll, and a reroll costs exactly its price': (before, run, action) => {
        if (!before || action !== 'reroll') return null;
        if (runGold(run) < 0 || (run.gold ?? 0) < 0) return `gold ${run.gold} after a reroll`;
        return runGold(before) - runGold(run) === rerollPrice(before) ? null : `gold ${runGold(before)} -> ${runGold(run)} for a reroll at ${rerollPrice(before)}`;
    },
    'a stop never offers a held relic': (before, run, action) => {
        if (!stopChoice(run) || !(opensStop(before, run, action) || action === 'reroll')) return null;
        const held = stopShelfRelics(run).filter((id) => heldRelicIds(run).includes(id));
        return held.length === 0 ? null : `the shelf offers ${held.join(', ')}, held`;
    },
    'the relic set aside is on the next stop’s shelf': (before, run, action) => {
        if (!before || !stopChoice(run) || !opensStop(before, run, action) || !before.stopSetAside || hasRelic(before, before.stopSetAside)) return null;
        return stopShelfRelics(run).includes(before.stopSetAside) && run.stopReturned === before.stopSetAside && run.stopSetAside === undefined
            ? null : `set aside ${before.stopSetAside}, shelf ${stopShelfRelics(run).join('/')}, returned ${run.stopReturned}`;
    },
    'a sold relic leaves its slot free and pays half what was paid for it': (before, run, action) => {
        if (!before || !action.startsWith('sell:')) return null;
        const id = action.slice(5) as RelicId;
        if (hasRelic(run, id)) return `${id} still held`;
        if (heldRelicIds(run).length !== heldRelicIds(before).length - 1) return `slots ${heldRelicIds(before).length} -> ${heldRelicIds(run).length}`;
        return runGold(run) - runGold(before) === relicSellValue(before, id) ? null : `gold ${runGold(before)} -> ${runGold(run)} for ${id} paid ${before.relicPaid?.[id]}`;
    },
    // Rules 116 (`rarity-rank-rules.ts`): one upgrade path, a ranked relic's rank is the rarity it was found at.
    'from rules 116 a ranked relic is bought at its offer’s rank and its rank never changes while it is held': (before, run, action) => {
        if (!before || !rarityRanks(run)) return null;
        for (const id of RANKED_RELIC_IDS) {
            if (hasRelic(before, id) && hasRelic(run, id) && relicRank(before, id) !== relicRank(run, id)) return `${id} held at rank ${relicRank(before, id)} -> ${relicRank(run, id)} (${action})`;
            if (!hasRelic(before, id) && hasRelic(run, id) && action === `buy:${id}` && relicRank(run, id) !== offerRank(before, id)) return `${id} offered at rank ${offerRank(before, id)}, bought at ${relicRank(run, id)}`;
        }
        return null;
    },
    'from rules 116 the shelf’s offer ranks name only ranked relics on it, at rank 1 to 3, and a set-aside relic keeps its rank': (before, run, action) => {
        if (!rarityRanks(run) || !(opensStop(before, run, action) || action === 'reroll')) return null;
        const ranks = run.stopOfferRanks ?? {};
        const shelf = stopShelfRelics(run);
        for (const [id, rank] of Object.entries(ranks) as [RelicId, number][]) {
            if (!RANKED_RELIC_IDS.includes(id) || !shelf.includes(id) || !Number.isInteger(rank) || rank < 1 || rank > 3) return `offer rank ${id}:${rank} on shelf ${shelf.join('/')}`;
        }
        const unranked = shelf.filter((id) => RANKED_RELIC_IDS.includes(id) && ranks[id] === undefined);
        if (unranked.length > 0) return `${unranked.join(',')} on the shelf with no rank`;
        const kept = action === 'reroll' ? before?.stopSetAside : before?.stopSetAside && !hasRelic(before, before.stopSetAside) ? before.stopSetAside : undefined;
        return kept && before && RANKED_RELIC_IDS.includes(kept) && ranks[kept] !== offerRank(before, kept) ? `${kept} set aside at rank ${offerRank(before, kept)}, back at ${ranks[kept]}` : null;
    },
    // The combo pays (`combo-pay-rules.ts`, rules 106): its gold comes only from a streak that grew.
    'the combo pays gold only on a turn its streak grew, or that a miss then reset': (before, run) => {
        if (!before) return null;
        const paid = runNonNegativeInteger(run.comboRungGold) - runNonNegativeInteger(before.comboRungGold);
        if (paid <= 0) return null;
        // An action that plays several turns (the Zone) can match, climb and then miss: the miss resets the streak it paid on.
        const missed = runNonNegativeInteger(run.stats.mismatches) > runNonNegativeInteger(before.stats.mismatches);
        return missed || runNonNegativeInteger(run.stats.currentStreak) > runNonNegativeInteger(before.stats.currentStreak)
            ? null
            : `the combo paid ${paid} gold while the streak went ${before.stats.currentStreak} -> ${run.stats.currentStreak}`;
    },
    'featured reaction progress cannot be lost on a turn of the same floor': (before, run) => {
        if (!before || before.board?.level !== run.board?.level) return null;
        return (before.amplifiedGoalThisFloor && !run.amplifiedGoalThisFloor) || (before.calmGoalThisFloor && !run.calmGoalThisFloor) ? 'secured elemental goal was lost' : null;
    },
    'a standing Colossus has hits and turns left, and either one element of its own or an order of two or more': (_b, run) => {
        const colossus = run.board?.colossus;
        if (!colossus || colossus.status !== 'standing') return null;
        if (colossus.hits < 1 || colossus.hits > colossus.hitsMax) return `standing with ${colossus.hits} of ${colossus.hitsMax} hits`;
        if (colossus.turnsLeft < 1 || colossus.turnsLeft > colossus.turnsMax) return `standing with ${colossus.turnsLeft} of ${colossus.turnsMax} turns`;
        if (colossus.chips < 0 || colossus.chips >= COLOSSUS_CHIPS_PER_HIT) return `holding ${colossus.chips} chips`;
        // Rules 63: one element all fight long, and no chips (`COLOSSUS_FIXED_FROM`).
        if (colossus.form === 'fixed') return colossus.cycle.length === 1 && colossus.chips === 0 && colossus.step === 0 ? null : `a fixed Colossus showing ${colossus.cycle.join(',')} at step ${colossus.step} with ${colossus.chips} chips`;
        return new Set(colossus.cycle).size >= 2 ? null : `its order is ${colossus.cycle.join(',')}`;
    },
    'a Colossus splits once, into its pairs, and only out of turns': (_b, run) => {
        const colossus = run.board?.colossus;
        if ((run.colossusSplitsThisFloor ?? 0) > 1) return `split ${run.colossusSplitsThisFloor} times on one floor`;
        if (!colossus || colossus.status !== 'split') return null;
        const pairs = colossus.splitPairKeys?.length ?? 0;
        if (colossus.form === 'fixed') {
            if (pairs !== COLOSSUS_BREAK_PAIRS) return `a fixed Colossus broke into ${pairs} pairs, not ${COLOSSUS_BREAK_PAIRS}`;
        } else if (pairs < 1 || pairs > COLOSSUS_MAX_SPLIT_PAIRS || pairs > colossus.hits) return `split into ${pairs} pairs with ${colossus.hits} hits left`;
        return colossus.turnsLeft === 0 ? null : `split with ${colossus.turnsLeft} turns left`;
    },
    'a fixed Colossus breaks into pairs of its own element, dealt face down': (before, run, action) => {
        // A Zone replays several turns in one action: a piece dealt by one of them can be taken by a
        // later one (its pop, a reaction), which is play, not a bad deal. The deal is judged per turn.
        if (action === 'zone-flip' || action === 'zone-resolve') return null;
        const colossus = run.board?.colossus;
        if (!colossus || colossus.form !== 'fixed' || colossus.status !== 'split' || before?.board?.colossus?.status !== 'standing' || !run.board) return null;
        const element = colossus.cycle[0];
        const pieces = run.board.tiles.filter((tile) => colossus.splitPairKeys?.includes(tile.pairKey));
        if (pieces.length !== 2 * COLOSSUS_BREAK_PAIRS) return `it broke into ${pieces.length} cards`;
        const wrong = pieces.find((tile) => tile.suit !== element || tile.state !== 'hidden' || (run.realmLitTileIds ?? []).includes(tile.id));
        return wrong ? `piece ${wrong.id} is ${wrong.suit} ${wrong.state}${(run.realmLitTileIds ?? []).includes(wrong.id) ? ' and shown' : ''}, expected a face-down ${element} card` : null;
    },
    'the Colossus moves only when a turn is counted': (before, run) => {
        if (!before) return null;
        const was = before.board?.colossus;
        const now = run.board?.colossus;
        if (!was || !now || before.board?.level !== run.board?.level || before.turnsThisFloor !== run.turnsThisFloor) return null;
        return was.step === now.step && was.turnsLeft === now.turnsLeft && was.hits === now.hits && was.status === now.status ? null : 'it changed without a turn';
    },
    'a Turncoat pair is whole: two halves, one element, one promise, and only on standing cards': (_b, run) => {
        if (!run.board) return null;
        for (const [key, halves] of pairsOf(run.board)) {
            if (!halves.some((tile) => tile.turncoat != null)) continue;
            if (halves.some(isGone)) return `pair ${key} is gone and still a Turncoat`;
            if (halves.some((tile) => tile.turncoat !== halves[0]!.turncoat || tile.suit !== halves[0]!.suit)) return `pair ${key} is split: ${halves.map((t) => `${t.suit}>${t.turncoat}`).join(' / ')}`;
        }
        return null;
    },
    'an Hourglass pair is whole, standing, and has sand': (_b, run) => {
        if (!run.board) return null;
        for (const [key, halves] of pairsOf(run.board)) {
            if (!halves.some((tile) => tile.hourglass != null)) continue;
            if (halves.some(isGone)) return `pair ${key} is gone and still an Hourglass`;
            if (halves.some((tile) => tile.hourglass !== halves[0]!.hourglass || !(tile.hourglass! >= 1))) return `pair ${key} holds ${halves.map((t) => t.hourglass).join(' / ')} turns of sand`;
        }
        return null;
    },
    'the odd cards move only when a turn is counted': (before, run) => {
        if (!before?.board || !run.board || before.board.level !== run.board.level || before.turnsThisFloor !== run.turnsThisFloor) return null;
        const was = new Map(before.board.tiles.map((tile) => [tile.id, tile]));
        const moved = run.board.tiles.find((tile) => {
            const prior = was.get(tile.id);
            return prior != null && !isGone(tile) && (prior.turncoat !== tile.turncoat || prior.hourglass !== tile.hourglass || (tile.turncoat != null && prior.suit !== tile.suit));
        });
        return moved ? `${moved.id} changed without a turn` : null;
    },
    'tile ids are unique': (_b, run) =>
        run.board && new Set(run.board.tiles.map((tile) => tile.id)).size !== run.board.tiles.length ? 'duplicate tile id' : null,
    // A Triples floor's threes are three (`match-rule-rules.ts`).
    'every real pair has exactly two halves': (_b, run) => {
        if (!run.board) return null;
        for (const [key, halves] of pairsOf(run.board)) if (halves.length !== ((run.board.tripleKeys ?? []).includes(key) ? 3 : 2)) return `pair ${key} has ${halves.length} halves`;
        return null;
    },
    'a pair leaves the board whole': (_b, run) => {
        if (!run.board) return null;
        for (const [key, halves] of pairsOf(run.board)) {
            if (halves.some(isGone) && !halves.every(isGone)) return `pair ${key} is half gone: ${halves.map((t) => t.state).join('/')}`;
        }
        return null;
    },
    'matchedPairs counts the pairs that are gone': (_b, run) => {
        if (!run.board) return null;
        const gone = [...pairsOf(run.board).values()].filter((halves) => halves.every(isGone)).length;
        return run.board.matchedPairs === gone ? null : `matchedPairs ${run.board.matchedPairs}, pairs gone ${gone}`;
    },
    'flippedTileIds are exactly the face-up cards': (_b, run) => {
        if (!run.board || (run.status !== 'playing' && run.status !== 'resolving')) return null;
        const faceUp = run.board.tiles.filter((tile) => tile.state === 'flipped').map((tile) => tile.id).sort();
        const listed = [...run.board.flippedTileIds].sort();
        return JSON.stringify(faceUp) === JSON.stringify(listed) ? null : `face up ${faceUp.join(',')} vs listed ${listed.join(',')}`;
    },
    'no more than two cards face up at once, three with the gambit, twice the Zone\'s pairs in a Zone': (_b, run) => {
        if (!run.board) return null;
        const cap = isZoneActive(run) ? run.zone!.pairs * 2 : 3;
        return run.board.flippedTileIds.length > cap ? `${run.board.flippedTileIds.length} face up against ${cap}` : null;
    },
    'a Zone is open only while the floor is played, and never past its own pairs': (_b, run) => {
        if (!isZoneActive(run)) return null;
        if (run.status !== 'playing') return `zone open while ${run.status}`;
        return run.zone!.pairs >= 2 && run.zone!.pairs <= 6 ? null : `zone of ${run.zone!.pairs} pairs`;
    },
    'charges, gold and counters are whole numbers, never negative': (_b, run) => {
        const fields: Array<[string, unknown]> = [
            ['shuffleCharges', run.shuffleCharges],
            ['regionShuffleCharges', run.regionShuffleCharges],
            ['peekCharges', run.peekCharges],
            ['flashPairCharges', run.flashPairCharges],
            ['bombCharges', run.bombCharges],
            ['sweepCharges', run.sweepCharges ?? 0],
            ['inscribeCharges', run.inscribeCharges ?? 0],
            ['crucibleCharges', run.crucibleCharges ?? 0],
            ['stormGlassCharges', run.stormGlassCharges ?? 0],
            ['stillBellCharges', run.stillBellCharges ?? 0],
            ['gold', run.gold ?? 0],
            ['turnsThisFloor', run.turnsThisFloor],
            ['totalScore', run.stats.totalScore],
            ['currentStreak', run.stats.currentStreak],
            ['mismatches', run.stats.mismatches]
        ];
        const bad = fields.filter(([, value]) => !nonNegativeInteger(value));
        return bad.length === 0 ? null : bad.map(([name, value]) => `${name}=${String(value)}`).join(', ');
    },
    'the afterglow lights no more cards than the heat the run carried in allows': (before, run, action) => {
        // A Candle given up for the Purse (DGE-013) leaves what it lit lit until the next flip.
        if (!before || hasMutator(run, 'lantern_light') || hasRelic(run, 'tallow_candle') || hasRelic(before, 'tallow_candle')) return null;
        // Lantern of Recall keeps what it lit lit for the floor (`relic-evolution-rules.ts`).
        if (hasEvolution(run, 'lantern_of_recall')) return null;
        // The Cinder and Bone Hearts (`relic-match-rules.ts`, rules 109), Long Look (rules 110) and the Tide Heart (rules 112) light and show cards of their own, and say so.
        if ((run.relicTriggers ?? []).some((entry) => (entry.id === 'cinder_heart' || entry.id === 'bone_heart' || entry.id === 'long_look' || (entry.id === 'tide_heart' && entry.effect === 'reveal')) && entry.seq > lastRelicTriggerSeq(before))) return null;
        // Rules 114 (`relic-pool-rules.ts`): so does a pool relic that lights or shows cards (Conduit Coil, Echo Bell, Stasis Anchor; the board family and the reworked Hearts, `relic-pool-board.ts`).
        if ((run.relicTriggers ?? []).some((entry) => ((entry.id in RELIC_POOL_FAMILY && (entry.effect === 'light' || entry.effect === 'reveal')) || boardPoolLit(entry)) && entry.seq > lastRelicTriggerSeq(before))) return null;
        // A Zone replays several turns in one action, and the combo its matches build lights the
        // later ones: the heat carried into the action is not the heat the last turn resolved on.
        if (action === 'zone-flip' || action === 'zone-resolve') return null;
        // So does a sim's study with Flurry grabs in it (`studyWithFlurry`): a player's grabs are one press each.
        if (action === 'study' && runNonNegativeInteger(run.flurryGrabsThisFloor) > runNonNegativeInteger(before.flurryGrabsThisFloor)) return null;
        // What this action lit: light carried over unchanged (a Candle since given up, a no-op flip) is not the afterglow's,
        // and nor is carried light that only shrank (a crucible taking a pair a relic had lit, rules 114's Bone Heart).
        const wasLit = new Set(before.lanternLitTileIds ?? []);
        const nowLit = run.lanternLitTileIds ?? [];
        if (nowLit.every((id) => wasLit.has(id))) return null;
        const lit = Array.isArray(run.lanternLitTileIds) ? run.lanternLitTileIds.length : 0;
        const allowed = runComboHeatPerks(before).afterglow;
        return lit <= allowed ? null : `${lit} lit at a combo of ${before.stats.currentStreak}, which allows ${allowed}`;
    },
    'the miss bank never holds more than its cap': (_b, run) => {
        const left = missesLeft(run);
        return left == null || left <= missBankCap(run) ? null : `${left} misses against a cap of ${missBankCap(run)}`;
    },
    'no miss grant outlives its shelf': (_b, run) => {
        if (!run.missBank || !run.board) return null;
        const stale = run.missBank.filter((grant) => grant.misses > 0 && missBankGrantLastFloor(grant) < run.board!.level);
        return stale.length === 0 ? null : `grants past their shelf on floor ${run.board.level}: ${JSON.stringify(stale)}`;
    },
    'a run ends with a reason, and only a run that ended has one': (_b, run) =>
        (run.runEndReason == null) === (run.status !== 'gameOver') ? null : `status ${run.status}, reason ${String(run.runEndReason)}`,
    'the score never goes down': (before, run) =>
        before && run.stats.totalScore < before.stats.totalScore ? `score ${before.stats.totalScore} -> ${run.stats.totalScore}` : null,
    'the combo falls only on a miss, an ignition or a bank, and then to nothing or by half': (before, run, action) => {
        if (!before || run.stats.currentStreak >= before.stats.currentStreak) return null;
        // The Zone burns the combo to open (`zone-rules.ts`): the one fall that is not a miss.
        if (action === 'ignite') return run.stats.currentStreak === 0 && run.zone != null ? null : `ignition left a combo of ${run.stats.currentStreak}`;
        // Cash in (`combo-cash-in-rules.ts`): a bank halves the combo.
        if (action === 'cash in') return run.stats.currentStreak === bankKeeps(before.stats.currentStreak) ? null : `a bank left ${run.stats.currentStreak} of ${before.stats.currentStreak}`;
        if (run.stats.mismatches <= before.stats.mismatches) return `combo ${before.stats.currentStreak} -> ${run.stats.currentStreak} without a miss`;
        return run.stats.currentStreak === 0 ? null : `a miss left a combo of ${run.stats.currentStreak}`;
    },
    'a run without cash-in never holds a pot': (_b, run) =>
        comboCashInActive(run) || !comboPotHasValue(runComboPot(run)) ? null : `a pot of ${JSON.stringify(runComboPot(run))} on a run without cash-in`,
    'a pot is held only by a live combo': (_b, run) =>
        run.stats.currentStreak > 0 || !comboPotHasValue(runComboPot(run)) ? null : `a pot of ${JSON.stringify(runComboPot(run))} with no combo`,
    'a bank pays exactly its pot': (before, run, action) => {
        if (action !== 'cash in' || !before) return null;
        const pot = runComboPot(before);
        const paid = run.stats.totalScore - before.stats.totalScore === pot.score && (run.gold ?? 0) - (before.gold ?? 0) === pot.gold;
        return paid && !comboPotHasValue(runComboPot(run)) ? null : `banked ${JSON.stringify(pot)}: score +${run.stats.totalScore - before.stats.totalScore}, gold +${(run.gold ?? 0) - (before.gold ?? 0)}`;
    },
    'the ladder crosses the stairs whole': (before, run) => {
        if (!before?.board || !run.board || run.board.level !== before.board.level + 1) return null;
        const carried = run.stats.currentStreak === before.stats.currentStreak &&
            (run.chunkPairsThisChain ?? 0) === (before.chunkPairsThisChain ?? 0) &&
            (run.skipMomentumThisChain ?? 0) === (before.skipMomentumThisChain ?? 0);
        return carried ? null : `combo ${before.stats.currentStreak}+${before.chunkPairsThisChain ?? 0} -> ${run.stats.currentStreak}+${run.chunkPairsThisChain ?? 0} on the stairs`;
    },
    'a floor only ever moves forward by one': (before, run) => {
        if (!before?.board || !run.board) return null;
        const step = run.board.level - before.board.level;
        return step === 0 || step === 1 ? null : `floor ${before.board.level} -> ${run.board.level}`;
    },
    'a bomb costs no turn, no miss and no score': (before, run, action) => {
        if (!before || action !== 'bomb') return null;
        if (run.turnsThisFloor !== before.turnsThisFloor) return 'a bomb counted a turn';
        if (run.stats.mismatches !== before.stats.mismatches) return 'a bomb counted a miss';
        if (run.stats.totalScore !== before.stats.totalScore) return 'a bomb paid score';
        if (run.bombCharges !== before.bombCharges - 1) return `bombs ${before.bombCharges} -> ${run.bombCharges}`;
        return null;
    },
    'a sweep costs one charge and takes one face-down pair of its trait, never the last: no turn, no miss and no score': (before, run, action) => {
        if (!before?.board || !run.board || !action.startsWith('sweep:')) return null;
        const trait = action.slice('sweep:'.length);
        if (run.turnsThisFloor !== before.turnsThisFloor) return 'a sweep counted a turn';
        if (run.stats.mismatches !== before.stats.mismatches) return 'a sweep counted a miss';
        if (run.stats.totalScore !== before.stats.totalScore) return 'a sweep paid score';
        if (runNonNegativeInteger(run.sweepCharges) !== runNonNegativeInteger(before.sweepCharges) - 1) return `sweeps ${before.sweepCharges} -> ${run.sweepCharges}`;
        // On a Layers floor the cell takes the card beneath and the swept card leaves the grid (`board-layers-rules.ts`): gone counts as taken.
        const taken = before.board.tiles.filter((tile) => tile.state === 'hidden' && (run.board!.tiles.find((after) => after.id === tile.id)?.state ?? 'removed') === 'removed');
        if (taken.length !== 2 || taken[0]!.pairKey !== taken[1]!.pairKey || taken.some((tile) => tile.tileTraitKind !== trait)) return `swept ${taken.map((tile) => `${tile.id}:${tile.tileTraitKind}`).join(',')} for ${trait}`;
        return run.status === 'playing' && run.board.tiles.some((tile) => tile.state === 'hidden' && !isSingletonUtilityPairKey(tile.pairKey)) ? null : `a sweep left the floor ${run.status} with nothing to match`;
    },
    'an inscription marks a face-down pair both of whose cards were turned this floor, with a trait it may write, and costs nothing else': (before, run, action) => {
        if (!before?.board || !run.board || !action.startsWith('inscribe:')) return null;
        const [, tileId, trait] = action.split(':');
        const pairKey = before.board.tiles.find((tile) => tile.id === tileId)?.pairKey;
        const pair = before.board.tiles.filter((tile) => tile.pairKey === pairKey);
        const seen = new Set(sightedTileIds(before));
        if (pair.length !== 2 || pair.some((tile) => tile.state !== 'hidden' || tile.tileTraitKind != null || !seen.has(tile.id))) return `inscribed ${pair.map((tile) => `${tile.id}:${tile.state}:${tile.tileTraitKind ?? '-'}`).join(',')} (seen ${[...seen].join(',')})`;
        if (trait === 'heavy' || inscribeBlocked(before, tileId!, trait as TileTraitKind) !== null) return `wrote ${trait}`;
        if (!run.board.tiles.filter((tile) => tile.pairKey === pairKey).every((tile) => tile.tileTraitKind === trait)) return 'the pair does not carry the trait';
        if (run.turnsThisFloor !== before.turnsThisFloor || run.stats.mismatches !== before.stats.mismatches || run.stats.totalScore !== before.stats.totalScore) return 'an inscription cost a turn, a miss or score';
        return runNonNegativeInteger(run.inscribeCharges) === runNonNegativeInteger(before.inscribeCharges) - 1 ? null : `inscriptions ${before.inscribeCharges} -> ${run.inscribeCharges}`;
    },
    // A sighting may outlive its card's place in the board array (a Sleeper, a fold, a layer takes it out): it only ever grows on a floor.
    'sightings start empty on every floor, and only grow on it': (before, run) => {
        if (!before?.board || !run.board || run.sightedTileIds === undefined) return null;
        if (before.board.level !== run.board.level) return run.status !== 'playing' && sightedTileIds(run).length > 0 ? `floor ${run.board.level} opened with ${sightedTileIds(run).length} sightings` : null;
        const now = new Set(sightedTileIds(run));
        const lost = sightedTileIds(before).filter((id) => !now.has(id));
        return lost.length === 0 ? null : `sightings ${lost.join(',')} lost on the floor`;
    },
    'a crucible costs one charge and one pair: no turn, no miss and no score': (before, run, action) => {
        if (!before?.board || !run.board || action !== 'crucible') return null;
        if (run.turnsThisFloor !== before.turnsThisFloor) return 'a crucible counted a turn';
        if (run.stats.mismatches !== before.stats.mismatches) return 'a crucible counted a miss';
        if (run.stats.totalScore !== before.stats.totalScore) return 'a crucible paid score';
        if ((run.crucibleCharges ?? 0) !== (before.crucibleCharges ?? 0) - 1) return `crucibles ${before.crucibleCharges} -> ${run.crucibleCharges}`;
        if (run.board.matchedPairs !== before.board.matchedPairs + 1) return `matched ${before.board.matchedPairs} -> ${run.board.matchedPairs}`;
        return run.board.tiles.length === before.board.tiles.length ? null : `${before.board.tiles.length} cards -> ${run.board.tiles.length}`;
    },
    'a storm glass costs one glass, no turn, no miss, and leaves the weather clock where it was': (before, run, action) => {
        if (!before?.board || !run.board || action !== 'storm-glass') return null;
        if (run.turnsThisFloor !== before.turnsThisFloor) return 'a storm glass counted a turn';
        if (run.stats.mismatches !== before.stats.mismatches) return 'a storm glass counted a miss';
        if ((run.stormGlassCharges ?? 0) !== (before.stormGlassCharges ?? 0) - 1) return `glasses ${before.stormGlassCharges} -> ${run.stormGlassCharges}`;
        if ((run.realmWeatherThisFloor ?? 0) !== (before.realmWeatherThisFloor ?? 0)) return `the clock moved ${before.realmWeatherThisFloor} -> ${run.realmWeatherThisFloor}`;
        return run.board.tiles.length === before.board.tiles.length ? null : `${before.board.tiles.length} cards -> ${run.board.tiles.length}`;
    },
    'a held match takes its own pair and nothing else': (before, run, action) => {
        if (!before?.board || !run.board || !before.holding || action !== 'resolve') return null;
        const taken = run.board.matchedPairs - before.board.matchedPairs;
        return taken <= 1 ? null : `a held match took ${taken} pairs`;
    },
    'a footprint lies one step from the Wanderer that left it, on its own turn, and lasts that turn': (before, run, action) => {
        // The Cartographer's Thread (`relic-evolution-rules.ts`) keeps a footprint for three turns: only a fresh one
        // is judged by its turn and its Wanderer; an older one is the Thread's, worn down a turn at a time.
        const prints = wandererFootprintCells(run.board).filter((cell) => runNonNegativeInteger(run.board!.tiles[cell]!.footprint) >= footprintTurns(run));
        if (prints.length === 0 || !run.board) return null;
        if (run.status === 'levelComplete' || run.status === 'gameOver') return `footprints on a floor that is over (${run.status})`;
        // Checked on the turn that left them: a bomb, a shuffle or a release between turns may take or move the
        // Wanderer, and its footprint stays until the next turn resolves.
        if (action !== 'resolve' || !before || run.turnsThisFloor <= before.turnsThisFloor) return null;
        if (!isWandererStepTurn(run.turnsThisFloor)) return `footprints on turn ${run.turnsThisFloor}, not a Wanderer's`;
        // The Warden re-deals after the step (`warden-rules.ts`), which may carry a Wanderer off.
        if (isWardenFloor(run.board)) return null;
        const { columns, tiles } = run.board;
        for (const cell of prints) {
            if (tiles[cell]?.wanderer) return `a Wanderer stands on its own footprint at ${cell}`;
            const near = [cell - columns, cell + columns, cell % columns > 0 ? cell - 1 : -1, cell % columns < columns - 1 ? cell + 1 : -1];
            if (!near.some((index) => index >= 0 && tiles[index]?.wanderer)) return `no Wanderer beside the footprint at ${cell}`;
        }
        return null;
    },
    'on the Fold a turn takes nothing through the wall, and through the door only from a match in the doorway': (before, run, action) => {
        if (action !== 'resolve' || !before?.board?.fold || !run.board || before.board.level !== run.board.level) return null;
        const flipped = before.board.flippedTileIds;
        if (flipped.length < 2) return null;
        const at = (id: string) => before.board!.tiles.findIndex((tile) => tile.id === id);
        const seeds = flipped.map(at).filter((index) => index >= 0);
        if (foldDoorOpenFor(before.board, seeds)) return null;
        const rooms = new Set(seeds.map((index) => foldRoomOf(before.board!, index)));
        for (const [index, tile] of before.board.tiles.entries()) {
            if (tile.state !== 'hidden' || flipped.includes(tile.id)) continue;
            const now = run.board.tiles.find((candidate) => candidate.id === tile.id);
            if (now?.state !== 'removed' || rooms.has(foldRoomOf(before.board, index))) continue;
            // The drop takes a suit left with no pair to pop from anywhere: that is mercy, not a cascade.
            const suitLeft = run.board.tiles.some((other) => other.state === 'hidden' && other.suit === tile.suit && tileCanBreakInChunk(other));
            if (suitLeft) return `${tile.id} was taken through the wall at cell ${index}`;
        }
        return null;
    },
    'no cleared cell sits over a waiting card, unless the Hold keeps it': (_before, run) => {
        const under = run.board?.beneath;
        if (!under || run.status === 'levelComplete' || run.status === 'gameOver') return null;
        const held = new Set(run.heldSeedIds ?? []);
        const stuck = under.flatMap((card, index) => {
            const top = run.board!.tiles[index];
            return card && (top?.state === 'matched' || top?.state === 'removed') && !held.has(top.id) ? [index] : [];
        });
        return stuck.length === 0 ? null : `cleared cells over a waiting card: ${stuck.join(', ')}`;
    },
    'a floor ends only when both decks are cleared': (_before, run) =>
        run.status === 'levelComplete' && run.board?.beneath?.some(Boolean) ? 'the floor cleared with cards still beneath it' : null,
    'a run never holds more relics than its slots': (_before, run) =>
        (run.runRulesVersion ?? 0) >= RELIC_SLOTS_FROM && heldRelicIds(run).length > RELIC_SLOTS ? `${heldRelicIds(run).length} relics: ${heldRelicIds(run).join(',')}` : null,
    'an evolution is bought only with its blueprint, and two never share a first ingredient': (_before, run) => {
        const evolved = run.evolutions ?? [];
        const missing = evolved.filter((id) => !(run.blueprints ?? []).includes(id));
        if (missing.length > 0) return `evolved without a blueprint: ${missing.join(',')}`;
        const firsts = evolved.map((id) => EVOLUTIONS.find((recipe) => recipe.id === id)?.from[0]);
        return new Set(firsts).size === firsts.length ? null : `two evolutions on one first ingredient: ${evolved.join(',')}`;
    },
    // Rules 116 (`relic-evolution-rules.ts`): evolutions are retired, and no blueprint drops for them.
    'from rules 116 no evolution is bought and no blueprint drops': (before, run) => {
        if (!before || !evolutionsRetired(run)) return null;
        if ((run.evolutions ?? []).length > (before.evolutions ?? []).length) return `evolved ${(run.evolutions ?? []).join(',')}`;
        return (run.blueprints ?? []).length > (before.blueprints ?? []).length ? `a blueprint dropped: ${(run.blueprints ?? []).join(',')}` : null;
    },
    'blueprints drop in order and never twice': (_before, run) => {
        const held = run.blueprints ?? [];
        return held.every((id, index) => id === BLUEPRINT_ORDER[index]) ? null : `blueprints out of order: ${held.join(',')}`;
    },
    'nothing is held into a cleared floor, and a held pair is a matched one': (_before, run) => {
        if (run.status === 'levelComplete' && (run.holding || (run.heldSeedIds ?? []).length > 0)) return 'the floor cleared with a hold held';
        const unmatched = (run.heldSeedIds ?? []).filter((id) => run.board?.tiles.find((tile) => tile.id === id)?.state !== 'matched');
        return unmatched.length === 0 ? null : `held seeds not matched: ${unmatched.join(',')}`;
    },
    'an Endless clear paid its rent, or the run ended there': (before, run) => {
        if (!before || !run.endless || before.status === 'levelComplete' || (run.status !== 'levelComplete' && run.status !== 'gameOver')) return null;
        const level = run.board?.level ?? 0;
        const rent = endlessRentForFloor(level, run.runRulesVersion);
        if (rent === 0 || !run.lastLevelResult || run.lastLevelResult.level !== level) return null;
        const paid = run.lastLevelResult.scoreGained;
        if (paid >= rent) return run.status === 'levelComplete' ? null : `paid ${paid} of ${rent} and still ended`;
        return run.runEndReason === 'rent_unpaid' ? null : `paid ${paid} of ${rent}, ended ${String(run.runEndReason)}`;
    },
    'Dread never falls, and every descent raises it': (before, run, action) => {
        if (!before) return null;
        const [was, now] = [dreadForRun(before), dreadForRun(run)];
        if (now < was) return `Dread fell ${was.toFixed(2)} -> ${now.toFixed(2)}`;
        return action === 'descend' && run.board?.level !== before.board?.level && now <= was ? `a descent left Dread at ${now.toFixed(2)}` : null;
    },
    'a still bell costs one bell, no turn, no miss, and leaves the weather clock where it was': (before, run, action) => {
        if (!before?.board || !run.board || action !== 'still-bell') return null;
        if (run.turnsThisFloor !== before.turnsThisFloor) return 'a still bell counted a turn';
        if (run.stats.mismatches !== before.stats.mismatches) return 'a still bell counted a miss';
        if ((run.stillBellCharges ?? 0) !== (before.stillBellCharges ?? 0) - 1) return `bells ${before.stillBellCharges} -> ${run.stillBellCharges}`;
        if ((run.realmWeatherThisFloor ?? 0) !== (before.realmWeatherThisFloor ?? 0)) return `the clock moved ${before.realmWeatherThisFloor} -> ${run.realmWeatherThisFloor}`;
        return run.board.tiles.length === before.board.tiles.length ? null : `${before.board.tiles.length} cards -> ${run.board.tiles.length}`;
    },
    'a relic never fires past its once-a-floor allowance': (_before, run) => {
        const uses = run.relicUsesThisFloor ?? {};
        // Rules 110 (`relic-rework-rules.ts`): Long Look answers one miss a floor per rank, while it is held: given up for the
        // Miser's Purse after it fired, its rank is gone and its uses stay counted to the stairs.
        const limits: Partial<Record<RelicId, number>> = {
            tide_heart: tideHeartFreeMisses(run),
            moss_heart: MOSS_HEART_LIVES,
            frenzy_dial: dialMaxLives(run),
            second_wind: SECOND_WIND_FREE_MISSES,
            ...(hasRelic(run, 'long_look') ? { long_look: longLookMissesFrom110(relicRank(run, 'long_look')) } : {}),
            // Rules 114 (`relic-pool-rules.ts`): each ready pool relic the run holds names its own allowance (`maxUsesPerFloor`).
            ...poolFloorLimits(run)
        };
        const over = (Object.entries(limits) as [RelicId, number][]).filter(([id, limit]) => (uses[id] ?? 0) > limit);
        // Rules 112: the Tide Heart shows its pairs on a count of its own.
        if (runNonNegativeInteger(run.tideHeartShownThisFloor) > TIDE_HEART_PAIRS_SHOWN) return `the Tide Heart showed ${run.tideHeartShownThisFloor} pairs`;
        if (over.length > 0) return `over the floor's allowance: ${over.map(([id]) => `${id}=${uses[id]}`).join(', ')}`;
        // The Moss Heart's lives held above the cap are lives it gave on this floor, not yet spent; from rules 112 the Dial's too.
        const held = run.relicLivesHeldThisFloor?.moss_heart ?? 0;
        if (held < 0 || held > (uses.moss_heart ?? 0)) return `the Moss Heart holds ${held} lives, having given ${uses.moss_heart ?? 0}`;
        const dialHeld = relicStreak(run) ? (run.relicLivesHeldThisFloor?.frenzy_dial ?? 0) : 0;
        if (dialHeld < 0 || dialHeld > (uses.frenzy_dial ?? 0)) return `the Frenzy Dial holds ${dialHeld} lives, having given ${uses.frenzy_dial ?? 0}`;
        // The Gambler's Purse holds what it won on the last clear, at most `GAMBLERS_PURSE_LIVES`.
        const purseHeld = run.relicLivesHeldThisFloor?.gamblers_purse ?? 0;
        return purseHeld >= 0 && purseHeld <= GAMBLERS_PURSE_LIVES ? null : `the Gambler's Purse holds ${purseHeld} lives`;
    },
    'a miss costs the tries it charged, as far as the bank covers them': (before, run, action) => {
        if (!before || action !== 'resolve' || run.stats.mismatches <= before.stats.mismatches) return null;
        const had = missesLeft(before) ?? 0;
        // On the Warden's floor a turn past par costs one more (`warden-rules.ts`).
        const warden = isWardenFloor(run.board) && run.turnsThisFloor > parTurnsForRun(run) ? 1 : 0;
        // Relics that decide the run (`relic-decide-rules.ts`, rules 109): a miss a relic forgave costs nothing but the Warden's par charge.
        if ((run.relicTriggers ?? []).some((entry) => entry.effect === 'free_miss' && entry.seq > lastRelicTriggerSeq(before))) {
            if (had === 0) return run.status !== 'gameOver' || warden > 0 ? null : 'a forgiven miss on an empty bank ended the run';
            const forgivenPaid = had - (missesLeft(run) ?? 0);
            return forgivenPaid === Math.min(had, warden) ? null : `a forgiven miss paid ${forgivenPaid} of ${Math.min(had, warden)}`;
        }
        // The Miser's Vault (`relic-evolution-rules.ts`) buys the run off once a floor, for gold.
        if (had === 0) return run.status === 'gameOver' || (run.misersVaultUsedThisFloor && !before.misersVaultUsedThisFloor) ? null : 'a miss on an empty bank did not end the run';
        // The Gambler's Purse (rules 112): a life more for a miss made at Sharp or better.
        // Rules 114 (`relic-pool-trait.ts`): the Lead Apron spares a Heavy miss's extra life once a floor, and says so.
        const apron = (run.relicTriggers ?? []).filter((entry) => entry.id === 'lead_apron' && entry.seq > lastRelicTriggerSeq(before)).length;
        // Rules 119 (`relic-pool-kindling.ts`): the Powder Keg charges one more for a miss at Fever, and says so.
        const keg = (run.relicTriggers ?? []).filter((entry) => entry.id === 'powder_keg' && entry.effect === 'loss' && entry.seq > lastRelicTriggerSeq(before)).length * POWDER_KEG_MISS_COST;
        const owed = Math.min(had, Math.max(1, run.stats.tries - before.stats.tries - apron) + warden + gamblersPurseExtraCost(before) + keg);
        const paid = had - (missesLeft(run) ?? 0);
        return paid === owed ? null : `paid ${paid} of ${owed} (tries ${before.stats.tries} -> ${run.stats.tries})`;
    },
    // The gamble (rules 112, `relic-streak-rules.ts`): its win and its loss each come from the one event its words name.
    'the Gambler’s Purse wins only on a clear at Sharp or better, costs only a miss made at Sharp or better, and the next floor holds what it won': (before, run) => {
        if (!before) return null;
        for (const entry of (run.relicTriggers ?? []).filter((trigger) => trigger.id === 'gamblers_purse' && trigger.seq > lastRelicTriggerSeq(before))) {
            if (entry.effect === 'loss' && gamblersPurseExtraCost(before) === 0) return `a loss of ${entry.amount} on a turn that began below Sharp`;
            const tier = run.lastLevelResult?.momentumBonusTier;
            if (entry.effect === 'life' && (run.status !== 'levelComplete' || (tier !== 'sharp' && tier !== 'fever') || run.lastLevelResult?.gamblersPurseLives !== entry.amount)) return `won ${entry.amount} with status ${run.status}, clear tier ${tier}`;
        }
        if (!before.board || !run.board || before.board.level === run.board.level || !hasRelic(run, 'gamblers_purse')) return null;
        const held = run.relicLivesHeldThisFloor?.gamblers_purse ?? 0;
        const won = before.lastLevelResult?.gamblersPurseLives ?? 0;
        return held === won ? null : `the floor opened holding ${held}, the clear won ${won}`;
    },
    /*
     * The relic pool's risk family (rules 114, `relic-pool-risk.ts`): each acts only on the event its words name, by its own
     * number, and gold never goes below 0 - Hot Streak's loss takes at most what the purse holds.
     */
    'the risk relics act only on their own event: Hot Streak on a match or miss at Fever (never below 0 gold), Blood Price on a miss that breaks a combo, Mend Thread on a match, Clean Sweep on a clean clear': (before, run, action) => {
        if (runGold(run) < 0) return `gold ${runGold(run)}`;
        if (!before) return null;
        const missed = run.stats.mismatches > before.stats.mismatches;
        const matched = run.stats.matchesFound > before.stats.matchesFound;
        // The tier a turn began on is the action's own only for one turn: a study's Flurry grabs climb it within the action.
        const tier = action === 'resolve' ? runChainTier(before) : 'fever';
        for (const entry of relicTriggersSince(run, lastRelicTriggerSeq(before))) {
            if (entry.id === 'hot_streak') {
                if (entry.effect === 'gold' && (tier !== 'fever' || !matched || entry.amount !== HOT_STREAK_MATCH_GOLD)) return `Hot Streak paid ${entry.amount} at ${tier}, matched ${matched}`;
                if (entry.effect === 'loss' && (tier !== 'fever' || !missed || entry.amount > HOT_STREAK_MISS_GOLD || entry.amount > runGold(before))) return `Hot Streak took ${entry.amount} of ${runGold(before)} at ${tier}, missed ${missed}`;
            }
            const broke = action !== 'resolve' || (before.stats.currentStreak > 0 && run.stats.currentStreak < before.stats.currentStreak);
            if (entry.id === 'blood_price' && (!broke || !missed || entry.amount !== BLOOD_PRICE_GOLD)) return `Blood Price paid ${entry.amount}, combo ${before.stats.currentStreak} -> ${run.stats.currentStreak}, missed ${missed}`;
            if (entry.id === 'mend_thread' && (!matched || entry.effect !== 'life' || entry.amount !== MEND_THREAD_LIVES)) return `Mend Thread gave ${entry.amount} ${entry.effect}, matched ${matched}`;
            if (entry.id === 'clean_sweep' && (run.status !== 'levelComplete' || run.lastLevelResult?.perfect !== true || entry.amount !== CLEAN_SWEEP_GOLD)) return `Clean Sweep paid ${entry.amount} with status ${run.status}, perfect ${run.lastLevelResult?.perfect}`;
        }
        return null;
    },
    /*
     * The board inspector's structural checks - pairs whole, counters honest, a way left to finish.
     * It existed and nothing ran it over live play: the wild joker claimed a card and left its
     * partner face down with nothing to pair, and the floor could never clear. Only between turns,
     * since a card mid-flip is legitimately half of an unresolved pair.
     */
    'the board always has a way to finish': (_b, run) => {
        if (!run.board || run.status === 'resolving' || run.board.flippedTileIds.length > 0) return null;
        const issues = inspectBoardFairness(run.board).issues;
        return issues.length === 0 ? null : issues.map((issue) => issue.code).join(', ');
    },
    'a purchase costs exactly its price': (before, run, action) => {
        if (!before || !action.startsWith('buy:')) return null;
        const id = action.slice(4) as StoreItemId;
        const price = storeOffer(before).find((row) => row.id === id)?.price ?? Number.NaN;
        return runGold(before) - runGold(run) === price ? null : `gold ${runGold(before)} -> ${runGold(run)} for ${id} at ${price}`;
    },
    // Rules 111 (`scarce-gold-rules.ts`): interest is the stop's, capped, and off a stop only with the Interest Coin.
    'interest is paid at a stop or with the Interest Coin, on the gold held, never past its cap': (before, run) => {
        if (!before || run.status !== 'levelComplete' || before.status === 'levelComplete') return null;
        const interest = run.lastLevelResult?.stopInterest;
        if (!scarceGold(run)) return interest === undefined ? null : `rules ${run.runRulesVersion} recorded interest ${interest}`;
        const paid = runNonNegativeInteger(interest);
        if (paid > STOP_INTEREST_CAP) return `interest ${paid} over the cap ${STOP_INTEREST_CAP}`;
        if (paid > 0 && !isStoreStopFloor(run.board?.level) && !hasRelic(run, 'interest_coin')) return `interest ${paid} off a stop without the Coin`;
        return paid * STOP_INTEREST_PER <= runGold(run) ? null : `interest ${paid} on ${runGold(run)} gold held`;
    },
    'the combo’s clear bonus is part of what the clear paid': (before, run) => {
        if (!before || run.status !== 'levelComplete' || before.status === 'levelComplete') return null;
        const result = run.lastLevelResult;
        return runNonNegativeInteger(result?.comboClearGold) <= runNonNegativeInteger(result?.goldEarned) ? null : `combo bonus ${result?.comboClearGold} of a clear paying ${result?.goldEarned}`;
    },
    'elemental purchases spend exactly their essence and never create negative resources': (before, run, action) => {
        for (const suit of TILE_SUITS) {
            for (const value of [run.elementalEssence?.[suit] ?? 0, run.elementalFocus?.[suit] ?? 0]) {
                if (!Number.isSafeInteger(value) || value < 0) return `invalid ${suit} resource ${value}`;
            }
        }
        if (!before || !action.startsWith('buy:')) return null;
        const id = action.slice(4);
        if (!isElementalStoreId(id)) return null;
        const cost = storeOffer(before).find(row => row.id === id)?.essenceCost;
        const suit = storeElement(id);
        return essenceOf(before.elementalEssence, suit) - essenceOf(run.elementalEssence, suit) === cost
            ? null : `wrong essence debit for ${id}`;
    },
    /*
     * The realms (`realm-rules.ts`). The weather may freeze, vine, burn and move cards, and none
     * of it may leave a floor that cannot be finished or turn a card the rules say cannot be turned.
     */
    'frozen and vined cards always leave a pair that can be turned': (_b, run) => {
        if (!run.board || run.status !== 'playing' || run.board.flippedTileIds.length > 0) return null;
        return boardHasTurnablePair(run.board.tiles) ? null : 'no pair left that can be turned';
    },
    'arena holds cover complete cohorts of at least two pairs': (_b, run) => {
        if (!run.board || run.status === 'resolving' || run.board.flippedTileIds.length) return null;
        for (const kind of ['frost', 'vined'] as const) {
            const held = run.board.tiles.filter(t => t.state === 'hidden' && t[kind]);
            if (!held.length) continue;
            const keys = new Set(held.map(t => t.pairKey));
            if (keys.size < 2) return kind + ' exposed a single pair';
            for (const key of keys) if (held.filter(t => t.pairKey === key).length !== 2) return kind + ' split pair ' + key;
            if (kind === 'frost' && new Set(held.map(t => t.frost)).size !== 1) return 'ice expiry identifies partners';
        }
        return null;
    },
    'a frozen or vined card is never turned face up': (before, run, action) => {
        if (!before?.board || !run.board || (action !== 'flip' && action !== 'zone-flip')) return null;
        const turned = run.board.tiles.filter((tile) => tile.state === 'flipped' && before.board!.tiles.find((was) => was.id === tile.id)?.state === 'hidden');
        const blocked = turned.filter((tile) => {
            const was = before.board!.tiles.find((candidate) => candidate.id === tile.id)!;
            return isTileFlipBlocked(was);
        });
        return blocked.length === 0 ? null : `turned blocked ${blocked.map((tile) => tile.id).join(',')}`;
    },
    'the Cartographer\u2019s turn keeps every card beneath, and a pinned cell keeps its own': (before, run) => {
        if (!before?.board || !run.board || runNonNegativeInteger(run.cartographerTurnsThisFloor) <= runNonNegativeInteger(before.cartographerTurnsThisFloor)) return null;
        if (run.board.level !== before.board.level) return null;
        const pinnedCells = (run.pinnedTileIds ?? []).map((id) => before.board!.tiles.findIndex((tile) => tile.id === id)).filter((cell) => cell >= 0);
        const held = pinnedCells.find((cell) => run.board!.tiles[cell]?.id === before.board!.tiles[cell]?.id && (run.board!.beneath?.[cell]?.id ?? null) !== (before.board!.beneath?.[cell]?.id ?? null));
        return held != null ? `the card under pinned cell ${held} moved` : null;
    },
    'a Flurry’s study never charges a miss, and leaves no card face up outside the turn': (before, run) => {
        if (!before?.board || !run.board || runNonNegativeInteger(run.flurryGrabsThisFloor) <= runNonNegativeInteger(before.flurryGrabsThisFloor)) return null;
        if (run.board.level !== before.board.level) return null;
        if (run.stats.mismatches !== before.stats.mismatches) return 'a Flurry grab charged a miss';
        return run.board.tiles.some((tile) => tile.state === 'flipped' && !run.board!.flippedTileIds.includes(tile.id)) ? 'a Flurry left a card face up outside the turn' : null;
    },
    'the Keeper\u2019s swap keeps every card and holds every pinned cell': (before, run) => {
        if (!before?.board || !run.board || runNonNegativeInteger(run.keeperSwapsThisFloor) <= runNonNegativeInteger(before.keeperSwapsThisFloor)) return null;
        if (run.board.level !== before.board.level) return null;
        // The same action may also deal (a void's spew into cleared cells), so the swap is judged by count and pins.
        if (run.board.tiles.length !== before.board.tiles.length) return 'the swap changed the size of the board';
        const moved = (run.pinnedTileIds ?? []).find((id) => run.board!.tiles.findIndex((tile) => tile.id === id) !== before.board!.tiles.findIndex((tile) => tile.id === id));
        return moved ? `pinned ${moved} moved in the swap` : null;
    },
    // Which pairs a dealer may take (plain, unmarked, not held by the realm) is the dealer's own and is pinned by
    // `learned-rule-rules.test.ts`; the soak checks what it can see whole: the rule told is the one the run earned.
    'a told rule names the element the run matched most, from the table': (before, run, action) => {
        const rule = run.learnedRule;
        if (action !== 'descend' || !rule || !before) return null;
        if (!LEARNED_RULE_TABLE.includes(rule.id)) return `${rule.id} is not in the table`;
        const learned = mostMatchedSuit(before);
        return rule.suit === learned ? null : `told ${rule.suit}, but the run matched ${String(learned)} most`;
    },
    // The Dread spends (`dread-composition-rules.ts`): what a floor says it bought is what its Dread buys, and a floor
    // never holds more of a family than its schedule and the purchase.
    'the Dread buys what its tier pays for, and the floor holds no more': (before, run, action) => {
        if (action !== 'descend' || !before || !run.board || !dreadComposes(run)) return null;
        const board = run.board;
        const depth = run.depth ?? 0;
        const seeded = { rulesVersion: run.runRulesVersion, depth };
        const scheduled = { sleeper: sleeperCountFor(board, seeded), mask: maskCountFor(board, seeded), wanderer: wandererCountFor(board, seeded) };
        const expected = dreadPurchase(dreadForRun(run), scheduled);
        const told = run.dreadBought ?? NO_DREAD_PURCHASE;
        if (told.sleeper !== expected.sleeper || told.mask !== expected.mask || told.wanderer !== expected.wanderer) return `told ${JSON.stringify(told)}, the Dread buys ${JSON.stringify(expected)}`;
        const pairs = (flag: 'wanderer' | 'sleeper') => new Set(board.tiles.filter((tile) => tile[flag]).map((tile) => tile.pairKey)).size;
        const masks = board.tiles.filter((tile) => tile.mask != null).length;
        // The run's omen (`run-signature-rules.ts`) adds one where the schedule deals none; the Dread never buys on it.
        const omen = (family: 'wanderer' | 'mask', minPairs: number) => gateOmenCount(family, board, { omens: runGateOmens(run), scheduled: scheduled[family], minPairs });
        const allowed = { wanderer: scheduled.wanderer + omen('wanderer', WANDERER_MIN_PAIRS), mask: scheduled.mask + omen('mask', MASK_MIN_PAIRS) };
        if (pairs('wanderer') > allowed.wanderer + told.wanderer) return `${pairs('wanderer')} Wanderer pairs, past ${allowed.wanderer} + ${told.wanderer}`;
        if (masks > allowed.mask + told.mask && !hasEvolution(run, 'unmasking_glass')) return `${masks} masks, past ${allowed.mask} + ${told.mask}`;
        return null;
    },
    // Element pairs (`match-rule-rules.ts`): two cards of different pairs matched by element leave every pair whole.
    'on Element pairs every pair is still two cards': (_before, run, action) => {
        if (action !== 'resolve' || run.board?.matchRule !== 'element_pairs') return null;
        const counts = new Map<string, number>();
        for (const tile of allBoardCards(run.board)) if (!isSingletonUtilityPairKey(tile.pairKey)) counts.set(tile.pairKey, (counts.get(tile.pairKey) ?? 0) + 1);
        const broken = [...counts].find(([, n]) => n !== 2);
        return broken ? `pair ${broken[0]} holds ${broken[1]} cards` : null;
    },
    // Triples (`match-rule-rules.ts`): a three is claimed whole or not at all, and is always three cards.
    'on Triples a three goes whole': (_before, run, action) => {
        if (action !== 'resolve' || run.board?.matchRule !== 'triples') return null;
        for (const key of run.board.tripleKeys ?? []) {
            const three = run.board.tiles.filter((tile) => tile.pairKey === key);
            const gone = three.filter((tile) => tile.state === 'matched' || tile.state === 'removed').length;
            if (three.length !== 3) return `three ${key} holds ${three.length} cards`;
            if (gone !== 0 && gone !== 3) return `three ${key} has ${gone} of 3 claimed`;
        }
        return null;
    },
    'a Spiral never runs past par, and nothing is dealt into a sealed cell': (_before, run) => {
        if (!run.board || !spiralHolds(run, run.board)) return null;
        if (run.status === 'playing' && runNonNegativeInteger(run.turnsThisFloor) > parTurnsForRun(run)) return `a Spiral at turn ${run.turnsThisFloor}, past par ${parTurnsForRun(run)}`;
        const dealt = run.board.tiles.find((tile) => tile.sealed && tile.state !== 'removed');
        return dealt ? `sealed cell holds ${dealt.id} (${dealt.state})` : null;
    },
    'a woken Sleeper is face down, and none sleeps past a cleared floor': (before, run) => {
        if (!before || !run.board) return null;
        if (run.status === 'levelComplete' && (run.sleepingPairs ?? []).length > 0) return 'a floor cleared with a Sleeper asleep';
        if (run.board.level !== before.board?.level || runNonNegativeInteger(run.sleepersWokenThisFloor) <= runNonNegativeInteger(before.sleepersWokenThisFloor)) return null;
        // A Sleeper a Spiral sealed leaves the list kept down, not woken (`wakeSleeper`): only the others came back.
        const sealedPairs = new Set(run.board.tiles.filter((tile) => tile.sealed).map((tile) => tile.pairKey));
        const woken = new Set((before.sleepingPairs ?? []).map((pair) => pair.pairKey).filter((key) => !sealedPairs.has(key) && !(run.sleepingPairs ?? []).some((pair) => pair.pairKey === key)));
        const up = run.board.tiles.find((tile) => woken.has(tile.pairKey) && tile.state !== 'hidden' && tile.state !== 'flipped' && tile.state !== 'matched');
        return up ? `woken ${up.id} came back ${up.state}` : null;
    },
    'a Sleeper the magpie takes back sleeps no more (rules 124)': (before, run) => {
        if (!before?.board || !run.board || run.board.level !== before.board.level || runNonNegativeInteger(run.runRulesVersion) < SLEEPER_STOLEN_LEAVES_LIST_FROM) return null;
        if (runNonNegativeInteger(run.magpieTheftsThisFloor) <= runNonNegativeInteger(before.magpieTheftsThisFloor)) return null;
        // The pair the bird took: asleep before the miss, its cards off the board then and face down now.
        const offBefore = (key: string) => before.board!.tiles.filter((tile) => tile.pairKey === key).every((tile) => tile.state === 'matched' || tile.state === 'removed');
        // A pair whose cells the void reused has no cards left at all: it was not taken back (`every` of nothing is true).
        const downNow = (key: string) => {
            const cards = run.board!.tiles.filter((tile) => tile.pairKey === key);
            return cards.length > 0 && cards.every((tile) => tile.state === 'hidden');
        };
        const stolen = (before.sleepingPairs ?? []).find((pair) => offBefore(pair.pairKey) && downNow(pair.pairKey));
        return stolen && (run.sleepingPairs ?? []).some((pair) => pair.pairKey === stolen.pairKey) ? `stolen Sleeper ${stolen.pairKey} still asleep` : null;
    },
    'a mask is never on both cards of a pair, and no face-up card wears one': (_before, run) => {
        const tiles = run.board?.tiles ?? [];
        const up = tiles.find((tile) => tile.mask != null && (tile.state === 'flipped' || tile.state === 'matched'));
        if (up) return `${up.id} is ${up.state} and masked`;
        const both = tiles.find((tile) => tile.mask != null && tiles.some((other) => other.id !== tile.id && other.pairKey === tile.pairKey && other.mask != null));
        if (both) return `pair ${both.pairKey} masked twice`;
        const false_ = tiles.find((tile) => tile.mask != null && tile.mask === tile.suit);
        return false_ ? `${false_.id} masked as its own element` : null;
    },
    'a Reprise costs no turn and comes once a floor': (before, run, action) => {
        if (action !== 'reprise') return null;
        if (!before || before.repriseUsedThisFloor) return 'a second Reprise on one floor';
        return run.turnsThisFloor === before.turnsThisFloor && run.repriseUsedThisFloor ? null : 'a Reprise cost a turn';
    },
    'a carve is set between turns for two links and no turn, and never outlives its floor': (before, run, action) => {
        if (action === 'carve') {
            if (!before?.board || before.board.flippedTileIds.length > 0) return 'carved with a card face up';
            if ((before.holdLinks ?? 0) - (run.holdLinks ?? 0) !== carveLinksFor(before)) return `links ${String(before.holdLinks)} -> ${String(run.holdLinks)}`;
            return run.turnsThisFloor === before.turnsThisFloor && run.stats.tries === before.stats.tries ? null : 'a carve cost a turn';
        }
        return action === 'descend' && run.carveDirection != null ? 'a carve outlived its floor' : null;
    },
    'the test Warden falls only to a release of twelve, and an empty board is dealt again': (before, run) => {
        if (!before || !run.board || !wardenTestHolds(run)) return null;
        if (run.status === 'levelComplete' && before.status === 'playing') return run.wardenFelled ? null : 'the test Warden cleared without a release of twelve';
        if (run.status === 'playing' && run.board.tiles.every((tile) => tile.state !== 'hidden')) return 'the test Warden left an empty board in play';
        return null;
    },
    'a floor clear selects the next arena; historical runs, and the clear before an act boss, offer doors': (before, run) => {
        if (run.status !== 'levelComplete' || before?.status === 'levelComplete' || !run.realmId) return null;
        // From rules 75 the clear before an act boss offers its three doors again (`boss-reward-rules.ts`).
        if (usesCampUpgrades(run) && !(before && offersBossDoors(before))) return run.nextRealm && !run.realmDoors?.length ? null : 'next arena missing or choices still offered';
        const doors = run.realmDoors ?? [];
        if (doors.length !== REALM_DOOR_COUNT) return `${doors.length} doors`;
        return doors.some((door) => door.realmId === run.realmId) ? null : `doors ${doors.map((door) => door.realmId).join(',')} miss ${run.realmId}`;
    },
    'smoke stays within its cap, and depth, resonance and charge are whole and never negative': (_b, run) => {
        if ((run.realmSmoke ?? 0) > 3) return `smoke ${run.realmSmoke}`;
        const whole = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value >= 0;
        if (!Object.values(run.realmAttunement ?? {}).every(whole)) return `attunement ${JSON.stringify(run.realmAttunement)}`;
        if (!Object.values(run.elementResonance ?? {}).every(whole)) return `resonance ${JSON.stringify(run.elementResonance)}`;
        const charged = run.board?.tiles.find((tile) => tile.empowered != null && tile.empowered !== true && !(whole(tile.empowered) && tile.empowered > 0));
        return charged ? `charge ${String(charged.empowered)} on ${charged.id}` : null;
    },
    'a reaction spends a primed streak of another element, and a miss breaks the streak': (before, run, action) => {
        // One resolved turn at a time: a Zone resolves several matches in one action.
        if (!before || action !== 'resolve' || before.board?.level !== run.board?.level) return null;
        const reacted = (run.elementReactionsThisFloor ?? 0) - (before.elementReactionsThisFloor ?? 0);
        if (reacted > 0) {
            const spent = runElementStreak(before);
            if (!isStreakPrimed(spent)) return `reaction on streak ${JSON.stringify(before.elementStreak)}`;
            if (run.elementStreak?.suit === spent!.suit) return `reaction kept the ${spent!.suit} streak`;
        }
        // The pop is the reaction's: on a realm floor a turn that takes more than its own pair reacted.
        // Rules 120: a pair the Gravedigger's Spade dug in the same action is the Spade's, not the reaction's.
        const pairsGone = (run.board?.matchedPairs ?? 0) - (before.board?.matchedPairs ?? 0) - spadeDugPairs(before, run);
        if (run.realmId && pairsGone > 1 && reacted <= 0) return `${pairsGone} pairs left the floor with no reaction`;
        if ((run.stats.mismatches ?? 0) > (before.stats.mismatches ?? 0) && run.elementStreak != null) {
            return `streak ${JSON.stringify(run.elementStreak)} survived a miss`;
        }
        return null;
    },
    'the chill a floor sends on freezes that many cards of the next, and is spent': (before, run, action) => {
        if (action !== 'descend' || !before?.realmChill || !run.board) return null;
        const frozen = run.board.tiles.filter((tile) => (tile.frost ?? 0) > 0).length;
        if (run.realmChill) return `chill ${run.realmChill} still carried`;
        return frozen === 0 || frozen >= 4 ? null : `${frozen} frozen against a chill of ${before.realmChill}`;
    },
    /*
     * Elemental alchemy (`element-alchemy-rules.ts`): a card is untouched by its own element and by
     * the one it puts out, so no card may newly take ice or snow as a frost or fire card, a fire as
     * a fire or water card, or vines as a grove or frost card.
     */
    'no card takes the mark of an element it answers': (before, run) => {
        if (!before?.board || !run.board) return null;
        const was = new Map(before.board.tiles.map((tile) => [tile.id, tile]));
        const wrong = run.board.tiles.filter((tile) => {
            const prior = was.get(tile.id);
            if (!prior || tile.state !== 'hidden') return false;
            const gained = (key: 'frost' | 'snowed' | 'fuse' | 'vined', element: TileSuit): boolean =>
                tile[key] != null && prior[key] == null && !elementWouldLand(tile, element);
            return gained('frost', 'bone') || gained('snowed', 'bone') || gained('fuse', 'ember') || gained('vined', 'moss');
        });
        return wrong.length === 0 ? null : `${wrong.map((tile) => `${tile.id} (${tile.suit})`).join(', ')} took an element it answers`;
    },
    'a confluence is two different realms': (_b, run) =>
        run.realmSecondaryId != null && run.realmSecondaryId === run.realmId ? `confluence of ${run.realmId} with itself` : null,
    'a floor is built in the realm of the door walked through': (before, run, action) => {
        if (action !== 'descend' || !before?.nextRealm || !run.board) return null;
        return run.realmId === before.nextRealm.realmId && run.realmSeverity === before.nextRealm.severity
            ? null
            : `walked into ${before.nextRealm.realmId}/${before.nextRealm.severity}, built in ${String(run.realmId)}/${String(run.realmSeverity)}`;
    },
    'a confluence door builds a floor in both its realms': (before, run, action) => {
        if (action !== 'descend' || !before?.nextRealm || !run.board) return null;
        return (before.nextRealm.confluence ?? null) === (run.realmSecondaryId ?? null)
            ? null
            : `walked into a confluence with ${String(before.nextRealm.confluence)}, built with ${String(run.realmSecondaryId)}`;
    },
    'the peak rung never falls within a floor': (before, run) => {
        if (!before?.board || !run.board || before.board.level !== run.board.level) return null;
        const order = ['none', 'clean', 'sharp', 'fever'];
        const was = order.indexOf(before.peakChainTierThisFloor ?? 'none');
        const is = order.indexOf(run.peakChainTierThisFloor ?? 'none');
        return is >= was ? null : `peak ${before.peakChainTierThisFloor} -> ${run.peakChainTierThisFloor}`;
    },
    ...BLOCK_SOAK_INVARIANTS
};

const checkAll = (before: RunState | null, after: RunState, action: string): string[] =>
    Object.entries(SOAK_INVARIANTS).flatMap(([name, check]) => {
        const problem = check(before, after, action);
        return problem ? [`${name}: ${problem}`] : [];
    });

/**
 * Rules 119 (`relic-pool-kindling.ts`): of the pairs a player knows, the one whose cards touch the most face-down cards of
 * their own element (corners count, as the pop walks them), the first of them on a tie. The Fuse Cord's opening match.
 */
export const fuseCordOpening = <P extends readonly [Tile, Tile]>(board: BoardState, pairs: readonly P[]): P => {
    const cols = Math.max(1, Math.floor(board.columns));
    const touching = ([a, b]: P): number => {
        const cells = [a, b].map((tile) => board.tiles.findIndex((cell) => cell.id === tile.id));
        return board.tiles.filter((tile, index) =>
            tile.state === 'hidden' && tile.pairKey !== a.pairKey && tile.suit != null && tile.suit === a.suit &&
            cells.some((cell) => cell >= 0 && Math.abs((cell % cols) - (index % cols)) <= 1 && Math.abs(Math.floor(cell / cols) - Math.floor(index / cols)) <= 1)
        ).length;
    };
    return pairs.reduce((best, pair) => (touching(pair) > touching(best) ? pair : best), pairs[0]!);
};

/** Rules 120 (`relic-pool-workshop.ts`): pairs the Gravedigger's Spade dug between `before` and `run` (0 without it); rules 126 (`relic-pool-harvest.ts`): with the harvest relics' reaps; rules 127 (`relic-pool-forge.ts`): with the forge relics' strikes. */
const DIGGING_RELICS: ReadonlySet<string> = new Set(['gravediggers_spade', ...HARVEST_RELIC_IDS, ...FORGE_RELIC_IDS]);
function spadeDugPairs(before: RunState, run: RunState): number {
    const last = lastRelicTriggerSeq(before);
    return (run.relicTriggers ?? []).filter((entry) => DIGGING_RELICS.has(entry.id) && entry.effect === 'pop' && entry.seq > last).reduce((sum, entry) => sum + entry.amount, 0);
}

// A player can only turn what the realm lets them: frozen and vined cards are passed over.
const hiddenReal = (run: RunState): Tile[] =>
    (run.board?.tiles ?? []).filter((tile) => tile.state === 'hidden' && !isSingletonUtilityPairKey(tile.pairKey) && !isTileFlipBlocked(tile));

export const soakRun = ({
    seed,
    player,
    playerName,
    maxFloors = 30,
    maxActions = 4000,
    campPreference,
    depth = 0,
    storeArm = 'normal',
    giftRelic,
    observe,
    rulesVersion,
    relicBans,
    startingKit,
    trial
}: {
    seed: number;
    player: SoakPlayer;
    playerName: string;
    maxFloors?: number;
    maxActions?: number;
    campPreference?: RunState['campPreference'];
    /** The Depths (`depth-rules.ts`): every rung up to this one in play. */
    depth?: number;
    /**
     * Which shelves the stops sell (the store ablation). Keep `playerName` the same across arms: it seeds the
     * player's dice, so the arms are paired seed by seed.
     */
    storeArm?: SoakStoreArm;
    /**
     * R7: a relic handed over free at the run's first stop, before the buyer shops (the relic-value report plays it
     * with the store off). Gold, the shelf and the dice are left as they were, so the run is paired with its twin.
     */
    giftRelic?: RelicId;
    /** Sees every action as it is taken, for an instrument measuring something the report does not count. */
    observe?: (before: RunState, next: RunState, action: string) => void;
    /** Plays an older rules version (a replay check after a bump); the current rules when unset. */
    rulesVersion?: number;
    /**
     * The ban list the run starts with (`relic-ban-rules.ts`), held to the rules by `createNewRun`. Unset: the player's
     * own (`SoakPlayer.bans`), or none. The player's dice are seeded by `playerName` alone, so a run with a list is paired with its twin.
     */
    relicBans?: readonly RelicId[];
    /**
     * The starting kit (`starting-kit-rules.ts`), held to the rules by `createNewRun`. Unset: the player's own (`SoakPlayer.kit`),
     * or none (null). The player's dice are seeded by `playerName` alone, so a kit run is paired with its plain twin.
     */
    startingKit?: StartingKitId | null;
    /**
     * A seeded trial or an authored challenge (`daily-seed.ts`, `authored-challenges.ts`): the run is the one `start` deals
     * for the seed (its kit, vows, Wild, Depth and mark, as the game deals them) in place of the player's own start. The report names it.
     */
    trial?: { readonly label: string; readonly start: (seed: number) => RunState };
}): SoakRunReport => {
    // Measurement only (`STOP_SHELF_EXPERIMENT`, `--shelf-draw=unseen-first`): a new run has been shown no shelf.
    resetStopShelfSeen();
    const rng = createMulberry32(hashStringToSeed(`soak:${seed}:${playerName}`));
    /*
     * The player's dice. One stream for the run for the players above; an informed player draws a fresh stream
     * every floor (and its memory another), so the arms of the store ablation fall back into step on each floor
     * instead of drifting apart from the first peek one arm bought.
     */
    let roll: () => number = rng;
    const pick = <T>(items: readonly T[]): T => items[pickRngIndex(roll, items.length)]!;
    const memory = player.memory ? new SoakMemory(player.memory) : null;
    const memoryReport: SoakMemoryReport | null = memory
        ? { rememberedTurns: 0, slips: 0, guessTurns: 0, guessMatches: 0, pairsGone: 0, unrememberedPairs: 0, unseenPairs: 0, pairsMatched: 0, unseenMatched: 0, peeks: 0, studyFixed: 0, studies: 0 }
        : null;
    const reseedFloor = (level: number): void => {
        if (!memory) return;
        roll = createMulberry32(hashStringToSeed(`soak-informed:${seed}:${playerName}:${level}`));
        memory.newFloor(createMulberry32(hashStringToSeed(`soak-memory:${seed}:${playerName}:${level}`)));
    };
    /** Pair keys the informed player remembered a half of when this turn began. */
    let rememberedAtTurnStart = new Set<string>();
    const violations: SoakViolation[] = [];
    // Profiles of every age (`run-signature-rules.ts`, rules 92): 0 to 11 finished runs, so the Gate deals every omen and both draws.
    const runsFinished = seed % 12;
    // The ban list (`relic-ban-rules.ts`): handed in, or the player's own random one; omitted when there is none, so the run is the one it was.
    const bans = relicBans ?? (player.bans ? soakRelicBans(seed, player.bans, rulesVersion ?? GAME_RULES_VERSION) : []);
    const banned = bans.length > 0 ? { relicBans: bans } : {};
    // The starting kit: handed in, or the player's own; omitted when there is none, so the run is the one it was.
    const kitId = startingKit !== undefined ? startingKit : player.kit === 'random' ? soakStartingKit(seed) : player.kit ?? null;
    const kitted = kitId ? { startingKit: kitId } : {};
    const waiting = player.waitOnMiss ? { waitOnMiss: true } : {};
    const created: RunState = player.wild
        ? createWildRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: seed, campPreference, depth, runsFinished, ...banned, ...kitted, ...waiting, ...(rulesVersion != null ? { runRulesVersionOverride: rulesVersion } : {}) })
        : createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: seed, campPreference, depth, runsFinished, ...banned, ...kitted, ...waiting, ...(rulesVersion != null ? { runRulesVersionOverride: rulesVersion } : {}) });
    // A trial or a challenge: its setup, as the game deals it, over the player's own start.
    const trialRun: RunState = trial ? { ...trial.start(seed), echoFeedbackEnabled: false } : created;
    let run: RunState = player.cashInPot != null ? { ...trialRun, comboCashIn: true } : trialRun;
    let step = 0;
    let turns = 0;
    let purchases = 0;
    let bombsUsed = 0;
    let sweepsUsed = 0;
    let inscriptionsUsed = 0;
    let cruciblesUsed = 0;
    let stormGlassesBroken = 0;
    let stillBellsRung = 0;
    let holdsReleased = 0;
    let holdPairsPopped = 0;
    let largestRelease = 0;
    let bossDoorsTaken = 0;
    let wardenTests = 0;
    let wardensFelled = 0;
    let wardenDealsAgain = 0;
    let carves = 0;
    let carvesSpent = 0;
    let masksDealt = 0;
    let masksDropped = 0;
    let sleepersWoken = 0;
    let sleepersKeptDown = 0;
    let spiralFloors = 0;
    let spiralRings = 0;
    let learnedRules = 0;
    let dreadBuys = 0;
    let keeperFloors = 0;
    let keeperSwaps = 0;
    let flurryGrabs = 0;
    let growingRelics = 0;
    let peakRelicMultiplier = 1;
    let cartographerFloors = 0;
    let cartographerTurns = 0;
    let reprises = 0;
    let firstEvolutionFloor: number | null = null;
    let goldEarned = 0;
    let comboGoldPaid = 0;
    let missesGranted = 0;
    let relicsBought = 0;
    let focusesForged = 0;
    let essenceFound = 0;
    let voidSpews = 0;
    let colossiRaised = 0;
    let colossusHits = 0;
    let colossiFelled = 0;
    let colossusSplits = 0;
    let turncoatFloors = 0;
    let wandererFloors = 0;
    let foldFloors = 0;
    let layerFloors = 0;
    let layerCardsRisen = 0;
    let wandererSteps = 0;
    let turncoatTurns = 0;
    let hourglassFloors = 0;
    let hourglassesCaught = 0;
    let hourglassesSpent = 0;
    let wildMatches = 0;
    let heatPerkTurns = 0;
    let zones = 0;
    let cashIns = 0;
    let potsLost = 0;
    let zonePairs = 0;
    let floorsCleared = 0;
    let realmWeather = 0;
    let realmReactions = 0;
    let realmDoused = 0;
    let realmBurnouts = 0;
    let realmVinesCut = 0;
    let realmFrozen = 0;
    let realmBacklashes = 0;
    let realmTips = 0;
    let elementCasts = 0;
    let elementEmpowered = 0;
    let elementNeutralized = 0;
    let elementReactions = 0;
    let elementBurstPairs = 0;
    let elementResonancePeak = 0;
    let elementChargePeak = 0;
    let realmDepthPeak = 0;
    let realmDoors = 0;
    let realmPeaks = 0;
    let realmConfluences = 0;
    let realmAttunements = 0;
    let realmSmokeFloors = 0;
    let realmChillFloors = 0;
    // The store ledger (R14, ST-1, R11): none of it draws a die, so the players above play as they always did.
    const relicLedger: Partial<Record<RelicId, SoakRelicRecord>> = {};
    const ledgerOf = (id: RelicId): SoakRelicRecord =>
        (relicLedger[id] ??= { offered: 0, affordable: 0, bought: 0, boughtAtStops: 0, over: {}, boughtFloor: null, firstTriggerFloor: null, triggers: 0, heldAtEnd: false, paybackFloor: null, gifted: false, won: 0, spent: 0, lost: 0 });
    /** Deep Pockets' payback (`slot`): the bank has stood above the cap it would have without the relic. */
    let pocketSlotFilled = false;
    /** R9: whether this action is one on which a held relic paid (`soakPaybackKind`). Logged triggers are read in `act`. */
    const paidOn = (id: RelicId, before: RunState, next: RunState, action: string): boolean => {
        switch (soakPaybackKind(id, next.runRulesVersion)) {
            case 'slot': {
                const rank = relicRank(next, id);
                const left = missesLeft(next);
                if (rank <= 0 || left == null) return false;
                // Filled on this floor: a bank carried in full refills it on the floor's first action.
                if (before.board?.level !== next.board?.level) pocketSlotFilled = false;
                if (left > missBankCap(next) - rank) pocketSlotFilled = true;
                const paid = before.board?.level === next.board?.level && left < (missesLeft(before) ?? 0);
                return pocketSlotFilled && paid && left < rank;
            }
            case 'study': {
                if (action !== 'study' || !next.board) return false;
                const without = { ...before, relics: (before.relics ?? []).filter((held) => held !== id) };
                return getMemorizeDurationForRun(before, next.board.level) > getMemorizeDurationForRun(without, next.board.level);
            }
            case 'gold':
                if (id === 'gilded_chain') return action === 'resolve' && gildedChainGold(next) > 0 && comboMissesEarned(before.stats.currentStreak, next.stats.currentStreak) > 0;
                if (next.status !== 'levelComplete' || before.status === 'levelComplete') return false;
                // Rules 111 (`scarce-gold-rules.ts`): every stop pays interest; the Coin's own is a clear's off the stop.
                return scarceGold(next) ? !isStoreStopFloor(next.board?.level) && runNonNegativeInteger(next.lastLevelResult?.stopInterest) > 0 : isStoreStopFloor(next.board?.level) && interestFor(before) > 0;
            case 'score':
                return action === 'resolve' && relicScoreFactors(next).some((factor) => factor.id === id && factor.factor > 1);
            default:
                return false;
        }
    };
    for (const id of RELIC_IDS) ledgerOf(id);
    // ST-1: every rise in the purse, by where it came from. Reads only the runs, so no die moves.
    const goldBySource: Record<SoakGoldSource, number> = { combo: 0, comboClear: 0, clear: 0, interest: 0, board: 0 };
    const sortGold = (before: RunState, next: RunState, rungGold: number): void => {
        const gained = runGold(next) - runGold(before);
        if (gained <= 0) return;
        const take = (source: SoakGoldSource, amount: number, left: number): number => {
            const taken = Math.max(0, Math.min(left, amount));
            goldBySource[source] += taken;
            return left - taken;
        };
        let left = take('combo', rungGold, gained);
        if (next.status === 'levelComplete' && before.status !== 'levelComplete') {
            const result = next.lastLevelResult;
            // The stop's interest as the clear recorded it (rules 111); before, the Interest Coin's, read off the run.
            left = take('interest', result?.stopInterest ?? (isStoreStopFloor(next.board?.level) ? interestFor(before) : 0), left);
            const comboClear = runNonNegativeInteger(result?.comboClearGold);
            left = take('comboClear', comboClear, left);
            left = take('clear', runNonNegativeInteger(result?.goldEarned) - comboClear, left);
        }
        take('board', left, left);
    };
    const stops: SoakStopRecord[] = [];
    let fourthRelicStop: number | null = null;
    const lastStopBought = new Map<RelicId, number>();
    let evolutionsOffered = 0;
    const stopTally = emptyStopChoiceTally();
    const floorStarts: SoakRunReport['floorStarts'] = [];
    let missesPaidThisFloor = 0;
    let triggerSeq = lastRelicTriggerSeq(run);
    const pairsDealt = (board: BoardState | null | undefined): number =>
        new Set((board?.tiles ?? []).filter((tile) => tile.state !== 'removed' && !isSingletonUtilityPairKey(tile.pairKey)).map((tile) => tile.pairKey)).size;
    const openFloor = (state: RunState): void => {
        floorStarts.push({ floor: state.board?.level ?? 0, bank: missesLeft(state), cap: missBankCap(state), pairs: pairsDealt(state.board) });
        missesPaidThisFloor = 0;
    };
    const rankedOffersBought: [number, number, number] = [0, 0, 0];
    const rankedOffersShown: [number, number, number] = [0, 0, 0];
    const rankedOffersAffordable: [number, number, number] = [0, 0, 0];
    const recordPurchase = (before: RunState, id: StoreItemId, gifted = false): void => {
        if (!isRelicId(id)) return;
        if (!gifted && isRankedOffer(before, id) && !hasRelic(before, id)) rankedOffersBought[offerRank(before, id) - 1] += 1;
        const record = ledgerOf(id);
        record.bought += 1;
        record.boughtFloor ??= before.board?.level ?? 0;
        if (gifted) record.gifted = true;
        const stop = stops[stops.length - 1];
        if (stop && !stop.bought.includes(id)) {
            stop.bought.push(id);
            stop.passed = stop.passed.filter((other) => other !== id);
        }
        if (lastStopBought.get(id) === stops.length) return;
        // What it was taken over is read once a stop: the first purchase there was the choice.
        lastStopBought.set(id, stops.length);
        record.boughtAtStops += 1;
        for (const row of storeOffer(before)) if (row.id !== id && row.blocked === null && isRelicId(row.id) && armSells(storeArm, row, before)) record.over[row.id] = (record.over[row.id] ?? 0) + 1;
    };
    const fresh = (now: readonly string[] | undefined, was: readonly string[] | undefined): string[] => {
        const before = new Set(was ?? []);
        return (now ?? []).filter((id) => !before.has(id));
    };
    /** What the informed player saw in this action, and what left the board. */
    const observeMemory = (before: RunState, next: RunState, action: string): void => {
        const board = next.board;
        if (!memory || !memoryReport || !board) return;
        if (action === 'study') {
            const ms = runNonNegativeInteger(before.timerState?.memorizeRemainingMs) || getMemorizeDurationForRun(before, board.level);
            memory.study(board, ms);
            memoryReport.studies += 1;
            memoryReport.studyFixed += memory.size;
        }
        if (action === 'study') memory.see(board, next.lanternLitTileIds ?? []); // Rules 114: what still glows as play starts (the Spyglass's pair) is the last thing seen, not pushed out by the study.
        const sameFloor = before.board?.level === board.level;
        memory.see(board, fresh(board.flippedTileIds, sameFloor ? before.board?.flippedTileIds : []));
        memory.see(board, fresh(next.peekRevealedTileIds, sameFloor ? before.peekRevealedTileIds : []));
        memory.see(board, fresh(next.lanternLitTileIds, sameFloor ? before.lanternLitTileIds : []));
        memory.see(board, fresh(next.realmLitTileIds, sameFloor ? before.realmLitTileIds : []));
        memory.see(board, chalkMarkedTileIds(next)); // Rules 114: the Chalk Mark's card shows its face for the floor, so every action sees it again.
        if (action === 'resolve') memory.tick();
        if (!sameFloor || action === 'study' || !before.board) return;
        const goneBefore = new Set(before.board.tiles.filter(isGone).map((tile) => tile.pairKey));
        const newlyGone = new Set(board.tiles.filter((tile) => isGone(tile) && !goneBefore.has(tile.pairKey) && !isSingletonUtilityPairKey(tile.pairKey)).map((tile) => tile.pairKey));
        for (const key of newlyGone) {
            memoryReport.pairsGone += 1;
            if (!rememberedAtTurnStart.has(key)) memoryReport.unrememberedPairs += 1;
            const unseen = board.tiles.some((tile) => tile.pairKey === key && !memory.seen.has(tile.id));
            if (unseen) memoryReport.unseenPairs += 1;
            if (action === 'resolve') {
                memoryReport.pairsMatched += 1;
                if (unseen) memoryReport.unseenMatched += 1;
            }
        }
    };
    openFloor(run);
    reseedFloor(run.board?.level ?? 0);

    const act = (action: string, next: RunState): void => {
        step += 1;
        if (stopChoice(run) && action.startsWith('buy:')) {
            const id = action.slice(4);
            if (id === run.stopReturned) stopTally.returnedBought += 1;
            const row = storeOffer(run).find((candidate) => candidate.id === id);
            if (row?.worksWith) stopTally.worksWithBought += 1;
            if (row && isHeldRankRow(run, row)) {
                stopTally.heldRankBuys += 1;
                stopTally.heldRankGold += row.price;
                if (id === 'deep_pockets') stopTally.heldRankDeepPockets += 1;
            }
        }
        if (next.board && next.board.level !== run.board?.level) {
            openFloor(next);
            reseedFloor(next.board.level);
        } else missesPaidThisFloor += Math.max(0, (missesLeft(run) ?? 0) - (missesLeft(next) ?? 0));
        for (const trigger of relicTriggersSince(next, triggerSeq)) {
            const record = ledgerOf(trigger.id);
            // A gamble's loss (rules 112) is what it cost, not what it paid: counted apart, and never its payback.
            if (trigger.effect === 'loss') {
                record.lost += trigger.amount;
                continue;
            }
            // A gamble's win (`RelicDesign.downside`): the Purse's lives won, of them the ones a miss spent; Hot Streak's gold (rules 114).
            if (relicDesign(trigger.id, next.runRulesVersion)?.downside === 'gamble') {
                if (trigger.effect === 'free_miss') record.spent += trigger.amount;
                else record.won += trigger.amount;
            }
            record.triggers += 1;
            record.firstTriggerFloor ??= trigger.floor;
            if (record.boughtFloor != null) record.paybackFloor ??= trigger.floor;
            if (memory && next.board && (trigger.effect === 'reveal' || trigger.effect === 'light') && trigger.tileIds) memory.see(next.board, trigger.tileIds);
        }
        triggerSeq = lastRelicTriggerSeq(next);
        for (const id of heldRelicIds(next)) {
            const record = ledgerOf(id);
            if (record.boughtFloor != null && record.paybackFloor == null && paidOn(id, run, next, action)) record.paybackFloor = next.board?.level ?? run.board?.level ?? 0;
        }
        observeMemory(run, next, action);
        if (action === 'descend') masksDealt += (next.board?.tiles ?? []).filter((tile) => tile.mask != null).length;
        if (next.status === 'levelComplete' && run.status !== 'levelComplete' && next.spiralSurvived) spiralFloors += 1;
        if (next.board?.level === run.board?.level) spiralRings += Math.max(0, runNonNegativeInteger(next.spiralRingsSealedThisFloor) - runNonNegativeInteger(run.spiralRingsSealedThisFloor));
        if (next.board?.level === run.board?.level) {
            sleepersWoken += Math.max(0, runNonNegativeInteger(next.sleepersWokenThisFloor) - runNonNegativeInteger(run.sleepersWokenThisFloor));
            sleepersKeptDown += Math.max(0, runNonNegativeInteger(next.sleepersKeptDownThisFloor) - runNonNegativeInteger(run.sleepersKeptDownThisFloor));
        }
        if (action === 'descend' && isKeeperFloor(next.board)) keeperFloors += 1;
        if (action === 'descend' && next.learnedRule) learnedRules += 1;
        if (action === 'descend' && next.dreadBought) dreadBuys += next.dreadBought.sleeper + next.dreadBought.mask + next.dreadBought.wanderer;
        if (action === 'descend' && isCartographerFloor(next.board)) cartographerFloors += 1;
        if (next.board?.level === run.board?.level && runNonNegativeInteger(next.cartographerTurnsThisFloor) > runNonNegativeInteger(run.cartographerTurnsThisFloor)) cartographerTurns += 1;
        if (next.board?.level === run.board?.level && runNonNegativeInteger(next.keeperSwapsThisFloor) > runNonNegativeInteger(run.keeperSwapsThisFloor)) keeperSwaps += 1;
        if (next.board?.level === run.board?.level && runNonNegativeInteger(next.masksDroppedThisFloor) > runNonNegativeInteger(run.masksDroppedThisFloor)) masksDropped += 1;
        if (runNonNegativeInteger(next.carvesSpentThisFloor) > runNonNegativeInteger(run.carvesSpentThisFloor) && next.board?.level === run.board?.level) carvesSpent += 1;
        observe?.(run, next, action);
        for (const invariant of checkAll(run, next, action)) {
            violations.push({ seed, player: playerName, floor: run.board?.level ?? 0, step, action, invariant });
        }
        goldEarned += Math.max(0, runGold(next) - runGold(run));
        const rungGold = Math.max(0, runNonNegativeInteger(next.comboRungGold) - runNonNegativeInteger(run.comboRungGold));
        comboGoldPaid += rungGold;
        sortGold(run, next, rungGold);
        missesGranted += Math.max(0, (missesLeft(next) ?? 0) - (missesLeft(run) ?? 0));
        relicsBought += Math.max(0, (next.relics ?? []).length - (run.relics ?? []).length);
        focusesForged += TILE_SUITS.reduce((sum, suit) => sum + Math.max(0, focusOf(next, suit) - focusOf(run, suit)), 0);
        essenceFound += TILE_SUITS.reduce((sum, suit) => sum + Math.max(0, essenceOf(next.elementalEssence, suit) - essenceOf(run.elementalEssence, suit)), 0);
        voidSpews += Math.max(0, (next.voidSpewsThisFloor ?? 0) - (run.voidSpewsThisFloor ?? 0));
        if (next.board?.colossus && next.board.level !== run.board?.level) colossiRaised += 1;
        colossusHits += Math.max(0, (next.colossusHitsThisFloor ?? 0) - (run.colossusHitsThisFloor ?? 0));
        colossiFelled += Math.max(0, (next.colossiFelledThisRun ?? 0) - (run.colossiFelledThisRun ?? 0));
        colossusSplits += Math.max(0, (next.colossusSplitsThisFloor ?? 0) - (run.colossusSplitsThisFloor ?? 0));
        if (next.board && next.board.level !== run.board?.level) {
            if (next.board.tiles.some((tile) => tile.turncoat != null)) turncoatFloors += 1;
            if (next.board.tiles.some((tile) => tile.wanderer)) wandererFloors += 1;
            if (next.board.fold) foldFloors += 1;
            if (next.board.beneath?.some(Boolean)) layerFloors += 1;
            if (next.board.tiles.some((tile) => tile.hourglass != null)) hourglassFloors += 1;
        }
        turncoatTurns += Math.max(0, (next.turncoatTurnsThisFloor ?? 0) - (run.turncoatTurnsThisFloor ?? 0));
        peakRelicMultiplier = Math.max(peakRelicMultiplier, relicScoreMultiplier(next));
        if (next.board?.level === run.board?.level) flurryGrabs += Math.max(0, (next.flurryGrabsThisFloor ?? 0) - (run.flurryGrabsThisFloor ?? 0));
        if (firstEvolutionFloor === null && (next.evolutions ?? []).length > 0) firstEvolutionFloor = next.board?.level ?? null;
        if (next.board?.level === run.board?.level) layerCardsRisen += Math.max(0, (next.layerCardsRisenThisFloor ?? 0) - (run.layerCardsRisenThisFloor ?? 0));
        if (next.board?.level === run.board?.level) wandererSteps += Math.max(0, (next.wandererStepsThisFloor ?? 0) - (run.wandererStepsThisFloor ?? 0));
        hourglassesCaught += Math.max(0, (next.hourglassesCaughtThisRun ?? 0) - (run.hourglassesCaughtThisRun ?? 0));
        hourglassesSpent += Math.max(0, (next.hourglassesSpentThisFloor ?? 0) - (run.hourglassesSpentThisFloor ?? 0));
        wildMatches += Math.max(0, (run.wildMatchesRemaining ?? 0) - (next.wildMatchesRemaining ?? 0));
        heatPerkTurns += Math.max(0, (next.heatPerkTurnsThisFloor ?? 0) - (run.heatPerkTurnsThisFloor ?? 0));
        zones += Math.max(0, (next.zonesThisRun ?? 0) - (run.zonesThisRun ?? 0));
        cashIns += Math.max(0, (next.comboCashIns ?? 0) - (run.comboCashIns ?? 0));
        potsLost += Math.max(0, (next.comboPotsLost ?? 0) - (run.comboPotsLost ?? 0));
        zonePairs += Math.max(0, (next.zonePairsThisRun ?? 0) - (run.zonePairsThisRun ?? 0));
        // Per-floor realm counters reset on the stairs; a rise within a floor is what happened.
        if (next.board?.level === run.board?.level) {
            realmWeather += Math.max(0, (next.realmWeatherThisFloor ?? 0) - (run.realmWeatherThisFloor ?? 0));
            realmReactions += Math.max(0, (next.realmReactionsThisFloor ?? 0) - (run.realmReactionsThisFloor ?? 0));
            realmDoused += Math.max(0, (next.realmDousedThisFloor ?? 0) - (run.realmDousedThisFloor ?? 0));
            realmBurnouts += Math.max(0, (next.realmBurnoutsThisFloor ?? 0) - (run.realmBurnoutsThisFloor ?? 0));
            realmVinesCut += Math.max(0, (next.realmVinesCutThisFloor ?? 0) - (run.realmVinesCutThisFloor ?? 0));
            realmFrozen += Math.max(0, (next.realmFrozenThisFloor ?? 0) - (run.realmFrozenThisFloor ?? 0));
            realmBacklashes += Math.max(0, (next.realmBacklashesThisFloor ?? 0) - (run.realmBacklashesThisFloor ?? 0));
            realmTips += Math.max(0, (next.realmTipsThisFloor ?? 0) - (run.realmTipsThisFloor ?? 0));
            elementCasts += Math.max(0, (next.elementCastsThisFloor ?? 0) - (run.elementCastsThisFloor ?? 0));
            elementEmpowered += Math.max(0, (next.elementEmpoweredThisFloor ?? 0) - (run.elementEmpoweredThisFloor ?? 0));
            elementNeutralized += Math.max(0, (next.elementNeutralizedThisFloor ?? 0) - (run.elementNeutralizedThisFloor ?? 0));
            realmPeaks += Math.max(0, (next.realmPeaksThisFloor ?? 0) - (run.realmPeaksThisFloor ?? 0));
            const reactedNow = Math.max(0, (next.elementReactionsThisFloor ?? 0) - (run.elementReactionsThisFloor ?? 0));
            elementReactions += reactedNow;
            if (reactedNow > 0 && action === 'resolve') elementBurstPairs += Math.max(0, (next.board?.matchedPairs ?? 0) - (run.board?.matchedPairs ?? 0) - 1);
        } else {
            if (next.realmSecondaryId) realmConfluences += 1;
            if ((next.realmSmoke ?? 0) > 0) realmSmokeFloors += 1;
            if ((run.realmChill ?? 0) > 0) realmChillFloors += 1;
        }
        realmAttunements += Math.max(
            0,
            Object.values(next.realmAttunement ?? {}).reduce((sum, level) => sum + (level ?? 0), 0) -
                Object.values(run.realmAttunement ?? {}).reduce((sum, level) => sum + (level ?? 0), 0)
        );
        elementResonancePeak = Math.max(elementResonancePeak, ...Object.values(next.elementResonance ?? {}).map((stacks) => stacks ?? 0));
        elementChargePeak = Math.max(elementChargePeak, ...(next.board?.tiles ?? []).map((tile) => tileCharge(tile)));
        realmDepthPeak = Math.max(realmDepthPeak, ...Object.values(next.realmAttunement ?? {}).map((level) => level ?? 0));
        run = next;
    };

    /** The informed player's first card: half of a pair it remembers, else a card it does not know. */
    const informedFirst = (board: BoardState, pool: readonly Tile[], wanted: readonly Tile[]): Tile => {
        const wantedIds = new Set(wanted.map((tile) => tile.id));
        // Rules 117: holding the Scout's Cord, it scouts while the Cord forgives (no pair gone yet), leaving known pairs for later.
        // Rules 118: with the Lodestone armed by a miss, it opens on a card it does not know, so the light shows a partner it needs.
        // Rules 120: on a match-rule floor with the Almanac's lights left, it opens on a card it does not know, so the light
        // shows a partner it needs. Not on Sequences, where a card opened out of its order cannot be claimed (measured: there
        // it cost misses, 61 to 91 in 60 runs of the average player).
        const almanacScouting = poolRelicLive(run, 'almanac') && almanacOpen(run) && board.matchRule !== 'sequences';
        // Rules 123 (built as 121): holding the Pendulum, it opens on a card it does not know when the card falls on the beat, so the light
        // shows a partner it needs.
        const pendulumScouting = poolRelicLive(run, 'pendulum') && pendulumOnBeat(run);
        const scouting = ((poolRelicLive(run, 'scouts_cord') && scoutsCordOpen(run)) || (poolRelicLive(run, 'lodestone') && lodestoneArmed(run)) || almanacScouting || pendulumScouting) && pool.some((tile) => !memory!.holds(board, tile.id));
        const pairs = scouting ? [] : memory!.knownPairs(board, pool);
        if (pairs.length > 0) {
            // Rules 119: holding the Fuse Cord, it opens the floor on the known pair sitting in the biggest clump of its element.
            if (pairs.length > 1 && poolRelicLive(run, 'fuse_cord') && fuseCordFirstMatch(run)) return fuseCordOpening(board, pairs)[0];
            // Rules 120: holding the Gravedigger's Spade with a dig left, it takes next a known pair of the element it just matched.
            if (pairs.length > 1 && poolRelicLive(run, 'gravediggers_spade') && gravediggersSpadeOpen(run)) {
                const suit = spadeRowSuit(run);
                const sameElement = suit == null ? [] : pairs.filter(([a]) => a.suit === suit);
                if (sameElement.length > 0) return pick(sameElement)[0];
            }
            // Rules 125: holding the Kinship Knot with its tie left this floor, it takes next a known pair of the element it just matched.
            if (pairs.length > 1 && poolRelicLive(run, 'kinship_knot') && kinshipKnotOpen(run)) {
                const suit = kinshipKnotRowSuit(run);
                const sameElement = suit == null ? [] : pairs.filter(([a]) => a.suit === suit);
                if (sameElement.length > 0) return pick(sameElement)[0];
            }
            // Rules 125: holding the Surveyor's Chain, it takes the known pair whose lights would show the most cards it does not know.
            if (pairs.length > 1 && poolRelicLive(run, 'surveyors_chain')) {
                const cell = (tile: Tile): number => board.tiles.findIndex((other) => other.id === tile.id);
                const unseen = (pair: readonly [Tile, Tile]): number => surveyorsChainLights(board, [cell(pair[0]), cell(pair[1])], surveyorsChainTurned(run)).filter((id) => !memory!.holds(board, id)).length;
                const best = pairs.reduce((top, pair) => (unseen(pair) > unseen(top) ? pair : top), pairs[0]!);
                if (unseen(best) > 0) return best[0];
            }
            // Rules 126: holding the Sickle with a reap left, it takes next a known pair whose two cards lie in one row or column.
            if (pairs.length > 1 && poolRelicLive(run, 'sickle') && harvestOpen(run, 'sickle')) {
                const cell = (tile: Tile): number => board.tiles.findIndex((other) => other.id === tile.id);
                const inLine = pairs.filter(([a, b]) => cellsInLine(board.columns, cell(a), cell(b)));
                if (inLine.length > 0) return pick(inLine)[0];
            }
            // Rules 126: holding the Gleaner's Basket with a reap left, it takes next a known pair neither of whose cards it has turned since the study.
            if (pairs.length > 1 && poolRelicLive(run, 'gleaners_basket') && harvestOpen(run, 'gleaners_basket')) {
                const turned = new Set(harvestTurned(run, 'gleaners_basket'));
                const fresh = pairs.filter(([a, b]) => !turned.has(a.id) && !turned.has(b.id));
                if (fresh.length > 0) return pick(fresh)[0];
            }
            const preferred = pairs.filter(([a, b]) => wantedIds.has(a.id) || wantedIds.has(b.id));
            return pick(preferred.length > 0 ? preferred : pairs)[0];
        }
        const unknown = pool.filter((tile) => !memory!.holds(board, tile.id));
        const unknownWanted = unknown.filter((tile) => wantedIds.has(tile.id));
        return pick(unknownWanted.length > 0 ? unknownWanted : unknown.length > 0 ? unknown : pool);
    };
    /** Its second: the partner it remembers (but for a slip), else a guess among the cards it does not know. */
    const informedSecond = (board: BoardState, first: Tile, rest: readonly Tile[], byElement: boolean): Tile | undefined => {
        const report = memoryReport!;
        const known = rest.find((tile) => tile.pairKey === first.pairKey && memory!.holds(board, tile.id))
            ?? (byElement ? rest.find((tile) => tile.pairKey !== first.pairKey && tile.suit === first.suit && isElementPairable(board, tile) && memory!.holds(board, tile.id)) : undefined);
        if (known) {
            const wrong = rest.filter((tile) => tile.id !== known.id && tile.pairKey !== first.pairKey);
            if (wrong.length > 0 && roll() < player.memory!.slip) {
                report.slips += 1;
                return pick(wrong);
            }
            report.rememberedTurns += 1;
            return known;
        }
        const unknown = rest.filter((tile) => !memory!.holds(board, tile.id));
        // Rules 118: holding the Plumb Line with a free miss left, it guesses along the first card's row or column.
        const firstCell = board.tiles.findIndex((tile) => tile.id === first.id);
        const lined = poolRelicLive(run, 'plumb_line') && plumbLineOpen(run) ? unknown.filter((tile) => shareRowOrColumn(board, firstCell, board.tiles.findIndex((cell) => cell.id === tile.id))) : [];
        const guess = lined.length > 0 ? pick(lined) : unknown.length > 0 ? pick(unknown) : rest.length > 0 ? pick(rest) : undefined;
        report.guessTurns += 1;
        if (guess && guess.pairKey === first.pairKey) report.guessMatches += 1;
        return guess;
    };

    act('study', studyWithFlurry(run, roll, player.missRate));
    while (step < maxActions && violations.length === 0) {
        if (run.status === 'gameOver') {
            if (run.board && wardenTestHolds(run)) {
                wardenTests += 1;
                wardenDealsAgain += run.wardenDealsAgainThisFloor ?? 0;
            }
            break;
        }
        if (run.status === 'levelComplete') {
            floorsCleared += 1;
            if (run.board && wardenTestHolds(run)) {
                wardenTests += 1;
                if (run.wardenFelled) wardensFelled += 1;
                wardenDealsAgain += run.wardenDealsAgainThisFloor ?? 0;
            }
            if (floorsCleared >= maxFloors) break;
            if (isStoreStopFloor(run.lastLevelResult?.level)) {
                // The stop as the run found it (ST-1, R14): gold against the shelf, and what was there.
                const shelf = storeOffer(run);
                const relicRows = shelf.filter((row) => isRelicId(row.id) && row.blocked !== 'owned' && row.blocked !== 'max_rank');
                // Measurement only (`--shelf-draw=unseen-first`): the player has now been shown this shelf.
                noteStopShelfSeen(stopShelfRelics(run));
                for (const row of relicRows) {
                    const record = ledgerOf(row.id as RelicId);
                    record.offered += 1;
                    if (row.blocked === null) record.affordable += 1;
                    // Rules 116: a ranked offer, by its rank.
                    if (isRankedOffer(run, row.id) && !hasRelic(run, row.id as RelicId)) {
                        rankedOffersShown[offerRank(run, row.id as RelicId) - 1] += 1;
                        if (row.blocked === null) rankedOffersAffordable[offerRank(run, row.id as RelicId) - 1] += 1;
                    }
                }
                const sold = shelf.filter((row) => row.blocked === null && armSells(storeArm, row, run));
                stops.push({
                    index: stops.length,
                    floor: run.lastLevelResult?.level ?? run.board?.level ?? 0,
                    clearsAtStop: floorsCleared,
                    gold: runGold(run),
                    medianRelicPrice: median(relicRows.map((row) => row.price)),
                    relicPrices: relicRows.map((row) => row.price),
                    medianPrice: median(shelf.map((row) => row.price)),
                    affordableRelics: sold.filter((row) => isRelicId(row.id)).length,
                    helpfulAffordable: sold.filter((row) => rowHelpsSurvive(row, run.runRulesVersion)).length,
                    bank: missesLeft(run),
                    cap: missBankCap(run),
                    act: soakActOf(run.lastLevelResult?.level ?? run.board?.level ?? 1, run.runRulesVersion),
                    shelf: relicRows.map((row) => row.id as RelicId),
                    bought: [],
                    passed: sold.filter((row) => isRelicId(row.id)).map((row) => row.id as RelicId)
                });
                // The run's first stop that may shelve it (`relicShelvedAt`: from rules 110 the Frenzy Dial waits for the Flurry).
                const giftFloor = run.lastLevelResult?.level ?? run.board?.level ?? 0;
                // From rules 112 the Gambler's Purse waits for a stop on a streak (`streakRelicOffered`); from rules 114 so does a
                // pool gamble, and a pool relic is given only once its rules shelve it (`poolRelicShelved`).
                if (giftRelic && !ledgerOf(giftRelic).gifted && !hasRelic(run, giftRelic) && relicShelvedAt(giftRelic, giftFloor, run.runRulesVersion) && streakRelicOffered(giftRelic, run.runRulesVersion, clearedOnStreak(run)) && poolRelicShelved(giftRelic, run.runRulesVersion, clearedOnStreak(run))) {
                    // R7: the gift, through the store's own purchase, with the purse and the shelf put back.
                    // Rules 116: a ranked relic is given at rank 1, whatever this shelf offers it at, so R7 compares one strength.
                    const stocked = { ...run, gold: runGold(run) + 999, storeStock: [...(run.storeStock ?? []), giftRelic], ...(isRankedOffer(run, giftRelic) ? { stopOfferRanks: { ...run.stopOfferRanks, [giftRelic]: 1 } } : {}) };
                    const given = buyStoreItem(stocked, giftRelic);
                    if (given) {
                        recordPurchase(run, giftRelic, true);
                        act(`gift:${giftRelic}`, { ...given, gold: run.gold, storeStock: run.storeStock });
                    }
                }
                const relicsSold = shelfArm(storeArm) === 'normal' || shelfArm(storeArm) === 'relics';
                // Rules 113 (`stop-choice-rules.ts`): reroll, sell and set aside, by the planned buyer's fixed rules or the
                // shopper's own die (never the player's), and only where relics are sold. The R7/R14 buyers measure relics, not this.
                const choosing = stopChoice(run) && relicsSold && soakArmChooses(storeArm) && (player.buyer === 'planned' || player.buyer === undefined);
                const choicesBefore = stopTally.rerolls + stopTally.sells + stopTally.setAsides;
                const [rerollsBefore, sellsBefore, asidesBefore] = [stopTally.rerolls, stopTally.sells, stopTally.setAsides];
                const stopRoll = createMulberry32(hashStringToSeed(`soak-stop:${seed}:${playerName}:${stops.length}`));
                if (stopChoice(run)) {
                    stopTally.stops += 1;
                    if (run.stopReturned) stopTally.returned += 1;
                    if (heldRelicIds(run).length > 0) stopTally.stopsHolding += 1;
                    if (heldRelicIds(run).length > 0 && storeOffer(run).some((row) => row.worksWith)) stopTally.worksWithOffered += 1;
                }
                const reroll = (): boolean => {
                    const price = rerollPrice(run);
                    const next = rerollStopShelf(run);
                    if (!next) return false;
                    stopTally.rerolls += 1;
                    stopTally.rerollGold += price;
                    act('reroll', next);
                    noteStopShelfSeen(stopShelfRelics(next));
                    return true;
                };
                const sell = (id: RelicId): void => {
                    const next = sellRelic(run, id);
                    if (!next) return;
                    stopTally.sells += 1;
                    stopTally.sellGold += relicSellValue(run, id);
                    act(`sell:${id}`, next);
                };
                const setAside = (id: RelicId): void => {
                    const next = setAsideRelic(run, id);
                    if (!next || next.stopSetAside !== id) return;
                    stopTally.setAsides += 1;
                    act(`setaside:${id}`, next);
                };
                if (choosing && player.evolve) {
                    // The evolution chaser (ST-6): an ingredient it lacks on the shelf is set aside when it cannot pay for it; a shelf
                    // with none it lacks is rerolled, twice at most, while the gold would still buy one after the reroll.
                    for (let tries = 0; tries < 2; tries += 1) {
                        const lacking = evolverWants(run).filter((id) => !hasRelic(run, id));
                        if (lacking.length === 0 || relicSlotsFull(run)) break;
                        const shown = storeOffer(run).filter((row): row is StoreOfferRow & { id: RelicId } => isRelicId(row.id) && lacking.includes(row.id) && evolverTakesOffer(run, row.id));
                        if (shown.length > 0) {
                            const later = shown.find((row) => row.price > runGold(run) && canSetAsideRelic(row.id));
                            if (later && run.stopSetAside !== later.id) setAside(later.id);
                            break;
                        }
                        if (runGold(run) < rerollPrice(run) * 3 || !reroll()) break;
                    }
                } else if (choosing && player.buyer === 'planned') {
                    // A free slot and the gold to buy after a reroll, and a shelf with nothing for lives, mistakes or knowledge it can
                    // pay for, or nothing that works with what it holds: reroll, twice at most, first setting aside the relic it
                    // wants and cannot yet pay for, so the reroll keeps it.
                    for (let tries = 0; tries < 2; tries += 1) {
                        const shelf = storeOffer(run).filter((row): row is StoreOfferRow & { id: RelicId } => isRelicId(row.id) && !hasRelic(run, row.id));
                        const wanted = shelf.filter((row) => plannedWants(row.id, run, player.plannedValues));
                        const buyable = wanted.some((row) => row.price <= runGold(run));
                        const fits = heldRelicIds(run).length === 0 || shelf.some((row) => row.worksWith);
                        const cheapest = Math.min(...shelf.map((row) => row.price));
                        if ((buyable && fits) || relicSlotsFull(run) || shelf.length === 0 || runGold(run) < rerollPrice(run) + cheapest) break;
                        const later = wanted.filter((row) => row.price > runGold(run) && canSetAsideRelic(row.id)).sort((a, b) => plannedRank(a.id, run, player.plannedValues) - plannedRank(b.id, run, player.plannedValues) || a.price - b.price)[0];
                        if (later && run.stopSetAside !== later.id) setAside(later.id);
                        if (!reroll()) break;
                    }
                    // A full build and a shelf relic for something it needs more: sell the held relic that acts on the least.
                    if (relicSlotsFull(run)) {
                        const held = heldRelicIds(run).sort((a, b) => plannedRank(b, run, player.plannedValues) - plannedRank(a, run, player.plannedValues) || relicSellValue(run, a) - relicSellValue(run, b));
                        const worst = held[0];
                        const best = storeOffer(run)
                            .filter((row): row is StoreOfferRow & { id: RelicId } => isRelicId(row.id) && row.blocked === 'slots')
                            .sort((a, b) => plannedRank(a.id, run, player.plannedValues) - plannedRank(b.id, run, player.plannedValues) || a.price - b.price)[0];
                        if (worst && best && plannedWants(best.id, run, player.plannedValues) && plannedRank(best.id, run, player.plannedValues) < plannedRank(worst, run, player.plannedValues) && runGold(run) + relicSellValue(run, worst) >= best.price) sell(worst);
                    }
                } else if (choosing) {
                    // The shopper: a reroll a third of the time it can pay, and a sale of a random relic a quarter of the time the build is full.
                    if (stopRoll() < 0.35) reroll();
                    if (relicSlotsFull(run) && stopRoll() < 0.25) {
                        const held = heldRelicIds(run);
                        sell(held[pickRngIndex(stopRoll, held.length)]!);
                    }
                }
                if (player.buyer === 'random-relic' || player.buyer === 'value') {
                    // R7, R14: one relic chosen, by the buyer's own die or by its table, then consumables by the plan.
                    if (relicsSold) {
                        for (const recipe of availableEvolutions(run)) {
                            evolutionsOffered += 1;
                            const evolved = applyEvolution(run, recipe.id);
                            if (evolved) act(`evolve:${recipe.id}`, evolved);
                        }
                        for (const fusion of availableFusions(run)) {
                            const fused = applyFusion(run, fusion.id);
                            if (fused) act(`fuse:${fusion.id}`, fused);
                        }
                    }
                    const buyerRoll = createMulberry32(hashStringToSeed(`soak-buyer:${seed}:${playerName}:${stops.length}`));
                    const relic = chooseStopRelic(run, player, storeArm, buyerRoll);
                    const boughtRelic = relic ? buyStoreItem(run, relic.id) : null;
                    if (relic && boughtRelic) {
                        purchases += 1;
                        if (isSnowballRelicId(relic.id)) growingRelics += 1;
                        recordPurchase(run, relic.id);
                        act(`buy:${relic.id}`, boughtRelic);
                    }
                    const consumables: SoakStoreArm = shelfArm(storeArm) === 'normal' || shelfArm(storeArm) === 'consumables' ? 'consumables' : 'none';
                    for (let tries = 0; tries < 12; tries += 1) {
                        const row = planStorePurchase(run, consumables);
                        const bought = row ? buyStoreItem(run, row.id) : null;
                        if (!row || !bought) break;
                        purchases += 1;
                        act(`buy:${row.id}`, bought);
                    }
                } else if (player.buyer === 'planned') {
                    // The planned buyer (ST-1) tries an evolution first, then a fusion, then its plan.
                    if (relicsSold) {
                        for (const recipe of availableEvolutions(run)) {
                            evolutionsOffered += 1;
                            const evolved = applyEvolution(run, recipe.id);
                            if (evolved) act(`evolve:${recipe.id}`, evolved);
                        }
                        for (const fusion of availableFusions(run)) {
                            const fused = applyFusion(run, fusion.id);
                            if (fused) act(`fuse:${fusion.id}`, fused);
                        }
                    }
                    for (let tries = 0; tries < 12; tries += 1) {
                        const row = planStorePurchase(run, storeArm, player.evolve ?? false, player.plannedValues);
                        const bought = row ? buyStoreItem(run, row.id) : null;
                        if (!row || !bought) break;
                        purchases += 1;
                        if (isSnowballRelicId(row.id)) growingRelics += 1;
                        recordPurchase(run, row.id);
                        act(`buy:${row.id}`, bought);
                    }
                } else {
                    // A fusion on offer first (rules 102): two relics that grow, made one power.
                    if (relicsSold) {
                        for (const fusion of availableFusions(run)) {
                            const fused = applyFusion(run, fusion.id);
                            if (fused) act(`fuse:${fusion.id}`, fused);
                        }
                    }
                    // Shop like a player with a plan: buy what can be bought until the purse says no. The trait charges (rules 115) are
                    // not in the draw: they would thin the shelf the shopper draws from (two more supplies against three relics and a
                    // life; twelve careful seeds measured about three floors shallower than with the charges off the shelf). It takes one of
                    // each it lacks afterwards.
                    for (let tries = 0; tries < 6; tries += 1) {
                        const affordable = storeOffer(run).filter((row) => row.blocked === null && armSells(storeArm, row, run) && row.id !== 'sweep' && row.id !== 'inscribe');
                        if (affordable.length === 0) break;
                        const row = pick(affordable);
                        const bought = buyStoreItem(run, row.id);
                        if (!bought) break;
                        purchases += 1;
                        if (isSnowballRelicId(row.id)) growingRelics += 1;
                        recordPurchase(run, row.id);
                        act(`buy:${row.id}`, bought);
                    }
                    for (const id of ['sweep', 'inscribe'] as const) {
                        const held = id === 'sweep' ? run.sweepCharges : run.inscribeCharges;
                        const row = runNonNegativeInteger(held) < 1 ? storeOffer(run).find((candidate) => candidate.id === id && candidate.blocked === null && armSells(storeArm, candidate, run)) : undefined;
                        const bought = row ? buyStoreItem(run, id) : null;
                        if (!bought) continue;
                        purchases += 1;
                        act(`buy:${id}`, bought);
                    }
                }
                if (choosing) {
                    const left = storeOffer(run).filter((row): row is StoreOfferRow & { id: RelicId } => isRelicId(row.id) && !hasRelic(run, row.id) && canSetAsideRelic(row.id));
                    if (player.evolve) {
                        // The evolution chaser set its ingredient aside before it shopped.
                    } else if (player.buyer === 'planned') {
                        // The planned buyer sets aside the relic it wanted and could not pay for or fit.
                        const want = left
                            .filter((row) => (row.blocked === 'gold' || row.blocked === 'slots') && plannedWants(row.id, run, player.plannedValues))
                            .sort((a, b) => plannedRank(a.id, run, player.plannedValues) - plannedRank(b.id, run, player.plannedValues) || a.price - b.price)[0];
                        if (want) setAside(want.id);
                    } else if (left.length > 0 && stopRoll() < 0.5) setAside(left[pickRngIndex(stopRoll, left.length)]!.id);
                    if (stopTally.rerolls + stopTally.sells + stopTally.setAsides > choicesBefore) stopTally.stopsWithChoice += 1;
                    if (stopTally.rerolls > rerollsBefore) stopTally.stopsRerolled += 1;
                    if (stopTally.sells > sellsBefore) stopTally.stopsSold += 1;
                    if (stopTally.setAsides > asidesBefore) stopTally.stopsSetAside += 1;
                }
                if (fourthRelicStop === null && heldRelicIds(run).length >= 4) fourthRelicStop = stops.length - 1;
            }
            // Current runs already have a seed-random destination. Legacy replays retain doors.
            if (usesCampUpgrades(run) && run.nextRealm) realmDoors += 1;
            if (Array.isArray(run.realmDoors) && run.realmDoors.length > 0) {
                realmDoors += 1;
                if (offersBossDoors(run)) bossDoorsTaken += 1;
                // The evolution chaser (ST-6) takes the raging door before an act boss: the blueprint is its reason to go.
                const raging = player.evolve && offersBossDoors(run) ? run.realmDoors.findIndex((door) => door.severity === 'raging') : -1;
                act('travel', chooseRealmDoor(run, raging >= 0 ? raging : pickRngIndex(roll, run.realmDoors.length)));
            }
            // A soak that runs past the Warden goes on into Endless (DGE-006), where the rent is charged.
            if (awaitsWardenChoice(run)) act('endless', descendIntoEndless(run));
            act('descend', advanceToNextLevel(run));
            if ((run as RunState).status === 'memorize') act('study', studyWithFlurry(run, roll, player.missRate));
            continue;
        }
        if (run.status === 'resolving') {
            act('resolve', resolveBoardTurn(run));
            continue;
        }
        if (run.status !== 'playing') {
            act('study', studyWithFlurry(run, roll, player.missRate));
            continue;
        }
        const hidden = hiddenReal(run);
        // Nothing face down but a Hold in hand (a Spiral ring waits for its held seeds): release it, as a player would.
        if (hidden.length === 0 && canReleaseHold(run)) {
            const released = releaseHold(run);
            if (released) {
                holdsReleased += 1;
                holdPairsPopped += released.pairs;
                largestRelease = Math.max(largestRelease, released.held);
                act('release', released.run);
                continue;
            }
        }
        if (hidden.length === 0) break;
        if (memory) rememberedAtTurnStart = new Set(memory.remembered(run.board!, hidden).map((tile) => tile.pairKey));
        // Cash in, between turns: half the times the pot holds what the player waits for.
        if (player.cashInPot != null && canCashIn(run) && runComboPot(run).score >= player.cashInPot && roll() < 0.5) {
            act('cash in', cashInCombo(run));
            continue;
        }
        // The Zone, when the fire allows it: ignite, turn cards until it closes on its own or the
        // player closes it early, half the time each. The Zone's flips are turns of a kind.
        if (canIgniteZone(run) && roll() < player.zoneRate) {
            act('ignite', igniteZone(run));
            const early = roll() < 0.5;
            while (isZoneActive(run) && zoneFlipsLeft(run) > 0) {
                const pool = hiddenReal(run).filter((tile) => tile.state === 'hidden');
                if (pool.length === 0) break;
                act('zone-flip', zoneFlipTile(run, pick(pool).id));
                if (early && isZoneActive(run) && zoneFlipsLeft(run) <= 2) break;
            }
            if (isZoneActive(run)) act('zone-resolve', resolveZone(run));
            turns += 1;
            continue;
        }
        // Powers first, the way a player spends them before committing to a turn.
        if (memory) {
            // An informed player peeks only when it holds no pair, and at a card it does not know.
            const unknown = hidden.filter((tile) => !memory.holds(run.board!, tile.id));
            if (run.peekCharges > 0 && unknown.length > 0 && memory.knownPairs(run.board!, hidden).length === 0 && roll() < player.peekRate) {
                const next = applyPeek(run, pick(unknown).id);
                if (next !== run) {
                    memoryReport!.peeks += 1;
                    act('peek', next);
                }
            }
        } else if (run.peekCharges > 0 && roll() < player.peekRate) {
            const next = applyPeek(run, pick(hidden).id);
            if (next !== run) act('peek', next);
        }
        if (run.shuffleCharges > 0 && roll() < player.shuffleRate) {
            const next = applyShuffle(run);
            if (next !== run) act('shuffle', next);
        }
        // The joker, played the way a player with a wild in hand plays it: early, on any card.
        const joker = (run.board?.tiles ?? []).find((tile) => tile.state === 'hidden' && isWildPairKey(tile.pairKey));
        if (joker && (run.wildMatchesRemaining ?? 0) > 0 && roll() < 0.5) {
            act('flip', flipTile(run, joker.id));
            act('flip', flipTile(run, pick(hiddenReal(run)).id));
            turns += 1;
            act('resolve', resolveBoardTurn(run));
            continue;
        }
        const pool = hiddenReal(run);
        // Playing the elements: the element in hand again until it is primed, then another.
        const inHand = runElementStreak(run);
        const wanted = inHand && roll() < player.elementRate ? pool.filter((tile) => (tile.suit === inHand.suit) !== isStreakPrimed(inHand)) : [];
        const first = memory ? informedFirst(run.board!, pool, wanted) : pick(wanted.length > 0 ? wanted : pool);
        // Every player takes up the Miser's Purse when a Curio offers it: the soak wants it carried.
        if (canTakeMisersPurse(run)) {
            // With every slot held (DGE-013) it gives up its lowest-ranked relic for it.
            const lowest = relicSlotsFull(run) ? [...heldRelicIds(run)].filter((id) => id !== 'misers_purse').sort((a, b) => relicRank(run, a) - relicRank(run, b))[0] : undefined;
            const taken = takeMisersPurse(run, lowest);
            if (taken) {
                act('take-purse', taken);
                continue;
            }
        }
        // Reprise (`reprise-rules.ts`): every player presses it once its last turns were all matches.
        if (canReprise(run) && (run.repriseTurns ?? []).slice(-repriseTurnsFor(run)).every((turn) => turn.matched)) {
            reprises += 1;
            act('reprise', reprise(run, applyMissBudget));
            continue;
        }
        // Carve (`carve-rules.ts`): a player who carves aims the next pop, a direction at random.
        if (player.carveRate && canCarve(run) && roll() < player.carveRate) {
            carves += 1;
            act('carve', carve(run, pick(CARVE_DIRECTIONS)));
            continue;
        }
        // The Hold: held as soon as it arms, released at three held pairs (`hold-rules.ts`).
        if (canStartHold(run)) {
            act('hold', startHold(run));
            continue;
        }
        // The test Warden falls only to twelve held (`warden-rules.ts`): every player waits for them there.
        if (canReleaseHold(run) && heldPairCount(run) >= (wardenTestHolds(run) ? WARDEN_FELL_PAIRS : (player.holdRelease ?? 3))) {
            const released = releaseHold(run);
            if (released) {
                holdsReleased += 1;
                holdPairsPopped += released.pairs;
                largestRelease = Math.max(largestRelease, released.held);
                act('release', released.run);
                continue;
            }
        }
        // A still bell rings as soon as the realm holds a card.
        if (canRingStillBell(run)) {
            const rung = applyStillBell(run);
            if (rung) {
                stillBellsRung += 1;
                act('still-bell', rung.run);
                continue;
            }
        }
        // Every storm glass the run is given gets broken, at the top of a turn on a realm floor.
        if (canBreakStormGlass(run)) {
            const broken = applyStormGlass(run);
            if (broken) {
                stormGlassesBroken += 1;
                act('storm-glass', broken.run);
                continue;
            }
        }
        // The trait charges (rules 115): a sweep thins the board, an inscription marks a pair both of whose cards were turned.
        // Read off the run, never off the dice, so a rules-114 run draws exactly what it did.
        const sweepTrait = soakSweepTrait(run);
        if (sweepTrait) {
            const swept = applySweep(run, sweepTrait);
            if (swept !== run) {
                sweepsUsed += 1;
                act(`sweep:${sweepTrait}`, swept);
                continue;
            }
        }
        const inscription = soakInscription(run);
        if (inscription) {
            const inscribed = applyInscribe(run, inscription.tileId, inscription.trait);
            if (inscribed !== run) {
                inscriptionsUsed += 1;
                act(`inscribe:${inscription.tileId}:${inscription.trait}`, inscribed);
                continue;
            }
        }
        act('flip', flipTile(run, first.id));
        // A previously refused opener can leave one card up. This flip may already complete
        // that pair; resolve it before looking for a second hidden card (there may be none free).
        if ((run as RunState).status === 'resolving') {
            turns += 1;
            act('resolve', resolveBoardTurn(run));
            continue;
        }
        // An informed player bombs only a card whose partner it does not remember.
        const partnerKnown = memory ? hiddenReal(run).find((tile) => tile.pairKey === first.pairKey && memory.holds(run.board!, tile.id)) : undefined;
        if (bombTargetTileId(run) === first.id && !partnerKnown && roll() < player.bombRate) {
            bombsUsed += 1;
            act('bomb', applyBomb(run, first.id));
            continue;
        }
        // Every crucible the run is given gets used, on the first card it can melt.
        if (crucibleTargetTileId(run) === first.id) {
            const melted = applyCrucible(run, first.id);
            if (melted) {
                cruciblesUsed += 1;
                act('crucible', melted.run);
                continue;
            }
        }
        const rest = hiddenReal(run);
        // Element pairs (`match-rule-rules.ts`): a player pairs by element half the time, its own partner the rest.
        const board = run.board!;
        const byElement = board.matchRule === 'element_pairs' && isElementPairable(board, first);
        const elementPartner = byElement ? rest.find((tile) => tile.pairKey !== first.pairKey && tile.suit === first.suit && isElementPairable(board, tile)) : undefined;
        const partner = elementPartner && roll() < 0.5 ? elementPartner : rest.find((tile) => tile.pairKey === first.pairKey);
        const others = rest.filter((tile) => tile.pairKey !== first.pairKey && !(byElement && tile.suit === first.suit && isElementPairable(board, tile)));
        const second = memory ? informedSecond(board, first, rest, byElement) : partner && (others.length === 0 || roll() >= player.missRate) ? partner : others.length > 0 ? pick(others) : partner;
        if (!second) break;
        act('flip', flipTile(run, second.id));
        // Triples (`match-rule-rules.ts`): two of a three up, it turns the third - or, as it misses, another card.
        if (pendingTripleKey(run.board) != null) act('flip', turnTripleThird(run, flipTile, () => roll() >= player.missRate, roll));
        turns += 1;
        act('resolve', resolveBoardTurn(run));
    }
    return {
        seed,
        player: playerName,
        ...(trial ? { trial: trial.label } : {}),
        floorsCleared,
        turns,
        ended: run.status === 'gameOver' ? String(run.runEndReason) : run.status,
        purchases,
        bombsUsed,
        sweepsBought: storePurchaseCount(run, 'sweep'),
        rankedOffersBought,
        rankedOffersShown,
        rankedOffersAffordable,
        sweepsUsed,
        inscriptionsBought: storePurchaseCount(run, 'inscribe'),
        inscriptionsUsed,
        curiosClaimed: runNonNegativeInteger(run.curiosClaimedThisRun),
        cruciblesUsed,
        stormGlassesBroken,
        carriedMisersPurse: (run.relics ?? []).includes('misers_purse'),
        stillBellsRung,
        holdsReleased,
        holdPairsPopped,
        largestRelease,
        blueprints: runBlueprints(run).length,
        evolutions: (run.evolutions ?? []).length,
        fusions: (run.fusions ?? []).length,
        awakened: (run.awakened ?? []).length,
        firstEvolutionFloor,
        bossDoorsTaken,
        wardenTests,
        wardensFelled,
        wardenDealsAgain,
        flurryGrabs,
        growingRelics,
        peakRelicMultiplier,
        carves,
        carvesSpent,
        masksDealt,
        masksDropped,
        sleepersWoken,
        sleepersKeptDown,
        spiralFloors,
        spiralRings,
        learnedRules,
        dreadBuys,
        keeperFloors,
        keeperSwaps,
        cartographerFloors,
        cartographerTurns,
        reprises,
        dreadTierPeak: dreadTier(dreadForRun(run)).index,
        goldEarned,
        finalScore: run.stats.totalScore,
        comboGoldPaid,
        goldBySource,
        goldAtEnd: runGold(run),
        missesGranted,
        relicsBought,
        focusesForged,
        essenceFound,
        voidSpews,
        colossiRaised,
        colossusHits,
        colossiFelled,
        colossusSplits,
        turncoatFloors,
        wandererFloors,
        foldFloors,
        layerFloors,
        layerCardsRisen,
        wandererSteps,
        turncoatTurns,
        hourglassFloors,
        hourglassesCaught,
        hourglassesSpent,
        wildMatches,
        heatPerkTurns,
        zones,
        zonePairs,
        cashIns,
        potsLost,
        realmWeather,
        realmReactions,
        realmDoused,
        realmBurnouts,
        realmVinesCut,
        realmFrozen,
        realmBacklashes,
        realmTips,
        elementCasts,
        elementEmpowered,
        elementNeutralized,
        elementReactions,
        elementBurstPairs,
        elementResonancePeak,
        elementChargePeak,
        realmDepthPeak,
        realmDoors,
        realmPeaks,
        realmConfluences,
        realmAttunements,
        realmSmokeFloors,
        realmChillFloors,
        storeArm,
        stops,
        fourthRelicStop,
        relicLedger: Object.fromEntries(
            Object.entries(relicLedger).map(([id, record]) => [id, { ...record, heldAtEnd: heldRelicIds(run).includes(id as RelicId) }])
        ) as Partial<Record<RelicId, SoakRelicRecord>>,
        evolutionsOffered,
        ...(stopChoice(run) ? { stopChoice: stopTally } : {}),
        floorStarts,
        deathFloor:
            run.status === 'gameOver'
                ? {
                      floor: run.board?.level ?? 0,
                      pairs: floorStarts[floorStarts.length - 1]?.pairs ?? 0,
                      bankAtStart: floorStarts[floorStarts.length - 1]?.bank ?? null,
                      cap: floorStarts[floorStarts.length - 1]?.cap ?? 0,
                      missesPaid: missesPaidThisFloor
                  }
                : null,
        memory: memoryReport,
        relicBans: [...(run.relicBans ?? [])],
        ...(run.startingKit ? { startingKit: run.startingKit } : {}),
        violations
    };
};
