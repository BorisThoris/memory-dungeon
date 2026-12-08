import { expect, test, type Page } from '@playwright/test';
import { SEEN_CARD_MARK_STROKE, seenCardMarkSpan } from '../src/renderer/components/seenCardMarkLayout';
import { TRAIT_MARK_BAR, openTraitMarkBoard } from './traitMarkLegibility';

/**
 * Mark seen cards (`src/renderer/store/seenCards.ts`): with the assist on, a face-down card that was face up this
 * floor wears a tick on its back (`SeenCardMark`). This deals a floor, turns a few cards face up and back down
 * through the run state (so the store's own tracker records them), and measures the marks the camera draws at the
 * Deck's 1280x800 against the trait marks' bar (22 px long, 9 px strokes). Then it shuffles the floor with the game's
 * own shuffle and checks the marks moved with their cards. Screenshots: `test-results/seen-card-marks/`.
 */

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

const SHOTS = 'test-results/seen-card-marks';

/** Deals the floor's board, turns `count` cards face up, then back down: the run state the tracker reads. */
const dealAndSee = async (page: Page, floor: number, count: number): Promise<string[]> =>
    page.evaluate(
        async ({ level, count: seenCount }) => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { buildBoard } = await import('/src/shared/board-build-rules.ts');
            const state = useAppStore.getState();
            useAppStore.setState({ settings: { ...state.settings, seenCardMarksEnabled: true } });
            const run = useAppStore.getState().run!;
            const board = buildBoard(level, { runSeed: 7, runRulesVersion: run.runRulesVersion, suppressFindables: true });
            const plain = board.tiles.map((tile) => ({ ...tile, tileTraitKind: undefined }));
            const seen = plain.slice(0, seenCount).map((tile) => tile.id);
            const base = { ...run, status: 'playing' as const, peekRevealedTileIds: [], lanternLitTileIds: [], realmLitTileIds: [], flashPairRevealedTileIds: [] };
            useAppStore.setState({ run: { ...base, board: { ...board, tiles: plain, flippedTileIds: [] } } });
            useAppStore.setState({ run: { ...base, board: { ...board, tiles: plain, flippedTileIds: [] }, peekRevealedTileIds: seen } });
            useAppStore.setState({ run: { ...base, board: { ...board, tiles: plain, flippedTileIds: [] } } });
            return seen;
        },
        { level: floor, count }
    ) as Promise<string[]>;

const shuffleFloor = async (page: Page): Promise<void> => {
    await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { applyShuffle } = await import('/src/shared/board-power-actions.ts');
        const run = useAppStore.getState().run!;
        useAppStore.setState({ run: applyShuffle({ ...run, shuffleCharges: Math.max(1, run.shuffleCharges) }) });
    });
};

const seenMarks = async (page: Page): Promise<Mark[]> =>
    (
        await page.evaluate(() => (window as unknown as { __e2eGetTraitMarkClientRects: () => Mark[] }).__e2eGetTraitMarkClientRects())
    ).filter((mark) => mark.kind === 'seen');

/** Waits for the marks to stop moving (the deal, the shuffle), so the boxes read are the resting ones. */
const settle = async (page: Page): Promise<Mark[]> => {
    let last = '';
    let marks: Mark[] = [];
    for (let attempt = 0; attempt < 40; attempt += 1) {
        await page.waitForTimeout(600);
        marks = await seenMarks(page);
        const signature = JSON.stringify(marks.map((mark) => [mark.tileId, ...mark.glyphs.map((glyph) => Math.round(glyph.left))]));
        if (signature === last && marks.length > 0) return marks;
        last = signature;
    }
    return marks;
};

const measure = (marks: Mark[], label: string): string[] => {
    const failures: string[] = [];
    for (const mark of marks) {
        if (mark.side !== 'back' || mark.glyphs.length !== 2) {
            failures.push(`${label} ${mark.tileId}: expected a two-stroke tick on the back, got ${mark.glyphs.length} glyphs`);
            continue;
        }
        const width = Math.max(...mark.glyphs.map((glyph) => glyph.right)) - Math.min(...mark.glyphs.map((glyph) => glyph.left));
        const height = Math.max(...mark.glyphs.map((glyph) => glyph.bottom)) - Math.min(...mark.glyphs.map((glyph) => glyph.top));
        const span = Math.max(width, height);
        // A turned stroke's box is not its thickness: scale the layout's stroke by the pixels its span drew at.
        const stroke = (SEEN_CARD_MARK_STROKE * span) / seenCardMarkSpan();
        console.log(`SEEN MARK ${label} ${mark.tileId}: tick ${width.toFixed(1)}x${height.toFixed(1)}, stroke ${stroke.toFixed(1)}`);
        if (span < TRAIT_MARK_BAR.markPx) failures.push(`${label} ${mark.tileId}: mark spans ${span.toFixed(1)} px, under ${TRAIT_MARK_BAR.markPx}`);
        if (stroke < TRAIT_MARK_BAR.glyphPx) failures.push(`${label} ${mark.tileId}: stroke ${stroke.toFixed(1)} px, under ${TRAIT_MARK_BAR.glyphPx}`);
    }
    return failures;
};

test.describe('Mark seen cards', () => {
    test('draws a legible seen mark on each seen face-down card at 1280x800, and it follows the card', async ({ page }) => {
        test.setTimeout(420_000);
        await page.setViewportSize({ width: 1280, height: 800 });
        await openTraitMarkBoard(page);
        const failures: string[] = [];
        for (const floor of [4, 60]) {
            const seen = await dealAndSee(page, floor, 4);
            const marks = await settle(page);
            await page.screenshot({ path: `${SHOTS}/floor-${floor}-1280x800.png` });
            const drawn = marks.map((mark) => mark.tileId);
            console.log(`SEEN MARK floor ${floor}: ${drawn.length} marks drawn for ${seen.length} seen cards`);
            if (drawn.some((id) => !seen.includes(id))) failures.push(`floor ${floor}: a mark on a card never seen`);
            if (drawn.length === 0) failures.push(`floor ${floor}: no seen mark drawn`);
            if (floor === 4 && drawn.length !== seen.length) failures.push(`floor 4: ${drawn.length} marks for ${seen.length} seen cards`);
            failures.push(...measure(marks, `floor ${floor}`));
            if (floor === 4) {
                const before = new Map(marks.map((mark) => [mark.tileId, mark.glyphs[0]!.left]));
                await shuffleFloor(page);
                const after = await settle(page);
                await page.screenshot({ path: `${SHOTS}/floor-4-after-shuffle-1280x800.png` });
                const ids = after.map((mark) => mark.tileId).sort();
                if (JSON.stringify(ids) !== JSON.stringify([...seen].sort())) failures.push(`after the shuffle the marks sit on ${ids.join(',')}`);
                const moved = after.filter((mark) => Math.abs(mark.glyphs[0]!.left - (before.get(mark.tileId) ?? 0)) > 4).length;
                console.log(`SEEN MARK after shuffle: ${moved} of ${after.length} marks moved with their cards`);
                if (moved === 0) failures.push('the shuffle moved no marked card: the check proved nothing');
            }
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });
});
