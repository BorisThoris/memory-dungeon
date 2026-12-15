import { GAME_RULES_VERSION, type RelicId, type RunState } from './contracts';
import { RELIC_REWORK_FROM } from './relic-rework-rules';
import { RELIC_STREAK_FROM } from './relic-streak-rules';
import { RELIC_POOL_FROM } from './relic-pool-rules';

/**
 * **Relics that decide the run** (rules 109, 2026-11-27).
 *
 * The store ablation (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`) found that turning the store off
 * left soak depth where it was: most relics multiplied score, and in the Descent score does not end a run -
 * the miss bank does. A probe the same day found why bought lives did not help either: players open nearly
 * every floor with a full bank, and a run ends on one floor whose misses run past the cap. So a relic adds
 * depth only by changing **lives within a floor or the cap** (`lives`), **what a miss costs** (`mistakes`),
 * or **what the player knows** (`knowledge`), which lowers how often they miss.
 *
 * Every relic the rules-109 shelf sells is described here, and `relic-design-rules.test.ts` holds the pool
 * to the research rules (`docs/product/PLAYER_RESEARCH_2026-11-27.md`):
 * - R2: pure score relics are under a fifth of the pool, kept as rare greed pieces.
 * - R3: under a fifth of the pool has a chance-based trigger; effects are fixed, the shelf is random.
 * - R4: the body is one clause (no more than one full stop) for every relic that is not marked `buildAround`.
 * - R10: a relic that can cost the player is a `trade` (a fixed price, paid whatever happens) or a `gamble`
 *   (a cost that depends on how the floor goes). A gamble pays at least 3 for every 1 it can take, and the shelf
 *   offers it only on a streak, when players take more risk (Tomé et al. 2020). The rules-109 pool has no gamble;
 *   the first one must carry its numbers here, and the test holds them.
 * - R15: the text is honest: it never names a fixed number of lives, since the cap grows with the floor.
 */
export const RELICS_DECIDE_FROM = 109;

export const relicsDecide = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => (run.runRulesVersion ?? 0) >= RELICS_DECIDE_FROM;

/** What a relic changes, first: the thing it is bought for. */
export type RelicActsOn = 'lives' | 'mistakes' | 'knowledge' | 'gold' | 'score';

export interface RelicDesign {
    actsOn: RelicActsOn;
    /** True when the trigger is a dice roll ("20% chance to"); R3 wants this rare. */
    chance: boolean;
    /** A build-around piece, allowed a longer body (R4). */
    buildAround?: true;
    /** What the relic can cost the player (R10): a fixed `trade`, or a `gamble` that depends on play. */
    downside?: 'trade' | 'gamble';
    /** A gamble's terms (R10): what it pays per unit it can take, and whether the shelf waits for a streak. */
    gamble?: { winPerLoss: number; offeredOnStreak: boolean };
}


/**
 * The rules-109 shelf's relics and what each acts on. A relic sold from rules 109 must have an entry; the
 * Miser's Purse is found in a Curio, never sold, and is listed for completeness.
 */
export const RELIC_DESIGN: Readonly<Partial<Record<RelicId, RelicDesign>>> = {
    deep_pockets: { actsOn: 'lives', chance: false },
    long_look: { actsOn: 'knowledge', chance: false },
    tallow_candle: { actsOn: 'knowledge', chance: false },
    gilded_chain: { actsOn: 'gold', chance: false },
    misers_purse: { actsOn: 'gold', chance: false, buildAround: true, downside: 'trade' },
    cinder_heart: { actsOn: 'knowledge', chance: false },
    tide_heart: { actsOn: 'mistakes', chance: false },
    moss_heart: { actsOn: 'lives', chance: false },
    bone_heart: { actsOn: 'knowledge', chance: false },
    frenzy_dial: { actsOn: 'lives', chance: false },
    minted_halo: { actsOn: 'score', chance: false, buildAround: true },
    glass_crown: { actsOn: 'score', chance: false, buildAround: true, downside: 'trade' },
    interest_coin: { actsOn: 'gold', chance: false },
    second_wind: { actsOn: 'mistakes', chance: false }
};

/**
 * What the relic rework changes in the table (rules 110, `relic-rework-rules.ts`): the Glass Crown no longer takes a
 * life off the cap, so it can cost the player nothing but the streak a miss breaks - no `downside` (R10).
 */
export const RELIC_DESIGN_FROM_110: Readonly<Partial<Record<RelicId, RelicDesign>>> = {
    ...RELIC_DESIGN,
    glass_crown: { actsOn: 'score', chance: false, buildAround: true }
};

/**
 * Relics on a streak (rules 112, `relic-streak-rules.ts`): the Gambler's Purse is the pool's first gamble (R10). Its
 * `winPerLoss` is the soak's measure, rounded down from the lowest player and seed base (`yarn soak --relic-value`), counted
 * the strict way: lives the Purse won that a miss then spent, against lives lost to misses at Sharp (3.65:1 at the lowest;
 * 7.9:1 counting every life won).
 */
export const RELIC_DESIGN_FROM_112: Readonly<Partial<Record<RelicId, RelicDesign>>> = {
    ...RELIC_DESIGN_FROM_110,
    gamblers_purse: { actsOn: 'lives', chance: false, downside: 'gamble', gamble: { winPerLoss: 3, offeredOnStreak: true } }
};

/**
 * The relic pool (rules 114, `relic-pool-rules.ts`): what each roster relic acts on, read by the soak's buyers and its
 * value report. Hot Streak is the pool's second gamble (its loss is gold at Fever); its `winPerLoss` is the R10 floor, a
 * target for its owner to measure (`yarn soak --relic-value`), and like the Purse the shelf offers it only on a streak.
 */
export const RELIC_DESIGN_FROM_114: Readonly<Partial<Record<RelicId, RelicDesign>>> = {
    ...RELIC_DESIGN_FROM_112,
    heavy_mallet: { actsOn: 'gold', chance: false },
    lead_apron: { actsOn: 'mistakes', chance: false },
    conduit_lens: { actsOn: 'lives', chance: false },
    conduit_coil: { actsOn: 'knowledge', chance: false },
    stasis_anchor: { actsOn: 'knowledge', chance: false },
    stasis_seal: { actsOn: 'gold', chance: false },
    echo_bell: { actsOn: 'knowledge', chance: false },
    echo_drum: { actsOn: 'mistakes', chance: false },
    chalk_mark: { actsOn: 'knowledge', chance: false },
    whisper_coin: { actsOn: 'knowledge', chance: false },
    spyglass: { actsOn: 'knowledge', chance: false },
    cartographers_pin: { actsOn: 'knowledge', chance: false },
    cornerstone: { actsOn: 'gold', chance: false },
    keystone: { actsOn: 'lives', chance: false, buildAround: true },
    hot_streak: { actsOn: 'gold', chance: false, downside: 'gamble', gamble: { winPerLoss: 3, offeredOnStreak: true } },
    blood_price: { actsOn: 'gold', chance: false },
    mend_thread: { actsOn: 'lives', chance: false },
    clean_sweep: { actsOn: 'gold', chance: false },
    // Rules 117, the wayfinding family (`relic-pool-wayfinding.ts`): never shelved or held on older rules.
    compass_needle: { actsOn: 'knowledge', chance: false },
    scouts_cord: { actsOn: 'mistakes', chance: false },
    // Rules 118, the wayfinding family's second batch.
    plumb_line: { actsOn: 'mistakes', chance: false },
    masons_square: { actsOn: 'knowledge', chance: false },
    lodestone: { actsOn: 'knowledge', chance: false },
    // Rules 119, the kindling family (`relic-pool-kindling.ts`). A pop takes pairs without a turn, so the two pop relics
    // act on lives within a floor, as the combo-link relics (Conduit Lens, Keystone) do. The Powder Keg is the pool's
    // third gamble (its loss is a miss at Fever); its `winPerLoss` is the R10 floor, measured in the rules-119 section.
    bellows: { actsOn: 'knowledge', chance: false },
    fuse_cord: { actsOn: 'lives', chance: false },
    powder_keg: { actsOn: 'lives', chance: false, downside: 'gamble', gamble: { winPerLoss: 3, offeredOnStreak: true } },
    // Rules 120, the workshop family (`relic-pool-workshop.ts`). The Spade takes a pair without a turn, as a pop does,
    // so it acts on lives within a floor, as the Fuse Cord does.
    jewelers_loupe: { actsOn: 'knowledge', chance: false },
    gravediggers_spade: { actsOn: 'lives', chance: false },
    almanac: { actsOn: 'knowledge', chance: false },
    // Rules 123 (built as 121), the loom family (`relic-pool-loom.ts`). The Knot (rules 125) puts a spent miss back, or holds a
    // free miss on a full bank, so it acts on lives within a floor; the Pendulum and the Chain show cards.
    kinship_knot: { actsOn: 'lives', chance: false },
    pendulum: { actsOn: 'knowledge', chance: false },
    surveyors_chain: { actsOn: 'knowledge', chance: false },
    // Rules 126, the harvest family (`relic-pool-harvest.ts`). A reap takes a pair without a turn, as the Spade's dig and a
    // pop do, so each acts on lives within a floor.
    scythe: { actsOn: 'lives', chance: false },
    sickle: { actsOn: 'lives', chance: false },
    gleaners_basket: { actsOn: 'lives', chance: false },
    // Rules 127, the forge family (`relic-pool-forge.ts`). A strike takes a pair without a turn, as a reap does, so each
    // acts on lives within a floor.
    flint: { actsOn: 'lives', chance: false },
    anvil: { actsOn: 'lives', chance: false },
    quench_tongs: { actsOn: 'lives', chance: false }
};

/** A relic's design on the run's rules (the current rules when none is given). */
export const relicDesign = (id: RelicId, rulesVersion: number = GAME_RULES_VERSION): RelicDesign | undefined =>
    (rulesVersion >= RELIC_POOL_FROM ? RELIC_DESIGN_FROM_114 : rulesVersion >= RELIC_STREAK_FROM ? RELIC_DESIGN_FROM_112 : rulesVersion >= RELIC_REWORK_FROM ? RELIC_DESIGN_FROM_110 : RELIC_DESIGN)[id];
