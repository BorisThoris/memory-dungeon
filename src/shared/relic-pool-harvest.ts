import type { BoardState, RelicId, RunState, Tile } from './contracts';
import { foldDoorOpenFor, foldRoomOf } from './board-fold-rules';
import type { PoolMatchContext, RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, harvest family** (rules 126; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 126"). The
 * competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, the relic pool row) asks for more rule-bending relics, and
 * the shelf's growth rules (the redesign doc's "Shelf dilution at 27 relics") ask for them uncommon or rare. Every relic
 * of this family **reaps**: on its beat a match takes another pair off the board as a bomb does (no turn, no score, never
 * the floor's last pair), the pair nearest the match of those whose two cards no one has turned on the floor since its
 * study. That is the pair the player knows least, so a reap is a search the player does not have to make. Each answers a
 * different beat a run meets early on every floor, so each pays back on the floor it is bought for:
 *
 * - **Scythe** (lives, uncommon): every `SCYTHE_EVERY`th match on a floor reaps, `SCYTHE_PER_FLOOR` times a floor. It
 *   asks when to take the known pairs: the beat falls on a count, not a card.
 * - **Sickle** (lives, uncommon): a match whose two cards share a row or a column reaps, `SICKLE_PER_FLOOR` times a floor.
 *   It asks which known pair to take: one lying in line.
 * - **Gleaner's Basket** (lives, uncommon): a match of two cards neither of which had been turned since the study (a pair
 *   kept from the study, or found blind) reaps, `GLEANERS_BASKET_PER_FLOOR` times a floor. It asks the player to take the
 *   pairs the study showed before turning anything else.
 *
 * Taking a pair without a turn acts on lives within a floor, as the Gravedigger's Spade and the pops do
 * (`relic-design-rules.ts`). Each is gated twice: on `HARVEST_POOL_FROM` (read by `relic-pool-rules.ts` through
 * `RELIC_POOL_FROM_BY_ID`) and on readiness (`HARVEST_POOL_READY`). Rules 125 and older never shelve, gift or fire any of
 * them. The pair is taken by the turn seam's `takePair` (`PoolMatchContext`), as the Spade's is.
 */
export const HARVEST_POOL_FROM = 126;

/** The Scythe's beat: every this many matches on a floor. */
export const SCYTHE_EVERY = 2;

/** Pairs a floor the Scythe reaps. */
export const SCYTHE_PER_FLOOR = 3;

/** Pairs a floor the Sickle reaps. */
export const SICKLE_PER_FLOOR = 3;

/** Pairs a floor the Gleaner's Basket reaps. */
export const GLEANERS_BASKET_PER_FLOOR = 3;

/** The harvest relics, in their family's order. */
export const HARVEST_RELIC_IDS = ['scythe', 'sickle', 'gleaners_basket'] as const satisfies readonly RelicId[];
export type HarvestRelicId = (typeof HARVEST_RELIC_IDS)[number];

/** A real pair's card (not the joker, not a lone utility card). */
const realCard = (tile: Tile | undefined): tile is Tile => tile != null && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** A card turned or a pair matched while the study's clock runs: a Flurry grab (`flurry-rules.ts`). */
const inStudy = (before: Partial<Pick<RunState, 'timerState'>>): boolean => before.timerState?.memorizeRemainingMs != null;

/** Real pairs still to find on the board: keys with a card face down or up. */
const pairsLeft = (board: Pick<BoardState, 'tiles'>): number =>
    new Set(board.tiles.filter((tile) => realCard(tile) && (tile.state === 'hidden' || tile.state === 'flipped')).map((tile) => tile.pairKey)).size;

/** The cards turned on this floor since its study, as the relic counts them (its own floor scratch). */
export const harvestTurned = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>, id: HarvestRelicId): readonly string[] => poolFloorScratch(run, id).tileIds ?? [];

/** Whether the relic still reaps on this run's floor. */
export const harvestOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>, id: HarvestRelicId): boolean => relicUsesThisFloor(run, id) < harvestPerFloor(id);

/** Pairs a floor the relic reaps. */
export const harvestPerFloor = (id: HarvestRelicId): number => (id === 'scythe' ? SCYTHE_PER_FLOOR : id === 'sickle' ? SICKLE_PER_FLOOR : GLEANERS_BASKET_PER_FLOOR);

/**
 * The pair a reap takes after a match at `cells`: a pair with exactly two cards (never a Triples three), both face down,
 * neither among `turned` (the cards turned on this floor since its study), the one nearest the matched cards (the smallest
 * sum of row-and-column steps from each of its cards to each matched cell; ties to the one first on the board). None when
 * it would be the floor's last pair. On a Fold floor only a pair in the match's own room, unless the match was in the door.
 * Given the board the turn began on (`lay`), only a pair both of whose cards lay face down on it (a card the turn itself
 * dealt, a Colossus's pieces or a card risen from beneath, was never there to find). Pure.
 *
 * `prefer` 'widest' (rules 127, the forge relics, `relic-pool-forge.ts`) takes instead the pair whose two cards lie farthest
 * apart (row-and-column steps between them), ties to the one nearest the match, then to the one first on the board.
 */
export const reapTarget = (board: BoardState, cells: readonly number[], turned: readonly string[], lay?: Pick<BoardState, 'tiles'>, prefer: 'nearest' | 'widest' = 'nearest'): string | null => {
    if (pairsLeft(board) <= 1) return null;
    const cols = Math.max(1, Math.floor(board.columns));
    const seen = new Set(turned);
    const byKey = new Map<string, number[]>();
    board.tiles.forEach((tile, index) => {
        if (!realCard(tile) || tile.state === 'removed' || tile.state === 'matched') return;
        byKey.set(tile.pairKey, [...(byKey.get(tile.pairKey) ?? []), index]);
    });
    const rooms = board.fold && !foldDoorOpenFor(board, cells) ? new Set(cells.map((cell) => foldRoomOf(board, cell))) : null;
    let best: { key: string; distance: number; first: number; span: number } | null = null;
    const steps = (a: number, b: number): number => Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) + Math.abs((a % cols) - (b % cols));
    for (const [key, indexes] of byKey) {
        if (indexes.length !== 2 || indexes.some((index) => board.tiles[index]!.state !== 'hidden' || seen.has(board.tiles[index]!.id))) continue;
        const laid = lay ? indexes.map((index) => lay.tiles.findIndex((tile) => tile.id === board.tiles[index]!.id)) : indexes;
        if (lay && laid.some((index) => lay.tiles[index]?.state !== 'hidden')) continue;
        if (rooms && laid.some((index) => index < 0 || !rooms.has(foldRoomOf(board, index)))) continue;
        const distance = indexes.reduce(
            (sum, index) => sum + cells.reduce((inner, cell) => inner + Math.abs(Math.floor(index / cols) - Math.floor(cell / cols)) + Math.abs((index % cols) - (cell % cols)), 0),
            0
        );
        const first = Math.min(...indexes);
        const span = prefer === 'widest' ? steps(indexes[0]!, indexes[1]!) : 0;
        const closer = !best || distance < best.distance || (distance === best.distance && first < best.first);
        if (!best || span > best.span || (span === best.span && closer)) best = { key, distance, first, span };
    }
    return best?.key ?? null;
};

/** Whether two cells of a board with `columns` columns share a row or a column. */
export const cellsInLine = (columns: number, a: number, b: number): boolean => {
    const cols = Math.max(1, Math.floor(columns));
    return a >= 0 && b >= 0 && (Math.floor(a / cols) === Math.floor(b / cols) || a % cols === b % cols);
};

/** Every card turned after the study joins the relic's list (a Flurry grab during it was seen with the rest of the study). */
const noteTurned = (run: RunState, id: HarvestRelicId, tileId: string, extra: Partial<{ count: number; armed: boolean }> = {}): RunState => {
    const scratch = poolFloorScratch(run, id);
    const turned = scratch.tileIds ?? [];
    return withPoolFloorScratch(run, id, { ...scratch, ...extra, tileIds: turned.includes(tileId) ? [...turned] : [...turned, tileId] });
};

/** Whether a match is one the player made on this floor's board: not a Flurry grab, a Zone's replayed turn, a held match, or the clearing one. */
const playerMatch = (run: RunState, { before, clears }: PoolMatchContext): boolean =>
    !clears && !inStudy(before) && run.zoneReplaying !== true && !before.holding && run.board != null && before.board != null;

/** Takes the reap's pair off the board after the match at `tiles`, counted and told; the run unchanged when there is none. */
const reap = (run: RunState, id: HarvestRelicId, { before, tiles, takePair }: PoolMatchContext): RunState => {
    if (!harvestOpen(run, id) || !takePair || !run.board || !before.board) return run;
    const cells = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id)).filter((index) => index >= 0);
    const key = reapTarget(run.board, cells, harvestTurned(run, id), before.board);
    if (!key) return run;
    const ids = run.board.tiles.filter((tile) => tile.pairKey === key).map((tile) => tile.id);
    const taken = takePair(run, key);
    // Taken as a bomb takes a pair, but it is the relic's doing, not a power the player spent, and a light the match
    // itself cast on the pair goes with it.
    const reaped = {
        ...taken,
        powersUsedThisRun: run.powersUsedThisRun,
        ...(run.lanternLitTileIds ? { lanternLitTileIds: run.lanternLitTileIds.filter((tileId) => !ids.includes(tileId)) } : {})
    };
    return countRelicUse(recordRelicTrigger(reaped, { id, effect: 'pop', amount: 1, tileIds: ids }), id);
};

/** A card the player turned on this floor (not refused, not in the study). */
const playerFlip = (run: RunState, before: RunState): boolean => run !== before && run.board != null && !inStudy(before);

// ---- Scythe ----

/** Matches made on this floor so far, as the Scythe counts them. */
export const scytheCount = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): number => poolFloorScratch(run, 'scythe').count ?? 0;

/** Whether the next match the player makes falls on the Scythe's beat (and the Scythe still reaps this floor). */
export const scytheOnBeat = (run: Partial<Pick<RunState, 'relicPoolFloorState' | 'relicUsesThisFloor'>>): boolean =>
    harvestOpen(run, 'scythe') && (scytheCount(run) + 1) % SCYTHE_EVERY === 0;

const scythe: RelicPoolHook = {
    id: 'scythe',
    maxUsesPerFloor: () => SCYTHE_PER_FLOOR,
    onFlip: (run, { before, tileId }) => (playerFlip(run, before) ? noteTurned(run, 'scythe', tileId) : run),
    onMatch: (run, ctx) => {
        if (!playerMatch(run, ctx)) return run;
        const count = scytheCount(run) + 1;
        const counted = withPoolFloorScratch(run, 'scythe', { ...poolFloorScratch(run, 'scythe'), count });
        return count % SCYTHE_EVERY === 0 ? reap(counted, 'scythe', ctx) : counted;
    }
};

// ---- Sickle ----

const sickle: RelicPoolHook = {
    id: 'sickle',
    maxUsesPerFloor: () => SICKLE_PER_FLOOR,
    onFlip: (run, { before, tileId }) => (playerFlip(run, before) ? noteTurned(run, 'sickle', tileId) : run),
    onMatch: (run, ctx) => {
        if (!playerMatch(run, ctx)) return run;
        const [a, b] = ctx.tiles.map((tile) => ctx.before.board!.tiles.findIndex((candidate) => candidate.id === tile.id));
        return cellsInLine(ctx.before.board!.columns, a!, b!) ? reap(run, 'sickle', ctx) : run;
    }
};

// ---- Gleaner's Basket ----

/** Whether the cards turned so far this turn were all turned for the first time since the study (the Basket is armed). */
export const gleanersBasketArmed = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): boolean => poolFloorScratch(run, 'gleaners_basket').armed === true;

const gleanersBasket: RelicPoolHook = {
    id: 'gleaners_basket',
    maxUsesPerFloor: () => GLEANERS_BASKET_PER_FLOOR,
    onFlip: (run, { before, tileId }) => {
        if (!playerFlip(run, before)) return run;
        const fresh = !harvestTurned(run, 'gleaners_basket').includes(tileId);
        // The turn's first card arms the Basket when it is fresh; each later card of the turn keeps it armed only if fresh too.
        const first = run.board!.flippedTileIds.length <= 1;
        return noteTurned(run, 'gleaners_basket', tileId, { armed: fresh && (first || gleanersBasketArmed(run)) });
    },
    onMatch: (run, ctx) => {
        if (!playerMatch(run, ctx) || !gleanersBasketArmed(run)) return run;
        return reap(withPoolFloorScratch(run, 'gleaners_basket', { ...poolFloorScratch(run, 'gleaners_basket'), armed: false }), 'gleaners_basket', ctx);
    }
};

/**
 * The relics of this family that ship from rules 126 (`HARVEST_POOL_FROM`). Filled in from the redesign doc's "Rules 126"
 * measurement: a relic is readied only once it passes R7, R9, the lives bar, the store's gain and the pick-share bar.
 */
export const HARVEST_POOL_READY: readonly RelicId[] = ['scythe'];

/** One entry per relic of this family, keyed by its id. */
export const HARVEST_POOL_HOOKS: readonly RelicPoolHook[] = [scythe, sickle, gleanersBasket];
