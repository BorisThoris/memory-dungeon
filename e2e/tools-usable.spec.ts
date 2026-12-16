import { expect as baseExpect, test, type Page } from '@playwright/test';
import { buildVisualSaveJson, gotoWithSaveAndQuery, mainMenuPlayButton, startClassicRunFromModeSelect, waitForGameHud } from './visualScreenHelpers';
import { dismissStartupIntro } from './startupIntroHelpers';
import { SCENE_CANVAS_PIXEL_BUDGET } from '../src/renderer/components/sceneCanvasLayout';

// A software-rendered WebGL frame can delay even a successful state read past five seconds.
// Keep the actual inventory/board assertions, with the same deadline as room readiness.
const expect = baseExpect.configure({ timeout: 30_000 });

/**
 * Every tool, used the way a player uses it: its dock button pressed, its target picked on the board
 * through the board's own pick handler (the path a click takes after the raycast).
 *
 * The unit suite and the hall walk tools through the rules; this asks whether a player can reach
 * them at all. Written when the question was "are bombs and the other things actually usable?" -
 * the answer for Undo and the Gambit was: only in principle, since both act on a miss and a miss
 * resolved in 850ms (`MISS_DECISION_HOLD_MS` now holds it while either is in hand). With Wait for me on a
 * miss (the setting, or a Calm run) the miss is held with no clock at all until the player acts; the tests
 * at the end walk that hold (`isMissHeldForPlayer`, hall room `wait-on-miss`).
 */

interface Snapshot {
    status: string;
    order: string;
    states: Record<string, string>;
    flipped: string[];
    bombs: number;
    peeks: number;
    peeked: string[];
    shuffles: number;
    region: number;
    pins: string[];
    undo: number;
    flash: number;
    flashed: string[];
}

const read = (page: Page): Promise<Snapshot> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const run = useAppStore.getState().run!;
        return {
            status: run.status,
            order: run.board!.tiles.map((tile) => tile.id).join(','),
            states: Object.fromEntries(run.board!.tiles.map((tile) => [tile.id, tile.state])),
            flipped: run.board!.flippedTileIds,
            bombs: run.bombCharges,
            peeks: run.peekCharges,
            peeked: run.peekRevealedTileIds,
            shuffles: run.shuffleCharges,
            region: run.regionShuffleCharges,
            pins: run.pinnedTileIds,
            undo: run.undoUsesThisFloor,
            flash: run.flashPairCharges,
            flashed: run.flashPairRevealedTileIds
        };
    });

const pick = async (page: Page, id: string): Promise<void> => {
    await page.evaluate((tileId) => {
        const w = window as unknown as {
            __e2eGetTileIdAtGrid1: (r: number, c: number) => string | null;
            __e2ePickTileAtGrid1: (r: number, c: number) => void;
        };
        for (let r = 1; r <= 8; r += 1) {
            for (let c = 1; c <= 8; c += 1) {
                if (w.__e2eGetTileIdAtGrid1(r, c) === tileId) {
                    w.__e2ePickTileAtGrid1(r, c);
                    return;
                }
            }
        }
        throw new Error(`no tile ${tileId} on the board`);
    }, id);
};

/** How many item effects the board's particles have played (`TileBoardParticles`): a verb must land on the board, not just click. */
const itemBursts = async (page: Page): Promise<number> =>
    page.evaluate(() => Number(document.querySelector('canvas[data-particle-item-bursts]')?.getAttribute('data-particle-item-bursts') ?? 0));

/** A phone folds the dock into Items (RunShell); open it the way a player would before reaching for a tool. */
const openItemsIfFolded = async (page: Page): Promise<void> => {
    const toggle = page.getByTestId('tool-tray-toggle');
    if ((await toggle.isVisible().catch(() => false)) && (await toggle.getAttribute('aria-expanded')) !== 'true') {
        await toggle.click();
    }
};

const tool = (page: Page, name: RegExp) => page.getByRole('toolbar', { name: /game controls/i }).getByRole('button', { name }).first();

/** `reduceMotion: false` for a test that reads the board's particles: the setting turns them off. */
const openRoom = async (page: Page, room: string, reduceMotion = true): Promise<void> => {
    await gotoWithSaveAndQuery(page, buildVisualSaveJson(true, reduceMotion), `hallRoom=${room}`);
    await waitForGameHud(page, 150_000);
    await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
};

for (const display of [
    { name: 'desktop', width: 1280, height: 720, scale: 1 },
    { name: 'phone', width: 390, height: 844, scale: 1 },
    { name: '4K', width: 3840, height: 2160, scale: 1 },
    { name: 'scaled 4K', width: 1920, height: 1080, scale: 2 }
]) {
    test.describe(`Normal run on ${display.name}`, () => {
        test.use({ viewport: { width: display.width, height: display.height }, deviceScaleFactor: display.scale });
        test('starts with a usable bomb and keeps rendering stable through a shuffle', async ({ page }) => {
            test.setTimeout(240_000);
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            // Exercise the fresh tutorial at desktop and existing profiles at 4K, with motion on.
            await gotoWithSaveAndQuery(page, buildVisualSaveJson(display.name !== 'desktop', false), '');
            await dismissStartupIntro(page);
            await mainMenuPlayButton(page).click();
            await startClassicRunFromModeSelect(page);
            await waitForGameHud(page, 150_000);
            await expect.poll(async () => (await read(page)).status).toBe('playing');
            await openItemsIfFolded(page);
            const bomb = page.getByTestId('tool-bomb');
            await expect(bomb).toBeVisible();
            await expect(bomb).toBeEnabled();
            expect((await read(page)).bombs).toBe(1);
            await bomb.click();
            if (display.name === 'phone') {
                // The bag closes on a choice so the board is clear to aim at; Items says what is armed.
                await expect(page.getByTestId('tool-tray')).toHaveCount(0);
                await expect(page.getByTestId('tool-tray-toggle')).toHaveAccessibleName(/choose a card to bomb.*armed/i);
            } else {
                await expect(bomb).toHaveAttribute('aria-pressed', 'true');
                await expect(bomb).toHaveAccessibleName(/choose a card to bomb/i);
            }
            // The room uses one canvas: phones spend pixels on the visible window, while larger
            // displays scale the painting within its pixel budget. No CSS-blended layers return.
            const scene = page.getByTestId('gameplay-scene');
            if (display.name.includes('4K')) {
                await expect(scene).toHaveAttribute('data-scene-effect-tier', 'full');
            }
            const painting = await scene.evaluate((node) => {
                    const canvas = node.querySelector<HTMLCanvasElement>('[data-testid="gameplay-scene-canvas"]');
                    const blended = [...node.querySelectorAll('*')].filter((el) => getComputedStyle(el).mixBlendMode !== 'normal').length;
                    return { width: canvas?.width, height: canvas?.height, blended, images: node.querySelectorAll('img').length };
                });
            expect({ blended: painting.blended, images: painting.images }).toEqual({ blended: 0, images: 0 });
            expect(painting.width).toBeGreaterThan(0);
            expect(painting.height).toBeGreaterThan(0);
            // Allow rounding the window's fractional dimensions to whole pixels.
            expect(painting.width! * painting.height!).toBeLessThanOrEqual(SCENE_CANVAS_PIXEL_BUDGET * 1.01);
            if (display.name === 'phone') {
                expect(painting.width).toBeLessThan(1376);
                expect(painting.width).toBeGreaterThanOrEqual(display.width);
                expect(painting.height).toBeGreaterThanOrEqual(display.height);
            } else if (display.name.includes('4K')) {
                expect(painting.width).toBeGreaterThan(1376);
                expect(painting.height).toBeGreaterThan(768);
            } else {
                expect({ width: painting.width, height: painting.height }).toEqual({ width: 1376, height: 768 });
            }
            const target = await page.evaluate(() => {
                const w = window as unknown as {
                    __e2eGetTileClientRectAtGrid1: (r: number, c: number) => { left: number; top: number; width: number; height: number } | null;
                    __e2eGetTileIdAtGrid1: (r: number, c: number) => string | null;
                };
                const rect = w.__e2eGetTileClientRectAtGrid1(1, 1);
                if (!rect) throw new Error('The first card was not rendered');
                return { ...rect, id: w.__e2eGetTileIdAtGrid1(1, 1)! };
            });
            // A real mouse click exercises the canvas raycast, not an injected power inventory.
            await page.mouse.click(target.left + target.width / 2, target.top + target.height / 2);
            await expect.poll(async () => (await read(page)).states[target.id]).toBe('removed');
            expect((await read(page)).bombs).toBe(0);
            expect(Object.values((await read(page)).states).filter((state) => state === 'removed')).toHaveLength(2);

            const canvas = page.getByTestId('tile-board-stage').locator('canvas');
            await canvas.evaluate((node: HTMLCanvasElement) => {
                node.dataset.resizeCount = '0';
                node.dataset.contextLosses = '0';
                node.dataset.resizeEvents = '[]';
                new MutationObserver((records) => {
                    node.dataset.resizeCount = String(Number(node.dataset.resizeCount) + records.length);
                    const events = JSON.parse(node.dataset.resizeEvents!);
                    events.push(...records.map((record) => ({ attribute: record.attributeName, old: record.oldValue,
                        width: node.width, height: node.height, cssWidth: node.clientWidth, cssHeight: node.clientHeight })));
                    node.dataset.resizeEvents = JSON.stringify(events);
                }).observe(node, { attributes: true, attributeFilter: ['width', 'height'], attributeOldValue: true });
                node.addEventListener('webglcontextlost', () => { node.dataset.contextLosses = '1'; });
            });
            await openItemsIfFolded(page);
            await page.getByTestId('tool-shuffle').click();
            await expect.poll(async () => (await read(page)).shuffles).toBe(0);
            await page.waitForTimeout(4000);
            const allocation = await canvas.evaluate((node: HTMLCanvasElement) => ({
                pixels: node.width * node.height, resizes: node.dataset.resizeCount, losses: node.dataset.contextLosses,
                events: JSON.parse(node.dataset.resizeEvents!)
            }));
            expect(allocation.pixels).toBeLessThanOrEqual(3840 * 2160);
            expect(allocation.events).toEqual([]);
            expect(allocation.losses).toBe('0');
            expect(errors).toEqual([]);
            await page.screenshot({ path: `test-results/normal-run-${display.name.replaceAll(' ', '-')}.png` });
        });
    });
}

test.describe('Every tool can be used from the dock', () => {
    test.setTimeout(240_000);

    test('bomb: turn a card, press Bomb, and its pair is gone', async ({ page }) => {
        await openRoom(page, 'bomb');
        await expect(tool(page, /bomb/i)).toBeEnabled();
        await pick(page, 'b-1');
        await expect(tool(page, /bomb/i)).toBeEnabled();
        await tool(page, /bomb/i).click();
        await expect.poll(async () => (await read(page)).states['b-2']).toBe('removed');
        expect((await read(page)).bombs).toBe(0);
    });

    // The trait charges (rules 115, `trait-charge-rules.ts`): bought at the stop, spent through the dock and the board's pick.
    const charges = (page: Page) =>
        page.evaluate(async () => {
            const run = (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!;
            return { sweeps: run.sweepCharges ?? 0, inscriptions: run.inscribeCharges ?? 0, traits: Object.fromEntries(run.board!.tiles.map((tile) => [tile.id, tile.tileTraitKind ?? null])) };
        });

    // A face-down card shows no trait (`player-visible-board.ts`), so the Sweep's target is a trait named in its picker, not a card.
    test('sweep: press Sweep, name Heavy in its picker, and one Heavy pair leaves the board', async ({ page }) => {
        await openRoom(page, 'sweep');
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-sweep')).toBeEnabled();
        await page.getByTestId('tool-sweep').click();
        const picker = page.getByTestId('sweep-picker');
        await expect(picker).toBeVisible();
        // Only Heavy pairs lie face down: the other traits are greyed, and say why.
        await expect(picker.getByRole('button', { name: /^echo: no face-down pair/i })).toBeDisabled();
        await picker.getByRole('button', { name: /^heavy$/i }).click();
        await expect(picker).toHaveCount(0);
        await expect.poll(async () => (await charges(page)).sweeps).toBe(0);
        const states = (await read(page)).states;
        // One of the two Heavy pairs, drawn from the seed; the other stands, and nothing was turned.
        expect([states['a-1'] === 'removed' && states['a-2'] === 'removed', states['e-1'] === 'removed' && states['e-2'] === 'removed'].filter(Boolean)).toHaveLength(1);
        expect((await read(page)).flipped).toEqual([]);
        await openRoom(page, 'sweep-last-pair');
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-sweep')).toBeDisabled();
        await expect(page.getByTestId('tool-sweep')).toHaveAccessibleName(/last pair/i);
    });

    test('inscribe: peek both cards of a pair, press Inscribe, pick Conduit, pick the pair', async ({ page }) => {
        await openRoom(page, 'inscribe');
        await openItemsIfFolded(page);
        // No pair seen yet: the Inscription is greyed, and says why.
        await expect(page.getByTestId('tool-inscribe')).toBeDisabled();
        for (const id of ['a-1', 'a-2']) {
            await openItemsIfFolded(page);
            await tool(page, /peek/i).click();
            await pick(page, id);
            await expect.poll(async () => (await read(page)).peeked, { timeout: 30_000 }).toContain(id);
        }
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-inscribe')).toBeEnabled();
        await page.getByTestId('tool-inscribe').click();
        await expect(page.getByTestId('inscribe-picker')).toBeVisible();
        await expect(page.getByTestId('inscribe-picker').getByRole('button', { name: /^heavy/i })).toHaveCount(0);
        await page.getByTestId('inscribe-picker').getByRole('button', { name: /^conduit/i }).click();
        await expect(page.getByTestId('inscribe-picker')).toHaveCount(0);
        // An unseen pair is not a choice; a card of the seen pair is.
        await pick(page, 'c-1');
        expect((await charges(page)).inscriptions).toBe(1);
        await pick(page, 'a-1');
        await expect.poll(async () => (await charges(page)).inscriptions).toBe(0);
        const traits = (await charges(page)).traits;
        expect([traits['a-1'], traits['a-2'], traits['c-1']]).toEqual(['conduit', 'conduit', null]);
        // What the player sees: the inscribed backs carry the mark (`player-visible-board.ts`).
        const shown = await page.evaluate(async () => {
            const { playerVisibleTile } = await import('/src/shared/player-visible-board.ts');
            const run = (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!;
            return run.board!.tiles.filter((tile) => tile.pairKey === 'a').map((tile) => playerVisibleTile(tile).tileTraitKind ?? null);
        });
        expect(shown).toEqual(['conduit', 'conduit']);
    });

    test('crucible: turn a card, press Crucible, its pair melts and its element is recast', async ({ page }) => {
        await openRoom(page, 'crucible');
        await expect(page.getByTestId('tool-crucible')).toBeDisabled();
        await pick(page, 'a-1');
        await expect(page.getByTestId('tool-crucible')).toBeEnabled();
        await page.getByTestId('tool-crucible').click();
        await expect.poll(async () => (await read(page)).states['a-2']).toBe('removed');
        const suits = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            return { crucibles: run.crucibleCharges, recast: run.board!.tiles.filter((tile) => tile.pairKey.includes('crucible')).map((tile) => tile.suit) };
        });
        expect(suits).toEqual({ crucibles: 0, recast: ['bone', 'bone'] });
        await openRoom(page, 'crucible-last-pair');
        await pick(page, 'b-1');
        await expect(page.getByTestId('tool-crucible')).toBeDisabled();
    });

    test('storm glass: press it on a calm realm floor and the realm\'s peak strikes, lighting what it moved', async ({ page }) => {
        await openRoom(page, 'storm-glass');
        await expect(page.getByTestId('tool-storm_glass')).toBeEnabled();
        await page.getByTestId('tool-storm_glass').click();
        await expect.poll(async () => page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            return { glasses: run.stormGlassCharges, kind: run.lastRealmEvent?.kind ?? null, lit: (run.realmLitTileIds ?? []).length > 0 };
        })).toEqual({ glasses: 0, kind: 'springtide', lit: true });
        await openRoom(page, 'storm-glass-dark');
        await expect(page.getByTestId('tool-storm_glass')).toBeDisabled();
    });

    test('reprise: after three matches press it, and they pay again', async ({ page }) => {
        await openRoom(page, 'reprise-pays', false);
        for (const key of ['a', 'b', 'c']) {
            await pick(page, `${key}-1`);
            await pick(page, `${key}-2`);
            await expect.poll(async () => (await read(page)).states[`${key}-2`], { timeout: 30_000 }).toBe('matched');
            await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        }
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-reprise')).toBeEnabled();
        const before = await page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!.stats.totalScore);
        const bursts = await itemBursts(page);
        await page.getByTestId('tool-reprise').click();
        // First: a stamp holds for a moment, and the polls below can outlast it.
        await expect(page.locator('[data-callout-kind="reprise"]')).toBeAttached();
        await expect.poll(async () => page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!.stats.totalScore)).toBeGreaterThan(before);
        await expect.poll(() => itemBursts(page)).toBeGreaterThan(bursts);
        await expect(page.getByTestId('tool-reprise')).toBeDisabled();
    });

    test("the crown's chips open their sentences over the board, on the screen and without moving it", async ({ page }) => {
        await openRoom(page, 'warden-past-par');
        const chip = page.getByTestId('warden-rules');
        await expect(chip).toBeVisible();
        const line = chip.locator('span').nth(1);
        const opacity = () => line.evaluate((node) => Number(getComputedStyle(node).opacity));
        await expect.poll(opacity).toBe(0);
        const crownHeight = async () => (await page.getByTestId('board-crown').boundingBox())!.height;
        const closed = await crownHeight();
        await chip.focus();
        await expect.poll(opacity).toBe(1);
        const box = (await line.boundingBox())!;
        const viewport = page.viewportSize()!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(await crownHeight()).toBe(closed);
    });

    test('camp: two relics at rank 3 and their blueprint evolve as the floor is left (DGE-014)', async ({ page }) => {
        await openRoom(page, 'evolution-at-camp');
        for (const key of ['a', 'b']) {
            await pick(page, `${key}-1`);
            await pick(page, `${key}-2`);
            await expect.poll(async () => (await read(page)).states[`${key}-2`], { timeout: 30_000 }).toBe('matched');
        }
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('levelComplete');
        await page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().continueToNextLevel());
        await expect.poll(async () => page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!.evolutions ?? []), { timeout: 30_000 }).toContain('lantern_of_recall');
        await page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().openInventoryFromPlaying());
        await expect(page.getByTestId('inventory-meta-frame-run')).toBeVisible({ timeout: 30_000 });
        // A build that outgrows the two columns reads as tabs, charges first: the evolution is on Upgrades.
        const upgradesTab = page.getByTestId('inventory-tab-upgrades');
        if (await upgradesTab.isVisible().catch(() => false)) await upgradesTab.click();
        await expect(page.getByTestId('inventory-evolution-lantern_of_recall')).toBeVisible({ timeout: 30_000 });
        // The evolution wears its mark beside its name.
        await expect(page.getByTestId('inventory-evolution-lantern_of_recall').locator('svg[data-evolution-glyph="lantern_of_recall"]')).toBeVisible();
        await page.getByTestId('inventory-evolution-lantern_of_recall').screenshot({ path: 'test-results/tools-usable/evolution-chip.png' });
    });

    test('hold: press it, match a pair, and Release breaks what was held', async ({ page }) => {
        await openRoom(page, 'hold-release', false);
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-hold')).toBeEnabled();
        const bursts = await itemBursts(page);
        await page.getByTestId('tool-hold').click();
        await expect.poll(async () => page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!.holding)).toBe(true);
        await expect.poll(() => itemBursts(page)).toBeGreaterThan(bursts);
        await pick(page, 'a-1');
        await pick(page, 'a-2');
        await expect.poll(async () => (await read(page)).states['a-2'], { timeout: 30_000 }).toBe('matched');
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        await page.getByTestId('tool-hold').click();
        await expect.poll(async () => page.evaluate(async () => {
            const run = (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().run!;
            return { holding: run.holding === true, released: run.holdsReleasedThisFloor ?? 0 };
        }), { timeout: 30_000 }).toEqual({ holding: false, released: 1 });
    });

    test('carve: press it, pick a way with an arrow key, and the next pop walks that way', async ({ page }) => {
        await openRoom(page, 'carve-right', false);
        await openItemsIfFolded(page);
        await expect(page.getByTestId('tool-carve')).toBeEnabled();
        const bursts = await itemBursts(page);
        await page.getByTestId('tool-carve').click();
        await expect(page.getByTestId('carve-picker')).toBeVisible();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByTestId('carve-arrow')).toBeVisible();
        await expect(page.getByTestId('carve-arrow')).toHaveAttribute('data-direction', 'right');
        await expect.poll(() => itemBursts(page)).toBeGreaterThan(bursts);
        await pick(page, 'm-1');
        await pick(page, 'm-2');
        await expect.poll(async () => (await read(page)).states['b-1'], { timeout: 30_000 }).toBe('removed');
        expect((await read(page)).states['a-1']).toBe('hidden');
        await expect(page.getByTestId('carve-arrow')).toHaveCount(0);
    });

    test('carve: a swipe across the picker picks the way', async ({ page }) => {
        await openRoom(page, 'carve-right');
        await openItemsIfFolded(page);
        await page.getByTestId('tool-carve').click();
        await expect(page.getByTestId('carve-picker')).toBeVisible();
        const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
        await page.mouse.move(viewport.width / 2 - 60, viewport.height / 2);
        await page.mouse.down();
        await page.mouse.move(viewport.width / 2 + 60, viewport.height / 2, { steps: 4 });
        await page.mouse.up();
        await expect(page.getByTestId('carve-arrow')).toHaveAttribute('data-direction', 'right');
    });

    test('bell: press it where the realm holds cards, and they go free', async ({ page }) => {
        await openRoom(page, 'still-bell');
        await expect(page.getByTestId('tool-still_bell')).toBeEnabled();
        await page.getByTestId('tool-still_bell').click();
        await expect.poll(async () => page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            return { bells: run.stillBellCharges, frozen: run.board!.tiles.some((tile) => tile.pairKey === 'a' && (tile.frost ?? 0) > 0) };
        })).toEqual({ bells: 0, frozen: false });
        await openRoom(page, 'still-bell-quiet');
        await expect(page.getByTestId('tool-still_bell')).toBeDisabled();
    });

    test("purse: press it and the Miser's Purse is taken up, the bank down to three", async ({ page }) => {
        await openRoom(page, 'misers-purse-offer');
        await expect(page.getByTestId('tool-misers_purse')).toBeEnabled();
        await page.getByTestId('tool-misers_purse').click();
        await expect.poll(async () => page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            return { relics: run.relics ?? [], offers: run.misersPurseOffers };
        })).toEqual({ relics: ['misers_purse'], offers: 0 });
        await expect(page.getByTestId('tool-misers_purse')).toHaveCount(0);
    });

    test('curio: match its pair and a crucible appears in the dock, ready to use', async ({ page }) => {
        await openRoom(page, 'curio');
        await expect(page.getByTestId('tool-crucible')).toHaveCount(0);
        await pick(page, 'a-1');
        await pick(page, 'a-2');
        await expect.poll(async () => (await read(page)).states['a-2'], { timeout: 30_000 }).toBe('matched');
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        await openItemsIfFolded(page);
        await pick(page, 'b-1');
        await expect(page.getByTestId('tool-crucible')).toBeEnabled();
        await page.getByTestId('tool-crucible').click();
        await expect.poll(async () => (await read(page)).states['b-2']).toBe('removed');
    });

    test('ignite: at Inferno press Ignite, turn four cards with nothing resolving, press Resolve', async ({ page }) => {
        await openRoom(page, 'zone', false);
        await expect(tool(page, /ignite/i)).toBeEnabled();
        const bursts = await itemBursts(page);
        await tool(page, /ignite/i).click();
        await expect.poll(async () => page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            return useAppStore.getState().run?.zone?.pairs ?? 0;
        })).toBe(3);
        await expect(page.getByTestId('zone-veil')).toHaveAttribute('data-zone', 'true');
        await expect(page.getByTestId('hud-zone')).toHaveText('ZONE');
        await expect.poll(() => itemBursts(page)).toBeGreaterThan(bursts);
        for (const id of ['a-1', 'a-2', 'c-1', 'd-1']) await pick(page, id);
        await expect.poll(async () => (await read(page)).flipped.length).toBe(4);
        expect((await read(page)).status).toBe('playing');
        await expect(tool(page, /resolve/i)).toBeEnabled();
        const ignited = await itemBursts(page);
        await tool(page, /resolve/i).click();
        await expect.poll(async () => (await read(page)).states['a-2']).toBe('matched');
        await expect.poll(() => itemBursts(page)).toBeGreaterThan(ignited);
        const after = await read(page);
        expect(after.flipped).toEqual([]);
        expect(after.states['c-1']).toBe('hidden');
        await expect(page.getByTestId('zone-veil')).toHaveAttribute('data-zone', 'false');
    });

    test('bomb: cancel targeting and preserve the last-pair guard', async ({ page }) => {
        await openRoom(page, 'bomb');
        const bomb = page.getByTestId('tool-bomb');
        await bomb.click();
        await expect(bomb).toHaveAttribute('aria-pressed', 'true');
        await bomb.click();
        await expect(bomb).toHaveAttribute('aria-pressed', 'false');
        await bomb.click();
        await page.keyboard.press('Escape');
        await expect(bomb).toHaveAttribute('aria-pressed', 'false');
        expect((await read(page)).status).toBe('playing');
        expect((await read(page)).bombs).toBe(1);
        await pick(page, 'b-1');
        expect((await read(page)).states['b-1']).toBe('flipped');
        expect((await read(page)).bombs).toBe(1);
        await openRoom(page, 'bomb-last-pair');
        await expect(page.getByTestId('tool-bomb')).toBeDisabled();
        expect((await read(page)).bombs).toBe(1);
    });

    test('peek: press Peek, pick a card, it shows', async ({ page }) => {
        await openRoom(page, 'peek');
        await pick(page, 'a-1');
        await expect(page.getByTestId('tool-peek')).toBeDisabled();
        await expect(page.getByTestId('tool-peek')).toHaveAccessibleName('Finish the current flip first');
        await pick(page, 'a-2');
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        await tool(page, /peek/i).click();
        await pick(page, 'b-1');
        await expect.poll(async () => (await read(page)).peeked, { timeout: 30_000 }).toContain('b-1');
        expect((await read(page)).peeks).toBe(0);
    });

    test('shuffle: press Shuffle and the hidden cards move', async ({ page }) => {
        await openRoom(page, 'shuffle');
        const before = await read(page);
        await tool(page, /shuffle hidden/i).click();
        await expect.poll(async () => (await read(page)).shuffles).toBe(before.shuffles - 1);
        expect((await read(page)).order).not.toBe(before.order);
    });

    test('swap: press Swap, pick two cards, they trade places', async ({ page }) => {
        await openRoom(page, 'tile-swap');
        const before = await read(page);
        await tool(page, /swap two/i).click();
        await pick(page, 'a-1');
        await pick(page, 'f-2');
        await expect.poll(async () => (await read(page)).order).not.toBe(before.order);
        expect((await read(page)).region).toBe(before.region - 1);
    });

    test('row shuffle: press the row tool, pick a card, its row moves', async ({ page }) => {
        await openRoom(page, 'row-shuffle');
        const before = await read(page);
        await tool(page, /shuffle one row/i).click();
        await pick(page, 'a-1');
        await expect.poll(async () => (await read(page)).order).not.toBe(before.order);
        expect((await read(page)).region).toBe(before.region - 1);
    });

    test('pin: press Pin, pick a card, it is pinned', async ({ page }) => {
        await openRoom(page, 'pin');
        await tool(page, /pin up to/i).click();
        await pick(page, 'a-1');
        await expect.poll(async () => (await read(page)).pins).toContain('a-1');
    });

    test('flash: press the flash tool and a pair shows', async ({ page }) => {
        await openRoom(page, 'flash-pair');
        await tool(page, /reveal a random/i).click();
        await expect.poll(async () => (await read(page)).flashed.length).toBe(2);
        expect((await read(page)).flash).toBe(0);
    });

    test('gambit: after a miss, a third card completes the pair', async ({ page }) => {
        await openRoom(page, 'gambit');
        await pick(page, 'a-1');
        await pick(page, 'b-1');
        await pick(page, 'a-2');
        await expect.poll(async () => (await read(page)).states['a-2'], { timeout: 30_000 }).toBe('matched');
        expect((await read(page)).states['b-1']).toBe('hidden');
    });

    test('undo: after a miss, press Undo and both cards go back with nothing spent but the undo', async ({ page }) => {
        await openRoom(page, 'undo');
        // Headless WebGL runs at a few frames a second; the player's own game-speed setting stretches
        // the window so the test measures the button, not the renderer.
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const run = useAppStore.getState().run!;
            useAppStore.setState({ run: { ...run, resolveDelayMultiplier: 6 } });
        });
        await pick(page, 'a-1');
        await pick(page, 'b-1');
        await expect(tool(page, /undo the flip/i)).toBeEnabled({ timeout: 10_000 });
        await tool(page, /undo the flip/i).click({ force: true });
        await expect.poll(async () => (await read(page)).undo, { timeout: 30_000 }).toBe(0);
        const after = await read(page);
        expect(after.states['a-1']).toBe('hidden');
        expect(after.states['b-1']).toBe('hidden');
    });
});

/** The pace slider at its fastest: without the hold a miss would be gone in about a second (`MISS_DECISION_HOLD_MS` x 0.5). */
const fastestPace = async (page: Page): Promise<void> => {
    await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const run = useAppStore.getState().run!;
        useAppStore.setState({ run: { ...run, resolveDelayMultiplier: 0.5 } });
    });
};

const missesLeft = (page: Page): Promise<number | null> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { missesLeft: left } = await import('/src/shared/miss-bank.ts');
        return left(useAppStore.getState().run!);
    });

/** Whether two client rects overlap. */
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { left: number; top: number; width: number; height: number }): boolean =>
    a.x < b.left + b.width && b.left < a.x + a.width && a.y < b.top + b.height && b.top < a.y + a.height;

const tileRect = (page: Page, id: string) =>
    page.evaluate((tileId) => {
        const w = window as unknown as {
            __e2eGetTileIdAtGrid1: (r: number, c: number) => string | null;
            __e2eGetTileClientRectAtGrid1: (r: number, c: number) => { left: number; top: number; width: number; height: number } | null;
        };
        for (let r = 1; r <= 8; r += 1) {
            for (let c = 1; c <= 8; c += 1) {
                if (w.__e2eGetTileIdAtGrid1(r, c) === tileId) return w.__e2eGetTileClientRectAtGrid1(r, c);
            }
        }
        return null;
    }, id);

test.describe('Wait for me on a miss (Playable at Your Own Pace)', () => {
    // A cold hall room on a loaded machine can take most of the default two minutes to boot.
    test.beforeEach(() => {
        test.setTimeout(240_000);
    });

    test('a miss with a Gambit or Undo in hand waits until the player acts: Undo, then Go on by keyboard', async ({ page }) => {
        await openRoom(page, 'wait-on-miss');
        await fastestPace(page);
        await pick(page, 'a-1');
        await pick(page, 'b-1');
        const prompt = page.getByTestId('miss-held-prompt');
        await expect(prompt).toBeVisible();
        // Read out once by its own status region, and named for both tools in hand.
        await expect(prompt.getByRole('status')).toContainText(/your turn is waiting/i);
        await expect(prompt.getByRole('status')).toContainText(/gambit.*undo/i);
        // Five times the old hold at this pace: nothing turns back by itself.
        await page.waitForTimeout(6_000);
        expect((await read(page)).status).toBe('resolving');
        expect((await read(page)).flipped).toEqual(['a-1', 'b-1']);
        await page.screenshot({ path: test.info().outputPath('miss-held-desktop.png') });

        await openItemsIfFolded(page);
        await tool(page, /undo the flip/i).click({ force: true });
        await expect.poll(async () => (await read(page)).undo, { timeout: 30_000 }).toBe(0);
        expect((await read(page)).status).toBe('playing');
        await expect(prompt).toHaveCount(0);
        const missesBefore = await missesLeft(page);

        // Undo spent, the Gambit still in hand: the next miss waits too, and Go on is a keyboard stop.
        await pick(page, 'c-1');
        await pick(page, 'd-1');
        await expect(prompt).toBeVisible();
        await expect(prompt).toHaveAttribute('data-undo', 'false');
        await page.waitForTimeout(3_000);
        expect((await read(page)).status).toBe('resolving');
        const goOn = page.getByTestId('miss-held-go-on');
        await expect(goOn).toHaveAccessibleName(/go on/i);
        await goOn.focus();
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        const after = await read(page);
        expect(after.states['c-1']).toBe('hidden');
        expect(after.states['d-1']).toBe('hidden');
        expect(await missesLeft(page)).toBe((missesBefore ?? 0) - 1);
        await expect(prompt).toHaveCount(0);
    });

    test('without the option a miss still resolves by itself, with no prompt', async ({ page }) => {
        await openRoom(page, 'undo');
        await fastestPace(page);
        await pick(page, 'a-1');
        await pick(page, 'b-1');
        await expect(page.getByTestId('miss-held-prompt')).toHaveCount(0);
        await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        expect((await read(page)).states['a-1']).toBe('hidden');
    });

    test.describe('on a phone', () => {
        test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
        test('the prompt clears the missed cards and the dock, and a tap on Go on goes on', async ({ page }) => {
            await openRoom(page, 'wait-on-miss');
            await pick(page, 'a-1');
            await pick(page, 'b-1');
            const prompt = page.getByTestId('miss-held-prompt');
            await expect(prompt).toBeVisible();
            const box = (await prompt.boundingBox())!;
            const viewport = page.viewportSize()!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            for (const id of ['a-1', 'b-1']) {
                const rect = await tileRect(page, id);
                expect(rect, `${id} is not on the board`).not.toBeNull();
                expect(overlaps(box, rect!), `the prompt covers ${id}`).toBe(false);
            }
            const dock = await page.getByRole('toolbar', { name: /game controls/i }).boundingBox();
            if (dock) {
                expect(overlaps(box, { left: dock.x, top: dock.y, width: dock.width, height: dock.height }), 'the prompt covers the dock').toBe(false);
            }
            const goOn = (await page.getByTestId('miss-held-go-on').boundingBox())!;
            expect(goOn.height).toBeGreaterThanOrEqual(44);
            await page.screenshot({ path: test.info().outputPath('miss-held-phone.png') });
            await page.getByTestId('miss-held-go-on').tap();
            await expect.poll(async () => (await read(page)).status, { timeout: 30_000 }).toBe('playing');
        });
    });
});
