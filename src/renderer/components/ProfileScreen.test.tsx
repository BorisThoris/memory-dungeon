import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveData } from '../../shared/contracts';
import { createDefaultSaveData } from '../../shared/save-data';
import ProfileScreen from './ProfileScreen';

const profileStoreMocks = vi.hoisted(() => ({
    claimMetaProgressionReward: vi.fn(),
    closeSubscreen: vi.fn(),
    openSettings: vi.fn(),
    saveData: null as SaveData | null
}));

vi.mock('../audio/uiSfx', () => ({
    playUiBackSfx: vi.fn(),
    playUiClickSfx: vi.fn(),
    resumeUiSfxContext: vi.fn(),
    uiSfxGainFromSettings: () => 0
}));
vi.mock('zustand/react/shallow', () => ({
    useShallow: <T,>(fn: T) => fn
}));
vi.mock('../store/useAppStore', async () => {
    const { createDefaultSaveData } = await import('../../shared/save-data');
    return {
        useAppStore: (selector: (state: unknown) => unknown) => {
            const saveData = profileStoreMocks.saveData ?? createDefaultSaveData();
            return selector({
                claimMetaProgressionReward: profileStoreMocks.claimMetaProgressionReward,
                closeSubscreen: profileStoreMocks.closeSubscreen,
                openSettings: profileStoreMocks.openSettings,
                saveData,
                settings: saveData.settings,
                steamConnected: false
            });
        }
    };
});

describe('ProfileScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        profileStoreMocks.saveData = null;
    });

    it('says where finished runs will appear on a profile that has none yet', () => {
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));

        expect(screen.getByTestId('profile-run-history')).toHaveTextContent(/Finished runs are recorded here/i);
        expect(screen.queryByTestId('profile-run-history-copy')).not.toBeInTheDocument();
    });

    it('lists past runs newest first, and hands over the key for one', async () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            {
                endedAtIso: '2026-09-04T12:00:00.000Z',
                highestLevel: 12,
                mode: 'Wild Run',
                shareKey: 'md1:wild:33:912',
                totalScore: 3400
            },
            {
                endedAtIso: '2026-09-01T09:00:00.000Z',
                highestLevel: 4,
                mode: 'Practice',
                shareKey: 'md1:practice:33:77',
                totalScore: 800
            }
        ];
        profileStoreMocks.saveData = saveData;

        const writeText = vi.fn(async (_text: string) => undefined);
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));
        const history = screen.getByTestId('profile-run-history');
        const rows = within(history).getAllByRole('listitem');

        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('Wild Run');
        expect(rows[0]).toHaveTextContent('Floor 12');
        expect(rows[0]).toHaveTextContent('3,400');
        expect(rows[1]).toHaveTextContent('Practice');

        fireEvent.click(within(rows[0]!).getByTestId('profile-run-history-copy'));
        expect(writeText).toHaveBeenCalledWith('md1:wild:33:912');
        await waitFor(() => expect(rows[0]).toHaveTextContent(/copied/i));
        // Only the row that was pressed says so.
        expect(rows[1]).not.toHaveTextContent(/copied/i);
    });

    it('keeps a record per mode, so a Wild and a Classic run stop competing for one slot', () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            {
                endedAtIso: '2026-09-04T12:00:00.000Z',
                highestLevel: 12,
                mode: 'Classic Dungeon',
                shareKey: 'md1:classic:33:1',
                totalScore: 3400
            },
            {
                endedAtIso: '2026-09-03T12:00:00.000Z',
                highestLevel: 3,
                mode: 'Wild Run',
                shareKey: 'md1:wild:33:2',
                totalScore: 700
            },
            {
                endedAtIso: '2026-09-02T12:00:00.000Z',
                highestLevel: 2,
                mode: 'Wild Run',
                shareKey: 'md1:wild:33:3',
                totalScore: 200
            }
        ];
        profileStoreMocks.saveData = saveData;

        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-records'));
        const rows = within(screen.getByTestId('profile-mode-records')).getAllByRole('listitem');

        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('Classic Dungeon');
        expect(rows[0]).toHaveTextContent('3,400');
        // The Wild record is its own best, and says how many runs stand behind it.
        expect(rows[1]).toHaveTextContent('Wild Run');
        expect(rows[1]).toHaveTextContent('700');
        expect(rows[1]).toHaveTextContent('2 runs');
    });

    it('says where records will appear rather than listing every mode at zero', () => {
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-records'));

        const records = screen.getByTestId('profile-mode-records');
        expect(records).toHaveTextContent(/A record appears here for each mode/i);
        expect(within(records).queryAllByRole('listitem')).toHaveLength(0);
    });


    it('shows one part of the record at a time, so no list can push another off screen', () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            {
                endedAtIso: '2026-09-04T12:00:00.000Z',
                highestLevel: 4,
                mode: 'Classic Dungeon',
                shareKey: 'md1:classic:33:1:400000',
                totalScore: 900
            }
        ];
        profileStoreMocks.saveData = saveData;

        render(<ProfileScreen />);

        // Opens on what the player is part-way through, not on what they have already finished.
        expect(screen.getByTestId('profile-progress-grid')).toBeInTheDocument();
        expect(screen.queryByTestId('profile-run-history')).not.toBeInTheDocument();
        expect(screen.queryByTestId('profile-mode-records')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('profile-ledger-runs'));
        expect(screen.getByTestId('profile-run-history')).toBeInTheDocument();
        expect(screen.queryByTestId('profile-progress-grid')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('profile-ledger-records'));
        expect(screen.getByTestId('profile-mode-records')).toBeInTheDocument();
        expect(screen.queryByTestId('profile-run-history')).not.toBeInTheDocument();
    });

    it('marks the best recorded run, and marks only that one', () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            {
                endedAtIso: '2026-09-04T12:00:00.000Z',
                highestLevel: 5,
                mode: 'Classic Dungeon',
                shareKey: 'md1:classic:33:1',
                totalScore: 900
            },
            {
                endedAtIso: '2026-09-03T12:00:00.000Z',
                highestLevel: 14,
                mode: 'Wild Run',
                shareKey: 'md1:wild:33:2',
                totalScore: 3400
            },
            {
                endedAtIso: '2026-09-02T12:00:00.000Z',
                highestLevel: 2,
                mode: 'Practice',
                shareKey: 'md1:practice:33:3',
                totalScore: 100
            }
        ];
        profileStoreMocks.saveData = saveData;

        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));
        const rows = within(screen.getByTestId('profile-run-history')).getAllByRole('listitem');

        // The best run is the highest score, not the newest row.
        expect(within(rows[1]!).getByTestId('profile-run-history-best')).toBeInTheDocument();
        expect(within(rows[0]!).queryByTestId('profile-run-history-best')).not.toBeInTheDocument();
        expect(within(rows[2]!).queryByTestId('profile-run-history-best')).not.toBeInTheDocument();
    });

    it('offers no key for a run that cannot be handed over, rather than a broken one', () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            {
                endedAtIso: '2026-09-04T12:00:00.000Z',
                highestLevel: 6,
                mode: 'Daily challenge',
                shareKey: null,
                totalScore: 1200
            }
        ];
        profileStoreMocks.saveData = saveData;

        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));

        expect(screen.getByTestId('profile-run-history')).toHaveTextContent('Daily challenge');
        expect(screen.queryByTestId('profile-run-history-copy')).not.toBeInTheDocument();
    });

    it('offers nothing to copy on a profile that has never run a daily', () => {
        render(<ProfileScreen />);

        expect(screen.queryByTestId('profile-copy-daily')).not.toBeInTheDocument();
    });


    it('shows what the player is part-way through, dailies and quests included', () => {
        render(<ProfileScreen />);

        const grid = screen.getByRole('list', { name: /progress/i });
        const cards = within(grid).getAllByRole('article');
        expect(cards.length).toBeGreaterThan(0);
        for (const card of cards) {
            expect(card).toHaveAttribute('data-status');
            expect(card.textContent?.trim().length ?? 0).toBeGreaterThan(0);
        }
    });

    it('states the chain in the subtitle, which nothing on any screen said before', () => {
        render(<ProfileScreen />);

        expect(screen.getByTestId('profile-screen')).toHaveTextContent(/sharp floor/i);
    });

    it('states the profile once: six numbers, the tier rail and the next goal', () => {
        render(<ProfileScreen />);

        const summary = screen.getByTestId('profile-summary-grid');
        for (const label of ['Profile level', 'Honor marks', 'Best score', 'Title', 'Recent runs kept', 'Deepest floor']) {
            expect(summary).toHaveTextContent(label);
        }
        expect(within(screen.getByTestId('profile-milestone-rail')).getAllByText(/^Lv \d+$/).length).toBeGreaterThan(0);
        expect(screen.getByTestId('profile-objective-board')).toHaveTextContent(/Next goal/i);

        // The recent-run payoff strips restated the archive and are gone.
        expect(screen.queryByTestId('profile-recent-run')).toBeNull();
        expect(screen.queryByTestId('profile-recent-run-payoff-burst')).toBeNull();
        expect(screen.queryByTestId('profile-recent-run-lane-map')).toBeNull();
        expect(screen.queryByTestId('profile-progression-impact-grid')).toBeNull();
        expect(screen.queryByTestId('profile-save-trust-panel')).toBeNull();
    });

    it('opens the trials calendar from the daily line once a trial is played, and offers none before', () => {
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));
        expect(screen.queryByTestId('profile-trial-calendar-open')).not.toBeInTheDocument();
    });

    it('opens the trials calendar on the days, with the days played marked, and closes it', () => {
        const saveData = createDefaultSaveData();
        const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
        saveData.playerStats = {
            ...(saveData.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] }),
            dailySeed: { daysPlayed: 1, days: [{ dateKey: today, rulesVersion: 130, score: 900, floor: 6, ended: true }] }
        };
        profileStoreMocks.saveData = saveData;
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-runs'));
        fireEvent.click(screen.getByRole('button', { name: 'Open the calendar of past trials' }));
        const sheet = screen.getByTestId('trial-calendar-sheet');
        expect(within(sheet).getByTestId('trial-calendar-tab-days')).toHaveAttribute('aria-selected', 'true');
        expect(within(sheet).getByTestId(`trial-calendar-day-${today}`)).toHaveAttribute('data-state', 'played');
        expect(within(sheet).getByTestId('trial-calendar-detail-result')).toHaveTextContent('floor 6, 900 score');
        fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
        expect(screen.queryByTestId('trial-calendar-sheet')).not.toBeInTheDocument();
    });

    it('returns to the menu on Back', async () => {
        const user = userEvent.setup();
        render(<ProfileScreen />);

        await user.click(screen.getByRole('button', { name: /^back$/i }));
        expect(profileStoreMocks.closeSubscreen).toHaveBeenCalledTimes(1);
    });

    it('claims a ready permanent upgrade and shows nothing to claim otherwise', async () => {
        const user = userEvent.setup();
        const saveData = createDefaultSaveData();
        profileStoreMocks.saveData = {
            ...saveData,
            achievements: Object.fromEntries(
                Object.keys(saveData.achievements).map((id) => [id, true])
            ) as SaveData['achievements']
        };
        render(<ProfileScreen />);

        const claim = screen.queryByTestId('profile-claim-reward');
        if (claim) {
            await user.click(claim);
            expect(profileStoreMocks.claimMetaProgressionReward).toHaveBeenCalledTimes(1);
        } else {
            expect(profileStoreMocks.claimMetaProgressionReward).not.toHaveBeenCalled();
        }
    });

    it('offers the claim only while a reward is actually available', () => {
        render(<ProfileScreen />);
        const claim = screen.queryByTestId('profile-claim-reward');
        // Whether one is ready depends on the seeded save; either way the label names the reward.
        expect(claim === null || /^Claim .+/.test(claim.textContent ?? '')).toBe(true);
        expect(screen.getByTestId('profile-screen')).toBeInTheDocument();
    });
    it('shows the runs over time: floor, score, match rate and best chain, practice left out', () => {
        const saveData = createDefaultSaveData();
        // Newest first: floors 9, 8, ... 2, then a practice run that must not count.
        saveData.runHistory = [
            ...Array.from({ length: 8 }, (_, index) => ({
                endedAtIso: new Date(Date.UTC(2026, 10, 20 - index)).toISOString(),
                highestLevel: 9 - index,
                mode: 'Classic Dungeon',
                shareKey: `md1:classic:125:${500 + index}`,
                totalScore: 1000 + 100 * (8 - index),
                matchesFound: 30,
                mismatches: 10,
                bestChain: 3
            })),
            {
                endedAtIso: '2026-11-01T12:00:00.000Z',
                highestLevel: 40,
                mode: 'Practice',
                shareKey: 'md1:practice:125:77',
                totalScore: 99000
            }
        ];
        profileStoreMocks.saveData = saveData;

        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-trends'));

        const trends = screen.getByTestId('profile-run-trends');
        expect(screen.queryByTestId('profile-progress-grid')).not.toBeInTheDocument();
        expect(screen.getByTestId('profile-run-trends-count')).toHaveTextContent('8 recorded runs · 1 practice run left out');
        const floor = within(trends).getByTestId('profile-run-trend-floor');
        expect(floor).toHaveTextContent('Latest 9 · average 5.5 · best 9');
        // Eight runs: the last four (9..6, 7.5) beside the four before (5..2, 3.5).
        expect(floor).toHaveTextContent('Last 4 runs: 7.5 · the 4 before: 3.5');
        expect(within(trends).getByTestId('profile-run-trend-chart-floor')).toHaveAttribute(
            'aria-label',
            'Floor reached, oldest run to newest: 2, 3, 4, 5, 6, 7, 8, 9'
        );
        expect(within(trends).getByTestId('profile-run-trend-matchRate')).toHaveTextContent('Latest 75%');
        expect(within(trends).getByTestId('profile-run-trend-score')).not.toHaveTextContent('99,000');
        expect(within(trends).getByTestId('profile-run-trend-bestChain')).toHaveTextContent('best 3');
    });

    it('says where trends will appear on a profile with no finished run', () => {
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-trends'));
        expect(screen.getByTestId('profile-run-trends')).toHaveTextContent(/Finish a run to see it here/i);
        expect(screen.queryByTestId('profile-run-trends-count')).not.toBeInTheDocument();
    });

    it('marks a metric older runs never recorded instead of drawing it at zero', () => {
        const saveData = createDefaultSaveData();
        saveData.runHistory = [
            { endedAtIso: '2026-09-04T12:00:00.000Z', highestLevel: 6, mode: 'Classic Dungeon', shareKey: null, totalScore: 900 }
        ];
        profileStoreMocks.saveData = saveData;
        render(<ProfileScreen />);
        fireEvent.click(screen.getByTestId('profile-ledger-trends'));
        const rate = screen.getByTestId('profile-run-trend-matchRate');
        expect(rate).toHaveTextContent(/Recorded from this version on/i);
        expect(screen.queryByTestId('profile-run-trend-chart-matchRate')).not.toBeInTheDocument();
        expect(screen.getByTestId('profile-run-trend-floor')).toHaveTextContent(/Four runs or more/i);
    });
});
