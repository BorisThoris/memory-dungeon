import { tr } from './i18n';
import type { BoardState, RelicId, RunState } from './contracts';
import { descentActForLevel } from './floor-mutator-schedule';
import { countRelicUse, recordRelicTrigger, relicUsesThisFloor } from './relic-trigger-log';
import { runNonNegativeInteger } from './run-number-guards';
import { RELIC_STREAK_FROM } from './relic-streak-rules';

/**
 * **The relic rework** (rules 110, 2026-11-28): every relic a trade-off that pays within a floor or two.
 *
 * The relic-value report (`scripts/soak-relic-value.ts`) gave each rules-109 relic free at the first stop and
 * measured the floors it bought. Three research rules (`docs/product/PLAYER_RESEARCH_2026-11-27.md`) judged the
 * result: R7, no dominant or useless relic; R8, rework a weak relic rather than cut it; R9, a relic pays within a
 * floor or two of being bought. From rules 110:
 *
 * - **Moss Heart** (R9: it paid only after a miss and a Moss match on one floor, three floors on): a Moss match
 *   gives a life even when the bank is full, held above the cap for the floor, still `MOSS_HEART_LIVES` a floor.
 * - **Frenzy Dial** (R9: the Flurry starts past the Gate, so a Dial bought at the first stop waited six floors;
 *   R7: it bought a third of a floor): every pair grabbed in a Flurry holds a life, up to
 *   `DIAL_MAX_LIVES_FROM_110`, and the shelf offers it only at a stop whose next floor has a Flurry (`relicShelvedAt`).
 * - **Tallow Candle** (R7: its one light a floor bought nothing measurable): it lights the cards beside the
 *   floor's first `TALLOW_CANDLE_MATCHES` matches, one more for each rank, counted as matches made, so a pop does
 *   not spend it. Measured: three bought under a floor, five nearly four, four sits with the Hearts.
 * - **Long Look** (R7: a longer study buys nothing for a player who already studies every card, and the window
 *   is the longest on the floors where runs end): a floor's first `LONG_LOOK_MISSES` misses light where both
 *   cards' partners lie, until the next flip, one more miss for each rank. The study is what it is without it.
 * - **Deep Pockets** (R6, R9: the slot it adds paid in silence, and only on the floor a run ended): a miss paid
 *   from the life it adds says so (`effect: 'cap'`), the moment that life is spent.
 * - **Glass Crown** (R7: its price, a life off the cap, cost more depth than any relic bought): no longer costs a
 *   life; a miss breaking the streak is the price of the greed.
 *
 * Every effect is fixed (R3), acts on lives, mistakes or knowledge (R1) or is a score piece (R2), and records a
 * trigger the board shows (R6). Rules-109 runs read none of it.
 */
export const RELIC_REWORK_FROM = 110;

export const relicRework = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => (run.runRulesVersion ?? 0) >= RELIC_REWORK_FROM;

/** Rules 110: Flurry grabs per life the Frenzy Dial holds (rules 109: `DIAL_GRABS_PER_LIFE`). */
export const DIAL_GRABS_PER_LIFE_FROM_110 = 1;
/** Rules 110: the most lives the Frenzy Dial holds above the cap on a floor (rules 109: `DIAL_MAX_LIVES`). */
export const DIAL_MAX_LIVES_FROM_110 = 3;
/** Rules 110: matches a rank-1 Tallow Candle lights the cards beside, at the start of every floor; each rank adds one. */
export const TALLOW_CANDLE_MATCHES = 4;
/** Rules 110: misses a rank-1 Long Look answers on every floor; each rank adds one. */
export const LONG_LOOK_MISSES = 2;

type ReworkRun = Partial<Pick<RunState, 'relics' | 'runRulesVersion' | 'relicUsesThisFloor' | 'relicTriggers' | 'board' | 'lanternLitTileIds' | 'storePurchases'>>;

const holds = (run: ReworkRun, id: RelicId): boolean => (run.relics ?? []).includes(id);

/** Matches the Tallow Candle lights on a floor at `rank`, from rules 110. */
export const tallowCandleMatchesFrom110 = (rank: number): number => (rank > 0 ? TALLOW_CANDLE_MATCHES + rank - 1 : 0);

/** Misses Long Look answers on a floor at `rank`, from rules 110. */
export const longLookMissesFrom110 = (rank: number): number => (rank > 0 ? LONG_LOOK_MISSES + rank - 1 : 0);

/** The face-down partners of the cards a miss turned: where each one's pair lies. */
const partnersOf = (board: BoardState, ids: readonly string[]): string[] => {
    const turned = board.tiles.filter((tile) => ids.includes(tile.id));
    const partners = turned.flatMap((card) => board.tiles.filter((tile) => tile.id !== card.id && !ids.includes(tile.id) && tile.pairKey === card.pairKey && tile.state === 'hidden').map((tile) => tile.id));
    return [...new Set(partners)];
};

/**
 * Long Look, from rules 110: the run after a miss with the partners of the cards it turned lit until the next
 * flip (the lantern's field, `lantern-light-rules.ts`), on the floor's first `longLookMissesFrom110(rank)` misses.
 * `before` is the run as the turn was resolved: its flipped cards are the ones the miss turned. A miss that
 * ended the run lights nothing.
 */
export const applyLongLookMiss = <R extends ReworkRun>(before: ReworkRun, after: R, rank: number): R => {
    if (!relicRework(after) || !holds(after, 'long_look') || !after.board || relicUsesThisFloor(after, 'long_look') >= longLookMissesFrom110(rank)) return after;
    const turned = before.board?.flippedTileIds ?? [];
    const lit = new Set(after.lanternLitTileIds ?? []);
    const fresh = partnersOf(after.board, turned).filter((id) => !lit.has(id));
    if (fresh.length === 0) return after;
    return countRelicUse(recordRelicTrigger({ ...after, lanternLitTileIds: [...lit, ...fresh] }, { id: 'long_look', effect: 'reveal', amount: fresh.length, tileIds: fresh }), 'long_look');
};

/**
 * Deep Pockets, from rules 110: a miss the bank paid while it held more than the cap would be without the relic
 * was paid from the life the relic adds; the board says so. `left` is the bank before the miss, `capWithout` the
 * cap without Deep Pockets.
 */
export const recordDeepPocketsPaid = <R extends ReworkRun>(run: R, left: number, capWithout: number): R =>
    relicRework(run) && holds(run, 'deep_pockets') && left > capWithout ? recordRelicTrigger(run, { id: 'deep_pockets', effect: 'cap', amount: 1 }) : run;

/**
 * Whether a stop on `floor` may put the relic on its shelf. From rules 110 the Frenzy Dial waits for the stop
 * whose next floor has a Flurry (past the Gate, `flurry-rules.ts`): bought before, it could not pay for floors. From rules
 * 112 (`relic-streak-rules.ts`) the Dial answers the combo, which every floor has, and every stop may shelve it again.
 */
export const relicShelvedAt = (id: RelicId, floor: number, rulesVersion: number | undefined): boolean =>
    id !== 'frenzy_dial' || (rulesVersion ?? 0) < RELIC_REWORK_FROM || (rulesVersion ?? 0) >= RELIC_STREAK_FROM || descentActForLevel(runNonNegativeInteger(floor) + 1, rulesVersion).id !== 'gate';

/** What the relics reworked at rules 110 say, one clause each (R4). */
export const RELIC_BODIES_FROM_110: Readonly<Partial<Record<RelicId, string>>> = {
    moss_heart: tr.s('A Moss match gives you a life, above your cap if your bank is full, twice a floor.'),
    frenzy_dial: tr`Every pair you grab in a Flurry holds a life above your cap for the floor, up to ${DIAL_MAX_LIVES_FROM_110}.`,
    tallow_candle: tr`Your first ${TALLOW_CANDLE_MATCHES} matches on every floor light the face-down cards beside them until your next flip.`,
    long_look: tr`Your first ${LONG_LOOK_MISSES} misses on every floor light where both cards’ partners lie until your next flip.`
    // Deep Pockets says what it said: the life it adds is the same life, now shown when it is spent.
};
