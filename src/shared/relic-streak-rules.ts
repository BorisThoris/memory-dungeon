import { tr } from './i18n';
import type { ChainTier } from './chain-tier-rules';
import { runChainTier } from './chain-tier-rules';
import type { RelicId, RunState, TileSuit } from './contracts';
import { countRelicUse, recordRelicTrigger, relicUsesThisFloor } from './relic-trigger-log';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **Relics on a streak** (rules 112, 2026-11-29): the research rules each relic still broke after rules 111, and
 * the first gamble (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Where the research rules stand after rules 111").
 *
 * Measured with the relic-value report (`yarn soak --relic-value`), per player and on two seed bases:
 *
 * - **Tide Heart** (R9: it paid in a median 3 floors for the average player, 4 for the careful one). Every floor after the
 *   first stop deals Tide cards (200 of 200 floors 4 to 8 held two to six Tide pairs), so a shelf rule would not have
 *   helped: what was rare was the miss - the careful player missed at all on one floor 4 in nine. From rules 112 it also
 *   pays on the Tide match, which comes about twice a floor: it forgives a floor's first Tide miss (two before), and a
 *   floor's first Tide match shows a face-down Tide pair until the next flip. Tried alone (two pairs shown, no miss
 *   forgiven) it measured under a floor for both players, the interval reaching zero; with two misses forgiven as well,
 *   +2.25 floors for the average player, at the edge of dominant; with one, +1.88 and +1.13 on the two seed bases.
 *   It is not Second Wind (one free miss a floor, any miss) and not the Moss Heart (a life on its match).
 * - **Frenzy Dial** (R7: useless for the average player, +0.16 floors). The Flurry starts past the Gate, so the Dial
 *   waited for the third stop, and the average player's run ends a few floors later. From rules 112 it answers the
 *   combo, which every floor has: every `DIAL_MATCHES_PER_LIFE` matches in a row hold a life above the cap for the
 *   floor, up to `DIAL_MAX_LIVES_FROM_112`, and the shelf offers it from the first stop.
 * - **Tallow Candle** (R7: dominant for the average player on one seed base): it lights beside a floor's first
 *   `TALLOW_CANDLE_MATCHES_FROM_112` matches rather than four, one more for each rank, as before.
 * - **Gambler's Purse** (R10, new): a floor cleared with the combo at Sharp or better holds `GAMBLERS_PURSE_LIVES` lives
 *   above the cap on the next floor; a miss made at Sharp or better costs `GAMBLERS_PURSE_EXTRA_COST` more. Its cost
 *   depends on how the player plays, not on a die (R3), the win is priced above the loss (R10: players take a gamble
 *   only well above even), and the shelf offers it only on a streak: at a stop whose floor was cleared without a miss.
 *
 * Every switch reads `relicStreak`, so rules-111 runs replay exactly.
 */
export const RELIC_STREAK_FROM = 112;

export const relicStreak = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= RELIC_STREAK_FROM;

/** The Tide misses the Heart forgives a floor from rules 112 (rules 109's `TIDE_HEART_FREE_MISSES` before). */
export const TIDE_HEART_FREE_MISSES_112 = 1;
/** Tide matches a floor that show a face-down Tide pair (rules 112), beside the Tide misses it forgives. */
export const TIDE_HEART_PAIRS_SHOWN = 1;
/** Matches in a row per life the Frenzy Dial holds above the cap (rules 112). */
export const DIAL_MATCHES_PER_LIFE = 3;
/** The most lives the Frenzy Dial holds above the cap on a floor (rules 112). */
export const DIAL_MAX_LIVES_FROM_112 = 2;
/** Matches a rank-1 Tallow Candle lights the cards beside (rules 112; each rank adds one). */
export const TALLOW_CANDLE_MATCHES_FROM_112 = 3;
/** Cards the Tallow Candle lights beside each match it lights (rules 112; the lantern's three before). */
export const TALLOW_CANDLE_LIT_FROM_112 = 3;
/** Lives the Gambler's Purse holds above the cap on the floor after a clear at Sharp or better. */
export const GAMBLERS_PURSE_LIVES = 2;
/** What a miss made at Sharp or better costs more while the Gambler's Purse is held. */
export const GAMBLERS_PURSE_EXTRA_COST = 1;

/** The gamble: sold from rules 112 only, and only on a streak (`streakRelicOffered`). */
export const GAMBLERS_PURSE_RELIC = {
    id: 'gamblers_purse' as const,
    title: tr.s('Gambler’s Purse'),
    body: tr`Clear a floor at Sharp or better and the next floor holds ${GAMBLERS_PURSE_LIVES} more lives above your cap; a miss at Sharp or better costs a life more.`,
    price: 10
};

/** What the relics recast at rules 112 say, one clause each (R4). */
export const RELIC_BODIES_FROM_112: Readonly<Partial<Record<RelicId, string>>> = {
    // One miss and one pair (`TIDE_HEART_FREE_MISSES_112`, `TIDE_HEART_PAIRS_SHOWN`): the words say "first" for both.
    tide_heart: tr.s('Your first miss each floor that turns a Tide card costs no life, and your first Tide match each floor shows a face-down Tide pair until your next flip.'),
    frenzy_dial: tr`Every ${DIAL_MATCHES_PER_LIFE} matches in a row hold a life above your cap for the floor, up to ${DIAL_MAX_LIVES_FROM_112}.`,
    tallow_candle: tr`Your first ${TALLOW_CANDLE_MATCHES_FROM_112} matches on every floor light the face-down cards beside them until your next flip.`,
    gamblers_purse: GAMBLERS_PURSE_RELIC.body
};

type StreakRun = Partial<Pick<RunState, 'relics' | 'runRulesVersion' | 'relicUsesThisFloor' | 'relicLivesHeldThisFloor' | 'tideHeartShownThisFloor' | 'relicTriggers' | 'board' | 'lanternLitTileIds' | 'runSeed' | 'turnsThisFloor'>>;

const holds = (run: Pick<StreakRun, 'relics'>, id: RelicId): boolean => (run.relics ?? []).includes(id);

/** Matches the Tallow Candle lights on a floor at `rank`, from rules 112. */
export const tallowCandleMatchesFrom112 = (rank: number): number => (rank > 0 ? TALLOW_CANDLE_MATCHES_FROM_112 + rank - 1 : 0);

/**
 * Whether a stop may put a streak relic on its shelf: from rules 112 the Gambler's Purse waits for a stop whose floor was
 * cleared without a miss (R10: a gamble is offered on a streak). Every other relic is unaffected.
 */
export const streakRelicOffered = (id: RelicId, rulesVersion: number | undefined, onStreak: boolean): boolean =>
    id !== 'gamblers_purse' || (runNonNegativeInteger(rulesVersion) >= RELIC_STREAK_FROM && onStreak);

/** Whether the floor just cleared is a streak the stop answers: cleared without a miss. */
export const clearedOnStreak = (run: Partial<Pick<RunState, 'lastLevelResult'>>): boolean => run.lastLevelResult?.perfect === true;

// ---- Tide Heart ----

/**
 * The Tide Heart, from rules 112: the run after a Tide match with one face-down Tide pair shown until the next flip (the
 * lantern's field, like the Bone Heart's card), on the floor's first `TIDE_HEART_PAIRS_SHOWN` Tide matches. The pair is
 * drawn from the run's seed, the floor and the turn; with none left face down, nothing is shown and nothing is spent.
 */
export const applyTideHeartMatch = <R extends StreakRun>(run: R, suit: TileSuit | null | undefined): R => {
    if (!relicStreak(run) || suit !== 'tide' || !holds(run, 'tide_heart') || !run.board || runNonNegativeInteger(run.tideHeartShownThisFloor) >= TIDE_HEART_PAIRS_SHOWN) return run;
    const lit = new Set(run.lanternLitTileIds ?? []);
    const byPair = new Map<string, string[]>();
    for (const tile of run.board.tiles) {
        if (tile.suit !== 'tide' || tile.state !== 'hidden' || lit.has(tile.id)) continue;
        byPair.set(tile.pairKey, [...(byPair.get(tile.pairKey) ?? []), tile.id]);
    }
    const pairs = [...byPair.values()].filter((ids) => ids.length === 2);
    if (pairs.length === 0) return run;
    const rng = createMulberry32(hashStringToSeed(`tide-heart:${run.runSeed ?? 0}:${run.runRulesVersion}:${run.board.level}:${runNonNegativeInteger(run.turnsThisFloor)}`));
    const shown = pairs[pickRngIndex(rng, pairs.length)]!;
    return recordRelicTrigger({ ...run, lanternLitTileIds: [...lit, ...shown], tideHeartShownThisFloor: runNonNegativeInteger(run.tideHeartShownThisFloor) + 1 }, { id: 'tide_heart', effect: 'reveal', amount: shown.length, tileIds: shown });
};

// ---- Frenzy Dial ----

/** Lives a relic holds above the cap on this floor, not yet spent. */
const livesHeld = (run: StreakRun, id: RelicId): number => runNonNegativeInteger(run.relicLivesHeldThisFloor?.[id]);

/**
 * The Frenzy Dial, from rules 112: the run after a turn whose streak climbed from `before` to `after`, with a life held
 * above the cap for every `DIAL_MATCHES_PER_LIFE`-th match in a row crossed, up to `DIAL_MAX_LIVES_FROM_112` given a floor.
 */
export const applyFrenzyDialChain = <R extends StreakRun>(before: number, after: number, run: R): R => {
    if (!relicStreak(run) || !holds(run, 'frenzy_dial')) return run;
    const crossed = Math.max(0, Math.floor(runNonNegativeInteger(after) / DIAL_MATCHES_PER_LIFE) - Math.floor(runNonNegativeInteger(before) / DIAL_MATCHES_PER_LIFE));
    const given = Math.min(crossed, DIAL_MAX_LIVES_FROM_112 - relicUsesThisFloor(run, 'frenzy_dial'));
    if (given <= 0) return run;
    let next: R = { ...run, relicLivesHeldThisFloor: { ...run.relicLivesHeldThisFloor, frenzy_dial: livesHeld(run, 'frenzy_dial') + given } };
    for (let index = 0; index < given; index += 1) next = countRelicUse(next, 'frenzy_dial');
    return recordRelicTrigger(next, { id: 'frenzy_dial', effect: 'life', amount: given });
};

// ---- Gambler's Purse ----

const atSharp = (tier: ChainTier | null | undefined): boolean => tier === 'sharp' || tier === 'fever';

/** Lives the Purse wins on a clear at `clearTier` (the momentum standing as the last pair went), or 0. */
export const gamblersPurseWin = (run: Pick<StreakRun, 'relics' | 'runRulesVersion'>, clearTier: ChainTier | null | undefined): number =>
    relicStreak(run) && holds(run, 'gamblers_purse') && atSharp(clearTier) ? GAMBLERS_PURSE_LIVES : 0;

/** The lives the next floor opens holding above the cap: what the Purse won on the clear. */
export const gamblersPurseHeldNextFloor = (run: Partial<Pick<RunState, 'relics' | 'runRulesVersion' | 'lastLevelResult'>>): Partial<Record<RelicId, number>> => {
    const won = relicStreak(run) && holds(run, 'gamblers_purse') ? runNonNegativeInteger(run.lastLevelResult?.gamblersPurseLives) : 0;
    return won > 0 ? { gamblers_purse: won } : {};
};

/** What a miss costs more under the Purse: `GAMBLERS_PURSE_EXTRA_COST` when the turn began with the combo at Sharp or better. */
export const gamblersPurseExtraCost = (before: Pick<RunState, 'relics' | 'runRulesVersion' | 'stats' | 'board' | 'chunkPairsThisChain' | 'skipMomentumThisChain'>): number =>
    relicStreak(before) && holds(before, 'gamblers_purse') && atSharp(runChainTier(before)) ? GAMBLERS_PURSE_EXTRA_COST : 0;
