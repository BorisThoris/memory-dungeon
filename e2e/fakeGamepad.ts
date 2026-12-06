import type { Page } from '@playwright/test';

/**
 * A fake controller for e2e (moved out of `controller-navigation.spec.ts` so the glyph spec shares it).
 *
 * Playwright cannot plug in a pad, so the hardware is the only thing faked: a stub
 * `navigator.getGamepads` reports whatever the test is "holding".
 */

export interface PadWindow extends Window {
    __holdPad?: (buttons: number[]) => void;
}

export const installFakePad = async (page: Page, padId = 'e2e standard pad'): Promise<void> => {
    await page.addInitScript((id) => {
        let pressed: number[] = [];
        const snapshot = () => ({
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, (_unused, index) => ({ pressed: pressed.includes(index) })),
            connected: true,
            id,
            index: 0,
            mapping: 'standard',
            timestamp: 0
        });
        Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [snapshot()] });
        (window as PadWindow).__holdPad = (buttons: number[]) => {
            pressed = buttons;
        };
        window.addEventListener('load', () => window.dispatchEvent(new Event('gamepadconnected')));
    }, padId);
};

/**
 * Hold a button for a few frames, then let go — one deliberate press, as a hand would make it.
 *
 * The hold is timed INSIDE the page, in one round trip. Held across two `evaluate` calls it was
 * timed in Playwright round trips instead: under load a 120 ms "tap" became a ~700 ms hold, the
 * pad's auto-repeat fired (`GAMEPAD_REPEAT_DELAY_MS` 420, then every 130), and a single press
 * arrived as four. That is what made the board test fail here — the board consumed the first
 * arrow, ran out of grid, and handed the repeat back, which walked the ring out of the board
 * exactly as designed. A tap has to be a tap, or this suite measures the machine it runs on.
 */
export const pressPad = async (page: Page, button: number): Promise<void> => {
    await page.evaluate(async (code) => {
        (window as PadWindow).__holdPad?.([code]);
        /*
         * Held for 120ms AND until a frame has run since the press: the game reads the pad once a
         * frame (`useGamepadNavigation`), and headless under load draws a frame every few hundred
         * ms, so a fixed 120ms tap fell between two reads and was never seen (2026-10-16: "the
         * d-pad never reached Collection" while the pad's own walk went Profile → Collection →
         * Play). The repeat clock starts at the first read, so a slow frame adds no repeats.
         */
        await new Promise<void>((resolve) => {
            const started = performance.now();
            let frames = 0;
            const tick = (): void => {
                frames += 1;
                if (frames >= 1 && performance.now() - started >= 120) resolve();
                else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });
        (window as PadWindow).__holdPad?.([]);
        // And the release is read before the next press, or two taps arrive as one hold.
        await new Promise<void>((resolve) => {
            const started = performance.now();
            const tick = (): void => {
                if (performance.now() - started >= 120) resolve();
                else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        });
    }, button);
};
