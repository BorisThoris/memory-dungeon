import { expect, test } from '@playwright/test';
import { installFakePad, pressPad } from './fakeGamepad';
import { openLevel1Play, waitLevel1PlayReady } from './visualScreenHelpers';

/**
 * SR-C2: after a pad press, prompts draw the pad's buttons; after a key, they go back to keys.
 *
 * The pad is faked (`fakeGamepad.ts`); the prompts, the pause menu and the Controls list are the
 * shipping ones. Run at the Deck's panel size, since that is where a glyph has to read (SR-C5);
 * the screenshots land in `test-results/controller-glyphs/` and are worth a look after any change.
 */

const localChromium = process.env.PLAYWRIGHT_CHROMIUM_PATH;
test.use(localChromium ? { launchOptions: { executablePath: localChromium } } : {});

const DECK_VIEWPORT = { width: 1280, height: 800 };
const BUTTON_B = 1;
const BUTTON_Y = 3;
const BUTTON_MENU = 9;
const SHOTS = 'test-results/controller-glyphs';

test.describe('controller glyphs in prompts', () => {
    test.describe.configure({ retries: 0 });

    test('a pad press shows button glyphs; a key press brings the keys back', async ({ page }) => {
        test.setTimeout(300_000);
        await page.setViewportSize(DECK_VIEWPORT);
        await installFakePad(page);
        await openLevel1Play(page);
        await waitLevel1PlayReady(page);

        // Menu pauses; the pause line names the pad's buttons, not "Press P".
        await pressPad(page, BUTTON_MENU);
        const pause = page.getByTestId('game-pause-overlay');
        await expect(pause).toBeVisible();
        const padPrompt = pause.getByTestId('pause-pad-prompt');
        await expect(padPrompt).toBeVisible();
        await expect(padPrompt.getByTestId('gamepad-glyph-menu')).toBeVisible();
        await expect(padPrompt.getByTestId('gamepad-glyph-b')).toBeVisible();
        await expect(pause).not.toContainText('Press P to resume');
        await page.screenshot({ path: `${SHOTS}/pause-pad.png` });

        // B resumes, Y opens Controls: the list is the controller's, drawn as glyphs.
        await pressPad(page, BUTTON_B);
        await expect(pause).toHaveCount(0);
        await pressPad(page, BUTTON_Y);
        const controls = page.getByTestId('game-shortcuts-help-overlay');
        await expect(controls).toBeVisible();
        await expect(controls.getByRole('heading', { name: 'Controller shortcuts' })).toBeVisible();
        for (const id of ['dpad', 'leftStick', 'a', 'b', 'menu', 'lb', 'rb', 'y', 'view']) {
            await expect(controls.getByTestId(`gamepad-glyph-${id}`)).toBeVisible();
        }
        await expect(controls.getByRole('img', { name: 'A button' })).toBeVisible();
        // Legible on a 7-inch panel: no glyph drawn smaller than 24 CSS px.
        const smallest = await controls
            .locator('[data-testid^="gamepad-glyph-"]')
            .evaluateAll((nodes) => Math.min(...nodes.map((node) => node.getBoundingClientRect().height)));
        expect(smallest).toBeGreaterThanOrEqual(24);
        await page.screenshot({ path: `${SHOTS}/controls-pad.png` });

        // A real key hands the prompts back: the same list reads in keys again.
        await page.keyboard.press('Shift');
        await expect(controls.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
        await expect(controls.locator('[data-testid^="gamepad-glyph-"]')).toHaveCount(0);
        await expect(controls).toContainText('Arrow keys');
        await page.screenshot({ path: `${SHOTS}/controls-keyboard.png` });
    });
});
