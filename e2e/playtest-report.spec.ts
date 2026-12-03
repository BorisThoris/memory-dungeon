import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openRunMenuItem, startClassicFromMenu } from './playablePathHelpers';

/**
 * The playtest report (ST-8, `src/shared/playtest-report.ts`; the kit is `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`):
 * a short run on a normal-pace build, from the main menu, holding a relic that fires; the run ends, the player presses
 * Play again, and the facilitator's path - Settings, About, Move progress, Copy playtest report - gives a report whose
 * numbers are the save's. Screenshots of the control and the report land in `test-results/playtest-report/`.
 */

test.beforeEach(async ({ page }) => {
    await page.route('https://memory-dungeon-scores.modaxxx009.workers.dev/record', (route) =>
        route.fulfill({ json: { record: { name: 'Test Record', score: Number.MAX_SAFE_INTEGER, at: '2026-10-11T00:00:00Z' } } })
    );
});

interface Snapshot {
    view: string;
    status: string | null;
    level: number;
    triggers: number;
    flipped: { id: string; k: string }[];
    hidden: { id: string; k: string }[];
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
            triggers: (run?.relicTriggerTotals ?? []).reduce((sum, row) => sum + row.times, 0),
            flipped: (run?.board?.tiles ?? []).filter((tile) => run?.board?.flippedTileIds.includes(tile.id)).map((tile) => ({ id: tile.id, k: tile.pairKey })),
            blocked: run?.stickyBlockIndex != null ? run.board?.tiles[run.stickyBlockIndex]?.id ?? null : null,
            hidden: (run?.board?.tiles ?? [])
                .filter((tile) => tile.state === 'hidden' && !tile.pairKey.startsWith('__') && !((tile.frost ?? 0) > 0) && tile.vined !== true)
                .map((tile) => ({ id: tile.id, k: tile.pairKey }))
        };
    });

const press = (page: Page, ids: string[]) =>
    page.evaluate(async (tileIds) => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        for (const id of tileIds) useAppStore.getState().pressTile(id);
    }, ids);

test('a facilitator copies a playtest report whose numbers match the save', async ({ page, context }) => {
    test.setTimeout(900_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    const dir = 'test-results/playtest-report';
    mkdirSync(dir, { recursive: true });

    // A normal-pace run: no ?pace=fast, so it is recorded.
    await startClassicFromMenu(page);
    const pace = await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const store = useAppStore.getState();
        const run = store.run!;
        // The relic a player would buy at a stop, handed over up front so floor 1 already shows it firing.
        useAppStore.setState({ run: { ...run, relics: [...(run.relics ?? []), 'tallow_candle'] } });
        return run.descentPace ?? null;
    });
    expect(pace, 'a normal-pace run').not.toBe('fast');

    // Match until the Candle has fired, then miss until the bank runs dry.
    let ended: { level: number; totals: { floor: number; id: string; times: number; amount: number }[] } | null = null;
    for (let step = 0; step < 300 && !ended; step += 1) {
        const s = await snapshot(page);
        if (s.view === 'gameOver' || s.status === 'gameOver') {
            ended = await page.evaluate(async () => {
                const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
                const run = useAppStore.getState().run!;
                return { level: run.lastRunSummary?.highestLevel ?? run.stats.highestLevel, totals: [...(run.relicTriggerTotals ?? [])] };
            });
            break;
        }
        if (s.status !== 'playing') {
            await page.waitForTimeout(300);
            continue;
        }
        const wantMatch = s.triggers === 0;
        const open = s.flipped[0];
        if (open && s.flipped.length === 1) {
            const match = s.hidden.find((tile) => tile.k === open.k);
            const wrong = s.hidden.find((tile) => tile.k !== open.k);
            const second = wantMatch ? match ?? wrong : wrong ?? match;
            if (second) await press(page, [second.id]);
            await page.waitForTimeout(500);
            continue;
        }
        if (s.flipped.length > 0) {
            await page.waitForTimeout(300);
            continue;
        }
        const first = s.hidden.find((tile) => tile.id !== s.blocked);
        if (!first) {
            await page.waitForTimeout(300);
            continue;
        }
        const partner = s.hidden.find((tile) => tile.k === first.k && tile.id !== first.id);
        const wrong = s.hidden.find((tile) => tile.k !== first.k);
        const second = wantMatch ? partner ?? wrong : wrong ?? partner;
        if (second) await press(page, [first.id, second.id]);
        await page.waitForTimeout(500);
    }
    expect(ended, 'the run ended').not.toBeNull();
    expect(ended!.totals.some((row) => row.id === 'tallow_candle' && row.times > 0), 'the Candle fired').toBe(true);

    // The results screen, then Play again: R13's replay.
    const results = page.getByRole('button', { name: /^results/i });
    await expect(results).toBeVisible({ timeout: 30_000 });
    await results.click();
    await expect(page.getByTestId('game-over-end-reason')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('game-over-play-again').click();
    await expect
        .poll(() => page.evaluate(async () => (await import('/src/renderer/store/useAppStore.ts')).useAppStore.getState().saveData.playerStats?.replayRecord?.replays ?? 0), { timeout: 30_000 })
        .toBe(1);
    await expect(page.getByRole('button', { name: /pause and open the run menu/i })).toBeVisible({ timeout: 60_000 });

    // The facilitator's path: Settings, About, Move progress, Copy playtest report.
    await openRunMenuItem(page, 'settings');
    const categoryMenu = page.getByTestId('settings-category-menu');
    if (await categoryMenu.isVisible().catch(() => false)) {
        await categoryMenu.selectOption('about');
    } else {
        await page.getByRole('button', { name: 'About', exact: true }).click();
    }
    const subsections = page.getByTestId('settings-subsection-nav');
    if (await subsections.isVisible().catch(() => false)) {
        await subsections.getByRole('button', { name: 'Move progress', exact: true }).click();
    }
    const copy = page.getByTestId('settings-playtest-report-copy');
    await copy.scrollIntoViewIfNeeded();
    await expect(copy).toBeVisible();
    await page.screenshot({ path: `${dir}/01-control.png` });
    await copy.click();
    const box = page.getByTestId('settings-playtest-report-text');
    await expect(box).toBeVisible();
    await expect(page.getByTestId('settings-playtest-report-status')).toHaveText(/copied/i);
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/02-report.png` });
    const text = await box.inputValue();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(text);
    console.log(`[playtest-report] report:\n${text}`);

    // Its numbers are the save's.
    const save = await page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const stats = useAppStore.getState().saveData.playerStats;
        return { runs: stats?.playtestRuns ?? [], replay: stats?.replayRecord ?? null };
    });
    const data = JSON.parse(/```json\n([\s\S]*?)\n```/u.exec(text)![1]!);
    expect(save.runs).toHaveLength(1);
    const saved = save.runs[0]!;
    expect(saved.floorsReached).toBe(ended!.level);
    expect(saved.triggers).toEqual([...ended!.totals].sort((a, b) => a.floor - b.floor));
    expect(saved.relics.map((relic) => relic.id)).toContain('tallow_candle');
    expect(save.replay?.recent[0]?.endedAtMs).toBe(saved.endedAtMs);

    expect(data.replay).toMatchObject({ runsEnded: 1, runsStartedAgain: 1, fromResults: 1, sameSession: 1 });
    expect(data.runsInReport).toBe(1);
    const reported = data.runs[0];
    expect(reported.floorsReached).toBe(saved.floorsReached);
    expect(reported.endReason).toBe(saved.endReason);
    expect(reported.relics.map((relic: { id: string; rarity: string }) => [relic.id, relic.rarity])).toEqual(saved.relics.map((relic) => [relic.id, relic.rarity]));
    expect(reported.triggers.map((row: { floor: number; id: string; times: number; amount: number }) => ({ floor: row.floor, id: row.id, times: row.times, amount: row.amount }))).toEqual(saved.triggers);
    expect(reported.nextRun).toMatchObject({ startedAgain: true, fromResults: true, sameSession: true });
    expect(text).toContain('R13 runs started again: 1 of 1');
    expect(text).toContain(`reached floor ${saved.floorsReached}`);
    expect(errors).toEqual([]);
});
