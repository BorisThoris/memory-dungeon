import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { GAME_RULES_VERSION } from '../src/shared/contracts';
import { dailyDateKeyUtc, dailySeedForDateKey } from '../src/shared/daily-seed';
import { expectGameplayReady, openModeLibrary } from './playablePathHelpers';
import { openChooseYourPath } from './visualScreenHelpers';

/**
 * Today's descent (`daily-seed.ts`) end to end: the entry on Choose Your Path starts the UTC day's seed in the
 * one mode, a player who misses every turn runs out of misses on the first floor, the results screen names
 * the day and says the attempt counted, and the entry then offers the board again without counting it.
 * The day's board (`DailyBoard.tsx`): without Steam the entry says quietly that it is on Steam; then the desktop
 * bridge is faked as a Steam client that has the day's top five, so the results screen and the entry show the
 * board, the player's place under it and the friends tab. Screenshots in `test-results/daily-seed/`.
 */

const DIR = 'test-results/daily-seed';

test.beforeEach(async ({ page }) => {
    // The browser build's one global record is another surface; keep its network out of this test.
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

const daily = (page: Page) =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { run, view, saveData } = useAppStore.getState();
        return {
            view,
            status: run?.status ?? null,
            seed: run?.runSeed ?? null,
            rules: run?.runRulesVersion ?? null,
            mark: run?.dailySeed ?? null,
            days: saveData.playerStats?.dailySeed?.days ?? []
        };
    });

/**
 * Fakes the Steam side of the desktop bridge on the app's own client module: the day's board (empty for the
 * player until their upload lands, then with their place at 41 of 1,204) and the upload's answer.
 */
const fakeSteamDailyBoard = (page: Page, dateKey: string, rulesVersion: number) =>
    page.evaluate(
        async ([day, rules]) => {
            const { desktopClient } = await import('/src/renderer/desktop-client.ts');
            const row = (rank: number, name: string, score: number, isPlayer = false) => ({ rank, name, score, isPlayer });
            const world = [row(1, 'Ada', 12_400), row(2, 'Grace', 9_050), row(3, 'Alan', 8_000), row(4, 'Linus', 7_200), row(5, 'Ken', 6_100)];
            let posted = false;
            desktopClient.uploadDailyRun = async () => {
                posted = true;
                return { rank: 41, entries: 1204 };
            };
            desktopClient.getDailyLeaderboard = async (askedDay: string, askedRules: number) => {
                if (askedDay !== day || askedRules !== rules) return null;
                const me = row(41, 'Me', 3300, true);
                return {
                    dateKey: day,
                    rulesVersion: rules,
                    world,
                    friends: posted ? [row(2, 'Grace', 9_050), me] : [row(2, 'Grace', 9_050)],
                    player: posted ? me : null,
                    entries: posted ? 1204 : 1203
                };
            };
        },
        [dateKey, rulesVersion] as const
    );

/** Turns two cards of different pictures until the bank is empty: the quickest honest way to end a run. */
const missUntilTheRunEnds = async (page: Page): Promise<void> => {
    for (let step = 0; step < 200; step += 1) {
        const state = await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            const { run, view } = useAppStore.getState();
            const tiles = run?.board?.tiles ?? [];
            const hidden = tiles.filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__') && !((tile.frost ?? 0) > 0) && tile.vined !== true);
            const first = hidden[0];
            const second = first ? hidden.find((tile) => tile.pairKey !== first.pairKey) : undefined;
            return { view, status: run?.status ?? null, flipped: run?.board?.flippedTileIds.length ?? 0, pick: first && second ? [first.id, second.id] : null };
        });
        if (state.view === 'gameOver' || state.status === 'gameOver') return;
        if (state.status === 'playing' && state.flipped === 0 && state.pick) {
            await page.evaluate(async (ids) => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                for (const id of ids) useAppStore.getState().pressTile(id);
            }, state.pick);
        }
        await page.waitForTimeout(500);
    }
    throw new Error('the run did not end after 200 steps of misses');
};

test.describe("Today's descent", () => {
    test('starts the day\'s seed from the menu, counts the first attempt, and offers the board again uncounted', async ({ page }) => {
        test.setTimeout(600_000);
        mkdirSync(DIR, { recursive: true });
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 200)}`);
        });

        await openModeLibrary(page);
        const entry = page.getByTestId('choose-path-daily-seed');
        await expect(entry).toBeVisible();
        await expect(entry.getByTestId('choose-path-daily-seed-note')).toContainText('UTC');
        // No Steam in the browser: one quiet line, never an error.
        const quiet = entry.getByTestId('choose-path-daily-board');
        await expect(quiet).toHaveAttribute('data-state', 'off-steam');
        await expect(quiet).toHaveText("Today's leaderboard is on Steam.");
        await entry.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/01-choose-path-entry.png` });
        // From here the bridge answers as a Steam client would (the entry read it already, so it stays quiet now).
        await fakeSteamDailyBoard(page, dailyDateKeyUtc(Date.now()), GAME_RULES_VERSION);

        await entry.getByRole('button', { name: 'Descend', exact: true }).click();
        await expectGameplayReady(page);
        const today = dailyDateKeyUtc(Date.now());
        const started = await daily(page);
        expect(started.mark).toEqual({ dateKey: today, counted: true });
        expect(started.seed).toBe(dailySeedForDateKey(today));
        expect(started.rules).toBe(GAME_RULES_VERSION);
        // Spent as it starts.
        expect(started.days).toEqual([expect.objectContaining({ dateKey: today, ended: false })]);
        await page.screenshot({ path: `${DIR}/02-board.png` });

        await missUntilTheRunEnds(page);
        const results = page.getByRole('button', { name: /^results/i });
        await expect(results).toBeVisible({ timeout: 60_000 });
        await page.screenshot({ path: `${DIR}/03-run-end.png` });
        await results.click();
        const line = page.getByTestId('game-over-daily-seed');
        await expect(line).toBeVisible({ timeout: 30_000 });
        await expect(line).toContainText("Today's descent");
        await expect(line).toContainText("This was the day's counted descent.");
        await expect(line).toHaveAttribute('data-daily-counted', 'true');
        await expect(line).toContainText(/Ranked 41 of 1,?204/);
        // The day's board, read again once the upload's rank came back: the top five, then the player apart.
        const board = page.getByTestId('game-over-daily-board');
        await expect(board).toHaveAttribute('data-state', 'board', { timeout: 30_000 });
        await expect(board.getByTestId('game-over-daily-board-place')).toHaveText('Your place today: 41 of 1,204');
        await expect(board.getByTestId('game-over-daily-board-rows').locator('li')).toHaveText([
            /^1Ada12,400$/, /^2Grace9,050$/, /^3Alan8,000$/, /^4Linus7,200$/, /^5Ken6,100$/, /^41You3,300$/
        ]);
        await board.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/04-results.png` });
        await board.getByTestId('game-over-daily-board-tab-friends').click();
        await expect(board.getByTestId('game-over-daily-board-rows').locator('li')).toHaveText([/^2Grace9,050$/, /^41You3,300$/]);
        await page.screenshot({ path: `${DIR}/04b-results-friends.png` });
        const ended = await daily(page);
        expect(ended.days).toEqual([expect.objectContaining({ dateKey: today, ended: true })]);

        // Back on the page, the day reads as counted and the board is offered again without counting.
        await page.evaluate(async () => {
            const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
            useAppStore.getState().goToMenu();
        });
        await openChooseYourPath(page);
        const again = page.getByTestId('choose-path-daily-seed');
        await expect(again.getByTestId('choose-path-daily-seed-note')).toContainText('Counted');
        await expect(again.getByTestId('choose-path-daily-board')).toHaveAttribute('data-state', 'board');
        await expect(again.getByTestId('choose-path-daily-board-place')).toHaveText('Your place today: 41 of 1,204');
        await again.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${DIR}/05-choose-path-played.png` });
        await again.getByRole('button', { name: 'Play it again', exact: true }).click();
        await expectGameplayReady(page);
        const replay = await daily(page);
        expect(replay.mark).toEqual({ dateKey: today, counted: false });
        expect(replay.seed).toBe(started.seed);
        expect(replay.days).toHaveLength(1);
        expect(errors).toEqual([]);
    });
});
