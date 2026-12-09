import type { BoardState, RelicId, RunState, Tile } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { runNonNegativeInteger } from './run-number-guards';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, wayfinding family** (rules 117; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Two new relics
 * at rules 117"). The competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, sections 3 and 4) asked for the pool
 * to grow with new rule-bending relics rather than by readying the held-back ones, and the store ablation of 2026-12-08
 * showed that a relic paying gold cannot pass ST-4's pick-share bar. These two act on what decides a floor: where a
 * partner lies, and what a scouting miss costs.
 *
 * - **Compass Needle** (knowledge): when the first card of a turn shares a row or a column with its partner, the
 *   partner lights until the next flip (the turn's second card). Not a random light (Chalk Mark, Whisper Coin and the
 *   Spyglass all measured useless): it is the one card that decides the turn, shown at the moment it is picked, and only
 *   where the board's lines put it (about one turn in four on a mid-sized board). A player learns to open a turn on a
 *   card in the row or column they know least. It has no floor limit, as the Cartographer's Pin has none: limited to two
 *   a floor, the informed-careful player spent it on partners it already knew and gained +0.23 floors (relic value,
 *   200 seeds, base 31337).
 * - **Scout's Cord** (mistakes): until the first match after a floor's study, a miss costs nothing,
 *   `SCOUTS_CORD_FREE_MISSES` times a floor. It bends when a miss starts to count: the opening of a floor is free to
 *   explore, so a player may leave a pair they already know for later and turn two cards they do not. Second Wind
 *   forgives the first miss whenever it falls; the Cord forgives only before the first match, and the player chooses
 *   how long that lasts. A pair grabbed in a Flurry (`flurry-rules.ts`, made while the study's clock runs) does not
 *   close it: past the Gate nearly every study grabs pairs, and a Cord the grab closed paid in only 60% of gifted runs.
 *
 * Rules 118 (the doc's "Rules 118" section) fixes the Needle on a Zone's replayed turns (`COMPASS_NEEDLE_ZONE_GUARD_FROM`)
 * and adds three more, each on what decides a floor and none paying gold:
 *
 * - **Plumb Line** (mistakes): a miss whose two cards share a row or a column costs nothing, `PLUMB_LINE_FREE_MISSES`
 *   times a floor. It asks where to guess: when the first card's partner is unknown, guess along its lines. With the
 *   Needle it reads as a pair (a dark line means the partner is elsewhere, and a guess along it is free). Built, held
 *   back: it pays back too late for R9.
 * - **Mason's Square** (knowledge): a match lights the two face-down cards at the other corners of the rectangle its two
 *   cards make, until the next flip. Not a random light: where it shows is fixed by where the pair lay, so a player can
 *   read it before matching, and it shows two cards (in the hall room, both halves of one pair). Unlike the
 *   Cartographer's Pin it needs no edge, and unlike the Tallow Candle and the lantern it reaches across the board, not
 *   to the neighbours.
 * - **Lodestone** (knowledge, answering a mistake): once a floor, a miss arms it, and the first card of the next turn
 *   lights its partner wherever it lies. Long Look lights the partners of the two cards just missed; the Lodestone lets
 *   the player choose which card to ask about, so it is spent on a card whose partner they do not know.
 *
 * Each relic is gated twice: on its own rules version (`WAYFINDING_POOL_FROM` or `WAYFINDING_118_FROM`, read by
 * `relic-pool-rules.ts` through `RELIC_POOL_FROM_BY_ID`) and on readiness (`WAYFINDING_POOL_READY`). Rules 116 and older
 * never shelve, gift or fire the first two, and rules 117 and older never the three of rules 118.
 */
export const WAYFINDING_POOL_FROM = 117;

/**
 * Rules 118: the Compass Needle stands aside on the turns a Zone's close replays (`zone-rules.ts`, `zoneReplaying`).
 * Those turns were decided inside the Zone, so a light on them showed the player nothing they could still use; on rules
 * 117 it lit there too (kept, for replays).
 */
export const COMPASS_NEEDLE_ZONE_GUARD_FROM = 118;

/** The rules version the second wayfinding batch is shelved and acts from: the Plumb Line, Mason's Square and Lodestone. */
export const WAYFINDING_118_FROM = 118;

/** Misses a floor the Plumb Line forgives, each one whose two cards share a row or a column. */
export const PLUMB_LINE_FREE_MISSES = 2;

/** Times a floor a miss arms the Lodestone. */
export const LODESTONE_PER_FLOOR = 1;

/** Misses a floor the Scout's Cord forgives, all before the first match after the floor's study. */
export const SCOUTS_CORD_FREE_MISSES = 2;

/** A card the Needle may light: face down, a real pair's (not the joker, not a lone utility card). */
const showable = (tile: Tile): boolean => tile.state === 'hidden' && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

/** Whether two cells of the board share a row or a column (the board's own `columns`, as the renderer lays it). */
export const shareRowOrColumn = (board: Pick<BoardState, 'columns'>, a: number, b: number): boolean => {
    const cols = Math.max(1, Math.floor(board.columns));
    return a >= 0 && b >= 0 && a !== b && (Math.floor(a / cols) === Math.floor(b / cols) || a % cols === b % cols);
};

/** The face-down partners of the card at `index` that share its row or column. */
export const compassPartners = (board: BoardState, index: number): string[] => {
    const card = board.tiles[index];
    if (!card) return [];
    return board.tiles.flatMap((tile, cell) => (cell !== index && tile.pairKey === card.pairKey && showable(tile) && shareRowOrColumn(board, index, cell) ? [tile.id] : []));
};

/** A card turned or a pair matched while the study's clock runs: a Flurry grab (`flurry-rules.ts` resolves it with the study's timer still set). */
const inStudy = (before: Partial<Pick<RunState, 'timerState'>>): boolean => before.timerState?.memorizeRemainingMs != null;

const compassNeedle: RelicPoolHook = {
    id: 'compass_needle',
    onFlip: (run, { before, tileId }) => {
        // A tap in a Flurry's study is not a turn's first card: every face is showing.
        if (run === before || !run.board || inStudy(before)) return run;
        // Rules 118: a turn a Zone's close replays was decided in the Zone, so the Needle shows nothing on it.
        if (run.zoneReplaying === true && runNonNegativeInteger(run.runRulesVersion) >= COMPASS_NEEDLE_ZONE_GUARD_FROM) return run;
        // The first card of a turn: the one the player picks the second by.
        if (run.board.flippedTileIds.length !== 1 || run.board.flippedTileIds[0] !== tileId) return run;
        const index = run.board.tiles.findIndex((tile) => tile.id === tileId);
        const turned = run.board.tiles[index];
        if (turned?.state !== 'flipped' || turned.pairKey === WILD_PAIR_KEY || isSingletonUtilityPairKey(turned.pairKey)) return run;
        // No partner on its lines (or it is lit already): nothing shown, the same run.
        return lightPoolCards(run, 'compass_needle', compassPartners(run.board, index), 'reveal');
    }
};

/** Whether the Scout's Cord still forgives on this run's floor: no match since the study, and a free miss left. */
export const scoutsCordOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor' | 'relicPoolFloorState'>>): boolean =>
    poolFloorScratch(run, 'scouts_cord').armed !== true && relicUsesThisFloor(run, 'scouts_cord') < SCOUTS_CORD_FREE_MISSES;

const scoutsCord: RelicPoolHook = {
    id: 'scouts_cord',
    maxUsesPerFloor: () => SCOUTS_CORD_FREE_MISSES,
    // The first match after the study closes it for the floor (`armed` in the floor's scratch: the floor's match is made).
    onMatch: (run, { before }) => (inStudy(before) || poolFloorScratch(run, 'scouts_cord').armed === true ? run : withPoolFloorScratch(run, 'scouts_cord', { armed: true })),
    waiveMiss: (before, after) =>
        scoutsCordOpen(after)
            ? countRelicUse(recordRelicTrigger(after, { id: 'scouts_cord', effect: 'free_miss', amount: 1, tileIds: [...(before.board?.flippedTileIds ?? [])] }), 'scouts_cord')
            : null
};

// ---- Rules 118: the Plumb Line, Mason's Square and Lodestone ----

/** The cells of the turn's face-up cards on the board as the turn found them. */
const turnCells = (run: Pick<RunState, 'board'>): number[] =>
    (run.board?.flippedTileIds ?? []).map((id) => run.board!.tiles.findIndex((tile) => tile.id === id)).filter((index) => index >= 0);

/** Whether the turn on `before` is a miss the Plumb Line forgives: its first two cards share a row or a column. */
export const plumbLineLined = (before: Pick<RunState, 'board'>): boolean => {
    const cells = turnCells(before);
    return before.board != null && cells.length >= 2 && shareRowOrColumn(before.board, cells[0]!, cells[1]!);
};

/** Whether the Plumb Line still forgives on this run's floor. */
export const plumbLineOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>): boolean => relicUsesThisFloor(run, 'plumb_line') < PLUMB_LINE_FREE_MISSES;

const plumbLine: RelicPoolHook = {
    id: 'plumb_line',
    maxUsesPerFloor: () => PLUMB_LINE_FREE_MISSES,
    waiveMiss: (before, after) =>
        plumbLineOpen(after) && plumbLineLined(before)
            ? countRelicUse(recordRelicTrigger(after, { id: 'plumb_line', effect: 'free_miss', amount: 1, tileIds: [...(before.board?.flippedTileIds ?? [])] }), 'plumb_line')
            : null
};

/**
 * The two cells at the other corners of the rectangle two cells make (the row of one and the column of the other), or
 * none when the two share a row or a column.
 */
export const squareCorners = (board: Pick<BoardState, 'columns'>, a: number, b: number): number[] => {
    const cols = Math.max(1, Math.floor(board.columns));
    const [ra, ca, rb, cb] = [Math.floor(a / cols), a % cols, Math.floor(b / cols), b % cols];
    return ra === rb || ca === cb ? [] : [ra * cols + cb, rb * cols + ca];
};

const masonsSquare: RelicPoolHook = {
    id: 'masons_square',
    onMatch: (run, { before, tiles, clears }) => {
        if (clears || !before.board || !run.board || run.zoneReplaying === true) return run;
        const cells = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id));
        if (cells.some((index) => index < 0)) return run;
        const corners = squareCorners(before.board, cells[0]!, cells[1]!);
        const ids = corners.flatMap((index) => {
            const tile = run.board!.tiles[index];
            return tile && showable(tile) ? [tile.id] : [];
        });
        return lightPoolCards(run, 'masons_square', ids);
    }
};

/** Whether a miss has armed the Lodestone on this floor: the next turn's first card lights its partner. */
export const lodestoneArmed = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): boolean => poolFloorScratch(run, 'lodestone').armed === true;

const lodestone: RelicPoolHook = {
    id: 'lodestone',
    maxUsesPerFloor: () => LODESTONE_PER_FLOOR,
    onMiss: (run) => (lodestoneArmed(run) || relicUsesThisFloor(run, 'lodestone') >= LODESTONE_PER_FLOOR ? run : withPoolFloorScratch(run, 'lodestone', { armed: true })),
    onFlip: (run, { before, tileId }) => {
        if (run === before || !run.board || inStudy(before) || run.zoneReplaying === true || !lodestoneArmed(run)) return run;
        if (run.board.flippedTileIds.length !== 1 || run.board.flippedTileIds[0] !== tileId) return run;
        const turned = run.board.tiles.find((tile) => tile.id === tileId);
        if (turned?.state !== 'flipped' || turned.pairKey === WILD_PAIR_KEY || isSingletonUtilityPairKey(turned.pairKey)) return run;
        const partners = run.board.tiles.filter((tile) => tile.id !== tileId && tile.pairKey === turned.pairKey && showable(tile)).map((tile) => tile.id);
        if (partners.length === 0) return run;
        return countRelicUse(withPoolFloorScratch(lightPoolCards(run, 'lodestone', partners, 'reveal'), 'lodestone', {}), 'lodestone');
    }
};

/**
 * The relics of this family that ship from rules 117 (`WAYFINDING_POOL_FROM`): the Compass Needle. The Scout's Cord is
 * built but held back: gifted with the store off it measured +0.50 / +0.26 floors for the informed-average player (base
 * 31337 / 777001, both intervals reaching 0) and paid back in a median 5 floors (R9: 2), since a player who remembers the
 * study takes a match before the Cord's misses come. The numbers are in the redesign doc's rules-117 section.
 *
 * From rules 118 (`WAYFINDING_118_FROM`) Mason's Square and the Lodestone ship too: each gained floors for the
 * informed-average player on both seed bases, paid back within two floors, kept the store's gain readied, and took a
 * share of first purchases inside ST-4's bars (the redesign doc's rules-118 section). The Plumb Line is built and held
 * back: it gained the most floors of the three but paid back in a median 3-4 floors (R9: 2).
 */
export const WAYFINDING_POOL_READY: readonly RelicId[] = ['compass_needle', 'masons_square', 'lodestone'];

/** One entry per relic of this family, keyed by its id. */
export const WAYFINDING_POOL_HOOKS: readonly RelicPoolHook[] = [compassNeedle, scoutsCord, plumbLine, masonsSquare, lodestone];
