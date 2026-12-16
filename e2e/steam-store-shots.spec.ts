import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { expectGameplayReady } from './playablePathHelpers';
import { buildVisualSaveJson, gotoWithSave, mainMenuPlayButton } from './visualScreenHelpers';

/*
 * Steam store screenshot takes (SR-B7 in `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md`). Not a gate: the point is a folder of
 * candidate frames for a human to pick from. Steam asks for real gameplay at 1920x1080 or more, so this plays a real
 * Classic run from the main menu at the normal pace (no test-pace TEST tag), with Reduce Motion off (no notice, full
 * effects), at 1920x1080 and device scale 1, and photographs it often: the study phase of each floor, turns with cards
 * face up, chains and pops, the floor-clear beat, the store stop and the travel doors.
 *
 *   STORE_SHOTS_OUT=/mnt/d/agent-work/memory-dungeon/<date>-store-shots STORE_SHOTS_FLOORS=9 PLAYWRIGHT_PORT=<port> \
 *     gpuq yarn -s playwright test e2e/steam-store-shots.spec.ts --workers=1
 *
 * It skips itself unless STORE_SHOTS_OUT is set, so a bare `yarn test:e2e` never spends an hour here.
 *
 * Run it in the VM through `gpuq` and check the renderer names the GPU (logged first): SwiftShader frames are too slow
 * for the effects to show. Frames are PNG at 1920x1080 and bulky: keep them on D:, never in the repo. Proven
 * 2026-12-16: two floors on the RTX 3090 in three minutes, 10 frames.
 */
const OUT = process.env.STORE_SHOTS_OUT ?? '';
const MAX_FLOOR = Number(process.env.STORE_SHOTS_FLOORS ?? 9);
const MISS_RATE = Number(process.env.STORE_SHOTS_MISS_RATE ?? 0.12);
const SEED = Number(process.env.STORE_SHOTS_SEED ?? 4242);

test.skip(!OUT, 'store screenshot takes run only with STORE_SHOTS_OUT set');

test.use({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    contextOptions: { reducedMotion: 'no-preference' },
    // An hour-long run: the config's trace and video would be recorded for all of it and only discarded on a pass.
    trace: 'off',
    video: 'off',
    screenshot: 'off'
});

test.beforeEach(async ({ page }) => {
    // The main menu's world record panel would otherwise show a real player's name; the run never shows it.
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Seeker', score: 0, at: '2026-12-01T00:00:00Z' } } })
    );
});

interface Snapshot {
    view: string;
    status: string | null;
    level: number;
    memorize: boolean;
    flipped: { id: string; k: string }[];
    hidden: { id: string; k: string; q?: number }[];
    blocked: string | null;
}

const snapshot = (page: Page): Promise<Snapshot> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { view, run } = useAppStore.getState();
        return {
            view,
            status: run?.status ?? null,
            level: run?.board?.level ?? 0,
            memorize: run?.status === 'memorize',
            flipped: (run?.board?.tiles ?? [])
                .filter((tile) => run?.board?.flippedTileIds.includes(tile.id))
                .map((tile) => ({ id: tile.id, k: tile.pairKey })),
            blocked: run?.stickyBlockIndex != null ? run.board?.tiles[run.stickyBlockIndex]?.id ?? null : null,
            hidden: (run?.board?.tiles ?? [])
                .filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__') && !((tile.frost ?? 0) > 0) && tile.vined !== true)
                .map((tile) => ({ id: tile.id, k: tile.pairKey, q: tile.seq }))
        };
    });

const press = (page: Page, ids: string[]) =>
    page.evaluate(async (tileIds) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        for (const id of tileIds) useAppStore.getState().pressTile(id);
    }, ids);

test('Steam store takes: a real Classic run at 1920x1080', async ({ page }) => {
    test.setTimeout(10_800_000);
    mkdirSync(OUT, { recursive: true });
    let shots = 0;
    const shot = async (name: string) => {
        await page.screenshot({ path: `${OUT}/${String(++shots).padStart(3, '0')}-${name}.png` });
        if (shots % 10 === 1) console.log(`[store-shots] ${shots} frames, last ${name}`);
    };

    const save = JSON.parse(buildVisualSaveJson(true, false)) as { settings: Record<string, unknown> };
    save.settings.masterVolume = 0;
    save.settings.musicVolume = 0;
    save.settings.sfxVolume = 0;
    await gotoWithSave(page, JSON.stringify(save));
    // The shared helpers wait 60 s for the menu; on the shared VM under load the boot takes longer, so wait here,
    // as `dismissStartupIntro` does: skip the intro whenever it is up, and go on only once it is gone and Play shows
    // (Play is visible behind the intro, and a click then lands on the intro).
    const intro = page.getByRole('dialog', { name: /startup relic intro/i });
    await expect
        .poll(
            async () => {
                const introUp = await intro.isVisible().catch(() => false);
                if (introUp) await intro.press('Escape', { timeout: 2_000 }).catch(() => {});
                return !introUp && (await mainMenuPlayButton(page).isVisible().catch(() => false));
            },
            { timeout: 900_000, intervals: [500, 1000, 2000] }
        )
        .toBe(true);
    const renderer = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return info ? String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    });
    console.log(`[store-shots] renderer: ${renderer}`);
    await mainMenuPlayButton(page).click({ timeout: 120_000 });
    const choosePath = page.getByRole('region', { name: /choose your path/i });
    await expect(choosePath).toBeVisible({ timeout: 300_000 });
    // Starting the run builds the board on the page's main thread; on the loaded VM the click's own acknowledgement
    // waited past two minutes (2026-12-08), so it gets as long as the board does.
    await choosePath.getByRole('button', { name: 'Start run', exact: true }).click({ timeout: 600_000 });
    console.log('[store-shots] run started, waiting for the board');
    // The run's loading screen waits on every asset (up to its 12 s cap per step); on the loaded VM that is minutes.
    await expect(page.getByTestId('tile-board-frame')).toBeVisible({ timeout: 600_000 });
    await expectGameplayReady(page);
    console.log('[store-shots] board up');

    let seed = SEED;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let level = 0;
    let studied = false;
    let turn = 0;
    let idle = 0;
    for (let step = 0; step < 4000; step += 1) {
        const s = await snapshot(page);
        if (s.view === 'gameOver' || s.status === 'gameOver') {
            await page.waitForTimeout(1500);
            await shot(`run-end-f${s.level}`);
            break;
        }
        if (s.level !== level) {
            level = s.level;
            studied = false;
            if (level > MAX_FLOOR) break;
        }
        if (s.memorize && !studied) {
            await page.waitForTimeout(900);
            await shot(`f${level}-study`);
            studied = true;
            continue;
        }
        if (s.status === 'levelComplete') {
            await page.waitForTimeout(700);
            await shot(`f${level}-clear`);
            const descend = page.getByRole('button', { name: /descend/i }).first();
            if (await descend.isVisible().catch(() => false)) {
                await shot(`f${level}-store`);
                await descend.click();
                await page.waitForTimeout(600);
            }
            const door = page.locator('[data-testid^="realm-door-"][data-severity="calm"]').first();
            const anyDoor = page.getByTestId(`realm-door-${Math.floor(rand() * 3)}`);
            const pick = (await door.isVisible().catch(() => false)) ? door : anyDoor;
            if (await pick.isVisible().catch(() => false)) {
                await shot(`f${level}-doors`);
                await pick.click();
            }
            await page.waitForTimeout(800);
            continue;
        }
        if (s.status !== 'playing') {
            idle += 1;
            if (idle > 2000) throw new Error(`[store-shots] stuck: view=${s.view} status=${s.status} level=${s.level}`);
            if (idle % 100 === 1) {
                console.log(`[store-shots] waiting: view=${s.view} status=${s.status} level=${s.level}`);
                await page.screenshot({ path: `${OUT}/zz-waiting-${step}.png` });
            }
            await page.waitForTimeout(300);
            continue;
        }
        idle = 0;
        const open = s.flipped[0];
        if (open && s.flipped.length === 1) {
            const match = s.hidden.find((tile) => tile.k === open.k);
            const any = s.hidden[Math.floor(rand() * s.hidden.length)];
            const second = rand() < MISS_RATE ? any : match ?? any;
            if (second) await press(page, [second.id]);
            await page.waitForTimeout(500);
            continue;
        }
        if (s.flipped.length === 2 && s.flipped[0]!.k === s.flipped[1]!.k) {
            const third = s.hidden.find((tile) => tile.k === s.flipped[0]!.k);
            if (third) await press(page, [third.id]);
            await page.waitForTimeout(500);
            continue;
        }
        if (s.flipped.length > 0) {
            await page.waitForTimeout(300);
            continue;
        }
        const openers = s.hidden.filter((tile) => tile.id !== s.blocked);
        const picked = openers[Math.floor(rand() * openers.length)];
        const first = picked?.q != null ? openers.find((tile) => tile.k === picked.k && tile.q === 1) ?? picked : picked;
        if (!first) {
            await page.waitForTimeout(300);
            continue;
        }
        const partner = s.hidden.find((tile) => tile.k === first.k && tile.id !== first.id && (first.q == null || tile.q === first.q + 1));
        const others = s.hidden.filter((tile) => tile.k !== first.k);
        const second = rand() < MISS_RATE && others.length > 0 ? others[Math.floor(rand() * others.length)] : partner;
        if (!second) {
            await page.waitForTimeout(300);
            continue;
        }
        turn += 1;
        // Every third turn is photographed twice: one card up, then both up as the turn resolves (a match's pop and
        // the chain's flare, or a miss).
        const photograph = turn % 3 === 0;
        await press(page, [first.id]);
        if (photograph) {
            await page.waitForTimeout(450);
            await shot(`f${level}-t${turn}-one-up`);
        }
        await press(page, [second.id]);
        if (photograph) {
            await page.waitForTimeout(350);
            await shot(`f${level}-t${turn}-resolve`);
            await page.waitForTimeout(500);
            await shot(`f${level}-t${turn}-after`);
        }
        await page.waitForTimeout(500);
    }
    console.log(`[store-shots] done: ${shots} frames, floor ${level}`);
    expect(shots, 'the run produced no frames').toBeGreaterThan(0);
});
