import type { RunState } from './contracts';
import type { DescentActId } from './floor-mutator-schedule';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **Gold is scarce again** (rules 111, 2026-11-28; ST-2 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`).
 *
 * Measured at rules 110 (`yarn soak --ablate-store`, ST-1's report): the informed players reached every stop holding
 * 5 to 300 times the median relic price, so no price ever bound and the fourth relic was held from the second stop;
 * the combo - the part of the game the owner calls solid - paid 5% of the gold. More than half came from the board
 * (the realm's harvests, cuts, douses and reactions, about 30 gold a floor), most of the rest from the floor clear,
 * multiplied by the relic build (rules 101) and the Miser's Purse. The realm's payouts are written into its rules and
 * its words ("+2 gold", "2-gold blooms"), so rules 111 leaves them as they are and moves the rest:
 *
 * - **The build multiplies score only** (`buildPaidGold` stops multiplying gold).
 * - **The combo is the purse**: each rung climbed pays `COMBO_RUNG_GOLD_FROM_111`, and the clear pays
 *   `COMBO_CLEAR_GOLD_PER_STEP` for every step of the best rung the floor reached (`comboClearSteps`: Clean one, Sharp
 *   two, Fever three, then one for every rung past Fever, without end). The clear's flat base and tier gold go; the
 *   turns under par stay (`scarceParGold`).
 * - **Prices are set against that purse** (`scarceStorePrice`): a relic's price is `RELIC_PRICE_SCALE` times its old figure
 *   and a supply's `SUPPLY_PRICE_SCALE` times, and climbs by act (`PRICE_FACTOR_BY_ACT`), as the boards and the purse grow.
 * - **Interest is a rule of the stop**: every stop pays one gold for every `STOP_INTEREST_PER` held as it opens, up to
 *   `STOP_INTEREST_CAP`, so saving is a choice. The Interest Coin, whose rule this was, is reworked (R8): with it,
 *   every floor's clear pays that interest (`clearInterestFor`), so it pays back on the next floor (R9).
 *
 * Rules-110 runs replay exactly: every switch reads `scarceGold`.
 */
export const SCARCE_GOLD_FROM = 111;

export const scarceGold = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= SCARCE_GOLD_FROM;

/** Gold for each rung the combo climbs (rules 106 paid one). */
export const COMBO_RUNG_GOLD_FROM_111 = 2;
/** Gold the clear pays for every step of the floor's best rung. */
export const COMBO_CLEAR_GOLD_PER_STEP = 3;
/** The most the turns under par add to a clear. */
export const SCARCE_PAR_GOLD_CAP = 3;
/** A relic's price on the shelf, against rules 110's. */
export const RELIC_PRICE_SCALE = 9;
/** A miss's, a peek's, a bomb's and a shuffle's: lower, since they are what a short run needs now. */
export const SUPPLY_PRICE_SCALE = 5;
/** The stop's interest: a gold for every this many held, up to the cap. */
export const STOP_INTEREST_PER = 5;
export const STOP_INTEREST_CAP = 10;

/** Prices by act against the Gate's: picked by soak (`yarn soak --ablate-store`, ST-1's report) so a stop opens holding about 1.5 relics' worth. */
export const PRICE_FACTOR_BY_ACT: Readonly<Record<DescentActId | 'endless', number>> = {
    gate: 1,
    living_dungeon: 2,
    deep: 3.5,
    abyss: 4,
    endless: 5
};

/** What the combo's best rung pays on the clear, before a realm's weather and the Miser's Purse multiply the clear. */
export const comboClearGold = (steps: number): number => runNonNegativeInteger(steps) * COMBO_CLEAR_GOLD_PER_STEP;

/** The gold a clear pays for the turns it came in under par. */
export const scarceParGold = (turnsUnderPar: number): number => Math.min(SCARCE_PAR_GOLD_CAP, runNonNegativeInteger(turnsUnderPar));

/** The stop's interest on `gold` held: one for every `STOP_INTEREST_PER`, up to `STOP_INTEREST_CAP`. */
export const stopInterestFor = (gold: number): number => Math.min(STOP_INTEREST_CAP, Math.floor(runNonNegativeInteger(gold) / STOP_INTEREST_PER));

/** A price on the shelf of a stop in `act`: rules 110's figure, scaled for a relic or a supply and multiplied by the act's factor, rounded up; as it was before rules 111. */
export const scarceStorePrice = (run: Partial<Pick<RunState, 'runRulesVersion'>>, price: number, act: DescentActId | 'endless', relic: boolean): number =>
    scarceGold(run) ? Math.ceil(price * (relic ? RELIC_PRICE_SCALE : SUPPLY_PRICE_SCALE) * PRICE_FACTOR_BY_ACT[act]) : price;
