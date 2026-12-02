import { canCashIn, cashInCombo, runComboPot, type ComboPot } from './combo-cash-in-rules';
import { earnedFeats, FEATS, type FeatId } from './feat-unlocks';
import { canCarve, carve } from './carve-rules';
import type { CarveDirection, FusionId, RelicId } from './contracts';
import { applyStillBell, canRingStillBell } from './still-bell-rules';
import { takeMisersPurse } from './misers-purse-rules';
import { applyStormGlass, canBreakStormGlass } from './storm-glass-rules';
import { applyCrucible, crucibleTargetTileId } from './crucible-rules';
import {
    applyBomb,
    applyFlashPair,
    applyPeek,
    applyRegionShuffle,
    applyShuffle,
    applyTileSwap,
    bombTargetTileId,
    cancelResolvingWithUndo
} from './board-power-actions';
import { inspectRunFairness } from './board-inspection';
import type { BoardState, ColossusState, MutatorId, RunState, Tile, TileSuit, TileTraitKind } from './contracts';
import { colossusElement, raiseColossus } from './colossus-rules';
import { togglePinnedTile } from './board-power-state';
import { countFindablePairs } from './board-tile-generation-rules';
import { CHAOS_MUTATORS, pickFloorScheduleEntry } from './floor-mutator-schedule';
import { FLOOR_CURIOS, MIN_CURIO_MEMORIZE_MS } from './floor-curio-rules';
import { greetFloorCurio } from './floor-curio-greeting-rules';
import { advanceToNextLevel, createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { FLURRY_FROM, flurryPress } from './flurry-rules';
import { canAimMeteor, callMeteor } from './meteor-rules';
import { applyMissBudget, missBankCap, missesLeft, missBankFloorGrant } from './miss-bank';
import { canReprise, reprise } from './reprise-rules';
import { buyStoreItem, isStoreStopFloor, rerollPrice, rerollStopShelf, rollStoreStock, runGold, sellRelic, setAsideRelic, stopShelfRelics, storeOffer, storePrice, type StoreItemId } from './run-store-rules';
import { canSetAsideRelic, relicSellValue, STOP_CHOICE_FROM, STOP_SHELF_RELICS, stopActForLevel, worksWithHeld } from './stop-choice-rules';
import { COMBO_CLEAR_GOLD_PER_STEP, COMBO_RUNG_GOLD_FROM_111, PRICE_FACTOR_BY_ACT, RELIC_PRICE_SCALE, SCARCE_GOLD_FROM, SCARCE_PAR_GOLD_CAP, STOP_INTEREST_CAP, stopInterestFor, SUPPLY_PRICE_SCALE } from './scarce-gold-rules';
import { applyFusion, AWAKENING_FROM, buildPaidGold, FUSION_PRICE, FUSIONS_FROM, HEART_AWAKENS_AT, interestFor, isAwake, isSnowballRelicId, relicScoreMultiplier, SNOWBALL_RELICS_FROM } from './snowball-relic-rules';
import { getMemorizeDurationForRun } from './scoring-rules';
import { anchorMarkedTileId } from './n-back-anchor-rules';
import { orthogonalNeighbourIndices } from './skittish-cards-rules';
import { WILD_PAIR_KEY } from './tile-identity';
import { chainTierRungs, runChainTier } from './chain-tier-rules';
import { COMBO_PAYS_FROM, COMBO_RUNG_GOLD, COMBO_STRIKES_FROM, runComboMultiplier } from './combo-pay-rules';
import { igniteZone, resolveZone, zoneFlipTile } from './zone-rules';
import { chooseRealmDoor } from './realm-rules';
import { isTileFlipBlocked } from './realm-weather-rules';
import { lookingGlassSwaps } from './looking-glass-rules';
import { tileCharge } from './element-alchemy-rules';
import { dreadForRun, dreadTier } from './dread-rules';
import { endlessRentForFloor } from './endless-rent-rules';
import { canStartHold, heldPairCount, releaseHold, startHold } from './hold-rules';
import { verbArrivingOn } from './verb-staircase-rules';
import { DESCENT_STRIDE_FROM } from './descent-length-rules';
import { dealWanderers, WANDERER_STEP_EVERY_TURNS, wandererFootprintCells } from './wanderer-rules';
import { gateOmensToldOn } from './run-signature-rules';
import { dealMasks } from './mask-rules';
import { dealSleepers } from './sleeper-rules';
import { dealMatchRule, dealOpposites, inSequenceOrder, pendingTripleKey } from './match-rule-rules';
import { playerVisibleTile } from './player-visible-board';
import type { BoardFold } from './board-fold-rules';
import { layerKeyOf } from './board-layers-rules';
import { BLUEPRINT_ORDER, BOSS_WILD_GOLD, bossRewardFor, type BlueprintId } from './boss-reward-rules';
import { applyEvolution, availableEvolutions, EVOLUTIONS_RETIRED_FROM, MISERS_VAULT_GOLD } from './relic-evolution-rules';
import { RARITY_RANKS_FROM, rankedOfferListedPrice } from './rarity-rank-rules';
import { relicRank } from './run-relic-rules';
import { RELICS_DECIDE_FROM } from './relic-design-rules';
import { frenzyDialLivesLeft, MOSS_HEART_LIVES, relicLivesHeld, TIDE_HEART_FREE_MISSES } from './relic-decide-rules';
import { LONG_LOOK_MISSES, RELIC_REWORK_FROM, TALLOW_CANDLE_MATCHES } from './relic-rework-rules';
import { DIAL_MATCHES_PER_LIFE, GAMBLERS_PURSE_LIVES, RELIC_STREAK_FROM, TALLOW_CANDLE_MATCHES_FROM_112, TIDE_HEART_FREE_MISSES_112, TIDE_HEART_PAIRS_SHOWN } from './relic-streak-rules';
import { BLOOD_PRICE_GOLD, HOT_STREAK_MATCH_GOLD, HOT_STREAK_MISS_GOLD, MEND_THREAD_LIVES } from './relic-pool-risk';
import { RELIC_POOL_FROM } from './relic-pool-rules';
import { BONE_HEART_SHOWS_FROM_114, CARTOGRAPHERS_PIN_CARDS, CINDER_HEART_LIT_FROM_114 } from './relic-pool-board';
import { lastRelicTriggerSeq } from './relic-trigger-log';
import { CONDUIT_COIL_CARDS } from './relic-pool-trait';
import { applyInscribe, applySweep, inscribeBlocked, sweepBlocked } from './trait-charge-rules';
import { sightedTileIds, TRAIT_CHARGES_FROM } from './trait-sighting';

/**
 * The test hall: one small authored room per mechanic, the game-dev "flat" where every system can
 * be walked up to and poked.
 *
 * A generated floor exercises what the deal happens to deal; a room exercises exactly one thing,
 * on a board laid out so the thing is the first thing that happens. Each room is three things at
 * once:
 *
 * - a **place a person can stand** - the dev screen at `/__hall` loads any room straight into play,
 *   with a line saying what to try;
 * - a **scripted walkthrough** - steps played through the game's own functions, each followed by
 *   an expectation, which `test-hall-rooms.test.ts` runs for every room on every commit;
 * - a **node in the interaction graph** - `graphMechanicIds` names the mechanics the room exercises,
 *   so the hall can say which parts of the graph nothing has ever been walked through.
 *
 * The browser sweep (`e2e/test-hall.spec.ts`) loads every room in the real app and plays the same
 * script through the board, which is the half of a mechanic a unit test cannot see.
 */
export type TestHallRoomId =
    | 'resident-greeting'
    | 'pairs'
    | 'combo-carries'
    | 'combo-pays'
    | 'combo-ends-on-miss'
    | 'miss-bank-edge'
    | 'chain-earns-miss'
    | 'clean-pop'
    | 'severance-drop'
    | 'fever-bridge'
    | 'bomb'
    | 'meteor-strike'
    | 'meteor-shard'
    | 'bomb-last-pair'
    | 'crucible'
    | 'crucible-last-pair'
    | 'curio'
    | 'storm-glass'
    | 'storm-glass-dark'
    | 'misers-purse'
    | 'misers-purse-offer'
    | 'still-bell'
    | 'still-bell-quiet'
    | 'store-stop'
    | 'dread-stirs'
    | 'cartographer-turn'
    | 'cartographer-pin'
    | 'keeper-swap'
    | 'keeper-pin'
    | 'warden-past-par'
    | 'warden-redeal'
    | 'warden-deals-again'
    | 'warden-hold-waits'
    | 'warden-felled'
    | 'endless-rent-unpaid'
    | 'endless-rent-paid'
    | 'evolution-at-camp'
    | 'misers-vault'
    | 'boss-doors'
    | 'boss-raging-blueprint'
    | 'boss-wild-gold'
    | 'layers-rise'
    | 'layers-pop-risen'
    | 'fold-cross'
    | 'fold-blocked'
    | 'wanderers-step'
    | 'hold-release'
    | 'verb-staircase-hold'
    | 'gate-omen'
    | 'gate-omens-remembered'
    | 'match-rule-opposites'
    | 'match-rule-element-pairs'
    | 'match-rule-triples'
    | 'match-rule-sequences'
    | 'flurry-study'
    | 'build-stop'
    | 'fuse-stop'
    | 'relic-awakens'
    | 'learned-rule'
    | 'feat-held-twelve'
    | 'feat-warden-felled'
    | 'feat-first-evolution'
    | 'feat-three-carves'
    | 'feat-five-reprises'
    | 'feat-spiral-survived'
    | 'feat-sleepers-kept'
    | 'feat-keeper-raging'
    | 'feat-cartographer-raging'
    | 'feat-three-unmasked'
    | 'feat-keeper-felled'
    | 'feat-cartographer-felled'
    | 'feat-keeper-deep'
    | 'feat-cartographer-deep'
    | 'feat-warden-deepest'
    | 'feat-keeper-pinned'
    | 'feat-warden-dealt-again'
    | 'feat-learned'
    | 'feat-sleeper-woken'
    | 'feat-spiral-two-rings'
    | 'feat-carve-through-hold'
    | 'feat-vault-saved'
    | 'feat-raging-blueprint'
    | 'feat-first-reprise'
    | 'feat-wanderer-steps'
    | 'feat-colossus-felled'
    | 'feat-hourglass-three'
    | 'feat-realm-peak'
    | 'feat-confluence'
    | 'feat-endless-floor'
    | 'spiral-ring'
    | 'spiral-par'
    | 'sleeper-wakes'
    | 'sleeper-chain'
    | 'mask-drops'
    | 'reprise-pays'
    | 'reprise-miss'
    | 'carve-right'
    | 'carve-no-target'
    | 'carve-through-hold'
    | 'hold-miss-halves'
    | 'hold-last-pair'
    | 'camp-survive'
    | 'camp-study'
    | 'camp-score'
    | 'deep-pockets'
    | 'long-look'
    | 'tallow-candle'
    | 'cinder-heart'
    | 'tide-heart'
    | 'moss-heart'
    | 'bone-heart'
    | 'frenzy-dial-lives'
    | 'second-wind'
    | 'moss-heart-holds'
    | 'frenzy-dial-every-grab'
    | 'tallow-candle-matches'
    | 'long-look-partners'
    | 'deep-pockets-paid'
    | 'glass-crown-no-life'
    | 'stop-mercy'
    | 'combo-income'
    | 'stop-interest'
    | 'stop-reroll'
    | 'stop-sell'
    | 'stop-hold'
    | 'stop-synergy'
    | 'interest-coin-every-floor'
    | 'relic-prices-by-act'
    | 'tide-heart-shows-pair'
    | 'frenzy-dial-combo'
    | 'tallow-candle-three'
    | 'gamblers-purse-loss'
    | 'gamblers-purse-win'
    | 'cinder-heart-lights-two'
    | 'bone-heart-shows-bones'
    | 'pin-lights-across'
    | 'hot-streak'
    | 'hot-streak-empty-purse'
    | 'blood-price'
    | 'mend-thread'
    | 'mend-thread-once'
    | 'mend-thread-forgiven'
    | 'restless-floor'
    | 'magpie'
    | 'score-glint'
    | 'peek'
    | 'shuffle'
    | 'tile-swap'
    | 'row-shuffle'
    | 'undo'
    | 'flash-pair'
    | 'echo'
    | 'heavy'
    | 'gambit'
    | 'pin'
    | 'wild'
    | 'conduit'
    | 'stasis'
    | 'lead-apron'
    | 'conduit-coil'
    | 'stasis-anchor'
    | 'sweep'
    | 'sweep-last-pair'
    | 'sweep-no-pair'
    | 'inscribe'
    | 'inscribe-unseen'
    | 'stop-trait-charges'
    | 'stop-rarity-rank'
    | 'stop-no-held-ranks'
    | 'no-evolution-at-116'
    | 'sticky-fingers'
    | 'skittish'
    | 'lantern'
    | 'looking-glass'
    | 'heat-afterglow'
    | 'heat-pop'
    | 'zone'
    | 'void-spew'
    | 'n-back'
    | 'spotlight'
    | 'wide-recall'
    | 'silhouette'
    | 'floor-pay'
    | 'featured-streak'
    | 'featured-amplified-reaction'
    | 'featured-calm-reaction'
    | 'featured-streak-miss'
    | 'next-floor'
    | 'short-memorize'
    | 'dense-pickups'
    | 'wild-run'
    | 'wild-boss'
    | 'no-shuffle'
    | 'session-stats'
    | 'journal'
    | 'realm-frostbite'
    | 'realm-frost-cohort'
    | 'realm-blizzard'
    | 'realm-wildfire'
    | 'realm-burnout'
    | 'realm-current'
    | 'realm-lightning'
    | 'realm-vines'
    | 'realm-overgrowth'
    | 'realm-travel'
    | 'realm-whiteout'
    | 'realm-thunderclap'
    | 'realm-bloom'
    | 'realm-confluence'
    | 'realm-attunement'
    | 'realm-smoke'
    | 'realm-chill'
    | 'realm-scald'
    | 'realm-undertow'
    | 'realm-static'
    | 'realm-snare'
    | 'realm-sway'
    | 'element-fire'
    | 'element-single-fire'
    | 'element-single-water'
    | 'element-single-frost'
    | 'element-single-grove'
    | 'element-water'
    | 'element-frost'
    | 'element-grove'
    | 'element-blocks'
    | 'element-kin'
    | 'element-neutralize'
    | 'element-resonance'
    | 'element-steam'
    | 'element-blaze'
    | 'element-thaw'
    | 'element-freezeover'
    | 'element-flood'
    | 'element-frostbloom'
    | 'realm-depth'
    | 'colossus'
    | 'colossus-fever'
    | 'colossus-split'
    | 'turncoat'
    | 'hourglass'
    | 'hourglass-runs-out'
    | 'cash-in';

export type TestHallStep =
    | { readonly do: 'greet' }
    | { readonly do: 'match'; readonly pairKey: string }
    | { readonly do: 'miss'; readonly a: string; readonly b: string }
    /**
     * Turn two named cards and resolve, whatever they make (`match-rule-rules.ts`: on Element pairs two pictures can pair).
     * Played whole or not at all; a card a `flip` step already turned this turn is taken as the turn's first card.
     */
    | { readonly do: 'turn'; readonly a: string; readonly b: string }
    /** Triples (`match-rule-rules.ts`): turn two of the board's first three, then its third - or, with `miss`, another card. */
    | { readonly do: 'three'; readonly miss?: boolean }
    /** Sequences (`match-rule-rules.ts`): the board's first three's two before its one - a miss at once, with no third. */
    | { readonly do: 'three-out-of-order' }
    /** The Flurry (`flurry-rules.ts`): tap two named cards in the study - a grab when they are a pair, the study's end when not. */
    | { readonly do: 'flurry'; readonly a: string; readonly b: string }
    | { readonly do: 'flip'; readonly tileId: string }
    | { readonly do: 'bomb' }
    /** The trait charges (`trait-charge-rules.ts`, rules 115): spend a Sweep on a trait, or an Inscription on a card's pair. */
    | { readonly do: 'sweep'; readonly trait: TileTraitKind }
    | { readonly do: 'inscribe'; readonly tileId: string; readonly trait: TileTraitKind }
    /** The same, where the rules must refuse: the step plays only when the charge is not spent (an accepted one fails it). */
    | { readonly do: 'sweep-refused'; readonly trait: TileTraitKind }
    | { readonly do: 'inscribe-refused'; readonly tileId: string; readonly trait: TileTraitKind }
    | { readonly do: 'crucible' }
    | { readonly do: 'stormGlass' }
    | { readonly do: 'takePurse' }
    | { readonly do: 'stillBell' }
    /** Cash in (`combo-cash-in-rules.ts`, `?combo2=1`): bank the combo's pot between turns. */
    | { readonly do: 'cashIn' }
    | { readonly do: 'meteor'; readonly tileId: string }
    | { readonly do: 'peek'; readonly tileId: string }
    | { readonly do: 'shuffle' }
    | { readonly do: 'swap'; readonly a: string; readonly b: string }
    | { readonly do: 'rowShuffle'; readonly row: number }
    | { readonly do: 'undo' }
    | { readonly do: 'flash' }
    | { readonly do: 'matchAnchor' }
    | { readonly do: 'matchOther' }
    | { readonly do: 'pin'; readonly tileId: string }
    | { readonly do: 'gambit'; readonly a: string; readonly b: string; readonly third: string }
    | { readonly do: 'wild'; readonly tileId: string }
    | { readonly do: 'buy'; readonly item: StoreItemId }
    /** The stop (rules 100): buy the first relic its shelf can sell, one that grows if it has one. */
    | { readonly do: 'buy-shelf-relic' }
    /** The stop (rules 113, `stop-choice-rules.ts`): draw the shelf's relics again; sell a held relic; set the first shelf relic that can be aside. */
    | { readonly do: 'reroll' }
    | { readonly do: 'sell'; readonly relic: RelicId }
    | { readonly do: 'set-aside' }
    /** The stop (rules 77, `relic-evolution-rules.ts`): buy an evolution on offer. */
    | { readonly do: 'evolve'; readonly recipe: BlueprintId }
    /** The stop (rules 102): fuse two relics that grow into one power. */
    | { readonly do: 'fuse'; readonly fusion: FusionId }
    /** The Zone: ignite it, turn a card inside it, or end it early. */
    | { readonly do: 'ignite' }
    | { readonly do: 'zoneFlip'; readonly tileId: string }
    | { readonly do: 'zoneResolve' }
    /** Miss on the first two face-down cards of different pairs, whatever a pop has left. */
    | { readonly do: 'missAny' }
    | { readonly do: 'clear' }
    /** Descend from a cleared floor to the next one, which opens on its study window. */
    | { readonly do: 'advance' }
    /** Walk through a travel door at a floor clear (`realm-rules.ts`). */
    | { readonly do: 'travel'; readonly door: number }
    /** Match the pair of the card that is burning (an ember realm's wildfire). */
    | { readonly do: 'matchBurning' }
    /** End the study window and start play. */
    | { readonly do: 'study' }
    /** The Hold (`hold-rules.ts`): start holding, and release what is held. */
    | { readonly do: 'hold' }
    | { readonly do: 'release' }
    /** Carve (`carve-rules.ts`): set the direction the next pop walks first. */
    | { readonly do: 'carve'; readonly direction: CarveDirection }
    /** Reprise (`reprise-rules.ts`): pay the floor's last turns again. */
    | { readonly do: 'reprise' };

export interface TestHallScriptLine {
    readonly step: TestHallStep;
    /** What the rules say is true after the step: `null` when it is, the reason when it is not. */
    readonly expect: (run: RunState, before: RunState) => string | null;
    readonly says: string;
}

export interface TestHallRoom {
    readonly id: TestHallRoomId;
    readonly title: string;
    /** The one thing the room is for. */
    readonly mechanic: string;
    /** Interaction-graph mechanic ids (`gameplay-interaction-graph-data.json`) the room exercises. */
    readonly graphMechanicIds: readonly string[];
    /** What a person standing in the room should try. */
    readonly tryThis: string;
    readonly build: () => RunState;
    readonly script: readonly TestHallScriptLine[];
    /**
     * Why this room is walked only at its own seed, when its script reads a random draw (where
     * the weather lands, where the marks move). Every other room is walked again at
     * `TEST_HALL_RESEEDS`, so the rules it shows cannot lean on one seed's luck.
     */
    readonly seedPinned?: string;
}

// ---- Building rooms ------------------------------------------------------------------------

const tile = (id: string, pairKey: string, suit: TileSuit, extra: Partial<Tile> = {}): Tile => ({
    id,
    pairKey,
    symbol: pairKey.toUpperCase(),
    label: pairKey.toUpperCase(),
    state: 'hidden',
    suit,
    ...extra
});

/** A row-major layout: each string is a row, each cell `pairKey:suit` (suit e/t/m/b). */
const layout = (rows: readonly string[]): { tiles: Tile[]; columns: number } => {
    const suits: Record<string, TileSuit> = { e: 'ember', t: 'tide', m: 'moss', b: 'bone' };
    const seen = new Map<string, number>();
    const tiles: Tile[] = [];
    for (const row of rows) {
        for (const cell of row.trim().split(/\s+/)) {
            const [pairKey, suitCode] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            tiles.push(tile(`${pairKey}-${half}`, pairKey, suits[suitCode] ?? 'ember'));
        }
    }
    return { tiles, columns: rows[0]!.trim().split(/\s+/).length };
};

const room = (
    rows: readonly string[],
    {
        level = 4,
        misses = 3,
        streak = 0,
        mutators = [] as MutatorId[],
        run: extra = {} as Partial<RunState>,
        board: boardExtra = {} as Partial<BoardState>,
        tiles: editTiles = (tiles: Tile[]) => tiles
    } = {}
): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 90_210, realm: null }));
    const { tiles, columns } = layout(rows);
    const laid = editTiles(tiles);
    const board: BoardState = {
        ...base.board!,
        level,
        columns,
        rows: rows.length,
        // The joker is a single card, not a pair: counting it made every Wild room's board fail the
        // fairness inspector's tile count.
        pairCount: new Set(laid.filter((t) => t.pairKey !== WILD_PAIR_KEY).map((t) => t.pairKey)).size,
        matchedPairs: 0,
        flippedTileIds: [],
        cursedPairKey: null,
        wardPairKey: null,
        bountyPairKey: null,
        featuredObjectiveId: null,
        tiles: laid,
        ...boardExtra
    };
    return {
        ...base,
        // A room names the floor its content was written for (`descent-length-rules.ts`): it plays on the sixty-floor
        // numbering, the last rules before the Descent was forty floors. The shorter Descent has its own room.
        runRulesVersion: DESCENT_STRIDE_FROM - 1,
        board,
        status: 'playing',
        activeMutators: mutators,
        missBank: [{ floor: level, misses }],
        turnsThisFloor: 0,
        findablesClaimedThisFloor: 0,
        findablesTotalThisFloor: laid.filter((t) => t.findableKind).length / 2,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        stats: { ...base.stats, currentStreak: streak, highestLevel: level },
        ...extra
    };
};

/** A boss floor of two elements in a checkerboard (nothing pops), four pairs each, with its Colossus raised: fire first, then water. */
const COLOSSUS_FLOOR = ['a:e b:t c:e d:t', 'b:t a:e d:t c:e', 'e:e f:t g:e h:t', 'f:t e:e h:t g:e'] as const;
/** The relics on a streak's floor (rules 112): twenty-four pairs, no two cards of an element touching, so a match seldom pops. */
const STREAK_RELIC_FLOOR = ['a:e g:t m:m s:b b:e h:t', 'n:m t:b c:e i:t o:m u:b', 'd:e j:t p:m v:b e:e k:t', 'q:m w:b f:e l:t r:m x:b', 'a:e g:t m:m s:b b:e h:t', 'n:m t:b c:e i:t o:m u:b', 'd:e j:t p:m v:b e:e k:t', 'q:m w:b f:e l:t r:m x:b'] as const;
/** Cash in's floor: twelve pairs over four elements, so a pop leaves enough on the board to play on. */
const CASH_IN_FLOOR = ['a:e b:t c:m d:b', 'b:t a:e d:b c:m', 'e:e f:t g:m h:b', 'f:t e:e h:b g:m', 'i:e j:t k:m l:b', 'j:t i:e l:b k:m'] as const;
const colossusRoom = (edit: (colossus: ColossusState) => ColossusState = (c) => c): RunState => {
    const base = room(COLOSSUS_FLOOR, { level: 7, board: { floorTag: 'boss' } });
    const raised = raiseColossus(base.board!, { runSeed: base.runSeed, rulesVersion: base.runRulesVersion });
    return { ...base, board: { ...raised, colossus: raised.colossus ? edit(raised.colossus) : undefined } };
};
const colossusIs =
    (want: Partial<Pick<ColossusState, 'hits' | 'chips' | 'turnsLeft' | 'status'>> & { showing?: TileSuit }) =>
    (run: RunState): string | null => {
        const colossus = run.board?.colossus;
        if (!colossus) return 'no Colossus stands over the floor';
        if (want.showing && colossusElement(colossus) !== want.showing) return `it shows ${colossusElement(colossus)}, expected ${want.showing}`;
        for (const key of ['hits', 'chips', 'turnsLeft', 'status'] as const) {
            if (want[key] !== undefined && colossus[key] !== want[key]) return `its ${key} is ${colossus[key]}, expected ${want[key]}`;
        }
        return null;
    };
const colossusEventIs = (kind: NonNullable<RunState['lastColossusEvent']>['kind']) => (run: RunState) =>
    run.lastColossusEvent?.kind === kind ? null : `the Colossus beat was ${run.lastColossusEvent?.kind ?? 'nothing'}, expected ${kind}`;

/** The Colossus's checkerboard without the boss, and one pair marked odd (`odd-card-rules.ts`). */
const oddRoom = (mark: (tile: Tile) => Tile, pairKey = 'a'): RunState =>
    room(COLOSSUS_FLOOR, { level: 6, tiles: (tiles) => tiles.map((t) => (t.pairKey === pairKey ? mark(t) : t)) });
const suitIs = (pairKey: string, suit: TileSuit, next?: TileSuit) => (run: RunState) => {
    const halves = (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey);
    if (halves.some((t) => t.suit !== suit)) return `pair ${pairKey} is ${halves.map((t) => t.suit).join('/')}, expected ${suit}`;
    return next === undefined || halves.every((t) => t.turncoat === next) ? null : `pair ${pairKey} promises ${halves.map((t) => t.turncoat).join('/')}, expected ${next}`;
};
const sandIs = (pairKey: string, sand: number | undefined) => (run: RunState) => {
    const halves = (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey);
    return halves.every((t) => t.hourglass === sand) ? null : `pair ${pairKey} holds ${halves.map((t) => t.hourglass).join('/')} turns of sand, expected ${sand}`;
};

/** Where a card sits on the board, by id. */
const cellOfTile = (run: RunState, id: string): number => (run.board?.tiles ?? []).findIndex((t) => t.id === id);
/** The Wanderers' step (`wanderer-rules.ts`): each one moved a single orthogonal cell and left a footprint there. */
const wanderersStepped = (ids: readonly string[]) => (run: RunState, before: RunState) => {
    const columns = run.board!.columns;
    for (const id of ids) {
        const from = cellOfTile(before, id);
        const to = cellOfTile(run, id);
        if (from === to) return `${id} did not move from cell ${from}`;
        const orthogonal = Math.abs(from - to) === columns || (Math.abs(from - to) === 1 && Math.floor(from / columns) === Math.floor(to / columns));
        if (!orthogonal) return `${id} jumped from cell ${from} to ${to}`;
        if (!wandererFootprintCells(run.board).includes(from)) return `no footprint on cell ${from}, which ${id} left`;
    }
    return null;
};
const wanderersStill = (ids: readonly string[]) => (run: RunState, before: RunState) =>
    ids.find((id) => cellOfTile(run, id) !== cellOfTile(before, id)) ? 'a Wanderer moved before its turn' : null;
/** The Fold's two rooms (`board-fold-rules.ts`): what a turn took, by room. */
const takenFrom = (pairKeys: readonly string[]) => (run: RunState, before: RunState) => {
    const was = new Set((before.board?.tiles ?? []).filter((t) => t.state === 'hidden').map((t) => t.id));
    const taken = new Set((run.board?.tiles ?? []).filter((t) => was.has(t.id) && t.state !== 'hidden').map((t) => t.pairKey));
    const missing = pairKeys.filter((pairKey) => !taken.has(pairKey));
    return missing.length === 0 ? null : `the pop did not take ${missing.join(', ')} (took ${[...taken].join(', ') || 'nothing'})`;
};
const leftStanding = (pairKeys: readonly string[]) => (run: RunState) => {
    const gone = pairKeys.filter((pairKey) => (run.board?.tiles ?? []).some((t) => t.pairKey === pairKey && t.state !== 'hidden'));
    return gone.length === 0 ? null : `the pop reached through the wall to ${gone.join(', ')}`;
};
const FOLD_HALL: BoardFold = { afterColumn: 2, doorRows: [1] };
/** The relic pool's position floor (rules 114): four by four in a checkerboard of two elements, so nothing pops; pairs m and n lie in the middle, a has a corner card, b lies on two edges. */
const POOL_POSITION_FLOOR = ['a:t b:e c:t d:e', 'b:e m:t n:e a:t', 'c:t n:e m:t d:e', 'e:e f:t e:e f:t'] as const;
/** The trigger the relic recorded on this step, if it recorded one. */
const newPoolTrigger = (run: RunState, before: RunState, id: RelicId) => (run.relicTriggers ?? []).find((entry) => entry.seq > lastRelicTriggerSeq(before) && entry.id === id);
/** The relic lit exactly `want` cards on this step: face down, in the light, and said so. */
const poolLitCheck = (run: RunState, before: RunState, id: RelicId, ok: (ids: readonly string[]) => boolean): string | null => {
    const trigger = newPoolTrigger(run, before, id);
    const ids = trigger?.tileIds ?? [];
    const lit = new Set(run.lanternLitTileIds);
    return trigger?.effect === 'light' && trigger.amount === ids.length && ids.every((tileId) => lit.has(tileId) && run.board!.tiles.find((t) => t.id === tileId)?.state === 'hidden') && ok(ids)
        ? null
        : `lit ${run.lanternLitTileIds.join(',')}, trigger ${JSON.stringify(trigger)}`;
};
const poolLitExactly = (run: RunState, before: RunState, id: RelicId, want: readonly string[]) => poolLitCheck(run, before, id, (ids) => ids.join() === want.join());
/** `count` cards lit, each beside one of the matched cards where they lay as the turn began. */
const poolLitBeside = (run: RunState, before: RunState, id: RelicId, matched: readonly string[], count: number) =>
    poolLitCheck(run, before, id, (ids) => {
        const board = before.board!;
        const beside = new Set(matched.flatMap((tileId) => orthogonalNeighbourIndices(cellOfTile(before, tileId), board.columns, board.tiles.length, board.fold)).map((cell) => board.tiles[cell]!.id));
        return ids.length === count && ids.every((tileId) => beside.has(tileId));
    });

/**
 * A two-deck room (`board-layers-rules.ts`): `under` has the top rows' shape, `.` for a cell with nothing
 * beneath. The pairs of both decks count, and the room keys on every id both decks were dealt.
 */
const layeredRoom = (rows: readonly string[], under: readonly string[], options: Parameters<typeof room>[1] = {}): RunState => {
    const seen = new Map<string, number>();
    const beneath: (Tile | null)[] = under.flatMap((row) =>
        row.trim().split(/\s+/).map((cell) => {
            if (cell === '.') return null;
            const [pairKey, suitCode] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return tile(`${pairKey}-${half}`, pairKey, ({ e: 'ember', t: 'tide', m: 'moss', b: 'bone' } as const)[suitCode as 'e' | 't' | 'm' | 'b'] ?? 'ember');
        })
    );
    const built = room(rows, options);
    return { ...built, board: { ...built.board!, beneath, pairCount: built.board!.pairCount + seen.size, layerKey: layerKeyOf(built.board!.tiles, beneath) } };
};
const risenAt = (cell: number, id: string) => (run: RunState) => {
    const there = run.board?.tiles[cell];
    return there?.id === id && there.state === 'hidden' ? null : `cell ${cell} holds ${there?.id ?? 'nothing'} (${there?.state ?? '-'}), not ${id} face down`;
};

const noFootprints = (run: RunState): string | null => (wandererFootprintCells(run.board).length === 0 ? null : `footprints left on ${wandererFootprintCells(run.board).join(', ')}`);

// ---- Expectations ----------------------------------------------------------------------------

const gone = (run: RunState, pairKey: string): boolean =>
    (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey).every((t) => t.state === 'matched' || t.state === 'removed');
const standing = (run: RunState, pairKey: string): boolean =>
    (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey).every((t) => t.state === 'hidden');
const expectAll =
    (...checks: Array<(run: RunState, before: RunState) => string | null>) =>
    (run: RunState, before: RunState): string | null => {
        for (const check of checks) {
            const problem = check(run, before);
            if (problem) return problem;
        }
        return null;
    };
const isGone = (pairKey: string) => (run: RunState) => (gone(run, pairKey) ? null : `pair ${pairKey} is still on the board`);
const isStanding = (pairKey: string) => (run: RunState) => (standing(run, pairKey) ? null : `pair ${pairKey} left the board`);
const missesAre = (n: number) => (run: RunState) => (missesLeft(run) === n ? null : `misses left ${missesLeft(run)}, expected ${n}`);
/** Cash in's pot (`combo-cash-in-rules.ts`), read as the HUD reads it. */
const potIs = (holds: (pot: ComboPot) => boolean) => (run: RunState) => (holds(runComboPot(run)) ? null : `pot ${JSON.stringify(runComboPot(run))}`);
const comboIs = (combo: number) => (run: RunState) => (run.stats.currentStreak === combo ? null : `combo ${run.stats.currentStreak}, expected ${combo}`);
const statusIs = (status: RunState['status']) => (run: RunState) => (run.status === status ? null : `status ${run.status}, expected ${status}`);
/** The relic triggers a step recorded (rules 114's risk rooms). */
const newTriggers = (run: RunState, before: RunState) => (run.relicTriggers ?? []).filter((entry) => entry.seq > (before.relicTriggers?.at(-1)?.seq ?? 0));
/** Hot Streak paid its gold on a match made at Fever: the trigger says so, and the purse holds at least that much more. */
const hotStreakPaid = (run: RunState, before: RunState): string | null => {
    const paid = newTriggers(run, before).find((entry) => entry.id === 'hot_streak');
    return runChainTier(before) === 'fever' && paid?.effect === 'gold' && paid.amount === HOT_STREAK_MATCH_GOLD && runGold(run) >= runGold(before) + HOT_STREAK_MATCH_GOLD ? null : `tier ${runChainTier(before)}, gold ${runGold(before)} -> ${runGold(run)}, trigger ${JSON.stringify(paid)}`;
};
/** The Mend Thread gave a life back on this match: one more life, its use counted, the board told. */
const mendThreadMended = (run: RunState, before: RunState): string | null => {
    const mended = newTriggers(run, before).find((entry) => entry.id === 'mend_thread');
    return missesLeft(run) === (missesLeft(before) ?? 0) + MEND_THREAD_LIVES && mended?.effect === 'life' && (run.relicUsesThisFloor?.mend_thread ?? 0) === MEND_THREAD_LIVES ? null : `misses ${missesLeft(before)} -> ${missesLeft(run)}, trigger ${JSON.stringify(mended)}`;
};
const order = (run: RunState): string => (run.board?.tiles ?? []).map((t) => t.id).join(',');
const positionOf = (run: RunState, tileId: string): number => (run.board?.tiles ?? []).findIndex((t) => t.id === tileId);
/** A power that is not a turn: no turn counted, no miss spent. */
const costsNothing = (run: RunState, before: RunState): string | null =>
    run.turnsThisFloor !== before.turnsThisFloor ? 'it counted a turn' : missesLeft(run) !== missesLeft(before) ? 'it cost a miss' : null;
const withTrait = (pairKey: string, kind: TileTraitKind) => (tiles: Tile[]) =>
    tiles.map((t) => (t.pairKey === pairKey ? { ...t, tileTraitKind: kind } : t));
/** The trait relics (rules 114, `relic-pool-trait.ts`): triggers the step recorded for `id`, newer than the run before it. */
const freshTriggers = (run: RunState, before: RunState, id: RelicId) => {
    const seq = (before.relicTriggers ?? []).at(-1)?.seq ?? 0;
    return (run.relicTriggers ?? []).filter((t) => t.seq > seq && t.id === id);
};
/** The step recorded exactly one trigger for `id`, with this effect and amount: the board was told. */
const poolTold = (id: RelicId, effect: string, amount: number) => (run: RunState, before: RunState): string | null => {
    const fresh = freshTriggers(run, before, id);
    return fresh.length === 1 && fresh[0]!.effect === effect && fresh[0]!.amount === amount ? null : `${id} told ${JSON.stringify(fresh)}, expected one ${effect} of ${amount}`;
};
/** The step recorded nothing for `id`. */
const poolQuiet = (id: RelicId) => (run: RunState, before: RunState): string | null => {
    const fresh = freshTriggers(run, before, id);
    return fresh.length === 0 ? null : `${id} told ${JSON.stringify(fresh)}, expected nothing`;
};
/** Exactly `count` cards lit, each face down and beside a card of the matched pair. */
const litBeside = (pairKey: string, count: number) => (run: RunState): string | null => {
    const board = run.board!;
    const beside = new Set(
        board.tiles.flatMap((t, index) => (t.pairKey === pairKey ? orthogonalNeighbourIndices(index, board.columns, board.tiles.length, board.fold).map((cell) => board.tiles[cell]!.id) : []))
    );
    const lit = run.lanternLitTileIds;
    const fits = lit.every((id) => beside.has(id) && board.tiles.find((t) => t.id === id)?.state === 'hidden');
    return lit.length === count && fits ? null : `lit ${lit.join(',')}, expected ${count} face-down card(s) beside ${pairKey}`;
};
/** The trait relics' floor: eight pairs over two elements in a checkerboard, so no match pops a neighbour. */
const TRAIT_RELIC_FLOOR = ['a:e b:t c:e d:t', 'e:t f:e g:t h:e', 'a:e b:t c:e d:t', 'e:t f:e g:t h:e'] as const;
const traitRelicRoom = (relics: RelicId[], pairKey: string, kind: TileTraitKind, misses = 3): RunState =>
    room(TRAIT_RELIC_FLOOR, { misses, run: { relics, gold: 0, runRulesVersion: RELIC_POOL_FROM }, tiles: withTrait(pairKey, kind) });
const turnsAre = (n: number) => (run: RunState) => (run.turnsThisFloor === n ? null : `turns ${run.turnsThisFloor}, expected ${n}`);
const paid = (run: RunState, before: RunState): number => run.stats.totalScore - before.stats.totalScore;
/**
 * The match pays `delta` against the same match played on `plain(before)` - the room with the
 * thing under test taken away - so a room states a difference instead of a total it would have to
 * keep in step with every other scoring rule.
 */
const matchPaysBeside =
    (pairKey: string, delta: number, plain: (before: RunState) => RunState) =>
    (run: RunState, before: RunState): string | null => {
        const without = plain(before);
        const plainRun = playTestHallStep(without, { do: 'match', pairKey });
        if (!plainRun) return `the plain match of ${pairKey} could not be played`;
        const difference = paid(run, before) - paid(plainRun, without);
        return difference === delta ? null : `paid ${paid(run, before)} against ${paid(plainRun, without)} plain (${difference}), expected ${delta}`;
    };
const withoutMutators = (run: RunState): RunState => ({ ...run, activeMutators: [] });
/** The board inspector's "a way left to finish": no issue, and a route to the clear. */
const finishable = (run: RunState): string | null => {
    const report = inspectRunFairness(run);
    return report.issues.length === 0 && report.hasCompletionRoute ? null : `fairness: ${report.issues.map((i) => i.code).join(',') || 'no completion route'}`;
};
const journaledOneTurn = (run: RunState, before: RunState): string | null => {
    const added = (run.gameplayCommandJournal ?? []).slice((before.gameplayCommandJournal ?? []).length);
    return added.length === 1 && added[0]?.type === 'board.turn_resolve' ? null : `journaled ${added.map((c) => c.type).join(',') || 'nothing'}`;
};
const scheduled = (run: RunState) => pickFloorScheduleEntry(run.runSeed, run.runRulesVersion, run.board?.level ?? 0, run.gameMode);

// ---- The rooms --------------------------------------------------------------------------------

// ---- Realms -----------------------------------------------------------------------------------

/** Whether a pair is off the board (matched or popped). */
const carvedGone = (r: RunState, key: string) => (r.board?.tiles ?? []).filter((t) => t.pairKey === key).every((t) => t.state !== 'hidden');

const tileById = (run: RunState, id: string): Tile | undefined => (run.board?.tiles ?? []).find((t) => t.id === id);
const realmRun = (realmId: NonNullable<RunState['realmId']>, realmSeverity: NonNullable<RunState['realmSeverity']>, extra: Partial<RunState> = {}): Partial<RunState> => ({
    realmId,
    realmSeverity,
    realmWeatherThisFloor: 0,
    realmReactionsThisFloor: 0,
    realmDousedThisFloor: 0,
    realmBurnoutsThisFloor: 0,
    realmVinesCutThisFloor: 0,
    realmFrozenThisFloor: 0,
    realmLitTileIds: [],
    realmPeaksThisFloor: 0,
    realmSecondaryId: null,
    lastRealmEvent: null,
    ...extra
});
const realmEventIs = (kind: NonNullable<RunState['lastRealmEvent']>['kind']) => (run: RunState) =>
    run.lastRealmEvent?.kind === kind ? null : `the realm's last event was ${run.lastRealmEvent?.kind ?? 'nothing'}, expected ${kind}`;
const goldIs = (n: number) => (run: RunState) => (runGold(run) === n ? null : `gold ${runGold(run)}, expected ${n}`);
const frostIs = (id: string, n: number | undefined) => (run: RunState) =>
    tileById(run, id)?.frost === n ? null : `${id} frost ${tileById(run, id)?.frost}, expected ${n}`;
// A checkerboard of two suits: no card touches one of its own suit, so a match takes its own pair
// and nothing else, and a room can count turns without a pop clearing pairs it means to play.
const EIGHT_PAIRS = ['a:e b:t c:e d:t', 'f:t e:e h:t g:e', 'c:e d:t a:e b:t', 'h:t g:e f:t e:e'];
/**
 * The same board in other elements (`element-alchemy-rules.ts`): a card is untouched by its own
 * element and by the one it puts out, so a room about fire is dealt grove and frost cards, and a
 * room about frost grove and water cards.
 */
const EIGHT_PAIRS_GROWN = EIGHT_PAIRS.map((row) => row.replace(/:e/g, ':m').replace(/:t/g, ':b'));
const EIGHT_PAIRS_THAWED = EIGHT_PAIRS.map((row) => row.replace(/:e/g, ':m'));
/**
 * The resonance rooms' floor (`element-resonance-rules.ts`): fire and water along the top and the
 * bottom, grove and frost between them. On a realm floor a plain match takes its own pair and
 * nothing else; only a reaction bursts more (`elementPopSpec`).
 */
const SIX_ELEMENTS = ['a:e b:t a:e b:t', 'e:m f:b e:m f:b', 'c:e d:t c:e d:t'];
const resonanceIs = (suit: TileSuit, stacks: number) => (run: RunState) =>
    (run.elementResonance?.[suit] ?? 0) === stacks ? null : `${suit} resonance ${run.elementResonance?.[suit] ?? 0}, expected ${stacks}`;
const streakIs = (suit: TileSuit | null, links = 0) => (run: RunState) =>
    (suit === null ? run.elementStreak == null : run.elementStreak?.suit === suit && run.elementStreak.links === links)
        ? null
        : `streak ${JSON.stringify(run.elementStreak ?? null)}, expected ${suit ? `${suit} x${links}` : 'none'}`;
const chargeIs = (id: string, charge: number) => (run: RunState) =>
    tileCharge(tileById(run, id)) === charge ? null : `${id} charge ${tileCharge(tileById(run, id))}, expected ${charge}`;
const reactedOnce = (kind: NonNullable<RunState['lastRealmEvent']>['kind'], potency: number) =>
    expectAll(
        realmEventIs(kind),
        (r) => (r.lastRealmEvent?.potency === potency ? null : `potency ${r.lastRealmEvent?.potency}, expected ${potency}`),
        (r) => ((r.elementReactionsThisFloor ?? 0) === 1 ? null : `reactions ${r.elementReactionsThisFloor}`)
    );

const BASE_TEST_HALL_ROOMS: readonly TestHallRoom[] = [
    ...(['survive', 'study', 'score'] as const).map((preference): TestHallRoom => ({
        id: `camp-${preference}`,
        title: `Camp: ${preference}`,
        mechanic: 'The selected camp preference buys one affordable reward automatically, without a shop stop.',
        graphMechanicIds: ['progression.store_stop', 'economy.gold'],
        tryThis: 'Clear floor 3 and advance. The chosen spending policy supplies the next floor.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, misses: 4, run: { gold: 20, campPreference: preference } }),
        script: [
            { step: { do: 'clear' }, says: 'camp floor clears', expect: statusIs('levelComplete') },
            { step: { do: 'advance' }, says: 'one preferred reward is funded', expect: (r, b) => {
                // Survive buys a miss while the bank has room (rules 73 grow it with the floor), Deep Pockets once it is full.
                const bankFull = (missesLeft(b) ?? 0) >= missBankCap(b);
                const id = preference === 'survive' ? (bankFull ? 'deep_pockets' : 'miss') : preference === 'study' ? 'long_look' : 'gilded_chain';
                return r.board?.level === 4 && r.storePurchases?.[id] === 1 ? null : `preferred reward ${id} missing`;
            } }
        ]
    })),
    {
        id: 'featured-amplified-reaction', title: 'Featured elemental circuit',
        mechanic: 'Two matching element pairs prime a reaction; the catalyst secures the featured score reward.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Match a, then c, then b: Fire, Fire, Water.',
        build: () => room(SIX_ELEMENTS, { board: { featuredObjectiveId: 'amplified_reaction' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'first primer', expect: streakIs('ember', 1) },
            { step: { do: 'match', pairKey: 'c' }, says: 'second primer', expect: streakIs('ember', 2) },
            { step: { do: 'match', pairKey: 'b' }, says: 'goal secured by Steam', expect: r => r.amplifiedGoalThisFloor ? null : 'goal not secured' },
            { step: { do: 'clear' }, says: 'featured reward pays on clear', expect: r => r.lastLevelResult?.featuredObjectiveCompleted ? null : 'featured reward missing' }
        ]
    },
    {
        id: 'featured-calm-reaction', title: 'Featured Water and Ice ribbon',
        mechanic: 'Water, Water, Ice makes Freeze-over and secures the calm-hazards featured score reward.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Match a, then c, then b: Water, Water, Ice.',
        build: () => room(SIX_ELEMENTS.map(row => row.replace(/:e/g, ':t').replace(/b:t/g, 'b:b').replace(/d:t/g, 'd:b')), { board: { featuredObjectiveId: 'calm_reaction' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'first Water primer', expect: streakIs('tide', 1) },
            { step: { do: 'match', pairKey: 'c' }, says: 'second Water primer', expect: streakIs('tide', 2) },
            { step: { do: 'match', pairKey: 'b' }, says: 'Freeze-over calms hazards', expect: r => r.calmGoalThisFloor && (r.realmStillTurns ?? 0) > 0 ? null : 'realm not calmed' },
            { step: { do: 'clear' }, says: 'featured reward pays on clear', expect: r => r.lastLevelResult?.featuredObjectiveCompleted ? null : 'featured reward missing' }
        ]
    },
    {
        id: 'resident-greeting',
        title: 'Meet the torchbearer',
        mechanic: 'The resident beside the tools has a name and a conversation. Saying hello is free, once per floor; the torchbearer gives one peek.',
        graphMechanicIds: ['feedback.gameplay_hud', 'power.peek'],
        tryThis: 'Open the torchbearer beside the tools. Say hello, read his reply and check your peek count. Close the conversation to return to the cards.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: { floorCurioId: 'nervous_torchbearer', floorCurioGreeted: false, peekCharges: 1 } }),
        script: [{ step: { do: 'greet' }, says: 'the resident has been greeted and adds one peek without taking a turn', expect: (r, b) => r.floorCurioGreeted && r.peekCharges === b.peekCharges + 1 && r.stats.tries === b.stats.tries ? null : 'greeting did not pay one free peek' }]
    },
    ...([
        ['element-single-fire', 'Fire', 'e', 'b', 'scorch'],
        ['element-single-water', 'Water', 't', 'b', 'wash'],
        ['element-single-frost', 'Frost', 'b', 't', 'freeze'],
        ['element-single-grove', 'Grove', 'm', 'e', 'entangle']
    ] as const).map(([id, name, suit, neighbour, kind]): TestHallRoom => ({
        id, title: `${name}: every pair casts`,
        mechanic: 'One elemental pair, no pop and no built-up combo: the cast acts and leaves persistent ground.',
        graphMechanicIds: ['board.element_groups'],
        tryThis: 'Match a in the top-left corner. Watch the nearby cards and the ground left behind. Open Casts for the rules.',
        build: () => room([
            `a:${suit} a:${suit} b:${neighbour} b:${neighbour}`,
            `c:${neighbour} c:${neighbour} d:${neighbour} d:${neighbour}`,
            `e:${neighbour} e:${neighbour} f:${neighbour} f:${neighbour}`,
            `g:${neighbour} g:${neighbour} h:${neighbour} h:${neighbour}`
        ], { run: realmRun('storm', 'calm') }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'one pair casts and paints five ground cells', expect: expectAll(
            realmEventIs(kind),
            (r) => r.board?.matchedPairs === 1 ? null : 'the single pair unexpectedly popped another pair',
            (r) => r.elementCastsThisFloor === 1 ? null : 'single pair did not cast',
            (r) => r.board?.elementalGround?.filter(Boolean).length === 5 ? null : 'ground footprint is missing',
            finishable
        ) }]
    })),
    {
        id: 'pairs',
        title: 'Pairs',
        mechanic: 'A match takes its pair; a miss costs a turn, a miss from the bank and the chain.',
        graphMechanicIds: ['core.board_turn_resolution', 'objective.floor_clear'],
        tryThis: 'Match a, then miss b against c, then clear the floor.',
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m']),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match takes pair a', expect: expectAll(isGone('a'), turnsAre(1), (r) => (r.stats.currentStreak === 1 ? null : `streak ${r.stats.currentStreak}`)) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'the miss spends one miss and resets the chain', expect: expectAll(isStanding('b'), isStanding('c'), missesAre(2), turnsAre(2), (r) => (r.stats.currentStreak === 0 ? null : `streak ${r.stats.currentStreak}`)) },
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'combo-carries',
        title: 'The combo carries',
        mechanic: 'The combo and its whole ladder cross the stairs and keep climbing: the meter you built is the meter the next floor opens on.',
        graphMechanicIds: ['board.chain_chunk_fever', 'progression.run_flow'],
        tryThis: 'Your combo stands at seven. Match, clear the floor and descend: the combo, its tier and its cascade momentum are all still there.',
        build: () => room(['a:e b:t c:m', 'c:m a:e b:t'], { streak: 7, run: { chunkPairsThisChain: 2 } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match adds a link', expect: (r) => (r.stats.currentStreak === 8 ? null : `combo ${r.stats.currentStreak}`) },
            { step: { do: 'clear' }, says: 'the floor clears with the combo standing', expect: expectAll(statusIs('levelComplete'), (r) => (r.stats.currentStreak >= 8 ? null : `combo ${r.stats.currentStreak}`)) },
            {
                step: { do: 'advance' },
                says: 'the next floor opens holding the whole combo, its cascade momentum and its tier',
                expect: expectAll(statusIs('memorize'), (r, b) =>
                    r.stats.currentStreak !== b.stats.currentStreak
                        ? `combo ${b.stats.currentStreak} -> ${r.stats.currentStreak}`
                        : r.chunkPairsThisChain !== b.chunkPairsThisChain
                          ? `cascade momentum ${b.chunkPairsThisChain} -> ${r.chunkPairsThisChain}`
                          : runChainTier(r) !== runChainTier(b)
                            ? `tier ${runChainTier(b)} -> ${runChainTier(r)}`
                            : null)
            }
        ]
    },
    {
        id: 'combo-pays',
        title: 'The combo pays',
        mechanic: 'A match is paid at the ladder\u2019s multiplier - x1 Lone, x2 Clean, x4 Sharp, x8 Fever - and every step the multiplier climbs drops a coin.',
        graphMechanicIds: ['board.chain_chunk_fever', 'feedback.gameplay_hud'],
        tryThis: 'Your combo stands at two. Match a: Clean, paid double, and a coin. Match b: Sharp, paid four times, and another coin. Then miss.',
        build: () => room(['a:e b:t c:m d:b', 'd:b c:m b:t a:e'], { streak: 2, run: { runRulesVersion: COMBO_PAYS_FROM, gold: 0 } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the third link reaches Clean: the match is paid at x2 and a coin drops',
                expect: expectAll(isGone('a'), goldIs(COMBO_RUNG_GOLD), (r) => (runComboMultiplier(r) === 2 ? null : `multiplier x${runComboMultiplier(r)}`))
            },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the fourth reaches Sharp on four pairs: x4, and another coin',
                expect: expectAll(isGone('b'), goldIs(2 * COMBO_RUNG_GOLD), (r) => (runComboMultiplier(r) === 4 ? null : `multiplier x${runComboMultiplier(r)}`))
            },
            {
                step: { do: 'miss', a: 'c-1', b: 'd-1' },
                says: 'the miss drops the multiplier back to x1 and pays nothing',
                expect: expectAll(goldIs(2 * COMBO_RUNG_GOLD), (r) => (runComboMultiplier(r) === 1 ? null : `multiplier x${runComboMultiplier(r)}`))
            }
        ]
    },
    {
        id: 'combo-ends-on-miss',
        title: 'A miss ends the combo',
        mechanic: 'A combo carried down the stairs keeps climbing until a miss, and the miss ends all of it.',
        graphMechanicIds: ['board.chain_chunk_fever', 'core.board_turn_resolution'],
        tryThis: 'You arrive with a combo of twelve at Fever. Match once, then miss.',
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m'], { streak: 12, run: { chunkPairsThisChain: 3 } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the match adds a link to the combo, still at Fever',
                expect: (r) => (r.stats.currentStreak === 13 && runChainTier(r) === 'fever' ? null : `combo ${r.stats.currentStreak}, tier ${runChainTier(r)}`)
            },
            {
                step: { do: 'miss', a: 'b-1', b: 'c-1' },
                says: 'the miss ends the combo, carried links, cascade momentum and all',
                expect: expectAll(missesAre(2), (r) =>
                    r.stats.currentStreak === 0 && r.chunkPairsThisChain === 0 && runChainTier(r) === 'none' ? null : `combo ${r.stats.currentStreak}, cascade ${r.chunkPairsThisChain}`)
            }
        ]
    },
    {
        id: 'miss-bank-edge',
        title: 'The last miss',
        mechanic: 'A miss with misses left spends one; a miss with none ends the run.',
        graphMechanicIds: ['core.board_turn_resolution', 'economy.miss_bank'],
        tryThis: 'Miss twice. The first is your last; the second ends the run.',
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m'], { misses: 1 }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the last miss is spent, the run goes on', expect: expectAll(missesAre(0), statusIs('playing')) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'a miss with none left ends the run', expect: expectAll(statusIs('gameOver'), (r) => (r.runEndReason === 'miss_budget' ? null : `reason ${r.runEndReason}`)) }
        ]
    },
    {
        id: 'chain-earns-miss',
        title: 'Five in a row',
        mechanic: 'Every fifth match in a row earns a miss.',
        graphMechanicIds: ['economy.miss_bank', 'board.chain_chunk_fever', 'feedback.gameplay_hud'],
        tryThis: 'Your chain stands at four. Match any pair: the fifth in a row earns a miss.',
        /*
         * The chain starts at four rather than being played up from nothing. Played up on a small
         * board, the severance drop takes a suit's lone survivor partway through and the "five
         * matches" become four and a pair that is no longer there - a room testing two rules at
         * once, which is what the first version of this one was.
         */
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m'], { misses: 2, streak: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the fifth in a row earns a miss', expect: expectAll(isGone('a'), missesAre(3)) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'a miss spends it again', expect: missesAre(2) }
        ]
    },
    {
        id: 'clean-pop',
        title: 'The Clean pop',
        mechanic: 'At Clean a match pops the one same-suit pair it is touching; below Clean it pops nothing.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Your chain is at two. Match a: it reaches Clean and pops b, which is touching it.',
        build: () => room(['a:e a:e b:e b:e c:e c:e d:e d:e t:t t:t s:t s:t'], { streak: 2 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'Clean pops b and nothing further', expect: expectAll(isGone('a'), isGone('b'), isStanding('c'), isStanding('d')) }
        ]
    },
    {
        id: 'severance-drop',
        title: 'The drop',
        mechanic: 'A suit left unable to pop loses its last pair.',
        graphMechanicIds: ['board.cleanup', 'board.chain_chunk_fever'],
        tryThis: 'Chain at two. Match a: Clean pops b, and c - cut off by tide - drops with nothing touching it.',
        build: () => room(['a:e b:e d:t c:e', 'a:e b:e e:t c:e', 'd:t f:t e:t f:t'], { streak: 2 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'b pops and c drops', expect: expectAll(isGone('b'), isGone('c'), isStanding('d')) }
        ]
    },
    {
        id: 'fever-bridge',
        title: 'The Fever bridge',
        mechanic: 'At Fever a break crosses into the clump its cards were touching, up to four pairs.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Chain at Fever. Match a: the ember clump breaks and the fire bridges into tide.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e e:t f:t', 'd:t c:e e:t f:t'], { streak: 9 }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'b and c break, then the bridge takes tide up to the cap of four',
                expect: (run, before) => {
                    const took = (run.board?.matchedPairs ?? 0) - (before.board?.matchedPairs ?? 0) - 1;
                    if (!gone(run, 'b') || !gone(run, 'c')) return 'the ember clump did not break';
                    if (!['d', 'e', 'f'].some((key) => gone(run, key))) return 'the fire did not bridge into tide';
                    return took <= 5 ? null : `the break took ${took} pairs, past the cap`;
                }
            }
        ]
    },
    {
        id: 'bomb',
        title: 'The bomb',
        mechanic: 'Flip a card, bomb it: its pair leaves the board with no miss, no turn, no score.',
        graphMechanicIds: ['power.bomb'],
        tryThis: 'Press Bomb, then choose a card. You can also flip a card first and press Bomb.',
        // Uses the normal starting inventory, so this room catches an unreachable starter bomb.
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m']),
        script: [
            { step: { do: 'flip', tileId: 'b-1' }, says: 'one card face up lights the bomb', expect: (r) => (bombTargetTileId(r) === 'b-1' ? null : 'the bomb is not aimed at the flipped card') },
            { step: { do: 'bomb' }, says: 'pair b is gone, nothing else moved', expect: expectAll(isGone('b'), missesAre(3), turnsAre(0), (r) => (r.bombCharges === 0 ? null : `bombs ${r.bombCharges}`)) }
        ]
    },
    {
        id: 'meteor-strike',
        title: 'The meteor',
        mechanic: 'A meteor called on a card takes every pair it lands within reach of, partners and all, with no turn, no miss and no score.',
        graphMechanicIds: ['inventory.meteor_charge'],
        tryThis: 'Press Meteor, then choose the top-left card: it and its three neighbours go, and their partners with them.',
        build: () => room(['a:e b:t c:m d:b e:e', 'f:t g:e h:b i:m j:t', 'a:e b:t c:m d:b e:e', 'f:t g:e h:b i:m j:t'], { run: { meteorCharges: 1, meteorArmed: true } }),
        script: [
            {
                step: { do: 'meteor', tileId: 'a-1' },
                says: 'the corner and the three cards touching it go, with their partners across the board',
                expect: expectAll(isGone('a'), isGone('b'), isGone('f'), isGone('g'), isStanding('c'), isStanding('h'), missesAre(3), turnsAre(0), (r) =>
                    r.meteorCharges === 0 && r.board?.matchedPairs === 4 ? null : `meteors ${r.meteorCharges}, matched ${r.board?.matchedPairs}`)
            }
        ]
    },
    {
        id: 'meteor-shard',
        title: 'The meteor shard',
        mechanic: 'Matching the pair that carries a meteor shard earns a meteor; a meteor that takes the last pairs clears the floor.',
        graphMechanicIds: ['findable.meteor_shard', 'inventory.meteor_charge', 'objective.floor_clear'],
        tryThis: 'Match a, the pair with the amber comet: a meteor is yours. Call it on b to take b and c and clear the floor.',
        build: () =>
            room(['a:e b:t c:m', 'c:m a:e b:t'], {
                run: { meteorCharges: 0 },
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, findableKind: 'meteor_shard' as const } : t))
            }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the shard pays a meteor', expect: (r) => (r.meteorCharges === 1 ? null : `meteors ${r.meteorCharges}`) },
            { step: { do: 'meteor', tileId: 'b-1' }, says: 'the meteor takes the last two pairs and the floor is clear', expect: expectAll(isGone('b'), isGone('c'), statusIs('levelComplete')) }
        ]
    },
    {
        id: 'bomb-last-pair',
        title: 'The bomb and the last pair',
        mechanic: 'A bomb never takes the floor\'s last pair: that pair is the clear.',
        graphMechanicIds: ['power.bomb', 'objective.floor_clear'],
        tryThis: 'One real pair and a joker left. Flip a card: the Bomb stays dark. Match the pair instead.',
        build: () =>
            room(['a:e b:t', 'a:e b:t'], {
                run: { bombCharges: 1 },
                board: { matchedPairs: 1, rows: 3 },
                tiles: (tiles) => [
                    ...tiles.map((t) => (t.pairKey === 'a' ? { ...t, state: 'matched' as const } : t)),
                    tile('joker', WILD_PAIR_KEY, 'bone')
                ]
            }),
        script: [
            { step: { do: 'flip', tileId: 'b-1' }, says: 'the bomb has no target on the last pair', expect: (r) => (bombTargetTileId(r) === null ? null : 'the bomb would take the last pair') }
        ]
    },
    {
        id: 'crucible',
        title: 'The crucible',
        mechanic: 'Flip a card and use the crucible: its pair melts with no miss, turn or score, and every other face-down pair of its element is recast as the element it puts out, new faces in the same cells.',
        graphMechanicIds: ['inventory.crucible_charge'],
        tryThis: 'Flip a Fire card and press Crucible. Its pair melts, and the other Fire pair turns to Frost with faces you have never seen.',
        build: () => room(['a:e b:t c:e d:m', 'c:e d:m a:e b:t'], { run: { crucibleCharges: 1 } }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'one card face up readies the crucible', expect: (r) => (crucibleTargetTileId(r) === 'a-1' ? null : 'the crucible is not aimed at the flipped card') },
            {
                step: { do: 'crucible' },
                says: 'pair a melts; pair c is Frost now, under new faces; Water and Grove stand untouched',
                expect: expectAll(isGone('a'), isStanding('b'), isStanding('d'), missesAre(3), turnsAre(0), (r) => {
                    const tiles = r.board?.tiles ?? [];
                    if (tiles.some((t) => t.state === 'hidden' && t.suit === 'ember')) return 'a Fire card is still face down';
                    const recast = tiles.filter((t) => t.pairKey.includes('crucible'));
                    if (recast.length !== 2 || recast.some((t) => t.suit !== 'bone' || t.state !== 'hidden')) return `recast ${recast.map((t) => t.suit).join(',')}`;
                    if (recast.some((t) => t.symbol === 'C')) return 'the recast pair kept its old face';
                    return r.crucibleCharges === 0 && r.board?.matchedPairs === 1 ? null : `crucibles ${r.crucibleCharges}, matched ${r.board?.matchedPairs}`;
                })
            }
        ]
    },
    {
        id: 'crucible-last-pair',
        title: 'The crucible and the last pair',
        mechanic: 'A crucible never melts the floor\'s last pair: that pair is the clear.',
        graphMechanicIds: ['inventory.crucible_charge', 'objective.floor_clear'],
        tryThis: 'One real pair and a joker left. Flip a card: the Crucible stays dark. Match the pair instead.',
        build: () =>
            room(['a:e b:t', 'a:e b:t'], {
                run: { crucibleCharges: 1 },
                board: { matchedPairs: 1, rows: 3 },
                tiles: (tiles) => [
                    ...tiles.map((t) => (t.pairKey === 'a' ? { ...t, state: 'matched' as const } : t)),
                    tile('joker', WILD_PAIR_KEY, 'bone')
                ]
            }),
        script: [
            { step: { do: 'flip', tileId: 'b-1' }, says: 'the crucible has no target on the last pair', expect: (r) => (crucibleTargetTileId(r) === null ? null : 'the crucible would melt the last pair') }
        ]
    },
    {
        id: 'curio',
        title: 'The curio',
        mechanic: 'Matching the pair that carries a Curio puts a curio item in your hand; this one holds a crucible.',
        graphMechanicIds: ['findable.curio', 'inventory.crucible_charge'],
        tryThis: 'Match a, the pair with the violet ring: a Crucible is yours. Flip b and melt it.',
        build: () =>
            room(['a:e b:t c:t', 'c:t a:e b:t'], {
                // Rules 66: a Curio held only crucibles then, so the room's draw is pinned at every reseed.
                run: { crucibleCharges: 0, runRulesVersion: 66 },
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, findableKind: 'curio' as const } : t))
            }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the curio holds a crucible', expect: (r) => (r.crucibleCharges === 1 && r.lastCurioDrop?.item === 'crucible' ? null : `crucibles ${r.crucibleCharges}`) },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'a Water card face up readies it', expect: (r) => (crucibleTargetTileId(r) === 'b-1' ? null : 'the crucible is not aimed') },
            {
                step: { do: 'crucible' },
                says: 'pair b melts, and the other Water pair turns to Fire',
                expect: expectAll(isGone('b'), (r) => {
                    const recast = (r.board?.tiles ?? []).filter((t) => t.pairKey.includes('crucible'));
                    return recast.length === 2 && recast.every((t) => t.suit === 'ember') ? null : `recast ${recast.map((t) => t.suit).join(',')}`;
                })
            }
        ]
    },
    {
        id: 'storm-glass',
        title: 'The storm glass',
        mechanic: 'Break the storm glass on a realm floor with nothing face up: the realm\'s peak strikes now, on top of its clock, and the cards a moving storm moved stay lit until your next flip.',
        graphMechanicIds: ['inventory.storm_glass_charge', 'board.realm_weather'],
        tryThis: 'A calm tide floor, where the weather never comes by itself. Press Storm Glass: a springtide runs two columns, and the cards it carried show their faces until you flip.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('tide', 'calm', { stormGlassCharges: 1 }) }),
        script: [
            {
                step: { do: 'stormGlass' },
                says: 'the springtide runs, the clock keeps its count, and what it moved is lit',
                expect: expectAll(realmEventIs('springtide'), (r) => {
                    const lit = r.realmLitTileIds ?? [];
                    if (lit.length === 0) return 'nothing it moved is lit';
                    if ((r.realmWeatherThisFloor ?? 0) !== 0) return `the clock moved to ${r.realmWeatherThisFloor}`;
                    if (lit.some((id) => r.board?.tiles.find((t) => t.id === id)?.state !== 'hidden')) return 'a lit card is not face down';
                    return r.stormGlassCharges === 0 ? null : `glasses ${r.stormGlassCharges}`;
                })
            },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a flip puts the lights out', expect: (r) => ((r.realmLitTileIds ?? []).length === 0 ? null : 'the storm lights outlived the flip') }
        ]
    },
    {
        id: 'storm-glass-dark',
        title: 'The storm glass with no realm',
        mechanic: 'Off a realm floor there is no weather to call: the storm glass stays dark, and so it does with a card face up.',
        graphMechanicIds: ['inventory.storm_glass_charge'],
        tryThis: 'No realm here: the Storm Glass will not break. Neither will it on a tide floor while a card is face up.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: { stormGlassCharges: 1 } }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'no realm, a card up: the glass is dark', expect: (r) => (canBreakStormGlass(r) || canBreakStormGlass({ ...r, board: { ...r.board!, flippedTileIds: [] } }) ? 'the glass would break off a realm' : null) }
        ]
    },
    {
        id: 'still-bell',
        title: 'The still bell',
        mechanic: 'Ring the still bell on a realm floor where cards are held: every frozen and vined card is let go, and the realm answers with one strike of its everyday weather, its clock untouched.',
        graphMechanicIds: ['inventory.still_bell_charge', 'board.realm_weather'],
        tryThis: 'A frost floor with a frozen pair and a vined one. Press Bell: both go free, and a blizzard answers.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], {
                run: realmRun('frost', 'calm', { stillBellCharges: 1 }),
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, frost: 2 } : t.pairKey === 'b' ? { ...t, vined: true } : t))
            }),
        script: [
            {
                step: { do: 'stillBell' },
                says: 'pairs a and b go free, the blizzard answers, and the clock keeps its count',
                expect: expectAll(realmEventIs('blizzard'), (r) => {
                    const tiles = r.board?.tiles ?? [];
                    if (tiles.some((t) => (t.pairKey === 'a' && (t.frost ?? 0) > 0) || (t.pairKey === 'b' && t.vined))) return 'a held card stayed held';
                    if ((r.realmWeatherThisFloor ?? 0) !== 0) return `the clock moved to ${r.realmWeatherThisFloor}`;
                    return r.stillBellCharges === 0 ? null : `bells ${r.stillBellCharges}`;
                })
            }
        ]
    },
    {
        id: 'still-bell-quiet',
        title: 'The still bell with nothing held',
        mechanic: 'The still bell only rings when the realm is holding cards: on a free board, or off a realm floor, it stays silent.',
        graphMechanicIds: ['inventory.still_bell_charge'],
        tryThis: 'A frost floor with nothing frozen: the Bell will not ring.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: realmRun('frost', 'calm', { stillBellCharges: 1 }) }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'nothing held: the bell is silent, with or without a card up', expect: (r) => (canRingStillBell(r) || canRingStillBell({ ...r, board: { ...r.board!, flippedTileIds: [] } }) ? 'the bell would ring over a free board' : null) }
        ]
    },
    {
        id: 'misers-purse-offer',
        title: "The Miser's Purse on offer",
        mechanic: "A Curio offers the Miser's Purse; it waits in the dock until you take it up. Taken, it is yours for the run, and a full bank gives up its soonest miss.",
        graphMechanicIds: ['inventory.relics', 'economy.miss_bank'],
        tryThis: "A full bank of four and a purse on offer. Press Purse: it is yours, and the bank holds three.",
        // Floor 1, where the bank holds four: from rules 73 the cap grows with the floor (`miss-bank.ts`).
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 1, misses: 4, run: { misersPurseOffers: 1 } }),
        script: [
            {
                step: { do: 'takePurse' },
                says: 'the purse is taken up, and the bank gives up a slot',
                expect: (r) =>
                    (r.relics ?? []).includes('misers_purse') && r.misersPurseOffers === 0 && missBankCap(r) === missBankCap({ ...r, relics: [] }) - 1 && missesLeft(r) === missBankCap(r)
                        ? null
                        : `relics ${String(r.relics)}, misses ${missesLeft(r)}, cap ${missBankCap(r)}`
            }
        ]
    },
    {
        id: 'misers-purse',
        title: "The Miser's Purse",
        mechanic: "A relic found in a Curio: every floor clear pays twice the gold, and the miss bank holds one fewer.",
        graphMechanicIds: ['inventory.relics', 'economy.gold', 'economy.miss_bank'],
        tryThis: "Carry the purse and clear the floor: the clear says what the purse doubled, and the bank has a slot less.",
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2, run: { relics: ['misers_purse'], gold: 0 } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear pays double gold into the purse, and the bank holds one fewer',
                expect: (r) => {
                    const gold = r.lastLevelResult?.goldEarned ?? 0;
                    if (!r.lastLevelResult?.goldDoubled) return 'the clear did not say the purse doubled it';
                    if (gold <= 0 || gold % 2 !== 0) return `a doubled clear paid ${gold}`;
                    if (runGold(r) !== gold) return `the purse holds ${runGold(r)} after a clear of ${gold}`;
                    return missBankCap(r) === missBankCap({ ...r, relics: [] }) - 1 ? null : `the bank holds ${missBankCap(r)}`;
                }
            }
        ]
    },
    {
        id: 'cartographer-turn',
        title: 'The deck beneath turns',
        mechanic: 'The Cartographer, the Deep\u2019s boss, is dealt two decks deep; every third match the lower deck turns a quarter, each ring of cells carrying its waiting cards a quarter of the way round, clockwise.',
        graphMechanicIds: ['hazard.cartographer', 'board.layers'],
        tryThis: 'x waits under the two top corners. Match a, b and c: the outer ring turns, and x-1 comes up two cells along, x-2 down the right side.',
        build: () => {
            const run = room(['p:e a:t a:t q:e', 'b:m b:m c:b c:b', 'p:e d:t d:t q:e'], { level: 40, misses: 6, board: { floorArchetypeId: 'cartographer_hall', floorTag: 'boss' } });
            const board = run.board!;
            const card = (half: 1 | 2): Tile => ({ ...board.tiles[0]!, id: `x-${half}`, pairKey: 'x', state: 'hidden', suit: 'moss' });
            const beneath: (Tile | null)[] = board.tiles.map(() => null);
            beneath[0] = card(1);
            beneath[3] = card(2);
            return { ...run, board: { ...board, beneath, pairCount: board.pairCount + 1, layerKey: 'cartographer-hall' } };
        },
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'one match', expect: (r) => ((r.cartographerTurnsThisFloor ?? 0) === 0 ? null : 'turned early') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: (r) => ((r.cartographerTurnsThisFloor ?? 0) === 0 ? null : 'turned early') },
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'the third match turns the deck beneath',
                expect: (r) => (r.cartographerTurnsThisFloor === 1 && (r.board?.tiles[2]?.id === 'x-1' || r.board?.beneath?.[2]?.id === 'x-1') && (r.board?.tiles[11]?.id === 'x-2' || r.board?.beneath?.[11]?.id === 'x-2') ? null : `turns ${String(r.cartographerTurnsThisFloor)}, under ${(r.board?.beneath ?? []).map((c, i) => (c ? `${i}:${c.id}` : '')).filter(Boolean).join(' ')}`)
            }
        ]
    },
    {
        id: 'cartographer-pin',
        title: 'A pin holds the deck beneath',
        mechanic: 'A cell whose top card is pinned keeps what lies under it when the Cartographer\u2019s deck turns; the ring turns round it.',
        graphMechanicIds: ['hazard.cartographer', 'power.pin'],
        tryThis: 'Pin p-1 over x-1 and match three times: x-1 stays under the pin, and x-2 moves on round the ring.',
        build: () => {
            const run = room(['p:e a:t a:t q:e', 'b:m b:m c:b c:b', 'p:e d:t d:t q:e'], { level: 40, misses: 6, board: { floorArchetypeId: 'cartographer_hall', floorTag: 'boss' } });
            const board = run.board!;
            const card = (half: 1 | 2): Tile => ({ ...board.tiles[0]!, id: `x-${half}`, pairKey: 'x', state: 'hidden', suit: 'moss' });
            const beneath: (Tile | null)[] = board.tiles.map(() => null);
            beneath[0] = card(1);
            beneath[3] = card(2);
            return { ...run, board: { ...board, beneath, pairCount: board.pairCount + 1, layerKey: 'cartographer-hall' } };
        },
        script: [
            { step: { do: 'pin', tileId: 'p-1' }, says: 'p-1 carries a pin', expect: (r) => (r.pinnedTileIds.includes('p-1') ? null : 'p-1 is not pinned') },
            { step: { do: 'match', pairKey: 'a' }, says: 'one match', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'the deck turns round the pinned cell',
                expect: (r) => (r.cartographerTurnsThisFloor === 1 && r.board?.beneath?.[0]?.id === 'x-1' && (r.board?.tiles[11]?.id === 'x-2' || r.board?.beneath?.[11]?.id === 'x-2') ? null : `turns ${String(r.cartographerTurnsThisFloor)}, under ${(r.board?.beneath ?? []).map((c, i) => (c ? `${i}:${c.id}` : '')).filter(Boolean).join(' ')}`)
            }
        ]
    },
    {
        id: 'keeper-swap',
        title: 'Rooms swap on turn four',
        mechanic: 'The Keeper of Halls, the Living Dungeon\u2019s boss, is a Fold whose rooms swap sides every fourth resolved turn; each card keeps its place inside its room.',
        graphMechanicIds: ['hazard.keeper', 'board.fold'],
        tryThis: 'Three turns in: miss once, and the left room and the right room trade sides. a-1 is two columns over, in the same place in its room.',
        build: () => room(['a:e b:t c:m d:b', 'c:m d:b a:e b:t', 'e:e f:t e:e f:t'], { level: 24, misses: 4, board: { floorArchetypeId: 'keeper_hall', floorTag: 'boss', fold: { afterColumn: 1, doorRows: [1] } }, run: { turnsThisFloor: 3 } }),
        script: [
            {
                step: { do: 'missAny' },
                says: 'the fourth turn swaps the rooms',
                expect: (r, b) => {
                    const at = (run: RunState) => run.board?.tiles.findIndex((t) => t.id === 'a-1') ?? -1;
                    return r.keeperSwapsThisFloor === 1 && at(r) === at(b) + 2 ? null : `swaps ${String(r.keeperSwapsThisFloor)}, a-1 ${at(b)} -> ${at(r)}`;
                }
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'keeper-pin',
        title: 'A pin holds through the swap',
        mechanic: 'A pinned card holds its cell when the Keeper\u2019s rooms swap, and so does the card across from it.',
        graphMechanicIds: ['hazard.keeper', 'power.pin'],
        tryThis: 'Pin a-1 and miss on the fourth turn: the rooms swap round it.',
        build: () => room(['a:e b:t c:m d:b', 'c:m d:b a:e b:t', 'e:e f:t e:e f:t'], { level: 24, misses: 4, board: { floorArchetypeId: 'keeper_hall', floorTag: 'boss', fold: { afterColumn: 1, doorRows: [1] } }, run: { turnsThisFloor: 3 } }),
        script: [
            { step: { do: 'pin', tileId: 'a-1' }, says: 'a-1 carries a pin', expect: (r) => (r.pinnedTileIds.includes('a-1') ? null : 'a-1 is not pinned') },
            {
                step: { do: 'missAny' },
                says: 'the rooms swap, and a-1 stays where it was',
                expect: (r, b) => {
                    const at = (run: RunState) => run.board?.tiles.findIndex((t) => t.id === 'a-1') ?? -1;
                    return r.keeperSwapsThisFloor === 1 && at(r) === at(b) ? null : `swaps ${String(r.keeperSwapsThisFloor)}, a-1 ${at(b)} -> ${at(r)}`;
                }
            }
        ]
    },
    {
        id: 'warden-past-par',
        title: 'The Warden takes a miss past par',
        mechanic: "On the Warden's floor every turn past par takes a miss from the bank, a match as much as a miss; the turn that clears the floor is the win and costs nothing.",
        graphMechanicIds: ['hazard.warden', 'economy.miss_bank'],
        tryThis: 'Twenty turns in, far past par: match a pair and watch the bank lose one anyway, then clear the hall and win the run.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 60, misses: 4, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { turnsThisFloor: 20 } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a match past par still takes a miss', expect: missesAre(3) },
            {
                step: { do: 'clear' },
                says: 'the clearing turn is the win: no miss, and the run is marked',
                expect: (r) => (r.status === 'levelComplete' && r.wardenOutcome === 'cleared' && missesLeft(r) === 3 ? null : `status ${r.status}, outcome ${String(r.wardenOutcome)}, misses ${missesLeft(r)}`)
            }
        ]
    },
    {
        id: 'warden-redeal',
        title: 'The Warden re-deals on turn five',
        mechanic: "On the Warden's floor every fifth turn deals the face-down cards again among their cells; a pinned card stays where it is.",
        graphMechanicIds: ['hazard.warden'],
        tryThis: 'Pin a-1 and miss once on the fifth turn: the face-down cards are dealt again, the pin holds a-1 in place.',
        build: () =>
            room(['a:e b:t c:m d:b', 'c:m d:b a:e b:t'], { level: 60, misses: 4, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { turnsThisFloor: 4 } }),
        script: [
            { step: { do: 'pin', tileId: 'a-1' }, says: 'a-1 carries a pin', expect: (r) => (r.pinnedTileIds.includes('a-1') ? null : 'a-1 is not pinned') },
            {
                step: { do: 'missAny' },
                says: 'the fifth turn re-deals the face-down cards, and the pinned card stays',
                expect: (r, b) => {
                    if (r.wardenRedealsThisFloor !== 1) return `re-deals ${String(r.wardenRedealsThisFloor)}`;
                    const at = (run: RunState) => run.board?.tiles.findIndex((t) => t.id === 'a-1');
                    return at(r) === at(b) ? null : `a-1 moved from ${at(b)} to ${at(r)}`;
                }
            }
        ]
    },
    {
        id: 'warden-deals-again',
        title: 'Behind the wild door the Warden deals again',
        mechanic: 'Met behind the wild or raging door, the Warden is not beaten by an empty board: it deals fresh pairs into the cleared cells, and the floor goes on.',
        graphMechanicIds: ['hazard.warden'],
        tryThis: 'Clear both pairs of this wild Warden: two fresh pairs are dealt into their cells, and the floor is still yours to finish.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 60, misses: 4, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { realmSeverity: 'wild' } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'one pair taken', expect: statusIs('playing') },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the board is empty, and the Warden deals again',
                expect: (r) => {
                    const hidden = (r.board?.tiles ?? []).filter((t) => t.state === 'hidden').length;
                    return r.status === 'playing' && r.wardenDealsAgainThisFloor === 1 && hidden === 4 ? null : `status ${r.status}, dealt ${String(r.wardenDealsAgainThisFloor)}, hidden ${hidden}`;
                }
            }
        ]
    },
    {
        id: 'warden-hold-waits',
        title: 'The Warden waits on a Hold',
        mechanic: 'While a Hold is held, the complete Warden does not re-deal: the stack is the build it tests.',
        graphMechanicIds: ['hazard.warden', 'power.hold'],
        tryThis: 'Hold, then match on the fifth turn: no re-deal while the Hold is held.',
        build: () => room(['a:e b:t c:m d:b e:e f:t g:m','h:b i:e j:t k:m l:b m:e m:e','l:b k:m j:t i:e h:b g:m f:t','e:e d:b c:m b:t a:e'], { level: 60, misses: 6, streak: 6, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { realmSeverity: 'wild', holdLinks: 6, turnsThisFloor: 4 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold holds', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the fifth turn passes without a re-deal', expect: (r) => ((r.wardenRedealsThisFloor ?? 0) === 0 ? null : `re-deals ${String(r.wardenRedealsThisFloor)}`) }
        ]
    },
    {
        id: 'warden-felled',
        title: 'Twelve held pairs fell the Warden',
        mechanic: 'Behind the wild or raging door the Warden falls to a Hold released at twelve pairs or more: that release is the win, pairs left or not.',
        graphMechanicIds: ['hazard.warden', 'power.hold'],
        tryThis: 'Hold, match twelve pairs, and release: the Warden falls with a pair still on the board.',
        build: () => room(['a:e b:t c:m d:b e:e f:t g:m','h:b i:e j:t k:m l:b m:e m:e','l:b k:m j:t i:e h:b g:m f:t','e:e d:b c:m b:t a:e'], { level: 60, misses: 6, streak: 6, board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' }, run: { realmSeverity: 'wild', holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold holds', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            ...['a','b','c','d','e','f','g','h','i','j','k','l'].map((pairKey) => ({ step: { do: 'match' as const, pairKey }, says: `hold the ${pairKey} pair`, expect: statusIs('playing') })),
            {
                step: { do: 'release' },
                says: 'a release of twelve fells the Warden',
                expect: (r) => (r.status === 'levelComplete' && r.wardenFelled && r.wardenOutcome === 'cleared' ? null : `status ${r.status}, felled ${String(r.wardenFelled)}, outcome ${String(r.wardenOutcome)}`)
            }
        ]
    },
    {
        id: 'endless-rent-unpaid',
        title: 'Endless: a floor that does not pay its rent',
        mechanic: "Past the Warden every floor owes a score; a clear that pays less than the floor's rent ends the run there.",
        graphMechanicIds: ['hazard.endless_rent'],
        tryThis: 'Clear this two-pair Endless floor with no chain behind you: it cannot pay floor 61\u2019s rent, and the run ends.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 61, run: { endless: true, wardenOutcome: 'cleared' } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear pays less than the rent, and the depths collect',
                expect: (r) => {
                    const paid = r.lastLevelResult?.scoreGained ?? 0;
                    const rent = endlessRentForFloor(61, r.runRulesVersion);
                    if (paid >= rent) return `the floor paid ${paid} of a ${rent} rent`;
                    return r.status === 'gameOver' && r.runEndReason === 'rent_unpaid' ? null : `status ${r.status}, reason ${String(r.runEndReason)}`;
                }
            }
        ]
    },
    {
        id: 'endless-rent-paid',
        title: 'Endless: a long chain pays the rent',
        mechanic: 'A floor whose clear pays its rent lets the Endless run go on.',
        graphMechanicIds: ['hazard.endless_rent', 'board.chain_chunk_fever'],
        tryThis: 'Carry a two-hundred-link chain into floor 61 and clear it: the rent is paid and the run descends.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 61, streak: 200, run: { endless: true, wardenOutcome: 'cleared' } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear pays the rent, and the floor is complete',
                expect: (r) => {
                    const paid = r.lastLevelResult?.scoreGained ?? 0;
                    const rent = endlessRentForFloor(61, r.runRulesVersion);
                    return r.status === 'levelComplete' && paid >= rent ? null : `status ${r.status}, paid ${paid} of ${rent}`;
                }
            }
        ]
    },
    {
        id: 'evolution-at-camp',
        title: 'An evolution at camp',
        mechanic: 'Two relics at rank 3 and the boss\u2019s blueprint for them: the next camp evolves them, for gold, before buying anything else.',
        graphMechanicIds: ['inventory.relic_evolutions', 'progression.store_stop'],
        tryThis: 'Clear floor 27 holding Long Look and the Tallow Candle at rank 3 and the Lantern of Recall blueprint: the camp evolves them.',
        build: () =>
            room(['a:e b:t', 'b:t a:e'], {
                level: 27,
                run: {
                    gold: 60,
                    relics: ['long_look', 'tallow_candle'] as RunState['relics'],
                    storePurchases: { long_look: 3, tallow_candle: 3 },
                    blueprints: ['lantern_of_recall']
                }
            }),
        script: [
            { step: { do: 'clear' }, says: 'the camp floor clears', expect: statusIs('levelComplete') },
            { step: { do: 'advance' }, says: 'the camp evolves the pair into the Lantern of Recall', expect: (r) => ((r.evolutions ?? []).includes('lantern_of_recall') ? null : `evolutions ${String(r.evolutions)}`) }
        ]
    },
    {
        id: 'misers-vault',
        title: "Miser's Vault catches the last miss",
        mechanic: "With the Miser's Vault, once a floor a miss on an empty bank costs gold instead of the run.",
        graphMechanicIds: ['inventory.relic_evolutions', 'economy.miss_bank'],
        tryThis: 'An empty bank and the Vault: miss once and pay ten gold; miss again and the run ends.',
        build: () => room(['a:e b:t c:m', 'a:e b:t c:m'], { level: 27, misses: 0, run: { gold: 25, evolutions: ['misers_vault'] } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the Vault pays the miss', expect: (r) => (r.status === 'playing' && runGold(r) === 25 - MISERS_VAULT_GOLD && r.misersVaultUsedThisFloor ? null : `status ${r.status}, gold ${runGold(r)}`) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'once a floor: the second ends the run', expect: statusIs('gameOver') }
        ]
    },
    {
        id: 'boss-doors',
        title: 'Doors before the boss',
        mechanic: 'The clear before an act boss offers three doors again - calm, wild, raging - and the one you take is how hard the boss fights and what it gives.',
        graphMechanicIds: ['progression.boss_reward'],
        tryThis: 'Clear floor 23: three doors, each naming the boss reward behind it, and no realm picked for you.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 23, run: realmRun('storm', 'calm') }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear before the boss offers three doors, one of each severity',
                expect: (r) => {
                    const doors = r.realmDoors ?? [];
                    if (r.status !== 'levelComplete') return `status ${r.status}`;
                    if (doors.length !== 3 || new Set(doors.map((door) => door.severity)).size !== 3) return `doors ${doors.map((door) => door.severity).join(',')}`;
                    return r.nextRealm ? 'a realm was picked for the player' : null;
                }
            }
        ]
    },
    {
        id: 'boss-raging-blueprint',
        title: 'A raging boss drops a blueprint',
        mechanic: 'An act boss met behind the raging door drops the next blueprint, in order, whichever boss it is.',
        graphMechanicIds: ['progression.boss_reward'],
        tryThis: 'Clear the Deep\u2019s boss on raging with no blueprints yet: it drops the first, the Lantern of Recall.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 40, board: { floorTag: 'boss' }, run: { ...realmRun('storm', 'raging'), blueprints: [] } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the boss drops the first blueprint',
                expect: (r) => (r.blueprints?.length === 1 && r.blueprints[0] === BLUEPRINT_ORDER[0] && r.lastBossReward?.kind === 'blueprint' ? null : `blueprints ${String(r.blueprints)}`)
            }
        ]
    },
    {
        id: 'boss-wild-gold',
        title: 'A wild boss pays gold',
        mechanic: 'An act boss met behind the wild door pays gold on top of the clear; behind the calm door it pays the clear alone.',
        graphMechanicIds: ['progression.boss_reward', 'economy.gold'],
        tryThis: 'Clear the Living Dungeon\u2019s boss on wild: the clear pays its gold, and the boss twelve more.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 24, board: { floorTag: 'boss' }, run: { ...realmRun('storm', 'wild'), gold: 0, blueprints: [] } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the boss pays gold, and no blueprint',
                expect: (r) => (r.lastBossReward?.kind === 'gold' && (r.blueprints ?? []).length === 0 && runGold(r) >= BOSS_WILD_GOLD ? null : `reward ${JSON.stringify(r.lastBossReward)}, gold ${runGold(r)}`)
            }
        ]
    },
    {
        id: 'layers-rise',
        title: 'A pair reveals two beneath',
        mechanic: 'In the Deep some cells hide a second card. When the card on top leaves, the card beneath rises into its cell, face down, and the floor is not done until nothing is left beneath.',
        graphMechanicIds: ['board.layers'],
        tryThis: 'Match the fire pair a: the two bone cards x rise into its cells, face down. Match them, then the rest, and the floor clears.',
        build: () => layeredRoom(['a:e b:t c:m', 'a:e b:t c:m'], ['x:b . .', 'x:b . .'], { level: 25, misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the cards beneath rise into the cells a left', expect: expectAll(risenAt(0, 'x-1'), risenAt(3, 'x-2'), finishable) },
            { step: { do: 'match', pairKey: 'x' }, says: 'the risen pair is a pair like any other', expect: expectAll(isGone('x'), finishable) },
            { step: { do: 'match', pairKey: 'b' }, says: 'one more pair', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'c' }, says: 'nothing waits beneath, so the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'layers-pop-risen',
        title: 'A risen card pops like any other',
        mechanic: 'A card that rose is face down and unknown, and the pop takes it like any card: the lower deck is where the long chains wait.',
        graphMechanicIds: ['board.layers', 'board.chain_chunk_fever'],
        tryThis: 'Match the moss pair c: the fire pair y rises under the fire pair a. Match a, and the pop takes y beside it.',
        build: () => layeredRoom(['a:e a:e b:t b:t', 'c:m c:m d:b d:b'], ['. . . .', 'y:e y:e . .'], { level: 25, misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'c' }, says: 'the fire pair y rises into the cells c left', expect: expectAll(risenAt(4, 'y-1'), risenAt(5, 'y-2')) },
            { step: { do: 'match', pairKey: 'a' }, says: 'the pop takes the risen fire pair beside the match', expect: expectAll(isGone('y'), finishable) }
        ]
    },
    {
        id: 'fold-cross',
        title: 'Cross the doorway',
        mechanic: 'On the Fold a wall splits the board into two rooms. A match made in the doorway sends its pop through into the other room.',
        graphMechanicIds: ['board.fold', 'board.chain_chunk_fever'],
        tryThis: 'Match the fire pair a: one half stands in the doorway, so the fire beside it in the far room (d) goes too.',
        build: () =>
            room(['x:t z:m z:m c:e c:e y:t', 'k:e a:e a:e d:e d:e v:t', 'g:e g:e w:m h:e h:e v:t', 'x:t q:b q:b w:m k:e y:t'], {
                level: 16,
                misses: 4,
                streak: 30,
                board: { fold: FOLD_HALL }
            }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'the pop goes through the doorway into the far room', expect: expectAll(takenFrom(['d']), finishable) }]
    },
    {
        id: 'fold-blocked',
        title: 'Blocked at the doorway',
        mechanic: 'A match anywhere but the doorway keeps its pop on its own side of the wall, even when the pop reaches the doorway itself.',
        graphMechanicIds: ['board.fold'],
        tryThis: 'Match the fire pair a on the top row: the fire beside it goes, right up to the doorway, and stops. Nothing in the far room moves.',
        build: () =>
            room(['x:t a:e a:e c:e c:e y:t', 'k:e k:e k2:e d:e d:e v:t', 'g:e g:e k2:e h:e h:e v:t', 'x:t q:b q:b z:m z:m y:t'], {
                level: 16,
                misses: 4,
                streak: 30,
                board: { fold: FOLD_HALL }
            }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'the pop reaches the doorway and stops at the wall', expect: expectAll(takenFrom(['k2']), leftStanding(['c', 'd', 'h']), finishable) }]
    },
    {
        id: 'gate-omen',
        title: 'The omen walks the Gate',
        mechanic: 'From rules 90 every run has an omen: a Wanderer pair or a mask on each Gate floor from 6 that can hold one, the deep family met early. The hall’s seed draws the Wanderer.',
        graphMechanicIds: ['board.wanderers'],
        seedPinned: 'The omen is drawn from the run seed: the hall seed draws the Wanderer, and another seed may draw the mask.',
        tryThis: 'Floor 6 of this run: one pair is a Wanderer, and the crown names the omen. Match a plain pair; the board keeps a way to finish.',
        build: () => {
            const run = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 6, misses: 4 });
            return { ...run, board: dealWanderers(run.board!, { runSeed: run.runSeed, rulesVersion: run.runRulesVersion }) };
        },
        script: [
            {
                step: { do: 'match', pairKey: 'h' },
                says: 'one Wanderer pair on floor 6, and the crown tells the omen',
                expect: (r) => {
                    const wanderers = new Set(r.board!.tiles.filter((t) => t.wanderer).map((t) => t.pairKey)).size;
                    return wanderers === 1 && gateOmensToldOn(r).join() === 'wanderer' && finishable(r) === null ? null : `wanderers ${wanderers}, told ${gateOmensToldOn(r).join()}`;
                }
            }
        ]
    },
    {
        id: 'gate-omens-remembered',
        title: 'A seasoned Gate holds two omens',
        mechanic: 'From rules 92 the omens grow with the runs a profile has finished: Sleepers join after three, and from the eighth a run walks with two. This run was made by a profile of twelve.',
        graphMechanicIds: ['board.sleepers', 'board.masks'],
        tryThis: 'Floor 6 of a seasoned run: one Sleeper pair and one mask, both named on the crown. Match a plain pair; the board keeps a way to finish.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 6, misses: 4, run: { gateOmens: ['sleeper', 'mask'] } });
            const dealt = dealMasks(dealSleepers(base.board!, { runSeed: base.runSeed, rulesVersion: base.runRulesVersion, omens: base.gateOmens }), { runSeed: base.runSeed, rulesVersion: base.runRulesVersion, omens: base.gateOmens });
            return { ...base, board: dealt };
        },
        script: [
            {
                step: { do: 'match', pairKey: 'h' },
                says: 'one Sleeper pair and one mask, and the crown names both omens',
                expect: (r) => {
                    const sleepers = new Set(r.board!.tiles.filter((t) => t.sleeper).map((t) => t.pairKey)).size;
                    const masks = r.board!.tiles.filter((t) => t.mask != null).length;
                    return sleepers === 1 && masks === 1 && gateOmensToldOn(r).join() === 'sleeper,mask' && finishable(r) === null ? null : `sleepers ${sleepers}, masks ${masks}, told ${gateOmensToldOn(r).join()}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-opposites',
        title: 'Opposites: one picture, two elements',
        mechanic: 'From rules 94 one plain floor of every act changes what makes a pair. On Opposites every pair is one picture in two opposite elements: one card of each pair shows ember for tide, moss for bone, back and face; each is still its true element to every rule.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Every pair here has one card in its opposite colour: match a pair, and its two cards show two elements.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 4, misses: 4 });
            return { ...base, board: dealOpposites(base.board!, base.runSeed) };
        },
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'a pair of one picture in two elements matches, and every pair shows one card in its opposite',
                expect: (r) => {
                    const shown = r.board!.tiles.filter((t) => t.shownSuit != null);
                    const pairs = new Set(r.board!.tiles.map((t) => t.pairKey)).size;
                    const a = r.board!.tiles.filter((t) => t.pairKey === 'a').map((t) => playerVisibleTile(t).suit);
                    return r.board!.matchRule === 'opposites' && shown.length === pairs && a[0] !== a[1] && r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state !== 'hidden') && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, shown ${shown.length} of ${pairs}, a shows ${a.join('/')}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-element-pairs',
        title: 'Element pairs: any two of one colour',
        mechanic: 'From rules 95 a floor’s match rule may be Element pairs: any two plain cards of one element are a pair, whatever the picture, and the backs keep their element hidden. The two cards left behind become one pair, so every pair stays whole.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Turn the ember cards of pairs a and e together: two pictures, one element, one pair. Their partners are a pair now too.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 9, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'element_pairs', base.runSeed) };
        },
        script: [
            {
                step: { do: 'turn', a: 'a-1', b: 'e-1' },
                says: 'two pictures of one element are a pair: no miss, and the cards left behind pair with each other',
                expect: (r, b) => {
                    const turned = r.board!.tiles.filter((t) => t.id === 'a-1' || t.id === 'e-1');
                    const left = r.board!.tiles.filter((t) => t.id === 'a-2' || t.id === 'e-2');
                    return r.stats.mismatches === b.stats.mismatches && turned.every((t) => t.state !== 'hidden') && left.length === 2 && left[0]!.pairKey === left[1]!.pairKey && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, turned ${turned.map((t) => t.state).join('/')}, left ${left.map((t) => t.pairKey).join('/')}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-triples',
        title: 'Triples: the third claims the three',
        mechanic: 'From rules 96 a floor’s match rule may be Triples: three plain pairs are dealt as two threes, each card of a three wearing three pips on its back. Two of a three wait face up and the turn goes on: the third claims all three as one match; any other card is a miss and all three turn back.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Find the cards with three pips. Turn two of one picture: they stay up. Turn a wrong card and all three go down, a miss; turn the third and the three is claimed.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 9, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'triples', base.runSeed) };
        },
        script: [
            {
                step: { do: 'three', miss: true },
                says: 'two of a three wait for the third; a wrong third is one miss, and all three turn back',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.board!.matchRule === 'triples' && r.stats.mismatches === b.stats.mismatches + 1 && three.length === 3 && three.every((t) => t.state === 'hidden' && t.three) && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}`;
                }
            },
            {
                step: { do: 'three' },
                says: 'the third card claims all three as one match, with no miss',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.stats.mismatches === b.stats.mismatches && three.every((t) => t.state !== 'hidden') && r.board!.matchedPairs >= b.board!.matchedPairs + 1 && (r.triplesClaimedThisFloor ?? 0) === 1 && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}, sets ${b.board!.matchedPairs} -> ${r.board!.matchedPairs}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-sequences',
        title: 'Sequences: one, two, three in order',
        mechanic: 'From rules 97 a floor past the Gate may take Sequences: Triples whose cards wear one, two or three pips on their backs, their place in the three. Only a one then a two wait face up for the three; two of a three turned out of order are a miss at once, and the three claims all three.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Find the cards with pips. Turn a two before its one: both go down, a miss. Turn the one, then the two, then the three of one picture: the three is claimed.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 14, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'sequences', base.runSeed) };
        },
        script: [
            {
                step: { do: 'three-out-of-order' },
                says: 'a two turned before its one waits for nothing: a miss at once, and both go back down',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    const places = three.map((t) => t.seq).sort().join('');
                    return r.board!.matchRule === 'sequences' && places === '123' && r.stats.mismatches === b.stats.mismatches + 1 && three.every((t) => t.state === 'hidden') && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, places ${places}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}`;
                }
            },
            {
                step: { do: 'three' },
                says: 'one, two, three of one picture claim all three as one match, with no miss',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.stats.mismatches === b.stats.mismatches && three.every((t) => t.state !== 'hidden') && r.board!.matchedPairs === b.board!.matchedPairs + 1 && (r.triplesClaimedThisFloor ?? 0) === 1 && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}, sets ${b.board!.matchedPairs} -> ${r.board!.matchedPairs}`;
                }
            }
        ]
    },
    {
        id: 'flurry-study',
        title: 'The Flurry: grab pairs while the faces are up',
        mechanic: 'From rules 99 the study of every plain floor past the Gate is a Flurry: two cards of a pair tapped while the faces are shown are claimed at once, through the floor’s own turn; two that are not a pair end the study, with no miss. It stops when half the floor’s pairs are gone.',
        graphMechanicIds: ['board.flurry'],
        tryThis: 'While the faces are up, tap both cards of one picture: they are yours, the study goes on. Then tap two different pictures: the faces go down, no miss, and the floor is memory again.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], {
                level: 14,
                misses: 4,
                run: { runRulesVersion: FLURRY_FROM, status: 'memorize', timerState: { ...createNewRun(0).timerState, memorizeRemainingMs: 20000 } }
            }),
        script: [
            {
                step: { do: 'flurry', a: 'a-1', b: 'a-2' },
                says: 'both cards of a pair, tapped in the study, are claimed at once: matched, no miss, the study still running',
                expect: (r, b) =>
                    r.status === 'memorize' && r.stats.mismatches === b.stats.mismatches && r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state === 'matched') && (r.flurryGrabsThisFloor ?? 0) === 1
                        ? null
                        : `status ${r.status}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, a ${r.board!.tiles.filter((t) => t.pairKey === 'a').map((t) => t.state).join('/')}, grabs ${r.flurryGrabsThisFloor ?? 0}`
            },
            {
                step: { do: 'flurry', a: 'b-1', b: 'c-1' },
                says: 'two that are not a pair end the study: both go back down, and no miss is charged',
                expect: (r, b) =>
                    r.status === 'playing' && r.stats.mismatches === b.stats.mismatches && r.board!.flippedTileIds.length === 0 && r.board!.tiles.filter((t) => t.state === 'hidden').length === b.board!.tiles.filter((t) => t.state === 'hidden').length && finishable(r) === null
                        ? null
                        : `status ${r.status}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, hidden ${b.board!.tiles.filter((t) => t.state === 'hidden').length} -> ${r.board!.tiles.filter((t) => t.state === 'hidden').length}`
            }
        ]
    },
    {
        id: 'wanderers-step',
        title: 'Wanderers step on turn three',
        mechanic: `From the Living Dungeon some pairs are Wanderers: every ${WANDERER_STEP_EVERY_TURNS}rd turn each one face down steps a cell into a face-down neighbour and leaves a footprint for one turn.`,
        graphMechanicIds: ['board.wanderers'],
        tryThis: 'Miss three times with the corner cards: on the third, both halves of the fire pair a step one cell and leave a footprint where they stood. Play one more turn and the footprints are gone.',
        build: () =>
            room(['b:t c:m d:b e:e', 'f:t a:e g:m h:b', 'b:t c:m a:e e:e', 'f:t d:b g:m h:b'], {
                level: 13,
                misses: 6,
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, wanderer: true } : t))
            }),
        script: [
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'one turn: the Wanderers wait', expect: expectAll(wanderersStill(['a-1', 'a-2']), noFootprints) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'two turns: still waiting', expect: expectAll(wanderersStill(['a-1', 'a-2']), noFootprints) },
            {
                step: { do: 'miss', a: 'b-1', b: 'c-1' },
                says: 'the third turn: each Wanderer steps one cell and leaves a footprint',
                expect: expectAll(wanderersStepped(['a-1', 'a-2']), finishable)
            },
            { step: { do: 'match', pairKey: 'h' }, says: 'one turn later the footprints are gone', expect: expectAll(noFootprints, wanderersStill(['a-1', 'a-2']), finishable) }
        ]
    },
    {
        id: 'learned-rule',
        title: 'It learned you',
        mechanic: 'From floor 41 every floor tells one rule from a fixed table about the element the run matched most - masks, Wanderers or Sleepers land on it; a rule only chooses which pairs a dealer lands on, never how many.',
        graphMechanicIds: ['board.learned_rule'],
        tryThis: 'You have matched Water most. Clear floor 40: floor 41 says what it learned, and the masks, the Wanderers or the Sleepers it names are Water.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 40, misses: 4, run: { elementResonance: { tide: 12 } } }),
        script: [
            { step: { do: 'clear' }, says: 'floor 40 clears', expect: statusIs('levelComplete') },
            {
                step: { do: 'advance' },
                says: 'floor 41 is told a rule of the table, and the dealer it names lands on Water',
                expect: (r) => {
                    const rule = r.learnedRule;
                    if (!rule || rule.suit !== 'tide') return `rule ${JSON.stringify(rule)}`;
                    const named = (r.board?.tiles ?? []).filter((tile) => (rule.id === 'masked_suit' ? tile.mask != null : rule.id === 'wandering_suit' ? tile.wanderer === true : tile.sleeper === true));
                    return named.some((tile) => tile.suit === 'tide') ? null : `${rule.id} landed on ${named.map((tile) => tile.suit).join(',')}`;
                }
            }
        ]
    },
    {
        id: 'spiral-ring',
        title: 'The outer ring falls',
        mechanic: 'On a Spiral the board is rings: clear the outer ring and it seals, off the board for the floor, and fresh pairs are dealt into the cleared cells inside it.',
        graphMechanicIds: ['board.spiral'],
        tryThis: 'Match y inside, then the six pairs round the edge: the edge seals, and a fresh pair is dealt where y stood.',
        build: () => room(['a:e b:t c:e d:t', 'e:m y:b z:m f:b', 'f:b z:m y:b e:m', 'd:t c:e b:t a:e'], { level: 44, misses: 6, board: { floorArchetypeId: 'spiral_hall', floorTag: 'normal' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'y' }, says: 'an inner pair first', expect: statusIs('playing') },
            // No element twice in a row: nothing primes a reaction, so nothing pops (a calm realm pops only on a reaction).
            ...(['a', 'b', 'c', 'd', 'e'] as const).map((pairKey) => ({ step: { do: 'match' as const, pairKey }, says: `the edge: ${pairKey}`, expect: statusIs('playing') })),
            {
                step: { do: 'match', pairKey: 'f' },
                says: 'the last of the edge seals it, and a fresh pair fills the cleared cells inside',
                expect: (r) => {
                    const sealed = (r.board?.tiles ?? []).filter((tile) => tile.sealed).length;
                    const hidden = (r.board?.tiles ?? []).filter((tile) => tile.state === 'hidden');
                    return r.status === 'playing' && r.board?.spiralRingsSealed === 1 && sealed === 12 && hidden.length === 4 && hidden.some((tile) => tile.pairKey.includes('spiral'))
                        ? null
                        : `status ${r.status}, rings ${String(r.board?.spiralRingsSealed)}, sealed ${sealed}, hidden ${hidden.map((tile) => tile.id).join(',')}`;
                }
            }
        ]
    },
    {
        id: 'spiral-par',
        title: 'Survive to par',
        mechanic: 'A Spiral ends when the turns reach par, whatever is left on the board: score, not clearance, is the goal.',
        graphMechanicIds: ['board.spiral', 'objective.floor_clear'],
        tryThis: 'Seven turns in on a board of eight pairs: one more match is the eighth turn, and the Spiral is survived with cards left.',
        build: () => room(['a:e b:t c:e d:t', 'e:m y:b z:m f:b', 'f:b z:m y:b e:m', 'd:t c:e b:t a:e'], { level: 44, misses: 6, board: { floorArchetypeId: 'spiral_hall', floorTag: 'normal' }, run: realmRun('storm', 'calm', { turnsThisFloor: 7 }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the turn that reaches par ends the floor, cards and all',
                expect: (r) => (r.status === 'levelComplete' && r.spiralSurvived && (r.board?.tiles ?? []).some((tile) => tile.state === 'hidden') ? null : `status ${r.status}, survived ${String(r.spiralSurvived)}`)
            }
        ]
    },
    {
        id: 'sleeper-wakes',
        title: 'Sleeper wakes',
        mechanic: 'From the Abyss some pairs are Sleepers: matched on a chain under three, they come back face down four turns later, in other cleared cells.',
        graphMechanicIds: ['board.sleepers'],
        tryThis: 'Match s with no chain behind you, then play four turns: s comes back, face down, somewhere else.',
        build: () => {
            const run = room(['s:e a:t b:m c:b', 'd:e e:t f:m g:b', 's:e a:t b:m c:b', 'd:e e:t f:m g:b'], { level: 41, misses: 6, streak: 0 });
            return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true } : tile)) } };
        },
        script: [
            { step: { do: 'match', pairKey: 's' }, says: 'a match under the chain of three: the Sleeper sleeps', expect: (r) => ((r.sleepingPairs ?? []).length === 1 ? null : `asleep ${(r.sleepingPairs ?? []).length}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'one turn', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            { step: { do: 'missAny' }, says: 'three', expect: statusIs('playing') },
            {
                step: { do: 'missAny' },
                says: 'the fourth turn wakes it, face down, in other cells',
                expect: (r) => {
                    const cards = (r.board?.tiles ?? []).map((tile, index) => ({ tile, index })).filter(({ tile }) => tile.pairKey === 's');
                    return r.sleepersWokenThisFloor === 1 && cards.every(({ tile }) => tile.state === 'hidden') && cards.every(({ index }) => index !== 0 && index !== 8)
                        ? null
                        : `woken ${String(r.sleepersWokenThisFloor)}, s at ${cards.map(({ index, tile }) => `${index}:${tile.state}`).join(' ')}`;
                }
            }
        ]
    },
    {
        id: 'sleeper-chain',
        title: 'Chain keeps it down',
        mechanic: 'A Sleeper matched on a chain of three or more stays down for good.',
        graphMechanicIds: ['board.sleepers', 'board.chain_chunk_fever'],
        tryThis: 'Two links in hand: match s and it is the third, and s is gone for good.',
        build: () => {
            const run = room(['s:e a:t b:m c:b', 'd:e e:t f:m g:b', 's:e a:t b:m c:b', 'd:e e:t f:m g:b'], { level: 41, misses: 6, streak: 2 });
            return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true } : tile)) } };
        },
        script: [
            { step: { do: 'match', pairKey: 's' }, says: 'the third link keeps the Sleeper down', expect: (r) => ((r.sleepingPairs ?? []).length === 0 && r.sleepersKeptDownThisFloor === 1 ? null : `asleep ${(r.sleepingPairs ?? []).length}, kept ${String(r.sleepersKeptDownThisFloor)}`) }
        ]
    },
    {
        id: 'mask-drops',
        title: 'A mask drops',
        mechanic: 'From the Deep a few backs lie: a masked card shows an element not its own until it is first turned, and only one card of a pair is ever masked. To every rule it is its true element.',
        graphMechanicIds: ['board.masks'],
        tryThis: 'a-1 is fire under a water back. Turn it on a miss: the mask drops and its back is fire. Match a: fire stacks, not water.',
        build: () => {
            const run = room(SIX_ELEMENTS, { level: 25, misses: 4, run: realmRun('storm', 'calm') });
            return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.id === 'a-1' ? { ...tile, mask: 'tide' as const } : tile)) } };
        },
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'e-1' },
                says: 'the first flip drops the mask, and the floor counts it',
                expect: (r) => {
                    const card = r.board?.tiles.find((tile) => tile.id === 'a-1');
                    return card && card.mask == null && r.masksDroppedThisFloor === 1 ? null : `mask ${String(card?.mask)}, dropped ${String(r.masksDroppedThisFloor)}`;
                }
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'the match casts its true element, fire', expect: expectAll(resonanceIs('ember', 1), resonanceIs('tide', 0)) }
        ]
    },
    {
        id: 'reprise-pays',
        title: 'Reprise pays three matches again',
        mechanic: 'From floor 11, once a floor, Reprise pays the last three turns again: each match its score and a link of the chain. No card moves, and no turn is counted.',
        graphMechanicIds: ['power.reprise'],
        tryThis: 'Match three pairs, then press Reprise: the three matches score again, and the chain climbs three more.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'i:m j:b k:e l:t', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'i:m j:b k:e l:t'], { level: 41, misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'one', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'c' }, says: 'three', expect: statusIs('playing') },
            {
                step: { do: 'reprise' },
                says: 'Reprise pays the three again, for no turn',
                expect: (r, b) => {
                    const owed = (b.repriseTurns ?? []).slice(-3).reduce((sum, turn) => sum + turn.score, 0);
                    return r.stats.totalScore - b.stats.totalScore === owed && owed > 0 && r.stats.currentStreak === b.stats.currentStreak + 3 && r.turnsThisFloor === b.turnsThisFloor && r.repriseUsedThisFloor
                        ? null
                        : `paid ${r.stats.totalScore - b.stats.totalScore} of ${owed}, chain ${b.stats.currentStreak} -> ${r.stats.currentStreak}, turns ${b.turnsThisFloor} -> ${r.turnsThisFloor}`;
                }
            }
        ]
    },
    {
        id: 'reprise-miss',
        title: 'Reprise pays a miss again too',
        mechanic: 'A miss in the turns Reprise replays costs its miss again and breaks the chain: Reprise is worth pressing only after good turns.',
        graphMechanicIds: ['power.reprise', 'economy.miss_bank'],
        tryThis: 'Match, miss, match, then Reprise: one more miss leaves the bank.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 41, misses: 4, streak: 2 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a match', expect: statusIs('playing') },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'a miss', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'd' }, says: 'a match', expect: statusIs('playing') },
            { step: { do: 'reprise' }, says: 'the replayed miss takes one more from the bank', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 && r.repriseUsedThisFloor ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'carve-right',
        title: 'Carve right',
        mechanic: 'From floor 7, Carve spends two links of the chain to aim the next pop: it takes the cards on the carved side first and walks one further along it.',
        graphMechanicIds: ['power.carve'],
        tryThis: 'Carve right and match m: the pop takes b, to the right, where it would have taken a.',
        build: () => room(['a:e a:e m:e m:e b:e b:e', 'c:t d:m c:t d:m e:b e:b', 'x:e y:e x:e y:e z:t z:t'], { level: 25, misses: 4, streak: 3, run: { holdLinks: 4 } }),
        script: [
            { step: { do: 'carve', direction: 'right' }, says: 'two links aim the pop right', expect: (r) => (r.carveDirection === 'right' && r.holdLinks === 2 && r.turnsThisFloor === 0 ? null : `carve ${String(r.carveDirection)}, links ${String(r.holdLinks)}, turns ${r.turnsThisFloor}`) },
            {
                step: { do: 'match', pairKey: 'm' },
                says: 'the pop takes the pair to the right, and the carve is spent',
                expect: (r) => (carvedGone(r, 'b') && !carvedGone(r, 'a') && r.carveDirection == null ? null : `a gone ${carvedGone(r, 'a')}, b gone ${carvedGone(r, 'b')}, carve ${String(r.carveDirection)}`)
            }
        ]
    },
    {
        id: 'carve-no-target',
        title: 'Carve has no target',
        mechanic: 'A carve with nothing on its side still spends its links: the pop falls back to its plain order, and the carve is gone.',
        graphMechanicIds: ['power.carve'],
        tryThis: 'Carve up from the top row and match m: the pop takes a as it always would.',
        build: () => room(['a:e a:e m:e m:e b:e b:e', 'c:t d:m c:t d:m e:b e:b', 'x:e y:e x:e y:e z:t z:t'], { level: 25, misses: 4, streak: 3, run: { holdLinks: 4 } }),
        script: [
            { step: { do: 'carve', direction: 'up' }, says: 'the carve points off the board', expect: (r) => (r.carveDirection === 'up' ? null : `carve ${String(r.carveDirection)}`) },
            {
                step: { do: 'match', pairKey: 'm' },
                says: 'the plain pop takes a, and the carve is spent all the same',
                expect: (r) => (carvedGone(r, 'a') && !carvedGone(r, 'b') && r.carveDirection == null && r.carvesSpentThisFloor === 1 ? null : `a gone ${carvedGone(r, 'a')}, b gone ${carvedGone(r, 'b')}, carve ${String(r.carveDirection)}`)
            }
        ]
    },
    {
        id: 'carve-through-hold',
        title: 'A carve waits through the Hold',
        mechanic: 'A held match pops nothing, so a carve set while holding waits, and shapes the release.',
        graphMechanicIds: ['power.carve', 'power.hold'],
        tryThis: 'Hold, carve right, match m: nothing pops and the carve stands. Release: the pop takes b.',
        build: () => room(['a:e a:e m:e m:e b:e b:e', 'c:t d:m c:t d:m e:b e:b', 'x:e y:e x:e y:e z:t z:t'], { level: 25, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold holds', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            { step: { do: 'carve', direction: 'right' }, says: 'two links carve right', expect: (r) => (r.carveDirection === 'right' ? null : `carve ${String(r.carveDirection)}`) },
            { step: { do: 'match', pairKey: 'm' }, says: 'a held match pops nothing, and the carve waits', expect: (r) => (r.carveDirection === 'right' && !carvedGone(r, 'a') && !carvedGone(r, 'b') ? null : `carve ${String(r.carveDirection)}`) },
            {
                step: { do: 'release' },
                says: 'the release walks right first, and spends the carve',
                expect: (r) => (carvedGone(r, 'b') && r.carveDirection == null ? null : `a gone ${carvedGone(r, 'a')}, b gone ${carvedGone(r, 'b')}, carve ${String(r.carveDirection)}`)
            }
        ]
    },
    {
        id: 'hold-release',
        title: 'Hold six and release',
        mechanic: 'From floor 5, six links of the chain arm the Hold: held matches keep their pops, and the release fires them together, one break per suit.',
        graphMechanicIds: ['power.hold', 'board.chain_chunk_fever'],
        tryThis: 'Hold, match the fire pair a and the tide pair d: nothing pops. Release: the fire beside a goes in one break.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e c:e d:t', 'e:m f:b g:m h:b', 'e:m f:b g:m h:b'], { level: 13, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'six links arm the Hold, and it holds', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'a held match takes its pair and nothing else',
                expect: (r, b) => (r.board!.matchedPairs - b.board!.matchedPairs === 1 && heldPairCount(r) === 1 ? null : `matched ${r.board!.matchedPairs - b.board!.matchedPairs}, held ${heldPairCount(r)}`)
            },
            { step: { do: 'match', pairKey: 'd' }, says: 'a second held match', expect: (r) => (heldPairCount(r) === 2 ? null : `held ${heldPairCount(r)}`) },
            {
                step: { do: 'release' },
                says: 'the release breaks what the held pairs reach, and the hold is spent',
                expect: (r, b) => {
                    const popped = r.board!.matchedPairs - b.board!.matchedPairs;
                    if (popped < 1) return `the release popped ${popped}`;
                    if (r.holding || (r.heldSeedIds ?? []).length > 0) return 'the hold is still held';
                    return r.holdsReleasedThisFloor === 1 && r.stats.totalScore > b.stats.totalScore ? null : `releases ${String(r.holdsReleasedThisFloor)}, score ${b.stats.totalScore} -> ${r.stats.totalScore}`;
                }
            }
        ]
    },
    {
        id: 'verb-staircase-hold',
        title: 'The Hold on floor 5',
        mechanic: 'From rules 89 the Hold comes on floor 5, Carve on floor 7 and Reprise on floor 11: the deep verbs climb the Gate, and each is named on the floor it arrives.',
        graphMechanicIds: ['power.hold'],
        tryThis: 'On floor 5, with six links, Hold and match the fire pair a: Release breaks the fire beside it.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e c:e d:t', 'e:m f:b g:m h:b', 'e:m f:b g:m h:b'], { level: 5, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'floor 5 has the Hold, and six links arm it', expect: (r) => (r.holding && verbArrivingOn(r) === 'hold' ? null : `holding ${String(r.holding)}, arriving ${String(verbArrivingOn(r))}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'a held match', expect: (r) => (heldPairCount(r) === 1 ? null : `held ${heldPairCount(r)}`) },
            {
                step: { do: 'release' },
                says: 'the release breaks what the held pair reaches',
                expect: (r, b) => (r.board!.matchedPairs - b.board!.matchedPairs >= 1 && !r.holding ? null : `popped ${r.board!.matchedPairs - b.board!.matchedPairs}`)
            }
        ]
    },
    {
        id: 'hold-miss-halves',
        title: 'A miss halves the hold',
        mechanic: 'A miss while holding drops the oldest half of the held pairs; the stack never empties.',
        graphMechanicIds: ['power.hold'],
        tryThis: 'Hold, match a and d, then miss: one held pair is left, the newest.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e c:e d:t', 'e:m f:b g:m h:b', 'e:m f:b g:m h:b'], { level: 13, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold starts', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            { step: { do: 'match', pairKey: 'a' }, says: 'one held', expect: (r) => (heldPairCount(r) === 1 ? null : `held ${heldPairCount(r)}`) },
            { step: { do: 'match', pairKey: 'd' }, says: 'two held', expect: (r) => (heldPairCount(r) === 2 ? null : `held ${heldPairCount(r)}`) },
            {
                step: { do: 'missAny' },
                says: 'the miss drops the oldest half: d is left, still held',
                expect: (r) => {
                    const left = r.heldSeedIds ?? [];
                    return r.holding && left.length === 2 && left.every((id) => id.startsWith('d-')) ? null : `held ${left.join(',')}`;
                }
            }
        ]
    },
    {
        id: 'hold-last-pair',
        title: 'Hold the last pair',
        mechanic: "The floor's last pair can be matched while holding: the floor clears and nothing is held into the next.",
        graphMechanicIds: ['power.hold', 'objective.floor_clear'],
        tryThis: 'Hold and clear the floor: it clears as ever, and the next floor starts with nothing held.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 13, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold starts', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            {
                step: { do: 'clear' },
                says: 'the floor clears with the Hold held, and lets it go',
                expect: (r) => (r.status === 'levelComplete' && !r.holding && (r.heldSeedIds ?? []).length === 0 ? null : `status ${r.status}, holding ${String(r.holding)}`)
            }
        ]
    },
    {
        id: 'dread-stirs',
        title: 'Dread stirs',
        mechanic: 'Dread rises with every floor and never falls; floor 2 is always Quiet and the third floor of every run is Stirring.',
        graphMechanicIds: ['progression.dread'],
        tryThis: 'Clear floor 2 and descend: the run bar beside the floor turns from Quiet to Stirring, and named Stirring before it came.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2 }),
        script: [
            {
                step: { do: 'clear' },
                says: 'floor 2 clears, still Quiet, with Stirring named as the next tier',
                expect: (r) => {
                    const reading = dreadTier(dreadForRun(r));
                    return reading.tier.id === 'quiet' && reading.next.id === 'stirring' ? null : `floor 2 reads ${reading.tier.name}, next ${reading.next.name}`;
                }
            },
            {
                step: { do: 'advance' },
                says: 'floor 3 opens Stirring, and Dread rose',
                expect: (r, b) => {
                    if (r.board?.level !== 3) return `descended to ${r.board?.level}`;
                    if (dreadForRun(r) <= dreadForRun(b)) return `Dread ${dreadForRun(b)} -> ${dreadForRun(r)}`;
                    return dreadTier(dreadForRun(r)).tier.id === 'stirring' ? null : `floor 3 reads ${dreadTier(dreadForRun(r)).tier.name}`;
                }
            }
        ]
    },
    {
        id: 'store-stop',
        title: 'Camp upgrades',
        mechanic: 'Every third clear automatically funds one useful upgrade or supply with your gold.',
        graphMechanicIds: ['progression.store_stop', 'economy.gold'],
        tryThis: 'Clear floor 3. The reward appears on the clear beat and floor 4 starts automatically. No buying or route screen.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 12 } }),
        script: [
            { step: { do: 'clear' }, says: 'floor 3 clears and prepares an automatic reward', expect: (r) => (r.status === 'levelComplete' && isStoreStopFloor(r.lastLevelResult?.level) ? null : `status ${r.status}`) },
            { step: { do: 'advance' }, says: 'floor 4 starts with Long Look funded automatically', expect: (r, b) => (r.board?.level === 4 && r.storePurchases?.long_look === 1 && runGold(b) - runGold(r) === 8 ? null : 'automatic camp reward differs from its description') }
        ]
    },
    {
        id: 'build-stop',
        title: 'The stop: build your run',
        mechanic: 'From rules 100 the third-floor stop is the player’s: misses, peeks and a bomb, and three relics drawn from the run’s seed out of twelve - the four that rank up and eight that grow with what the run does. Nothing buys at it but the player.',
        graphMechanicIds: ['progression.store_stop', 'inventory.relics'],
        tryThis: 'Clear floor 3. The stop opens: read the three relics, buy one, and descend. Floor 4 begins with only what you bought.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 40, runRulesVersion: SNOWBALL_RELICS_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'floor 3 clears and its shelf holds misses, peeks, a bomb and three relics',
                expect: (r) => (r.status === 'levelComplete' && r.storeStock?.length === 6 && r.storeStock.slice(0, 3).join() === 'miss,peek,bomb' ? null : `status ${r.status}, shelf ${(r.storeStock ?? []).join('/')}`)
            },
            {
                step: { do: 'buy-shelf-relic' },
                says: 'the player buys a relic from the shelf, and pays its price',
                expect: (r, b) => ((r.relics ?? []).length === (b.relics ?? []).length + 1 && runGold(r) < runGold(b) ? null : `relics ${(r.relics ?? []).join('/')}, gold ${runGold(b)} -> ${runGold(r)}`)
            },
            {
                step: { do: 'advance' },
                says: 'floor 4 begins, and nothing was bought for the player on the way',
                expect: (r, b) => (r.board?.level === 4 && runGold(r) === runGold(b) && (r.relics ?? []).join() === (b.relics ?? []).join() && relicScoreMultiplier(r) >= 1 ? null : `floor ${r.board?.level}, gold ${runGold(b)} -> ${runGold(r)}`)
            }
        ]
    },
    {
        id: 'fuse-stop',
        title: 'The stop: fuse two relics',
        mechanic: 'From rules 102 two relics that grow, held together, are offered at the stop as one power for twenty gold. Twin Hearts makes every held Heart count both elements: two Hearts at ×1.30 each become two at ×1.60.',
        graphMechanicIds: ['progression.store_stop', 'inventory.relics'],
        tryThis: 'You hold the Cinder and Tide Hearts, ten matches of each. Clear floor 3, fuse Twin Hearts at the stop, and read the build line climb.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 40, relics: ['cinder_heart', 'tide_heart'], elementMatchesThisRun: { ember: 10, tide: 10 }, runRulesVersion: FUSIONS_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'floor 3 clears and the stop opens',
                expect: (r) => (r.status === 'levelComplete' ? null : `status ${r.status}`)
            },
            {
                step: { do: 'fuse', fusion: 'twin_hearts' },
                says: 'Twin Hearts is fused for its price, and both Hearts now count both elements',
                expect: (r, b) =>
                    (r.fusions ?? []).includes('twin_hearts') && runGold(r) === runGold(b) - FUSION_PRICE && relicScoreMultiplier(r) > relicScoreMultiplier(b) * 1.4
                        ? null
                        : `fusions ${(r.fusions ?? []).join('/')}, gold ${runGold(b)} -> ${runGold(r)}, build ×${relicScoreMultiplier(b).toFixed(2)} -> ×${relicScoreMultiplier(r).toFixed(2)}`
            }
        ]
    },
    {
        id: 'relic-awakens',
        title: 'A relic that grows awakens',
        mechanic: 'From rules 103 a relic that grows awakens on the clear where its own count reaches its mark: the Cinder Heart becomes the Inferno Heart at 24 Ember matches, and every Ember match counts double toward it from then on.',
        graphMechanicIds: ['inventory.relics'],
        tryThis: 'You hold the Cinder Heart and 23 Ember matches. Match the Ember pair, clear the floor, and read the clear: Awakened, the Inferno Heart.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2, run: { relics: ['cinder_heart'], elementMatchesThisRun: { ember: HEART_AWAKENS_AT - 1 }, runRulesVersion: AWAKENING_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the Ember match reaches the mark, and the Heart waits for the clear to awaken',
                expect: (r) => (r.elementMatchesThisRun?.ember === HEART_AWAKENS_AT && !isAwake(r, 'cinder_heart') ? null : `ember ${r.elementMatchesThisRun?.ember}, awake ${isAwake(r, 'cinder_heart')}`)
            },
            {
                step: { do: 'clear' },
                says: 'the clear awakens the Inferno Heart, says so, and every Ember match now counts double: x1.72 becomes x2.44',
                expect: (r, b) =>
                    r.status === 'levelComplete' && isAwake(r, 'cinder_heart') && (r.lastLevelResult?.awakened ?? []).includes('cinder_heart') && relicScoreMultiplier(r) > relicScoreMultiplier(b) * 1.35
                        ? null
                        : `status ${r.status}, awake ${isAwake(r, 'cinder_heart')}, said ${(r.lastLevelResult?.awakened ?? []).join('/')}, build x${relicScoreMultiplier(b).toFixed(2)} -> x${relicScoreMultiplier(r).toFixed(2)}`
            }
        ]
    },
    {
        id: 'deep-pockets',
        title: 'Deep Pockets',
        mechanic: 'The relic lifts the miss bank to five.',
        graphMechanicIds: ['inventory.relics', 'economy.miss_bank'],
        tryThis: 'You hold Deep Pockets and four misses. Clear the floor, then buy another miss at the stop.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, misses: 4, run: { gold: 20, relics: ['deep_pockets'], runRulesVersion: 54 } }),
        script: [
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') },
            { step: { do: 'buy', item: 'miss' }, says: 'a fifth miss fits', expect: (r) => (missesLeft(r) === 5 && missBankCap(r) === 5 ? null : `misses ${missesLeft(r)}, cap ${missBankCap(r)}`) }
        ]
    },
    {
        id: 'long-look',
        title: 'Long Look',
        mechanic: 'The relic adds a second to every study window.',
        graphMechanicIds: ['inventory.relics', 'phase.memorize'],
        tryThis: 'Compare the study window with and without Long Look.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: { relics: ['long_look'] } }),
        script: [
            {
                step: { do: 'shuffle' },
                says: 'the window is a second longer than the same floor without the relic',
                expect: (r) => {
                    const withRelic = getMemorizeDurationForRun(r, 4);
                    const without = getMemorizeDurationForRun({ ...r, relics: [] }, 4);
                    return withRelic - without === 1000 ? null : `difference ${withRelic - without}ms`;
                }
            }
        ]
    },
    {
        id: 'tallow-candle',
        title: 'Tallow Candle',
        mechanic: 'The relic lights the face-down cards beside a floor\'s first match until the next flip; later matches light nothing.',
        graphMechanicIds: ['inventory.relics', 'board.lantern_light'],
        tryThis: 'You hold the Tallow Candle. Open the floor in the middle: the cards beside that first match light up. The second match lights nothing.',
        build: () => room(['a:e b:t c:m d:b', 'e:e x:t x:t f:b', 'a:e b:t c:m d:b', 'e:e f:b g:m g:m'], { run: { relics: ['tallow_candle'] } }),
        script: [
            { step: { do: 'match', pairKey: 'x' }, says: 'the first match lights the cards beside it', expect: (r) => (r.lanternLitTileIds.length > 0 && r.peekRevealedTileIds.length === 0 ? null : `lit ${r.lanternLitTileIds.length}`) },
            { step: { do: 'match', pairKey: 'g' }, says: 'the second match lights nothing', expect: (r) => (r.lanternLitTileIds.length === 0 ? null : `lit ${r.lanternLitTileIds.join(',')}`) }
        ]
    },
    // Relics that decide the run (`relic-decide-rules.ts`, `relic-match-rules.ts`, rules 109).
    {
        id: 'cinder-heart',
        title: 'Cinder Heart',
        mechanic: 'From rules 109 an Ember match lights the face-down cards beside it until the next flip; a match of another element lights nothing.',
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: 'You hold the Cinder Heart. Match the fire pair in the middle: the cards around it show their faces. Then match the moss pair: nothing lights.',
        build: () => room(['a:t b:t c:m d:b', 'e:m x:e x:e f:b', 'a:t b:t c:m d:b', 'e:m f:b g:m g:m'], { run: { relics: ['cinder_heart'], runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'x' },
                says: 'the Ember match lights one to three face-down neighbours, and the board is told the Heart fired',
                expect: (r) => {
                    const lit = r.lanternLitTileIds;
                    const trigger = r.relicTriggers?.at(-1);
                    return lit.length >= 1 && lit.length <= 3 && lit.every((id) => r.board!.tiles.find((t) => t.id === id)?.state === 'hidden') && trigger?.id === 'cinder_heart' && trigger.effect === 'light' && trigger.amount === lit.length
                        ? null
                        : `lit ${lit.join(',')}, trigger ${JSON.stringify(trigger)}`;
                }
            },
            {
                step: { do: 'match', pairKey: 'g' },
                says: 'the flip put the light out, and a Moss match lights nothing',
                expect: (r, b) => (r.lanternLitTileIds.length === 0 && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `lit ${r.lanternLitTileIds.join(',')}, triggers ${(r.relicTriggers ?? []).length}`)
            }
        ]
    },
    {
        id: 'tide-heart',
        title: 'Tide Heart',
        mechanic: `From rules 109 the first ${TIDE_HEART_FREE_MISSES} misses each floor that turn a Tide card cost no life; a miss that turns none costs one as ever.`,
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Tide Heart and three lives. Miss without a water card: a life goes. Miss twice turning a water card: nothing goes. A third such miss costs a life.',
        build: () => room(['a:t b:e c:m d:b', 'a:t b:e c:m d:b'], { misses: 3, run: { relics: ['tide_heart'], runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'no Tide card turned: the miss costs a life', expect: (r) => (missesLeft(r) === 2 && (r.relicTriggers ?? []).length === 0 ? null : `misses ${missesLeft(r)}, triggers ${(r.relicTriggers ?? []).length}`) },
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'a Tide card turned: the miss is free, and the board is told', expect: (r) => (missesLeft(r) === 2 && r.relicTriggers?.at(-1)?.effect === 'free_miss' && r.relicTriggers.at(-1)?.id === 'tide_heart' ? null : `misses ${missesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'the second such miss is free too', expect: (r) => (missesLeft(r) === 2 && r.relicUsesThisFloor?.tide_heart === TIDE_HEART_FREE_MISSES ? null : `misses ${missesLeft(r)}, uses ${r.relicUsesThisFloor?.tide_heart}`) },
            { step: { do: 'miss', a: 'a-1', b: 'd-1' }, says: 'the third costs a life: the Heart is spent for the floor', expect: (r) => (missesLeft(r) === 1 ? null : `misses ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'moss-heart',
        title: 'Moss Heart',
        mechanic: `From rules 109 a Moss match gives back a lost life, ${MOSS_HEART_LIVES} times a floor, never past the cap.`,
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: `You hold the Moss Heart, one life, and the Heart has given ${MOSS_HEART_LIVES - 1} back on this floor already. Miss, then match a moss pair: the life comes back. Miss again and match the other moss pair: nothing comes back.`,
        // Three Moss pairs: probed, a Moss match that leaves one Moss pair standing takes that pair with it, so two must stay after the first.
        build: () => room(['m:m a:e n:m b:t', 'a:e o:m b:t m:m', 'n:m c:b o:m d:e', 'c:b d:e e:t e:t'], { misses: 1, run: { relics: ['moss_heart'], relicUsesThisFloor: { moss_heart: MOSS_HEART_LIVES - 1 }, runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'm-1' }, says: 'the miss takes the last life', expect: (r) => (missesLeft(r) === 0 && r.status === 'playing' ? null : `misses ${missesLeft(r)}, status ${r.status}`) },
            { step: { do: 'match', pairKey: 'm' }, says: 'a Moss match gives the life back, and the board is told', expect: (r) => (missesLeft(r) === 1 && r.relicTriggers?.at(-1)?.id === 'moss_heart' && r.relicTriggers.at(-1)?.effect === 'life' ? null : `misses ${missesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'another miss takes it again', expect: (r) => (missesLeft(r) === 0 && r.status === 'playing' ? null : `misses ${missesLeft(r)}, status ${r.status}`) },
            { step: { do: 'match', pairKey: 'n' }, says: 'the next Moss match gives nothing: the Heart has given what it gives on a floor', expect: (r, b) => (missesLeft(r) === 0 && r.relicUsesThisFloor?.moss_heart === MOSS_HEART_LIVES && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `misses ${missesLeft(r)}, uses ${r.relicUsesThisFloor?.moss_heart}`) }
        ]
    },
    {
        id: 'bone-heart',
        title: 'Bone Heart',
        mechanic: 'From rules 109 a Bone match shows one face-down card until the next flip.',
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: 'You hold the Bone Heart. Match the bone pair: one face-down card shows its face. Turn the next card and it goes back down.',
        build: () => room(['a:b b:t c:m d:e', 'e:t f:m a:b b:t', 'c:m d:e e:t f:m'], { run: { relics: ['bone_heart'], runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'one face-down card is shown, and the board is told the Heart fired on it',
                expect: (r) => {
                    const shown = r.lanternLitTileIds;
                    const trigger = r.relicTriggers?.at(-1);
                    return shown.length === 1 && r.board!.tiles.find((t) => t.id === shown[0])?.state === 'hidden' && trigger?.id === 'bone_heart' && trigger.effect === 'reveal' && trigger.tileIds?.[0] === shown[0] && r.peekRevealedTileIds.length === 0
                        ? null
                        : `shown ${shown.join(',')}, trigger ${JSON.stringify(trigger)}`;
                }
            },
            { step: { do: 'match', pairKey: 'b' }, says: 'the next flip turns it back down; a Tide match shows nothing', expect: (r) => (r.lanternLitTileIds.length === 0 ? null : `shown ${r.lanternLitTileIds.join(',')}`) }
        ]
    },
    // The relic pool, board family (`relic-pool-board.ts`, rules 114): the Hearts reworked, information and position.
    // Held back at rules 114 (built, not offered): Heavy Mallet, Conduit Lens, Stasis Seal, Echo Bell, Echo Drum, Chalk Mark, Whisper Coin, Spyglass, Cornerstone, Keystone and Clean Sweep; their rooms return when they ship.
    {
        id: 'cinder-heart-lights-two',
        title: 'Cinder Heart: every Ember match lights two',
        mechanic: `From rules 114 every Ember match lights up to ${CINDER_HEART_LIT_FROM_114} face-down cards beside it until the next flip; a match of another element lights nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: `You hold the Cinder Heart. Match the fire pair in the middle: ${CINDER_HEART_LIT_FROM_114} of the cards around it show their faces. Match a moss pair: nothing lights. Match the lower fire pair: two light again.`,
        // Three Ember pairs: probed, an Ember match that leaves one Ember pair standing takes that pair with it, so two must stay after the first.
        build: () => room(['z:e a:t b:m c:b', 'a:t d:m c:b b:m', 'd:m x:e x:e e:t', 'f:b g:t e:t h:m', 'g:t y:e y:e f:b', 'h:m i:b i:b z:e'], { run: { relics: ['cinder_heart'], runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'x' }, says: `the Ember match lights ${CINDER_HEART_LIT_FROM_114} face-down cards beside it, and the board is told`, expect: (r, b) => poolLitBeside(r, b, 'cinder_heart', ['x-1', 'x-2'], CINDER_HEART_LIT_FROM_114) },
            { step: { do: 'match', pairKey: 'h' }, says: 'the flip put the light out, and a Moss match lights nothing', expect: (r, b) => (r.lanternLitTileIds.length === 0 && !newPoolTrigger(r, b, 'cinder_heart') ? null : `lit ${r.lanternLitTileIds.join(',')}`) },
            { step: { do: 'match', pairKey: 'y' }, says: 'the next Ember match lights again: every one does, not once a floor', expect: (r, b) => poolLitBeside(r, b, 'cinder_heart', ['y-1', 'y-2'], CINDER_HEART_LIT_FROM_114) }
        ]
    },
    {
        id: 'bone-heart-shows-bones',
        title: 'Bone Heart: the first Bone card shows every Bone card',
        mechanic: `From rules 114 the first Bone card turned on a floor (${BONE_HEART_SHOWS_FROM_114} a floor) shows every other face-down Bone card until the next flip, so the turn's second card is picked knowing them; later Bone cards show nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: 'You hold the Bone Heart. Turn a bone card: the five other bone cards show their faces. Turn its partner: a match, and they go back down. Turn another bone card: nothing is shown, once a floor.',
        build: () => room(['a:b b:t c:b d:e', 'e:t f:b g:e h:t', 'a:b b:t c:b d:e', 'e:t f:b g:e h:t'], { run: { relics: ['bone_heart'], runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            {
                step: { do: 'flip', tileId: 'a-1' },
                says: 'every other face-down Bone card is shown, and the board is told how many',
                expect: (r) => {
                    const bones = r.board!.tiles.filter((t) => t.suit === 'bone' && t.state === 'hidden').map((t) => t.id).sort();
                    const trigger = r.relicTriggers?.at(-1);
                    return bones.length === 5 && [...r.lanternLitTileIds].sort().join() === bones.join() && trigger?.id === 'bone_heart' && trigger.effect === 'reveal' && trigger.amount === 5 && r.relicUsesThisFloor?.bone_heart === BONE_HEART_SHOWS_FROM_114 && r.peekRevealedTileIds.length === 0
                        ? null
                        : `bones ${bones.join(',')}, shown ${r.lanternLitTileIds.join(',')}, trigger ${JSON.stringify(trigger)}`;
                }
            },
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the partner, shown, is turned after the face-up a-1: a match, and the shown cards go back down', expect: (r) => (r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state !== 'hidden') && r.lanternLitTileIds.length === 0 && r.stats.mismatches === 0 ? null : `a ${r.board!.tiles.filter((t) => t.pairKey === 'a').map((t) => t.state).join('/')}, shown ${r.lanternLitTileIds.join(',')}`) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the next Bone card turned shows nothing: once a floor', expect: (r, b) => (!newPoolTrigger(r, b, 'bone_heart') ? null : 'the Heart showed the Bone cards twice on one floor') }
        ]
    },
    {
        id: 'pin-lights-across',
        title: 'Cartographer’s Pin: an edge match lights the card across',
        mechanic: `From rules 114 a match with a card on the board's edge lights ${CARTOGRAPHERS_PIN_CARDS} card straight across the board from it until the next flip; a match in the middle lights nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: 'You hold the Cartographer’s Pin. Match the pair in the middle: nothing lights. Match the pair with a corner card: the card in the opposite corner lights. Match the pair on the top and left edges: one card across from the top one lights.',
        build: () => room(POOL_POSITION_FLOOR, { run: { relics: ['cartographers_pin'], runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'm' }, says: 'both cards in the middle: the pin lights nothing', expect: (r, b) => (!newPoolTrigger(r, b, 'cartographers_pin') ? null : 'the pin lit on a middle match') },
            { step: { do: 'match', pairKey: 'a' }, says: 'a corner card: the card in the opposite corner lights, and the board is told', expect: (r, b) => poolLitExactly(r, b, 'cartographers_pin', ['f-2']) },
            { step: { do: 'match', pairKey: 'b' }, says: 'both cards on an edge: one card lights, across from the first', expect: (r, b) => poolLitExactly(r, b, 'cartographers_pin', ['e-2']) }
        ]
    },
    {
        id: 'frenzy-dial-lives',
        title: 'Frenzy Dial: grabs hold lives',
        mechanic: 'From rules 109 every two pairs grabbed in a Flurry hold a life above the cap for the floor, up to two; a miss spends one before the bank.',
        graphMechanicIds: ['inventory.deciding_relics', 'board.flurry', 'economy.miss_bank'],
        tryThis: 'You hold the Frenzy Dial and two lives. Grab two pairs in the study: the Dial holds a life. Then miss twice: the first miss costs the Dial its life, the second costs one of yours.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], {
                level: 14,
                misses: 2,
                run: { relics: ['frenzy_dial'], runRulesVersion: RELICS_DECIDE_FROM, status: 'memorize', timerState: { ...createNewRun(0).timerState, memorizeRemainingMs: 20000 } }
            }),
        script: [
            { step: { do: 'flurry', a: 'a-1', b: 'a-2' }, says: 'one grab: the Dial holds nothing yet', expect: (r) => (frenzyDialLivesLeft(r) === 0 && r.flurryGrabsThisFloor === 1 ? null : `dial ${frenzyDialLivesLeft(r)}, grabs ${r.flurryGrabsThisFloor}`) },
            { step: { do: 'flurry', a: 'b-1', b: 'b-2' }, says: 'the second grab banks a life on the Dial, and the board is told', expect: (r) => (frenzyDialLivesLeft(r) === 1 && r.relicTriggers?.at(-1)?.id === 'frenzy_dial' && r.relicTriggers.at(-1)?.effect === 'life' ? null : `dial ${frenzyDialLivesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'flurry', a: 'c-1', b: 'd-1' }, says: 'a wrong tap ends the study, with no miss', expect: (r) => (r.status === 'playing' && missesLeft(r) === 2 ? null : `status ${r.status}, misses ${missesLeft(r)}`) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the first miss spends the Dial’s life, not the bank', expect: (r) => (missesLeft(r) === 2 && frenzyDialLivesLeft(r) === 0 ? null : `misses ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'miss', a: 'g-1', b: 'h-1' }, says: 'the second costs a life from the bank', expect: (r) => (missesLeft(r) === 1 ? null : `misses ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'second-wind',
        title: 'Second Wind',
        mechanic: 'From rules 109 one miss on every floor costs no life, even on an empty bank.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold Second Wind and no lives left. Miss once: the run goes on. Miss again: it ends.',
        build: () => room(['a:e b:t c:m d:b', 'a:e b:t c:m d:b'], { misses: 0, run: { relics: ['second_wind'], runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the first miss on an empty bank costs nothing: the run goes on', expect: (r) => (r.status === 'playing' && r.relicTriggers?.at(-1)?.id === 'second_wind' && r.relicTriggers.at(-1)?.effect === 'free_miss' ? null : `status ${r.status}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'the second ends the run', expect: (r) => (r.status === 'gameOver' && r.runEndReason === 'miss_budget' ? null : `status ${r.status}, reason ${r.runEndReason}`) }
        ]
    },
    // The relic rework (`relic-rework-rules.ts`, rules 110).
    {
        id: 'moss-heart-holds',
        title: 'Moss Heart: a life above the cap',
        mechanic: `From rules 110 a Moss match on a full bank holds a life above the cap for the floor, ${MOSS_HEART_LIVES} lives a floor in all; a miss spends it before the bank.`,
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Moss Heart and a full bank. Match a moss pair: the Heart holds a life above your cap. Miss: the held life goes, not one of yours. Miss again: one of yours goes.',
        build: () => room(['m:m a:e n:m b:t', 'a:e o:m b:t m:m', 'n:m c:b o:m d:e', 'c:b d:e e:t e:t'], { misses: 5, run: { relics: ['moss_heart'], runRulesVersion: RELIC_REWORK_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'm' }, says: 'the bank is full, so the Heart holds the life above the cap, and the board is told', expect: (r) => (missesLeft(r) === missBankCap(r) && relicLivesHeld(r, 'moss_heart') === 1 && r.relicTriggers?.at(-1)?.id === 'moss_heart' && r.relicTriggers?.at(-1)?.effect === 'life' ? null : `misses ${missesLeft(r)}/${missBankCap(r)}, held ${relicLivesHeld(r, 'moss_heart')}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the miss spends the held life, not the bank', expect: (r, b) => (missesLeft(r) === missesLeft(b) && relicLivesHeld(r, 'moss_heart') === 0 && r.relicTriggers?.at(-1)?.id === 'moss_heart' && r.relicTriggers?.at(-1)?.effect === 'free_miss' ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, held ${relicLivesHeld(r, 'moss_heart')}`) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'the next miss costs a life from the bank', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'frenzy-dial-every-grab',
        title: 'Frenzy Dial: every grab holds a life',
        mechanic: 'From rules 110 every pair grabbed in a Flurry holds a life above the cap for the floor, up to three.',
        graphMechanicIds: ['inventory.deciding_relics', 'board.flurry', 'economy.miss_bank'],
        tryThis: 'You hold the Frenzy Dial and two lives. Grab a pair in the study: the Dial holds a life. Grab another: two. Then miss three times: the Dial pays twice, the bank the third.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], {
                level: 14,
                misses: 2,
                run: { relics: ['frenzy_dial'], runRulesVersion: RELIC_REWORK_FROM, status: 'memorize', timerState: { ...createNewRun(0).timerState, memorizeRemainingMs: 20000 } }
            }),
        script: [
            { step: { do: 'flurry', a: 'a-1', b: 'a-2' }, says: 'one grab: the Dial holds a life, and the board is told', expect: (r) => (frenzyDialLivesLeft(r) === 1 && r.relicTriggers?.at(-1)?.id === 'frenzy_dial' && r.relicTriggers?.at(-1)?.effect === 'life' ? null : `dial ${frenzyDialLivesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'flurry', a: 'b-1', b: 'b-2' }, says: 'a second grab: two', expect: (r) => (frenzyDialLivesLeft(r) === 2 && r.flurryGrabsThisFloor === 2 ? null : `dial ${frenzyDialLivesLeft(r)}, grabs ${r.flurryGrabsThisFloor}`) },
            { step: { do: 'flurry', a: 'c-1', b: 'd-1' }, says: 'a wrong tap ends the study, with no miss', expect: (r) => (r.status === 'playing' && missesLeft(r) === 2 && frenzyDialLivesLeft(r) === 2 ? null : `status ${r.status}, misses ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the first miss spends one of the Dial\u2019s lives', expect: (r) => (missesLeft(r) === 2 && frenzyDialLivesLeft(r) === 1 ? null : `misses ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'miss', a: 'g-1', b: 'h-1' }, says: 'the second spends the other', expect: (r) => (missesLeft(r) === 2 && frenzyDialLivesLeft(r) === 0 ? null : `misses ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'miss', a: 'c-1', b: 'h-1' }, says: 'the third costs a life from the bank', expect: (r) => (missesLeft(r) === 1 ? null : `misses ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'tallow-candle-matches',
        title: 'Tallow Candle: a floor’s first matches',
        mechanic: `From rules 110 the Tallow Candle lights the face-down cards beside each of a floor's first ${TALLOW_CANDLE_MATCHES} matches until the next flip; the next match lights nothing.`,
        graphMechanicIds: ['inventory.relics', 'board.lantern_light'],
        tryThis: `You hold the Tallow Candle. Match ${TALLOW_CANDLE_MATCHES} pairs: each lights the cards beside it. The next lights nothing.`,
        build: () =>
            room(['a:e b:t c:m d:b e:e', 'f:t g:m h:b i:e j:t', 'a:e b:t c:m d:b e:e', 'f:t g:m h:b i:e j:t'], { run: { relics: ['tallow_candle'], runRulesVersion: RELIC_REWORK_FROM } }),
        // Probed: matches here pop a neighbouring pair now and then, so pairs gone outrun matches made; the Candle counts matches.
        script: (['a', 'b', 'c', 'd', 'e', 'f'] as const).map((pairKey, index) =>
            index < TALLOW_CANDLE_MATCHES
                ? {
                      step: { do: 'match' as const, pairKey },
                      says: `match ${index + 1} lights the cards beside it, and the board is told`,
                      expect: (r: RunState) => {
                          const lit = r.lanternLitTileIds;
                          const trigger = r.relicTriggers?.at(-1);
                          return lit.length > 0 && trigger?.id === 'tallow_candle' && trigger.effect === 'light' && trigger.amount === lit.length ? null : `lit ${lit.join(',')}, trigger ${JSON.stringify(trigger)}`;
                      }
                  }
                : { step: { do: 'match' as const, pairKey }, says: 'the next match lights nothing', expect: (r: RunState) => (r.lanternLitTileIds.length === 0 ? null : `lit ${r.lanternLitTileIds.join(',')}`) }
        )
    },
    {
        id: 'long-look-partners',
        title: 'Long Look: a miss shows the partners',
        mechanic: `From rules 110 a floor's first ${LONG_LOOK_MISSES} misses light the face-down partners of both cards turned until the next flip; the next miss lights nothing.`,
        graphMechanicIds: ['inventory.relics', 'board.lantern_light'],
        tryThis: 'You hold Long Look. Miss: the partners of both cards light up. Miss again: two more light. A third miss lights nothing.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { misses: 4, run: { relics: ['long_look'], storePurchases: { long_look: 1 }, runRulesVersion: RELIC_REWORK_FROM } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the miss lights where both partners lie, still costs its life, and the board is told', expect: (r) => (r.lanternLitTileIds.join(',') === 'a-2,b-2' && missesLeft(r) === 3 && r.relicTriggers?.at(-1)?.id === 'long_look' && r.relicTriggers?.at(-1)?.effect === 'reveal' ? null : `lit ${r.lanternLitTileIds.join(',')}, misses ${missesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the second miss lights its partners too', expect: (r) => (r.lanternLitTileIds.join(',') === 'c-2,d-2' && r.relicUsesThisFloor?.long_look === LONG_LOOK_MISSES ? null : `lit ${r.lanternLitTileIds.join(',')}, uses ${r.relicUsesThisFloor?.long_look}`) },
            { step: { do: 'miss', a: 'e-1', b: 'f-1' }, says: 'the third lights nothing: Long Look is spent for the floor', expect: (r, b) => (r.lanternLitTileIds.length === 0 && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `lit ${r.lanternLitTileIds.join(',')}`) }
        ]
    },
    {
        id: 'deep-pockets-paid',
        title: 'Deep Pockets: the life it adds, spent',
        mechanic: 'From rules 110 a miss paid from the life Deep Pockets adds above the cap says so on the board; a miss paid from the lives under it does not.',
        graphMechanicIds: ['inventory.relics', 'economy.miss_bank'],
        tryThis: 'You hold Deep Pockets and a full bank. Miss: the board says the life came out of your pocket. Miss again: an ordinary life goes, and nothing is said.',
        build: () => room(['a:e b:t c:m d:b', 'a:e b:t c:m d:b'], { misses: 6, run: { relics: ['deep_pockets'], storePurchases: { deep_pockets: 1 }, runRulesVersion: RELIC_REWORK_FROM } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the life spent was the one the relic adds, and the board says so', expect: (r) => (missesLeft(r) === missBankCap(r) - 1 && r.relicTriggers?.at(-1)?.id === 'deep_pockets' && r.relicTriggers?.at(-1)?.effect === 'cap' ? null : `misses ${missesLeft(r)}/${missBankCap(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'the next is an ordinary life, and nothing is said', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `misses ${missesLeft(r)}, triggers ${(r.relicTriggers ?? []).length}`) }
        ]
    },
    {
        id: 'glass-crown-no-life',
        title: 'Glass Crown: no life off the cap',
        mechanic: 'From rules 110 the Glass Crown takes no life off the bank\'s cap; a clean floor still grows its streak.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Glass Crown. Clear the floor without a miss: the bank holds as many lives as it would without the Crown, and the streak grows.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, misses: 3, run: { relics: ['glass_crown'], runRulesVersion: RELIC_REWORK_FROM } }),
        script: [
            { step: { do: 'clear' }, says: 'the cap is what it is without the Crown, and the streak grows', expect: (r) => (r.status === 'levelComplete' && missBankCap(r) === missBankCap({ ...r, relics: [] }) && missBankCap({ ...r, runRulesVersion: RELIC_REWORK_FROM - 1 }) === missBankCap(r) - 1 && r.cleanFloorStreak === 1 ? null : `status ${r.status}, cap ${missBankCap(r)} vs ${missBankCap({ ...r, relics: [] })}, streak ${r.cleanFloorStreak}`) }
        ]
    },
    {
        id: 'stop-mercy',
        title: 'The stop never strands a run',
        mechanic: 'From rules 109, once a stop, a life the purse cannot pay for is sold for the gold it holds while the bank holds under half its cap.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'Clear the floor with one life and a thin purse, where a life costs more than you hold. The stop sells you one for what you have; a second costs the full price.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, misses: 1, run: { gold: 0, storePurchases: { miss: 6 }, runRulesVersion: RELICS_DECIDE_FROM } }),
        script: [
            { step: { do: 'clear' }, says: 'the floor clears onto the stop', expect: statusIs('levelComplete') },
            {
                step: { do: 'buy', item: 'miss' },
                says: 'the life is sold for the gold held, the purse is empty, and a second costs the full price it cannot pay',
                expect: (r, b) =>
                    missesLeft(r) === (missesLeft(b) ?? 0) + 1 && runGold(r) === 0 && r.storeMercyFloor === b.board?.level && storeOffer(r).find((row) => row.id === 'miss')?.blocked === 'gold'
                        ? null
                        : `misses ${missesLeft(b)} -> ${missesLeft(r)}, gold ${runGold(b)} -> ${runGold(r)}, mercy ${r.storeMercyFloor}, row ${JSON.stringify(storeOffer(r).find((row) => row.id === 'miss'))}`
            }
        ]
    },
    {
        id: 'combo-income',
        title: 'The combo is the purse',
        mechanic: 'From rules 111 each rung the combo climbs pays two gold, and the clear pays three for every step of the best rung the floor reached. The clear pays nothing flat, and the relic build multiplies score only.',
        graphMechanicIds: ['board.chain_chunk_fever', 'economy.gold'],
        tryThis: 'You wear the Minted Halo and your combo stands at two. Match a: Clean, two gold. Match b: Sharp, two more. Miss, then clear the floor: the clear pays for Sharp, the best rung you reached, not for where the combo ended.',
        build: () => room(['a:e b:t c:m d:b', 'd:b c:m b:t a:e'], { streak: 2, run: { gold: 0, relics: ['minted_halo'], runRulesVersion: SCARCE_GOLD_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'Clean: the rung pays two gold',
                expect: expectAll(isGone('a'), goldIs(COMBO_RUNG_GOLD_FROM_111), (r) => (runComboMultiplier(r) === 2 ? null : `multiplier x${runComboMultiplier(r)}`))
            },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'Sharp: another two',
                expect: expectAll(isGone('b'), goldIs(2 * COMBO_RUNG_GOLD_FROM_111), (r) => (runComboMultiplier(r) === 4 ? null : `multiplier x${runComboMultiplier(r)}`))
            },
            {
                step: { do: 'miss', a: 'c-1', b: 'd-1' },
                says: 'the miss pays nothing and the combo falls to x1',
                expect: expectAll(goldIs(2 * COMBO_RUNG_GOLD_FROM_111), (r) => (runComboMultiplier(r) === 1 ? null : `multiplier x${runComboMultiplier(r)}`))
            },
            {
                step: { do: 'clear' },
                says: 'the clear pays three gold for each of Sharp’s two steps, plus at most three for turns under par; the Halo multiplies score, not the clear',
                expect: (r) => {
                    const result = r.lastLevelResult;
                    const combo = result?.comboClearGold ?? -1;
                    const par = (result?.goldEarned ?? 0) - combo;
                    return r.status === 'levelComplete' && combo === 2 * COMBO_CLEAR_GOLD_PER_STEP && par >= 0 && par <= SCARCE_PAR_GOLD_CAP && relicScoreMultiplier(r) > 1 && buildPaidGold(r, 100) === 100
                        ? null
                        : `status ${r.status}, combo bonus ${combo}, rest ${par}, build x${relicScoreMultiplier(r).toFixed(2)} pays 100 -> ${buildPaidGold(r, 100)}`;
                }
            }
        ]
    },
    {
        id: 'stop-interest',
        title: 'The stop pays interest',
        mechanic: 'From rules 111 every stop pays one gold for every five held as it opens, up to ten; a floor that is not a stop pays none.',
        graphMechanicIds: ['progression.store_stop', 'economy.gold'],
        tryThis: 'Clear floor 3 holding 23 gold: the stop opens with interest on all you hold, and says so. Descend and clear floor 4: no stop, no interest.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 23, runRulesVersion: SCARCE_GOLD_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop opens and pays one gold for every five held, the clear’s own pay counted',
                expect: (r) => {
                    const interest = r.lastLevelResult?.stopInterest ?? -1;
                    const held = runGold(r) - interest;
                    return r.status === 'levelComplete' && interest >= 4 && interest === stopInterestFor(held) && interest <= STOP_INTEREST_CAP ? null : `status ${r.status}, interest ${interest} on ${held}`;
                }
            },
            { step: { do: 'advance' }, says: 'floor 4 opens', expect: (r) => (r.board?.level === 4 ? null : `floor ${r.board?.level}`) },
            { step: { do: 'study' }, says: 'the study ends', expect: statusIs('playing') },
            { step: { do: 'clear' }, says: 'floor 4 is not a stop: its clear pays no interest', expect: (r) => (r.status === 'levelComplete' && r.lastLevelResult?.stopInterest === 0 ? null : `status ${r.status}, interest ${r.lastLevelResult?.stopInterest}`) }
        ]
    },
    {
        id: 'stop-reroll',
        title: 'Reroll the shelf',
        mechanic: 'From rules 113 a stop can draw its three relics again: 18 gold at the Gate, 9 more for each reroll at the same stop, twice that a stop in the Living Dungeon. The new three come from the seed, never one already shown while others are left, never one held, and never past what the purse holds.',
        graphMechanicIds: ['progression.store_stop', 'economy.gold'],
        tryThis: 'Clear floor 3 with a full purse. Reroll: the shelf changes and costs 18. Reroll again: 27. A purse short of the price cannot reroll at all.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 200, runRulesVersion: STOP_CHOICE_FROM } }),
        script: [
            { step: { do: 'clear' }, says: 'the stop opens with three relics on its shelf, none held', expect: (r) => (r.status === 'levelComplete' && stopShelfRelics(r).length === STOP_SHELF_RELICS && r.stopRerolls === 0 ? null : `status ${r.status}, shelf ${stopShelfRelics(r).join('/')}, rerolls ${r.stopRerolls}`) },
            {
                step: { do: 'reroll' },
                says: 'a reroll costs 18 and draws three relics not on the shelf before',
                expect: (r, b) => {
                    const shown = stopShelfRelics(b);
                    const now = stopShelfRelics(r);
                    return runGold(b) - runGold(r) === 18 && r.stopRerolls === 1 && now.length === STOP_SHELF_RELICS && now.every((id) => !shown.includes(id)) ? null : `gold ${runGold(b)} -> ${runGold(r)}, shelf ${shown.join('/')} -> ${now.join('/')}`;
                }
            },
            {
                step: { do: 'reroll' },
                says: 'the second costs 27, and a purse one short of the next price cannot reroll',
                expect: (r, b) => (runGold(b) - runGold(r) === 27 && rerollPrice(r) === 36 && rerollStopShelf({ ...r, gold: rerollPrice(r) - 1 }) === null && runGold(r) >= 0 ? null : `gold ${runGold(b)} -> ${runGold(r)}, next ${rerollPrice(r)}`)
            }
        ]
    },
    {
        id: 'stop-sell',
        title: 'Sell a relic',
        mechanic: 'From rules 113 a held relic sells at the stop for half the gold paid for it and its ranks. Its slot is free again and nothing of it is kept, so a full build is a decision, not a dead end.',
        graphMechanicIds: ['progression.store_stop', 'inventory.relics', 'economy.gold'],
        tryThis: 'You hold four relics, the Minted Halo bought for 63, and no gold. Clear floor 3: the shelf says your slots are full. Sell the Halo: 31 gold back, a slot free.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 0, relics: ['second_wind', 'minted_halo', 'glass_crown', 'interest_coin'], relicPaid: { second_wind: 72, minted_halo: 63, glass_crown: 90, interest_coin: 54 }, runRulesVersion: STOP_CHOICE_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop opens, and every relic on the shelf waits for a free slot',
                expect: (r) => (r.status === 'levelComplete' && storeOffer(r).filter((row) => stopShelfRelics(r).includes(row.id as RelicId)).every((row) => row.blocked === 'slots') ? null : `status ${r.status}, rows ${storeOffer(r).filter((row) => row.kind === 'relic').map((row) => `${row.id}:${row.blocked}`).join(' ')}`)
            },
            {
                step: { do: 'sell', relic: 'minted_halo' },
                says: 'the Halo sells for half of 63, its slot is free, and the shelf no longer says the slots are full',
                expect: (r, b) =>
                    runGold(r) - runGold(b) === 31 && relicSellValue(b, 'minted_halo') === 31 && !(r.relics ?? []).includes('minted_halo') && (r.relics ?? []).length === 3 && r.relicPaid?.minted_halo === undefined
                    && storeOffer(r).filter((row) => stopShelfRelics(r).includes(row.id as RelicId)).every((row) => row.blocked !== 'slots')
                        ? null : `gold ${runGold(b)} -> ${runGold(r)}, relics ${(r.relics ?? []).join('/')}`
            }
        ]
    },
    {
        id: 'stop-hold',
        title: 'Set a relic aside',
        mechanic: 'From rules 113 one relic on a stop’s shelf can be set aside for the next stop, where it takes one of the three places at that stop’s price and says it was set aside. A reroll keeps it on the shelf; buying it takes the mark off.',
        graphMechanicIds: ['progression.store_stop', 'inventory.relics'],
        tryThis: 'You set Second Wind aside at the stop on floor 3. Clear floor 6: it is on the shelf, marked. Set it aside again, reroll - it stays - then buy it, and nothing is set aside any more.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 6, run: { gold: 400, stopSetAside: 'second_wind', runRulesVersion: STOP_CHOICE_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop on floor 6 has Second Wind on its shelf, set aside at the last stop, and nothing set aside for the next',
                expect: (r) => (r.status === 'levelComplete' && stopShelfRelics(r).includes('second_wind') && r.stopReturned === 'second_wind' && r.stopSetAside === undefined && storeOffer(r).find((row) => row.id === 'second_wind')?.returned === true
                    ? null : `status ${r.status}, shelf ${stopShelfRelics(r).join('/')}, returned ${r.stopReturned}, set aside ${r.stopSetAside}`)
            },
            { step: { do: 'set-aside' }, says: 'the first relic on the shelf, Second Wind, is set aside again, and the shelf says so', expect: (r) => (r.stopSetAside === 'second_wind' && storeOffer(r).find((row) => row.id === 'second_wind')?.setAside === true ? null : `set aside ${r.stopSetAside}`) },
            {
                step: { do: 'reroll' },
                says: 'a reroll draws the other two places again and keeps Second Wind',
                expect: (r, b) => {
                    const before = stopShelfRelics(b).filter((id) => id !== 'second_wind');
                    const now = stopShelfRelics(r);
                    return now.includes('second_wind') && now.length === STOP_SHELF_RELICS && now.filter((id) => id !== 'second_wind').every((id) => !before.includes(id)) && r.stopSetAside === 'second_wind' ? null : `shelf ${stopShelfRelics(b).join('/')} -> ${now.join('/')}`;
                }
            },
            { step: { do: 'buy', item: 'second_wind' }, says: 'buying it takes the mark off', expect: (r) => ((r.relics ?? []).includes('second_wind') && r.stopSetAside === undefined ? null : `relics ${(r.relics ?? []).join('/')}, set aside ${r.stopSetAside}`) }
        ]
    },
    {
        id: 'stop-synergy',
        title: 'A relic that works with yours',
        mechanic: 'From rules 113 the shelf draws its three relics by rarity, never one you hold, and when you hold a relic at least one of the three works with it (a shared tag: an evolution partner, an element, the combo, sight, mercy or the hoard). The shelf names which relic it works with.',
        graphMechanicIds: ['progression.store_stop', 'inventory.relics'],
        tryThis: 'You hold the Glass Crown. Clear floor 3: one relic on the shelf says it works with your Glass Crown, and the Crown itself is not on the shelf.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 0, relics: ['glass_crown'], runRulesVersion: STOP_CHOICE_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the shelf holds three relics, none held, and one says it works with the Glass Crown',
                expect: (r) => {
                    const shelf = stopShelfRelics(r);
                    const rows = storeOffer(r).filter((row) => shelf.includes(row.id as RelicId));
                    return r.status === 'levelComplete' && shelf.length === STOP_SHELF_RELICS && !shelf.includes('glass_crown') && shelf.some((id) => worksWithHeld(id, ['glass_crown']) === 'glass_crown') && rows.some((row) => row.worksWith === 'glass_crown') && rows.every((row) => row.rarity !== undefined)
                        ? null : `status ${r.status}, shelf ${shelf.join('/')}`;
                }
            }
        ]
    },
    {
        id: 'interest-coin-every-floor',
        title: 'The Interest Coin pays every floor',
        mechanic: 'From rules 111 the Interest Coin pays the stop’s interest on every floor’s clear, not only at the stop - capped the same way.',
        graphMechanicIds: ['inventory.relics', 'economy.gold'],
        tryThis: 'You hold the Interest Coin and 80 gold on floor 4, which is not a stop. Clear it: interest, up to its cap of ten.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 4, run: { gold: 80, relics: ['interest_coin'], runRulesVersion: SCARCE_GOLD_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear pays the full interest, ten, though floor 4 is no stop',
                expect: (r) => (r.status === 'levelComplete' && r.lastLevelResult?.stopInterest === STOP_INTEREST_CAP && interestFor(r) === 0 ? null : `status ${r.status}, interest ${r.lastLevelResult?.stopInterest}`)
            }
        ]
    },
    {
        id: 'relic-prices-by-act',
        title: 'Prices climb by act',
        mechanic: 'From rules 111 a relic costs nine times its old price at the Gate’s stops, and more each act after: twice that in the Living Dungeon, three and a half in the Deep, four in the Abyss. A supply costs five times its old price, by the same steps.',
        graphMechanicIds: ['progression.store_stop', 'economy.gold'],
        tryThis: 'Clear floor 3 and read the prices on the shelf; then compare a stop in the Living Dungeon.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 0, runRulesVersion: SCARCE_GOLD_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the Gate’s stop: a life costs 20, a relic nine times its old price; the same shelf a floor into the Living Dungeon costs twice that',
                expect: (r) => {
                    const life = storePrice(r, 'miss');
                    const living = { ...r, board: { ...r.board!, level: 12 } };
                    return life === 4 * SUPPLY_PRICE_SCALE && storePrice(r, 'long_look') === 8 * RELIC_PRICE_SCALE && storePrice(living, 'long_look') === 2 * 8 * RELIC_PRICE_SCALE && storePrice(living, 'miss') === 2 * 4 * SUPPLY_PRICE_SCALE
                        ? null
                        : `life ${life}, Long Look ${storePrice(r, 'long_look')}, Living Dungeon ${storePrice(living, 'long_look')} / ${storePrice(living, 'miss')}`;
                }
            }
        ]
    },
    // Relics on a streak (`relic-streak-rules.ts`, rules 112). The boards are checkerboards of two elements, so no match pops a neighbour.
    {
        id: 'tide-heart-shows-pair',
        title: 'Tide Heart: a Tide pair shown, a Tide miss forgiven',
        mechanic: `From rules 112 a floor's first Tide match shows a face-down Tide pair until the next flip (${TIDE_HEART_PAIRS_SHOWN} a floor), and its first ${TIDE_HEART_FREE_MISSES_112} miss that turns a Tide card costs no life; other misses cost what they always did.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.lantern_light'],
        tryThis: 'You hold the Tide Heart. Match a Tide pair: two face-down Tide cards of one pair light up. Match another: nothing more. Miss on two Ember cards: a life goes. Miss turning a Tide card: it costs nothing. Do it again: a life goes.',
        build: () => room(['a:t b:e c:t d:e', 'e:e f:t g:e h:t', 'a:t b:e c:t d:e', 'e:e f:t g:e h:t'], { misses: 3, run: { relics: ['tide_heart'], runRulesVersion: RELIC_STREAK_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the Tide match shows both cards of one face-down Tide pair, and the board is told',
                expect: (r) => {
                    const lit = r.lanternLitTileIds.map((id) => r.board!.tiles.find((t) => t.id === id)!);
                    const trigger = r.relicTriggers?.at(-1);
                    return lit.length === 2 && lit.every((t) => t.suit === 'tide' && t.state === 'hidden' && t.pairKey === lit[0]!.pairKey) && trigger?.id === 'tide_heart' && trigger.effect === 'reveal' && trigger.amount === 2
                        ? null
                        : `lit ${r.lanternLitTileIds.join(',')}, trigger ${JSON.stringify(trigger)}`;
                }
            },
            { step: { do: 'match', pairKey: 'c' }, says: 'the second Tide match shows nothing: one pair a floor', expect: (r, b) => (r.lanternLitTileIds.length === 0 && r.tideHeartShownThisFloor === TIDE_HEART_PAIRS_SHOWN && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `lit ${r.lanternLitTileIds.join(',')}, shown ${r.tideHeartShownThisFloor}`) },
            { step: { do: 'miss', a: 'b-1', b: 'd-1' }, says: 'a miss on two Ember cards costs its life', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) },
            { step: { do: 'miss', a: 'b-1', b: 'h-1' }, says: 'a miss that turns a Tide card costs no life, and the board is told', expect: (r, b) => (missesLeft(r) === missesLeft(b) && r.relicTriggers?.at(-1)?.id === 'tide_heart' && r.relicTriggers?.at(-1)?.effect === 'free_miss' ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'miss', a: 'd-1', b: 'h-1' }, says: 'the next Tide miss costs a life: one a floor', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'frenzy-dial-combo',
        title: 'Frenzy Dial: three in a row holds a life',
        mechanic: `From rules 112 every ${DIAL_MATCHES_PER_LIFE} matches in a row hold a life above the cap for the floor, up to two; a miss spends a held life before the bank.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.chain_chunk_fever', 'economy.miss_bank'],
        tryThis: 'You hold the Frenzy Dial and a full bank. Match three pairs in a row: the Dial holds a life. Three more: two. Then miss three times: the Dial pays twice, the bank the third.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 4, run: { relics: ['frenzy_dial'], runRulesVersion: RELIC_STREAK_FROM } }),
        script: [
            { step: { do: 'matchOther' }, says: 'one in a row: nothing yet', expect: (r) => (frenzyDialLivesLeft(r) === 0 ? null : `dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'matchOther' }, says: 'two in a row: nothing yet', expect: (r) => (frenzyDialLivesLeft(r) === 0 ? null : `dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'matchOther' }, says: 'three in a row: the Dial holds a life above the cap, and the board is told', expect: (r) => (frenzyDialLivesLeft(r) === 1 && r.relicTriggers?.at(-1)?.id === 'frenzy_dial' && r.relicTriggers?.at(-1)?.effect === 'life' ? null : `dial ${frenzyDialLivesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'matchOther' }, says: 'four', expect: (r) => (frenzyDialLivesLeft(r) === 1 ? null : `dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'matchOther' }, says: 'five', expect: (r) => (frenzyDialLivesLeft(r) === 1 ? null : `dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'matchOther' }, says: 'six in a row: two held', expect: (r) => (frenzyDialLivesLeft(r) === 2 ? null : `dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'missAny' }, says: 'the first miss spends a held life, not the bank', expect: (r, b) => (missesLeft(r) === missesLeft(b) && frenzyDialLivesLeft(r) === 1 && r.relicTriggers?.at(-1)?.effect === 'free_miss' ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'missAny' }, says: 'the second spends the other', expect: (r, b) => (missesLeft(r) === missesLeft(b) && frenzyDialLivesLeft(r) === 0 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, dial ${frenzyDialLivesLeft(r)}`) },
            { step: { do: 'missAny' }, says: 'the third costs a life from the bank', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'tallow-candle-three',
        title: 'Tallow Candle: one match fewer',
        mechanic: `From rules 112 the Tallow Candle lights the face-down cards beside each of a floor's first ${TALLOW_CANDLE_MATCHES_FROM_112} matches until the next flip; the next match lights nothing.`,
        graphMechanicIds: ['inventory.relics', 'board.lantern_light'],
        tryThis: `You hold the Tallow Candle. Match ${TALLOW_CANDLE_MATCHES_FROM_112} pairs: each lights the cards beside it. The next lights nothing.`,
        build: () =>
            room(['a:e b:t c:m d:b e:e', 'f:t g:m h:b i:e j:t', 'a:e b:t c:m d:b e:e', 'f:t g:m h:b i:e j:t'], { run: { relics: ['tallow_candle'], runRulesVersion: RELIC_STREAK_FROM } }),
        script: (['a', 'b', 'c', 'd', 'e'] as const).map((pairKey, index) =>
            index < TALLOW_CANDLE_MATCHES_FROM_112
                ? {
                      step: { do: 'match' as const, pairKey },
                      says: `match ${index + 1} lights the cards beside it, and the board is told`,
                      expect: (r: RunState) => {
                          const lit = r.lanternLitTileIds;
                          const trigger = r.relicTriggers?.at(-1);
                          return lit.length > 0 && trigger?.id === 'tallow_candle' && trigger.effect === 'light' && trigger.amount === lit.length ? null : `lit ${lit.join(',')}, trigger ${JSON.stringify(trigger)}`;
                      }
                  }
                : { step: { do: 'match' as const, pairKey }, says: 'the next match lights nothing', expect: (r: RunState) => (r.lanternLitTileIds.length === 0 ? null : `lit ${r.lanternLitTileIds.join(',')}`) }
        )
    },
    {
        id: 'gamblers-purse-loss',
        title: 'Gambler’s Purse: a miss at Sharp costs a life more',
        mechanic: 'From rules 112, while the Gambler’s Purse is held, a miss made with the combo at Sharp or better costs a life more, and the board says so; below Sharp a miss costs what it always did.',
        graphMechanicIds: ['inventory.deciding_relics', 'board.chain_chunk_fever', 'economy.miss_bank'],
        tryThis: 'You hold the Gambler’s Purse, four lives and a combo of five, Sharp on this floor. Miss: two lives go. Miss again, the combo broken: one goes.',
        build: () => room(['a:t b:e c:t d:e', 'e:e f:t g:e h:t', 'a:t b:e c:t d:e', 'e:e f:t g:e h:t'], { misses: 4, streak: 5, run: { relics: ['gamblers_purse'], runRulesVersion: RELIC_STREAK_FROM } }),
        script: [
            { step: { do: 'missAny' }, says: 'the combo stands at Sharp on this floor of eight pairs: the miss costs two lives, and the board shows the life the Purse lost', expect: (r, b) => (runChainTier(b) === 'sharp' && missesLeft(r) === (missesLeft(b) ?? 0) - 2 && r.relicTriggers?.at(-1)?.id === 'gamblers_purse' && r.relicTriggers?.at(-1)?.effect === 'loss' ? null : `tier ${runChainTier(b)}, misses ${missesLeft(b)} -> ${missesLeft(r)}, trigger ${JSON.stringify(r.relicTriggers?.at(-1))}`) },
            { step: { do: 'missAny' }, says: 'the miss broke the combo: below Sharp the next miss costs one life, as ever', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 && (r.relicTriggers ?? []).length === (b.relicTriggers ?? []).length ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) }
        ]
    },
    {
        id: 'gamblers-purse-win',
        title: 'Gambler’s Purse: a clear at Sharp wins lives',
        mechanic: `From rules 112 a floor cleared with the combo at Sharp or better, while the Gambler’s Purse is held, holds ${GAMBLERS_PURSE_LIVES} lives above the cap on the next floor; a miss there spends one before the bank.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.chain_chunk_fever', 'economy.miss_bank'],
        tryThis: 'You hold the Gambler’s Purse. Clear this floor without a miss: the combo clears at Sharp and the Purse wins three lives. Go down: the next floor holds them above your cap. Miss: a held life goes, not yours.',
        build: () => room(['a:t b:e c:t', 'd:e e:t f:e', 'a:t b:e c:t', 'd:e e:t f:e'], { level: 6, misses: 4, run: { relics: ['gamblers_purse'], runRulesVersion: RELIC_STREAK_FROM } }),
        script: [
            { step: { do: 'clear' }, says: 'cleared at Sharp: the Purse wins three lives for the next floor, and the board is told', expect: (r) => (r.status === 'levelComplete' && r.lastLevelResult?.gamblersPurseLives === GAMBLERS_PURSE_LIVES && r.relicTriggers?.at(-1)?.id === 'gamblers_purse' && r.relicTriggers?.at(-1)?.effect === 'life' ? null : `status ${r.status}, won ${r.lastLevelResult?.gamblersPurseLives}, tier ${r.lastLevelResult?.momentumBonusTier}`) },
            { step: { do: 'advance' }, says: 'the next floor opens holding them above the cap', expect: (r) => (relicLivesHeld(r, 'gamblers_purse') === GAMBLERS_PURSE_LIVES ? null : `held ${relicLivesHeld(r, 'gamblers_purse')}`) },
            { step: { do: 'study' }, says: 'the study ends', expect: (r) => (r.status === 'playing' ? null : `status ${r.status}`) },
            { step: { do: 'missAny' }, says: 'a miss spends a held life, not the bank', expect: (r, b) => (missesLeft(r) === missesLeft(b) && relicLivesHeld(r, 'gamblers_purse') === GAMBLERS_PURSE_LIVES - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, held ${relicLivesHeld(r, 'gamblers_purse')}`) }
        ]
    },
    {
        id: 'hot-streak',
        title: 'Hot Streak: Fever pays, a miss at Fever costs',
        mechanic: `From rules 114, while Hot Streak is held, every match made with the combo at Fever pays ${HOT_STREAK_MATCH_GOLD} gold, and a miss made at Fever costs ${HOT_STREAK_MISS_GOLD}; below Fever it does nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.chain_chunk_fever', 'economy.gold'],
        tryThis: 'You hold Hot Streak, 5 gold and a combo at Fever on this floor of twenty-four pairs. Match twice: a gold each. Miss: three gold go. Miss again, the combo broken: nothing.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 4, streak: chainTierRungs(24).fever, run: { relics: ['hot_streak'], gold: 5, runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a match at Fever pays a gold, and the board is told', expect: (r, b) => hotStreakPaid(r, b) },
            { step: { do: 'match', pairKey: 'b' }, says: 'so does the next', expect: (r, b) => hotStreakPaid(r, b) },
            {
                step: { do: 'missAny' },
                says: 'a miss at Fever costs three gold, and the board shows the loss',
                expect: (r, b) => {
                    const lost = newTriggers(r, b).find((entry) => entry.id === 'hot_streak');
                    return runChainTier(b) === 'fever' && runGold(r) === runGold(b) - HOT_STREAK_MISS_GOLD && lost?.effect === 'loss' && lost.amount === HOT_STREAK_MISS_GOLD ? null : `tier ${runChainTier(b)}, gold ${runGold(b)} -> ${runGold(r)}, trigger ${JSON.stringify(lost)}`;
                }
            },
            { step: { do: 'missAny' }, says: 'the combo is broken: the next miss costs no gold', expect: (r, b) => (runGold(r) === runGold(b) && newTriggers(r, b).length === 0 ? null : `gold ${runGold(b)} -> ${runGold(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) }
        ]
    },
    {
        id: 'hot-streak-empty-purse',
        title: 'Hot Streak: never below an empty purse',
        mechanic: 'Hot Streak’s loss comes out of the gold you hold: with none, a miss at Fever costs no gold and the board shows no loss.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.gold'],
        tryThis: 'You hold Hot Streak, no gold and a combo at Fever. Miss: the purse stays at 0.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 4, streak: chainTierRungs(24).fever, run: { relics: ['hot_streak'], gold: 0, runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'missAny' }, says: 'the miss at Fever finds no gold to take', expect: (r, b) => (runChainTier(b) === 'fever' && runGold(r) === 0 && newTriggers(r, b).length === 0 ? null : `tier ${runChainTier(b)}, gold ${runGold(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) }
        ]
    },
    {
        id: 'blood-price',
        title: 'Blood Price: a miss that breaks a combo pays gold',
        mechanic: `From rules 114, while Blood Price is held, once a floor a miss that breaks a combo, however short, pays ${BLOOD_PRICE_GOLD} gold; it still costs its life.`,
        graphMechanicIds: ['inventory.deciding_relics', 'board.chain_chunk_fever', 'economy.gold', 'economy.miss_bank'],
        tryThis: 'You hold Blood Price and a combo of two. Miss: a life goes and 3 gold comes. Miss again, with no combo left to break: only the life goes. Match, then miss: the combo breaks, but Blood Price has paid this floor.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 4, streak: 2, run: { relics: ['blood_price'], gold: 5, runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            {
                step: { do: 'missAny' },
                says: 'the miss breaks the combo of two: a life goes, 3 gold comes, and the board is told',
                expect: (r, b) => {
                    const paid = newTriggers(r, b).find((entry) => entry.id === 'blood_price');
                    return b.stats.currentStreak === 2 && r.stats.currentStreak === 0 && missesLeft(r) === (missesLeft(b) ?? 0) - 1 && runGold(r) === runGold(b) + BLOOD_PRICE_GOLD && paid?.effect === 'gold' && paid.amount === BLOOD_PRICE_GOLD ? null : `combo ${b.stats.currentStreak} -> ${r.stats.currentStreak}, misses ${missesLeft(b)} -> ${missesLeft(r)}, gold ${runGold(b)} -> ${runGold(r)}, trigger ${JSON.stringify(paid)}`;
                }
            },
            { step: { do: 'missAny' }, says: 'with no combo standing a miss pays nothing', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 && runGold(r) === runGold(b) && newTriggers(r, b).length === 0 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, gold ${runGold(b)} -> ${runGold(r)}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'a match starts a combo again', expect: (r) => (r.stats.currentStreak > 0 ? null : `combo ${r.stats.currentStreak}`) },
            { step: { do: 'missAny' }, says: 'it breaks, but Blood Price has paid once this floor', expect: (r, b) => (b.stats.currentStreak > 0 && r.stats.currentStreak === 0 && runGold(r) === runGold(b) && newTriggers(r, b).length === 0 ? null : `combo ${b.stats.currentStreak} -> ${r.stats.currentStreak}, gold ${runGold(b)} -> ${runGold(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) }
        ]
    },
    {
        id: 'mend-thread',
        title: 'Mend Thread: a life back on the match after a miss',
        mechanic: `From rules 114, while the Mend Thread is held, the first match after a miss gives back ${MEND_THREAD_LIVES} life, once a floor; a match before any miss gives nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Mend Thread and four lives. Match: nothing, nothing was lost. Miss, then match: the life comes back.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 4, run: { relics: ['mend_thread'], runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a match before any miss gives nothing back', expect: (r, b) => (missesLeft(r) === missesLeft(b) && newTriggers(r, b).length === 0 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) },
            { step: { do: 'missAny' }, says: 'a miss costs a life', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) },
            { step: { do: 'match', pairKey: 'b' }, says: 'the next match gives it back, and the board is told', expect: (r, b) => mendThreadMended(r, b) }
        ]
    },
    {
        id: 'mend-thread-once',
        title: 'Mend Thread: once a floor',
        mechanic: 'The Mend Thread gives back one life a floor: once it has, more misses and a match give nothing until the next floor.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Mend Thread, already spent on this floor. Miss and match: no life comes back.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 5, run: { relics: ['mend_thread'], relicUsesThisFloor: { mend_thread: MEND_THREAD_LIVES }, runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'missAny' }, says: 'a miss', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the thread is spent for this floor: no life comes back', expect: (r, b) => (missesLeft(r) === missesLeft(b) && newTriggers(r, b).length === 0 && (r.relicUsesThisFloor?.mend_thread ?? 0) === MEND_THREAD_LIVES ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) }
        ]
    },
    {
        id: 'mend-thread-forgiven',
        title: 'Mend Thread: a forgiven miss mends nothing',
        mechanic: 'A miss another relic forgives (Second Wind, the Tide Heart, a held life) cost no life, so the Mend Thread does not count it: the match after it gives nothing back.',
        graphMechanicIds: ['inventory.deciding_relics', 'economy.miss_bank'],
        tryThis: 'You hold the Second Wind and the Mend Thread, two lives of four. Miss: the Second Wind forgives it. Match: no life comes back. Miss again, paid this time, and match: the life comes back.',
        build: () => room(STREAK_RELIC_FLOOR, { misses: 2, run: { relics: ['second_wind', 'mend_thread'], runRulesVersion: RELIC_POOL_FROM } }),
        script: [
            { step: { do: 'missAny' }, says: 'the Second Wind forgives the miss: no life spent', expect: (r, b) => (missesLeft(r) === missesLeft(b) && newTriggers(r, b).some((entry) => entry.id === 'second_wind') ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'nothing was lost, so the thread gives nothing back', expect: (r, b) => (missesLeft(r) === missesLeft(b) && !newTriggers(r, b).some((entry) => entry.id === 'mend_thread') ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}, triggers ${JSON.stringify(newTriggers(r, b))}`) },
            { step: { do: 'missAny' }, says: 'the next miss is paid from the bank', expect: (r, b) => (missesLeft(r) === (missesLeft(b) ?? 0) - 1 ? null : `misses ${missesLeft(b)} -> ${missesLeft(r)}`) },
            { step: { do: 'match', pairKey: 'b' }, says: 'the match after it gives the life back, and the board is told', expect: (r, b) => mendThreadMended(r, b) }
        ]
    },
    {
        id: 'restless-floor',
        title: 'The restless floor',
        mechanic: 'Every third turn, hidden cards trade places.',
        graphMechanicIds: ['hazard.restless_floor'],
        tryThis: 'Play three turns and watch two face-down cards trade places on the third.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { mutators: ['restless_floor'] }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'turn one, nothing moves', expect: (r) => (r.restlessDriftsThisFloor ?? 0) === 0 ? null : 'drifted on turn one' },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'turn two, nothing moves', expect: (r) => (r.restlessDriftsThisFloor ?? 0) === 0 ? null : 'drifted on turn two' },
            {
                step: { do: 'miss', a: 'e-1', b: 'f-1' },
                says: 'turn three, hidden cards trade places',
                expect: (r, before) => {
                    if ((r.restlessDriftsThisFloor ?? 0) !== 1) return `drifts ${r.restlessDriftsThisFloor}`;
                    const order = (run: RunState) => (run.board?.tiles ?? []).map((t) => t.id).join(',');
                    return order(r) !== order(before) ? null : 'no card moved';
                }
            }
        ]
    },
    {
        id: 'magpie',
        title: 'The magpie',
        mechanic: 'Every third miss of the run, the magpie takes a matched pair back.',
        graphMechanicIds: ['hazard.magpie_thief'],
        tryThis: 'Match a, then miss three times: the bird puts a pair back face down.',
        build: () => room(['a:e b:t c:m d:b', 'a:e b:t c:m d:b'], { mutators: ['magpie_thief'], misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a is matched', expect: isGone('a') },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'miss one', expect: (r) => (r.magpieTheftsThisFloor === 0 ? null : 'stole on miss one') },
            { step: { do: 'miss', a: 'b-1', b: 'd-1' }, says: 'miss two', expect: (r) => (r.magpieTheftsThisFloor === 0 ? null : 'stole on miss two') },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'miss three: the bird takes a back', expect: (r) => (r.magpieTheftsThisFloor === 1 && standing(r, 'a') ? null : `thefts ${r.magpieTheftsThisFloor}, a standing ${standing(r, 'a')}`) }
        ]
    },
    {
        id: 'score-glint',
        title: 'The score glint',
        mechanic: 'A glint pair pays 25 on top of its match.',
        graphMechanicIds: ['findable.score_glint'],
        tryThis: 'Match the glint pair, then a plain one, and compare what each paid.',
        build: () =>
            room(['a:e b:t', 'c:m a:e', 'b:t c:m'], {
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, findableKind: 'score_glint' as const } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the glint pays its 25',
                expect: (r, before) => (r.stats.totalScore - before.stats.totalScore >= 25 && r.findablesClaimedThisFloor === 1 ? null : `paid ${r.stats.totalScore - before.stats.totalScore}, claimed ${r.findablesClaimedThisFloor}`)
            }
        ]
    },
    {
        id: 'peek',
        title: 'Peek',
        mechanic: 'A peek shows one hidden card for a moment: no turn, no miss, one charge.',
        graphMechanicIds: ['power.peek', 'inventory.peek_charge'],
        tryThis: 'Press Peek and pick a card. It shows its face, then goes back down.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { peekCharges: 1 } }),
        script: [
            {
                step: { do: 'peek', tileId: 'a-1' },
                says: 'a-1 is shown, the charge is spent, nothing else moved',
                expect: expectAll(costsNothing, (r) => (r.peekCharges === 0 && r.peekRevealedTileIds.includes('a-1') ? null : `peeks ${r.peekCharges}, shown ${r.peekRevealedTileIds.join(',')}`))
            }
        ]
    },
    {
        id: 'shuffle',
        title: 'Shuffle',
        mechanic: 'A shuffle deals the hidden cards again: no turn, no miss, one charge.',
        graphMechanicIds: ['power.shuffle', 'inventory.shuffle_charge'],
        tryThis: 'Press Shuffle and watch the face-down cards move.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { shuffleCharges: 1 } }),
        script: [
            {
                step: { do: 'shuffle' },
                says: 'the hidden cards move and the charge is spent',
                expect: expectAll(costsNothing, (r, b) => (r.shuffleCharges === 0 && order(r) !== order(b) ? null : `shuffles ${r.shuffleCharges}, moved ${order(r) !== order(b)}`))
            }
        ]
    },
    {
        id: 'tile-swap',
        title: 'Swap two cards',
        mechanic: 'A swap trades two hidden cards you choose, from the row/swap charge.',
        graphMechanicIds: ['power.tile_swap', 'inventory.region_shuffle_charge'],
        tryThis: 'Press Swap, then pick the top-left card and the bottom-right one.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { regionShuffleCharges: 1 } }),
        script: [
            {
                step: { do: 'swap', a: 'a-1', b: 'f-2' },
                says: 'a-1 and f-2 trade places',
                expect: expectAll(costsNothing, (r, b) =>
                    positionOf(r, 'a-1') === positionOf(b, 'f-2') && positionOf(r, 'f-2') === positionOf(b, 'a-1') && r.regionShuffleCharges === 0
                        ? null
                        : `a-1 at ${positionOf(r, 'a-1')}, charges ${r.regionShuffleCharges}`
                )
            }
        ]
    },
    {
        id: 'row-shuffle',
        title: 'Shuffle a row',
        mechanic: 'A row shuffle deals one row again and leaves every other row where it was.',
        graphMechanicIds: ['power.region_shuffle', 'inventory.region_shuffle_charge'],
        tryThis: 'Press the row shuffle and pick the top row.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { regionShuffleCharges: 1 } }),
        script: [
            {
                step: { do: 'rowShuffle', row: 0 },
                says: 'the top row moves, the rest stay',
                expect: expectAll(costsNothing, (r, b) => {
                    const top = (run: RunState) => order(run).split(',').slice(0, 3).join(',');
                    const rest = (run: RunState) => order(run).split(',').slice(3).join(',');
                    return top(r) !== top(b) && rest(r) === rest(b) && r.regionShuffleCharges === 0 ? null : 'the wrong cards moved';
                })
            }
        ]
    },
    {
        id: 'undo',
        title: 'Undo',
        mechanic: 'Undo takes back a second flip before the turn resolves: no miss, one use a floor.',
        graphMechanicIds: ['power.undo_resolve', 'inventory.undo_charge'],
        tryThis: 'Flip two cards that do not match, and press Undo before they turn back.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { undoUsesThisFloor: 1 } }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'one card up', expect: statusIs('playing') },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'two cards up, the turn is resolving', expect: statusIs('resolving') },
            {
                step: { do: 'undo' },
                says: 'both go back down and nothing was charged',
                expect: expectAll(statusIs('playing'), costsNothing, isStanding('a'), isStanding('b'), (r) => (r.undoUsesThisFloor === 0 ? null : `undo ${r.undoUsesThisFloor}`))
            }
        ]
    },
    {
        id: 'flash-pair',
        title: 'Flash pair',
        mechanic: 'In practice and wild runs, a flash shows both halves of one hidden pair.',
        graphMechanicIds: ['power.flash_pair', 'inventory.flash_pair_charge'],
        tryThis: 'Press Flash: two matching cards show their faces for a moment.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { flashPairCharges: 1, practiceMode: true } }),
        script: [
            {
                step: { do: 'flash' },
                says: 'both halves of one pair are shown and the charge is spent',
                expect: expectAll(costsNothing, (r) => {
                    const shown = r.flashPairRevealedTileIds.map((id) => r.board?.tiles.find((t) => t.id === id)?.pairKey);
                    return r.flashPairCharges === 0 && shown.length === 2 && shown[0] === shown[1] ? null : `charges ${r.flashPairCharges}, shown ${shown.join(',')}`;
                })
            }
        ]
    },
    {
        id: 'echo',
        title: 'Echo',
        mechanic: 'Matching an Echo pair cleanly grants a peek charge.',
        graphMechanicIds: ['trait.echo', 'inventory.peek_charge'],
        tryThis: 'Match the Echo pair a and watch the Peek count go up.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { peekCharges: 0 }, tiles: withTrait('a', 'echo') }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the clean Echo match grants a peek', expect: (r) => (r.peekCharges === 1 ? null : `peeks ${r.peekCharges}`) }
        ]
    },
    {
        id: 'heavy',
        title: 'Heavy',
        mechanic: 'A Heavy pair pays 35 more on a clean match, and a miss on it costs two from the bank.',
        graphMechanicIds: ['trait.heavy', 'economy.miss_bank'],
        tryThis: 'Miss with the Heavy card: two misses go. Then match it for the bonus.',
        /*
         * Until Gen 262 the bank charged one miss for every mismatch whatever the turn charged in
         * tries, so the extra miss printed on this card had cost nothing since the bank replaced
         * the try counter. This room is where that is walked.
         */
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { tiles: withTrait('a', 'heavy') }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'a miss on Heavy costs two', expect: missesAre(1) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a plain miss costs one', expect: missesAre(0) },
            { step: { do: 'match', pairKey: 'a' }, says: 'the Heavy match still pays its 35 on top', expect: (r, b) => (r.stats.totalScore - b.stats.totalScore >= 35 ? null : `paid ${r.stats.totalScore - b.stats.totalScore}`) }
        ]
    },
    {
        id: 'gambit',
        title: 'The Gambit',
        mechanic: 'Once a floor, a third card after two that miss: if it completes a pair, the turn is a match.',
        graphMechanicIds: ['power.gambit', 'inventory.gambit_token'],
        tryThis: 'Flip a and b, then before they turn back flip the other a: the gambit makes it a match.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { gambitAvailableThisFloor: true, gambitThirdFlipUsed: false } }),
        script: [
            {
                step: { do: 'gambit', a: 'a-1', b: 'b-1', third: 'a-2' },
                says: 'the third card completes a: a match, no miss, the gambit is spent',
                expect: expectAll(isGone('a'), isStanding('b'), missesAre(3), (r) => (r.gambitThirdFlipUsed && !r.gambitAvailableThisFloor ? null : 'the gambit was not spent'))
            }
        ]
    },
    {
        id: 'pin',
        title: 'Pins',
        mechanic: 'A pin marks a hidden card to remember; a shuffle moves the cards, so it clears the pins.',
        graphMechanicIds: ['power.pin', 'power.shuffle'],
        tryThis: 'Pin a card, then shuffle: the pin goes, because the card it marked has moved.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { shuffleCharges: 1 } }),
        script: [
            { step: { do: 'pin', tileId: 'a-1' }, says: 'a-1 carries a pin', expect: expectAll(costsNothing, (r) => (r.pinnedTileIds.includes('a-1') ? null : 'a-1 is not pinned')) },
            { step: { do: 'shuffle' }, says: 'the shuffle clears the pin it would have made a lie of', expect: (r) => (r.pinnedTileIds.length === 0 ? null : `pins ${r.pinnedTileIds.join(',')}`) }
        ]
    },
    {
        id: 'wild',
        title: 'The wild joker',
        mechanic: 'The joker matches any card, and its pair goes with it: the joker stands in for the partner.',
        graphMechanicIds: ['board.wild_joker_tile', 'power.wild_match', 'inventory.wild_match_token'],
        tryThis: 'Flip the joker, then any card: that whole pair is gone. Clear the rest and the floor ends.',
        /*
         * Gen 262: the joker used to claim only the card it was flipped with, leaving the partner face
         * down with nothing to pair - every Wild run softlocked on its first joker. The clear at the
         * end is the half of this room that matters.
         */
        build: () =>
            room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b w:e'], {
                run: { wildMenuRun: true, wildMatchesRemaining: 1 },
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'w' ? { ...t, id: 'joker', pairKey: WILD_PAIR_KEY } : t))
            }),
        script: [
            { step: { do: 'wild', tileId: 'a-1' }, says: 'the joker takes the whole of pair a', expect: expectAll(isGone('a'), missesAre(3), (r) => (r.wildMatchesRemaining === 0 ? null : `jokers ${r.wildMatchesRemaining}`)) },
            { step: { do: 'clear' }, says: 'the rest clears and so does the floor', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'conduit',
        title: 'Conduit',
        mechanic: 'A clean Conduit match turns neighbouring traits into score; an Echo next to it adds a peek.',
        graphMechanicIds: ['trait.conduit', 'trait.echo'],
        tryThis: 'Both Conduit cards (a) sit next to an Echo card (c). Match a and count the peeks.',
        build: () =>
            room(['a:e c:t b:m d:b', 'e:e c:t a:e f:m', 'b:m d:b e:e f:m'], {
                run: { peekCharges: 0 },
                tiles: (tiles) => withTrait('c', 'echo')(withTrait('a', 'conduit')(tiles))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the Conduit sparks the Echo beside it: a peek, and more score than a plain match',
                expect: (r) => (r.peekCharges === 1 ? null : `peeks ${r.peekCharges}`)
            }
        ]
    },
    {
        id: 'stasis',
        title: 'Stasis',
        mechanic: 'A clean Stasis match locks a neighbouring trait card: it cannot be the first card of the next turn.',
        graphMechanicIds: ['trait.stasis', 'trait.heavy'],
        tryThis: 'Match the Stasis pair (s). The Heavy card beside it will not open first - but it will open second.',
        build: () => room(['s:e h:t a:m b:b', 'c:b d:m h:t s:e', 'a:m b:b c:b d:m'], { tiles: (tiles) => withTrait('h', 'heavy')(withTrait('s', 'stasis')(tiles)) }),
        script: [
            { step: { do: 'match', pairKey: 's' }, says: 'the Stasis match locks h-1', expect: (r) => (r.stickyBlockIndex === positionOf(r, 'h-1') ? null : `lock at ${r.stickyBlockIndex}`) },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a first card elsewhere is fine', expect: statusIs('playing') },
            { step: { do: 'flip', tileId: 'h-1' }, says: 'the locked card opens as the second card', expect: (r) => (r.board?.flippedTileIds.includes('h-1') ? null : 'the locked card would not open second') }
        ]
    },
    // The trait relics (rules 114, `relic-pool-trait.ts`): each reads one trait mark, and the board says when it acts.
    {
        id: 'lead-apron',
        title: 'Lead Apron: a Heavy miss costs one life, once a floor',
        mechanic: 'From rules 114, while the Lead Apron is held, the first miss each floor that turns a Heavy card costs one life instead of two; the next costs two, as ever.',
        graphMechanicIds: ['inventory.deciding_relics', 'trait.heavy', 'economy.miss_bank'],
        tryThis: 'You hold the Lead Apron and four lives; pair a is Heavy. Miss turning a Heavy card: one life goes, not two. Do it again: two go.',
        build: () => traitRelicRoom(['lead_apron'], 'a', 'heavy', 4),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the first Heavy miss costs one life, and the board shows the life spared', expect: expectAll(missesAre(3), poolTold('lead_apron', 'life', 1)) },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'the second Heavy miss costs two: once a floor', expect: expectAll(missesAre(1), poolQuiet('lead_apron')) }
        ]
    },
    {
        id: 'conduit-coil',
        title: 'Conduit Coil: a Conduit match lights its neighbours',
        mechanic: `From rules 114, while the Conduit Coil is held, a Conduit match lights up to ${CONDUIT_COIL_CARDS} face-down cards beside it until the next flip; a plain match lights nothing.`,
        graphMechanicIds: ['inventory.deciding_relics', 'trait.conduit', 'board.lantern_light'],
        tryThis: `You hold the Conduit Coil; pair a is Conduit, with four face-down cards beside it. Match a: ${CONDUIT_COIL_CARDS} of them light up. Match c: the light goes, and nothing new is lit.`,
        build: () => traitRelicRoom(['conduit_coil'], 'a', 'conduit'),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the Conduit match lights two of the face-down cards beside it, and the board is told', expect: expectAll(litBeside('a', CONDUIT_COIL_CARDS), poolTold('conduit_coil', 'light', CONDUIT_COIL_CARDS)) },
            { step: { do: 'match', pairKey: 'c' }, says: 'the next flip put the light out, and a plain match lights nothing', expect: expectAll(litBeside('c', 0), poolQuiet('conduit_coil')) }
        ]
    },
    {
        id: 'stasis-anchor',
        title: 'Stasis Anchor: the locked card shows',
        mechanic: 'From rules 114, while the Stasis Anchor is held, a Stasis lock also shows the locked card face up until the next flip; it still cannot open the next turn.',
        graphMechanicIds: ['inventory.deciding_relics', 'trait.stasis', 'board.lantern_light'],
        tryThis: 'You hold the Stasis Anchor. Match the Stasis pair (s): the Heavy card it locks shows its face. Flip another card first: the face goes dark again.',
        build: () =>
            room(['s:e h:t a:m b:b', 'c:b d:m h:t s:e', 'a:m b:b c:b d:m'], {
                run: { relics: ['stasis_anchor'], runRulesVersion: RELIC_POOL_FROM },
                tiles: (tiles) => withTrait('h', 'heavy')(withTrait('s', 'stasis')(tiles))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 's' },
                says: 'the Stasis match locks h-1 and shows it, and the board is told',
                expect: expectAll(
                    (r) => (r.stickyBlockIndex === positionOf(r, 'h-1') && r.lanternLitTileIds.length === 1 && r.lanternLitTileIds[0] === 'h-1' ? null : `lock at ${r.stickyBlockIndex}, lit ${r.lanternLitTileIds.join(',')}`),
                    poolTold('stasis_anchor', 'reveal', 1)
                )
            },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'the next flip puts the shown card out', expect: (r) => (r.lanternLitTileIds.length === 0 ? null : `lit ${r.lanternLitTileIds.join(',')}`) }
        ]
    },
    // The trait charges (rules 115, `trait-charge-rules.ts`): bought at the stop, spent on the board.
    {
        id: 'sweep',
        title: 'Sweep: a pair of the trait you name leaves the board',
        mechanic: 'From rules 115 a Sweep names a trait, and one face-down pair carrying it leaves the board at once: no flip, no turn, no miss, no score. It takes a pair you have not turned a card of, when there is one.',
        graphMechanicIds: ['power.sweep', 'trait.heavy'],
        tryThis: 'Pairs a and e are Heavy (their backs do not say so). Peek at a card of a, then press Sweep and name Heavy: pair e goes, the one you knew nothing of, and a stays for you to match. With no sweep left, the tool stays dark.',
        build: () => room(TRAIT_RELIC_FLOOR, { run: { sweepCharges: 1, peekCharges: 1, runRulesVersion: TRAIT_CHARGES_FROM }, tiles: (tiles) => withTrait('e', 'heavy')(withTrait('a', 'heavy')(tiles)) }),
        script: [
            { step: { do: 'peek', tileId: 'a-1' }, says: 'a-1 is turned, so pair a is half known; no face-down back shows a trait', expect: (r) => (sightedTileIds(r).includes('a-1') && r.board!.tiles.filter((t) => t.state === 'hidden').every((t) => playerVisibleTile(t).tileTraitKind === undefined) ? null : `sighted ${sightedTileIds(r).join(',')}`) },
            {
                step: { do: 'sweep', trait: 'heavy' },
                says: 'the sweep takes pair e, the Heavy pair not yet seen, and costs nothing else',
                expect: expectAll(isGone('e'), isStanding('a'), costsNothing, (r, b) => (r.stats.totalScore === b.stats.totalScore && r.sweepCharges === 0 && r.board!.matchedPairs === b.board!.matchedPairs + 1 ? null : `score ${b.stats.totalScore} -> ${r.stats.totalScore}, sweeps ${r.sweepCharges}, pairs ${r.board!.matchedPairs}`))
            },
            { step: { do: 'sweep-refused', trait: 'heavy' }, says: 'with no sweep left, nothing more goes', expect: (r) => (sweepBlocked(r, 'heavy') === 'charges' && standing(r, 'a') ? null : `blocked ${sweepBlocked(r, 'heavy')}`) }
        ]
    },
    {
        id: 'sweep-last-pair',
        title: 'Sweep and the last pair',
        mechanic: 'A Sweep never takes the floor\'s last pair, whatever its trait: that pair is the clear, and the clear is a match.',
        graphMechanicIds: ['power.sweep', 'objective.floor_clear'],
        tryThis: 'One Heavy pair and a joker left, a sweep in hand: Sweep stays dark. Match the pair instead.',
        build: () =>
            room(['a:e b:t', 'a:e b:t'], {
                run: { sweepCharges: 1, runRulesVersion: TRAIT_CHARGES_FROM },
                board: { matchedPairs: 1, rows: 3 },
                tiles: (tiles) => [...withTrait('b', 'heavy')(tiles).map((t) => (t.pairKey === 'a' ? { ...t, state: 'matched' as const } : t)), tile('joker', WILD_PAIR_KEY, 'bone')]
            }),
        script: [
            { step: { do: 'sweep-refused', trait: 'heavy' }, says: 'the sweep has no target on the last pair', expect: (r) => (sweepBlocked(r, 'heavy') === 'last_pair' && standing(r, 'b') && r.sweepCharges === 1 ? null : `blocked ${sweepBlocked(r, 'heavy')}, sweeps ${r.sweepCharges}`) },
            { step: { do: 'match', pairKey: 'b' }, says: 'the pair is matched the way a floor ends', expect: isGone('b') }
        ]
    },
    {
        id: 'sweep-no-pair',
        title: 'Sweep names a trait the board holds',
        mechanic: 'A Sweep of a trait no face-down pair carries does nothing and keeps the charge; the tool says why. A trait the board does carry still sweeps.',
        graphMechanicIds: ['power.sweep', 'trait.stasis', 'trait.conduit'],
        tryThis: 'Only pair c carries a trait, Conduit. Press Sweep: Stasis, Echo and Heavy are greyed, no face-down pair carries them. Name Conduit: pair c goes.',
        build: () => room(TRAIT_RELIC_FLOOR, { run: { sweepCharges: 1, runRulesVersion: TRAIT_CHARGES_FROM }, tiles: withTrait('c', 'conduit') }),
        script: [
            { step: { do: 'sweep-refused', trait: 'stasis' }, says: 'no Stasis pair: the sweep is kept', expect: (r) => (sweepBlocked(r, 'stasis') === 'no_pair' && r.sweepCharges === 1 ? null : `blocked ${sweepBlocked(r, 'stasis')}, sweeps ${r.sweepCharges}`) },
            { step: { do: 'sweep', trait: 'conduit' }, says: 'the Conduit pair goes', expect: expectAll(isGone('c'), costsNothing) }
        ]
    },
    {
        id: 'inscribe',
        title: 'Inscription: write a trait onto a pair you have seen',
        mechanic: `From rules 115 an Inscription writes Echo, Conduit or Stasis onto a face-down pair whose two cards you have turned this floor. The pair then plays by that trait, its backs show the mark you wrote (a dealt trait stays on the face), and so does a relic that reads it: with the Conduit Coil, an inscribed Conduit match lights ${CONDUIT_COIL_CARDS} cards beside it.`,
        graphMechanicIds: ['power.inscribe', 'trait.conduit', 'inventory.deciding_relics'],
        tryThis: `You hold the Conduit Coil and an inscription. Peek at both cards of pair a, inscribe it Conduit, then match it: ${CONDUIT_COIL_CARDS} cards beside it light up.`,
        build: () => room(TRAIT_RELIC_FLOOR, { run: { relics: ['conduit_coil'], inscribeCharges: 1, peekCharges: 2, runRulesVersion: TRAIT_CHARGES_FROM } }),
        script: [
            { step: { do: 'peek', tileId: 'a-1' }, says: 'one card of a turned', expect: (r) => (sightedTileIds(r).includes('a-1') ? null : 'a-1 not sighted') },
            { step: { do: 'peek', tileId: 'a-2' }, says: 'both cards of a turned', expect: (r) => (inscribeBlocked(r, 'a-1', 'conduit') === null ? null : `blocked ${inscribeBlocked(r, 'a-1', 'conduit')}`) },
            {
                step: { do: 'inscribe', tileId: 'a-1', trait: 'conduit' },
                says: 'pair a now carries Conduit, and the inscription cost nothing else',
                expect: expectAll(costsNothing, (r) => (r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.tileTraitKind === 'conduit' && playerVisibleTile(t).tileTraitKind === 'conduit') && r.inscribeCharges === 0 ? null : 'pair a is not Conduit, or its backs do not show it'))
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'the inscribed Conduit match lights its neighbours through the Coil', expect: expectAll(litBeside('a', CONDUIT_COIL_CARDS), poolTold('conduit_coil', 'light', CONDUIT_COIL_CARDS)) }
        ]
    },
    {
        id: 'inscribe-unseen',
        title: 'Inscription asks for a pair you have seen',
        mechanic: 'An Inscription refuses a pair one of whose cards you have not turned this floor, and it never writes Heavy (a second life at risk that no relic pays for). Echo on a seen pair pays a peek when matched.',
        graphMechanicIds: ['power.inscribe', 'trait.echo', 'trait.heavy'],
        tryThis: 'Peek at a-1 only and try to inscribe pair a: refused. Peek at a-2 too: Heavy is still refused, Echo is written, and matching a gives a peek back.',
        build: () => room(TRAIT_RELIC_FLOOR, { run: { inscribeCharges: 1, peekCharges: 2, runRulesVersion: TRAIT_CHARGES_FROM } }),
        script: [
            { step: { do: 'peek', tileId: 'a-1' }, says: 'one card of a turned', expect: (r) => (sightedTileIds(r).includes('a-1') ? null : 'a-1 not sighted') },
            { step: { do: 'inscribe-refused', tileId: 'a-1', trait: 'echo' }, says: 'half a pair seen is refused, and the charge is kept', expect: (r) => (inscribeBlocked(r, 'a-1', 'echo') === 'unseen' && r.inscribeCharges === 1 ? null : `blocked ${inscribeBlocked(r, 'a-1', 'echo')}`) },
            { step: { do: 'peek', tileId: 'a-2' }, says: 'both cards of a turned', expect: (r) => (inscribeBlocked(r, 'a-1', 'echo') === null ? null : `blocked ${inscribeBlocked(r, 'a-1', 'echo')}`) },
            { step: { do: 'inscribe-refused', tileId: 'a-1', trait: 'heavy' }, says: 'Heavy is never written', expect: (r) => (inscribeBlocked(r, 'a-1', 'heavy') === 'trait' ? null : `blocked ${inscribeBlocked(r, 'a-1', 'heavy')}`) },
            { step: { do: 'inscribe', tileId: 'a-2', trait: 'echo' }, says: 'Echo is written onto both cards of a', expect: (r) => (r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.tileTraitKind === 'echo') ? null : 'pair a is not Echo') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the inscribed Echo match gives a peek back', expect: (r, b) => (r.peekCharges === b.peekCharges + 1 ? null : `peeks ${b.peekCharges} -> ${r.peekCharges}`) }
        ]
    },
    {
        id: 'stop-trait-charges',
        title: 'The stop sells the trait charges',
        mechanic: 'From rules 115 every stop shelves a Sweep and an Inscription beside the miss, the peek and the bomb, each dearer for every one already bought this run. A rules-114 stop shelves neither.',
        graphMechanicIds: ['progression.store_stop', 'power.sweep', 'power.inscribe', 'economy.gold'],
        tryThis: 'Clear floor 3 with a full purse. Buy a sweep and an inscription: each joins the dock. The next sweep costs more.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 400, runRulesVersion: TRAIT_CHARGES_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop opens with a sweep and an inscription on its shelf; a rules-114 stop has neither',
                expect: (r) => (r.status === 'levelComplete' && r.storeStock?.includes('sweep') && r.storeStock.includes('inscribe') && !rollStoreStock(r.runSeed, 3, [], TRAIT_CHARGES_FROM - 1).some((id) => id === 'sweep' || id === 'inscribe') ? null : `status ${r.status}, shelf ${(r.storeStock ?? []).join('/')}`)
            },
            {
                step: { do: 'buy', item: 'sweep' },
                says: 'a sweep is bought, and the next costs more',
                expect: (r, b) => (r.sweepCharges === 1 && runGold(b) - runGold(r) === storePrice(b, 'sweep') && storePrice(r, 'sweep') > storePrice(b, 'sweep') ? null : `sweeps ${r.sweepCharges}, gold ${runGold(b)} -> ${runGold(r)}`)
            },
            { step: { do: 'buy', item: 'inscribe' }, says: 'an inscription is bought', expect: (r, b) => (r.inscribeCharges === 1 && runGold(b) - runGold(r) === storePrice(b, 'inscribe') ? null : `inscriptions ${r.inscribeCharges}`) }
        ]
    },
    {
        id: 'stop-rarity-rank',
        title: 'A rare Long Look is the rank-3 one',
        mechanic: 'From rules 116 a ranked relic (Long Look, Deep Pockets, Gilded Chain, the Tallow Candle) is offered at the rarity the shelf drew it at, and that rarity is its rank: common 1, uncommon 2, rare 3. It costs what that rank cost on its own, is held at that rank to the end of the run, and a set-aside relic keeps its rarity. A held relic is never shelved again, so no rank is ever bought.',
        graphMechanicIds: ['inventory.rarity_ranks', 'progression.store_stop', 'inventory.relics'],
        tryThis: 'You set a rare Long Look aside at the stop on floor 3. Clear floor 6: it is back, still rare, lighting partners after four misses. Buy it: it is yours at rank 3. Reroll: it never comes back.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 6, run: { gold: 900, stopSetAside: 'long_look', stopOfferRanks: { long_look: 3 }, runRulesVersion: RARITY_RANKS_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop shelves the Long Look set aside, still rare: after four misses, at the price its third rank cost',
                expect: (r) => {
                    const row = storeOffer(r).find((candidate) => candidate.id === 'long_look');
                    const price = Math.ceil(rankedOfferListedPrice(8, 6, 3) * RELIC_PRICE_SCALE * PRICE_FACTOR_BY_ACT[stopActForLevel(6, RARITY_RANKS_FROM)]);
                    return r.status === 'levelComplete' && r.stopOfferRanks?.long_look === 3 && row?.rarity === 'rare' && row.rank === undefined && row.price === price && row.body.includes('4 misses') && row.returned === true
                        ? null : `status ${r.status}, ranks ${JSON.stringify(r.stopOfferRanks)}, row ${JSON.stringify(row)}, price ${price}`;
                }
            },
            {
                step: { do: 'buy', item: 'long_look' },
                says: 'bought, it is held at rank 3, and the stop sells no rank of it',
                expect: (r, b) => (relicRank(r, 'long_look') === 3 && runGold(b) - runGold(r) === storePrice(b, 'long_look') && r.relicPaid?.long_look === storePrice(b, 'long_look') && storeOffer(r).filter((row) => row.id === 'long_look').every((row) => row.blocked === 'owned')
                    ? null : `rank ${relicRank(r, 'long_look')}, gold ${runGold(b)} -> ${runGold(r)}, rows ${storeOffer(r).filter((row) => row.id === 'long_look').map((row) => row.blocked).join('/')}`)
            },
            {
                step: { do: 'reroll' },
                says: 'a reroll never shelves the held Long Look again, and its rank stands',
                expect: (r) => (!stopShelfRelics(r).includes('long_look') && relicRank(r, 'long_look') === 3 && Object.keys(r.stopOfferRanks ?? {}).every((id) => stopShelfRelics(r).includes(id as RelicId)) ? null : `shelf ${stopShelfRelics(r).join('/')}, ranks ${JSON.stringify(r.stopOfferRanks)}`)
            }
        ]
    },
    {
        id: 'stop-no-held-ranks',
        title: 'No ranks row from rules 116',
        mechanic: 'From rules 116 a held ranked relic has no row of ranks beside it at the stop: the strength it was found at is the strength it keeps. A rules-115 stop sells the next rank beside it.',
        graphMechanicIds: ['inventory.rarity_ranks', 'progression.store_stop'],
        tryThis: 'You hold a common Deep Pockets and a full purse. Clear floor 3: the stop sells no rank of it. On rules 115 the same stop would sell rank 2.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 900, relics: ['deep_pockets'] as RunState['relics'], storePurchases: { deep_pockets: 1 }, runRulesVersion: RARITY_RANKS_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the stop has no Deep Pockets row; the rules-115 stop shows its rank-2 row',
                expect: (r) => {
                    const old = storeOffer({ ...r, runRulesVersion: RARITY_RANKS_FROM - 1 }).find((row) => row.id === 'deep_pockets');
                    return r.status === 'levelComplete' && !storeOffer(r).some((row) => row.id === 'deep_pockets') && old?.rank === 1 && old.blocked === null && relicRank(r, 'deep_pockets') === 1
                        ? null : `status ${r.status}, rows ${storeOffer(r).map((row) => row.id).join('/')}, old ${JSON.stringify(old)}`;
                }
            }
        ]
    },
    {
        id: 'no-evolution-at-116',
        title: 'No evolution from rules 116',
        mechanic: 'From rules 116 evolutions are retired: a stop offers none, whatever relics and blueprint the run holds, and the raging door before an act boss pays the wild gold instead of a blueprint. A rules-115 run holding the same offers the evolution and gets the blueprint.',
        graphMechanicIds: ['inventory.relic_evolutions', 'progression.boss_reward', 'inventory.rarity_ranks'],
        tryThis: 'You hold a rare Long Look, a rare Tallow Candle and the Lantern of Recall blueprint. Clear floor 3: no evolution is offered. On rules 115 the same stop would offer the Lantern.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 3, run: { gold: 900, relics: ['long_look', 'tallow_candle'] as RunState['relics'], storePurchases: { long_look: 3, tallow_candle: 3 }, blueprints: ['lantern_of_recall'], runRulesVersion: EVOLUTIONS_RETIRED_FROM } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'no evolution on offer and none can be bought; rules 115 offers the Lantern, and its raging door a blueprint where rules 116 pays gold',
                expect: (r) => {
                    const old = { ...r, runRulesVersion: EVOLUTIONS_RETIRED_FROM - 1 };
                    return r.status === 'levelComplete' && availableEvolutions(r).length === 0 && applyEvolution(r, 'lantern_of_recall') === null
                        && availableEvolutions(old).map((recipe) => recipe.id).join() === 'lantern_of_recall'
                        && bossRewardFor('raging', [], EVOLUTIONS_RETIRED_FROM).kind === 'gold' && bossRewardFor('raging', [], EVOLUTIONS_RETIRED_FROM - 1).kind === 'blueprint'
                        ? null : `status ${r.status}, offered ${availableEvolutions(r).map((recipe) => recipe.id).join('/')}`;
                }
            }
        ]
    },
    {
        id: 'sticky-fingers',
        title: 'Sticky fingers',
        mechanic: 'After a match, the first face-down card touching it cannot be the first card of the next turn (the Trap Hall).',
        graphMechanicIds: ['board.cleanup'],
        tryThis: 'Match a in the corner. b-1 beside it is marked: it will not open first, but it opens second.',
        build: () => room(['a:e b:t c:m d:b', 'e:m f:b g:e h:t', 'a:e b:t c:m d:b', 'e:m f:b g:e h:t'], { mutators: ['sticky_fingers'] }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the match locks b-1, the face-down card beside a-1 - not the matched card',
                expect: (r) => (r.stickyBlockIndex === positionOf(r, 'b-1') ? null : `lock at ${r.stickyBlockIndex}`)
            },
            {
                step: { do: 'flip', tileId: 'b-1' },
                says: 'b-1 will not open the turn',
                expect: (r) => ((r.board?.flippedTileIds.length ?? 0) === 0 ? null : 'the locked card opened a turn')
            },
            { step: { do: 'flip', tileId: 'c-1' }, says: 'a first card elsewhere is fine', expect: statusIs('playing') },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'the locked card opens as the second card', expect: (r) => (r.board?.flippedTileIds.includes('b-1') ? null : 'the locked card would not open second') }
        ]
    },
    {
        id: 'skittish',
        title: 'Skittish cards',
        mechanic: 'Miss, and each of the two cards you saw flinches one step into a face-down neighbour. Pinned cards stay.',
        graphMechanicIds: ['hazard.skittish_cards', 'power.pin'],
        tryThis: 'Pin c-1, then miss a against b: both flinch one step, and never into the pinned card. Then find them.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { mutators: ['skittish_cards'] }),
        script: [
            { step: { do: 'pin', tileId: 'c-1' }, says: 'c-1 is pinned', expect: (r) => (r.pinnedTileIds.includes('c-1') ? null : 'c-1 is not pinned') },
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'a-1 and b-1 each step into a neighbouring cell, the pinned card stays',
                expect: (r, b) => {
                    const columns = b.board?.columns ?? 4;
                    const count = b.board?.tiles.length ?? 0;
                    for (const id of ['a-1', 'b-1']) {
                        const from = positionOf(b, id);
                        const to = positionOf(r, id);
                        if (to === from) continue; // a card whose neighbours were all taken may stay
                        if (!orthogonalNeighbourIndices(from, columns, count).includes(to)) return `${id} jumped from ${from} to ${to}`;
                    }
                    if (positionOf(r, 'a-1') === positionOf(b, 'a-1') && positionOf(r, 'b-1') === positionOf(b, 'b-1')) return 'neither missed card moved';
                    if (positionOf(r, 'c-1') !== positionOf(b, 'c-1')) return 'the pinned card moved';
                    return r.skittishFlinchesThisFloor === 1 ? null : `flinches ${r.skittishFlinchesThisFloor}`;
                }
            },
            { step: { do: 'match', pairKey: 'h' }, says: 'a match never flinches', expect: expectAll(isGone('h'), (r) => (r.skittishFlinchesThisFloor === 1 ? null : `flinches ${r.skittishFlinchesThisFloor}`)) }
        ]
    },
    {
        id: 'lantern',
        title: 'Lantern light',
        mechanic: 'A match lights up to three face-down cards touching it, until the next card is turned. It is not a peek.',
        graphMechanicIds: ['board.lantern_light'],
        tryThis: 'Match x in the middle and read the faces that light up around it, then turn a card: they go dark.',
        build: () => room(['a:e b:t c:m d:b', 'e:e x:t x:t f:b', 'a:e b:t c:m d:b', 'e:e f:b g:m g:m'], { mutators: ['lantern_light'] }),
        script: [
            {
                step: { do: 'match', pairKey: 'x' },
                says: 'three cards beside x light up, and no peek is spent or recorded',
                expect: (r) =>
                    r.lanternLitTileIds.length === 3 && r.peekRevealedTileIds.length === 0 && r.lanternLightsThisFloor === 1
                        ? null
                        : `lit ${r.lanternLitTileIds.join(',')}, peeks ${r.peekRevealedTileIds.length}`
            },
            { step: { do: 'flip', tileId: 'g-1' }, says: 'the next flip puts the light out', expect: (r) => (r.lanternLitTileIds.length === 0 ? null : `still lit ${r.lanternLitTileIds.join(',')}`) }
        ]
    },
    {
        id: 'looking-glass',
        title: 'Looking glass',
        mechanic: 'Every third match turns the board over in a mirror. Pinned cards and the pair just matched stay put.',
        graphMechanicIds: ['hazard.looking_glass', 'power.pin'],
        tryThis: 'Pin c-1, then match a, b and e. The third match mirrors the board: every card crosses to its reflection, the pinned one and the pair just taken stay.',
        // Four wide, three tall: a wide board mirrors left to right.
        // No two cards of one element touch, so no match pops a neighbour and the clock counts only these three.
        build: () => room(['a:e b:t c:m d:b', 'e:m f:b a:e b:t', 'd:b c:m f:b e:m'], { mutators: ['looking_glass'] }),
        script: [
            { step: { do: 'pin', tileId: 'c-1' }, says: 'c-1 is pinned', expect: (r) => (r.pinnedTileIds.includes('c-1') ? null : 'c-1 is not pinned') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the first match moves nothing', expect: (r, b) => (positionOf(r, 'd-1') === positionOf(b, 'd-1') && r.lookingGlassTurnsThisFloor === 0 ? null : 'the board moved on the first match') },
            { step: { do: 'match', pairKey: 'b' }, says: 'nor does the second', expect: (r, b) => (positionOf(r, 'f-1') === positionOf(b, 'f-1') && r.lookingGlassTurnsThisFloor === 0 ? null : 'the board moved on the second match') },
            {
                step: { do: 'match', pairKey: 'e' },
                says: 'the third match mirrors the board: every card that moves lands on its reflection; the pinned card and the pair just taken stay',
                // Read against the board as it stood, not a fixed layout: the window reflows the grid.
                expect: (r, b) => {
                    if (r.lookingGlassTurnsThisFloor !== 1) return `turns ${r.lookingGlassTurnsThisFloor}`;
                    const reflection = new Map<number, number>();
                    for (const { a, b: other } of lookingGlassSwaps(b.board!, [], [])) {
                        reflection.set(a, other);
                        reflection.set(other, a);
                    }
                    let moved = 0;
                    for (const card of b.board!.tiles) {
                        const from = positionOf(b, card.id);
                        const to = positionOf(r, card.id);
                        if (to === from) continue;
                        moved += 1;
                        if (reflection.get(from) !== to) return `${card.id} went ${from} to ${to}, not its reflection ${reflection.get(from)}`;
                    }
                    if (moved < 2) return 'the board did not turn';
                    if (positionOf(r, 'c-1') !== positionOf(b, 'c-1')) return 'the pinned card moved';
                    if (positionOf(r, 'e-1') !== positionOf(b, 'e-1') || positionOf(r, 'e-2') !== positionOf(b, 'e-2')) return 'the pair just matched moved';
                    return null;
                }
            }
        ]
    },
    {
        id: 'heat-afterglow',
        title: 'Afterglow',
        mechanic: 'From a Hot combo, every match lights face-down cards beside it until the next flip: one at Hot, two at Blazing, three from Inferno. A miss puts the fire out.',
        graphMechanicIds: ['board.combo_heat_perks', 'board.lantern_light'],
        tryThis: 'You arrive with a combo of ten (Blazing). Match x in the middle: two faces beside it light. Miss once, then match g: nothing lights.',
        build: () => room(['a:e b:m c:e d:m', 'e:b x:t x:t f:b', 'a:e b:m c:e d:m', 'e:b f:b g:m g:m'], { streak: 10 }),
        script: [
            {
                step: { do: 'match', pairKey: 'x' },
                says: 'at Blazing the match lights two cards beside it, no peek spent; the perks count the turn and the lantern does not',
                expect: (r) =>
                    r.lanternLitTileIds.length === 2 && r.peekRevealedTileIds.length === 0 && r.heatPerkTurnsThisFloor === 1 && r.lanternLightsThisFloor === 0 && r.stats.currentStreak === 11
                        ? null
                        : `lit ${r.lanternLitTileIds.length}, perk turns ${r.heatPerkTurnsThisFloor}, combo ${r.stats.currentStreak}`
            },
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'a miss ends the combo, and with it the fire', expect: (r) => (r.stats.currentStreak === 0 && r.lanternLitTileIds.length === 0 ? null : `combo ${r.stats.currentStreak}, lit ${r.lanternLitTileIds.length}`) },
            {
                step: { do: 'match', pairKey: 'g' },
                says: 'cold again, the next match lights nothing and the census does not count it',
                expect: (r) => (r.lanternLitTileIds.length === 0 && r.heatPerkTurnsThisFloor === 1 ? null : `lit ${r.lanternLitTileIds.length}, perk turns ${r.heatPerkTurnsThisFloor}`)
            }
        ]
    },
    {
        id: 'heat-pop',
        title: 'The wider pop',
        mechanic: 'From Blazing a break may take one pair more than its rung allows; from Inferno the first wave walks a step further.',
        graphMechanicIds: ['board.combo_heat_perks', 'board.chain_chunk_fever'],
        tryThis: 'One suit over the whole floor and a combo of ten. Match x at the bottom left: a Fever break takes four pairs, and Blazing lets it take a fifth.',
        build: () => room(['a:e b:e c:e d:e', 'a:e b:e c:e d:e', 'x:e f:e g:e h:e', 'x:e f:e g:e h:e'], { streak: 10 }),
        script: [
            {
                step: { do: 'match', pairKey: 'x' },
                says: 'the break takes five pairs on top of the match: the Fever cap of four and one more for Blazing',
                expect: (r) => (r.board?.matchedPairs === 6 && r.heatPerkTurnsThisFloor === 1 ? null : `matched ${r.board?.matchedPairs}, perk turns ${r.heatPerkTurnsThisFloor}`)
            }
        ]
    },
    {
        id: 'zone',
        title: 'The Zone',
        mechanic: 'At Inferno the combo can be burned to open the Zone: cards turned inside it stay up and nothing resolves until it ends. Then every pair matches at once, and what is left is played as misses at full price.',
        graphMechanicIds: ['power.ignition_zone', 'board.chain_chunk_fever', 'economy.miss_bank'],
        tryThis: 'You arrive at a combo of sixteen. Ignite: the combo is spent and the Zone opens for three pairs. Turn both a cards, both b cards, then c and d. Resolve: a and b match, c and d miss.',
        build: () => room(['a:e b:m c:t d:b', 'e:b x:t x:t f:e', 'a:e b:m c:t d:b', 'e:b f:e g:m g:m'], { streak: 16 }),
        script: [
            {
                step: { do: 'ignite' },
                says: 'the Zone opens for three pairs and the combo burns to zero',
                expect: (r) => (r.zone?.pairs === 3 && r.stats.currentStreak === 0 && r.zonesThisRun === 1 ? null : `zone ${JSON.stringify(r.zone)}, combo ${r.stats.currentStreak}`)
            },
            { step: { do: 'zoneFlip', tileId: 'a-1' }, says: 'a card turned in the Zone stays up and nothing resolves', expect: (r) => (r.status === 'playing' && r.board?.flippedTileIds.length === 1 ? null : `status ${r.status}, up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'a-2' }, says: 'its partner joins it face up: still nothing resolves', expect: (r) => (r.status === 'playing' && r.board?.flippedTileIds.length === 2 && r.board.matchedPairs === 0 ? null : `status ${r.status}, up ${r.board?.flippedTileIds.length}, matched ${r.board?.matchedPairs}`) },
            { step: { do: 'zoneFlip', tileId: 'b-1' }, says: 'a third card, which no turn allows', expect: (r) => (r.board?.flippedTileIds.length === 3 ? null : `up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'b-2' }, says: 'a fourth', expect: (r) => (r.board?.flippedTileIds.length === 4 ? null : `up ${r.board?.flippedTileIds.length}`) },
            { step: { do: 'zoneFlip', tileId: 'c-1' }, says: 'a fifth', expect: (r) => (r.board?.flippedTileIds.length === 5 ? null : `up ${r.board?.flippedTileIds.length}`) },
            {
                step: { do: 'zoneFlip', tileId: 'd-1' },
                says: 'the sixth card closes the Zone: a and b match (the drop may take more), c and d are one miss, the bonus is paid, and the miss ends the combo the matches rebuilt',
                expect: (r, b) => {
                    if (r.zone !== null) return 'zone still open';
                    if (!r.board || !r.board.tiles.filter((t) => t.pairKey === 'a' || t.pairKey === 'b').every((t) => t.state === 'matched')) return 'a or b still standing';
                    if (r.stats.mismatches !== b.stats.mismatches + 1) return `mismatches ${r.stats.mismatches}`;
                    if (r.lastZone?.matched !== 2 || r.lastZone.missed !== 1 || r.lastZone.bonus !== 400) return `last zone ${JSON.stringify(r.lastZone)}`;
                    if (r.zonePairsThisRun !== 2) return `zone pairs ${r.zonePairsThisRun}`;
                    if (r.stats.currentStreak !== 0) return `combo ${r.stats.currentStreak}`;
                    return r.board.flippedTileIds.length === 0 && r.status === 'playing' ? null : `up ${r.board.flippedTileIds.length}, status ${r.status}`;
                }
            }
        ]
    },
    {
        id: 'void-spew',
        title: 'The void spews',
        mechanic: 'A miss that kills a combo of Inferno or better opens the black hole: it spits brand-new pairs into cells already cleared and reshuffles every face-down card on the board.',
        graphMechanicIds: ['hazard.void_spew', 'economy.miss_bank'],
        tryThis: 'You arrive at a combo of twenty-six. Match a and b, then miss: new cards fill cleared cells and the whole board reshuffles.',
        build: () => room(['a:e b:t c:m d:b', 'e:b f:m g:t h:e', 'a:e b:t c:m d:b', 'e:b f:m g:t h:e'], { streak: 26 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the combo climbs', expect: (r) => (r.stats.currentStreak === 27 ? null : 'combo ' + r.stats.currentStreak) },
            { step: { do: 'match', pairKey: 'b' }, says: 'and climbs', expect: (r) => (r.stats.currentStreak === 28 ? null : 'combo ' + r.stats.currentStreak) },
            {
                step: { do: 'missAny' },
                says: 'the miss opens the void: new pairs fill cleared cells, and every face-down card moves',
                expect: (r, b) => {
                    if (r.voidSpewsThisFloor !== 1) return 'spews ' + r.voidSpewsThisFloor;
                    const fresh = (r.board?.tiles ?? []).filter((t) => t.pairKey.includes('-void-'));
                    if (fresh.length !== 4 || fresh.some((t) => t.state !== 'hidden')) return 'new cards ' + fresh.length;
                    const before = new Set((b.board?.tiles ?? []).map((t) => t.symbol));
                    if (fresh.some((t) => before.has(t.symbol))) return 'a new card wears a face the board already showed';
                    const gone = new Set((r.board?.tiles ?? []).filter((t) => t.state === 'matched' || t.state === 'removed').map((t) => t.pairKey)).size;
                    if (r.board?.matchedPairs !== gone) return 'matchedPairs ' + r.board?.matchedPairs + ' vs gone ' + gone;
                    const moved = (r.board?.tiles ?? []).filter((t, index) => t.state === 'hidden' && !t.pairKey.includes('-void-') && b.board?.tiles[index]?.id !== t.id).length;
                    return moved > 0 ? null : 'nothing moved';
                }
            }
        ]
    },
    {
        id: 'n-back',
        title: 'The anchor',
        mechanic: 'After a match the floor marks one card of a face-down pair; match that pair for an extra chain link. Two matches without it and it moves on.',
        graphMechanicIds: ['board.n_back_anchor', 'board.chain_chunk_fever'],
        tryThis: 'Match any pair: one face-down card is marked. Find its partner and match them for two links instead of one.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t', 'g:m h:b g:m h:b', 'i:e j:t k:m l:b', 'i:e j:t k:m l:b'], { mutators: ['n_back_anchor'], run: { runSeed: 90_211 } }),
        script: [
            {
                step: { do: 'matchOther' },
                says: 'a first match names an anchor and marks one of its face-down cards',
                expect: (r) => {
                    const marked = anchorMarkedTileId(r.board, r.nBackAnchorPairKey);
                    return r.nBackAnchorPairKey && marked && standing(r, r.nBackAnchorPairKey) ? null : `anchor ${r.nBackAnchorPairKey}, marked ${marked}`;
                }
            },
            {
                step: { do: 'matchAnchor' },
                says: 'matching the anchor pays two links, and a new anchor is named',
                expect: (r, b) =>
                    r.stats.currentStreak === b.stats.currentStreak + 2 && r.anchorClaimsThisFloor === 1 && r.nBackAnchorPairKey !== b.nBackAnchorPairKey
                        ? null
                        : `streak ${b.stats.currentStreak} -> ${r.stats.currentStreak}, claims ${r.anchorClaimsThisFloor}, anchor ${r.nBackAnchorPairKey}`
            },
            { step: { do: 'matchOther' }, says: 'one match past it, the anchor stays', expect: (r, b) => (r.nBackAnchorPairKey === b.nBackAnchorPairKey ? null : 'the anchor moved after one match') },
            { step: { do: 'matchOther' }, says: 'two matches past it, the anchor moves on', expect: (r, b) => (r.nBackAnchorPairKey !== b.nBackAnchorPairKey ? null : 'the anchor stayed after two matches') }
        ]
    },
    {
        id: 'spotlight',
        title: 'The shifting spotlight',
        mechanic: 'The Bounty pair pays 30 more and the Ward pair 22 less; every turn moves both.',
        graphMechanicIds: ['economy.score_and_rewards'],
        tryThis: 'Match the Bounty (b), then the new Ward, then miss: the two marks move every turn.',
        seedPinned: 'The marks move to pairs drawn from the run seed; the script names the pair they land on.',
        // Keep this authored sequence's random marks stable when the production deal is reseeded.
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { mutators: ['shifting_spotlight'], run: { runSeed: 90_211, runRulesVersion: 51 }, board: { wardPairKey: 'a', bountyPairKey: 'b' } }),
        script: [
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the Bounty pays 30 over a plain match, and the marks move to pairs still standing',
                expect: expectAll(matchPaysBeside('b', 30, (b) => ({ ...withoutMutators(b), board: { ...b.board!, wardPairKey: null, bountyPairKey: null } })), (r) => {
                    const { wardPairKey: ward, bountyPairKey: bounty } = r.board ?? {};
                    return ward && bounty && standing(r, ward) && standing(r, bounty) ? null : `ward ${ward}, bounty ${bounty}`;
                })
            },
            {
                step: { do: 'match', pairKey: 'd' },
                says: 'd is the Ward now: it pays 22 under a plain match',
                expect: (r, b) =>
                    b.board?.wardPairKey !== 'd'
                        ? `the Ward moved to ${b.board?.wardPairKey}, not d`
                        : matchPaysBeside('d', -22, (before) => ({ ...withoutMutators(before), board: { ...before.board!, wardPairKey: null, bountyPairKey: null } }))(r, b)
            },
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'a miss moves the marks too', expect: (r, b) => ((r.shiftingSpotlightNonce ?? 0) === (b.shiftingSpotlightNonce ?? 0) + 1 ? null : `spotlight moved ${r.shiftingSpotlightNonce} times`) }
        ]
    },
    {
        id: 'wide-recall',
        title: 'Wide recall',
        mechanic: 'Faces read wide in play, and every match pays 5 less.',
        graphMechanicIds: ['economy.score_and_rewards'],
        tryThis: 'Match a and compare what it paid with the same match on a plain floor.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { mutators: ['wide_recall'] }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'the match pays 5 under a plain one', expect: matchPaysBeside('a', -5, withoutMutators) }]
    },
    {
        id: 'silhouette',
        title: 'Silhouette twist',
        mechanic: 'Faces show as silhouettes in play, and every match pays 5 less.',
        graphMechanicIds: ['economy.score_and_rewards'],
        tryThis: 'Match a and compare what it paid with the same match on a plain floor.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { mutators: ['silhouette_twist'] }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'the match pays 5 under a plain one', expect: matchPaysBeside('a', -5, withoutMutators) }]
    },
    {
        id: 'floor-pay',
        title: "The floor's pay",
        mechanic: 'A clear pays 100 x floor times the chain tier standing, plus 50 x floor for every turn under par.',
        graphMechanicIds: ['economy.score_and_rewards', 'objective.floor_clear'],
        tryThis: 'Clear floor 4 under its par and read the floor-end bonus.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t']),
        script: [
            {
                step: { do: 'clear' },
                says: 'the bonus is the tiered clear plus the turns saved, and the floor pays play + bonus + objectives',
                expect: (r) => {
                    const result = r.lastLevelResult;
                    if (r.status !== 'levelComplete' || !result) return `status ${r.status}`;
                    const { parTurns = 0, turnsTaken = 0, floorEfficiencyBonus = 0, floorBonus = 0, floorBonusTierMult = 1, playScore = 0 } = result;
                    if (turnsTaken >= parTurns) return `took ${turnsTaken} turns against a par of ${parTurns}`;
                    if (floorEfficiencyBonus !== 50 * 4 * (parTurns - turnsTaken)) return `efficiency ${floorEfficiencyBonus} for ${parTurns - turnsTaken} turns saved`;
                    if (floorBonus !== Math.round(100 * 4 * floorBonusTierMult) + floorEfficiencyBonus) return `floor bonus ${floorBonus} at x${floorBonusTierMult}`;
                    const sum = playScore + floorBonus + (result.objectiveBonusScore ?? 0) + (result.featuredObjectiveStreakBonus ?? 0);
                    return result.scoreGained === sum ? null : `the floor paid ${result.scoreGained}, its parts add to ${sum}`;
                }
            }
        ]
    },
    {
        id: 'featured-streak',
        title: 'The objective streak',
        mechanic: 'Each featured objective cleared in a row adds 10 on top of the objective, up to 50.',
        graphMechanicIds: ['objective.featured_streak', 'economy.score_and_rewards'],
        tryThis: 'Your streak is one and this floor features Flip par. Clear it under par: the streak goes to two and pays its 10.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: { featuredObjectiveStreak: 1 }, board: { featuredObjectiveId: 'flip_par' } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'Flip par pays 45, the streak goes to two and adds its 10',
                expect: (r) => {
                    const result = r.lastLevelResult;
                    return r.featuredObjectiveStreak === 2 && result?.featuredObjectiveCompleted && result.objectiveBonusScore === 45 && result.featuredObjectiveStreakBonus === 10
                        ? null
                        : `streak ${r.featuredObjectiveStreak}, objective ${result?.objectiveBonusScore}, kicker ${result?.featuredObjectiveStreakBonus}`;
                }
            }
        ]
    },
    {
        id: 'featured-streak-miss',
        title: 'The objective streak, missed',
        mechanic: 'Clearing a floor without its featured objective takes two off the objective streak.',
        graphMechanicIds: ['objective.featured_streak'],
        tryThis: 'Your streak is three and the floor features Flip par. Miss three times, then clear: over par, the streak drops to one.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: { featuredObjectiveStreak: 3 }, board: { featuredObjectiveId: 'flip_par' } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'a miss', expect: missesAre(2) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a miss', expect: missesAre(1) },
            { step: { do: 'miss', a: 'e-1', b: 'f-1' }, says: 'a miss', expect: missesAre(0) },
            {
                step: { do: 'clear' },
                says: 'over par: no objective, no kicker, the streak falls by two',
                expect: (r) => {
                    const result = r.lastLevelResult;
                    if (r.status !== 'levelComplete' || !result) return `status ${r.status}`;
                    if ((result.turnsTaken ?? 0) <= (result.parTurns ?? 0)) return `took ${result.turnsTaken}, inside a par of ${result.parTurns}`;
                    return r.featuredObjectiveStreak === 1 && !result.featuredObjectiveCompleted && !result.objectiveBonusScore && !result.featuredObjectiveStreakBonus
                        ? null
                        : `streak ${r.featuredObjectiveStreak}, objective ${result.objectiveBonusScore}, kicker ${result.featuredObjectiveStreakBonus}`;
                }
            }
        ]
    },
    {
        id: 'next-floor',
        title: 'The next floor',
        mechanic: 'A cleared floor descends to the next: a new board, face down, on its study window, with its own mutators and a miss earned.',
        graphMechanicIds: ['progression.run_flow', 'inventory.mutator_loadout', 'economy.miss_bank'],
        tryThis: 'Clear floor 4 with two misses left, then descend: floor 5 opens with three and its own mutators.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 2 }),
        script: [
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') },
            {
                step: { do: 'advance' },
                says: 'floor 5 opens face down on its study window, a miss richer, carrying the mutators its schedule names',
                expect: expectAll(statusIs('memorize'), turnsAre(0), (r, b) => (missesLeft(r) === Math.min(missBankCap(r), 2 + missBankFloorGrant(b)) ? null : `misses ${missesLeft(r)}, expected ${2 + missBankFloorGrant(b)}`), (r) => {
                    const board = r.board;
                    if (board?.level !== 5) return `level ${board?.level}`;
                    if (!board.tiles.every((t) => t.state === 'hidden')) return 'a card on the new floor is not face down';
                    const entry = scheduled(r);
                    return r.activeMutators.join(',') === entry.mutators.join(',') && board.featuredObjectiveId === entry.featuredObjectiveId
                        ? null
                        : `mutators ${r.activeMutators.join(',')} / ${entry.mutators.join(',')}, objective ${board.featuredObjectiveId} / ${entry.featuredObjectiveId}`;
                })
            },
            { step: { do: 'study' }, says: 'the study window ends and play starts, with a way to finish', expect: expectAll(statusIs('playing'), finishable) }
        ]
    },
    {
        id: 'short-memorize',
        title: 'Short memorize',
        mechanic: 'Short memorize takes 350 ms off the study window.',
        graphMechanicIds: ['phase.memorize', 'inventory.mutator_loadout'],
        tryThis: 'Clear floor 1 and descend: floor 2 is a speed trial, and its study window is shorter.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 1 }),
        script: [
            { step: { do: 'clear' }, says: 'floor 1 clears', expect: statusIs('levelComplete') },
            {
                step: { do: 'advance' },
                says: 'floor 2 carries Short memorize, and its window is 350 ms under the same floor without it',
                expect: (r) => {
                    if (!r.activeMutators.includes('short_memorize')) return `floor 2 carries ${r.activeMutators.join(',') || 'nothing'}`;
                    const without = getMemorizeDurationForRun({
                        ...r,
                        activeMutators: r.activeMutators.filter((mutator) => mutator !== 'short_memorize')
                    }, 2);
                    const withShort = getMemorizeDurationForRun(r, 2);
                    const welcomeBonus = FLOOR_CURIOS.find((curio) => curio.id === r.floorCurioId)?.effect.memorizeBonusMs ?? 0;
                    const expectedWindow = Math.max(MIN_CURIO_MEMORIZE_MS, withShort + welcomeBonus);
                    return without - withShort === 350 && r.timerState.memorizeRemainingMs === expectedWindow
                        ? null : `window ${r.timerState.memorizeRemainingMs} against ${expectedWindow} after the resident's welcome`;
                }
            }
        ]
    },
    {
        id: 'dense-pickups',
        title: 'Dense pickups',
        mechanic: 'The Dense pickups mutator deals two glint pairs on its floor.',
        graphMechanicIds: ['findable.score_glint', 'inventory.mutator_loadout'],
        tryThis: 'Clear floor 2 and descend: floor 3 is a treasure gallery with two glint pairs to find.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2 }),
        script: [
            { step: { do: 'clear' }, says: 'floor 2 clears', expect: statusIs('levelComplete') },
            {
                step: { do: 'advance' },
                says: 'floor 3 deals two glint pairs, and the run counts two to find',
                expect: (r) => {
                    if (!r.activeMutators.includes('findables_floor')) return `floor 3 carries ${r.activeMutators.join(',') || 'nothing'}`;
                    const pairs = countFindablePairs(r.board?.tiles ?? []);
                    return pairs === 2 && r.findablesTotalThisFloor === 2 ? null : `glint pairs ${pairs}, counted ${r.findablesTotalThisFloor}`;
                }
            }
        ]
    },
    {
        id: 'wild-run',
        title: 'The Wild run',
        mechanic: 'An unspent joker is carried to the next floor, which deals it again.',
        graphMechanicIds: ['mode.wild_run', 'safety.softlock_fairness'],
        tryThis: 'Clear the real pairs and leave the joker: the floor still clears, and the joker comes down with you.',
        build: () =>
            room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b w:e'], {
                run: { wildMenuRun: true, wildMatchesRemaining: 1 },
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'w' ? { ...t, id: 'joker', pairKey: WILD_PAIR_KEY } : t))
            }),
        script: [
            { step: { do: 'clear' }, says: 'the real pairs clear the floor with the joker standing', expect: expectAll(statusIs('levelComplete'), (r) => (r.wildMatchesRemaining === 1 ? null : `jokers ${r.wildMatchesRemaining}`)) },
            {
                step: { do: 'advance' },
                says: 'the next floor deals one joker and the token comes too, under the chaos set and the mutators of that floor',
                expect: (r) => {
                    const jokers = (r.board?.tiles ?? []).filter((t) => t.pairKey === WILD_PAIR_KEY).length;
                    const wanted = [...CHAOS_MUTATORS, ...scheduled(r).mutators];
                    const missing = wanted.filter((id) => !r.activeMutators.includes(id));
                    return jokers === 1 && r.wildMatchesRemaining === 1 && missing.length === 0 ? null : `jokers dealt ${jokers}, tokens ${r.wildMatchesRemaining}, mutators ${r.activeMutators.join(',')} (missing ${missing.join(',')})`;
                }
            },
            { step: { do: 'study' }, says: 'play starts with a way to finish', expect: expectAll(statusIs('playing'), finishable) }
        ]
    },
    {
        id: 'wild-boss',
        title: 'The Wild run meets the Colossus',
        mechanic: 'A Wild run follows the floor schedule like any descent, its chaos set on top: a boss floor raises the Colossus with the joker still in hand.',
        graphMechanicIds: ['mode.wild_run', 'hazard.colossus'],
        tryThis: 'Clear floor six with the joker standing. Floor seven is a boss floor: the Colossus stands, the joker is dealt again, and the chaos mutators are still there.',
        build: () =>
            room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b w:e'], {
                level: 6,
                run: { wildMenuRun: true, wildMatchesRemaining: 1 },
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'w' ? { ...t, id: 'joker', pairKey: WILD_PAIR_KEY } : t))
            }),
        script: [
            { step: { do: 'clear' }, says: 'floor six clears with the joker standing', expect: statusIs('levelComplete') },
            {
                step: { do: 'advance' },
                says: 'floor seven is a boss floor on the schedule: the Colossus stands, the joker comes down, the chaos set holds',
                expect: (r) => {
                    const jokers = (r.board?.tiles ?? []).filter((t) => t.pairKey === WILD_PAIR_KEY).length;
                    const chaos = CHAOS_MUTATORS.every((id) => r.activeMutators.includes(id));
                    return r.board?.level === 7 && r.board.floorTag === 'boss' && r.board.colossus && jokers === 1 && chaos
                        ? null
                        : `floor ${r.board?.level} ${r.board?.floorTag}, colossus ${r.board?.colossus ? 'up' : 'none'}, jokers ${jokers}, mutators ${r.activeMutators.join(',')}`;
                }
            },
            { step: { do: 'study' }, says: 'play starts with a way to finish', expect: expectAll(statusIs('playing'), finishable) }
        ]
    },
    {
        id: 'no-shuffle',
        title: 'The no-shuffle contract',
        mechanic: 'A run under the no-shuffle contract cannot shuffle, whatever charges it holds.',
        graphMechanicIds: ['inventory.contract_loadout', 'power.shuffle'],
        tryThis: 'You hold a shuffle charge under a no-shuffle contract. Press Shuffle: nothing moves and the charge stays.',
        build: () => room(['a:e b:t c:m', 'd:b a:e b:t', 'c:m d:b e:e', 'e:e f:t f:t'], { run: { shuffleCharges: 1, activeContract: { noShuffle: true, maxMismatches: null } } }),
        script: [
            {
                step: { do: 'shuffle' },
                says: 'the shuffle is refused: nothing moved, the charge is kept',
                expect: expectAll(costsNothing, (r, b) => (order(r) === order(b) && r.shuffleCharges === 1 ? null : `moved ${order(r) !== order(b)}, charges ${r.shuffleCharges}`))
            }
        ]
    },
    {
        id: 'session-stats',
        title: 'Session stats',
        mechanic: 'The run counts matches, misses, tries, the best chain, trait cards and floors cleared.',
        graphMechanicIds: ['stats.session_tracking'],
        tryThis: 'Miss with the Echo card, match it and one more, then clear: watch each count move once.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { tiles: withTrait('a', 'echo') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'one mismatch, one try, one Echo card missed',
                expect: (r) => (r.stats.mismatches === 1 && r.stats.tries === 1 && r.stats.tileTraitMismatches.echo === 1 ? null : `mismatches ${r.stats.mismatches}, tries ${r.stats.tries}, echo missed ${r.stats.tileTraitMismatches.echo}`)
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'one match, one Echo pair matched', expect: (r) => (r.stats.matchesFound === 1 && r.stats.tileTraitMatches.echo === 1 ? null : `matches ${r.stats.matchesFound}, echo matched ${r.stats.tileTraitMatches.echo}`) },
            { step: { do: 'match', pairKey: 'c' }, says: 'two in a row is the best chain', expect: (r) => (r.stats.matchesFound === 2 && r.stats.bestStreak === 2 ? null : `matches ${r.stats.matchesFound}, best chain ${r.stats.bestStreak}`) },
            { step: { do: 'clear' }, says: 'one floor cleared, and the miss still counted', expect: (r, b) => (r.stats.levelsCleared === b.stats.levelsCleared + 1 && r.stats.mismatches === 1 ? null : `cleared ${r.stats.levelsCleared}, mismatches ${r.stats.mismatches}`) }
        ]
    },
    {
        id: 'journal',
        title: 'The command journal',
        mechanic: 'Every turn is journaled as one command, match or miss, so a run can be replayed.',
        graphMechanicIds: ['core.gameplay_commands'],
        tryThis: 'Match a pair, then miss: each turn adds one line to the journal.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t']),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match is one journaled turn', expect: (r, b) => journaledOneTurn(r, b) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'the miss is one more', expect: (r, b) => journaledOneTurn(r, b) }
        ]
    },
    {
        id: 'realm-frostbite',
        title: 'Frostbite',
        mechanic: 'In the Frozen Reach a miss can freeze at least two complete pairs together, with another pair free. New ice joins the current expiry.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b, then try to turn a: it is frozen. Two more turns and the ice is gone.',
        build: () => room(['a:m b:t c:t d:m', 'e:e f:b a:m b:t', 'c:t d:m e:e f:b'], { misses: 4, run: realmRun('frost', 'calm') }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'both cards freeze for two turns, each with its partner: two whole pairs', expect: expectAll(frostIs('a-1', 2), frostIs('b-1', 2), realmEventIs('frostbite'), (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}`)) },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a frozen card will not turn', expect: (r) => ((r.board?.flippedTileIds.length ?? 0) === 0 ? null : 'the frozen card turned') },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a turn later the ice is thinner', expect: expectAll(frostIs('a-1', 1), frostIs('c-1', 1)) },
            { step: { do: 'miss', a: 'e-1', b: 'f-1' }, says: 'and then it is gone', expect: expectAll(frostIs('a-1', undefined), frostIs('b-1', undefined)) }
        ]
    },
    {
        id: 'realm-frost-cohort',
        title: 'Frostbite takes whole pairs, and fire melts it',
        mechanic: 'A miss in the Frozen Reach freezes no Fire card (fire melts frost) and no Frost card (it drinks the cold); the ice it lays covers at least two complete pairs of the cards it can hold, never one lone card, with another pair free.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss the fire card a against the water card b: a stays free, and b freezes with its partner and the other water pair, all four for two turns. Miss frost against fire: neither freezes, and the frost card takes a charge.',
        build: () => room(['a:e b:t c:b d:e', 'e:t f:b a:e b:t', 'c:b d:e e:t f:b'], { misses: 5, run: realmRun('frost', 'calm') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the fire card melts the frost; the water card freezes, and the ice takes both water pairs whole',
                expect: expectAll(
                    frostIs('a-1', undefined),
                    frostIs('b-1', 2), frostIs('b-2', 2), frostIs('e-1', 2), frostIs('e-2', 2),
                    realmEventIs('frostbite'),
                    (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}, expected the cohort's 4`),
                    (r) => ((r.board?.tiles ?? []).filter((t) => (t.frost ?? 0) > 0).every((t) => t.suit === 'tide') ? null : 'a card that is not water froze'),
                    (r) => ([...(r.lastRealmEvent?.tileIds ?? [])].sort().join() === 'b-1,b-2,e-1,e-2' ? null : `the frostbite named ${r.lastRealmEvent?.tileIds.join(',')}`)
                )
            },
            {
                step: { do: 'miss', a: 'c-1', b: 'd-1' },
                says: 'frost against fire: neither freezes, the frost card drinks the cold, and the water pairs\' ice thins',
                expect: expectAll(
                    frostIs('c-1', undefined), frostIs('d-1', undefined),
                    (r) => (tileCharge(tileById(r, 'c-1')!) === 1 ? null : `c-1 holds ${tileCharge(tileById(r, 'c-1')!)} charges, expected 1`),
                    frostIs('b-1', 1), frostIs('e-2', 1),
                    (r) => (r.realmFrozenThisFloor === 4 ? null : `frozen ${r.realmFrozenThisFloor}, expected still 4`)
                )
            },
            { step: { do: 'miss', a: 'f-1', b: 'd-2' }, says: 'a turn later the ice is gone', expect: expectAll(frostIs('b-1', undefined), frostIs('b-2', undefined), frostIs('e-1', undefined), frostIs('e-2', undefined)) },
            { step: { do: 'clear' }, says: 'every pair can be turned again, and the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-blizzard',
        title: 'Blizzard',
        mechanic: 'On a raging floor the realm keeps its own clock: every third turn in the Frozen Reach a blizzard slides one row of face-down cards with the wind and snows their backs over.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Take three turns on a raging floor and watch the third slide a row and bury its suits in snow.',
        build: () => room(EIGHT_PAIRS, { level: 6, misses: 5, run: realmRun('frost', 'raging') }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'turn one, no weather', expect: (r) => (r.realmWeatherThisFloor === 0 ? null : 'weather on turn one') },
            { step: { do: 'missAny' }, says: 'turn two, no weather', expect: (r) => (r.realmWeatherThisFloor === 0 ? null : 'weather on turn two') },
            {
                step: { do: 'miss', a: 'e-1', b: 'f-1' },
                says: 'turn three: a row slides and its backs are snowed over',
                expect: expectAll(realmEventIs('blizzard'), (r, b) => {
                    const snowed = (r.board?.tiles ?? []).map((t, index) => ({ t, index })).filter(({ t }) => t.snowed);
                    if (snowed.length < 2) return `${snowed.length} cards snowed`;
                    const cols = r.board!.columns;
                    if (new Set(snowed.map(({ index }) => Math.floor(index / cols))).size !== 1) return 'snow on more than one row';
                    return order(r) !== order(b) ? null : 'no card moved';
                })
            }
        ]
    },
    {
        id: 'realm-wildfire',
        title: 'Wildfire',
        mechanic: 'Every second turn on a raging Cinder Deep, wildfire sets two face-down cards on a three-turn fuse; matched in time a fire is doused for two gold.',
        graphMechanicIds: ['board.realm_weather', 'economy.gold'],
        tryThis: 'Take two turns on a raging floor: the second lights two cards. Match one before its fuse runs out.',
        seedPinned: 'Wildfire lights cards drawn from the run seed, and at some seeds both land on vine-held cards no turn can douse; the rules version is pinned too, since every rules bump reseeds the draw.',
        // Seed 90211 since rules 77: the reseed put the hall's own seed's two fires on vine-held cards.
        build: () => room(EIGHT_PAIRS_GROWN, { level: 6, run: realmRun('ember', 'raging', { gold: 0, runSeed: 90_213, runRulesVersion: 84 }) }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'turn one', expect: (r) => ((r.board?.tiles ?? []).some((t) => t.fuse != null) ? 'fire on turn one' : null) },
            { step: { do: 'match', pairKey: 'h' }, says: 'turn two lights two cards on a three-turn fuse', expect: expectAll(realmEventIs('wildfire'), (r) => ((r.board?.tiles ?? []).filter((t) => t.fuse === 3).length === 2 ? null : 'not two cards on a fresh fuse')) },
            { step: { do: 'matchBurning' }, says: 'matched in time, the fire is doused for two gold alongside elemental rewards', expect: expectAll((r, b) => (r.gold ?? 0) >= (b.gold ?? 0) + 2 ? null : 'dousing did not pay two gold', (r) => (r.realmDousedThisFloor === 1 ? null : `doused ${r.realmDousedThisFloor}`)) }
        ]
    },
    {
        id: 'realm-burnout',
        title: 'Burnout',
        mechanic: 'A fuse that runs out burns a gold and spreads the fire to a face-down neighbour.',
        graphMechanicIds: ['board.realm_weather', 'economy.gold'],
        tryThis: 'Card c is on its last turn of fuse. Take any turn and watch it burn out and catch beside it.',
        build: () =>
            // No water card touches c-1: water puts fire out, and a spread drawn onto one would not land.
            room(['a:e b:b c:m d:b', 'e:e f:t a:e b:b', 'c:m d:b e:e f:t'], {
                run: realmRun('ember', 'calm', { gold: 5, runRulesVersion: 51 }),
                tiles: (tiles) => tiles.map((t) => (t.id === 'c-1' ? { ...t, fuse: 1 } : t))
            }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the fuse runs out: a gold burns and the fire spreads to a neighbour',
                expect: expectAll(realmEventIs('burnout'), goldIs(4), (r) => (tileById(r, 'c-1')?.fuse == null ? null : 'c-1 still burning'), (r) =>
                    (r.board?.tiles ?? []).filter((t) => t.fuse === 3).length === 1 ? null : 'the fire did not spread')
            }
        ]
    },
    {
        id: 'realm-current',
        title: 'The current',
        mechanic: 'Every second turn on a raging Drowned Vault the tide runs one column of face-down cards down a step, the bottom card to the top, and sweeps across the room.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'One turn into a raging floor, match c: the tide runs the first column down a step.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('tide', 'raging', { turnsThisFloor: 1 }) }),
        script: [
            {
                // Grove can hold a card, but the elemental current still moves this unanchored column.
                step: { do: 'match', pairKey: 'c' },
                says: 'turn two: the first column runs down a step, the bottom card to the top',
                expect: expectAll(realmEventIs('current'), (r, b) => {
                    const cols = b.board!.columns;
                    const column = b.board!.tiles.map((t, i) => ({ t, i })).filter(({ t, i }) => i % cols === 0 && t.state === 'hidden' && t.pairKey !== 'c');
                    return column.every(({ t }, k) => r.board!.tiles[column[(k + 1) % column.length]!.i]!.id === t.id)
                        ? null
                        : `column 0 reads ${[0, 4, 8].map((i) => r.board!.tiles[i]!.id).join(',')}`;
                })
            }
        ]
    },
    {
        id: 'realm-lightning',
        title: 'Lightning',
        mechanic: 'Every third turn on a raging Thunder Spire lightning strikes twice: two swaps of face-down cards, all four left lit until the next flip.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two turns into a raging floor, match c: lightning swaps two pairs of cards, and they show where they landed.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 5, run: realmRun('storm', 'raging', { turnsThisFloor: 2 }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'turn three: four cards swap and stay lit',
                expect: expectAll(realmEventIs('lightning'), (r, b) => {
                    const lit = r.lastRealmEvent?.tileIds ?? [];
                    if (lit.length !== 4) return `${lit.length} lit`;
                    return lit.every((id) => positionOf(r, id) !== positionOf(b, id)) ? null : 'a lit card did not move';
                })
            },
            { step: { do: 'flip', tileId: 'd-1' }, says: 'the next flip puts the light out', expect: (r) => ((r.realmLitTileIds ?? []).length === 0 ? null : 'still lit') }
        ]
    },
    {
        id: 'realm-vines',
        title: 'Vines',
        mechanic: 'In the Overgrown Crypt a vined card cannot be turned; a match beside it cuts the vine for a gold.',
        graphMechanicIds: ['board.realm_weather', 'economy.gold'],
        tryThis: 'Try to turn b: the vines hold it. Match a beside it and the vine is cut.',
        build: () =>
            room(['a:e b:t c:m d:b', 'a:e e:t f:m c:b', 'b:t d:b e:t f:m'], {
                run: realmRun('grove', 'calm', { gold: 0 }),
                tiles: (tiles) => tiles.map((t) => (t.id === 'b-1' ? { ...t, vined: true } : t))
            }),
        script: [
            { step: { do: 'flip', tileId: 'b-1' }, says: 'the vined card will not turn', expect: (r) => ((r.board?.flippedTileIds.length ?? 0) === 0 ? null : 'the vined card turned') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the match cuts a vine for one gold and Fire on Grove ground pays another from Blaze', expect: expectAll(realmEventIs('scorch'), goldIs(2), (r) => (tileById(r, 'b-1')?.vined == null ? null : 'b-1 is still vined')) }
        ]
    },
    {
        id: 'realm-overgrowth',
        title: 'Overgrowth',
        mechanic: 'Every second turn on a raging Overgrown Crypt vines spread into whole-pair cohorts: at least two complete pairs, with another pair free.',
        graphMechanicIds: ['board.realm_weather', 'safety.softlock_fairness'],
        tryThis: 'One turn into a raging floor, match d: vines hold two complete pairs; the floor always keeps a pair you can turn.',
        build: () => room(['a:e b:t c:t d:e', 'e:e f:t a:e b:t', 'c:t d:e e:e f:t'], { misses: 4, run: realmRun('grove', 'raging', { turnsThisFloor: 1 }) }),
        script: [
            {
                // A lone bone pair with nothing to pop holds nothing, so the vines are all the weather's.
                step: { do: 'match', pairKey: 'd' },
                says: 'turn two: vines hold two complete pairs, and the floor can still be finished',
                expect: expectAll(realmEventIs('overgrowth'), (r) => ((r.board?.tiles ?? []).filter((t) => t.vined).length === 4 ? null : 'not two complete pairs vined'), finishable)
            },
            { step: { do: 'clear' }, says: 'the floor clears around the vines', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-travel',
        title: 'Random next arena',
        mechanic: 'Clearing a floor selects the next arena automatically. The same seed gives the same journey.',
        graphMechanicIds: ['economy.realm_travel', 'progression.run_flow'],
        tryThis: 'Clear the floor and continue: the next floor is already selected.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('frost', 'calm') }),
        script: [
            { step: { do: 'clear' }, says: 'the clear selects one arena with no choices', expect: expectAll(statusIs('levelComplete'), r => r.nextRealm && !r.realmDoors?.length ? null : 'no random destination') },
            { step: { do: 'advance' }, says: 'the next floor uses the selected arena', expect: (r, b) => r.realmId === b.nextRealm?.realmId && r.realmSeverity === b.nextRealm?.severity ? null : 'destination changed' }
        ]
    },
    {
        id: 'realm-whiteout',
        title: 'Whiteout',
        mechanic: 'Every third weather of a floor is the realm\u2019s peak; the Frozen Reach\u2019s is a whiteout that snows over every face-down card.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two blizzards have blown already. Take one turn: the whiteout buries every suit on the board.',
        build: () => room(EIGHT_PAIRS_THAWED, { level: 6, misses: 3, run: realmRun('frost', 'raging', { realmWeatherThisFloor: 2, turnsThisFloor: 2 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the peak: every face-down card is snowed over',
                expect: expectAll(realmEventIs('whiteout'), (r) =>
                    (r.board?.tiles ?? []).filter((t) => t.state === 'hidden').every((t) => t.snowed) ? null : 'a face-down card has no snow', (r) =>
                    r.realmPeaksThisFloor === 1 ? null : `peaks ${r.realmPeaksThisFloor}`)
            }
        ]
    },
    {
        id: 'realm-thunderclap',
        title: 'Thunderclap',
        mechanic: 'The Thunder Spire\u2019s peak lights a whole row of face-down cards until the next flip, and moves nothing.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Two strikes have fallen. Take one turn: a whole row shows its faces. Read it before you flip.',
        build: () => room(EIGHT_PAIRS, { level: 6, misses: 3, run: realmRun('storm', 'raging', { realmWeatherThisFloor: 2, turnsThisFloor: 2 }) }),
        script: [
            {
                // A match, not a miss: a raging storm throws a miss's cards, and this peak moves nothing.
                step: { do: 'match', pairKey: 'a' },
                says: 'a whole row lit, and nothing moved',
                expect: expectAll(realmEventIs('thunderclap'), (r) => ((r.realmLitTileIds ?? []).length === 4 ? null : `${(r.realmLitTileIds ?? []).length} lit`), (r, b) =>
                    order(r) === order(b) ? null : 'a card moved')
            }
        ]
    },
    {
        id: 'realm-bloom',
        title: 'Bloom',
        mechanic: 'The Overgrown Crypt\u2019s peak makes its vines bloom: a bloom cut by a match beside it pays three gold.',
        graphMechanicIds: ['board.realm_weather', 'economy.gold'],
        tryThis: 'Card b is vined. Take a turn and the vines bloom; then match a beside it for three gold.',
        build: () =>
            // Frost resists Grove, so the demonstration pair remains playable after the peak.
            room(['a:b b:t c:e d:t', 'a:b e:t f:e c:e', 'b:t d:t e:t f:e'], {
                misses: 3,
                run: realmRun('grove', 'raging', { runSeed: 2, gold: 0, realmWeatherThisFloor: 2, turnsThisFloor: 1 }),
                tiles: (tiles) => tiles.map((t) => (['b', 'e'].includes(t.pairKey) ? { ...t, vined: true } : t))
            }),
        script: [
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the peak: the vines bloom', expect: (r) => (tileById(r, 'b-1')?.bloom === true && (r.realmPeaksThisFloor ?? 0) > 0 ? null : 'the peak did not bloom the cohort') },
            { step: { do: 'match', pairKey: 'a' }, says: 'the bloom beside the match is cut for three gold', expect: expectAll((r) => ((r.realmVinesCutThisFloor ?? 0) >= 1 ? null : 'nothing cut'), (r) => (runGold(r) >= 3 ? null : `gold ${runGold(r)}`), (r) => (tileById(r, 'b-1')?.vined == null ? null : 'still vined')) }
        ]
    },
    {
        id: 'realm-confluence',
        title: 'Confluence',
        mechanic: 'A confluence floor is two realms at once: their weather comes by turns, and both answer the player.',
        graphMechanicIds: ['economy.realm_travel', 'board.realm_weather'],
        tryThis: 'Storm meets frost. The next weather is the frost\u2019s, and a miss here freezes like the frost does.',
        build: () => room(EIGHT_PAIRS_THAWED, { level: 6, misses: 3, run: realmRun('storm', 'raging', { realmSecondaryId: 'frost', realmWeatherThisFloor: 1, turnsThisFloor: 2 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the frost\u2019s blizzard comes on the storm floor, and the miss freezes',
                expect: expectAll(realmEventIs('blizzard'), frostIs('a-1', 3), (r) => (r.realmId === 'storm' && r.realmSecondaryId === 'frost' ? null : `realms ${r.realmId}/${r.realmSecondaryId}`))
            },
            { step: { do: 'clear' }, says: 'and the clear pays double gold', expect: expectAll(statusIs('levelComplete'), (r, b) => ((r.lastLevelResult?.goldEarned ?? 0) >= 4 && runGold(r) > runGold(b) ? null : `earned ${r.lastLevelResult?.goldEarned}`)) }
        ]
    },
    {
        id: 'realm-attunement',
        title: 'Attunement',
        mechanic: 'Every clear in a realm deepens the player\u2019s attunement to it by a level, two when the floor was clean by that realm\u2019s measure, with no cap: a quarter more gold on its clears a level to three, a twentieth after.',
        graphMechanicIds: ['economy.realm_travel', 'economy.gold'],
        tryThis: 'You are nine deep in the Cinder Deep and two in the frost. Clear this ember floor without letting a fire burn out: eleven deep now, and the frost has faded a level.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('ember', 'calm', { realmAttunement: { ember: 9, frost: 2 } }) }),
        script: [
            {
                step: { do: 'clear' },
                says: 'a clean clear deepens Ember by two, past any cap, and the frost fades by one',
                expect: expectAll(statusIs('levelComplete'), (r) =>
                    r.realmAttunement?.ember === 11 && r.realmAttunement?.frost === 1 && r.lastLevelResult?.realmAttuned === 'ember' ? null : `attunement ${JSON.stringify(r.realmAttunement)}`)
            }
        ]
    },
    {
        id: 'realm-smoke',
        title: 'Smoke',
        mechanic: 'Every fire that burnt out on a floor hangs in the next room as smoke: its study window is twelve per cent shorter per burnout, up to three.',
        graphMechanicIds: ['board.realm_weather', 'phase.memorize'],
        tryThis: 'Two fires burnt out on this floor. Clear it and descend: the next study is shorter.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('ember', 'calm', { realmBurnoutsThisFloor: 2 }) }),
        script: [
            { step: { do: 'clear' }, says: 'the clear sends the smoke on', expect: expectAll(statusIs('levelComplete'), (r) => (r.realmSmoke === 2 && r.lastLevelResult?.realmSmoke === 2 ? null : `smoke ${r.realmSmoke}`)) },
            {
                step: { do: 'advance' },
                says: 'the next floor studies through it: a shorter window',
                expect: expectAll(statusIs('memorize'), (r) => {
                    const clear = getMemorizeDurationForRun({ ...r, realmSmoke: 0 }, r.board?.level ?? 0);
                    const smoky = r.timerState.memorizeRemainingMs ?? 0;
                    return smoky < clear ? null : `study ${smoky} against ${clear} without smoke`;
                })
            }
        ]
    },
    {
        id: 'realm-chill',
        title: 'The chill',
        mechanic: 'A floor that froze four cards or more sends the cold on: the next floor holds two complete pairs when another pair can stay playable.',
        graphMechanicIds: ['board.realm_weather', 'progression.run_flow'],
        tryThis: 'Four cards froze on this floor. Clear it and descend: two complete pairs on the next board start frozen.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('frost', 'calm', { realmFrozenThisFloor: 4 }) }),
        script: [
            { step: { do: 'clear' }, says: 'the clear sends the cold on', expect: (r) => (r.realmChill === 2 ? null : `chill ${r.realmChill}`) },
            {
                step: { do: 'advance' },
                says: 'two complete pairs of the next floor start frozen, and the chill is spent',
                expect: (r) => {
                    const frozen = (r.board?.tiles ?? []).filter((t) => (t.frost ?? 0) > 0).length;
                    return frozen === 4 && !r.realmChill ? null : `${frozen} frozen, chill ${r.realmChill}`;
                }
            }
        ]
    },
    {
        id: 'realm-scald',
        title: 'Scald',
        mechanic: 'A raging Cinder Deep strikes back at a miss: both cards it showed catch fire on a two-turn fuse.',
        graphMechanicIds: ['board.realm_weather', 'economy.gold'],
        tryThis: 'Miss a against b: both are burning now. Match a before its fuse runs out and the fire is doused for gold.',
        build: () => room(['a:m b:b c:e d:t', 'e:e f:t a:m b:b', 'c:e d:t e:e f:t'], { misses: 4, run: realmRun('ember', 'raging', { gold: 0 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the miss is scalded: both cards burn on a two-turn fuse',
                expect: expectAll(realmEventIs('scald'), (r) => (tileById(r, 'a-1')?.fuse === 2 && tileById(r, 'b-1')?.fuse === 2 ? null : `fuses ${tileById(r, 'a-1')?.fuse},${tileById(r, 'b-1')?.fuse}`), (r) => (r.realmBacklashesThisFloor === 1 ? null : `backlashes ${r.realmBacklashesThisFloor}`))
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'matching douses the scald for two gold; Grove on Fire ground adds one Blaze gold', expect: expectAll(goldIs(3), (r) => (r.realmDousedThisFloor === 1 ? null : `doused ${r.realmDousedThisFloor}`)) }
        ]
    },
    {
        id: 'realm-undertow',
        title: 'Undertow',
        mechanic: 'A raging Drowned Vault strikes back at a miss: the undertow drags each card it showed one cell down its column.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b along the top row: each is dragged a cell down, and the cards below rise to take their places.',
        build: () => room(['a:e b:b c:m d:t', 'e:e f:b a:e b:b', 'c:m d:t e:e f:b'], { misses: 4, run: realmRun('tide', 'raging') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'both cards are dragged one cell down',
                expect: expectAll(realmEventIs('undertow'), (r, b) => {
                    const cols = b.board!.columns;
                    const a = positionOf(b, 'a-1');
                    const bb = positionOf(b, 'b-1');
                    if (positionOf(r, 'a-1') !== a + cols) return `a-1 at ${positionOf(r, 'a-1')}, expected ${a + cols}`;
                    if (positionOf(r, 'b-1') !== bb + cols) return `b-1 at ${positionOf(r, 'b-1')}, expected ${bb + cols}`;
                    return r.realmBacklashesThisFloor === 1 ? null : `backlashes ${r.realmBacklashesThisFloor}`;
                })
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-static',
        title: 'Static',
        mechanic: 'A raging Thunder Spire strikes back at a miss: static throws each card it showed across the board, swapped with a card of another pair, and lights neither.',
        graphMechanicIds: ['board.realm_weather'],
        tryThis: 'Miss a against b: both are thrown somewhere else, and nothing shows you where.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('storm', 'raging') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'both cards are thrown elsewhere, unlit',
                expect: expectAll(realmEventIs('static'), (r, b) => {
                    if (positionOf(r, 'a-1') === positionOf(b, 'a-1') || positionOf(r, 'b-1') === positionOf(b, 'b-1')) return 'a missed card stayed put';
                    if ((r.realmLitTileIds ?? []).length > 0) return 'static lit a card';
                    const into = (id: string) => r.board!.tiles[positionOf(b, id)]!;
                    if (into('a-1').pairKey === 'a' || into('b-1').pairKey === 'b') return 'a card swapped with its own pair';
                    return null;
                }, finishable)
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-snare',
        title: 'Snare',
        mechanic: 'A raging Overgrown Crypt strikes back at a miss: both cards it showed are snared in vines and cannot be turned until a match beside them cuts them.',
        graphMechanicIds: ['board.realm_weather', 'safety.softlock_fairness'],
        tryThis: 'Miss a against b, then try to turn a: the vines hold it. Match c beside b to cut b free.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('grove', 'raging', { gold: 0 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'both cards are snared',
                expect: expectAll(realmEventIs('snare'), (r) => (tileById(r, 'a-1')?.vined && tileById(r, 'b-1')?.vined ? null : 'a missed card is not vined'), finishable)
            },
            { step: { do: 'flip', tileId: 'a-1' }, says: 'a snared card will not turn', expect: (r) => ((r.board?.flippedTileIds.length ?? 0) === 0 ? null : 'the snared card turned') },
            { step: { do: 'match', pairKey: 'c' }, says: 'a match beside the snare cuts it, though this turn’s overgrowth may creep back over it', expect: expectAll((r) => ((r.realmVinesCutThisFloor ?? 0) >= 1 ? null : 'no vine was cut'), finishable) }
        ]
    },
    {
        id: 'realm-sway',
        title: 'The sway',
        mechanic: 'Matching pairs of a suit whose realm the floor is not in leans the world toward it; at five pairs, carried between floors and wiped by a miss, the floor tips into that realm.',
        graphMechanicIds: ['board.realm_sway', 'board.realm_weather'],
        tryThis: 'Four tide pairs are already carried into the Frozen Reach. Match b, a tide pair: the fifth tips the floor into the Drowned Vault.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { misses: 4, run: realmRun('frost', 'calm', { realmSway: { tide: 4, moss: 2 } }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the fifth tide pair tips the floor into the Drowned Vault, and empties the sway',
                expect: expectAll(
                    realmEventIs('reaction'),
                    (r) => (r.realmId === 'tide' ? null : `the floor is in ${r.realmId}`),
                    (r) => (r.lastRealmEvent?.cause === 'sway' && r.lastRealmEvent.from === 'frost' ? null : `event ${JSON.stringify(r.lastRealmEvent)}`),
                    (r) => (r.realmTipsThisFloor === 1 ? null : `tips ${r.realmTipsThisFloor}`),
                    (r) => (Object.keys(r.realmSway ?? {}).length === 0 ? null : `sway left ${JSON.stringify(r.realmSway)}`)
                )
            },
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'a moss pair now leans toward the grove again, from nothing',
                expect: (r) => (r.realmSway?.moss === 1 && r.realmId === 'tide' ? null : `sway ${JSON.stringify(r.realmSway)} in ${r.realmId}`)
            },
            { step: { do: 'missAny' }, says: 'a miss wipes the sway (the grove has snared some of the cards around its match)', expect: (r) => (Object.keys(r.realmSway ?? {}).length === 0 ? null : `sway ${JSON.stringify(r.realmSway)}`) }
        ]
    },
    {
        id: 'element-fire',
        title: 'Fire',
        mechanic: 'The suits are the elements, and a matched group casts its own. An ember group is Fire: it burns vines, ice and snow off the face-down cards within two steps of every card in the group, for nothing.',
        graphMechanicIds: ['board.element_groups'],
        tryThis: 'c-2 is vined and d-2 frozen, out of reach of a plain match. Match a: its pop takes e, and the fire from all four cards burns both clear.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], {
                run: realmRun('frost', 'calm'),
                tiles: (tiles) => tiles.map((t) => (t.id === 'c-2' ? { ...t, vined: true } : t.id === 'd-2' ? { ...t, frost: 3 } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the fire group burns the vine and the ice away',
                expect: expectAll(realmEventIs('scorch'), (r) => (tileById(r, 'c-2')?.vined == null && tileById(r, 'd-2')?.frost == null ? null : `c-2 vined ${tileById(r, 'c-2')?.vined}, d-2 frost ${tileById(r, 'd-2')?.frost}`), (r) => ((r.elementCastsThisFloor ?? 0) === 1 ? null : `casts ${r.elementCastsThisFloor}`))
            }
        ]
    },
    {
        id: 'element-water',
        title: 'Water',
        mechanic: 'A tide group is Water: it puts out every fire within two steps of the group and washes the face-down cards it reaches one place along.',
        graphMechanicIds: ['board.element_groups'],
        tryThis: 'e-1, a fire card, is burning. Match b: the water puts the fire out and the cards around it drift.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: realmRun('tide', 'calm'), tiles: (tiles) => tiles.map((t) => (t.id === 'e-1' ? { ...t, fuse: 2 } : t)) }),
        script: [
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'the fire is out and the cards around the group have moved',
                expect: expectAll(realmEventIs('wash'), (r) => (tileById(r, 'e-1')?.fuse == null ? null : 'e-1 still burning'), (r, b) => {
                    const moved = (r.board?.tiles ?? []).filter((t, i) => t.state === 'hidden' && b.board!.tiles[i]?.id !== t.id);
                    return moved.length >= 2 ? null : `${moved.length} cards moved`;
                })
            }
        ]
    },
    {
        id: 'element-frost',
        title: 'Frost',
        mechanic: 'Every Frost match attempts to freeze vulnerable blocks. Frozen cards cannot turn; matching nearby or casting Fire breaks the ice. Combo, resonance, popped pairs and multiplier strengthen the cast.',
        graphMechanicIds: ['board.element_groups', 'board.element_resonance', 'safety.softlock_fairness'],
        tryThis: 'Two grove matches are in hand. Match a (frost): the Frostbloom bursts the other frost pair with it, and ice freezes nearby cards while keeping a free pair.',
        build: () => room(['a:b b:b c:m d:e', 'e:t f:t c:m d:e', 'a:b b:b e:t f:t'], { run: realmRun('ember', 'calm', { elementStreak: { suit: 'moss', links: 2 } }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the reaction bursts the other frost pair, and the frost group freezes vulnerable cards',
                expect: expectAll(isGone('b'), (r) => ((r.board?.tiles ?? []).some((t) => t.state === 'hidden' && (t.frost ?? 0) > 0) ? null : 'no frozen card'), finishable)
            },
            { step: { do: 'match', pairKey: 'd' }, says: 'the free Fire pair melts the ice', expect: (r) => ((r.board?.tiles ?? []).some((t) => (t.frost ?? 0) > 0) ? 'still frozen' : null) }
        ]
    },
    {
        id: 'element-grove',
        title: 'Grove',
        mechanic: 'Every Grove match attempts to bind vulnerable blocks. Vined cards cannot turn or drift. Match nearby to cut them for gold; strong casts grow blooming vines.',
        graphMechanicIds: ['board.element_groups', 'board.element_resonance', 'safety.softlock_fairness'],
        tryThis: 'Two frost matches are in hand. Match a (grove): the Frostbloom bursts the other grove pair with it, and vines bind nearby vulnerable cards.',
        build: () => room(['a:m b:m c:e d:t', 'e:b f:b c:e d:t', 'a:m b:m e:b f:b', 'g:b g:b h:e h:e'], { run: realmRun('frost', 'calm', { elementStreak: { suit: 'bone', links: 2 } }) }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the reaction bursts the other grove pair, and the grove group binds vulnerable cards',
                expect: expectAll(isGone('b'), (r) => ((r.board?.tiles ?? []).some((t) => t.state === 'hidden' && t.vined) ? null : 'no vined card'), finishable)
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-blocks',
        title: 'Overgrowth: blocks answer a cast',
        mechanic: 'A high-combo Grove cast ties down eight cards with blooming vines by finishing connected blocks. Frost blocks neutralize it, Grove blocks absorb charges, and a free pair remains.',
        graphMechanicIds: ['board.element_groups', 'board.element_alchemy', 'safety.softlock_fairness'],
        tryThis: 'Match the two Grove cards at the top left. Follow the leaf bursts: Fire and Water become bound by blooming vines, Frost neutralizes the cast, and the far Grove pair absorbs a charge.',
        build: () => room(['a:m a:m b:e b:e c:e c:e', 'd:t d:t e:t e:t f:b f:b', 'g:e g:e h:b h:b i:m i:m', 'k:b k:b l:e l:e j:m j:m'], {
            streak: 12, run: realmRun('storm', 'calm', { chunkPairsThisChain: 3 })
        }),
        script: [{
            step: { do: 'match', pairKey: 'a' }, says: 'eight bindings, counters and kin charges are recorded as distinct contacts',
            expect: expectAll((r) => {
                const impact = r.board?.elementCast;
                return impact?.power === 6 && impact.contacts.some(c => c.outcome === 'neutralized') && impact.contacts.some(c => c.outcome === 'charged') && r.board!.tiles.filter(t => t.vined && t.bloom && t.seeded === 2).length === 8 ? null : 'missing amplified block responses';
            }, finishable)
        }, { step: { do: 'clear' }, says: 'the amplified floor still clears', expect: statusIs('levelComplete') }]
    },
    {
        id: 'element-kin',
        title: 'Kin: a card drinks its own element',
        mechanic: 'Every card is made of its element. An element that reaches a card of its own kind does not act on it: the card drinks it and gains a charge, and a charge matched is a stack of its element\'s resonance.',
        graphMechanicIds: ['board.element_alchemy', 'board.realm_weather'],
        tryThis: 'In the Frozen Reach, miss a frost card (a, ice) with a water card (b): the frost freezes the water card, and the ice card drinks it and glows. Match a and its charge becomes resonance.',
        build: () => room(['a:b b:t c:m d:e', 'e:e f:t a:b b:t', 'c:m d:e e:e f:t'], { run: realmRun('frost', 'calm', { gold: 0 }) }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'the frost freezes the water card; the frost card drinks it and is empowered',
                expect: expectAll(frostIs('a-1', undefined), chargeIs('a-1', 1), (r) => ((tileById(r, 'b-1')?.frost ?? 0) > 0 ? null : 'b-1 not frozen'), (r) => ((r.elementEmpoweredThisFloor ?? 0) === 1 ? null : `empowered ${r.elementEmpoweredThisFloor}`))
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'matched, its charge joins the frost\'s resonance: a stack for the pair and one for the charge', expect: resonanceIs('bone', 2) }
        ]
    },
    {
        id: 'element-neutralize',
        title: 'Counter: a card puts an element out',
        mechanic: 'Each element puts out one other: water puts out fire, fire melts frost, frost kills growth, roots hold against water. That element reaching the card does nothing.',
        graphMechanicIds: ['board.element_alchemy', 'board.realm_weather'],
        tryThis: 'In the Frozen Reach, miss a fire card (d) with a grove card (c): the grove card freezes, the fire card melts the frost and stays free.',
        build: () => room(['a:b b:t c:m d:e', 'e:e f:t a:b b:t', 'c:m d:e e:e f:t'], { run: realmRun('frost', 'calm') }),
        script: [
            {
                step: { do: 'miss', a: 'd-1', b: 'c-1' },
                says: 'the fire card is untouched, the grove card frozen',
                expect: expectAll(frostIs('d-1', undefined), (r) => ((tileById(r, 'c-1')?.frost ?? 0) > 0 ? null : 'c-1 not frozen'), (r) => ((r.elementNeutralizedThisFloor ?? 0) === 1 ? null : `neutralized ${r.elementNeutralizedThisFloor}`), (r) => (tileById(r, 'd-1')?.empowered == null ? null : 'd-1 empowered'))
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-resonance',
        title: 'Resonance: the elements stack',
        mechanic: 'Every pair matched of an element is a stack of it for the run, with no cap; a plain match takes its own pair and nothing else, and is one link of the streak. A missed card sheds a stack of its element and loses its charge, and the miss breaks the streak.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Water already stands at 40 stacks. Match a (fire): one pair, one stack, one link, and nothing pops with it. Miss a water card: water sheds a stack and the streak is gone. Match water: it climbs again, past forty.',
        build: () => room(SIX_ELEMENTS, { misses: 4, run: realmRun('storm', 'calm', { elementResonance: { tide: 40 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match is a stack of fire and a link in hand, and the other fire pair stands: nothing pops without a reaction', expect: expectAll(isStanding('c'), resonanceIs('ember', 1), streakIs('ember', 1)) },
            { step: { do: 'miss', a: 'b-1', b: 'e-1' }, says: 'the missed water card sheds a stack of water, and the streak breaks', expect: expectAll(resonanceIs('tide', 39), resonanceIs('ember', 1), streakIs(null)) },
            { step: { do: 'match', pairKey: 'b' }, says: 'water stacks on, with no cap to stop at', expect: expectAll(isStanding('d'), resonanceIs('tide', 40), streakIs('tide', 1)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-steam',
        title: 'Steam: fire meets water',
        mechanic: 'Two matches of one element in a row prime the streak. A different element matched next spends it: the two react, with a potency of the links in hand plus half the spent element\'s tier, and the reaction bursts that many of the nearest pairs of each of its two elements - the only pop there is. Fire and water make Steam: that many face-down cards nearest the match also show their faces until the next flip.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'One fire match is in hand from the floor above. Match fire again (a): nothing pops. Then a water pair (b): Steam bursts the other fire pair and the other water pair, and two cards beside the match show their faces.',
        build: () => room(SIX_ELEMENTS, { run: realmRun('storm', 'calm', { elementStreak: { suit: 'ember', links: 1 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'two links: the streak is primed, nothing has reacted, and nothing popped', expect: expectAll(streakIs('ember', 2), isStanding('c'), (r) => ((r.elementReactionsThisFloor ?? 0) === 0 ? null : 'reacted early')) },
            {
                step: { do: 'match', pairKey: 'b' },
                says: 'water on the primed fire is Steam at potency two: the other fire pair and the other water pair burst, two faces lit, and the hand is water now',
                expect: expectAll(reactedOnce('steam', 2), isGone('c'), isGone('d'), streakIs('tide', 1), (r) => ((r.realmLitTileIds ?? []).length >= 2 ? null : `lit ${(r.realmLitTileIds ?? []).length}`))
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-blaze',
        title: 'Blaze: fire meets grove',
        mechanic: 'Fire and grove make a Blaze: every vine and bloom on the floor burns away, and it pays a gold for every two of its potency, rounded up.',
        graphMechanicIds: ['board.element_resonance', 'economy.gold'],
        tryThis: 'Three fire matches are in hand. Match the grove pair (e): the vines across the floor burn off and the Blaze pays two gold.',
        build: () =>
            room(SIX_ELEMENTS, {
                run: realmRun('storm', 'calm', { gold: 0, elementStreak: { suit: 'ember', links: 3 } }),
                tiles: (tiles) => tiles.map((t) => (t.id === 'b-1' || t.id === 'd-1' ? { ...t, vined: true } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'e' },
                says: 'the Blaze burns both vines and pays two gold',
                expect: expectAll(reactedOnce('blaze', 3), goldIs(2), (r) => ((r.board?.tiles ?? []).some((t) => t.vined) ? 'a vine is left' : null), finishable)
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-thaw',
        title: 'Thaw: fire meets frost',
        mechanic: 'Fire and frost make a Thaw: every card on the floor is freed of ice and snow, and it scores twenty-five times its potency squared.',
        graphMechanicIds: ['board.element_resonance', 'board.realm_weather'],
        tryThis: 'Two frost matches are in hand. Match a fire pair (a): the ice and the snow across the floor are gone at once.',
        build: () =>
            room(SIX_ELEMENTS, {
                run: realmRun('storm', 'calm', { elementStreak: { suit: 'bone', links: 2 } }),
                tiles: (tiles) => tiles.map((t) => (t.id === 'd-1' ? { ...t, frost: 3 } : t.id === 'd-2' ? { ...t, snowed: true } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the Thaw frees the frozen card and the snowed one, three steps from the match',
                expect: expectAll(reactedOnce('melt', 2), frostIs('d-1', undefined), (r) => (tileById(r, 'd-2')?.snowed == null ? null : 'd-2 still snowed'))
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-freezeover',
        title: 'Freeze-over: water meets frost',
        mechanic: 'Water and frost make a Freeze-over: the floor holds still for its potency plus one turns. No weather comes, no realm strikes back, a miss in the frost freezes nothing, and no fuse burns down.',
        graphMechanicIds: ['board.element_resonance', 'board.realm_weather'],
        tryThis: 'In a raging Frozen Reach with two water matches in hand, match the frost pair (f): the water pairs burst and the floor holds still. Now miss: nothing freezes.',
        build: () => room(SIX_ELEMENTS, { misses: 4, run: realmRun('frost', 'raging', { elementStreak: { suit: 'tide', links: 2 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'f' }, says: 'the floor holds still for three turns', expect: expectAll(reactedOnce('freezeover', 2), (r) => (r.realmStillTurns === 3 ? null : `still ${r.realmStillTurns}`)) },
            {
                step: { do: 'miss', a: 'e-1', b: 'c-1' },
                says: 'a miss in the raging frost freezes nothing while it holds, and a turn of the stillness is spent',
                expect: expectAll((r) => ((r.board?.tiles ?? []).some((t) => (t.frost ?? 0) > 0) ? 'a card froze' : null), (r) => (r.realmStillTurns === 2 ? null : `still ${r.realmStillTurns}`), (r) => ((r.realmFrozenThisFloor ?? 0) === 0 ? null : `frozen ${r.realmFrozenThisFloor}`))
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-flood',
        title: 'Flood: water meets grove',
        mechanic: 'Water and grove make a Flood: both elements gain its potency in resonance. The potency is the links in hand plus half the spent element\'s tier, so deep water floods deeper.',
        graphMechanicIds: ['board.element_resonance'],
        tryThis: 'Two water matches are in hand and water stands at six stacks (tier two). Match the grove pair (e): the Flood is potency three, it bursts both water pairs, and both elements rise by three.',
        build: () => room(SIX_ELEMENTS, { run: realmRun('storm', 'calm', { elementStreak: { suit: 'tide', links: 2 }, elementResonance: { tide: 6, moss: 1 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'e' }, says: 'water rises by three and by the two pairs the Flood burst, and grove by its pair and three', expect: expectAll(reactedOnce('flood', 3), isGone('b'), isGone('d'), resonanceIs('tide', 11), resonanceIs('moss', 5)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'element-frostbloom',
        title: 'Frostbloom: frost meets grove',
        mechanic: 'Frost and grove make a Frostbloom: as many face-down cards as its potency, the nearest to the match, each gain a charge, whatever their element.',
        graphMechanicIds: ['board.element_resonance', 'board.element_alchemy'],
        tryThis: 'Two grove matches are in hand. Match the frost pair (f): the grove pair bursts with it, and the two cards nearest gain a charge, a fire card and a water card.',
        build: () => room(SIX_ELEMENTS, { run: realmRun('storm', 'calm', { elementStreak: { suit: 'moss', links: 2 } }) }),
        script: [
            { step: { do: 'match', pairKey: 'f' }, says: 'the grove pair bursts, and the two nearest cards are charged', expect: expectAll(reactedOnce('frostbloom', 2), isGone('e'), chargeIs('a-1', 1), chargeIs('b-1', 1)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'realm-depth',
        title: 'Depth: a deep realm bites back',
        mechanic: 'Attunement has no cap: every clear in a realm deepens it. A deep realm strikes back at a miss sooner: a wild floor from depth three, and even a calm one from depth six.',
        graphMechanicIds: ['economy.realm_travel', 'board.realm_weather'],
        tryThis: 'This Overgrown Crypt is calm, and you are six deep in it. Miss two water cards: the grove snares them, as only a raging floor used to.',
        build: () => room(SIX_ELEMENTS, { misses: 4, run: realmRun('grove', 'calm', { realmAttunement: { grove: 6 } }) }),
        script: [
            {
                step: { do: 'miss', a: 'b-1', b: 'd-1' },
                says: 'the calm floor strikes back: both missed cards are held in vines',
                expect: expectAll(realmEventIs('snare'), (r) => (tileById(r, 'b-1')?.vined === true && tileById(r, 'd-1')?.vined === true ? null : 'the missed cards are not vined'), (r) => (r.realmBacklashesThisFloor === 1 ? null : `backlashes ${r.realmBacklashesThisFloor}`), finishable)
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'colossus',
        title: 'Colossus: the boss card',
        mechanic: 'On a boss floor a great card stands at the head of the board showing one element, for the whole fight. Each turn that takes a pair of its element is a hit; nothing else hurts it. Fell it in time and it pays.',
        graphMechanicIds: ['hazard.colossus'],
        tryThis: 'It shows fire and takes two hits. Match a fire pair (a) for a hit, then a water pair (b): nothing. Miss, then match fire again (c) to fell it.',
        // The element is the room's, not the seed's: the deal picks one the floor can beat it with.
        build: () => colossusRoom((colossus) => ({ ...colossus, cycle: ['ember'] })),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'fire on fire is a hit, and it keeps showing fire', expect: expectAll(colossusEventIs('hit'), colossusIs({ hits: 1, chips: 0, turnsLeft: 5, showing: 'ember', status: 'standing' }), (r) => (r.colossusHitsThisFloor === 1 ? null : `hits counted ${r.colossusHitsThisFloor}`)) },
            { step: { do: 'match', pairKey: 'b' }, says: 'a water pair does not hurt a fire Colossus: no hit, no chip, and its clock runs', expect: expectAll(colossusEventIs('turn'), colossusIs({ hits: 1, chips: 0, turnsLeft: 4, showing: 'ember' })) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a miss lands nothing either', expect: expectAll(colossusEventIs('turn'), colossusIs({ hits: 1, turnsLeft: 3, showing: 'ember' })) },
            { step: { do: 'match', pairKey: 'c' }, says: 'the second fire pair fells it, and it pays score and gold for both hits', expect: expectAll(colossusEventIs('felled'), colossusIs({ hits: 0, status: 'felled' }), (r, before) => (runGold(r) - runGold(before) >= 4 ? null : `gold rose by ${runGold(r) - runGold(before)}, expected its 4`), (r) => (r.colossiFelledThisRun === 1 ? null : `felled counted ${r.colossiFelledThisRun}`)) },
            { step: { do: 'match', pairKey: 'd' }, says: 'felled, it is out of the fight: a match is only a match', expect: expectAll(colossusIs({ status: 'felled' }), colossusEventIs('felled')) },
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'cash-in',
        title: 'Cash in: the combo as push your luck (prototype)',
        mechanic: 'Behind ?combo2=1 only. A match banks what it would pay at x1; what the combo multiplier adds, and the gold a rung pays, wait in a pot under the combo. Bank pays the pot and halves the combo. A miss that breaks the combo loses the pot.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Your combo stands at two. Match a: Clean, and the pot fills. Match b: it grows (the pop takes the tide and fire pairs). Bank: the pot pays and the combo halves to two. Match d, then miss on two moss cards: the new pot goes with the combo.',
        // Rules 107: the combo pays from 106, and the hall's own rules version predates it.
        build: () => room(CASH_IN_FLOOR, { level: 4, streak: 2, run: { comboCashIn: true, runRulesVersion: COMBO_STRIKES_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the third link reaches Clean: what the multiplier adds goes into the pot, not the score', expect: expectAll(potIs((pot) => pot.score > 0 && pot.gold > 0), comboIs(3)) },
            { step: { do: 'match', pairKey: 'b' }, says: 'the fourth: the pot grows', expect: expectAll(potIs((pot) => pot.score > 60), comboIs(4)) },
            {
                step: { do: 'cashIn' },
                says: 'Bank: the pot pays into the score and the combo halves to two',
                expect: expectAll(potIs((pot) => pot.score === 0 && pot.gold === 0), comboIs(2), (r) => (r.lastComboCashIn && r.lastComboCashIn.score > 0 && r.lastComboCashIn.combo === 4 ? null : `last cash-in ${JSON.stringify(r.lastComboCashIn)}`))
            },
            { step: { do: 'match', pairKey: 'd' }, says: 'the third link again: a new pot', expect: expectAll(potIs((pot) => pot.score > 0), comboIs(3)) },
            {
                step: { do: 'miss', a: 'c-1', b: 'g-1' },
                says: 'the miss breaks the combo and takes the pot with it',
                expect: expectAll(potIs((pot) => pot.score === 0), comboIs(0), (r) => (r.comboPotsLost === 1 && (r.lastComboPotLoss?.score ?? 0) > 0 ? null : `pots lost ${r.comboPotsLost}`))
            },
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'colossus-fever',
        title: 'Colossus: the combo strikes it',
        mechanic: 'The boss reads the combo: a hit landed while the combo is at Fever lands twice. Below Fever a hit is one blow, as ever.',
        graphMechanicIds: ['hazard.colossus', 'board.chain_chunk_fever'],
        tryThis: 'Your combo stands at eight, one short of Fever on this floor, and the fire Colossus takes three hits. Match fire (a): Fever, two blows (the Fever pop takes the other fire pairs with it). Then miss, and clear the floor.',
        build: () => {
            const base = room(COLOSSUS_FLOOR, { level: 7, streak: 8, board: { floorTag: 'boss' }, run: { runRulesVersion: COMBO_STRIKES_FROM } });
            const raised = raiseColossus(base.board!, { runSeed: base.runSeed, rulesVersion: base.runRulesVersion });
            return { ...base, board: { ...raised, colossus: { ...raised.colossus!, cycle: ['ember'], hits: 3, hitsMax: 3, turnsLeft: 8, turnsMax: 8 } } };
        },
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the ninth link reaches Fever, and the fire hit lands twice', expect: expectAll(colossusEventIs('hit'), colossusIs({ hits: 1, status: 'standing' }), (r) => (r.colossusHitsThisFloor === 2 ? null : `hits counted ${r.colossusHitsThisFloor}`)) },
            { step: { do: 'miss', a: 'd-1', b: 'f-1' }, says: 'the miss breaks the combo; the Colossus stands with one hit in it', expect: expectAll(colossusIs({ hits: 1, status: 'standing' }), (r) => (r.stats.currentStreak === 0 ? null : `streak ${r.stats.currentStreak}`)) },
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'colossus-split',
        title: 'Colossus: out of time, it breaks',
        mechanic: 'A Colossus still standing when its turns run out breaks into its four cells\' worth of cards: two new pairs of its own element, dealt face down into cleared cells or onto the end of the board. They are pairs like any other, so the floor can always be finished.',
        graphMechanicIds: ['hazard.colossus'],
        tryThis: 'It shows fire, has two turns left and two hits in it. Land one hit (a), then miss: it breaks into two fire pairs, face down, one where the matched pair was.',
        build: () => colossusRoom((colossus) => ({ ...colossus, cycle: ['ember'], turnsLeft: 2 })),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a hit, with one turn left', expect: colossusIs({ hits: 1, turnsLeft: 1, status: 'standing' }) },
            {
                step: { do: 'miss', a: 'c-1', b: 'd-1' },
                says: 'time is up: it breaks into two fire pairs, face down, the first where the matched pair was',
                expect: expectAll(
                    colossusEventIs('split'),
                    colossusIs({ status: 'split', turnsLeft: 0 }),
                    (r) => (r.colossusSplitsThisFloor === 1 ? null : `splits counted ${r.colossusSplitsThisFloor}`),
                    (r, before) => (r.board!.tiles.length === before.board!.tiles.length + 2 ? null : `the board has ${r.board!.tiles.length} cards, expected one reused pair and one new`),
                    (r) => {
                        const shards = r.board!.tiles.filter((t) => t.pairKey.startsWith('7-colossus-'));
                        return shards.length === 4 && shards.every((t) => t.state === 'hidden' && t.suit === 'ember' && !(r.realmLitTileIds ?? []).includes(t.id)) ? null : 'the break is not four face-down fire cards';
                    },
                    (r) => (r.board!.matchedPairs === 0 && r.board!.pairCount === 9 ? null : `matched ${r.board!.matchedPairs} of ${r.board!.pairCount}, expected 0 of 9`),
                    finishable
                )
            },
            { step: { do: 'match', pairKey: '7-colossus-0' }, says: 'the broken pieces are pairs like any other, and it does not break twice', expect: expectAll(isGone('7-colossus-0'), colossusIs({ status: 'split' })) },
            { step: { do: 'match', pairKey: '7-colossus-1' }, says: 'the second piece too', expect: isGone('7-colossus-1') },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'turncoat',
        title: 'Turncoat (runs before rules 108): the pair that changes element',
        mechanic: 'A Turncoat pair turns to its next element every turn, match or miss, both halves together. Its back shows what it is; its badge shows what it will be. It counts as what it is when it is matched.',
        graphMechanicIds: ['board.turncoat_pair'],
        tryThis: 'Pair a is a Turncoat: fire now, water next. Miss anything and watch both of its backs turn to water; match anything and they turn back.',
        build: () => oddRoom((t) => ({ ...t, turncoat: 'tide' as const })),
        script: [
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a miss is a turn: both halves are water now, and promise fire', expect: expectAll(suitIs('a', 'tide', 'ember'), (r) => (r.turncoatTurnsThisFloor === 1 ? null : `turns counted ${r.turncoatTurnsThisFloor}`), finishable) },
            { step: { do: 'match', pairKey: 'h' }, says: 'a match is a turn too: it is fire again', expect: expectAll(suitIs('a', 'ember', 'tide'), finishable) },
            { step: { do: 'peek', tileId: 'b-1' }, says: 'a peek is not a turn, and it does not turn', expect: expectAll(suitIs('a', 'ember', 'tide'), costsNothing) },
            { step: { do: 'match', pairKey: 'a' }, says: 'matched, it is a pair like any other and leaves its mark behind', expect: expectAll(isGone('a'), (r) => (r.board!.tiles.some((t) => t.turncoat != null) ? 'a gone card is still a Turncoat' : null)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'hourglass',
        title: 'Hourglass: a prize on a clock',
        mechanic: 'An Hourglass pair shows turns of sand on its back. Every turn spends one. Match the pair while sand is left and it pays three gold and sixty score.',
        graphMechanicIds: ['findable.hourglass_pair'],
        tryThis: 'Pair a holds three turns of sand. Take a turn elsewhere and watch it drop to two, then match it: the prize is yours.',
        build: () => oddRoom((t) => ({ ...t, hourglass: 3 })),
        script: [
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a turn spends a turn of sand', expect: sandIs('a', 2) },
            { step: { do: 'peek', tileId: 'b-1' }, says: 'a peek is not a turn: the sand holds', expect: expectAll(sandIs('a', 2), costsNothing) },
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'matched with sand left, it pays three gold and sixty score over a plain match',
                expect: expectAll(
                    isGone('a'),
                    (r) => (r.lastHourglassEvent?.kind === 'caught' ? null : `the hourglass beat was ${r.lastHourglassEvent?.kind ?? 'nothing'}`),
                    (r, before) => (runGold(r) - runGold(before) >= 3 ? null : `gold rose by ${runGold(r) - runGold(before)}`),
                    (r) => (r.hourglassesCaughtThisRun === 1 ? null : `caught counted ${r.hourglassesCaughtThisRun}`),
                    matchPaysBeside('a', 60, (before) => ({ ...before, board: { ...before.board!, tiles: before.board!.tiles.map(({ hourglass: _sand, ...t }) => t) } }))
                )
            },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    },
    {
        id: 'hourglass-runs-out',
        title: 'Hourglass: the sand runs out',
        mechanic: 'An Hourglass whose sand runs out loses its prize and nothing else: it is a pair like any other from then on.',
        graphMechanicIds: ['findable.hourglass_pair'],
        tryThis: 'Pair a has one turn of sand. Take a turn elsewhere: the mark is gone, and matching it pays what any pair pays.',
        build: () => oddRoom((t) => ({ ...t, hourglass: 1 })),
        script: [
            { step: { do: 'match', pairKey: 'h' }, says: 'the last of the sand goes with the turn, and the mark with it', expect: expectAll(sandIs('a', undefined), isStanding('a'), (r) => (r.lastHourglassEvent?.kind === 'spent' && r.hourglassesSpentThisFloor === 1 ? null : 'the hourglass did not report running out')) },
            { step: { do: 'match', pairKey: 'a' }, says: 'it matches as a plain pair: no prize, no penalty', expect: expectAll(isGone('a'), (r) => ((r.hourglassesCaughtThisRun ?? 0) === 0 ? null : 'a spent hourglass paid'), (r) => (r.lastHourglassEvent?.kind === 'spent' ? null : 'a second hourglass beat fired')) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    }
];


/**
 * The feats (`feat-unlocks.ts`, DGE-024): every feat has a room that performs it. Each is the room
 * that already plays the deed, started where the feat's count stands one short when it asks for
 * several, with the feat checked at its end - so a feat and its mechanic cannot drift apart.
 */
const FEAT_ROOM_PLAN: readonly { id: TestHallRoomId; feat: FeatId; from: TestHallRoomId; preset: Partial<RunState>; clearAfter: boolean }[] = [
    { id: 'feat-held-twelve', feat: 'held_twelve', from: 'warden-felled', preset: {}, clearAfter: false },
    { id: 'feat-warden-felled', feat: 'warden_felled', from: 'warden-felled', preset: {}, clearAfter: false },
    { id: 'feat-first-evolution', feat: 'first_evolution', from: 'evolution-at-camp', preset: {}, clearAfter: false },
    { id: 'feat-three-carves', feat: 'three_carves', from: 'carve-right', preset: { carvesSpentThisFloor: 2 }, clearAfter: false },
    { id: 'feat-five-reprises', feat: 'five_reprises', from: 'reprise-pays', preset: { reprisesThisRun: 4 }, clearAfter: false },
    { id: 'feat-spiral-survived', feat: 'spiral_survived', from: 'spiral-par', preset: {}, clearAfter: false },
    { id: 'feat-sleepers-kept', feat: 'sleepers_kept', from: 'sleeper-chain', preset: { sleepersKeptDownThisFloor: 2 }, clearAfter: false },
    { id: 'feat-keeper-raging', feat: 'keeper_raging', from: 'keeper-swap', preset: { realmSeverity: 'raging' as const }, clearAfter: false },
    { id: 'feat-cartographer-raging', feat: 'cartographer_raging', from: 'cartographer-turn', preset: { realmSeverity: 'raging' as const }, clearAfter: true },
    { id: 'feat-three-unmasked', feat: 'three_unmasked', from: 'mask-drops', preset: { masksDroppedThisFloor: 2 }, clearAfter: false },
    { id: 'feat-keeper-felled', feat: 'keeper_felled', from: 'keeper-swap', preset: {}, clearAfter: true },
    { id: 'feat-cartographer-felled', feat: 'cartographer_felled', from: 'cartographer-turn', preset: {}, clearAfter: true },
    { id: 'feat-keeper-deep', feat: 'keeper_deep', from: 'keeper-swap', preset: { depth: 10 }, clearAfter: true },
    { id: 'feat-cartographer-deep', feat: 'cartographer_deep', from: 'cartographer-turn', preset: { depth: 15 }, clearAfter: true },
    { id: 'feat-warden-deepest', feat: 'warden_deepest', from: 'warden-felled', preset: { depth: 20, holdLinks: 7 }, clearAfter: false },
    { id: 'feat-keeper-pinned', feat: 'keeper_pinned', from: 'keeper-pin', preset: {}, clearAfter: false },
    { id: 'feat-warden-dealt-again', feat: 'warden_dealt_again', from: 'warden-deals-again', preset: {}, clearAfter: false },
    { id: 'feat-learned', feat: 'learned', from: 'learned-rule', preset: {}, clearAfter: false },
    { id: 'feat-sleeper-woken', feat: 'sleeper_woken', from: 'sleeper-wakes', preset: {}, clearAfter: false },
    { id: 'feat-spiral-two-rings', feat: 'spiral_two_rings', from: 'spiral-ring', preset: { spiralRingsSealedThisFloor: 1 }, clearAfter: false },
    { id: 'feat-carve-through-hold', feat: 'carve_through_hold', from: 'carve-through-hold', preset: {}, clearAfter: false },
    { id: 'feat-vault-saved', feat: 'vault_saved', from: 'misers-vault', preset: {}, clearAfter: false },
    { id: 'feat-raging-blueprint', feat: 'raging_blueprint', from: 'boss-raging-blueprint', preset: {}, clearAfter: false },
    { id: 'feat-first-reprise', feat: 'first_reprise', from: 'reprise-pays', preset: {}, clearAfter: false },
    { id: 'feat-wanderer-steps', feat: 'wanderer_steps', from: 'wanderers-step', preset: { wandererStepsThisFloor: 2 }, clearAfter: false },
    { id: 'feat-colossus-felled', feat: 'colossus_felled', from: 'colossus', preset: {}, clearAfter: false },
    { id: 'feat-hourglass-three', feat: 'hourglass_three', from: 'hourglass', preset: { hourglassesCaughtThisRun: 2 }, clearAfter: false },
    { id: 'feat-realm-peak', feat: 'realm_peak', from: 'realm-whiteout', preset: {}, clearAfter: false },
    { id: 'feat-confluence', feat: 'confluence', from: 'realm-confluence', preset: {}, clearAfter: false },
    { id: 'feat-endless-floor', feat: 'endless_floor', from: 'endless-rent-paid', preset: {}, clearAfter: true }
];

const featRoom = ({ id, feat, from, preset, clearAfter }: (typeof FEAT_ROOM_PLAN)[number]): TestHallRoom => {
    const base = BASE_TEST_HALL_ROOMS.find((hallRoom) => hallRoom.id === from)!;
    const definition = FEATS.find((entry) => entry.id === feat)!;
    const earned = (r: RunState) => (earnedFeats(r).includes(feat) ? null : `feat ${feat} not earned (${earnedFeats(r).join(',') || 'none'})`);
    const last = base.script[base.script.length - 1]!;
    // Started one short (a preset), the base room's own counts no longer hold: it has shown the mechanic, and
    // here its steps play as written and only the feat is checked.
    const preset_ = Object.keys(preset).length > 0;
    const steps = preset_ ? base.script.map((line) => ({ ...line, expect: () => null })) : base.script;
    const lastStep = steps[steps.length - 1]!;
    const script: TestHallScriptLine[] = clearAfter
        ? [...steps, { step: { do: 'clear' }, says: `the floor clears, and the feat ${definition.name} is earned`, expect: earned }]
        : [...steps.slice(0, -1), { ...lastStep, says: `${last.says}; the feat ${definition.name} is earned`, expect: (r, b) => lastStep.expect(r, b) ?? earned(r) }];
    return {
        ...base,
        id,
        title: `Feat: ${definition.name}`,
        mechanic: `${definition.condition} ${definition.unlocks}`,
        tryThis: `${base.tryThis} That is the feat ${definition.name}.`,
        build: () => ({ ...base.build(), ...preset }),
        script
    };
};

export const TEST_HALL_ROOMS: readonly TestHallRoom[] = [...BASE_TEST_HALL_ROOMS, ...FEAT_ROOM_PLAN.map(featRoom)];
// ---- Playing a room ---------------------------------------------------------------------------

const halvesOf = (run: RunState, pairKey: string): Tile[] =>
    (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey && t.state === 'hidden');

/** Why the rules refuse to turn this card now, in words for a failing room. */
const flipRefusedBecause = (run: RunState, tileId: string): string => {
    const board = run.board;
    const tile = board?.tiles.find((candidate) => candidate.id === tileId);
    if (!board) return 'there is no board';
    if (!tile) return `there is no card ${tileId}`;
    if (board.flippedTileIds.includes(tileId)) return `${tileId} is already face up`;
    if (tile.state !== 'hidden') return `${tileId} is ${tile.state}, not face down`;
    if ((tile.frost ?? 0) > 0) return `${tileId} is frozen (${tile.frost} turn${tile.frost === 1 ? '' : 's'} of ice)`;
    if (tile.vined === true) return `${tileId} is held by vines`;
    if (board.flippedTileIds.length === 0 && run.stickyBlockIndex !== null && board.tiles[run.stickyBlockIndex]?.id === tileId) return `${tileId} is stuck (sticky fingers)`;
    if (run.status !== 'playing') return `the run is ${run.status}, not waiting for a card`;
    return `the turn has no room for ${tileId} (${board.flippedTileIds.length} card${board.flippedTileIds.length === 1 ? '' : 's'} already up)`;
};

/**
 * Turns the cards one after another, or says which card the rules refused and why. `flipTile`
 * hands back the run it was given whenever it refuses a card; a turn step that went on regardless
 * left one card face up with no try counted (a frozen second card), and its room passed a step
 * it never played.
 */
const flipEach = (run: RunState, tileIds: readonly string[]): { run: RunState; refused: null } | { run: null; refused: string } => {
    // A card a `flip` step already turned this turn is the turn's own first card: the turn goes on from it.
    const alreadyUp = new Set(run.board?.flippedTileIds ?? []);
    let next = run;
    for (const tileId of tileIds) {
        if (alreadyUp.has(tileId)) continue;
        const flipped = flipTile(next, tileId);
        if (flipped === next) return { run: null, refused: `the rules refused card ${tileId}: ${flipRefusedBecause(next, tileId)}` };
        next = flipped;
    }
    if (next === run) return { run: null, refused: `every card it names (${tileIds.join(', ')}) is already face up: there is nothing left to turn` };
    return { run: next, refused: null };
};

/** Flip every card and resolve the turn, or `null` when any flip is refused: a turn is played whole or not at all. */
const playWholeTurn = (run: RunState, tileIds: readonly string[]): RunState | null => {
    const flipped = flipEach(run, tileIds).run;
    return flipped ? resolveBoardTurn(flipped) : null;
};

/** The cards a turn-shaped step turns, in order, or `null` for a step that is not a plain turn. */
const turnStepCards = (run: RunState, step: TestHallStep): readonly string[] | null => {
    switch (step.do) {
        case 'miss':
        case 'turn':
            return [step.a, step.b];
        case 'gambit':
            return [step.a, step.b, step.third];
        case 'match': {
            const [first, second] = halvesOf(run, step.pairKey);
            return first && second ? [first.id, second.id] : null;
        }
        case 'wild': {
            const joker = (run.board?.tiles ?? []).find((t) => t.pairKey === WILD_PAIR_KEY && t.state === 'hidden');
            return joker ? [joker.id, step.tileId] : null;
        }
        default:
            return null;
    }
};

/**
 * Why a step cannot be played, when it is a turn whose cards the rules refuse - `null` when the step
 * is not a turn or its cards all turn. The walk and the game lab name the card and the reason.
 */
export const testHallStepRefusal = (run: RunState, step: TestHallStep): string | null => {
    const cards = turnStepCards(run, step);
    return cards ? flipEach(run, cards).refused : null;
};

/**
 * One step through the game's own functions, or `null` when the step cannot be played at all - a
 * pair already gone, a bomb with nothing to aim at. A step that silently did nothing would let a
 * room pass on a script it never played, which is how the first version of "five in a row" passed
 * four matches and one no-op.
 */
export const playTestHallStep = (run: RunState, step: TestHallStep): RunState | null => {
    switch (step.do) {
        case 'greet': {
            const greeted = greetFloorCurio(run);
            return greeted === run ? null : greeted;
        }
        // A turn is played whole or not at all: a card the rules refuse (frozen, vined) fails the step.
        case 'match':
        case 'miss':
        case 'turn':
        case 'gambit':
        case 'wild': {
            const cards = turnStepCards(run, step);
            return cards ? playWholeTurn(run, cards) : null;
        }
        case 'flurry': {
            const held = flurryPress(run, step.a);
            if (held === run) return null;
            return flurryPress(held, step.b);
        }
        case 'three-out-of-order': {
            const key = run.board?.tripleKeys?.[0];
            const three = inSequenceOrder(run.board?.tiles.filter((tile) => tile.pairKey === key && tile.state === 'hidden') ?? []);
            if (three.length !== 3 || three[0]!.seq !== 1) return null;
            const two = flipTile(flipTile(run, three[1]!.id), three[0]!.id);
            // Out of order waits for nothing: the turn resolves at two.
            if (two.status !== 'resolving' || pendingTripleKey(two.board) != null) return null;
            return resolveBoardTurn(two);
        }
        case 'three': {
            const key = run.board?.tripleKeys?.[0];
            // On Sequences they are turned one, two, three (`inSequenceOrder`); on Triples as dealt.
            const three = inSequenceOrder(run.board?.tiles.filter((tile) => tile.pairKey === key && tile.state === 'hidden') ?? []);
            if (three.length !== 3) return null;
            const two = flipTile(flipTile(run, three[0]!.id), three[1]!.id);
            // Two of a three must wait face up for the third: a turn that resolved at two is not the rule.
            if (two.status !== 'playing' || pendingTripleKey(two.board) !== key) return null;
            const other = run.board!.tiles.find((tile) => tile.pairKey !== key && tile.state === 'hidden');
            const third = step.miss ? other : three[2];
            return third ? playWholeTurn(two, [third.id]) : null;
        }
        case 'flip':
            return flipTile(run, step.tileId);
        case 'bomb': {
            const target = bombTargetTileId(run);
            return target ? applyBomb(run, target) : null;
        }
        case 'sweep': {
            const swept = applySweep(run, step.trait);
            return swept === run ? null : swept;
        }
        case 'sweep-refused':
            return sweepBlocked(run, step.trait) !== null && applySweep(run, step.trait) === run ? run : null;
        case 'inscribe': {
            const inscribed = applyInscribe(run, step.tileId, step.trait);
            return inscribed === run ? null : inscribed;
        }
        case 'inscribe-refused':
            return inscribeBlocked(run, step.tileId, step.trait) !== null && applyInscribe(run, step.tileId, step.trait) === run ? run : null;
        case 'stillBell':
            return applyStillBell(run)?.run ?? null;
        case 'cashIn':
            return canCashIn(run) ? cashInCombo(run) : null;
        case 'takePurse':
            return takeMisersPurse(run);
        case 'stormGlass':
            return applyStormGlass(run)?.run ?? null;
        case 'crucible': {
            const target = crucibleTargetTileId(run);
            return target ? applyCrucible(run, target)?.run ?? null : null;
        }
        case 'meteor': {
            if (!canAimMeteor(run)) return null;
            const struck = callMeteor(run, step.tileId);
            return struck === run ? null : struck;
        }
        case 'peek':
            return applyPeek(run, step.tileId);
        case 'shuffle':
            return applyShuffle(run);
        case 'swap':
            return applyTileSwap(run, step.a, step.b);
        case 'rowShuffle':
            return applyRegionShuffle(run, step.row);
        case 'undo':
            return cancelResolvingWithUndo(run);
        case 'flash':
            return applyFlashPair(run);
        case 'matchAnchor':
            return run.nBackAnchorPairKey ? playTestHallStep(run, { do: 'match', pairKey: run.nBackAnchorPairKey }) : null;
        case 'matchOther': {
            const other = (run.board?.tiles ?? []).find(
                (t) => t.state === 'hidden' && t.pairKey !== run.nBackAnchorPairKey && halvesOf(run, t.pairKey).length === 2
                    && (!run.nBackAnchorPairKey || t.suit !== run.board?.tiles.find(a => a.pairKey === run.nBackAnchorPairKey)?.suit)
            );
            return other ? playTestHallStep(run, { do: 'match', pairKey: other.pairKey }) : null;
        }
        case 'missAny': {
            // Turnable cards only: a frozen or vined card refuses the flip, which would leave a half turn.
            const hidden = (run.board?.tiles ?? []).filter((t) => t.state === 'hidden' && t.pairKey !== WILD_PAIR_KEY && !isTileFlipBlocked(t));
            const first = hidden[0];
            const second = hidden.find((t) => first && t.pairKey !== first.pairKey);
            if (!first || !second) return null;
            const next = resolveBoardTurn(flipTile(flipTile(run, first.id), second.id));
            return next.stats.tries > run.stats.tries ? next : null;
        }
        case 'pin':
            return togglePinnedTile(run, step.tileId);
        case 'ignite': {
            const next = igniteZone(run);
            return next === run ? null : next;
        }
        case 'zoneFlip': {
            const next = zoneFlipTile(run, step.tileId);
            return next === run ? null : next;
        }
        case 'zoneResolve': {
            const next = resolveZone(run);
            return next === run ? null : next;
        }
        case 'buy':
            return buyStoreItem(run, step.item);
        case 'reroll':
            return rerollStopShelf(run);
        case 'sell':
            return sellRelic(run, step.relic);
        case 'set-aside': {
            const id = stopShelfRelics(run).find((relic) => canSetAsideRelic(relic) && !(run.relics ?? []).includes(relic));
            return id ? setAsideRelic(run, id) : null;
        }
        case 'evolve':
            return applyEvolution(run, step.recipe);
        case 'fuse':
            return applyFusion(run, step.fusion);
        case 'buy-shelf-relic': {
            const relics = storeOffer(run).filter((row) => row.kind === 'relic' && row.blocked === null);
            const pick = relics.find((row) => isSnowballRelicId(row.id)) ?? relics[0];
            return pick ? buyStoreItem(run, pick.id) : null;
        }
        case 'clear': {
            // Real pairs only: a joker left standing is the Wild run's to carry, not a pair to clear.
            let next = run;
            for (let guard = 0; guard < 64 && next.status === 'playing'; guard += 1) {
                // A frozen or vined card cannot be turned yet: clear the pairs that can be.
                const tiles = next.board?.tiles ?? [];
                const pairKey = tiles.find(
                    (t) =>
                        t.state === 'hidden' &&
                        t.pairKey !== WILD_PAIR_KEY &&
                        tiles.filter((other) => other.pairKey === t.pairKey && other.state === 'hidden').every((half) => !isTileFlipBlocked(half))
                )?.pairKey;
                if (!pairKey) break;
                next = playTestHallStep(next, { do: 'match', pairKey }) ?? next;
            }
            return next;
        }
        case 'hold':
            return canStartHold(run) ? startHold(run) : null;
        case 'release':
            return releaseHold(run)?.run ?? null;
        case 'carve':
            return canCarve(run) ? carve(run, step.direction) : null;
        case 'reprise':
            return canReprise(run) ? reprise(run, applyMissBudget) : null;
        case 'advance':
            return run.status === 'levelComplete' ? advanceToNextLevel(run) : null;
        case 'travel': {
            const next = chooseRealmDoor(run, step.door);
            return next === run ? null : next;
        }
        case 'matchBurning': {
            const tiles = run.board?.tiles ?? [];
            const burning = tiles.find(t => t.state === 'hidden' && t.fuse != null && !isTileFlipBlocked(t)
                && tiles.some(partner => partner.id !== t.id && partner.pairKey === t.pairKey && partner.state === 'hidden' && !isTileFlipBlocked(partner)));
            return burning ? playTestHallStep(run, { do: 'match', pairKey: burning.pairKey }) : null;
        }
        case 'study':
            return run.status === 'memorize' ? finishMemorizePhase(run) : null;
    }
};

export interface TestHallRoomReport {
    readonly id: TestHallRoomId;
    readonly failures: readonly string[];
}

/**
 * Seeds every room is walked at again (2026-10-08, the owner: "make sure we check every mechanic at
 * least 2 times ... maybe introduce seeding"). A room's layout is authored, but the run seed drives
 * every draw the rules make on it: where weather lands, which cards a shuffle moves, what a thief
 * takes. A room that passes only at its own seed is showing luck, not a rule.
 */
export const TEST_HALL_RESEEDS: readonly number[] = [7_331, 424_242];

/** Every walk the hall makes: each room at its own seed, and again at each reseed unless pinned. */
export const testHallWalks = (): ReadonlyArray<{ readonly room: TestHallRoom; readonly runSeed: number | null }> =>
    TEST_HALL_ROOMS.flatMap((hallRoom) => [
        { room: hallRoom, runSeed: null },
        ...(hallRoom.seedPinned ? [] : TEST_HALL_RESEEDS.map((runSeed) => ({ room: hallRoom, runSeed })))
    ]);

/** A mechanic must be checked by at least this many walks of the hall. */
export const MIN_TEST_HALL_CHECKS = 2;

/**
 * Graph mechanics no room can stand in, with where they are checked instead: they act before a
 * board exists or after a run ends, and the hall's rooms start on a board.
 */
export const TEST_HALL_CHECKED_ELSEWHERE: Readonly<Record<string, string>> = {
    'progression.run_setup': 'Run setup happens before any board: the soak plays whole runs from it at every setup, and the playtest starts runs from the main menu.',
    'persistence.run_summary': 'The run summary is written when a run ends: the soak finishes runs to it, and the playtest reads it on the results screen.',
    'board.dread_composition': 'The Dread buys from Awake, past floor 20 in most runs: the soak checks every descent against its purchase, and the unit tests walk the table.',
    'progression.depths': 'A Depth is chosen before any board: the soak plays every rung with --depths, and the unit tests walk each rung against the constant it names.',
    'simulation.gameplay_replay': 'Replay re-runs a recorded journal: the endless sim verifies a replay on every floor it plays, at every seed it tops up.',
    'simulation.build_evaluation': 'Build evaluation scores whole runs, not a board: the balance simulation and the seed sweep gate drive it over many seeds.'
};

/** How many walks check each interaction-graph mechanic. */
export const testHallChecksByMechanic = (): ReadonlyMap<string, number> => {
    const checks = new Map<string, number>();
    for (const { room: hallRoom } of testHallWalks()) {
        for (const id of hallRoom.graphMechanicIds) checks.set(id, (checks.get(id) ?? 0) + 1);
    }
    return checks;
};

export const walkTestHallRoom = (hallRoom: TestHallRoom, runSeed: number | null = null): TestHallRoomReport => {
    const failures: string[] = [];
    const built = hallRoom.build();
    let run = runSeed == null ? built : { ...built, runSeed };
    hallRoom.script.forEach((line, index) => {
        const before = run;
        const next = playTestHallStep(run, line.step);
        if (next === null) {
            const refused = testHallStepRefusal(run, line.step);
            failures.push(`step ${index + 1} (${line.says}): could not be played${refused ? ` (${refused})` : ''} - ${JSON.stringify(line.step)}`);
            return;
        }
        run = next;
        const problem = line.expect(run, before);
        if (problem) failures.push(`step ${index + 1} (${line.says}): ${problem}`);
    });
    return { id: hallRoom.id, failures };
};

export const testHallRoom = (id: TestHallRoomId): TestHallRoom => TEST_HALL_ROOMS.find((candidate) => candidate.id === id)!;
