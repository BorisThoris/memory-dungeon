import type { BoardState, RelicId, RelicTrigger, RunState, Tile } from './contracts';
import { resolveLanternLight } from './lantern-light-rules';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, payPoolGold, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runNonNegativeInteger } from './run-number-guards';
import { isSingletonUtilityPairKey, WILD_PAIR_KEY } from './tile-identity';

/**
 * **The relic pool, board family** (rules 114, ST-4; owner: agent B of the roster): the Hearts reworked (cinder_heart,
 * bone_heart), information (chalk_mark, whisper_coin, spyglass) and position (cartographers_pin, cornerstone, keystone).
 *
 * Each relic: one trigger, one effect, one number (the constants below, which the words in `relic-pool-rules.ts` read),
 * and a trigger chip whenever it acts (`recordRelicTrigger`). None changes what a floor deals, the slots or the miss
 * bank's rules: they light or show cards (the lantern's field, dark again at the next flip, as the Tallow Candle and the
 * Tide Heart light), pay gold, or add a combo link where the Anchor Chain adds its own.
 *
 * - **Cinder Heart** (rework): an Ember match lights up to `CINDER_HEART_LIT_FROM_114` face-down cards beside it.
 * - **Bone Heart** (rework): the first Bone card turned on a floor shows every other face-down Bone card until the next
 *   flip, so the turn's second card is picked knowing where its partner lies. The rules-109 Heart showed one random card on
 *   every Bone match and measured useless or borderline for the average player at rules 111, 112 and 113 (R7): a random
 *   card is rarely one the player needed. The roster's "first Bone match" probed late (R9: a median 3 floors to first pay,
 *   since early floors deal one Bone pair, whose match leaves no Bone card to show); on the first Bone card it pays on
 *   every floor that deals Bone, a whole suit's faces at the moment they decide a turn.
 * - **Chalk Mark**: the first card turned on a floor keeps its face showing, face down, for the rest of the floor. The
 *   roster's words ("marked with its element") would have shown nothing: a face-down card already shows its element
 *   (`player-visible-board.ts`). The face is what a player would chalk.
 * - **Whisper Coin**: every `WHISPER_COIN_EVERY_LINKS`-th link of a combo lights one face-down card.
 * - **Spyglass**: as a floor opens, one face-down pair's two cards are lit through the study until the first flip.
 * - **Cartographer's Pin**: a match with a card on the board's edge lights the card straight across the board from it
 *   (its row and column mirrored: the opposite edge, the opposite corner from a corner; none where a short last row has a
 *   gap). The renderer lays a short last row from the left (`tileBoardTransform.ts`), as these cells assume.
 * - **Cornerstone**: a match with a card in one of the board's four corners pays `CORNERSTONE_GOLD` gold.
 * - **Keystone**: a floor's first match with a card in the board's middle (a cell on no edge) counts as `KEYSTONE_LINKS`
 *   links of the combo (`KEYSTONE_MATCHES_PER_FLOOR` a floor).
 *
 * Positions are read where the matched cards lay when the turn began (`ctx.tiles` on `ctx.before.board`); what is lit is
 * looked up on the board the turn left. A match that clears the floor lights nothing (the clear darkens every light) but
 * still pays its gold and its link.
 */

/** Face-down cards an Ember match lights beside it, from rules 114 (rules 109's `CINDER_HEART_MAX_LIT` was 3). */
export const CINDER_HEART_LIT_FROM_114 = 2;
/** Bone cards turned a floor that show every other face-down Bone card, from rules 114: the floor's first. */
export const BONE_HEART_SHOWS_FROM_114 = 1;
/** Cards the Chalk Mark keeps showing a floor: the first one turned. */
export const CHALK_MARK_CARDS = 1;
/** Every this many links of a combo, the Whisper Coin lights a card. */
export const WHISPER_COIN_EVERY_LINKS = 5;
/** Cards the Whisper Coin lights at each of those links. */
export const WHISPER_COIN_CARDS = 1;
/** Pairs the Spyglass lights as each floor opens. */
export const SPYGLASS_PAIRS = 1;
/** Cards the Cartographer's Pin lights on an edge match. */
export const CARTOGRAPHERS_PIN_CARDS = 1;
/** Gold a corner match pays under the Cornerstone (probed: at 1 a gifted Cornerstone paid 30 to 46 gold a run, under its own price). */
export const CORNERSTONE_GOLD = 2;
/** Links a floor's first middle match counts as under the Keystone (one more than a match's own). */
export const KEYSTONE_LINKS = 2;
/** Middle matches a floor the Keystone counts twice (three a floor measured no better than one: `yarn soak --relic-value`, 100 seeds). */
export const KEYSTONE_MATCHES_PER_FLOOR = 1;

type Run = RunState;

const hiddenIds = (board: BoardState | null | undefined): Set<string> => new Set((board?.tiles ?? []).filter((tile) => tile.state === 'hidden').map((tile) => tile.id));

/** A card a reveal may show: face down, a real pair's (not the joker, not a lone utility card). */
const showable = (tile: Tile): boolean => tile.state === 'hidden' && tile.pairKey !== WILD_PAIR_KEY && !isSingletonUtilityPairKey(tile.pairKey);

const seeded = (run: Run, id: RelicId, salt = ''): (() => number) =>
    createMulberry32(hashStringToSeed(`${id}:${run.runSeed ?? 0}:${run.runRulesVersion}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.turnsThisFloor)}${salt}`));

// ---- where a card lies ----

/**
 * How many cells touch this one across a side (0 to 4), off the board's shape alone: a board's last row is often short
 * (probed: most floors deal fewer cards than columns x rows), so the cells above its gap are edge cells too.
 */
const sidesTouching = (board: BoardState, index: number): number => {
    const count = board.tiles.length;
    const cols = Math.max(1, Math.floor(board.columns));
    const col = index % cols;
    return Number(index >= cols) + Number(index + cols < count) + Number(col > 0) + Number(col < cols - 1 && index + 1 < count);
};

const onBoard = (board: BoardState, index: number): boolean => index >= 0 && index < board.tiles.length;

const indexOf = (board: BoardState, id: string): number => board.tiles.findIndex((tile) => tile.id === id);

/** On the board's edge: a cell with a side that touches no cell. */
export const onBoardEdge = (board: BoardState, index: number): boolean => onBoard(board, index) && sidesTouching(board, index) <= 3;

/** In a corner of the board: a cell with two sides or more that touch no cell (a short last row makes corners of its own). */
export const inBoardCorner = (board: BoardState, index: number): boolean => onBoard(board, index) && sidesTouching(board, index) <= 2;

/** In the board's middle: a cell on no edge. A board two rows or two columns wide has no middle. */
export const inBoardMiddle = (board: BoardState, index: number): boolean => onBoard(board, index) && sidesTouching(board, index) === 4;

/**
 * The cell straight across the board: its row and its column mirrored (the opposite edge, the opposite corner from a
 * corner). -1 for a cell that is its own mirror, and for a mirror that falls in a short last row's gap: no card lies there.
 */
export const acrossBoard = (board: BoardState, index: number): number => {
    if (!onBoard(board, index)) return -1;
    const cols = Math.max(1, Math.floor(board.columns));
    const rows = Math.ceil(board.tiles.length / cols);
    const across = (rows - 1 - Math.floor(index / cols)) * cols + (cols - 1 - (index % cols));
    return across !== index && onBoard(board, across) ? across : -1;
};

/** Where the two matched cards lay as the turn began. */
const matchedCells = (before: Run, tiles: readonly Tile[]): number[] => (before.board ? tiles.map((tile) => indexOf(before.board!, tile.id)).filter((index) => index >= 0) : []);

// ---- Cinder Heart ----

const cinderHeart: RelicPoolHook = {
    id: 'cinder_heart',
    onMatch: (run, { tiles, clears }) => {
        if (clears || tiles[0].suit !== 'ember' || !run.board) return run;
        const lit = new Set(run.lanternLitTileIds ?? []);
        // Cards already lit count as turned, so the Heart lights only cards still dark (as the rules-109 Heart did).
        const board = { ...run.board, tiles: run.board.tiles.map((tile) => (lit.has(tile.id) && tile.state === 'hidden' ? { ...tile, state: 'flipped' as const } : tile)) };
        const fresh = resolveLanternLight({ board, matchedTileIds: tiles.map((tile) => tile.id), turnsThisFloor: runNonNegativeInteger(run.turnsThisFloor), runSeed: run.runSeed, rulesVersion: run.runRulesVersion, maxLit: CINDER_HEART_LIT_FROM_114 });
        return lightPoolCards(run, 'cinder_heart', fresh);
    }
};

// ---- Bone Heart ----

const boneHeart: RelicPoolHook = {
    id: 'bone_heart',
    maxUsesPerFloor: () => BONE_HEART_SHOWS_FROM_114,
    onFlip: (run, { before, tileId }) => {
        if (run === before || !run.board || relicUsesThisFloor(run, 'bone_heart') >= BONE_HEART_SHOWS_FROM_114) return run;
        const turned = run.board.tiles.find((tile) => tile.id === tileId);
        if (turned?.state !== 'flipped' || turned.suit !== 'bone') return run;
        // Shown until the next flip: the turn's second card, which the player now picks knowing every Bone card.
        const bones = run.board.tiles.filter((tile) => tile.suit === 'bone' && showable(tile)).map((tile) => tile.id);
        const shown = lightPoolCards(run, 'bone_heart', bones, 'reveal');
        // With no Bone card left face down nothing is shown and nothing is spent, as the Tide Heart's pair.
        return shown === run ? run : countRelicUse(shown, 'bone_heart');
    }
};

/** The board family's relics that light or show cards of their own (the soak's afterglow check lets them, `run-soak.ts`). */
const BOARD_POOL_LIGHTS: ReadonlySet<RelicId> = new Set<RelicId>(['cinder_heart', 'bone_heart', 'chalk_mark', 'whisper_coin', 'spyglass', 'cartographers_pin']);

/** Whether a trigger is one of this family's lights or reveals. */
export const boardPoolLit = (trigger: Pick<RelicTrigger, 'id' | 'effect'>): boolean => BOARD_POOL_LIGHTS.has(trigger.id) && (trigger.effect === 'light' || trigger.effect === 'reveal');

// ---- Chalk Mark ----

/** The cards the Chalk Mark keeps showing on this floor, while they are still face down. */
export const chalkMarkedTileIds = (run: Partial<Pick<RunState, 'relicPoolFloorState' | 'board' | 'relics'>>): string[] => {
    if (!(run.relics ?? []).includes('chalk_mark')) return [];
    const hidden = hiddenIds(run.board);
    return (poolFloorScratch(run, 'chalk_mark').tileIds ?? []).filter((id) => hidden.has(id));
};

const chalkMark: RelicPoolHook = {
    id: 'chalk_mark',
    maxUsesPerFloor: () => CHALK_MARK_CARDS,
    onFlip: (run, { before, tileId }) => {
        if (run === before || relicUsesThisFloor(run, 'chalk_mark') >= CHALK_MARK_CARDS) return run;
        const tile = run.board?.tiles.find((candidate) => candidate.id === tileId);
        if (!tile || tile.state !== 'flipped' || tile.pairKey === WILD_PAIR_KEY || isSingletonUtilityPairKey(tile.pairKey)) return run;
        const marked = withPoolFloorScratch(run, 'chalk_mark', { tileIds: [tileId] });
        return countRelicUse(recordRelicTrigger(marked, { id: 'chalk_mark', effect: 'reveal', amount: CHALK_MARK_CARDS, tileIds: [tileId] }), 'chalk_mark');
    }
};

// ---- Whisper Coin ----

/** Up to `count` face-down cards not lit already, drawn from the run's seed. */
const drawDarkCards = (run: Run, id: RelicId, count: number, salt = ''): string[] => {
    const lit = new Set(run.lanternLitTileIds ?? []);
    const dark = (run.board?.tiles ?? []).filter((tile) => showable(tile) && !lit.has(tile.id)).map((tile) => tile.id);
    const rng = seeded(run, id, salt);
    const drawn: string[] = [];
    while (drawn.length < count && dark.length > 0) drawn.push(dark.splice(pickRngIndex(rng, dark.length), 1)[0]!);
    return drawn;
};

const whisperCoin: RelicPoolHook = {
    id: 'whisper_coin',
    onChainLink: (run, { linksBefore, linksAfter }) => {
        // A turn can add several links (a pop, the Anchor Chain, the Keystone): every fifth crossed counts.
        const crossed = Math.floor(linksAfter / WHISPER_COIN_EVERY_LINKS) - Math.floor(linksBefore / WHISPER_COIN_EVERY_LINKS);
        if (crossed <= 0 || run.status !== 'playing') return run;
        return lightPoolCards(run, 'whisper_coin', drawDarkCards(run, 'whisper_coin', crossed * WHISPER_COIN_CARDS, `:${linksAfter}`));
    }
};

// ---- Spyglass ----

const spyglass: RelicPoolHook = {
    id: 'spyglass',
    maxUsesPerFloor: () => SPYGLASS_PAIRS,
    onFloorStart: (run) => {
        if (!run.board || relicUsesThisFloor(run, 'spyglass') >= SPYGLASS_PAIRS) return run;
        const lit = new Set(run.lanternLitTileIds ?? []);
        const byPair = new Map<string, string[]>();
        for (const tile of run.board.tiles) if (showable(tile) && !lit.has(tile.id)) byPair.set(tile.pairKey, [...(byPair.get(tile.pairKey) ?? []), tile.id]);
        // A pair, not a triple's three: two cards the player can take in one turn.
        const pairs = [...byPair.values()].filter((ids) => ids.length === 2);
        if (pairs.length === 0) return run;
        const shown = pairs[pickRngIndex(seeded(run, 'spyglass'), pairs.length)]!;
        return countRelicUse(lightPoolCards(run, 'spyglass', shown, 'reveal'), 'spyglass');
    }
};

// ---- Cartographer's Pin ----

const cartographersPin: RelicPoolHook = {
    id: 'cartographers_pin',
    onMatch: (run, { before, tiles, clears }) => {
        if (clears || !before.board || !run.board) return run;
        const hidden = hiddenIds(run.board);
        const lit = new Set(run.lanternLitTileIds ?? []);
        // The first matched card on an edge whose card across the board is still dark: one card, as the words say.
        for (const index of matchedCells(before, tiles)) {
            if (!onBoardEdge(before.board, index)) continue;
            const across = acrossBoard(run.board, index);
            const target = across >= 0 ? run.board.tiles[across] : undefined;
            if (target && hidden.has(target.id) && !lit.has(target.id) && showable(target)) return lightPoolCards(run, 'cartographers_pin', [target.id].slice(0, CARTOGRAPHERS_PIN_CARDS));
        }
        return run;
    }
};

// ---- Cornerstone ----

const cornerstone: RelicPoolHook = {
    id: 'cornerstone',
    onMatch: (run, { before, tiles }) => (before.board && matchedCells(before, tiles).some((index) => inBoardCorner(before.board!, index)) ? payPoolGold(run, 'cornerstone', CORNERSTONE_GOLD) : run)
};

// ---- Keystone ----

const keystoneCounts = (before: Run, tiles: readonly Tile[]): boolean =>
    relicUsesThisFloor(before, 'keystone') < KEYSTONE_MATCHES_PER_FLOOR && before.board != null && matchedCells(before, tiles).some((index) => inBoardMiddle(before.board!, index));

const keystone: RelicPoolHook = {
    id: 'keystone',
    maxUsesPerFloor: () => KEYSTONE_MATCHES_PER_FLOOR,
    comboLinks: (before, { tiles }) => (keystoneCounts(before, tiles) ? KEYSTONE_LINKS - 1 : 0),
    // `extraLinks` is every pool relic's links together, so the Keystone asks its own question again before counting.
    onMatch: (run, { before, tiles }) =>
        keystoneCounts(before, tiles) ? countRelicUse(recordRelicTrigger(run, { id: 'keystone', effect: 'links', amount: KEYSTONE_LINKS - 1, tileIds: tiles.map((tile) => tile.id) }), 'keystone') : run
};

/**
 * The relics of this family that ship: shelved from rules 114, their hooks live. Rules 114 ships nine of the pool's twenty.
 * Chalk Mark, Whisper Coin, Spyglass, Cornerstone and Keystone are built but held back: the R7 flags measured them
 * useless or negative, or they diluted the store's gain. In 200-seed store ablations (store on minus off, in floors, for
 * the informed-average player, at seed bases 31337 / 1000003), all twenty ready gained +3.04 / +3.36 against +4.63 / +4.55
 * with the price bump alone, and the nine shipped +4.10 / +4.98. `RELIC_POOL_READY` is not version-gated: readying a
 * held-back relic later changes rules-114 shelves, so it needs a rules-version gate of its own.
 */
export const BOARD_POOL_READY: readonly RelicId[] = ['cinder_heart', 'bone_heart', 'cartographers_pin'];

/** One entry per relic of this family, keyed by its id. */
export const BOARD_POOL_HOOKS: readonly RelicPoolHook[] = [cinderHeart, boneHeart, chalkMark, whisperCoin, spyglass, cartographersPin, cornerstone, keystone];
