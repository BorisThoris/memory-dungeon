import type { BoardState, RelicId, RunState, Tile } from './contracts';
import { foldDoorOpenFor, foldRoomOf } from './board-fold-rules';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, workshop family** (rules 120; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 120"). The
 * competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, sections 2-4) asks for a pool that makes runs feel
 * different. The wayfinding relics read the board's lines and the kindling relics the fire; these three each hang on a
 * different part of a turn: a tool the player spends, the order the pairs are taken in, and the floor's match rule.
 * None pays gold, none runs on a clock, and each acts on a card the player is choosing or a match just made (the lesson
 * of rules 117-119: what fires rarely or late fails R9).
 *
 * - **Jeweler's Loupe** (knowledge, a tool spent): the first `JEWELERS_LOUPE_PER_FLOOR` peeks of each floor also show
 *   the peeked card's partner until the next flip. A peek becomes a pair found, so it asks which card to spend it on: one
 *   whose partner the player has not seen. The informed players peek about once a floor from floor 4 (store off).
 * - **Gravedigger's Spade** (lives, the order of the pairs): two matches in a row of one element take another face-down
 *   pair of that element off the board, the one lying nearest the second match, as a bomb takes it (no turn, no score,
 *   never the floor's last pair), `GRAVEDIGGERS_SPADE_PER_FLOOR` times a floor. It asks which known pair to take next:
 *   one of the element just matched. A miss, a floor's stairs or the Spade's own dig start the row again.
 * - **Almanac** (knowledge, the match rule): on a floor with a match rule (Opposites, Element pairs, Triples,
 *   Sequences; `match-rule-rules.ts`), a turn's first card lights the cards it pairs with until the next flip,
 *   `ALMANAC_PER_FLOOR` times a floor. Every run meets its Gate's rule floor on floor 4 or 5, just after the first stop.
 *
 * Each is gated twice: on `WORKSHOP_POOL_FROM` (read by `relic-pool-rules.ts` through `RELIC_POOL_FROM_BY_ID`) and on
 * readiness (`WORKSHOP_POOL_READY`). Rules 119 and older never shelve, gift or fire any of them. The Loupe answers a peek,
 * which the relic seam did not dispatch before: `board-power-actions.ts` `applyPeek` calls `onPoolPeek`.
 */
export const WORKSHOP_POOL_FROM = 120;

/** Peeks a floor the Jeweler's Loupe widens to the peeked card's partner. */
export const JEWELERS_LOUPE_PER_FLOOR = 2;

/** Pairs a floor the Gravedigger's Spade takes. */
export const GRAVEDIGGERS_SPADE_PER_FLOOR = 2;

/** Turns a floor the Almanac lights a first card's partners on a match-rule floor. */
export const ALMANAC_PER_FLOOR = 3;

/** A card a relic may show: face down, a real pair's (not the joker, not a lone utility card). */
const showable = (tile: Tile): boolean => tile.state === 'hidden' && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** A real pair's card (not the joker, not a lone utility card). */
const realCard = (tile: Tile | undefined): tile is Tile => tile != null && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** The face-down cards that pair with `tile` (its partner; on a Triples or Sequences floor the rest of its three). */
export const pairedHidden = (board: Pick<BoardState, 'tiles'>, tile: Tile): string[] =>
    board.tiles.filter((other) => other.id !== tile.id && other.pairKey === tile.pairKey && showable(other)).map((other) => other.id);

/** A card turned or a pair matched while the study's clock runs: a Flurry grab (`flurry-rules.ts`). */
const inStudy = (before: Partial<Pick<RunState, 'timerState'>>): boolean => before.timerState?.memorizeRemainingMs != null;

// ---- Jeweler's Loupe ----

/** Whether the Loupe still widens a peek on this run's floor. */
export const jewelersLoupeOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>): boolean => relicUsesThisFloor(run, 'jewelers_loupe') < JEWELERS_LOUPE_PER_FLOOR;

const jewelersLoupe: RelicPoolHook = {
    id: 'jewelers_loupe',
    maxUsesPerFloor: () => JEWELERS_LOUPE_PER_FLOOR,
    onPeek: (run, { before, tileId }) => {
        if (run === before || !run.board || !jewelersLoupeOpen(run)) return run;
        const peeked = run.board.tiles.find((tile) => tile.id === tileId);
        if (!realCard(peeked)) return run;
        const shown = lightPoolCards(run, 'jewelers_loupe', pairedHidden(run.board, peeked), 'reveal');
        return shown === run ? run : countRelicUse(shown, 'jewelers_loupe');
    }
};

// ---- Gravedigger's Spade ----

/** The Spade's row: the first card of the last match in it (its element is the row's), or none. */
export const spadeRowTileId = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): string | undefined => poolFloorScratch(run, 'gravediggers_spade').tileIds?.[0];

/** The element the Spade's row is in on this run (the last match's), or undefined. */
export const spadeRowSuit = (run: Partial<Pick<RunState, 'relicPoolFloorState' | 'board'>>): Tile['suit'] | undefined => {
    const id = spadeRowTileId(run);
    return id ? run.board?.tiles.find((tile) => tile.id === id)?.suit : undefined;
};

/** Whether the Spade still digs on this run's floor. */
export const gravediggersSpadeOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>): boolean => relicUsesThisFloor(run, 'gravediggers_spade') < GRAVEDIGGERS_SPADE_PER_FLOOR;

/** Real pairs still to find on the board: keys with a card face down or up. */
const pairsLeft = (board: BoardState): number =>
    new Set(board.tiles.filter((tile) => realCard(tile) && (tile.state === 'hidden' || tile.state === 'flipped')).map((tile) => tile.pairKey)).size;

/**
 * The pair the Spade takes after a match of `suit` at `cells`: a pair of that element both of whose cards are face down
 * (and only two cards to its key, so never a Triples three), the one nearest the matched cards (the smallest sum of
 * row-and-column steps from each of its cards to each matched cell; ties to the one first on the board). None when it
 * would be the floor's last pair. On a Fold floor only a pair in the match's own room, unless the match was in the door;
 * given the board the turn began on (`lay`), only a pair both of whose cards lay face down on it.
 */
export const spadeTarget = (board: BoardState, suit: Tile['suit'], cells: readonly number[], lay?: Pick<BoardState, 'tiles'>): string | null => {
    if (suit == null || pairsLeft(board) <= 1) return null;
    const cols = Math.max(1, Math.floor(board.columns));
    const byKey = new Map<string, number[]>();
    board.tiles.forEach((tile, index) => {
        if (!realCard(tile) || tile.state === 'removed' || tile.state === 'matched') return;
        byKey.set(tile.pairKey, [...(byKey.get(tile.pairKey) ?? []), index]);
    });
    // The Fold (`board-fold-rules.ts`): nothing is taken through the wall, and through the door only from a match in it.
    const rooms = board.fold && !foldDoorOpenFor(board, cells) ? new Set(cells.map((cell) => foldRoomOf(board, cell))) : null;
    let best: { key: string; distance: number; first: number } | null = null;
    for (const [key, indexes] of byKey) {
        if (indexes.length !== 2 || indexes.some((index) => board.tiles[index]!.state !== 'hidden' || board.tiles[index]!.suit !== suit)) continue;
        // A card dealt by this very turn (a Colossus's pieces, a card risen from beneath) was never on the board to find.
        const laid = lay ? indexes.map((index) => lay.tiles.findIndex((tile) => tile.id === board.tiles[index]!.id)) : indexes;
        if (lay && laid.some((index) => lay.tiles[index]?.state !== 'hidden')) continue;
        // The rooms are read where the cards lay as the turn began: a restless floor may move them in the turn itself.
        if (rooms && laid.some((index) => index < 0 || !rooms.has(foldRoomOf(board, index)))) continue;
        const distance = indexes.reduce(
            (sum, index) => sum + cells.reduce((inner, cell) => inner + Math.abs(Math.floor(index / cols) - Math.floor(cell / cols)) + Math.abs((index % cols) - (cell % cols)), 0),
            0
        );
        const first = Math.min(...indexes);
        if (!best || distance < best.distance || (distance === best.distance && first < best.first)) best = { key, distance, first };
    }
    return best?.key ?? null;
};

const gravediggersSpade: RelicPoolHook = {
    id: 'gravediggers_spade',
    maxUsesPerFloor: () => GRAVEDIGGERS_SPADE_PER_FLOOR,
    // A miss starts the row again.
    onMiss: (run) => (spadeRowTileId(run) == null ? run : withPoolFloorScratch(run, 'gravediggers_spade', {})),
    onMatch: (run, { before, tiles, clears, takePair }) => {
        // A Flurry grab and a Zone's replayed turn are not the player's row; the clearing match leaves nothing to take.
        // A held match (`hold-rules.ts`) takes its own pair and nothing else, so the Spade waits for the release.
        if (clears || inStudy(before) || run.zoneReplaying === true || before.holding || !run.board || !before.board) return run;
        const [first] = tiles;
        if (!realCard(first)) return run;
        const rowSuit = spadeRowSuit(run);
        if (rowSuit == null || rowSuit !== first.suit || !gravediggersSpadeOpen(run)) return withPoolFloorScratch(run, 'gravediggers_spade', { tileIds: [first.id] });
        const cells = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id)).filter((index) => index >= 0);
        const key = spadeTarget(run.board, first.suit, cells, before.board);
        // No pair of the element to take: the row stands, so the next match of it may dig.
        if (!key) return withPoolFloorScratch(run, 'gravediggers_spade', { tileIds: [first.id] });
        const ids = run.board.tiles.filter((tile) => tile.pairKey === key).map((tile) => tile.id);
        // Taken as a bomb takes a pair, but it is the relic's doing, not a power the player spent (`powersUsedThisRun`
        // stays as it was), and a light the match itself cast on the pair goes with it.
        if (!takePair) return run;
        const taken = takePair(run, key);
        const dug = {
            ...taken,
            powersUsedThisRun: run.powersUsedThisRun,
            ...(run.lanternLitTileIds ? { lanternLitTileIds: run.lanternLitTileIds.filter((id) => !ids.includes(id)) } : {})
        };
        return withPoolFloorScratch(countRelicUse(recordRelicTrigger(dug, { id: 'gravediggers_spade', effect: 'pop', amount: 1, tileIds: ids }), 'gravediggers_spade'), 'gravediggers_spade', {});
    }
};

// ---- Almanac ----

/** Whether the Almanac reads this board: a floor with a match rule. */
export const almanacFloor = (board: Pick<BoardState, 'matchRule'> | null | undefined): boolean => board?.matchRule != null;

/** Whether the Almanac still lights on this run's floor (a match-rule floor, a use left). */
export const almanacOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor' | 'board'>>): boolean => almanacFloor(run.board) && relicUsesThisFloor(run, 'almanac') < ALMANAC_PER_FLOOR;

const almanac: RelicPoolHook = {
    id: 'almanac',
    maxUsesPerFloor: () => ALMANAC_PER_FLOOR,
    onFlip: (run, { before, tileId }) => {
        if (run === before || !run.board || inStudy(before) || run.zoneReplaying === true || !almanacOpen(run)) return run;
        // The first card of a turn: the one the player picks the rest by.
        if (run.board.flippedTileIds.length !== 1 || run.board.flippedTileIds[0] !== tileId) return run;
        const turned = run.board.tiles.find((tile) => tile.id === tileId);
        if (turned?.state !== 'flipped' || !realCard(turned)) return run;
        const shown = lightPoolCards(run, 'almanac', pairedHidden(run.board, turned), 'reveal');
        return shown === run ? run : countRelicUse(shown, 'almanac');
    }
};

/**
 * The relics of this family that ship from rules 120 (`WORKSHOP_POOL_FROM`): the Jeweler's Loupe and the Gravedigger's
 * Spade. Gifted with the store off each gained floors pooled over both informed players on both seed bases and paid back
 * in a median 1-2 floors; readied, each kept the store's gain at a share of first purchases inside ST-4's bars (the
 * redesign doc's rules-120 section). The Almanac is built and held back: it pays back at once (every run meets its Gate's
 * rule floor on floor 4 or 5), but a few rule floors a run are too few to gain floors.
 */
export const WORKSHOP_POOL_READY: readonly RelicId[] = ['jewelers_loupe', 'gravediggers_spade'];

/** One entry per relic of this family, keyed by its id. */
export const WORKSHOP_POOL_HOOKS: readonly RelicPoolHook[] = [jewelersLoupe, gravediggersSpade, almanac];

