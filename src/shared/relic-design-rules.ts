import type { RelicId, RunState } from './contracts';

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
    misers_purse: { actsOn: 'gold', chance: false, buildAround: true },
    cinder_heart: { actsOn: 'knowledge', chance: false },
    tide_heart: { actsOn: 'mistakes', chance: false },
    moss_heart: { actsOn: 'lives', chance: false },
    bone_heart: { actsOn: 'knowledge', chance: false },
    frenzy_dial: { actsOn: 'lives', chance: false },
    minted_halo: { actsOn: 'score', chance: false, buildAround: true },
    glass_crown: { actsOn: 'score', chance: false, buildAround: true },
    interest_coin: { actsOn: 'gold', chance: false },
    second_wind: { actsOn: 'mistakes', chance: false }
};

export const relicDesign = (id: RelicId): RelicDesign | undefined => RELIC_DESIGN[id];
