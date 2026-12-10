import type { BoardState, RelicId, RunState, Tile } from './contracts';
import { isElementPairable } from './match-rule-rules';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, loom family** (rules 123, built as 121; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 123 (built as 121)" and "Pick share and the buyer"). The
 * competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, sections 2-4) asks for a pool that makes runs feel
 * different. The shelf's growth rules (the redesign doc's "Shelf dilution at 27 relics") ask for uncommon or rare relics,
 * not more commons, each judged on 400 paired seeds on two bases. These three tie cards together, each on a different
 * part of the turn: what a pair is, what a flip shows, and what a match shows. None pays gold, none runs on a clock.
 *
 * - **Kinship Knot** (lives, uncommon): `KINSHIP_KNOT_PER_FLOOR` times a floor, on a floor with no match rule, two
 *   plain cards of one element match although their pictures differ. Their old partners take the key left over, as an
 *   Element pairs floor does (`rekeyElementPair`), so every pair stays two cards, and the two left behind light until the
 *   next flip so the player sees they are now a pair. It asks which card to guess with: one of the first card's element.
 * - **Pendulum** (knowledge, uncommon): every `PENDULUM_EVERY`th card turned on a floor lights its partner until the next
 *   flip, `PENDULUM_PER_FLOOR` times a floor. It asks which card to turn on the beat: one whose partner is not known.
 * - **Surveyor's Chain** (knowledge, uncommon): a match whose two cards share a row or a column lights the face-down
 *   cards lying between them until the next flip (a turn of two cards; a Triples three has no one line).
 *   It asks which known pair to take: one with cards between it.
 *
 * Each is gated twice: on `LOOM_POOL_FROM` (read by `relic-pool-rules.ts` through `RELIC_POOL_FROM_BY_ID`) and on
 * readiness (`LOOM_POOL_READY`). Rules 122 and older never shelve, gift or fire any of them. The Knot bends the match
 * itself, which the relic seam did not reach: `board-turn-transition.ts` and `flip-tile-transition.ts` ask
 * `relic-pool-rules.ts` (`poolKinPairs`) whether two cards of one element pair on this turn, and the turn seam arms the
 * Knot (`poolKinPairArmed`) before the match resolves; its `onMatch` then lights the tied partners and counts the use.
 */
export const LOOM_POOL_FROM = 123;

/** Matches a floor the Kinship Knot makes of two cards of one element. */
export const KINSHIP_KNOT_PER_FLOOR = 1;

/** The Pendulum's beat: every this many cards turned on a floor. */
export const PENDULUM_EVERY = 3;

/** Beats a floor the Pendulum lights a partner on. */
export const PENDULUM_PER_FLOOR = 4;

/** A card a relic may show: face down, a real pair's (not the joker, not a lone utility card). */
const showable = (tile: Tile): boolean => tile.state === 'hidden' && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** A real pair's card (not the joker, not a lone utility card). */
const realCard = (tile: Tile | undefined): tile is Tile => tile != null && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** The face-down cards that pair with `tile` (its partner; on a Triples or Sequences floor the rest of its three). */
const partnersHidden = (board: Pick<BoardState, 'tiles'>, tile: Tile): string[] =>
    board.tiles.filter((other) => other.id !== tile.id && other.pairKey === tile.pairKey && showable(other)).map((other) => other.id);

/** A card turned or a pair matched while the study's clock runs: a Flurry grab (`flurry-rules.ts`). */
const inStudy = (before: Partial<Pick<RunState, 'timerState'>>): boolean => before.timerState?.memorizeRemainingMs != null;

// ---- Kinship Knot ----

/**
 * Whether the Knot still ties a pair on this run's turn: a floor with no match rule (an Element pairs floor already
 * pairs by element; the others bend what a pair is), a use left, and not on a Zone's replayed turn or a Flurry grab.
 */
export const kinshipKnotOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor' | 'board' | 'zoneReplaying' | 'timerState'>>): boolean =>
    run.board != null && run.board.matchRule == null && run.zoneReplaying !== true && !inStudy(run) && relicUsesThisFloor(run, 'kinship_knot') < KINSHIP_KNOT_PER_FLOOR;

/**
 * Whether the Knot would pair `a` and `b`: two plain cards of one element of different pairs, each old partner face
 * down and plain, so the two left behind can become a pair (the Element pairs test, `tilesMatchOnBoard`). Pure.
 */
export const kinshipKnotPairs = (board: BoardState, a: Tile, b: Tile): boolean =>
    a.id !== b.id &&
    a.pairKey !== b.pairKey &&
    a.suit != null &&
    a.suit === b.suit &&
    isElementPairable(board, a) &&
    isElementPairable(board, b) &&
    [a, b].every((card) => board.tiles.some((tile) => tile.pairKey === card.pairKey && tile.id !== card.id && tile.state === 'hidden' && isElementPairable(board, tile)));

/** The two cards the Knot tied as the turn resolved, and their old partners (the new pair), while its match resolves. */
export const kinshipKnotArmed = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): readonly string[] | undefined =>
    poolFloorScratch(run, 'kinship_knot').armed ? poolFloorScratch(run, 'kinship_knot').tileIds : undefined;

/**
 * The run with the Knot armed for the match about to resolve: `a` and `b` are the cards turned, their old partners the
 * two the Knot leaves as a pair. Called by the turn seam (`board-turn-transition.ts`) before it re-keys the board.
 */
export const armKinshipKnot = (run: RunState, board: BoardState, aId: string, bId: string): RunState => {
    const partnerOf = (id: string): string | undefined => {
        const card = board.tiles.find((tile) => tile.id === id);
        return card ? board.tiles.find((tile) => tile.pairKey === card.pairKey && tile.id !== id)?.id : undefined;
    };
    const tied = [partnerOf(aId), partnerOf(bId)].filter((id): id is string => id != null);
    return withPoolFloorScratch(run, 'kinship_knot', { armed: true, tileIds: [aId, bId, ...tied] });
};

const kinshipKnot: RelicPoolHook = {
    id: 'kinship_knot',
    maxUsesPerFloor: () => KINSHIP_KNOT_PER_FLOOR,
    kinPairs: (run) => kinshipKnotOpen(run),
    onMatch: (run, { tiles }) => {
        const armed = kinshipKnotArmed(run);
        if (!armed) return run;
        const cleared = withPoolFloorScratch(run, 'kinship_knot', {});
        // Only the match it armed: the two cards it tied, in either order.
        const [a, b, ...partners] = armed;
        if (!tiles.every((tile) => tile.id === a || tile.id === b)) return cleared;
        const counted = countRelicUse(cleared, 'kinship_knot');
        // The two left behind are a pair now: lit, so the player sees which two (none left face down when the match cleared the floor).
        const lit = lightPoolCards(counted, 'kinship_knot', partners, 'reveal');
        return lit === counted ? recordRelicTrigger(counted, { id: 'kinship_knot', effect: 'reveal', amount: 0, tileIds: [a!, b!] }) : lit;
    }
};

// ---- Pendulum ----

/** Cards turned on this floor so far, as the Pendulum counts them. */
export const pendulumCount = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): number => poolFloorScratch(run, 'pendulum').count ?? 0;

/** Whether the Pendulum still lights on this run's floor. */
export const pendulumOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>): boolean => relicUsesThisFloor(run, 'pendulum') < PENDULUM_PER_FLOOR;

/** Whether the next card turned falls on the Pendulum's beat (and the Pendulum still lights this floor). */
export const pendulumOnBeat = (run: Partial<Pick<RunState, 'relicPoolFloorState' | 'relicUsesThisFloor'>>): boolean =>
    pendulumOpen(run) && (pendulumCount(run) + 1) % PENDULUM_EVERY === 0;

const pendulum: RelicPoolHook = {
    id: 'pendulum',
    maxUsesPerFloor: () => PENDULUM_PER_FLOOR,
    onFlip: (run, { before, tileId }) => {
        // A refused flip, a Flurry grab or a Zone's replayed turn is not a card the player turned.
        if (run === before || !run.board || inStudy(before) || run.zoneReplaying === true) return run;
        const turned = run.board.tiles.find((tile) => tile.id === tileId);
        if (turned?.state !== 'flipped') return run;
        const count = pendulumCount(run) + 1;
        const counted = withPoolFloorScratch(run, 'pendulum', { count });
        if (count % PENDULUM_EVERY !== 0 || !pendulumOpen(run) || !realCard(turned)) return counted;
        const shown = lightPoolCards(counted, 'pendulum', partnersHidden(run.board, turned), 'reveal');
        return shown === counted ? counted : countRelicUse(shown, 'pendulum');
    }
};

// ---- Surveyor's Chain ----

/** The cells strictly between two cells of one row or one column (none when they share neither, or lie side by side). */
export const cellsBetween = (columns: number, a: number, b: number): number[] => {
    const cols = Math.max(1, Math.floor(columns));
    const [ra, ca, rb, cb] = [Math.floor(a / cols), a % cols, Math.floor(b / cols), b % cols];
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    if (ra === rb) return Array.from({ length: Math.max(0, hi - lo - 1) }, (_unused, index) => lo + 1 + index);
    if (ca === cb) return Array.from({ length: Math.max(0, (hi - lo) / cols - 1) }, (_unused, index) => lo + (index + 1) * cols);
    return [];
};

/** The face-down cards the Chain lights for a match of the cards at `a` and `b` on `board`. */
export const surveyorsChainLights = (board: Pick<BoardState, 'tiles' | 'columns'>, a: number, b: number): string[] =>
    cellsBetween(board.columns, a, b)
        .map((cell) => board.tiles[cell])
        .filter((tile): tile is Tile => tile != null && showable(tile))
        .map((tile) => tile.id);

const surveyorsChain: RelicPoolHook = {
    id: 'surveyors_chain',
    onMatch: (run, { before, tiles, clears }) => {
        // A Flurry grab and a Zone's replayed turn are not the player's match; the clearing match leaves nothing to light.
        // A Triples three (three cards turned) has no one line between two cards: only a turn of two.
        if (clears || inStudy(before) || run.zoneReplaying === true || !run.board || !before.board || before.board.flippedTileIds.length !== 2) return run;
        const [a, b] = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id));
        if (a == null || b == null || a < 0 || b < 0) return run;
        // Read on the board the turn began on (a restless floor may move cards in the turn); lit where they lie now.
        const between = new Set(surveyorsChainLights(before.board, a, b));
        const ids = run.board.tiles.filter((tile) => between.has(tile.id) && showable(tile)).map((tile) => tile.id);
        return lightPoolCards(run, 'surveyors_chain', ids);
    }
};

/**
 * The relics of this family that ship from rules 123 (`LOOM_POOL_FROM`; built and first measured as 121). The Pendulum
 * ships: it passes R7 (+5.28 floors gifted, pooled), R9 (pays back in 1 floor) and the store's gain, and its pick-share
 * LOW under the category buyer is the buyer's order, not its worth (the 2026-12-10 buyer diagnostic; it is judged under
 * `--buyer=value`, `PICK_SHARE_JUDGED_BY_VALUE` in `scripts/soak-relic-value.ts`). The Knot stays held back (R9, and the
 * Spade-with-Knot dig on a Layers floor still to chase), and the Chain (R7). The redesign doc's "Rules 123" section.
 */
export const LOOM_POOL_READY: readonly RelicId[] = ['pendulum'];

/** One entry per relic of this family, keyed by its id. */
export const LOOM_POOL_HOOKS: readonly RelicPoolHook[] = [kinshipKnot, pendulum, surveyorsChain];
