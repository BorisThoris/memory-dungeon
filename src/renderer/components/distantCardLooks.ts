import type { Tile } from '../../shared/contracts';
import { getDistantCardBase, paintDistantCard, paintDistantCardBase } from './tileTextures';
import { cardStatusMark, realmTileMarkKey } from './realmTileMarkKey';

/*
 * The distant cards' painted looks (`distantCardPage.ts`), painted once per distinct look and copied 1:1 into the
 * pages' atlas slots.
 *
 * A slot used to be painted from the full-size art for every card, every time a page was built. The art is a
 * GPU canvas and the slot a CPU one (`willReadFrequently`), so each paint read the art back from the GPU: 2.5 ms
 * a card on the VM's RTX 3090, 7.5 s for one 1013-pair page rebuild (perf study §10, 2026-12-16). A board of
 * 2026 face-down cards has only a handful of looks (the element or the equipped back, a pickup's shape, a status
 * mark), so here each look is painted once and every page copies it. A face-up look is the card's own, keyed by
 * the tile object; its base (the static face) is scaled once per slot size and copied under its overlay.
 *
 * Every look is painted by `paintDistantCard` on a canvas of the slot's size, exactly as the page's slot was, and
 * copied at 1:1, so a page's pixels are the same as before. The cache holds CPU canvases under a byte budget and
 * drops the least recently used look past it; a page keeps its own copy, so an evicted look is only painted again.
 */

/** The budget: about 1000 looks at the largest slot (64 x 96), 16000 at the smallest. */
export const DISTANT_CARD_LOOK_BUDGET_BYTES = 24 * 1024 * 1024;

interface Look { canvas: HTMLCanvasElement; bytes: number }

const looks = new Map<string, Look>();
const stats = { hits: 0, misses: 0, evictions: 0, bytes: 0, peakBytes: 0 };
let budgetBytes = DISTANT_CARD_LOOK_BUDGET_BYTES;

/** A number per tile object: a face-up look is the card's own (its overlay reads the whole tile), never shared. */
const tileKeys = new WeakMap<Tile, number>();
let nextTileKey = 1;
const tileKey = (tile: Tile): number => {
    let key = tileKeys.get(tile);
    if (key === undefined) { key = nextTileKey++; tileKeys.set(tile, key); }
    return key;
};

const take = (key: string): HTMLCanvasElement | null => {
    const look = looks.get(key);
    if (!look) return null;
    // Most recently used last: a Map iterates in insertion order, so the first entry is the one to evict.
    looks.delete(key);
    looks.set(key, look);
    stats.hits += 1;
    return look.canvas;
};

const evictOver = (budget: number): void => {
    for (const [key, look] of looks) {
        if (stats.bytes <= budget) break;
        looks.delete(key);
        stats.bytes -= look.bytes;
        stats.evictions += 1;
        look.canvas.width = 0; // release the backing store now, not at the next GC
    }
};

const keep = (key: string, canvas: HTMLCanvasElement): HTMLCanvasElement => {
    const bytes = canvas.width * canvas.height * 4;
    // Room first, then the new look: the canvas being handed back is never the one evicted.
    evictOver(budgetBytes - bytes);
    looks.set(key, { canvas, bytes });
    stats.misses += 1;
    stats.bytes += bytes;
    stats.peakBytes = Math.max(stats.peakBytes, stats.bytes);
    return canvas;
};

const slotCanvas = (tileSize: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = tileSize;
    canvas.height = tileSize * 1.5;
    return canvas;
};

/**
 * The name of a distant card's look at one slot size: everything `paintDistantCard` reads for it. Two cards with
 * the same name look the same, so a page whose card became a new object with the same look keeps its slot as it
 * is. `textureRevision` is the board's art revision (an image landed, a back was equipped).
 */
export const distantCardLookKey = (tile: Tile, faceUp: boolean, locked: boolean, tileSize: number,
    textureRevision: number): string => {
    // The base texture's uuid names the art it holds: an element's back, the equipped back (a new back is a new
    // texture), the static face. A back repainted in place when its plate decodes bumps the revision.
    const base = getDistantCardBase(tile, faceUp);
    const art = `${tileSize}|${textureRevision}|${base?.uuid ?? 'none'}`;
    if (faceUp) return `up|${art}|${tileKey(tile)}|${locked ? 1 : 0}`;
    const status = cardStatusMark(tile, locked);
    return `down|${art}|${tile.findableKind ?? ''}|${status ? realmTileMarkKey(status) : ''}`;
};

/**
 * The look named `key` (`distantCardLookKey`): a canvas `tileSize` x `1.5 tileSize` holding exactly what
 * `paintDistantCard` paints for the card, painted now if the cache does not hold it.
 */
export const getDistantCardLook = (key: string, tile: Tile, faceUp: boolean, locked: boolean,
    tileSize: number): HTMLCanvasElement => {
    const cached = take(key);
    if (cached) return cached;
    let scaledBase: HTMLCanvasElement | undefined;
    if (faceUp) {
        // The face-up look's key starts with its art: the static face at this size and revision.
        const baseKey = `base|${key.split('|').slice(1, 4).join('|')}`;
        scaledBase = take(baseKey) ?? undefined;
        if (!scaledBase) {
            const canvas = slotCanvas(tileSize);
            const context = canvas.getContext('2d', { willReadFrequently: true });
            if (context) paintDistantCardBase(context, canvas, getDistantCardBase(tile, true));
            scaledBase = keep(baseKey, canvas);
        }
    }
    const canvas = slotCanvas(tileSize);
    paintDistantCard(canvas, tile, faceUp, locked, scaledBase);
    return keep(key, canvas);
};

export interface DistantCardLookStats { looks: number; bytes: number; peakBytes: number; budgetBytes: number;
    hits: number; misses: number; evictions: number }

/** For the perf seam and tests: how many looks are held, their bytes, and how often the cache answered. */
export const getDistantCardLookStats = (): DistantCardLookStats => ({ looks: looks.size, budgetBytes, ...stats });

/** Empty the cache (the far-card layer unmounting) and set its budget (tests). */
export const resetDistantCardLooks = (budget: number = DISTANT_CARD_LOOK_BUDGET_BYTES): void => {
    budgetBytes = budget;
    evictOver(-1);
    Object.assign(stats, { hits: 0, misses: 0, evictions: 0, bytes: 0, peakBytes: 0 });
};
