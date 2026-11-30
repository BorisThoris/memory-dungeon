import type { Page } from '@playwright/test';
import type { TileTraitKind } from '../src/shared/contracts';
import { buildVisualSaveJson, gotoWithSaveAndQuery } from './visualScreenHelpers';

/**
 * ST-5 of the store redesign: a trait's mark has to read on a Steam Deck (1280x800 on a 7-inch
 * screen, about 215 px per inch). The bar, argued in `src/renderer/components/traitMarkLayout.ts`:
 * the whole mark at least 22 px on its long side (0.1 inch, about 22 arcminutes at 40 cm: the
 * preferred character height in ANSI/HFES 100-2007), every glyph at least 9 px on its short side
 * (Valve's smallest Deck text) and glyphs at least 4 px apart, so a count of one, two or three
 * separates.
 */
export const TRAIT_MARK_BAR = { markPx: 22, glyphPx: 9, gapPx: 4 } as const;

/** Glyphs each trait draws (`src/shared/tile-trait-marks.ts`). */
const EXPECTED_GLYPHS = { echo: 2, heavy: 3, conduit: 1, stasis: 1 } as const;
type Kind = keyof typeof EXPECTED_GLYPHS & TileTraitKind;
const KINDS = Object.keys(EXPECTED_GLYPHS) as Kind[];

interface Box {
    bottom: number;
    height: number;
    left: number;
    right: number;
    top: number;
    width: number;
}
interface Mark {
    glyphs: Box[];
    kind: string;
    side: 'face' | 'back';
    tileId: string;
}

/** Opens a hall room (`/?hallRoom=echo`) so the dev seams are up; the board is replaced per floor. */
export const openTraitMarkBoard = async (page: Page): Promise<void> => {
    await gotoWithSaveAndQuery(page, buildVisualSaveJson(true), 'hallRoom=echo');
    await page.waitForFunction(
        () => Boolean((window as unknown as { __e2eGetTraitMarkClientRects?: unknown }).__e2eGetTraitMarkClientRects),
        null,
        { timeout: 180_000 }
    );
};

/**
 * Deals the floor's own board (`buildBoard`, the Descent's layout for that floor) with one pair of
 * each trait, one card of each pair face up. A trait shows on the face only: a face-down card wears
 * none (`player-visible-board.ts`), so the face is where the mark has to read.
 */
export const dealEveryTraitFaceUp = async (page: Page, floor: number): Promise<string[]> =>
    page.evaluate(
        async ({ level, kinds }) => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { buildBoard } = await import('/src/shared/board-build-rules.ts');
            const run = useAppStore.getState().run!;
            const board = buildBoard(level, { runSeed: 7, runRulesVersion: run.runRulesVersion, suppressFindables: true });
            const keys = [...new Set(board.tiles.map((tile) => tile.pairKey))].slice(0, kinds.length);
            const up: string[] = [];
            const tiles = board.tiles.map((tile) => {
                const index = keys.indexOf(tile.pairKey);
                if (index < 0) return { ...tile, tileTraitKind: undefined };
                const first = !up.some((id) => board.tiles.find((other) => other.id === id)?.pairKey === tile.pairKey);
                if (first) up.push(tile.id);
                return { ...tile, tileTraitKind: kinds[index], state: first ? ('flipped' as const) : tile.state };
            });
            useAppStore.setState({ run: { ...run, status: 'playing', board: { ...board, tiles, flippedTileIds: [] } } });
            return up;
        },
        { level: floor, kinds: KINDS as TileTraitKind[] }
    ) as Promise<string[]>;

const readCard = (page: Page, tileId: string): Promise<Box | null> =>
    page.evaluate((id) => {
        const w = window as unknown as {
            __e2eGetTileIdAtGrid1: (row: number, col: number) => string | null;
            __e2eGetTileClientRectAtGrid1: (row: number, col: number) => Box | null;
        };
        for (let row = 1; row <= 16; row += 1) {
            for (let col = 1; col <= 16; col += 1) {
                if (w.__e2eGetTileIdAtGrid1(row, col) === id) return w.__e2eGetTileClientRectAtGrid1(row, col);
            }
        }
        return null;
    }, tileId);

/** Waits for the cards to stop moving (the deal and the flip), so the sizes read are the resting ones. */
const settle = async (page: Page, tileIds: string[]): Promise<void> => {
    let last = '';
    for (let attempt = 0; attempt < 40; attempt += 1) {
        await page.waitForTimeout(600);
        const sizes = await Promise.all(tileIds.map((id) => readCard(page, id)));
        const signature = JSON.stringify(sizes.map((box) => (box ? [Math.round(box.left), Math.round(box.width)] : null)));
        if (signature === last && !signature.includes('null')) return;
        last = signature;
    }
};

/**
 * Measures the face-up trait marks and returns every way they miss the bar, plus a line per mark
 * for the log. An empty failure list with no marks measured is itself a failure.
 */
export const measureTraitMarks = async (page: Page, tileIds: string[], label: string): Promise<{ failures: string[]; rows: string[] }> => {
    await settle(page, tileIds);
    const marks = (await page.evaluate(
        () => (window as unknown as { __e2eGetTraitMarkClientRects: () => Mark[] }).__e2eGetTraitMarkClientRects()
    )).filter((mark) => mark.side === 'face' && tileIds.includes(mark.tileId));
    const failures: string[] = [];
    const rows: string[] = [];
    const seen = new Set<string>();
    for (const tileId of tileIds) {
        const mark = marks.find((entry) => entry.tileId === tileId);
        const card = await readCard(page, tileId);
        if (!mark || !card) {
            failures.push(`${label}: no trait mark drawn on face-up card ${tileId}`);
            continue;
        }
        seen.add(mark.kind);
        const where = `${label} ${mark.kind}`;
        const expected = EXPECTED_GLYPHS[mark.kind as Kind];
        if (mark.glyphs.length !== expected) {
            failures.push(`${where}: ${mark.glyphs.length} glyphs drawn, expected ${expected}`);
            continue;
        }
        const left = Math.min(...mark.glyphs.map((glyph) => glyph.left));
        const right = Math.max(...mark.glyphs.map((glyph) => glyph.right));
        const top = Math.min(...mark.glyphs.map((glyph) => glyph.top));
        const bottom = Math.max(...mark.glyphs.map((glyph) => glyph.bottom));
        const extent = Math.max(right - left, bottom - top);
        const thinnest = Math.min(...mark.glyphs.map((glyph) => Math.min(glyph.width, glyph.height)));
        const sorted = [...mark.glyphs].sort((a, b) => a.left - b.left);
        const gaps = sorted.slice(1).map((glyph, index) => glyph.left - sorted[index]!.right);
        const narrowestGap = gaps.length > 0 ? Math.min(...gaps) : Number.POSITIVE_INFINITY;
        rows.push(
            `${where}: card ${card.width.toFixed(0)}x${card.height.toFixed(0)}, mark ${(right - left).toFixed(1)}x${(bottom - top).toFixed(1)}, ` +
                `glyphs ${mark.glyphs.map((glyph) => `${glyph.width.toFixed(1)}x${glyph.height.toFixed(1)}`).join(' ')}` +
                (gaps.length > 0 ? `, gap ${narrowestGap.toFixed(1)}` : '')
        );
        if (extent < TRAIT_MARK_BAR.markPx) failures.push(`${where}: mark spans ${extent.toFixed(1)} px, under ${TRAIT_MARK_BAR.markPx}`);
        if (thinnest < TRAIT_MARK_BAR.glyphPx) failures.push(`${where}: a glyph is ${thinnest.toFixed(1)} px thin, under ${TRAIT_MARK_BAR.glyphPx}`);
        if (narrowestGap < TRAIT_MARK_BAR.gapPx) failures.push(`${where}: glyphs ${narrowestGap.toFixed(1)} px apart, under ${TRAIT_MARK_BAR.gapPx}`);
        if (left < card.left || right > card.right || top < card.top || bottom > card.bottom) {
            failures.push(`${where}: the mark leaves its card`);
        }
        // Below the face art, which fills the card's upper part to about 0.69 of its height.
        if (top < card.top + card.height * 0.68) failures.push(`${where}: the mark climbs into the face art`);
    }
    for (const kind of KINDS) {
        if (!seen.has(kind)) failures.push(`${label}: no ${kind} mark measured`);
    }
    return { failures, rows };
};
