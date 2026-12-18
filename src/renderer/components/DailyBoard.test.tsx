import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SteamDailyBoardView } from '../../shared/contracts';
import { desktopClient } from '../desktop-client';
import { DailyBoard } from './DailyBoard';

const row = (rank: number, name: string, score: number, isPlayer = false) => ({ rank, name, score, isPlayer });
const board: SteamDailyBoardView = {
    dateKey: '20261213',
    rulesVersion: 125,
    world: [row(1, 'Ada', 12_400), row(2, 'Grace', 9_050), row(3, 'Alan', 8_000), row(4, 'Linus', 7_200), row(5, 'Ken', 6_100)],
    friends: [row(2, 'Grace', 9_050), row(41, 'Me', 3_300, true)],
    player: row(41, 'Me', 3_300, true),
    entries: 1_204
};

afterEach(() => {
    vi.restoreAllMocks();
});

describe("today's board in the game", () => {
    it('says quietly that the board is on Steam when there is no Steam (the browser fallback answers null)', async () => {
        render(<DailyBoard dateKey="20261213" rulesVersion={125} />);
        const quiet = await screen.findByText("Today's leaderboard is on Steam.");
        expect(quiet).toHaveAttribute('data-state', 'off-steam');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the world top five with the player apart, and the friends tab', async () => {
        const read = vi.spyOn(desktopClient, 'getDailyLeaderboard').mockResolvedValue(board as never);
        render(<DailyBoard dateKey="20261213" rulesVersion={125} />);
        expect(await screen.findByText('Your place today: 41 of 1,204')).toBeVisible();
        expect(read).toHaveBeenCalledWith('20261213', 125);
        const rows = screen.getByTestId('daily-board-rows').querySelectorAll('li');
        expect([...rows].map((li) => li.textContent)).toEqual(['1Ada12,400', '2Grace9,050', '3Alan8,000', '4Linus7,200', '5Ken6,100', '41You3,300']);
        fireEvent.click(screen.getByRole('button', { name: 'Friends' }));
        expect(screen.getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true');
        expect([...screen.getByTestId('daily-board-rows').querySelectorAll('li')].map((li) => li.textContent)).toEqual(['2Grace9,050', '41You3,300']);
    });

    it("marks the player's place provisional while the day is open, and final once it has closed", async () => {
        vi.spyOn(desktopClient, 'getDailyLeaderboard').mockResolvedValue(board as never);
        const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-13T18:00:00Z'));
        const view = render(<DailyBoard dateKey="20261213" rulesVersion={125} />);
        expect(await screen.findByTestId('daily-board-standing')).toHaveTextContent('Provisional until December 14, 00:00 UTC');
        expect(screen.getByTestId('daily-board-place')).toHaveAttribute('data-standing', 'provisional');
        view.unmount();
        now.mockReturnValue(Date.parse('2026-12-15T09:00:00Z'));
        render(<DailyBoard dateKey="20261213" rulesVersion={125} />);
        expect(await screen.findByTestId('daily-board-standing')).toHaveTextContent('Final: the period has closed');
        expect(screen.getByTestId('daily-board-place')).toHaveAttribute('data-standing', 'final');
    });

    it('says a day nobody has posted is empty, and reads again when asked to refresh', async () => {
        const read = vi.spyOn(desktopClient, 'getDailyLeaderboard').mockResolvedValue({ ...board, world: [], friends: [], player: null, entries: 0 } as never);
        const view = render(<DailyBoard dateKey="20261213" rulesVersion={125} refreshKey="" />);
        expect(await screen.findByText("No one has posted today's descent yet.")).toBeVisible();
        expect(screen.getByTestId('daily-board')).toHaveAttribute('data-state', 'empty');
        read.mockResolvedValue(board as never);
        view.rerender(<DailyBoard dateKey="20261213" rulesVersion={125} refreshKey="41:1204" />);
        expect(await screen.findByText('Your place today: 41 of 1,204')).toBeVisible();
        expect(read).toHaveBeenCalledTimes(2);
    });

    it('falls back to the quiet line when the bridge rejects', async () => {
        vi.spyOn(desktopClient, 'getDailyLeaderboard').mockRejectedValue(new Error('steam went away'));
        render(<DailyBoard dateKey="20261213" rulesVersion={125} />);
        await waitFor(() => expect(screen.getByTestId('daily-board')).toHaveAttribute('data-state', 'off-steam'));
    });
});
