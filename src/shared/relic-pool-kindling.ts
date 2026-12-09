import type { ChainTier } from './chain-tier-rules';
import { runChainTier } from './chain-tier-rules';
import { COMBO_HEAT_STAGE_FROM, comboHeatStage, type ComboHeatStage } from './combo-heat-rules';
import type { RelicId, RunState } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';
import { recordRelicTrigger } from './relic-pool-hooks';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **The relic pool, kindling family** (rules 119; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 119"). The
 * competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, sections 2-4) asks for a pool that makes runs feel
 * different, not only a longer one. The wayfinding family (`relic-pool-wayfinding.ts`) reads the board's lines; this one
 * reads the fire: the combo's heat, the ladder's rungs and the pop. None pays gold, none runs on a clock, and each acts
 * on what a floor is cleared with (pairs taken without a turn, and cards shown beside a match).
 *
 * - **Bellows** (knowledge): the combo's heat perks (`combo-heat-perks.ts`) count one stage hotter from Warm. A match at
 *   Warm lights the card beside it as Hot would; at Hot it lights two and pops a pair wider, as Blazing would; at
 *   Blazing it reaches as Inferno would. The Zone still opens at Inferno itself: Bellows heats the perks, not the combo.
 * - **Fuse Cord** (knowledge, a turn's choice): the first match of each floor pops one rung higher on the ladder
 *   (`chain-tier-rules.ts`): no rung pops as Clean, Clean as Sharp, Sharp as Fever; on a realm floor, where the pop is
 *   the reaction's, a reaction it sets off takes `FUSE_CORD_REACTION_PAIRS` more. It asks which pair to open a floor
 *   on: the one sitting in the biggest clump of its own element.
 * - **Powder Keg** (mistakes, a gamble): at Fever a match's pop may take `POWDER_KEG_PAIRS` more pairs, and a miss at
 *   Fever costs one more from the bank. It pays on the floors a run is hot and costs on the turn the fire goes out.
 *
 * Each is gated twice: on its rules version (`KINDLING_POOL_FROM`, read by `relic-pool-rules.ts` through
 * `RELIC_POOL_FROM_BY_ID`) and on readiness (`KINDLING_POOL_READY`). Rules 118 and older never shelve, gift or fire any
 * of them. Two act inside the pop and the heat, which the relic seam does not dispatch: `combo-heat-perks.ts` and
 * `chunk-break-rules.ts` ask `relic-pool-rules.ts` whether the relic is live, and read the numbers here.
 */
export const KINDLING_POOL_FROM = 119;

/** Pairs the Fuse Cord adds to the floor's first match when its pop is a realm's reaction (sized per element, not by rung). */
export const FUSE_CORD_REACTION_PAIRS = 1;

/** Pairs a Fever pop may take above its cap while the Powder Keg is held. */
export const POWDER_KEG_PAIRS = 2;

/** What a miss at Fever costs on top while the Powder Keg is held. */
export const POWDER_KEG_MISS_COST = 1;

const HEAT_ORDER: readonly ComboHeatStage[] = ['cold', 'warm', 'hot', 'blazing', 'inferno', 'legendary'];

/**
 * The heat the perks read with the Bellows held: one stage hotter from Warm (Cold stays cold; Legendary is the top).
 * Pure; the caller decides whether the Bellows is live.
 */
export const bellowsHeatStage = (combo: number): ComboHeatStage => {
    const stage = comboHeatStage(combo);
    const index = HEAT_ORDER.indexOf(stage);
    return index <= 0 ? stage : (HEAT_ORDER[Math.min(HEAT_ORDER.length - 1, index + 1)] ?? stage);
};

/** The combo the Bellows makes the perks read: the opening combo of the stage one hotter, or the combo itself. */
export const bellowsPerkCombo = (combo: number): number => {
    const at = runNonNegativeInteger(combo);
    const stage = bellowsHeatStage(at);
    return stage === 'cold' ? at : Math.max(at, COMBO_HEAT_STAGE_FROM[stage]);
};

const TIER_ORDER: readonly ChainTier[] = ['none', 'clean', 'sharp', 'fever'];

/** The rung one higher on the ladder (Fever stays Fever): what the Fuse Cord pops the floor's first match at. */
export const fuseCordTier = (tier: ChainTier): ChainTier => TIER_ORDER[Math.min(TIER_ORDER.length - 1, TIER_ORDER.indexOf(tier) + 1)] ?? tier;

/** Whether this match is the floor's first (the Fuse Cord's): no match resolved yet this floor, and not a Zone's replay. */
export const fuseCordFirstMatch = (run: Partial<Pick<RunState, 'matchResolutionsThisFloor' | 'zoneReplaying' | 'holding'>>): boolean =>
    runNonNegativeInteger(run.matchResolutionsThisFloor) === 0 && run.zoneReplaying !== true && !run.holding;

const atFever = (run: RunState): boolean => runChainTier(run) === 'fever';

const bellows: RelicPoolHook = {
    id: 'bellows',
    // A match at Warm or hotter: the perks read one stage up, and the cards the afterglow lit are shown as its doing.
    onMatch: (run, { before, clears }) => {
        if (clears || run.zoneReplaying === true) return run;
        const combo = runNonNegativeInteger(before.stats?.currentStreak);
        if (bellowsHeatStage(combo) === comboHeatStage(combo)) return run;
        const lit = (run.lanternLitTileIds ?? []).filter((id) => !(before.lanternLitTileIds ?? []).includes(id));
        return lit.length > 0 ? recordRelicTrigger(run, { id: 'bellows', effect: 'light', amount: lit.length, tileIds: lit }) : run;
    }
};

const fuseCord: RelicPoolHook = {
    id: 'fuse_cord',
    // The floor's first match: when the raised rung took pairs the plain one would not, the board is told how many.
    onMatch: (run, { relicPop }) => (relicPop?.id === 'fuse_cord' && relicPop.pairs > 0 ? recordRelicTrigger(run, { id: 'fuse_cord', effect: 'pop', amount: relicPop.pairs }) : run)
};

const powderKeg: RelicPoolHook = {
    id: 'powder_keg',
    // A Fever pop that took more than its cap: the pairs above it are the Keg's.
    onMatch: (run, { relicPop }) => (relicPop?.id === 'powder_keg' && relicPop.pairs > 0 ? recordRelicTrigger(run, { id: 'powder_keg', effect: 'pop', amount: relicPop.pairs }) : run),
    missCost: (before, _after, charged) => (atFever(before) ? charged + POWDER_KEG_MISS_COST : charged),
    onMiss: (run, { before, forgiven }) => (atFever(before) && forgiven !== true ? recordRelicTrigger(run, { id: 'powder_keg', effect: 'loss', amount: POWDER_KEG_MISS_COST }) : run)
};

/** The relics of this family that ship from rules 119 (`KINDLING_POOL_FROM`); empty while they are measured. */
export const KINDLING_POOL_READY: readonly RelicId[] = ['bellows'];

/** One entry per relic of this family, keyed by its id. */
export const KINDLING_POOL_HOOKS: readonly RelicPoolHook[] = [bellows, fuseCord, powderKeg];
