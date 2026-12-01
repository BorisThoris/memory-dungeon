import type { RelicId, RunState } from './contracts';
import { runNonNegativeInteger } from './run-number-guards';
import type { RelicRarity } from './stop-choice-rules';

/**
 * **One upgrade path a player can name** (rules 116, 2026-11-30; ST-6 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`).
 *
 * Up to rules 115 four relics grew three ways at once: a camp relic's **ranks** were bought one by one beside it (a row
 * always on the stop since rules 113), a relic that grows **awakened** on the clear, and two relics **fused** or
 * **evolved** at the stop. From rules 116 a ranked relic's strength is its **rarity** on the shelf: "a rare Long Look is
 * the rank-3 one".
 *
 * - **The ranked relics** (`RANKED_RELIC_IDS`): Long Look, Deep Pockets, Gilded Chain and the Tallow Candle, the four the
 *   camp ranked (`campUpgradeIdsFor`). Each still has three strengths (`campUpgradeBenefit`, unchanged); the shelf decides
 *   which one is on offer: common is rank 1, uncommon rank 2, rare rank 3 (`RANK_OF_RARITY`).
 * - **The shelf** draws a ranked relic in any of the three rarities: it sits in its own rarity's bucket as before, and in
 *   each other bucket the four share one place (`drawStopShelfRanked`), so the rare relics keep their share of the shelf;
 *   the bucket it was drawn from is the rank it is offered at (`stopOfferRanks`). A shelf never
 *   shows one relic twice, and never a relic the run holds, so a held relic is never offered stronger: no rank is ever
 *   bought again. A relic set aside keeps the rarity it was drawn at.
 * - **The price** of an offer is what its rank cost on its own at rules 115 (`rankedOfferListedPrice`): a rare Long Look
 *   costs what its third rank did, 2.5 times a common one. Measured on 200 seeds against two dearer curves (the three ranks'
 *   sum, and the first rank's price times the rank): at the sum no rare offer was ever affordable as a stop opened and an
 *   uncommon one 4% of the time; at this price 18% and 5%, and the informed players' store gain is the bump's.
 * - **Evolutions are retired** from rules 116 (`relic-evolution-rules.ts`, `EVOLUTIONS_RETIRED_FROM`): measured with the fold,
 *   two ingredients at rank 2 met in under one careful run in ten.
 * - **Bought**, the relic holds the offer's rank to the end of the run (read by `relicRank`, so the miss bank, the Candle
 *   and every other reader are untouched); Deep Pockets restores a miss for every rank, as three rank purchases did.
 *
 * Every switch reads `rarityRanks`, so rules-115 runs replay exactly.
 */
export const RARITY_RANKS_FROM = 116;

export const rarityRanks = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= RARITY_RANKS_FROM;

/** The relics with ranks, as the camp sold them from rules 77 (`CAMP_UPGRADE_IDS_WITH_CANDLE`; a test holds the two equal). */
export const RANKED_RELIC_IDS: readonly RelicId[] = ['long_look', 'deep_pockets', 'gilded_chain', 'tallow_candle'];

/** Whether the run's rules offer `id` at a rarity that sets its rank. */
export const isRankedOffer = (run: Partial<Pick<RunState, 'runRulesVersion'>>, id: string): id is RelicId =>
    rarityRanks(run) && (RANKED_RELIC_IDS as readonly string[]).includes(id);

export const RANK_OF_RARITY: Readonly<Record<RelicRarity, number>> = { common: 1, uncommon: 2, rare: 3 };

/** The rarity a rank is offered at: 1 common, 2 uncommon, 3 rare. */
export const rarityOfRank = (rank: number): RelicRarity => (rank >= 3 ? 'rare' : rank === 2 ? 'uncommon' : 'common');

/** The rank a shelf offers the ranked relic at (`stopOfferRanks`), 1 to 3; 1 when the shelf names none (a relic given). */
export const offerRank = (run: Partial<Pick<RunState, 'stopOfferRanks'>>, id: RelicId): number =>
    Math.min(3, Math.max(1, runNonNegativeInteger(run.stopOfferRanks?.[id] ?? 1)));

/** The rank the relic set aside at this stop was offered at, for the next stop's shelf (rules 116); undefined otherwise. */
export const stopSetAsideRank = (run: Partial<Pick<RunState, 'runRulesVersion' | 'stopSetAside' | 'stopOfferRanks'>>): number | undefined =>
    run.stopSetAside && isRankedOffer(run, run.stopSetAside) ? offerRank(run, run.stopSetAside) : undefined;

/** The listed price of a ranked offer before the act's scaling: what its rank cost on its own at rules 115 (`base + step * (k - 1)`). */
export const rankedOfferListedPrice = (basePrice: number, priceStep: number, rank: number): number => {
    const ranks = Math.min(3, Math.max(1, Math.floor(rank)));
    return basePrice + priceStep * (ranks - 1);
};

