import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunEndReason, RunState } from '../../shared/contracts';
import { createNewRun, createRunSummary, finishMemorizePhase } from '../../shared/game-core';
import { createDefaultSaveData } from '../../shared/save-data';
import { getGameOverNextRunRows } from '../../shared/game-over-next-run';
import GameOverScreen from './GameOverScreen';

const uiSfxMocks = vi.hoisted(() => ({
    playGameOverOpenSfx: vi.fn(),
    playUiBackSfx: vi.fn(),
    playUiCopySfx: vi.fn(),
    resumeUiSfxContext: vi.fn(),
    uiSfxGainFromSettings: () => 1
}));

vi.mock('./MainMenuBackground', () => ({ default: () => null }));
vi.mock('../hooks/useViewportSize', () => ({
    useViewportSize: () => ({ width: 1280, height: 800 })
}));
vi.mock('../platformTilt/usePlatformTiltField', () => ({
    usePlatformTiltField: () => ({ tiltRef: { current: null } })
}));
vi.mock('../audio/uiSfx', () => uiSfxMocks);
vi.mock('zustand/react/shallow', () => ({
    useShallow: <T,>(fn: T) => fn
}));
/** The best score as it stood when the run started; the personal-best line is read off this. */
const gameOverStoreMocks = vi.hoisted(() => ({
    bestScoreAtRunStart: null as number | null,
    /** Runs finished before and after this one (`run-signature-rules.ts` discoveries); null leaves the default save. */
    runsFinished: null as { before: number; after: number } | null,
    startSharedRun: vi.fn(),
    /** Where the day's counted attempt landed on Steam (`daily-seed.ts`); null outside Steam. */
    dailyBoardResult: null as { dateKey: string; rank: number; entries: number } | null
}));

vi.mock('../store/useAppStore', () => ({
    useAppStore: (selector: (s: never) => unknown) =>
        selector({
            dailyBoardResult: gameOverStoreMocks.dailyBoardResult,
            goToMenu: vi.fn(),
            restartRun: vi.fn(),
            startSharedRun: gameOverStoreMocks.startSharedRun,
            runStartSaveData:
                gameOverStoreMocks.runsFinished !== null
                    ? { ...createDefaultSaveData(), playerStats: { ...createDefaultSaveData().playerStats!, runsFinished: gameOverStoreMocks.runsFinished.before } }
                    : gameOverStoreMocks.bestScoreAtRunStart === null
                      ? null
                      : { ...createDefaultSaveData(), bestScore: gameOverStoreMocks.bestScoreAtRunStart },
            saveData:
                gameOverStoreMocks.runsFinished !== null
                    ? { ...createDefaultSaveData(), playerStats: { ...createDefaultSaveData().playerStats!, runsFinished: gameOverStoreMocks.runsFinished.after } }
                    : createDefaultSaveData(),
            settings: {
                reduceMotion: true,
                graphicsQuality: 'high',
                uiScale: 1
            }
        } as never)
}));

/**
 * The screen opens on the cut-scene (`RunEndCinematic`); the ledger these tests read is behind
 * its last choice. The mocked settings run with reduced motion, so the choices are up at once.
 */
const renderScreen = (run: RunState) => {
    const rendered = render(<GameOverScreen run={run} />);
    fireEvent.click(screen.getByTestId('run-end-cinematic-record'));
    return rendered;
};

const gameOverRunFixture = (totalScore = 0, runEndReason: RunEndReason | null = 'turn_ceiling'): RunState => {
    let run = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
    run = { ...run, runEndReason, stats: { ...run.stats, totalScore }, status: 'gameOver' };
    return createRunSummary(run, []);
};

describe('today\'s descent on the results screen (daily seed)', () => {
    beforeEach(() => {
        gameOverStoreMocks.dailyBoardResult = null;
    });

    const dailyRun = (counted: boolean): RunState => ({ ...gameOverRunFixture(4200), dailySeed: { dateKey: '20261211', counted } });

    it('names the day, and keeps the counted attempt in the profile outside Steam', () => {
        renderScreen(dailyRun(true));
        const line = screen.getByTestId('game-over-daily-seed');
        expect(line).toHaveTextContent(/Today's descent · December 11, 2026/u);
        expect(line).toHaveTextContent("This was the day's counted descent. Kept in this profile.");
        expect(line).toHaveAttribute('data-daily-counted', 'true');
    });

    it('shows the place once Steam answers for that day, and only for that day', () => {
        gameOverStoreMocks.dailyBoardResult = { dateKey: '20261211', rank: 12, entries: 340 };
        renderScreen(dailyRun(true));
        expect(screen.getByTestId('game-over-daily-seed')).toHaveTextContent("Ranked 12 of 340 on the day's Steam leaderboard.");
    });

    it('says a later run on the board did not count, and gives it no place', () => {
        gameOverStoreMocks.dailyBoardResult = { dateKey: '20261211', rank: 12, entries: 340 };
        renderScreen(dailyRun(false));
        const line = screen.getByTestId('game-over-daily-seed');
        expect(line).toHaveTextContent("Not counted for the day: today's descent was already played.");
        expect(line).not.toHaveTextContent(/Ranked/u);
    });

    it('says nothing of a day on an ordinary run', () => {
        renderScreen(gameOverRunFixture());
        expect(screen.queryByTestId('game-over-daily-seed')).not.toBeInTheDocument();
    });
});

describe('the record set', () => {
    it('shows the largest single break in pairs, the record a player screenshots', () => {
        // Thesis §55.2. The tile replaced "Floors Cleared", which the floor headline already says.
        let run = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
        run = { ...run, biggestChunkPairs: 5, runEndReason: 'turn_ceiling', status: 'gameOver' };
        renderScreen(createRunSummary(run, []));
        expect(screen.getByText('Largest Break')).toBeInTheDocument();
        expect(screen.getByText('5 pairs')).toBeInTheDocument();
        expect(screen.queryByText('Floors Cleared')).not.toBeInTheDocument();
    });

    it('offers a rematch of the exact board, through the same key a shared run uses', async () => {
        // Thesis §56.3. The seed and rules ride the share key, so a rematch and a pasted key can
        // never start different boards.
        const run = gameOverRunFixture();
        renderScreen(run);
        const rematch = screen.getByTestId('game-over-rematch');
        expect(rematch).toHaveTextContent('REMATCH');
        expect(rematch).toHaveAccessibleName(/Rematch - play this exact board again/);
        rematch.click();
        expect(gameOverStoreMocks.startSharedRun).toHaveBeenCalledWith(`md1:classic:${run.runRulesVersion}:${run.runSeed}`);
    });

    it('says so plainly when nothing broke', () => {
        renderScreen(gameOverRunFixture());
        expect(screen.getByText('None yet')).toBeInTheDocument();
    });
});

describe('how the run ended', () => {
    const withReason = (runEndReason: RunEndReason | undefined): RunState => {
        const run = gameOverRunFixture(0, runEndReason ?? null);
        return {
            ...run,
            // The run died where its summary says (R12's cause line reads the run's own floor).
            board: run.board ? { ...run.board, level: 7 } : run.board,
            lastRunSummary: run.lastRunSummary ? { ...run.lastRunSummary, highestLevel: 7, runEndReason } : null
        };
    };

    it('says the last miss came, without a word about failing', () => {
        renderScreen(withReason('miss_budget'));
        const line = screen.getByTestId('game-over-end-reason');
        expect(line).toHaveTextContent('You ran out of misses on floor 7.');
        expect(line).not.toHaveTextContent(/life|lives|lost|fail|died|death/i);
    });

    it('says the player stopped, the contract ended it, or the table finished', () => {
        const { rerender } = renderScreen(withReason('quit'));
        expect(screen.getByTestId('game-over-end-reason')).toHaveTextContent('You stopped on floor 7.');
        // The reason names the floor; the caption does not say it again.
        expect(screen.queryByText(/before the archive sealed/)).toBeNull();
        rerender(<GameOverScreen run={withReason('contract')} />);
        expect(screen.getByTestId('game-over-end-reason')).toHaveTextContent(/contract.*floor 7\./);
        rerender(<GameOverScreen run={withReason('pass_and_play_final_floor')} />);
        expect(screen.getByTestId('game-over-end-reason')).toHaveTextContent(/last floor, floor 7\./);
    });

    it('R12: names what ended a dead run with its numbers, and the tools left in hand, on the cut-scene and the record', () => {
        let run = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
        run = { ...run, peekCharges: 2, bombCharges: 0, runEndReason: 'miss_budget', status: 'gameOver', stats: { ...run.stats, tries: 3 } };
        const dead = createRunSummary(run, []);
        render(<GameOverScreen run={dead} />);
        const cinematic = screen.getByTestId('run-end-cinematic-death');
        expect(cinematic).toHaveTextContent(/You ran out of misses on floor \d+: its \d+ pairs charged 3 misses/);
        expect(cinematic).toHaveTextContent('You ended with 2 peeks unused');
        fireEvent.click(screen.getByTestId('run-end-cinematic-record'));
        expect(screen.getByTestId('game-over-end-reason')).toHaveTextContent(/charged 3 misses/);
        expect(screen.getByTestId('game-over-death-help')).toHaveTextContent('You ended with 2 peeks unused');
    });

    it('says nothing of a cause or a help for a run that did not die', () => {
        let run = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
        run = { ...run, peekCharges: 2, runEndReason: 'quit', status: 'gameOver' };
        render(<GameOverScreen run={createRunSummary(run, [])} />);
        expect(screen.queryByTestId('run-end-cinematic-death')).toBeNull();
        fireEvent.click(screen.getByTestId('run-end-cinematic-record'));
        expect(screen.queryByTestId('game-over-death-help')).toBeNull();
    });

    it('names the starting kit a run was played with, and says nothing of one for a plain run', () => {
        const kitted = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc, startingKit: 'purse' }));
        const { unmount } = render(<GameOverScreen run={createRunSummary({ ...kitted, runEndReason: 'quit', status: 'gameOver' }, [])} />);
        fireEvent.click(screen.getByTestId('run-end-cinematic-record'));
        expect(screen.getByTestId('game-over-starting-kit').textContent).toMatch(/Coin Purse/u);
        unmount();
        const plain = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
        render(<GameOverScreen run={createRunSummary({ ...plain, runEndReason: 'quit', status: 'gameOver' }, [])} />);
        fireEvent.click(screen.getByTestId('run-end-cinematic-record'));
        expect(screen.queryByTestId('game-over-starting-kit')).toBeNull();
    });

    it('says nothing about it for a summary from before the reason was recorded', () => {
        renderScreen(withReason(undefined));
        expect(screen.queryByTestId('game-over-end-reason')).toBeNull();
        expect(screen.getByText('Floor 7 reached before the archive sealed.')).toBeInTheDocument();
    });
});

describe('the table at game over', () => {
    it('shows each seat\'s best chain on the standings, and says nothing for a seat that never chained', () => {
        const run = gameOverRunFixture(500);
        const shared: RunState = {
            ...run,
            passAndPlay: {
                activeSeatIndex: 0,
                handoffPending: false,
                handoffChainLost: 0,
                seats: [
                    { id: 'seat-1', label: 'Player 1', matches: 4, score: 300, turns: 5, chunkPairs: 3, bestChain: 4, chain: 0 },
                    { id: 'seat-2', label: 'Player 2', matches: 2, score: 200, turns: 4, chunkPairs: 0, bestChain: 0, chain: 0 }
                ]
            }
        };
        renderScreen(shared);
        expect(screen.getByTestId('game-over-standing-seat-1-chain')).toHaveTextContent('best chain ×4');
        expect(screen.queryByTestId('game-over-standing-seat-2-chain')).toBeNull();
        expect(screen.getByTestId('game-over-pass-and-play-result')).toHaveTextContent('Player 1 wins');
    });
});

describe('the nave a run ends in', () => {
    const naveHeatFor = (bestStreak: number) => {
        let run = finishMemorizePhase(createNewRun(100, { runSeed: 0xabc }));
        run = { ...run, runEndReason: 'turn_ceiling', stats: { ...run.stats, bestStreak }, status: 'gameOver' };
        const { unmount } = renderScreen(createRunSummary(run, []));
        const heat = screen.getByTestId('cathedral-scene').getAttribute('data-scene-heat');
        unmount();
        return Number(heat);
    };

    it('burns by the best chain the run actually reached, on the meter\'s own scale', () => {
        // The screen already tells the player their best streak as a number. The room saying the
        // same thing in light is what makes a bad run feel like one before the number is read.
        expect(naveHeatFor(0)).toBe(0);
        expect(naveHeatFor(5)).toBeGreaterThan(naveHeatFor(0));
        expect(naveHeatFor(10)).toBeGreaterThan(naveHeatFor(5));
    });

    it('does not burn brighter than Fever for a streak that ran past it', () => {
        // The board is gone, so the streak goes against the standard Fever rung rather than the
        // floor's. A monster run tops the scale out; it cannot push the nave past alight.
        expect(naveHeatFor(10)).toBe(1);
        expect(naveHeatFor(40)).toBe(1);
    });
});

describe('GameOverScreen (REF-031)', () => {
    beforeEach(() => {
        gameOverStoreMocks.bestScoreAtRunStart = null;
    });

    it('says the run beat the record, which the Best Score stat never did', () => {
        gameOverStoreMocks.bestScoreAtRunStart = 900;

        renderScreen(gameOverRunFixture(1200));

        const line = screen.getByTestId('game-over-personal-best');
        expect(line).toHaveTextContent(/new personal best/i);
        expect(line).toHaveAttribute('data-personal-best', 'beaten');
    });

    it('stays silent about a run that fell short of the record', () => {
        gameOverStoreMocks.bestScoreAtRunStart = 5000;

        renderScreen(gameOverRunFixture(1200));

        expect(screen.queryByTestId('game-over-personal-best')).not.toBeInTheDocument();
    });

    it('hands the run over on the clipboard, seed and all, and confirms it did', async () => {
        const writeText = vi.fn(async (_text: string) => undefined);
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        // Not userEvent: its setup swaps in its own clipboard stub, so the real one never runs.
        renderScreen(gameOverRunFixture());

        fireEvent.click(screen.getByTestId('game-over-copy-result'));

        expect(writeText).toHaveBeenCalledTimes(1);
        expect(writeText.mock.calls[0]?.[0]).toMatch(/^Memory Dungeon — .*Same run: /u);
        await waitFor(() => expect(screen.getByTestId('game-over-copy-result')).toHaveTextContent(/copied/i));
    });

    it('says it could not copy rather than doing nothing when the clipboard refuses', async () => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) }
        });
        renderScreen(gameOverRunFixture());

        fireEvent.click(screen.getByTestId('game-over-copy-result'));

        await waitFor(() =>
            expect(screen.getByTestId('game-over-copy-result')).toHaveTextContent(/could not copy/i)
        );
    });

    it('exposes a single page title and polite run summary for assistive tech', async () => {
        renderScreen(gameOverRunFixture());

        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        // The verdict is the page's one h1, stamped by how the run ended: this fixture hit the turn ceiling.
        expect(screen.getByRole('heading', { level: 1, name: "TIME'S UP" })).toBeInTheDocument();
        expect(screen.getByTestId('run-end-score-line')).toHaveTextContent('Floor');

        const polite = screen.getByLabelText('Run summary announcement');
        expect(polite).toHaveAttribute('aria-live', 'polite');
        // Mounted empty, then filled: text a live region arrives with is not announced.
        expect(polite.textContent).toBe('');
        await waitFor(() => expect(polite).toHaveTextContent(/^Run ended\./));
        // And it says how the run ended, which the old "Expedition complete" never did.
        expect(polite).toHaveTextContent('Your turns ran out on floor');

        expect(screen.getAllByRole('button', { name: 'Play Again - start a new run after this expedition' })[0]).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: 'Play Again - start a new run after this expedition' })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: /Mobile Play Again/ })).toBeNull();
        expect(screen.getAllByRole('button', { name: 'Return to the main menu' })[0]).toBeInTheDocument();
    });

    it('speaks a run lost to the miss bank as that, and an old summary without a reason by its floor', async () => {
        const { unmount } = renderScreen(gameOverRunFixture(40, 'miss_budget'));
        const polite = screen.getByLabelText('Run summary announcement');
        await waitFor(() => expect(polite).toHaveTextContent(/You ran out of misses on floor \d+\. Final score 40\./));
        expect(polite).not.toHaveTextContent(/complete/i);
        unmount();

        renderScreen(gameOverRunFixture(40, null));
        await waitFor(() =>
            expect(screen.getByLabelText('Run summary announcement')).toHaveTextContent(/Final score 40\. Highest floor \d+\./)
        );
    });

    it('uses a second-level heading for unlocked achievements', () => {
        const run = gameOverRunFixture();
        const withAchievement: RunState = {
            ...run,
            lastRunSummary: run.lastRunSummary
                ? {
                      ...run.lastRunSummary,
                      unlockedAchievements: ['ACH_FIRST_CLEAR']
                  }
                : null
        };
        renderScreen(withAchievement);

        expect(screen.getByRole('heading', { level: 2, name: 'New archive entries' })).toBeInTheDocument();
    });

    it('plays game-over open on mount', () => {
        renderScreen(gameOverRunFixture());
        expect(uiSfxMocks.playGameOverOpenSfx).toHaveBeenCalledTimes(1);
    });

    it('REG-007 keeps primary retry actions in the above-fold mobile summary block', () => {
        renderScreen(gameOverRunFixture());

        const topSummary = screen.getByTestId('game-over-above-fold-summary');
        expect(screen.getByTestId('run-end-score-line')).toHaveTextContent('0');
        expect(topSummary).toHaveTextContent('PLAY AGAIN');
        expect(topSummary).toHaveTextContent('MAIN MENU');
        // The journal id, share string and flip-timeline drawer were telemetry, not a result.
        expect(screen.queryByText(/Journal/)).toBeNull();
        expect(screen.queryByTestId('game-over-detail-drawer')).toBeNull();
    });

    it('keeps secondary information collapsed and makes it available on demand', async () => {
        renderScreen(gameOverRunFixture());
        const details = screen.getByTestId('game-over-run-details');
        expect(details).not.toHaveAttribute('open');
        expect(screen.getByTestId('game-over-next-run-loop')).not.toBeVisible();
        fireEvent.click(screen.getByText('Run details'));
        expect(details).toHaveAttribute('open');
        expect(screen.getByTestId('game-over-next-run-loop')).toBeVisible();
        expect(screen.queryByTestId('run-end-flourish')).toBeNull();
    });

    it('REG-096 surfaces next-run loop reasons from local summary data', () => {
        const rows = getGameOverNextRunRows(gameOverRunFixture());
        expect(rows.map((row) => row.id)).toEqual(['run_it_back', 'chain_target', 'build_recap', 'local_share', 'next_goal']);
        expect(rows.every((row) => row.localOnly)).toBe(true);

        renderScreen(gameOverRunFixture());
        // The rail shows only what changes the next run. The mode is named once, in the
        // eyebrow; the build recap restated the relic and mutator chips; the share string
        // and the dungeon journal were telemetry.
        const loop = screen.getByTestId('game-over-next-run-loop');
        expect(loop).toHaveTextContent(/Chain target/);
        expect(loop).toHaveTextContent(/Next goal/);
        expect(loop).not.toHaveTextContent(/Run it back|Build recap|Local share/);
        expect(screen.getByTestId('game-over-mode-heading')).toHaveTextContent(/Classic/);
        expect(screen.queryByTestId('game-over-dungeon-journal')).toBeNull();
    });

    it('PPI-006 preserves contract mode identity in game-over summary', () => {
        const run = gameOverRunFixture();
        const scholarRun: RunState = {
            ...run,
            activeContract: {
                noShuffle: true,
                maxMismatches: null
            },
            lastRunSummary: run.lastRunSummary
                ? {
                      ...run.lastRunSummary,
                      activeContract: {
                          noShuffle: true,
                          maxMismatches: null
                      }
                  }
                : null
        };

        renderScreen(scholarRun);

        expect(screen.getByTestId('game-over-mode-heading')).toHaveTextContent(/Scholar contract/i);
        expect(screen.getByTestId('game-over-mode-identity')).toHaveTextContent(/no full-board shuffle/i);
    });
});

describe('the curios a run found', () => {
    it('are told in the run details: how many, what was used, and the purse if it was carried', () => {
        const run: RunState = { ...gameOverRunFixture(1200), curiosClaimedThisRun: 3, crucibleUsesThisRun: 2, stillBellUsesThisRun: 1, relics: ['misers_purse'] };
        renderScreen(run);
        const strip = screen.getByTestId('game-over-curio-strip');
        expect(strip).toHaveTextContent('3 curios found');
        expect(strip).toHaveTextContent('Crucible \u00d72');
        expect(strip).toHaveTextContent('Still Bell \u00d71');
        expect(strip).toHaveTextContent("Miser's Purse carried");
        expect(strip).not.toHaveTextContent('Storm Glass');
    });

    it('stay out of a run that found none', () => {
        renderScreen(gameOverRunFixture(1200));
        expect(screen.queryByTestId('game-over-curio-strip')).toBeNull();
    });
});

describe('the Dread a run reached (DGE-003)', () => {
    it('names the tier the run bar showed where the run ended', () => {
        const base = gameOverRunFixture(1200);
        const run: RunState = { ...base, board: base.board ? { ...base.board, level: 24 } : base.board, dreadRagingFloors: 8, dreadWildFloors: 8 };
        renderScreen(run);
        // 3 x 24 x 1.15^8 x 1.05^8 = 326: Watching.
        expect(screen.getByTestId('game-over-dread')).toHaveTextContent('Dread: Watching');
    });
});

describe('the dungeon remembers (rules 92)', () => {
    beforeEach(() => {
        gameOverStoreMocks.runsFinished = null;
    });

    it('says what the next run holds on the run that discovers it, and nothing on the others', () => {
        gameOverStoreMocks.runsFinished = { before: 2, after: 3 };
        const { unmount } = renderScreen(gameOverRunFixture());
        expect(screen.getByTestId('game-over-discovery')).toHaveTextContent(/Sleepers can walk the Gate/);
        unmount();
        gameOverStoreMocks.runsFinished = { before: 7, after: 8 };
        const second = renderScreen(gameOverRunFixture());
        expect(screen.getByTestId('game-over-discovery')).toHaveTextContent(/two omens walk the Gate/);
        second.unmount();
        gameOverStoreMocks.runsFinished = { before: 3, after: 4 };
        renderScreen(gameOverRunFixture());
        expect(screen.queryByTestId('game-over-discovery')).toBeNull();
    });
});
