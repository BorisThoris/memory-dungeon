import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tile } from '../../shared/contracts';
import { installCanvas2dMock } from '../../test/installCanvas2dMock';
import { getDistantCardBase, paintDistantCard, paintDistantCardBase } from './tileTextures';
import { distantCardLookKey, getDistantCardLook as getLook, getDistantCardLookStats, resetDistantCardLooks } from './distantCardLooks';

const getDistantCardLook = (tile: Tile, faceUp: boolean, locked: boolean, size: number, revision: number): HTMLCanvasElement =>
    getLook(distantCardLookKey(tile, faceUp, locked, size, revision), tile, faceUp, locked, size);

const bases = { face: { uuid: 'static-face' }, ember: { uuid: 'ember-back' }, tide: { uuid: 'tide-back' }, back: { uuid: 'classic-back' } };
vi.mock('./tileTextures', () => ({
    getDistantCardBase: vi.fn((tile: Tile, faceUp: boolean) => (faceUp ? bases.face : tile.suit ? bases[tile.suit as 'ember' | 'tide'] : bases.back)),
    paintDistantCard: vi.fn(),
    paintDistantCardBase: vi.fn()
}));

const card = (id: number, extra: Partial<Tile> = {}): Tile =>
    ({ id: `t${id}`, pairKey: `p${id >> 1}`, symbol: 'A', label: 'A', state: 'hidden', ...extra }) as Tile;

describe('distant card looks', () => {
    let restoreCanvas: () => void;
    beforeEach(() => { restoreCanvas = installCanvas2dMock(); vi.clearAllMocks(); resetDistantCardLooks(); });
    afterEach(() => { resetDistantCardLooks(); restoreCanvas(); });

    it('paints a 2000-card face-down board once per distinct look', () => {
        const tiles = Array.from({ length: 2000 }, (_, i) => card(i, {
            suit: i % 2 ? 'ember' : 'tide',
            ...(i % 100 === 0 ? { findableKind: 'gold' } : {}),
            ...(i % 250 === 0 ? { frost: 2 } : {})
        } as Partial<Tile>));
        const canvases = tiles.map(tile => getDistantCardLook(tile, false, false, 16, 0));
        // tide/ember x (pickup or not) x (frost or not): tiles 0, 500, 1000, 1500 are tide with both.
        const distinct = new Set(canvases);
        expect(vi.mocked(paintDistantCard)).toHaveBeenCalledTimes(distinct.size);
        expect(distinct.size).toBeLessThanOrEqual(6);
        expect(canvases[0]!.width).toBe(16);
        expect(canvases[0]!.height).toBe(24);
        expect(getDistantCardLookStats().hits).toBe(2000 - distinct.size);
        // The page draws what paintDistantCard painted on a slot-sized canvas, with the base scaled there.
        expect(vi.mocked(paintDistantCard).mock.calls[0]!.slice(1)).toEqual([tiles[0], false, false, undefined]);
    });

    it('keeps a look per slot size, per art revision and per base art (an equipped back is a new texture)', () => {
        const tile = card(1);
        const a = getDistantCardLook(tile, false, false, 16, 0);
        expect(getDistantCardLook(card(3), false, false, 16, 0)).toBe(a);
        expect(getDistantCardLook(tile, false, false, 32, 0)).not.toBe(a);
        expect(getDistantCardLook(tile, false, false, 16, 1)).not.toBe(a);
        bases.back = { uuid: 'lantern-moth-back' };
        expect(getDistantCardLook(tile, false, false, 16, 0)).not.toBe(a);
        bases.back = { uuid: 'classic-back' };
        expect(getDistantCardLook(tile, false, false, 16, 0)).toBe(a);
        // The opening lock is a status mark: its own look.
        expect(getDistantCardLook(tile, false, true, 16, 0)).not.toBe(a);
        expect(vi.mocked(getDistantCardBase)).toHaveBeenCalled();
    });

    it('gives a face-up card its own look and scales the static face once per slot size', () => {
        const first = card(1, { state: 'flipped' }), second = card(2, { state: 'flipped' });
        const a = getDistantCardLook(first, true, false, 32, 0);
        const b = getDistantCardLook(second, true, false, 32, 0);
        expect(a).not.toBe(b);
        expect(getDistantCardLook(first, true, false, 32, 0)).toBe(a);
        // A changed card is a new tile object: painted again.
        expect(getDistantCardLook({ ...first }, true, false, 32, 0)).not.toBe(a);
        expect(vi.mocked(paintDistantCardBase)).toHaveBeenCalledTimes(1);
        const scaled = vi.mocked(paintDistantCard).mock.calls.map(call => call[4]);
        expect(scaled.every(base => base === scaled[0] && base instanceof HTMLCanvasElement)).toBe(true);
    });

    it('stays within its budget, dropping the least recently used look first', () => {
        const lookBytes = 32 * 48 * 4;
        resetDistantCardLooks(lookBytes * 3);
        const tiles = Array.from({ length: 4 }, (_, i) => card(i, { state: 'flipped' }));
        // Three looks and the scaled face: the first look is dropped.
        tiles.slice(0, 3).forEach(tile => getDistantCardLook(tile, true, false, 32, 0));
        const stats = getDistantCardLookStats();
        expect(stats.bytes).toBeLessThanOrEqual(lookBytes * 3);
        expect(stats.evictions).toBe(1);
        vi.mocked(paintDistantCard).mockClear();
        getDistantCardLook(tiles[2]!, true, false, 32, 0);
        expect(paintDistantCard).not.toHaveBeenCalled();
        getDistantCardLook(tiles[3]!, true, false, 32, 0);
        expect(paintDistantCard).toHaveBeenCalledTimes(1);
        expect(getDistantCardLookStats().bytes).toBeLessThanOrEqual(lookBytes * 3);
        expect(getDistantCardLookStats().peakBytes).toBeLessThanOrEqual(lookBytes * 3);
    });
});
