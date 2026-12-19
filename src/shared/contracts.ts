/**
 * Cross-cutting types and constants for save payloads, runs, and UI contracts.
 *
 * **Breaking changes:** run `yarn typecheck` (or `yarn verify`), grep for renamed exports under `docs/`, extend
 * `normalizeSaveData` + `save-data.test.ts` fixtures when save shape changes, and check the PR checklist
 * (`.github/pull_request_template.md`). See docs/refinement-tasks REF-066. For optional payloads, consider aligning
 * with TypeScript `exactOptionalPropertyTypes` when feasible.
 */
import type { BoardFold } from './board-fold-rules';
import type { KeyBindings } from './key-bindings';
import type { ElementalPouch, ElementalStoreId } from './elemental-loot-rules';
import type { StartingKitId } from './starting-kit-rules';
import type { CosmeticId } from './cosmetic-ids';
import type { PlaytestFloorAnswer, PlaytestModePersisted, PlaytestPredictionPersisted, PlaytestRunAnswers } from './playtest-answers';

/** 10 (2026-10-20, DGE-031): `playerStats.descent` and the `descent:endless` unlock, the deep-game pack's one migration. */
export const SAVE_SCHEMA_VERSION = 10;

/** One deposit in the miss bank (`miss-bank.ts`): how many misses, and the floor they were earned on. */
export interface MissBankGrant {
    floor: number;
    misses: number;
}
/** Bump when generation or player-visible gameplay rules change. 65: Wild runs follow the floor schedule, chaos set on top. 70: the Wanderers are dealt from floor 13 (`wanderer-rules.ts`). 71: the Fold (`board-fold-rules.ts`). 72: Layers (`board-layers-rules.ts`). 73: the miss bank grows with the floor (`miss-bank.ts`). 74: Layers off the restless hall (`board-layers-rules.ts`). 75: doors before act bosses, rewards by the door (`boss-reward-rules.ts`). 76: four relic slots (`run-relic-rules.ts`). 77: a ranked Tallow Candle and relic evolutions (`relic-evolution-rules.ts`). 78: the complete Warden (`warden-rules.ts`). 79: Carve (`carve-rules.ts`). 80: Masks (`mask-rules.ts`). 81: the Keeper of Halls (`keeper-rules.ts`). 82: the Cartographer (`cartographer-rules.ts`). 83: Reprise (`reprise-rules.ts`). 84: Sleepers (`sleeper-rules.ts`). 85: the Spiral (`spiral-rules.ts`). 86: the dungeon learns you (`learned-rule-rules.ts`). 87: the Dread spends on the families (`dread-composition-rules.ts`) and the Fold's rooms keep their weather (`realm-weather-rules.ts`). 88: a meteor on a Fold floor keeps to its room (`meteor-rules.ts`). 89: Hold, Carve and Reprise climb the Gate (`verb-staircase-rules.ts`). 90: a run's own Gate, its rooms' order and its omen (`run-signature-rules.ts`). 91: a Hold release always breaks (`hold-rules.ts`). 92: the Gate's omens grow with the runs played (`run-signature-rules.ts`). 93: the Descent is forty floors (`descent-length-rules.ts`). 94: match rules, Opposites first (`match-rule-rules.ts`). 95: Element pairs (`match-rule-rules.ts`). 96: Triples (`match-rule-rules.ts`). 97: Sequences (`match-rule-rules.ts`). 98: rule floors grow with depth (`match-rule-rules.ts`). 99: the Flurry (`flurry-rules.ts`). 100: the stop is yours again, and relics that grow (`snowball-relic-rules.ts`). 105: the crawl (rules 104) is retired; a turn is flip-two again. 106: the combo pays, the match at the ladder's multiplier and gold at its rungs (`combo-pay-rules.ts`). 107: a Colossus hit at Fever lands twice (`combo-pay-rules.ts`). 108: the Turncoat is no longer dealt (`odd-card-rules.ts`). 109: relics that decide the run (`relic-decide-rules.ts`). 110: the relic rework, every relic a trade-off that pays within two floors (`relic-rework-rules.ts`). 111: gold is scarce again, the combo the purse and interest the stop's rule (`scarce-gold-rules.ts`). 112: relics on a streak, the Tide Heart, Frenzy Dial and Tallow Candle recast and the Gambler's Purse on the shelf (`relic-streak-rules.ts`). 113: every stop a real choice, a rarity shelf with a relic that works with the build, reroll, sell and set one aside (`stop-choice-rules.ts`). 114: the relic pool rewrite, eighteen relics reserved and shelved once ready, the Cinder and Bone Hearts reworked once ready (`relic-pool-rules.ts`). 115: the trait charges, Sweep and Inscription bought at the stop and spent on the board (`trait-charge-rules.ts`). 116: one upgrade path, a ranked relic's rank is the rarity it was found at on the shelf and no rank is bought (`rarity-rank-rules.ts`). 117: the wayfinding relics, the Compass Needle and the Scout's Cord, built behind their own gate (`relic-pool-wayfinding.ts`). 118: the Compass Needle stands aside on a Zone's replayed turns, and the rule-bending relics of rules 118 (`relic-pool-wayfinding.ts`). 119: the kindling relics, the Bellows, the Fuse Cord and the Powder Keg, built behind their own gate (`relic-pool-kindling.ts`). 120: the workshop relics, the Jeweler's Loupe, the Gravedigger's Spade and the Almanac, built behind their own gate (`relic-pool-workshop.ts`). 122: a Sleeper wakes free of the realm's holds (`sleeper-rules.ts`); 121 was never a shipped number (the loom relics were built as 121 on their own branch). 123: the loom relics, the Kinship Knot, the Pendulum and the Surveyor's Chain, uncommon, built behind their own gate, with the Pendulum on the shelf (`relic-pool-loom.ts`). 124: a Sleeper the magpie takes back leaves the sleeping list (`sleeper-rules.ts`). 125: the Kinship Knot and the Surveyor's Chain redesigned behind their own gate, a miss back for two matches in a row of one element and lights on cards not turned since the study; both measured and held back (`relic-pool-loom.ts`). 126: the harvest relics, the Scythe, the Sickle and the Gleaner's Basket, uncommon, built behind their own gate, with the Scythe on the shelf (`relic-pool-harvest.ts`). 127: the forge relics, the Flint, the Anvil and the Quench Tongs, uncommon, built behind their own gate (`relic-pool-forge.ts`).*/
export const GAME_RULES_VERSION = 127;
/** Hard cap on life total during a run; HUD renders this many heart slots (PLAY-004 — honest max, not mock’s three). */
export const MATCH_DELAY_MS = 850;
export const FEATURED_OBJECTIVE_STREAK_BONUS_PER_STEP = 10;
export const FEATURED_OBJECTIVE_STREAK_BONUS_MAX = 50;
export const FEATURED_OBJECTIVE_STREAK_MISS_DECAY = 2;
/** Minimum value for Settings -> Gameplay -> Resolve Delay and resolve-animation timing. */
export const RESOLVE_DELAY_MULTIPLIER_MIN = 0.5;
export const DEBUG_REVEAL_MS = 1500;
export const MEMORIZE_BASE_MS = 1300;
export const MEMORIZE_STEP_MS = 50;
export const MEMORIZE_MIN_MS = 600;
/**
 * Memorize budget per revealed tile. The window scales with the board (per-tile budget × tile
 * count) and the difficulty curve lives in the per-tile budget, so a 42-tile floor is never
 * handed the same 850ms a 10-tile floor gets. Floor 1 (4 tiles) stays at MEMORIZE_BASE_MS.
 */
export const MEMORIZE_PER_TILE_BASE_MS = 325;
export const MEMORIZE_PER_TILE_STEP_MS = 12;
export const MEMORIZE_PER_TILE_MIN_MS = 110;
export const MEMORIZE_MAX_MS = 6000;
/** Memorize time drops by MEMORIZE_STEP_MS once per this many levels (so pairs and timer do not spike together every floor). */
export const MEMORIZE_DECAY_EVERY_N_LEVELS = 2;
export const INITIAL_SHUFFLE_CHARGES = 1;
export const INITIAL_REGION_SHUFFLE_CHARGES = 1;
export const MAX_PINNED_TILES = 3;
export const RECALL_FOCUS_MAX = 3;
export const INITIAL_RECALL_FOCUS = 1;
export const RECALL_FOCUS_MATCH_SCORE = 8;
export const RECALL_CLUE_MATCH_SCORE = 12;

/** Bonus score when the floor is cleared without shuffle or destroy (per-floor). */
/** Rules v16 higher-tension rebalance: optional objectives pay harder, but missed streaks decay faster. */
export const SCHOLAR_STYLE_FLOOR_BONUS_SCORE = 50;
/** GP-O02: match cursed pair last among real pairs. */
export const CURSED_LAST_BONUS_SCORE = 65;
/** GP-O03: clear within flip par (match resolutions). */
export const FLIP_PAR_BONUS_SCORE = 45;
/** `shifting_spotlight`: extra score when the current bounty pair is matched. */
export const SHIFTING_BOUNTY_MATCH_BONUS = 30;
/** `shifting_spotlight`: subtracted from match score when the current ward pair is matched (floored at 0 with base match). */
export const SHIFTING_WARD_MATCH_PENALTY = 22;
export const BOSS_FLOOR_SCORE_MULTIPLIER = 1.25;

export type DisplayMode = 'windowed' | 'fullscreen';
export type TileState = 'hidden' | 'flipped' | 'matched' | 'removed';
/**
 * The suit painted on a tile's back. Both tiles of a pair share it, and it is the one thing about
 * a face-down tile the player is allowed to know — the map a chain is planned against.
 */
export type TileSuit = 'ember' | 'tide' | 'moss' | 'bone';
export type Rating = 'S++' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
/**
 * How a run ended (thesis §42.2). There are no lives: a run ends when the player stops, when a
 * floor is not cleared within its turn ceiling, when a contract's mismatch limit is passed, or
 * when a shared game's last floor is done. Null while the run is alive.
 */
/*
 * `turn_ceiling` is kept for summaries written while the ceiling existed (Gen 183 to 2026-09-23);
 * a run ends that way no more; `slain` is kept the same way for the crawl's runs (rules 104). `miss_budget` is the miss bank (`miss-bank.ts`) running dry.
 */
export type RunEndReason = 'turn_ceiling' | 'miss_budget' | 'quit' | 'contract' | 'pass_and_play_final_floor' | 'warden_cleared' | 'rent_unpaid' | 'slain';
/**
 * The realms (`realm-rules.ts`): the environment a floor is played in. Each has weather that
 * changes the board while it is played, on a clock the player winds, and the player picks the next
 * one at every floor clear (the travel doors). Listed so a test can walk them.
 */
export const REALM_IDS = ['frost', 'ember', 'tide', 'storm', 'grove'] as const;
export type RealmId = (typeof REALM_IDS)[number];
/** How hard a travel door's weather blows: sooner weather pays more gold at the clear. */
export type RealmSeverity = 'calm' | 'wild' | 'raging';
/** The dungeon learns you (`learned-rule-rules.ts`): the table's rules, and the one a floor is told. */
export type LearnedRuleId = 'masked_suit' | 'wandering_suit' | 'sleeping_suit';
export interface LearnedRule {
    id: LearnedRuleId;
    suit: TileSuit;
}
/** Sleepers (`sleeper-rules.ts`): a pair asleep, and the turn it wakes. */
export interface SleepingPair {
    pairKey: string;
    wakeTurn: number;
}
/** Reprise (`reprise-rules.ts`): what one turn of the floor paid, kept for a Reprise. */
export interface RepriseTurn {
    matched: boolean;
    score: number;
}
/** Carve (`carve-rules.ts`): the way the next pop walks first. */
export type CarveDirection = 'up' | 'right' | 'down' | 'left';
/** One door on the travel screen: where the next floor is, and how hard its weather blows. */
/** What an act boss gave at its clear (`boss-reward-rules.ts`): by the severity it was met at. */
export type BossReward = { kind: 'clear' } | { kind: 'gold'; gold: number } | { kind: 'blueprint'; blueprint: string };

export interface RealmDoor {
    realmId: RealmId;
    severity: RealmSeverity;
    /** A confluence door: a second realm whose weather alternates with the first. Pays double. */
    confluence?: RealmId;
}
/** The last thing a realm did to the board, for the HUD to name. Keyed so it is said once. */
export interface RealmEvent {
    key: string;
    /** The local ground left by a cast, also used by its visible and spoken feedback. */
    ground?: { cells: number; reaction: string | null; detail: string };
    kind:
        | 'blizzard'
        | 'frostbite'
        | 'wildfire'
        | 'burnout'
        | 'doused'
        | 'current'
        | 'lightning'
        | 'overgrowth'
        | 'harvest'
        | 'thaw'
        | 'reaction'
        // Every third weather of a floor is the realm's peak (`realm-weather-rules.ts`).
        | 'whiteout'
        | 'firestorm'
        | 'springtide'
        | 'thunderclap'
        | 'bloom'
        // A raging realm strikes back at a miss (`resolveRealmBacklash`): ember, tide, storm, grove.
        | 'scald'
        | 'undertow'
        | 'static'
        | 'snare'
        // A matched suit group casts its element (`element-group-rules.ts`): Fire, Water, Frost, Grove.
        | 'scorch'
        | 'wash'
        | 'freeze'
        | 'entangle'
        // Elemental alchemy (`element-alchemy-rules.ts`): a card drank its own element, put out the one it
        // beats, or was matched empowered and paid for it.
        | 'empowered'
        | 'neutralized'
        | 'released'
        // Two elements met on a primed streak (`element-resonance-rules.ts`): Steam, Blaze, Thaw,
        // Freeze-over, Flood, Frostbloom.
        | 'steam'
        | 'blaze'
        | 'melt'
        | 'freezeover'
        | 'flood'
        | 'frostbloom';
    /** The cards it touched, for the board to flash. */
    tileIds: string[];
    /** A reaction's name ("Thaw", "Steam"), and the realms it turned between. */
    reaction?: string;
    /** An elemental reaction's potency (`element-resonance-rules.ts`). */
    potency?: number;
    from?: RealmId;
    to?: RealmId;
    /** What turned the realm: the sway of the player's matches tipping it (`realm-sway-rules.ts`). */
    cause?: 'sway';
    /** Gold it paid (positive) or burned (negative). */
    gold?: number;
}
/** A relic bought in the store (`run-relic-rules.ts`). */
export type RelicId = 'deep_pockets' | 'gilded_chain' | 'long_look' | 'tallow_candle' | 'misers_purse'
    // The relics that grow (`snowball-relic-rules.ts`, rules 100).
    | 'cinder_heart' | 'tide_heart' | 'moss_heart' | 'bone_heart' | 'minted_halo' | 'frenzy_dial' | 'glass_crown' | 'interest_coin'
    // Relics that decide the run (`relic-decide-rules.ts`, rules 109).
    | 'second_wind'
    // Relics on a streak (`relic-streak-rules.ts`, rules 112).
    | 'gamblers_purse'
    // The relic pool rewrite (`relic-pool-rules.ts`, rules 114, ST-4): reserved here, shelved only once ready.
    // Trait relics (`relic-pool-trait.ts`).
    | 'heavy_mallet' | 'lead_apron' | 'conduit_lens' | 'conduit_coil' | 'stasis_anchor' | 'stasis_seal' | 'echo_bell' | 'echo_drum'
    // Information and position (`relic-pool-board.ts`, with the Cinder and Bone Hearts' reworks).
    | 'chalk_mark' | 'whisper_coin' | 'spyglass' | 'cartographers_pin' | 'cornerstone' | 'keystone'
    // Risk, recovery and greed (`relic-pool-risk.ts`).
    | 'hot_streak' | 'blood_price' | 'mend_thread' | 'clean_sweep'
    // Wayfinding (`relic-pool-wayfinding.ts`, rules 117): reserved here, shelved only once ready.
    | 'compass_needle' | 'scouts_cord'
    // Wayfinding, rules 118 (`relic-pool-wayfinding.ts`): reserved here, shelved only once ready.
    | 'plumb_line' | 'masons_square' | 'lodestone'
    // Kindling, rules 119 (`relic-pool-kindling.ts`): reserved here, shelved only once ready.
    | 'bellows' | 'fuse_cord' | 'powder_keg'
    // Workshop, rules 120 (`relic-pool-workshop.ts`): reserved here, shelved only once ready.
    | 'jewelers_loupe' | 'gravediggers_spade' | 'almanac'
    // Loom, rules 123 (built as 121; `relic-pool-loom.ts`): reserved here, shelved only once ready.
    | 'kinship_knot' | 'pendulum' | 'surveyors_chain'
    // Harvest, rules 126 (`relic-pool-harvest.ts`): reserved here, shelved only once ready.
    | 'scythe' | 'sickle' | 'gleaners_basket'
    // Forge, rules 127 (`relic-pool-forge.ts`): reserved here, shelved only once ready.
    | 'flint' | 'anvil' | 'quench_tongs';
/**
 * One relic firing (`relic-trigger-log.ts`, rules 109): the rule the board shows working, sized by `amount`.
 * `effect` says what it changed: a life given back, a miss that cost nothing, cards shown or lit, gold, score, or (rules 112, a gamble) a life it cost.
 * Rules 114 (`relic-pool-trait.ts`): `links` added to the combo by one match, `combo` a combo of `amount` links kept through a miss.
 */
export interface RelicTrigger {
    /** Rising through the run, so a reader shows each trigger once. */
    readonly seq: number;
    readonly id: RelicId;
    readonly floor: number;
    readonly effect: 'life' | 'free_miss' | 'reveal' | 'light' | 'cap' | 'time' | 'gold' | 'score' | 'loss' | 'links' | 'combo' | 'pop';
    readonly amount: number;
    /** The cards it acted on, when it acted on cards. */
    readonly tileIds?: readonly string[];
}
/**
 * How often one relic fired on one floor of a run, and how much it did in all (`relic-trigger-log.ts`). The trigger
 * log is a feed of the last twelve; this is the run's whole count, kept so a playtest can read each floor afterwards.
 */
export interface RelicTriggerTotal {
    readonly floor: number;
    readonly id: RelicId;
    readonly times: number;
    readonly amount: number;
}
/** A fusion of two relics that grow (`snowball-relic-rules.ts`, rules 102). */
export type FusionId = 'twin_hearts' | 'gilded_heart' | 'storm_crown' | 'compound_coin';
export type FeaturedObjectiveId = 'scholar_style' | 'cursed_last' | 'flip_par' | 'amplified_reaction' | 'calm_reaction';
/**
 * Every screen the app can be showing, as a value.
 *
 * It is a list rather than a bare union because three places wanted to walk it and each kept its
 * own copy: `navigationModel`'s `NavigationSurface`, `scripts/e2e-surface-coverage.ts`, and the
 * controller census in `e2e/controller-navigation.spec.ts`. A hand-copied list is a list that
 * stops matching - and the thing those copies are for is proving nothing was forgotten.
 */
export const VIEW_STATES = [
    'boot',
    'menu',
    'settings',
    'playing',
    'gameOver',
    'modeSelect',
    'collection',
    'profile',
    'inventory',
    'codex'
] as const;

export type ViewState = (typeof VIEW_STATES)[number];

/** Where sub-screens (mode select, collection, profile, inventory, codex) return on Back. */
export type SubscreenReturnView = Exclude<ViewState, 'boot' | 'settings'>;

/**
 * One mode.
 *
 * The game had five: `endless`, `daily`, `puzzle`, `gauntlet` and `meditation`. Four of them were
 * variants of a loop that is not finished, and shipping four variants of an unfinished thing is
 * shipping four unfinished things - it quadruples the surface every change has to be checked
 * against while the loop itself is still being built. The gauntlet's clock outlived the mode for a
 * while as a setup-sheet option; the thesis says no timer, so that went too.
 *
 * `daily` in particular is a good, cheap feature and it is coming back once the loop is finished:
 * see `docs/THESIS_THE_ADDICTIVE_LOOP.md` Appendix C.7, which states the precondition rather than
 * leaving it to be re-argued.
 */
export type GameMode = 'endless';


export const MUTATOR_IDS = [
    'sticky_fingers',
    'restless_floor',
    'short_memorize',
    'wide_recall',
    'silhouette_twist',
    'n_back_anchor',
    'distraction_channel',
    'findables_floor',
    'shifting_spotlight',
    'magpie_thief',
    'skittish_cards',
    'lantern_light',
    'looking_glass'
] as const;
export type MutatorId = (typeof MUTATOR_IDS)[number];

/**
 * Bonus pickups attached to some pairs during eligible runs/floors.
 *
 * There were four. The ward spark armed a ward against hazard tiles and the scout glint revealed
 * a hidden dungeon card; with no hazard and no dungeon card on any floor (Gen 176) both paid
 * nothing, and a pickup that pays nothing is a stop. Two kinds remain, both paying on the spot.
 */
/** Gen 184: one kind. The Shard Spark went with the shard it paid; see docs/REMOVED_LIVES.md. */
export type FindableKind = 'score_glint' | 'meteor_shard' | 'curio';

/** Flat score added on top of normal match score when a findable pair is matched. */
export const FINDABLE_MATCH_SCORE: Record<FindableKind, number> = {
    score_glint: 25,
    meteor_shard: 0,
    curio: 0
};
/** Relative spawn weights for current-rules findable kind assignment. */
export const FINDABLE_KIND_SPAWN_WEIGHTS: Record<FindableKind, number> = {
    score_glint: 80,
    meteor_shard: 20,
    // Never drawn by weight: a Curio is a score glint turned over by its own roll (`curio-rules.ts`).
    curio: 0
};

/** Hidden shuffle: full Fisher–Yates vs row-preserving permute. */
export type WeakerShuffleMode = 'full' | 'rows_only';

export interface ContractFlags {
    noShuffle: boolean;
    maxMismatches: number | null;
    /** GP-C01: max pins allowed this run (null = default cap). */
    maxPinsTotalRun?: number | null;
}
export type ResumableRunStatus = 'memorize' | 'playing' | 'resolving';
export type RunStatus = ResumableRunStatus | 'paused' | 'levelComplete' | 'gameOver';

export type AchievementId =
    | 'ACH_FIRST_CLEAR'
    | 'ACH_LEVEL_FIVE'
    | 'ACH_SCORE_THOUSAND'
    | 'ACH_PERFECT_CLEAR'
    | 'ACH_LAST_LIFE'
    | 'ACH_ENDLESS_TEN'
    /*
     * The six above are all reached by playing for a while. These point at the rest of the game:
     * the traits and the cascade a player who only ever flips two tiles at a time will never see.
     */
    | 'ACH_ENDLESS_CYCLE'
    | 'ACH_ENDLESS_TWENTY'
    | 'ACH_SCORE_TEN_THOUSAND'
    | 'ACH_STREAK_TEN'
    | 'ACH_TRAIT_SCHOLAR'
    | 'ACH_NO_POWERS_TEN'
    | 'ACH_FIRST_FEVER'
    | 'ACH_CHUNK_SIX'
    | 'ACH_EXTREME_FEVER'
    | 'ACH_NOTHING_HELD_IT'
    /*
     * Repeat play, graded. Every other achievement here is a lifetime unlock: it cannot tell a
     * player who did something once from one who did it five hundred times, which is exactly what
     * the market survey found across nine comparable products (`docs/MARKET_SURVEY.md` §3). These
     * five are the one curve that answers "where do our players stop".
     */
    | 'ACH_RUNS_FIVE'
    | 'ACH_RUNS_TEN'
    | 'ACH_RUNS_TWENTY_FIVE'
    | 'ACH_RUNS_FIFTY'
    | 'ACH_RUNS_HUNDRED'
    | 'ACH_CHAIN_REACTION'
    /*
     * The reach curve (DGE-028): the act bosses, the Warden, Endless and every fifth Depth, so the
     * store's global stats publish how far players get in the same table as the comparables.
     */
    | 'ACH_REACH_KEEPER'
    | 'ACH_REACH_CARTOGRAPHER'
    | 'ACH_REACH_WARDEN'
    | 'ACH_WARDEN_FELLED'
    | 'ACH_ENDLESS_ENTERED'
    | 'ACH_DEPTH_FIVE'
    | 'ACH_DEPTH_TEN'
    | 'ACH_DEPTH_FIFTEEN'
    | 'ACH_DEPTH_TWENTY'
    /*
     * The variety pass (2026-12-12, `docs/product/ACHIEVEMENTS_VARIETY_2026-12-12.md`): a statement about play for each
     * feature that landed without one - the starting kits, Today's descent, the ban list, a full set of relics, the Pendulum.
     */
    | 'ACH_KIT_KEEPER'
    | 'ACH_KIT_EVERY'
    | 'ACH_DAILY_CLEAR'
    | 'ACH_DAILY_WARDEN'
    | 'ACH_BANNED_WARDEN'
    | 'ACH_FULL_HANDS'
    | 'ACH_RELIC_CHORUS'
    | 'ACH_PENDULUM_FULL'
    /*
     * The mastery pass (2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`): playing well where nothing asked
     * it yet - the three bosses without a miss, a long chain, mutators and a confluence weathered clean, par beaten by far,
     * a whole Zone, a realm gone deep and a rich clear.
     */
    | 'ACH_KEEPER_NO_MISS'
    | 'ACH_CARTOGRAPHER_NO_MISS'
    | 'ACH_WARDEN_NO_MISS'
    | 'ACH_CHAIN_THIRTY'
    | 'ACH_THREE_MUTATORS_NO_MISS'
    | 'ACH_PAR_FIFTEEN_UNDER'
    | 'ACH_ZONE_FOUR_PERFECT'
    | 'ACH_CONFLUENCE_NO_MISS'
    | 'ACH_REALM_DEPTH_TEN'
    | 'ACH_FLOOR_GOLD_HUNDRED';

export interface DebugFlags {
    showDebugTools: boolean;
    allowBoardReveal: boolean;
    disableAchievementsOnDebug: boolean;
}

/** Experimental board framing (Wave G presentation). */
export type BoardPresentationMode = 'standard' | 'spaghetti' | 'breathing';

/**
 * HUD-012: Whether the playing shell uses full-bleed **mobile camera** layout (HUD overlays the board stage).
 * `auto` follows the same compact-touch viewport signal as `GameScreen` / `TileBoard` breakpoints; `always` /
 * `never` are explicit user overrides (Settings → Gameplay → Board).
 */
export type CameraViewportModePreference = 'auto' | 'always' | 'never';

/**
 * WebGL board edge smoothing (PERF-002). `auto` keeps the old motion preference shape:
 * native framebuffer AA unless Reduce Motion explicitly prefers MSAA. `smaa` is retained as
 * a saved setting value, but currently resolves to native framebuffer AA because post-FX is disabled.
 */
export type BoardScreenSpaceAA = 'auto' | 'smaa' | 'msaa' | 'off';

/** PERF-001: bundled caps for board DPR, menu Pixi resolution, and optional board glow tier. */
export type GraphicsQualityPreset = 'low' | 'medium' | 'high';

export interface Settings {
    masterVolume: number;
    musicVolume: number;
    /**
     * The run's music is the day's own composition for this player (`dailyMusic.ts`); off plays the
     * recorded realm loops instead.
     */
    dailyMusicEnabled: boolean;
    sfxVolume: number;
    displayMode: DisplayMode;
    uiScale: number;
    reduceMotion: boolean;
    /**
     * How hard the board shakes on impacts (bombs, meteors, breaks, misses), 0..1. Xbox accessibility
     * guideline 117: shake must be avoidable or adjustable. Reduce Motion still stops it outright.
     */
    screenShakeIntensity: number;
    /** PERF-001: drives board DPR cap and menu Pixi resolution cap. */
    graphicsQuality: GraphicsQualityPreset;
    boardScreenSpaceAA: BoardScreenSpaceAA;
    /**
     * FX-015: optional board-stage glow. Default off in save data. Ignored on `low` quality.
     * On `high` with this on, `GameScreen` adds a light CSS rim under the board.
     */
    boardBloomEnabled: boolean;
    debugFlags: DebugFlags;
    boardPresentation: BoardPresentationMode;
    /** HUD-012: `auto` = breakpoint-derived; see `deriveCameraViewportMode` in `cameraViewportMode.ts`. */
    cameraViewportModePreference: CameraViewportModePreference;
    /** Dim hidden tiles that are not orthogonally adjacent to the lone flipped tile (fallback board / a11y experiment). */
    tileFocusAssist: boolean;
    /** Multiplier for mismatch/match resolve delay (playing phase). */
    resolveDelayMultiplier: number;
    weakerShuffleMode: WeakerShuffleMode;
    /** After mismatch, keep tiles face-up slightly longer (Echo feedback). */
    echoFeedbackEnabled: boolean;
    /** Experimental: brief numeric pulse overlay (off by default; respect reduce motion). */
    distractionChannelEnabled: boolean;
    /** Reduce match score multiplier slightly each shuffle this run when enabled. */
    shuffleScoreTaxEnabled: boolean;
    /**
     * While face-up on a committed flip, show Manhattan grid distance to the nearest tile that can complete the pair
     * (helps on larger boards).
     */
    pairProximityHintsEnabled: boolean;
    /**
     * Mark seen cards (2026-12-08): a face-down card that has been face up at least once this floor (turned, peeked,
     * lit or shown by a relic; not the study) wears a small "seen" mark on its back. Off by default; it keeps the run
     * off the global record (pair-distance hints do not: owner, 2026-12-11).
     * Optional so older saves and fixtures read as off.
     */
    seenCardMarksEnabled?: boolean;
    /**
     * Stronger text and rules across the interface (2026-11-13): muted and subtle text at full
     * strength, heavier hairlines and scrims. The card art on the WebGL board is unchanged.
     */
    highContrast?: boolean;
    /**
     * Pixel art (2026-12-19): every realm, the menus' halls, the cards and the board drawn as pixel art in
     * one palette (`src/renderer/pixel/`), with the weather and light live. Missing reads as off.
     */
    pixelArt?: boolean;
    /**
     * Phone taps and controller rumble (2026-11-17); missing reads as on. Reduce Motion still stops
     * them outright; this lets a player keep the motion and drop the buzz.
     */
    vibration?: boolean;
    /** The reading prose (Codex entries, Settings notes) one step up, apart from UI Scale (2026-11-17). */
    largerText?: boolean;
    /**
     * Wait for me on a miss (2026-12-16): while a Gambit or Undo is in hand, a miss waits for the
     * player instead of the timed hold (`RunState.waitOnMiss`). Missing reads as off; a Calm run
     * waits whatever this says.
     */
    waitOnMiss?: boolean;
    /** The keyboard's rebindable actions (`key-bindings.ts`); missing reads as the defaults. */
    keyBindings?: KeyBindings;
}

export interface Tile {
    /** Pair identity badge on very large decks that reuse the original illustrations. */
    edition?: number;
    id: string;
    pairKey: string;
    symbol: string;
    label: string;
    state: TileState;
    /** Visible on the back from the moment the floor opens. Absent only on legacy or authored boards. */
    suit?: TileSuit;
    /** True on a tile a chunk break took off the board, so it can be told apart from a defeated enemy. */
    brokenByChunk?: boolean;
    /** The tier the break that took this tile landed at ('none' for a pop), so the shatter can play a Fever break slower. */
    brokenAtTier?: 'none' | 'clean' | 'sharp' | 'fever';
    /** Which wave of the ripple took this tile: 0 for the match's own region, 1 for what its partners popped, and so on. */
    brokenAtWave?: number;
    /** The meteor impact (`meteorImpact.key`) that took this tile, so it can wait for the rock to land and be thrown from the crater. */
    meteorStruck?: number;
    /** Visual variant index for atomic-pairs styling (optional). */
    atomicVariant?: number;
    /** If set, matching this pair claims a pickup reward on eligible floors. */
    findableKind?: FindableKind;
    /** Optional lightweight pair modifier: adds match rewards or mismatch drawbacks without changing pair identity. */
    tileTraitKind?: TileTraitKind;
    /**
     * The trait charges (`trait-charge-rules.ts`, rules 115): the player wrote this pair's trait with an Inscription, so its
     * back shows it (`player-visible-board.ts`). Never set by a deal.
     */
    inscribed?: boolean;
    /** A Turncoat (`odd-card-rules.ts`): this pair's element turns every turn, and this is what it turns to next. */
    turncoat?: TileSuit;
    /**
     * A Turncoat's element when it was dealt: what it wears face down (`player-visible-board.ts`), so
     * its turning is read off its face, never watched on two backs at once.
     */
    turncoatDealt?: TileSuit;
    /** An Hourglass (`odd-card-rules.ts`): turns of sand left; matched before it runs out, the pair pays a prize. */
    hourglass?: number;
    /** Triples (`match-rule-rules.ts`, rules 96): this card is one of a three. Its back says so, not which picture. */
    three?: boolean;
    /** Sequences (`match-rule-rules.ts`, rules 97): where this card stands in its three's order, shown as pips on its back. */
    seq?: 1 | 2 | 3;
    /** A Wanderer (`wanderer-rules.ts`): every third turn it steps a cell. On its face only (`player-visible-board.ts`). */
    wanderer?: boolean;
    /**
     * The Wanderers' trail: this card was traded into the cell a Wanderer stepped out of, on the last turn
     * (`wanderer-rules.ts`). Something that happened to this card's cell, not its pair, so it shows face down.
     */
    footprint?: boolean | number;
    /** Frost realm: turns this card stays frozen. A frozen card cannot be turned. */
    frost?: number;
    /** Frost realm: a blizzard snowed over this card's back, so its suit cannot be read until it is turned. */
    snowed?: boolean;
    /** Masks (`mask-rules.ts`): the element this card's back shows instead of its own, until it is first turned. */
    mask?: TileSuit;
    /**
     * Opposites (`match-rule-rules.ts`, rules 94): the element this card shows, back and face, for the floor -
     * its true element's opposite. Told, never a lie: the card is its true element to every rule.
     */
    shownSuit?: TileSuit;
    /** Sleepers (`sleeper-rules.ts`): matched off a chain of three, this pair returns four turns later. */
    sleeper?: boolean;
    /** The Spiral (`spiral-rules.ts`): this cell's ring has sealed, and it is off the board for the floor. */
    sealed?: boolean;
    /** Ember realm: turns left on this card's fuse. Match it before it burns out. */
    fuse?: number;
    /** Grove realm: vines hold this card down; it cannot be turned until a match beside it cuts them. */
    vined?: boolean;
    /** Grove realm: the vines on this card have bloomed, and cutting them pays three gold, not one. */
    bloom?: boolean;
    /** Frost cast: remains flippable, anchors against elemental movement/holds; matching banks one calm turn. */
    rime?: boolean;
    /** Grove cast: remains flippable; matching harvests this many gold (one seed, two for a bloom). */
    seeded?: number;
    /**
     * Elemental alchemy (`element-alchemy-rules.ts`): this card's charge, one for every time it drank
     * its own element, without a cap. Matched, the charge joins its element's resonance and pays a gold
     * for every two. `true` is a save from before the charge was counted, and reads as one.
     */
    empowered?: number | true;
}

export type FloorTag = 'normal' | 'breather' | 'boss';
/*
 * Gen 201 turned this from a bare union into a list the code can walk.
 *
 * As a union it could be exhaustively *type*-checked but never exhaustively *tested*: nothing could
 * enumerate the archetypes at runtime, so the floor-coaching table's seven branches were only ever
 * sampled five at a time, and four of them sat for twenty-five generations describing traps, keys
 * and a currency the game had removed. A list makes "every floor" a thing a test can say.
 */
export const FLOOR_ARCHETYPE_IDS = [
    'survey_hall',
    'speed_trial',
    'treasure_gallery',
    'shadow_read',
    'anchor_chain',
    'trap_hall',
    'restless_hall',
    'rush_recall',
    'skittish_hall',
    'lantern_hall',
    'mirror_hall',
    'spotlight_hunt',
    'breather',
    'warden_hall',
    'keeper_hall',
    'cartographer_hall',
    'spiral_hall'
] as const;
export type FloorArchetypeId = (typeof FLOOR_ARCHETYPE_IDS)[number];

/** Committed chemistry receipts. Presentation reads outcomes, never guesses from a recipe. */
export interface ElementReactionImpact {
    eventKey?: string;
    kind: 'steam' | 'blaze' | 'melt' | 'freezeover' | 'flood' | 'frostbloom';
    scope: 'ground' | 'streak';
    potency: number;
    sourceCells: number[];
    changes: { tileId: string; effect: 'doused' | 'revealed' | 'growth-cleared' | 'thawed' | 'ripened' | 'charged' }[];
    gold: number;
    score: number;
    stillTurns: number;
    resonanceGain: number;
}

export interface ElementCastImpact {
    headline?: string;
    reactions?: ElementReactionImpact[];
    key: string;
    suit: TileSuit;
    sourceCells: number[];
    contacts: { tileId: string; cell: number; suit: TileSuit; outcome: 'charged' | 'neutralized' | 'affected' | 'blocked'; attempt?: 'ignited' | 'frozen' | 'entangled'; reason?: string; effect?: 'ignited' | 'frozen' | 'entangled' | 'rimed' | 'seeded' | 'current' | 'cleared'; group: number }[];
    multiplier: number;
    power: number;
    groupPairs: number;
    reaction: string | null;
    detail: string;
}

export interface BoardState {
    /**
     * The floor this board deals as on the shorter Descent (`descent-length-rules.ts`, rules 93): one of the
     * sixty its content was written for. Absent where it is the board's own number.
     */
    descentFloor?: number;
    /** The floor's match rule (`match-rule-rules.ts`, rules 94): what makes a pair here, if not the plain rule. */
    matchRule?: 'opposites' | 'element_pairs' | 'triples' | 'sequences';
    /** Triples (`match-rule-rules.ts`, rules 96): the pair keys dealt as three cards. Every other key is two. */
    tripleKeys?: string[];
    /** The Spiral (`spiral-rules.ts`): the rings sealed so far, outside in. */
    spiralRingsSealed?: number;
    meteorImpact?: { key: number; cell: number; radius: number; cards: number };
    level: number;
    pairCount: number;
    columns: number;
    rows: number;
    tiles: Tile[];
    /** Cell-bound elemental ground: stays in place when cards move, lasts until overwritten. */
    elementalGround?: (TileSuit | null)[];
    /** Actual cast contacts, retained independently of weather for the board's impact animation. */
    elementCast?: ElementCastImpact;
    flippedTileIds: string[];
    matchedPairs: number;
    /** GP-O02: optional pair key that grants a bonus if matched last among real pairs. */
    cursedPairKey?: string | null;
    /** `shifting_spotlight`: pair that scores less if matched while it is the ward (rotates after each flip resolution). */
    wardPairKey?: string | null;
    /** `shifting_spotlight`: pair that scores more if matched while it is the bounty. */
    bountyPairKey?: string | null;
    /** GP-F03: pacing tag for this floor. */
    floorTag?: FloorTag;
    /** Endless-only authored chapter identity; null outside the schedule. */
    floorArchetypeId: FloorArchetypeId | null;
    /** Endless-only visible goal for this floor; null outside the schedule. */
    featuredObjectiveId: FeaturedObjectiveId | null;
    /** REG-077: 1-based position within the 12-floor authored endless cycle. */
    cycleFloor?: number | null;
    /** REG-077: player-facing act/biome metadata for HUD, Codex, and deterministic test routing. */
    actTitle?: string | null;
    actFloorNumber?: number | null;
    actFloorCount?: number | null;
    biomeTitle?: string | null;
    biomeTone?: string | null;
    /** The boss over a boss floor (`colossus-rules.ts`); absent on every other floor. Not on the grid. */
    colossus?: ColossusState;
    /** The Fold (`board-fold-rules.ts`): a wall through the grid with a doorway; absent on a one-room board. */
    fold?: BoardFold;
    /** Layers (`board-layers-rules.ts`): the card under each cell, or null; absent on a one-deck board. */
    beneath?: (Tile | null)[];
    /** Layers: every id both decks were dealt with, the renderer's key for the floor. */
    layerKey?: string;
    /** Layers: the cleared cards a rising card took the cell of, kept so their pairs still count as two. */
    spent?: Tile[];
}

/**
 * The Colossus (`colossus-rules.ts`): a great card that stands over a boss floor, changes element
 * every turn in a fixed order, takes a hit from a match of the element it shows, and splits into
 * new pairs if it is not felled in time.
 */
export interface ColossusState {
    /** The elements it turns through, in order: the ones this floor's deck holds. Fixed when the floor is dealt. */
    cycle: TileSuit[];
    /** Turns it has stood; it shows `cycle[step % cycle.length]`. */
    step: number;
    /** Hits it still takes to fell. */
    hits: number;
    hitsMax: number;
    /** Off-element matches banked toward a hit (`COLOSSUS_CHIPS_PER_HIT` make one). */
    chips: number;
    /** Turns before it splits. */
    turnsLeft: number;
    turnsMax: number;
    status: 'standing' | 'felled' | 'split';
    /** The pairs it split into, once it has. */
    splitPairKeys?: string[];
    /**
     * 'fixed' from rules 63 (`COLOSSUS_FIXED_FROM`): one element for the whole fight, a hit for each
     * turn that takes a pair of it, no chips, and out of turns it breaks into two face-down pairs of
     * its own element. Absent: the rules-62 Colossus that turns through `cycle`.
     */
    form?: 'fixed';
}

/** What the Colossus did on a turn, for the HUD to say once. */
/** An Hourglass pair caught with sand left, or run out (`odd-card-rules.ts`). */
export interface HourglassEvent {
    key: string;
    kind: 'caught' | 'spent';
    pairs: number;
    gold: number;
    score: number;
}

export interface ColossusEvent {
    key: string;
    kind: 'turn' | 'chip' | 'hit' | 'felled' | 'split';
    /** The element it was showing when the turn resolved. */
    element: TileSuit;
    /** Hits this turn landed. */
    hits: number;
    hitsLeft: number;
    turnsLeft: number;
    /** New pairs a split dealt. */
    pairs: number;
}

export interface SessionStats {
    totalScore: number;
    currentLevelScore: number;
    bestScore: number;
    tries: number;
    rating: Rating;
    levelsCleared: number;
    matchesFound: number;
    mismatches: number;
    highestLevel: number;
    currentStreak: number;
    bestStreak: number;
    perfectClears: number;
    tileTraitMatches: Record<TileTraitKind, number>;
    tileTraitMismatches: Record<TileTraitKind, number>;
    shufflesUsed: number;
}

export interface LevelResult {
    level: number;
    scoreGained: number;
    rating: Rating;
    perfect: boolean;
    mistakes: number;
    /** Optional objective bonuses (e.g. scholar_style, cursed_last, flip_par). */
    bonusTags?: string[];
    /** Extra score from bonusTags (included in scoreGained). */
    objectiveBonusScore?: number;
    featuredObjectiveId?: FeaturedObjectiveId;
    featuredObjectiveCompleted?: boolean;
    featuredObjectiveStreak?: number;
    featuredObjectiveStreakBonus?: number;
    recallMatches?: number;
    recallMistakes?: number;
    recallBonusScore?: number;
    /** The chain's floor: chunks broken, pairs they took, Fever breaks, the longest chain. */
    chunkBreaks?: number;
    chunkPairsBroken?: number;
    feverBreaks?: number;
    bestChain?: number;
    /** The highest rung the floor's chain reached; what its Sharp and Fever floor records count. */
    chainTier?: 'none' | 'clean' | 'sharp' | 'fever';
    /** Gold the clear paid into the purse (`run-store-rules.ts`). */
    goldEarned?: number;
    /** True when the Miser's Purse doubled it (`run-relic-rules.ts`). */
    goldDoubled?: boolean;
    /** Rules 111 (`scarce-gold-rules.ts`): the part of `goldEarned` the floor's best combo rung paid. */
    comboClearGold?: number;
    /** Rules 111: the interest the stop paid on the gold held as it opened (not part of `goldEarned`). */
    stopInterest?: number;
    /** The relics that grow which awakened on this clear (`snowball-relic-rules.ts`, rules 103). */
    awakened?: RelicId[];
    elementalDrops?: ElementalPouch;
    /** Extreme Fever: the momentum still standing when the last pair went, and what it paid. */
    chainMomentumAtClear?: number;
    momentumBonusTier?: 'none' | 'clean' | 'sharp' | 'fever';
    /** Rules 112 (`relic-streak-rules.ts`): lives the Gambler's Purse won on this clear, held above the cap on the next floor. */
    gamblersPurseLives?: number;
    /** The floor's par and the turns it took; the floor-end bonus and its two terms (thesis §40.5, §41.3). */
    parTurns?: number;
    turnsTaken?: number;
    /** What the floor's play paid before the clear: matches and breaks, the number the bonus is added to. */
    playScore?: number;
    floorBonus?: number;
    floorBonusTierMult?: number;
    floorEfficiencyBonus?: number;
    /** The biggest single break on the floor, in score; absent when nothing broke. */
    largestBreakScore?: number;
    /** The realm the floor ended in, and what it sends on (\`realm-carryover-rules.ts\`). */
    realmId?: RealmId;
    realmAttuned?: RealmId;
    realmSmoke?: number;
    realmChill?: number;
}

export interface ZoneState {
    /** Pairs the Zone allows: the face-up cap is twice this. */
    readonly pairs: number;
}

export interface ZoneResult {
    /** Unique per Zone (`zone:${runSeed}:${level}:${zonesThisRun}`), for stamps that play once. */
    readonly key: string;
    readonly pairs: number;
    readonly matched: number;
    readonly missed: number;
    readonly bonus: number;
}

export type TileTraitKind = 'echo' | 'heavy' | 'conduit' | 'stasis';
export interface RunSummary {
    totalScore: number;
    bestScore: number;
    levelsCleared: number;
    highestLevel: number;
    achievementsEnabled: boolean;
    unlockedAchievements: AchievementId[];
    bestStreak: number;
    perfectClears: number;
    /** The biggest chunk one break took, in pairs; absent on a run before the cascade existed. */
    biggestChunk?: number;
    /** The chain's run: the longest chain held, and the cleared floors whose chain reached Sharp and Fever. */
    bestChain?: number;
    /** The longest ripple the run reached, in waves; 1 is a pop that stopped at the clump it touched. */
    bestRipple?: number;
    sharpFloors?: number;
    feverFloors?: number;
    /** The highest rung the run's chain reached on any floor, cleared or not. */
    peakChainTier?: 'none' | 'clean' | 'sharp' | 'fever';
    /** Present for seeded modes (daily, shared challenge). */
    runSeed?: number;
    runRulesVersion?: number;
    gameMode?: GameMode;
    activeMutators?: MutatorId[];
    /** Archive-safe payoff lanes copied from the final run state for Profile / Collection recap surfaces. */
    payoffPickupClaimed?: number;
    payoffPickupTotal?: number;
    payoffPressureExtra?: number;
    practiceMode?: boolean;
    /** An assist (seen-card marks) was on at some point in the run: kept off the global record. Pair-distance hints do not set it (owner, 2026-12-11). */
    assisted?: boolean;
    wildMenuRun?: boolean;
    activeContract?: ContractFlags | null;
    /** How the run ended; absent on summaries written before the turn ceiling (Gen 183). */
    runEndReason?: RunEndReason;
    /** Bounded, schema-validated command evidence from the completed run. */
    gameplayCommandJournal?: GameplayCommandJournalEntry[];
    /** Bounded, schema-validated event evidence from the completed run. */
    gameplayEventJournal?: GameplayEventJournalEntry[];
}

export interface GameplayCommandJournalEntry {
    schemaVersion: number;
    commandId: string;
    type: string;
}

export interface GameplayEventJournalEntry {
    schemaVersion: number;
    eventId: string;
    commandId: string;
    sequence: number;
    type: string;
    source: {
        kind: string;
        id: string;
    };
}

export interface RunTimerState {
    memorizeRemainingMs: number | null;
    resolveRemainingMs: number | null;
    debugRevealRemainingMs: number | null;
    pausedFromStatus: ResumableRunStatus | null;
}

/**
 * One person at a same-device table. Defined here rather than beside its rules for the same reason
 * `RunHistoryRecord` is: `RunState` cannot import from a module that imports `RunState`.
 */
export interface PassAndPlaySeat {
    /** Stable across a run; used for test ids and for keying the HUD. */
    readonly id: string;
    readonly label: string;
    readonly score: number;
    readonly matches: number;
    /** Completed turns, so a standings line can say who has had fewer. */
    readonly turns: number;
    /** Pairs this seat's chunks took, the longest chain it held, and the chain it holds right now. */
    readonly chunkPairs: number;
    readonly bestChain: number;
    readonly chain: number;
}

export interface PassAndPlayState {
    readonly seats: readonly PassAndPlaySeat[];
    readonly activeSeatIndex: number;
    /**
     * True from the moment a turn is lost until the next player acts. The board is face down at
     * that instant, which is the only safe moment to hand a device over.
     */
    readonly handoffPending: boolean;
    /**
     * The chain the seat that just lost the device was holding when it missed, so the handoff can
     * say what the table just watched end. Zero when the miss ended nothing worth naming.
     */
    readonly handoffChainLost: number;
}

/** A deep family that walks a run's Gate early (`run-signature-rules.ts`). */
export type GateOmen = 'wanderer' | 'mask' | 'sleeper';

export interface RunState {
    /** Stored pickup; never fires automatically. */
    meteorCharges?: number;
    meteorArmed?: boolean;
    /** Crucibles in hand (`crucible-rules.ts`): from a Curio pickup; never fire by themselves. */
    crucibleCharges?: number;
    /** Storm Glasses in hand (`storm-glass-rules.ts`), and broken this run (it seeds each storm). */
    stormGlassCharges?: number;
    stormGlassUsesThisRun?: number;
    /** Still Bells in hand (`still-bell-rules.ts`), and rung this run (it seeds the realm's answer). */
    stillBellCharges?: number;
    stillBellUsesThisRun?: number;
    /** The Miser's Purse a Curio offered and the player has not taken up (0 or 1; `misers-purse-rules.ts`). */
    misersPurseOffers?: number;
    /** Crucibles used this run: seeds each recast so a replay melts the same way. */
    crucibleUsesThisRun?: number;
    /** Curio pickups opened this run (`curio-rules.ts`): seeds which item the next one holds. */
    curiosClaimedThisRun?: number;
    /** The last Curio opened and what it held, for the drop balloon. */
    lastCurioDrop?: { key: string; item: 'crucible' | 'storm_glass' | 'misers_purse' | 'still_bell' };
    status: RunStatus;
    /** Set once the run is over, and only then: what ended it. */
    runEndReason: RunEndReason | null;
    /**
     * Same-device multiplayer seats, or null on every single-player run. The board stays shared —
     * only the credit is split — so nothing else in the run has to know this is here.
     */
    passAndPlay?: PassAndPlayState | null;
    board: BoardState | null;
    stats: SessionStats;
    achievementsEnabled: boolean;
    debugUsed: boolean;
    debugPeekActive: boolean;
    shuffleCharges: number;
    pinnedTileIds: string[];
    /**
     * Set when the player uses a **meta power or assist** that disqualifies the perfect-clear achievement
     * (`ACH_PERFECT_CLEAR`): full-board shuffle, row shuffle, tile swap, destroy, peek, undo resolving,
     * gambit third pick, stray remove, flash pair, wild match, etc. Pins do **not** set this flag.
     */
    powersUsedThisRun: boolean;
    timerState: RunTimerState;
    lastLevelResult: LevelResult | null;
    lastRunSummary: RunSummary | null;
    /** Master seed for this run; drives per-level tile order and shuffles. */
    runSeed: number;
    runRulesVersion: number;
    gameMode: GameMode;
    /** Increments each time the player shuffles (deterministic shuffle order). */
    shuffleNonce: number;
    activeMutators: MutatorId[];
    /** Consecutive featured-objective clears; a miss decays it. */
    featuredObjectiveStreak: number;
    /** Run-local deterministic command journal; persisted only through the bounded final summary. */
    gameplayCommandJournal?: GameplayCommandJournalEntry[];
    /** Run-local deterministic event journal; persisted only through the bounded final summary. */
    gameplayEventJournal?: GameplayEventJournalEntry[];
    activeContract: ContractFlags | null;
    /** Practice runs disable achievements (optional ranked split). */
    practiceMode: boolean;
    /** Pair-distance hints were on at some point in the run (the renderer sets it; rules never read it). */
    assisted?: boolean;
    dailyDateKeyUtc: string | null;
    puzzleId: string | null;
    /** Sticky fingers: flat index blocked for the next opening flip after a match. */
    stickyBlockIndex: number | null;
    /** Last run flip tile ids (local ghost / export). */
    flipHistory: string[];
    /** H1 Peek: charges and ephemeral reveals (do not count as committed flips). */
    peekCharges: number;
    /**
     * Bombs (`board-power-actions.ts` `applyBomb`), bought at the store stop: each takes the pair
     * of the card the player has just flipped off the board - no score, no miss, no turn.
     */
    bombCharges: number;
    /**
     * The Zone (`zone-rules.ts`): open while the player turns cards with nothing resolving, null
     * otherwise. Ignited at Inferno or better; it burns the combo to open.
     */
    zone: ZoneState | null;
    /** Zones ignited this run, and the pairs matched inside them. */
    zonesThisRun: number;
    zonePairsThisRun: number;
    /** How the last Zone resolved, for the stamps; null until one has. */
    lastZone: ZoneResult | null;
    /**
     * True only while a Zone's close replays its turns (`zone-rules.ts` `playTurn`), and never outside that call: a relic
     * that answers a turn's first card (the Compass Needle, from rules 118) stands aside, since those turns were decided
     * in the Zone. Never saved.
     */
    zoneReplaying?: boolean;
    peekRevealedTileIds: string[];
    /** H2 Undo: remaining undos this floor (cancel resolving before timer). */
    undoUsesThisFloor: number;
    /** H3 Gambit: one third-flip attempt per floor. */
    gambitAvailableThisFloor: boolean;
    gambitThirdFlipUsed: boolean;
    wildMatchesRemaining: number;
    /** Match score multiplier (shuffle tax stacks). */
    matchScoreMultiplier: number;
    /** N-back mutator: matches since last anchor highlight. */
    nBackMatchCounter: number;
    nBackAnchorPairKey: string | null;
    /** `n_back_anchor`: anchors matched this floor, each paying an extra chain link. */
    anchorClaimsThisFloor: number;
    /** Pair keys matched this run (spaced encore bookkeeping). */
    matchedPairKeysThisRun: string[];
    weakerShuffleMode: WeakerShuffleMode;
    shuffleScoreTaxActive: boolean;
    /** Copied from settings at run start for resolve timing. */
    resolveDelayMultiplier: number;
    echoFeedbackEnabled: boolean;
    /**
     * Wait for me on a miss (2026-12-16, Steam's "Playable at Your Own Pace"): while a Gambit or Undo
     * is in hand, a miss stays face up until the player acts instead of resolving on a clock
     * (`isMissHeldForPlayer` in `scoring-rules.ts`). On from the setting `waitOnMiss` or a Calm
     * run; missing reads as off.
     */
    waitOnMiss?: boolean;
    /** Started from Wild / Joker menu (restart routing). */
    wildMenuRun: boolean;
    /** GP-O04: shuffle used this floor (for scholar-style bonus). */
    shuffleUsedThisFloor: boolean;
    /** GP-O04: destroy used this floor. */
    /** GP-O02: cursed pair matched before all other real pairs cleared. */
    cursedMatchedEarlyThisFloor: boolean;
    /** GP-O03: number of successful match resolutions (two flips → match) this floor. */
    matchResolutionsThisFloor: number;
    /** GP-H02: flash-pair charges (practice / wild). */
    flashPairCharges: number;
    /** Tile ids temporarily shown by flash pair (ms handled in renderer/timer). */
    flashPairRevealedTileIds: string[];
    /** GP-H01: charges for shuffling a single row or swapping two hidden tiles. */
    regionShuffleCharges: number;
    /** GP-C01: cumulative pins placed this run (for maxPinsTotalRun contract). */
    pinsPlacedCountThisRun: number;
    /** Findables: successful match claims this floor (resets on advance). */
    findablesClaimedThisFloor: number;
    /** Findables: total pickup pairs that spawned this floor (claimed or forfeited). */
    findablesTotalThisFloor: number;
    /** Memory loop: current clean-recall momentum. Matches raise it, misses and disruptive assists lower it. */
    recallFocus: number;
    recallMatchesThisFloor: number;
    recallMistakesThisFloor: number;
    recallBonusScoreThisFloor: number;
    /** Tile ids whose remembered position was invalidated by a miss, peek, shuffle, or route pressure this floor. */
    forgottenTileIdsThisFloor: string[];
    /** Who is resident on this floor; null before the first floor opens. */
    floorCurioId?: string | null;
    /** True once the player has greeted this floor's resident. One greeting per floor. */
    floorCurioGreeted?: boolean;
    /** Chunk breaks a chain has bought on this floor, and the pairs they took with them. */
    chunkBreaksThisFloor: number;
    chunkPairsBrokenThisFloor: number;
    /** Score the chunks paid this floor, findables and spilled treasure included; the sim's honest ledger. */
    chunkScoreThisFloor: number;
    /** Pairs chunks broke since the chain last dropped: momentum the tier ladder counts, the score streak does not. */
    chunkPairsThisChain: number;
    /**
     * Momentum the study clock handed back, since the chain last dropped: what ending the
     * memorize phase early paid (`memorize-skip-reward-rules.ts`). Kept apart from
     * `chunkPairsThisChain` because that field is counted in pairs and read as pairs; this one
     * is momentum with no pairs behind it. Absent on runs saved before the skip paid anything,
     * and read as zero.
     */
    skipMomentumThisChain?: number;
    /**
     * Links the combo brought down the stairs: how much of the standing chain was built on earlier
     * floors. The HUD says it beside the combo, so a floor that opens at Fever reads as earned.
     * Reset with the combo. Absent on older saves, and read as zero.
     */
    comboLinksCarried?: number;
    /** Breaks that landed at the Fever rung this floor, and the longest chain the floor saw. */
    feverBreaksThisFloor: number;
    bestChainThisFloor: number;
    /** Run-wide: Fever breaks and the biggest single chunk in pairs. Records and achievements read these. */
    feverBreaksThisRun: number;
    biggestChunkPairs: number;
    /** Run-wide chain records: the longest chain, and cleared floors whose chain reached Sharp or Fever. */
    bestChainThisRun: number;
    sharpFloorsThisRun: number;
    feverFloorsThisRun: number;
    /**
     * The highest rung the ladder showed, this floor and this run: momentum against the floor's
     * rungs, read after each match exactly as the HUD reads it (`runChainTier`). `bestChain*` is
     * the streak, the number the HUD prints, and the ladder does not climb on the streak alone -
     * so a floor the HUD called Sharp, and whose clear paid the Sharp bonus, was recorded from the
     * streak as never having reached it. Absent on runs saved before it existed; read as none.
     */
    peakChainTierThisFloor?: 'none' | 'clean' | 'sharp' | 'fever';
    peakChainTierThisRun?: 'none' | 'clean' | 'sharp' | 'fever';
    /** The drop: pairs that fell because a break left their suit with too few to hold, this floor and this run's count of drops. */
    chunkPairsDroppedThisFloor: number;
    chunkDropsThisRun: number;
    /** The longest ripple this floor and this run, in waves: 1 is a pop that stopped at its clump. */
    bestRippleThisFloor: number;
    bestRippleThisRun: number;
    /** Turns resolved on this floor, match or miss, against the floor's par (`floor-par.ts`). */
    turnsThisFloor: number;
    /**
     * The miss bank (`miss-bank.ts`): the misses the run may still make before one ends it, as a
     * ledger of grants stamped with the floor each was earned on - three to open, one per floor
     * cleared, one per chain rung, each good for three floors past the one that earned it, never
     * more than four in hand. Absent on a run built without one (a fixture, a census holding it
     * open), which has no budget and never ends this way.
     */
    missBank?: MissBankGrant[];
    /**
     * The purse (`run-store-rules.ts`): gold earned at floor clears and spent at the store stop
     * every third floor. Absent on a run built before it, read as nought. `storePurchases` counts what this
     * run has bought, which prices climb on and which stores camp upgrade ranks.
     */
    gold?: number;
    /** `evolve` is a feat's option (`feat-unlocks.ts`): the relics the run's blueprints ask for, first. */
    campPreference?: 'survive' | 'study' | 'score' | 'evolve';
    amplifiedGoalThisFloor?: boolean;
    calmGoalThisFloor?: boolean;
    strongestReactionThisRun?: number;
    missesSpentThisRun?: number;
    clearedTurnsRelativeToPar?: number;
    storePurchases?: Partial<Record<'miss' | 'peek' | 'shuffle' | 'bomb' | 'sweep' | 'inscribe' | RelicId | ElementalStoreId, number>>;
    /** Historical rules 55–57: essence finds and focus purchases. Not awarded in current runs. */
    elementalEssence?: ElementalPouch;
    elementalFocus?: ElementalPouch;
    /** A prepared reaction can be bought only once per stop. */
    elementalPrimeFloor?: number;
    /**
     * What this stop has on its shelves (`rollStoreStock`), rolled from the seed and the floor
     * when the stop opens: six camp wares in rules 58, elemental recipes in rules 55–57, legacy stock before that.
     * Absent stock reads as that rule version's complete catalog.
     */
    storeStock?: Array<'miss' | 'peek' | 'shuffle' | 'bomb' | 'sweep' | 'inscribe' | RelicId | ElementalStoreId>;
    /** Relics bought in the store this run (`run-relic-rules.ts`), kept to the end of it. */
    relics?: RelicId[];
    /**
     * The ban list (`relic-ban-rules.ts`): relics no stop of this run puts on its shelf, set at the start from the
     * profile's list (or a share key's) and held to the rules there. Absent when nothing is banned, which every run
     * built before it is: the shelf then draws exactly as it did.
     */
    relicBans?: RelicId[];
    /**
     * The starting kit (`starting-kit-rules.ts`): the swap the run's start was made with, chosen on the setup sheet or carried
     * by a share key. Absent for a plain start, which every run built before kits is: the start is then exactly what it was.
     */
    startingKit?: StartingKitId;
    /** The biggest single break's score this floor: what band N5 reads the largest break's share from. */
    largestChunkScoreThisFloor: number;
    /** Pairs the magpie has taken back on this floor. */
    magpieTheftsThisFloor: number;
    /** The void (`void-spew-rules.ts`): misses this floor that killed an Inferno combo and spat new pairs onto a reshuffled board. */
    voidSpewsThisFloor?: number;
    /** `restless_floor`: drifts the floor has made this floor; the next one moves one more pair of cards, to a cap. */
    restlessDriftsThisFloor: number;
    /** The Warden (`warden-rules.ts`): its re-deals this floor, one every fifth turn. */
    wardenRedealsThisFloor?: number;
    /** The test pace (`descent-pace-rules.ts`): the run jumps down the Descent's ladder and counts toward no record. */
    descentPace?: 'fast' | null;
    /**
     * A seeded trial (`daily-seed.ts`): the key of the trial this run plays - a UTC day `YYYYMMDD` (today's descent)
     * or an ISO week `YYYYWww` (the weekly trial) - and whether it is that trial's counted attempt. Absent on every
     * other run, a shared key of the same seed included.
     */
    dailySeed?: { readonly dateKey: string; readonly counted: boolean } | null;
    /** An authored challenge (`authored-challenges.ts`): the one this run plays; felling the Warden completes it. */
    challengeId?: string | null;
    /** The combo pays (`combo-pay-rules.ts`, rules 106): the gold the run's rungs have paid, for the census and the results. */
    comboRungGold?: number;
    /** Cash in (`combo-cash-in-rules.ts`, prototype behind `?combo2=1`): the run holds its combo's pay in a pot. */
    comboCashIn?: boolean | null;
    /** The pot: what the combo's multiplier and rungs have paid since the last cash-in, lost on a miss. */
    comboPot?: { score: number; gold: number } | null;
    /** Cash-ins this run, and the last one, for the stamp. */
    comboCashIns?: number;
    lastComboCashIn?: { score: number; gold: number; key: string; combo: number } | null;
    /** Pots a miss took this run, and the last one, for the stamp. */
    comboPotsLost?: number;
    lastComboPotLoss?: { score: number; gold: number; key: string } | null;
    /** Endless (DGE-006): the run chose to go on past the Warden, and its clears no longer end it. */
    /** The Hold (`hold-rules.ts`, DGE-008): links toward arming it, whether it is held, and the held pairs' tile ids. */
    holdLinks?: number;
    holding?: boolean;
    heldSeedIds?: string[];
    /** Releases this floor, and the most pairs one release has taken this run. */
    holdsReleasedThisFloor?: number;
    largestHoldThisRun?: number;
    /** The most pairs one release held this run (the feat Twelve Held, `feat-unlocks.ts`). */
    largestHeldReleaseThisRun?: number;
    /** The last release: its pairs, floor and turn - read by the scene to flash the room at its size (DGE-008). */
    lastHoldRelease?: { readonly pairs: number; readonly level: number; readonly turn: number } | null;
    /** Carve (`carve-rules.ts`, DGE-015): the direction set for the next pop, carves set this floor, and carves a pop spent. */
    carveDirection?: CarveDirection | null;
    carvesThisFloor?: number;
    carvesSpentThisFloor?: number;
    /** Masks (`mask-rules.ts`, DGE-016): masks dropped by a first flip this floor. */
    masksDroppedThisFloor?: number;
    /** The Keeper of Halls (`keeper-rules.ts`, DGE-011): the times its rooms swapped this floor. */
    keeperSwapsThisFloor?: number;
    /** The Cartographer (`cartographer-rules.ts`, DGE-018): the times its lower deck turned this floor. */
    cartographerTurnsThisFloor?: number;
    /** Reprise (`reprise-rules.ts`, DGE-019): the floor's last turns, whether Reprise was used this floor, and Reprises this run. */
    repriseTurns?: RepriseTurn[];
    /** Sleepers (`sleeper-rules.ts`, DGE-020): pairs asleep, Sleepers woken, and Sleepers a chain kept down, this floor. */
    sleepingPairs?: SleepingPair[];
    sleepersWokenThisFloor?: number;
    sleepersKeptDownThisFloor?: number;
    /** The Spiral (`spiral-rules.ts`, DGE-021): survived to par this floor, and the rings sealed. */
    spiralSurvived?: boolean;
    /**
     * The omens this run's Gate walks with (`run-signature-rules.ts`, rules 92), drawn when the run is made
     * from the families the profile had discovered, so a replay deals the same. Absent: drawn from the seed.
     */
    gateOmens?: readonly GateOmen[];
    /** The Flurry (`flurry-rules.ts`): pairs this floor grabbed in its study. */
    flurryGrabsThisFloor?: number;
    /** The Flurry's grabs over the whole run: the Frenzy Dial reads it (`snowball-relic-rules.ts`). */
    flurryGrabsThisRun?: number;
    /** Matches this run of each element: the Hearts read them (`snowball-relic-rules.ts`). */
    elementMatchesThisRun?: Partial<Record<TileSuit, number>>;
    /** Floors in a row cleared without a try spent: the Glass Crown reads it (`snowball-relic-rules.ts`). */
    cleanFloorStreak?: number;
    /**
     * Relics that decide the run (`relic-design-rules.ts`, rules 109): how many times each held relic's
     * once-a-floor rule has fired on this floor. Reset on the stairs.
     */
    relicUsesThisFloor?: Partial<Record<RelicId, number>>;
    /**
     * The relic rework (`relic-rework-rules.ts`, rules 110): lives a relic holds above the miss bank's cap on this
     * floor and has not yet spent (the Moss Heart's, given on a full bank). Reset on the stairs.
     */
    relicLivesHeldThisFloor?: Partial<Record<RelicId, number>>;
    /** Relics on a streak (`relic-streak-rules.ts`, rules 112): Tide pairs the Tide Heart has shown on this floor. Reset on the stairs. */
    tideHeartShownThisFloor?: number;
    /**
     * The trait charges (`trait-charge-rules.ts`, rules 115), bought at the stop and spent on the board. A Sweep takes one
     * face-down pair of a trait the player picks; an Inscription writes a trait onto a face-down pair both of whose cards the
     * player has turned this floor. Absent before rules 115.
     */
    sweepCharges?: number;
    inscribeCharges?: number;
    /** Rules 115: the cards the player has turned face up this floor, by a flip or a peek (what an Inscription asks for). Reset on the stairs. */
    sightedTileIds?: string[];
    /** Rules 115: Sweeps and Inscriptions spent on this floor. Reset on the stairs. */
    sweepsThisFloor?: number;
    inscriptionsThisFloor?: number;
    /** The relic pool (`relic-pool-hooks.ts`, rules 114): each pool relic's own scratch on this floor (a count, cards, a flag). Reset on the stairs. */
    relicPoolFloorState?: Partial<Record<RelicId, { count?: number; tileIds?: string[]; armed?: boolean }>>;
    /** The relic pool (rules 114): each pool relic's own scratch for the run, kept across floors. */
    relicPoolRunState?: Partial<Record<RelicId, { count?: number; tileIds?: string[]; armed?: boolean }>>;
    /** The last relic triggers (`relic-trigger-log.ts`, rules 109), newest last: what the board shows firing. */
    relicTriggers?: readonly RelicTrigger[];
    /** Every relic trigger of the run counted by floor and relic (`relic-trigger-log.ts`): what the playtest report reads. */
    relicTriggerTotals?: readonly RelicTriggerTotal[];
    /**
     * The self-guided playtest (`playtest-answers.ts`, ST-8): what the tester answered after each floor clear this run
     * (R6). Rides along in a suspended run's snapshot and across the stairs; copied into the run's playtest record as it
     * ends. Absent outside the playtest.
     */
    playtestFloorAnswers?: PlaytestFloorAnswer[];
    /** The floor whose stop sold a life at what the player held (`run-store-rules.ts`, rules 109, R11): once a stop. */
    storeMercyFloor?: number;
    /** Every stop a real choice (`stop-choice-rules.ts`, rules 113): rerolls made at the stop now open. Reset as a stop opens. */
    stopRerolls?: number;
    /** The relic set aside at this stop for the next one (rules 113): it takes one of the next shelf's three places. */
    stopSetAside?: RelicId;
    /** The relic set aside at the last stop, on this stop's shelf because of it (rules 113). Reset as a stop opens. */
    stopReturned?: RelicId;
    /** Gold paid for each held relic and its ranks (rules 113): selling one pays half. Gone with the relic. */
    relicPaid?: Partial<Record<RelicId, number>>;
    /** One upgrade path (`rarity-rank-rules.ts`, rules 116): the rank each ranked relic on the stop's shelf is offered at, 1 common to 3 rare. Set as a stop opens or rerolls. */
    stopOfferRanks?: Partial<Record<RelicId, number>>;
    /** Fusions bought at the stop (`snowball-relic-rules.ts`, rules 102): two relics that grow, made one power. */
    fusions?: FusionId[];
    /** Relics that grow which have awakened (`snowball-relic-rules.ts`, rules 103): each grew past its mark, kept for the run. */
    awakened?: RelicId[];
    /** Element pairs (`match-rule-rules.ts`): matches this floor made of two cards of different pairs. */
    elementPairsRekeyedThisFloor?: number;
    /** Triples (`match-rule-rules.ts`): threes this floor claimed whole. */
    triplesClaimedThisFloor?: number;
    spiralRingsSealedThisFloor?: number;
    /** The dungeon learns you (`learned-rule-rules.ts`, DGE-022): the rule this floor was told, or none. */
    learnedRule?: LearnedRule | null;
    /** The Dread spends (`dread-composition-rules.ts`): the family pairs it bought on this floor over the schedule, or none. */
    dreadBought?: Readonly<Record<'sleeper' | 'mask' | 'wanderer', number>> | null;
    /** The Depths (`depth-rules.ts`, DGE-025): the run's Depth, every rung up to it in play; 0 is the game as it was. */
    depth?: number;
    repriseUsedThisFloor?: boolean;
    reprisesThisRun?: number;
    endless?: boolean;
    /** How the run met the Warden: cleared it (a win) or fell on its floor (the designed end). */
    wardenOutcome?: 'cleared' | 'fell' | null;
    /** `skittish_cards`: misses this floor on which the missed cards flinched into a neighbouring cell. */
    skittishFlinchesThisFloor: number;
    /** `lantern_light`: the face-down cards the last match lit; they show their faces until the next flip. */
    lanternLitTileIds: string[];
    /** `lantern_light`: matches this floor that lit at least one card. */
    lanternLightsThisFloor: number;
    /** `looking_glass`: times this floor the board turned over in the mirror (every third match). */
    lookingGlassTurnsThisFloor: number;
    /** `combo_heat_perks`: matches this floor resolved with a heat perk on (afterglow, a wider pop, a longer reach). */
    heatPerkTurnsThisFloor: number;
    /** `shifting_spotlight`: increments each time ward/bounty rotates this floor (seed step for next pick). */
    shiftingSpotlightNonce: number;
    /**
     * The realm this floor is played in (`realm-rules.ts`), and how hard its weather blows. The sway
     * can turn it mid-floor. Absent or null on a run with no realms (fixtures, old saves).
     */
    realmId?: RealmId | null;
    realmSeverity?: RealmSeverity;
    /** Floors this run entered in a raging and in a wild realm, the first included: what raises Dread (`dread-rules.ts`). */
    dreadRagingFloors?: number;
    dreadWildFloors?: number;
    /** A confluence floor's second realm: its weather alternates with the first's, and both answer the player. */
    realmSecondaryId?: RealmId | null;
    /** Peak weather this floor (every third weather event), and confluence floors this run. */
    realmPeaksThisFloor?: number;
    /**
     * What realm floors send on (`realm-carryover-rules.ts`): the smoke of fires that burnt out, which
     * shortens the study of the floor it hangs in; the chill of a floor that froze four cards, which
     * freezes cards on the next; and the attunement each realm has earned with clean clears.
     */
    realmSmoke?: number;
    realmChill?: number;
    realmAttunement?: Partial<Record<RealmId, number>>;
    /** Relic evolutions (`relic-evolution-rules.ts`): bought, the ones a camp could not pay for, and the Vault's catch this floor. */
    evolutions?: string[];
    declinedEvolutions?: string[];
    misersVaultUsedThisFloor?: boolean;
    /** The complete Warden (`warden-rules.ts`): felled by a release of twelve this floor, and the times it dealt again. */
    wardenFelled?: boolean;
    wardenDealsAgainThisFloor?: number;
    /** Blueprints the act bosses dropped this run, in order (`boss-reward-rules.ts`), and what the last boss gave. */
    blueprints?: string[];
    lastBossReward?: BossReward | null;
    /** The travel doors offered at this floor's clear, and the one the player walked through. */
    realmDoors?: RealmDoor[] | null;
    nextRealm?: RealmDoor | null;
    /** Weather events this floor, and the reactions (the sway tipping the realm) this floor and this run. */
    realmWeatherThisFloor?: number;
    realmReactionsThisFloor?: number;
    realmReactionsThisRun?: number;
    /** Ember: fires matched before their fuse ran out, and fires that burned out, this floor. */
    realmDousedThisFloor?: number;
    realmBurnoutsThisFloor?: number;
    /** Grove: vines a match cut this floor. Frost: cards a miss froze this floor. */
    realmVinesCutThisFloor?: number;
    realmFrozenThisFloor?: number;
    /** A raging realm's backlashes this floor: a miss scalded, dragged, thrown or snared (`resolveRealmBacklash`). */
    realmBacklashesThisFloor?: number;
    /**
     * The sway (`realm-sway-rules.ts`): pairs matched of each suit whose realm the floor is not in.
     * Carried between floors with the combo; a miss wipes it, a tip empties it.
     */
    realmSway?: Partial<Record<TileSuit, number>>;
    /** Floors tipped into another realm by the sway, this floor (at most one). */
    realmTipsThisFloor?: number;
    /** Elements cast by matched suit groups this floor that changed the board (`element-group-rules.ts`). */
    elementCastsThisFloor?: number;
    /** Elemental alchemy this floor: cards that drank their own element, and elements a card put out. */
    elementEmpoweredThisFloor?: number;
    elementNeutralizedThisFloor?: number;
    /**
     * Resonance (`element-resonance-rules.ts`): the run's stacks of each element, one a pair matched
     * and one a charge, never capped; a missed card sheds one of its element.
     */
    elementResonance?: Partial<Record<TileSuit, number>>;
    /** The element in hand and the matches made of it in a row; carried between floors, broken by a miss. */
    elementStreak?: { suit: TileSuit; links: number } | null;
    /** Reactions two elements made on a primed streak, this floor and this run. */
    elementReactionsThisFloor?: number;
    elementReactionsThisRun?: number;
    /** Turns the floor still holds still for (a Freeze-over): no weather, no backlash, no frostbite, no fuse burns. */
    realmStillTurns?: number;
    /** Floors cleared in each realm this run; the travel screen and the results read it. */
    realmFloorsThisRun?: Partial<Record<RealmId, number>>;
    /** What the realm last did, for the HUD to say once. */
    lastRealmEvent?: RealmEvent | null;
    /** Kept separately so simultaneous weather cannot hide the player's cast feedback. */
    lastElementCastEvent?: RealmEvent | null;
    /** Storm: the cards lightning left lit; they show their faces until the next flip, like the lantern's. */
    realmLitTileIds?: string[];
    /** The Colossus (`colossus-rules.ts`): hits landed on it this floor, splits this floor, and those felled this run. */
    colossusHitsThisFloor?: number;
    colossusSplitsThisFloor?: number;
    colossiFelledThisRun?: number;
    /** The odd cards (`odd-card-rules.ts`): times a Turncoat turned this floor, Hourglass prizes caught this run, and Hourglasses that ran out this floor. */
    turncoatTurnsThisFloor?: number;
    /** The Wanderers (`wanderer-rules.ts`): steps they took this floor. */
    wandererStepsThisFloor?: number;
    /** Layers (`board-layers-rules.ts`): cards that rose into a cleared cell this floor. */
    layerCardsRisenThisFloor?: number;
    hourglassesCaughtThisRun?: number;
    hourglassesSpentThisFloor?: number;
    /** What an Hourglass last did, for the HUD to say once. */
    lastHourglassEvent?: HourglassEvent | null;
    /** What the Colossus last did, for the HUD to say once. */
    lastColossusEvent?: ColossusEvent | null;
}

export type AchievementState = Record<AchievementId, boolean>;

/** The Descent's record on a profile (`descent-record.ts`, DGE-031). */
export interface DescentRecordPersisted {
    /** Runs that cleared the Warden; the first opens Endless. */
    wardenClears: number;
    deepestFloor: number;
    deepestActId: 'gate' | 'living_dungeon' | 'deep' | 'abyss' | null;
    /** A `DREAD_TIERS` id (`dread-rules.ts`). */
    deepestDreadTierId: 'quiet' | 'stirring' | 'restless' | 'hungry' | 'awake' | 'watching' | 'knows' | 'coming' | null;
    /** The Depths (`depth-rules.ts`, DGE-025): the deepest Depth opened - each Warden felled at Depth n opens n + 1. */
    bestDepth: number;
}

/** One day's counted attempt at today's descent (`daily-seed.ts`). */
export interface DailyDayPersisted {
    /** The UTC day, `YYYYMMDD`. */
    dateKey: string;
    rulesVersion: number;
    score: number;
    floor: number;
    /** False while the attempt is under way, or when it was left and never finished. */
    ended: boolean;
    /** Seen-card marks were on: played and kept, never posted (`runAssist.ts`). */
    assisted?: boolean;
    /** The place Steam gave the day's upload, when there was one. */
    rank?: number;
    /** The counted attempt felled the Warden (written from 2026-12-18; absent before). */
    wardenFelled?: boolean;
}

/** Today's descent on a profile: the days kept (the last sixty) and how many were ever played. */
export interface DailyRecordPersisted {
    daysPlayed: number;
    days: DailyDayPersisted[];
}

export interface PlayerStatsPersisted {
    bestFloorNoPowers: number;
    /** Spaced encore: pairKeys seen on previous completed run (no PII). */
    encorePairKeysLastRun: string[];
    /** Cleared floors whose chain reached Sharp, and Fever, across local runs. The chain quest reads the first. */
    sharpFloors?: number;
    feverFloors?: number;
    /**
     * Runs this profile has finished, ever. Monotone and never reset - the run history is capped at
     * `RUN_HISTORY_LIMIT` (20), so it can show a player their last twenty runs and cannot count
     * past that, which is why this is a counter of its own rather than a length.
     */
    runsFinished?: number;
    /** The Descent's record (DGE-031); absent on an older profile and read as empty. */
    descent?: DescentRecordPersisted;
    /** Voluntary replay (R13, `replay-record.ts`); absent on an older profile and read as empty. */
    replayRecord?: ReplayRecordPersisted;
    /** Today's descent (`daily-seed.ts`): the days played and how each went; absent until the first. */
    dailySeed?: DailyRecordPersisted;
    /** The weekly trial (`daily-seed.ts`): the daily's record with a week for a day (`dateKey` holds `YYYYWww`); absent until the first. */
    weeklyTrial?: DailyRecordPersisted;
    /** Authored challenges (`authored-challenges.ts`): the ids completed (the Warden felled under the challenge); absent until the first. */
    challengesCompleted?: string[];
    /** The starting kits a floor has been cleared with (`starting-kit-rules.ts`, `ACH_KIT_EVERY`); absent until the first. */
    startingKitsCleared?: StartingKitId[];
    /** Kit marks (`kit-marks-rules.ts`): per start (`plain` or a kit), the deepest Depth the Warden fell at; absent until the first. */
    kitMarks?: Partial<Record<StartingKitId | 'plain', number>>;
    /** The playtest's per-run record (`playtest-run-log.ts`, ST-8): the last thirty recorded runs; absent on an older profile. */
    playtestRuns?: PlaytestRunRecordPersisted[];
    /** The self-guided playtest (`playtest-answers.ts`, ST-8): on while the tester is in it; absent otherwise. */
    playtestMode?: PlaytestModePersisted;
    /** The self-guided playtest's R4 predictions, one per relic, made at a stop before buying; absent until the first. */
    playtestPredictions?: PlaytestPredictionPersisted[];
}

/**
 * One recorded run as the playtest report reads it (`playtest-run-log.ts`): written as the run ends, because the run
 * state it is read from is gone afterwards. Nothing personal: no seed, no share key, no session id.
 */
export interface PlaytestRunRecordPersisted {
    /** Epoch milliseconds the run ended: the same instant as its replay-record end, so the two are joined exactly. */
    endedAtMs: number;
    rulesVersion: number;
    floorsReached: number;
    /** How the run ended (`RunEndReason`), or 'unknown'. */
    endReason: string;
    /** The relics held at the end, with the rarity each was found at. */
    relics: { id: string; rarity: string }[];
    /** Every relic's triggers by floor, sold relics included. */
    triggers: { floor: number; id: string; times: number; amount: number }[];
    /** What the tester answered about this run in the self-guided playtest (R6, R8, ST-8); absent when nothing was asked. */
    answers?: PlaytestRunAnswers;
    /**
     * True from the run's end while its R8 and ST-8 questions are owed (the playtest was on and the run held a relic)
     * until they are answered or skipped, so a reload on the results screen still asks them at the next menu.
     */
    answersPending?: true;
}

/** One counted run end, and the run that followed it, if one has (`replay-record.ts`). */
export interface ReplayEndEntryPersisted {
    /** Epoch milliseconds the run ended. */
    endedAtMs: number;
    /** The boot of the game the run ended in, so "the same session" can be told apart. */
    sessionId: string;
    replay: { afterSeconds: number; fromResults: boolean; sameSession: boolean } | null;
}

/** Voluntary replay kept on the device: totals over every counted end, the last fifty ends in full. */
export interface ReplayRecordPersisted {
    runsEnded: number;
    replays: number;
    replaysSameSession: number;
    replaysWithinTenMinutes: number;
    replaysFromResults: number;
    recent: ReplayEndEntryPersisted[];
}

/**
 * One finished run, kept so a player has a record of more than the run they just played. Defined
 * here rather than beside its helpers because `SaveData` cannot import from a module that imports
 * `SaveData`.
 */
export interface RunHistoryRecord {
    /** The mode as the player picked it, not the game mode underneath it. */
    readonly mode: string;
    readonly highestLevel: number;
    readonly totalScore: number;
    /** ISO instant the run ended. */
    readonly endedAtIso: string;
    /** The key that replays this run, or null for a run that cannot be handed over. */
    readonly shareKey: string | null;
    /** The chain's records for this run: longest chain and biggest chunk in pairs. Absent on older rows. */
    readonly bestChain?: number;
    readonly biggestChunk?: number;
    readonly missesSpent?: number;
    readonly turnsRelativeToPar?: number;
    /** Only cleared floors contribute; older rows may not have this comparable pace metric. */
    readonly clearedTurnsRelativeToPar?: number;
    readonly strongestReaction?: number;
    /** Played with pair-distance hints on; absent on unaided and older rows. */
    readonly assisted?: boolean;
    /**
     * Turns that matched and turns that missed (`SessionStats.matchesFound`, `mismatches`), for the
     * Profile's match rate over time (`run-trends.ts`). Absent on rows from before 2026-12-13.
     */
    readonly matchesFound?: number;
    readonly mismatches?: number;
}

export interface SaveData {
    schemaVersion: number;
    bestScore: number;
    achievements: AchievementState;
    settings: Settings;
    onboardingDismissed: boolean;
    /** Menu-only explainer panel state; does not suppress playable first-run prompts. */
    firstRunHelpDismissed?: boolean;
    lastRunSummary: RunSummary | null;
    /**
     * The last few finished runs, newest first, bounded. `lastRunSummary` is the run you just
     * played; this is the record of the ones before it. Optional so an older save reads as an
     * empty history rather than as an invalid one.
     */
    runHistory?: RunHistoryRecord[];
    /** v3+ meta */
    playerStats?: PlayerStatsPersisted;
    unlocks?: string[];
    powersFtueSeen?: boolean;
    /** The menu's note on the helps for a weaker memory was put away (`memoryHelpNote.ts`). Absent until then. */
    memoryHelpNoteSeen?: boolean;
    /**
     * The ban list the player keeps in the Collection (`relic-ban-rules.ts`): relics a solo run's stops never shelve.
     * Each run holds it to its rules as it starts (`RunState.relicBans`). Absent when nothing is banned.
     */
    relicBans?: RelicId[];
    /**
     * The cosmetic the player picked for each slot in the Collection (`cosmetics.ts` `equipCosmetic`), the card back
     * among them. Absent until a first pick; a slot without one shows its default rule (`deriveCosmeticStates`).
     */
    equippedCosmetics?: Partial<Record<CosmeticSlot, CosmeticId>>;
}

/** A cosmetic's slot (`cosmetics.ts`): what part of the game it dresses. */
export type CosmeticSlot = 'title' | 'crest' | 'card_back';

/**
 * Steam Rich Presence, as sent to the friends list. Declared here rather than in `rich-presence.ts`
 * so `DesktopApi` can name it without contracts importing a module that imports contracts back.
 */
export type RichPresenceToken = '#Status_Menu' | '#Status_Run' | '#Status_Endless';

export interface RichPresenceState {
    readonly display: RichPresenceToken;
    readonly floor?: string;
    readonly mode?: string;
}

/**
 * The profile totals sent to Steam as stats at the end of a recorded run (SR-B4). Absolute values,
 * not increments: sending the same totals twice changes nothing, and main never lowers a stat, so a
 * fresh profile on a second machine cannot shrink what Steam already shows.
 */
export interface SteamRunStats {
    readonly runsFinished: number;
    readonly deepestFloor: number;
    readonly wardenClears: number;
}

/** A Steam leaderboard (SR-B5, `steam-leaderboards.ts`). */
export type SteamLeaderboardId = 'bestScore' | 'deepestFloor';

/**
 * One finished run offered to the Steam leaderboards (SR-B5). It carries the flags that decide
 * whether it may rank, so main can refuse it (`steamLeaderboardRunEligible`); `runKey` names the
 * run so a repeated send uploads nothing.
 */
export interface SteamLeaderboardRun {
    readonly runKey: string;
    readonly score: number;
    readonly floor: number;
    readonly testPace: boolean;
    readonly sharedTable: boolean;
    readonly practiceMode: boolean;
    readonly assisted: boolean;
    readonly debugUsed: boolean;
    readonly achievementsEnabled: boolean;
}

/** The day's counted attempt offered to its own Steam board (`daily-seed.ts`); main checks the day and the flags. */
export interface SteamDailyRun extends SteamLeaderboardRun {
    /** The UTC day, `YYYYMMDD`. */
    readonly dateKey: string;
    readonly rulesVersion: number;
}

/** Where the day's upload landed: the player's place and how many are on the board. */
export interface SteamDailyResult {
    readonly rank: number;
    readonly entries: number;
}

export interface SteamLeaderboardRow {
    readonly rank: number;
    /** Empty when Steam has not resolved the player's name yet. */
    readonly name: string;
    readonly score: number;
    readonly isPlayer: boolean;
}

/** One board's world top and the player's friends, as the records badge shows them. */
export interface SteamLeaderboardView {
    readonly boardId: SteamLeaderboardId;
    readonly world: readonly SteamLeaderboardRow[];
    readonly friends: readonly SteamLeaderboardRow[];
}

/**
 * Today's descent's own board (`DAILY_<YYYYMMDD>_R<rules>`, `daily-seed.ts`) as the game shows it: the day's
 * world top, the player's friends on it, and the player's own row wherever they rank.
 */
export interface SteamDailyBoardView {
    /** The UTC day, `YYYYMMDD`. */
    readonly dateKey: string;
    readonly rulesVersion: number;
    /** The day's top rows, in rank order; never more than `STEAM_LEADERBOARD_ROWS`. */
    readonly world: readonly SteamLeaderboardRow[];
    /** The player's friends on the day's board, the player kept in when below the cut. */
    readonly friends: readonly SteamLeaderboardRow[];
    /** The player's own row; null until they have posted the day. */
    readonly player: SteamLeaderboardRow | null;
    /** How many have posted the day, as Steam counts them; 0 when it cannot say. */
    readonly entries: number;
}

/**
 * Where a text field is, for Steam's floating on-screen keyboard (SR-C3): pixels from the top left
 * of the window's content, already multiplied by the device pixel ratio.
 */
export interface GamepadKeyboardRequest {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** A controller is plugged in: off a Deck, Steam's keyboard is only wanted then. */
    readonly padConnected: boolean;
}

/** Result of a Steam achievement activation attempt (renderer + main). */
export type AchievementUnlockResult =
    | { ok: true }
    | { ok: false; reason: 'not_connected' | 'steam_rejected' | 'persistence_error'; detail?: string };

/**
 * What earlier sessions left behind, so the player can find it. Crash logs never leave the machine,
 * which only helps if somebody can be told where they are.
 */
export interface CrashReportSummary {
    readonly count: number;
    /** Absolute path to the folder holding the logs. */
    readonly directory: string;
    readonly latestFileName: string | null;
}

/** Which renderer failure a report describes; mirrors the crash kinds the main process writes. */
export type RendererErrorKind = 'renderer_error' | 'renderer_window_error' | 'renderer_unhandled_rejection';

/** What the renderer knows about an error it just caught. Message and stack only; no paths. */
export interface RendererErrorReport {
    readonly message: string;
    readonly stack: string | null;
    /** React's component stack, which names the screen that failed. */
    readonly componentStack: string | null;
}

/**
 * What the save file holds now, against what the running game last loaded or wrote (SR-B3,
 * `src/main/save-file-guard.ts`). `reloaded`: Steam Cloud or another device replaced it, and this
 * is the save to load (this session's copy is kept beside it). `rewrite`: the file is gone or
 * damaged, so write the profile again. `unreadable`: a save this build cannot read replaced it.
 */
export type SaveFileCheckResult =
    | { readonly status: 'unchanged' | 'rewrite' | 'unreadable' }
    | { readonly status: 'reloaded'; readonly saveData: SaveData; readonly revision: number };

export interface DesktopApi {
    saveSettings: (settings: Settings) => Promise<unknown>;
    getSaveData: () => Promise<unknown>;
    /**
     * `revision` is the last one `checkSaveFile` handed over (0 before any): a snapshot made from a
     * profile that has since been replaced is kept aside, not written.
     */
    saveGame: (data: SaveData, revision?: number) => Promise<unknown>;
    /** Has the save changed on disk under the running game? (`SaveFileCheckResult`) */
    checkSaveFile: () => Promise<unknown>;
    /**
     * Sets an unreadable save aside and starts a fresh profile. Only reachable from the notice the
     * player sees when their save could not be read, and never destructive: the old file is kept.
     */
    recoverUnreadableSave: () => Promise<unknown>;
    /**
     * Records a render error the top-level boundary caught. Never throws to the caller: a failure
     * to write the report must not take out the screen that is already apologising for one.
     */
    reportRendererError: (report: RendererErrorReport, kind?: RendererErrorKind) => Promise<void>;
    /** Crash reports from earlier sessions, so Settings can say where to find them. */
    getCrashReportSummary: () => Promise<unknown>;
    /**
     * Opens the save file in the desktop's file manager, selected. Export, import and backup are
     * all "copy the file yourself", which needs the player to be able to find the file.
     */
    revealSaveFile: () => Promise<unknown>;
    unlockAchievement: (id: AchievementId) => Promise<unknown>;
    /** Publishes what the player is doing to their friends list; cosmetic and never awaited for correctness. */
    setRichPresence: (state: RichPresenceState) => Promise<void>;
    /** Sends the profile's run totals to Steam stats; fire-and-forget, a no-op outside Steam. */
    recordRunStats: (stats: SteamRunStats) => Promise<void>;
    /** Offers a finished run to the Steam leaderboards (SR-B5); main decides whether it ranks. A no-op outside Steam. */
    uploadLeaderboardRun: (run: SteamLeaderboardRun) => Promise<void>;
    /** A Steam board's world and friends rows; null outside Steam, where the browser record shows instead. */
    getLeaderboard: (boardId: SteamLeaderboardId) => Promise<SteamLeaderboardView | null>;
    /**
     * Offers the day's counted attempt to the day's own Steam board (`daily-seed.ts`). Resolves its place,
     * or null outside Steam, when the run may not rank, or when the board could not be reached.
     */
    uploadDailyRun: (run: SteamDailyRun) => Promise<SteamDailyResult | null>;
    /**
     * Today's descent's board for a day and rules version: the top rows, friends and the player's place. Null
     * outside Steam and in the demo, where the game shows a quiet line instead; never rejects in main.
     */
    getDailyLeaderboard: (dateKey: string, rulesVersion: number) => Promise<SteamDailyBoardView | null>;
    /**
     * Opens Steam's floating keyboard over a text field on a Deck or with a pad plugged in. Resolves
     * whether it was shown; false in a browser, outside Steam, or with a keyboard and mouse.
     */
    showGamepadKeyboard: (request: GamepadKeyboardRequest) => Promise<boolean>;
    isSteamConnected: () => Promise<unknown>;
    quitApp: () => Promise<void>;
    /**
     * Saves the results screen's run card (a 1200x630 PNG) where the player picks in a save dialog.
     * The renderer sends the bytes and a suggested name only; the path comes from the dialog.
     * Never rejects: it says whether the file was written, the dialog was dismissed, or it failed.
     */
    saveRunImage: (fileName: string, png: Uint8Array) => Promise<RunImageSaveResult>;
}

/** What became of a run card the player asked to save (`saveRunImage`). */
export type RunImageSaveResult = 'saved' | 'cancelled' | 'failed';
