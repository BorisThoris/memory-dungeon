import type { BoardState, RelicId, RunState, Tile } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import type { PoolBank } from './relic-pool-risk';
import { relicUsesThisFloor } from './relic-trigger-log';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, loom family** (rules 123, built as 121; the Knot and the Chain redesigned at rules 125;
 * `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 123 (built as 121)", "Pick share and the buyer" and "Rules 125").
 * The competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, sections 2-4) asks for a pool that makes runs feel
 * different. The shelf's growth rules (the redesign doc's "Shelf dilution at 27 relics") ask for uncommon or rare relics,
 * not more commons, each judged on 400 paired seeds on two bases. These three tie cards together, each on a different
 * part of the turn. None pays gold, none runs on a clock.
 *
 * - **Kinship Knot** (lives, uncommon; rules 125): `KINSHIP_KNOT_PER_FLOOR` times a floor, two matches in a row of one
 *   element tie a knot: a spent miss goes back in the bank, or, with the bank full, the knot holds and the floor's next
 *   miss costs nothing. **Held back** (the redesign doc's "Rules 125"): two retunes on the 100-seed probe and the careful
 *   player still waits a median 4 floors for the first miss it saves (R9). It asks which known pair to take next: one of the element just matched. The rules-121 Knot (two
 *   cards of one element matched although their pictures differ) answered a guess a good player seldom makes, and paid
 *   back in a median 5 floors; it never shipped, so it left no rule behind.
 * - **Pendulum** (knowledge, uncommon): every `PENDULUM_EVERY`th card turned on a floor lights its partner until the next
 *   flip, `PENDULUM_PER_FLOOR` times a floor. It asks which card to turn on the beat: one whose partner is not known.
 * - **Surveyor's Chain** (knowledge, uncommon; rules 125): every match lights the nearest face-down card
 *   (`SURVEYORS_CHAIN_CARDS`) in its cards' rows and columns that no one has turned on this floor since its study, until
 *   the next flip. Built lighting two, it gained +7.02 floors pooled on the 100-seed probe (careful +10.75), twice the
 *   Pendulum, so it was retuned once to one. It asks which known pair to take: one whose lines hold cards not seen since the study. The rules-121 Chain
 *   (the cards strictly between a match in line) fired about seven times a run and gained nothing; it never shipped.
 *
 * Each is gated twice: on its rules version (`LOOM_POOL_FROM` for the Pendulum, `LOOM_RETIED_FROM` for the Knot and the
 * Chain, read by `relic-pool-rules.ts` through `RELIC_POOL_FROM_BY_ID`) and on readiness (`LOOM_POOL_READY`).
 * The Knot's life is paid by the miss bank on the turn its match armed it (`kinshipKnotLife`, called by `miss-bank.ts`
 * as the Mend Thread's is).
 */
export const LOOM_POOL_FROM = 123;

/** The rules version the redesigned Kinship Knot and Surveyor's Chain are shelved and act from. */
export const LOOM_RETIED_FROM = 125;

/** Lives a floor the Kinship Knot puts back. */
export const KINSHIP_KNOT_PER_FLOOR = 1;

/** The Pendulum's beat: every this many cards turned on a floor. */
export const PENDULUM_EVERY = 3;

/** Beats a floor the Pendulum lights a partner on. */
export const PENDULUM_PER_FLOOR = 4;

/** Cards a Surveyor's Chain match lights at most. */
export const SURVEYORS_CHAIN_CARDS = 1;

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

/** The Knot's row: the first card of the last match (its element is the row's), or none. */
export const kinshipKnotRowTileId = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): string | undefined => poolFloorScratch(run, 'kinship_knot').tileIds?.[0];

/** The element the Knot's row is in (the last match's), or undefined. */
export const kinshipKnotRowSuit = (run: Partial<Pick<RunState, 'relicPoolFloorState' | 'board'>>): Tile['suit'] | undefined => {
    const id = kinshipKnotRowTileId(run);
    return id ? run.board?.tiles.find((tile) => tile.id === id)?.suit : undefined;
};

/** Whether the Knot still ties on this run's floor. */
export const kinshipKnotOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>): boolean => relicUsesThisFloor(run, 'kinship_knot') < KINSHIP_KNOT_PER_FLOOR;

/** Whether a match the Knot answered owes a life the bank has not yet paid. */
export const kinshipKnotArmed = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): boolean => poolFloorScratch(run, 'kinship_knot').armed === true;

/** Whether the Knot tied on a full bank and holds a free miss for the rest of the floor. */
export const kinshipKnotHeld = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): boolean => poolFloorScratch(run, 'kinship_knot').count === 1;

const kinshipKnot: RelicPoolHook = {
    id: 'kinship_knot',
    maxUsesPerFloor: () => KINSHIP_KNOT_PER_FLOOR,
    // A miss starts the row again (a knot held on a full bank stays held until it forgives one).
    onMiss: (run) => (kinshipKnotRowTileId(run) == null ? run : withPoolFloorScratch(run, 'kinship_knot', kinshipKnotHeld(run) ? { count: 1 } : {})),
    // A knot tied on a full bank forgives the floor's next miss whole (the player's own: not a Flurry grab or a Zone's replayed turn).
    waiveMiss: (before, after) =>
        kinshipKnotHeld(after) && !inStudy(before) && before.zoneReplaying !== true && after.zoneReplaying !== true
            ? recordRelicTrigger(withPoolFloorScratch(after, 'kinship_knot', { tileIds: poolFloorScratch(after, 'kinship_knot').tileIds }), { id: 'kinship_knot', effect: 'free_miss', amount: 1, tileIds: [...(before.board?.flippedTileIds ?? [])] })
            : null,
    onMatch: (run, { before, tiles }) => {
        // A Flurry grab and a Zone's replayed turn are not the player's row.
        if (inStudy(before) || run.zoneReplaying === true) return run;
        const [first] = tiles;
        // A match with no element (the joker, a lone utility card) starts the row again; a knot held on a full bank stays held.
        if (!realCard(first) || first.suit == null) return withPoolFloorScratch(run, 'kinship_knot', kinshipKnotHeld(run) ? { count: 1 } : {});
        const rowSuit = kinshipKnotRowSuit(run);
        const tied = rowSuit === first.suit && kinshipKnotOpen(run);
        // The second match of the row arms the life; the miss bank pays it on this turn (`kinshipKnotLife`).
        const held = kinshipKnotHeld(run) ? { count: 1 } : {};
        return withPoolFloorScratch(run, 'kinship_knot', tied ? { tileIds: [first.id], armed: true } : { tileIds: [first.id], ...held });
    }
};

/**
 * The life an armed Knot owes, paid by the miss bank on the turn its match armed it (`miss-bank.ts`): one spent miss back,
 * its use counted and the board told. On a full bank the knot holds instead (its use counted): the floor's next miss is
 * forgiven (`waiveMiss`), told then. Only a live hook arms it, so this needs no gating of its own; the run as it was when
 * nothing is owed.
 */
export const kinshipKnotLife = <R extends RunState>(run: R, bank: PoolBank<R>): R => {
    if (!kinshipKnotArmed(run)) return run;
    const scratch = poolFloorScratch(run, 'kinship_knot');
    const settled = withPoolFloorScratch(run, 'kinship_knot', { tileIds: scratch.tileIds });
    const left = bank.left(settled);
    if (left == null) return settled;
    if (left >= bank.cap(settled)) return countRelicUse(withPoolFloorScratch(run, 'kinship_knot', { tileIds: scratch.tileIds, count: 1 }), 'kinship_knot');
    return countRelicUse(recordRelicTrigger(bank.grant(settled), { id: 'kinship_knot', effect: 'life', amount: 1 }), 'kinship_knot');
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

/** The cards turned on this floor since its study, as the Chain counts them. */
export const surveyorsChainTurned = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): readonly string[] => poolFloorScratch(run, 'surveyors_chain').tileIds ?? [];

/**
 * The face-down cards the Chain lights for a match of the cards at `cells` on `board`: cards in any of their rows or
 * columns, not among `turned`, nearest first (the fewest row-and-column steps to the nearer matched card; ties to the
 * one first on the board), at most `SURVEYORS_CHAIN_CARDS`. Pure.
 */
export const surveyorsChainLights = (board: Pick<BoardState, 'tiles' | 'columns'>, cells: readonly number[], turned: readonly string[]): string[] => {
    const cols = Math.max(1, Math.floor(board.columns));
    const skip = new Set(turned);
    const at = cells.filter((cell) => cell >= 0).map((cell) => [Math.floor(cell / cols), cell % cols] as const);
    if (at.length === 0) return [];
    return board.tiles
        .map((tile, index) => ({ tile, index, row: Math.floor(index / cols), col: index % cols }))
        .filter(({ tile, index, row, col }) => !cells.includes(index) && showable(tile) && !skip.has(tile.id) && at.some(([r, c]) => r === row || c === col))
        .map((entry) => ({ ...entry, steps: Math.min(...at.map(([r, c]) => Math.abs(r - entry.row) + Math.abs(c - entry.col))) }))
        .sort((x, y) => x.steps - y.steps || x.index - y.index)
        .slice(0, SURVEYORS_CHAIN_CARDS)
        .map(({ tile }) => tile.id);
};

const surveyorsChain: RelicPoolHook = {
    id: 'surveyors_chain',
    onFlip: (run, { before, tileId }) => {
        // Every card turned after the study (a Flurry grab during it was seen with the rest of the study).
        if (run === before || !run.board || inStudy(before)) return run;
        const turned = surveyorsChainTurned(run);
        return turned.includes(tileId) ? run : withPoolFloorScratch(run, 'surveyors_chain', { tileIds: [...turned, tileId] });
    },
    onMatch: (run, { before, tiles, clears }) => {
        // A Flurry grab and a Zone's replayed turn are not the player's match; the clearing match leaves nothing to light.
        if (clears || inStudy(before) || run.zoneReplaying === true || !run.board || !before.board) return run;
        const cells = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id));
        // Read on the board the turn began on (a restless floor may move cards in the turn); lit where they lie now.
        const ids = new Set(surveyorsChainLights(before.board, cells, surveyorsChainTurned(run)));
        return lightPoolCards(run, 'surveyors_chain', run.board.tiles.filter((tile) => ids.has(tile.id) && showable(tile)).map((tile) => tile.id));
    }
};

/**
 * The relics of this family that ship. The Pendulum from rules 123 (`LOOM_POOL_FROM`; built and first measured as 121): it
 * passes R7 (+5.28 floors gifted, pooled), R9 (pays back in 1 floor) and the store's gain, and its pick-share LOW under the
 * category buyer is the buyer's order, not its worth (the 2026-12-10 buyer diagnostic; it is judged under `--buyer=value`,
 * `PICK_SHARE_JUDGED_BY_VALUE` in `scripts/soak-relic-value.ts`). The two redesigned at rules 125 (`LOOM_RETIED_FROM`) stay held
 * back: the Surveyor's Chain passes R7, R9 and the store's gain, but neither buyer takes it often enough for the careful
 * player (pick share), and the Knot fails R9 for the careful player. The rules-121 Knot's Spade-with-Knot dig on a Layers
 * floor went with its re-key. The redesign doc's "Rules 123" and "Rules 125" sections.
 */
export const LOOM_POOL_READY: readonly RelicId[] = ['pendulum'];

/** One entry per relic of this family, keyed by its id. */
export const LOOM_POOL_HOOKS: readonly RelicPoolHook[] = [kinshipKnot, pendulum, surveyorsChain];
