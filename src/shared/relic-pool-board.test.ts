import { describe, expect, it } from 'vitest';
import type { BoardState, RelicId, RunState, Tile, TileSuit } from './contracts';
import { createNewRun, finishMemorizePhase } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import {
    acrossBoard,
    BOARD_POOL_HOOKS,
    BOARD_POOL_READY,
    boardPoolLit,
    BONE_HEART_SHOWS_FROM_114,
    chalkMarkedTileIds,
    CINDER_HEART_LIT_FROM_114,
    CORNERSTONE_GOLD,
    inBoardCorner,
    inBoardMiddle,
    KEYSTONE_LINKS,
    KEYSTONE_MATCHES_PER_FLOOR,
    onBoardEdge,
    WHISPER_COIN_CARDS
} from './relic-pool-board';
import { RELIC_POOL_FROM } from './relic-pool-rules';
import { TEST_HALL_ROOMS } from './test-hall-rooms';

const SUITS: Record<string, TileSuit> = { e: 'ember', t: 'tide', m: 'moss', b: 'bone' };

/** A board from rows of `pairKey:suit` cells, ids `pairKey-half`. */
const boardOf = (rows: readonly string[], base: BoardState): BoardState => {
    const seen = new Map<string, number>();
    const tiles: Tile[] = rows.flatMap((row) =>
        row.split(' ').map((cell) => {
            const [pairKey, suit] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return { id: `${pairKey}-${half}`, pairKey, symbol: pairKey, label: pairKey, state: 'hidden' as const, suit: SUITS[suit] ?? 'ember' };
        })
    );
    return { ...base, tiles, columns: rows[0]!.split(' ').length, rows: rows.length, pairCount: seen.size, matchedPairs: 0, flippedTileIds: [] };
};

/** A rules-114 run on an authored board, holding `relics`. */
const runOn = (rows: readonly string[], relics: RelicId[], extra: Partial<RunState> = {}): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 114_002, realm: null }));
    return { ...base, runRulesVersion: RELIC_POOL_FROM, relics, board: boardOf(rows, base.board!), lanternLitTileIds: [], relicTriggers: [], relicUsesThisFloor: {}, relicPoolFloorState: {}, ...extra };
};

const hook = (id: RelicId): RelicPoolHook => BOARD_POOL_HOOKS.find((entry) => entry.id === id)!;
const tileOf = (run: RunState, id: string): Tile => run.board!.tiles.find((tile) => tile.id === id)!;
const matched = (run: RunState, ids: readonly string[]): RunState => ({ ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (ids.includes(tile.id) ? { ...tile, state: 'matched' as const } : tile)) } });
/** The card turned face up, as a flip leaves it. */
const turn = (from: RunState, id: string): RunState => ({ ...from, board: { ...from.board!, tiles: from.board!.tiles.map((tile) => (tile.id === id ? { ...tile, state: 'flipped' as const } : tile)), flippedTileIds: [...from.board!.flippedTileIds, id] } });
/** The match hook as the seam calls it: `before` is the run the turn began on, `after` the board with the pair taken. */
const onMatch = (id: RelicId, before: RunState, a: string, b: string, clears = false): RunState => {
    const after = matched(before, [a, b]);
    return hook(id).onMatch!(after, { before, tiles: [tileOf(before, a), tileOf(before, b)], clears, extraLinks: 0 });
};

/** Four by four: a has a corner card, b two edge cards, m and n lie in the middle. */
const POSITION = ['a:t b:e c:t d:e', 'b:e m:t n:e a:t', 'c:t n:e m:t d:e', 'e:e f:t e:e f:t'];

describe('the relic pool, board family (rules 114)', () => {
    it('ships a hook for every relic it readies, and a hall room for each', () => {
        const hooked = new Set(BOARD_POOL_HOOKS.map((entry) => entry.id));
        expect(BOARD_POOL_READY.filter((id) => !hooked.has(id))).toEqual([]);
        const walked = new Set(TEST_HALL_ROOMS.filter((r) => r.build().runRulesVersion >= RELIC_POOL_FROM).flatMap((r) => r.build().relics ?? []));
        expect(BOARD_POOL_READY.filter((id) => !walked.has(id))).toEqual([]);
    });

    it('reads edges, corners, the middle and the card across off the board’s shape, a short last row included', () => {
        const square = runOn(POSITION, []).board!;
        expect([0, 3, 12, 15].every((i) => inBoardCorner(square, i))).toBe(true);
        expect([1, 4, 7, 14].every((i) => onBoardEdge(square, i) && !inBoardCorner(square, i))).toBe(true);
        expect([5, 6, 9, 10].every((i) => inBoardMiddle(square, i) && !onBoardEdge(square, i))).toBe(true);
        expect(acrossBoard(square, 0)).toBe(15);
        expect(acrossBoard(square, 1)).toBe(14);
        // Three columns, seven cards: the last row is one card, so the two cells above its gap are edges and corners.
        const ragged = runOn(['a:t b:e c:t', 'd:e e:t f:e', 'g:t a:t b:e'].map((row, index) => (index === 2 ? 'g:t' : row)), []).board!;
        expect(ragged.tiles).toHaveLength(7);
        expect(inBoardCorner(ragged, 5)).toBe(true);
        expect(inBoardMiddle(ragged, 4)).toBe(false);
        // Row and column mirrored: across from a top corner lies the short row's gap, so no card; across the left edge, the right.
        expect(acrossBoard(ragged, 0)).toBe(-1);
        expect(acrossBoard(ragged, 2)).toBe(6);
        expect(acrossBoard(ragged, 3)).toBe(5);
        expect(acrossBoard(ragged, 4)).toBe(-1);
    });

    it('Cinder Heart: an Ember match lights up to its number of dark cards beside it; another element or a clear lights none', () => {
        const run = runOn(['a:t b:t c:m d:b', 'e:m x:e x:e f:b', 'a:t b:t c:m d:b', 'e:m f:b g:m g:m'], ['cinder_heart']);
        const lit = onMatch('cinder_heart', run, 'x-1', 'x-2');
        expect(lit.lanternLitTileIds).toHaveLength(CINDER_HEART_LIT_FROM_114);
        expect(lit.relicTriggers?.at(-1)).toMatchObject({ id: 'cinder_heart', effect: 'light', amount: CINDER_HEART_LIT_FROM_114 });
        expect(lit.lanternLitTileIds.every((id) => ['b-1', 'c-1', 'e-1', 'f-1', 'b-2', 'c-2'].includes(id))).toBe(true);
        const moss = matched(run, ['g-1', 'g-2']);
        expect(hook('cinder_heart').onMatch!(moss, { before: run, tiles: [tileOf(run, 'g-1'), tileOf(run, 'g-2')], clears: false, extraLinks: 0 })).toBe(moss);
        const clear = matched(run, ['x-1', 'x-2']);
        expect(hook('cinder_heart').onMatch!(clear, { before: run, tiles: [tileOf(run, 'x-1'), tileOf(run, 'x-2')], clears: true, extraLinks: 0 })).toBe(clear);
    });

    it('Bone Heart: the floor’s first Bone card turned shows every other dark Bone card, once; with none left nothing is spent', () => {
        const run = runOn(['a:b b:t c:b d:e', 'e:t f:b g:e h:t', 'a:b b:t c:b d:e', 'e:t f:b g:e h:t'], ['bone_heart']);
        const flip = (from: RunState, id: string) => hook('bone_heart').onFlip!(turn(from, id), { before: from, tileId: id });
        expect(flip(run, 'b-1')).toEqual(turn(run, 'b-1'));
        const shown = flip(run, 'a-1');
        expect([...shown.lanternLitTileIds].sort()).toEqual(['a-2', 'c-1', 'c-2', 'f-1', 'f-2']);
        expect(shown.relicUsesThisFloor?.bone_heart).toBe(BONE_HEART_SHOWS_FROM_114);
        expect(shown.relicTriggers?.at(-1)).toMatchObject({ id: 'bone_heart', effect: 'reveal', amount: 5 });
        const later = { ...run, relicUsesThisFloor: shown.relicUsesThisFloor };
        expect(flip(later, 'c-1').lanternLitTileIds).toEqual([]);
        // The last Bone card turned: no other Bone card is dark, so nothing is shown and the floor's use is kept.
        const lonely = runOn(['a:b b:t', 'b:t a:t'], ['bone_heart']);
        const none = flip(lonely, 'a-1');
        expect(none.relicUsesThisFloor?.bone_heart ?? 0).toBe(0);
        expect(none.relicTriggers).toEqual([]);
    });

    it('Chalk Mark: the floor’s first card turned keeps its face showing while it lies face down, and only that card', () => {
        const run = runOn(['a:t b:e', 'b:e a:t'], ['chalk_mark']);
        const first = turn(run, 'a-1');
        const marked = hook('chalk_mark').onFlip!(first, { before: run, tileId: 'a-1' });
        expect(marked.relicTriggers?.at(-1)).toMatchObject({ id: 'chalk_mark', effect: 'reveal', amount: 1, tileIds: ['a-1'] });
        // Face up it shows anyway; turned back down it keeps its face showing.
        expect(chalkMarkedTileIds(marked)).toEqual([]);
        const down = { ...marked, board: run.board! };
        expect(chalkMarkedTileIds(down)).toEqual(['a-1']);
        const second = turn(down, 'b-1');
        expect(hook('chalk_mark').onFlip!(second, { before: down, tileId: 'b-1' })).toBe(second);
        expect(chalkMarkedTileIds({ ...down, relics: [] })).toEqual([]);
    });

    it('Whisper Coin: every fifth link crossed lights a card, two crossed in one turn light two; between, nothing', () => {
        const run = runOn(['a:t b:e c:t d:e', 'b:e a:t d:e c:t'], ['whisper_coin']);
        const link = (before: number, after: number) => hook('whisper_coin').onChainLink!(run, { before: run, linksBefore: before, linksAfter: after });
        expect(link(5, 6)).toBe(run);
        expect(link(4, 5).lanternLitTileIds).toHaveLength(WHISPER_COIN_CARDS);
        expect(link(3, 11).lanternLitTileIds).toHaveLength(2 * WHISPER_COIN_CARDS);
        const done = { ...run, status: 'levelComplete' as const };
        expect(hook('whisper_coin').onChainLink!(done, { before: run, linksBefore: 4, linksAfter: 5 })).toBe(done);
    });

    it('Spyglass: as a floor opens it lights one pair, never a triple’s three, once a floor', () => {
        const run = runOn(['a:t b:e c:t', 'b:e a:t c:t'], ['spyglass']);
        const triple = { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 'c' || tile.id === 'a-1' ? { ...tile, pairKey: 'c' } : tile)) } };
        const shown = hook('spyglass').onFloorStart!(triple, { before: triple });
        expect(shown.lanternLitTileIds.map((id) => tileOf(shown, id).pairKey)).toEqual(['b', 'b']);
        expect(shown.relicTriggers?.at(-1)).toMatchObject({ id: 'spyglass', effect: 'reveal', amount: 2 });
        expect(hook('spyglass').onFloorStart!(shown, { before: shown })).toBe(shown);
    });

    it('Cartographer’s Pin: an edge card lights the one across, if dark; the middle lights nothing', () => {
        const run = runOn(POSITION, ['cartographers_pin']);
        expect(onMatch('cartographers_pin', run, 'a-1', 'a-2').lanternLitTileIds).toEqual(['f-2']);
        expect(onMatch('cartographers_pin', run, 'b-1', 'b-2').lanternLitTileIds).toEqual(['e-2']);
        expect(onMatch('cartographers_pin', run, 'm-1', 'm-2').lanternLitTileIds).toEqual([]);
        // The card across the first edge card is face up already: the second edge card's is lit instead.
        const across = { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.id === 'e-2' ? { ...tile, state: 'matched' as const } : tile)) } };
        expect(onMatch('cartographers_pin', across, 'b-1', 'b-2').lanternLitTileIds).toEqual(['d-2']);
    });

    it('Cornerstone: a corner match pays its gold, an edge or middle match nothing', () => {
        const run = runOn(POSITION, ['cornerstone'], { gold: 0 });
        expect(onMatch('cornerstone', run, 'a-1', 'a-2').gold).toBe(CORNERSTONE_GOLD);
        expect(onMatch('cornerstone', run, 'b-1', 'b-2').gold).toBe(0);
        expect(onMatch('cornerstone', run, 'm-1', 'm-2').gold).toBe(0);
        // A clearing match still pays.
        const cleared = matched(run, ['a-1', 'a-2']);
        expect(hook('cornerstone').onMatch!(cleared, { before: run, tiles: [tileOf(run, 'a-1'), tileOf(run, 'a-2')], clears: true, extraLinks: 0 }).gold).toBe(CORNERSTONE_GOLD);
    });

    it('Keystone: a floor’s first middle matches add a link each and say so; past its share, and on an edge, none', () => {
        const run = runOn(POSITION, ['keystone']);
        const links = (from: RunState, a: string, b: string) => hook('keystone').comboLinks!(from, { before: from, tiles: [tileOf(from, a), tileOf(from, b)] });
        expect(links(run, 'm-1', 'm-2')).toBe(KEYSTONE_LINKS - 1);
        expect(links(run, 'b-1', 'b-2')).toBe(0);
        const counted = onMatch('keystone', run, 'm-1', 'm-2');
        expect(counted.relicTriggers?.at(-1)).toMatchObject({ id: 'keystone', effect: 'links', amount: KEYSTONE_LINKS - 1 });
        expect(counted.relicUsesThisFloor?.keystone).toBe(1);
        const spent = { ...counted, relicUsesThisFloor: { keystone: KEYSTONE_MATCHES_PER_FLOOR } };
        expect(links(spent, 'n-1', 'n-2')).toBe(0);
        expect(onMatch('keystone', spent, 'n-1', 'n-2').relicTriggers).toEqual(spent.relicTriggers);
    });

    it('tells the soak which triggers are this family’s lights', () => {
        expect(boardPoolLit({ id: 'spyglass', effect: 'reveal' })).toBe(true);
        expect(boardPoolLit({ id: 'cornerstone', effect: 'gold' })).toBe(false);
        expect(boardPoolLit({ id: 'tallow_candle', effect: 'light' })).toBe(false);
    });
});
