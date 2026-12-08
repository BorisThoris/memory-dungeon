import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalRecordBadge, GlobalRecordResult } from './GlobalRecord';
import { fetchGlobalRecord, submitGlobalRecord } from '../records/globalRecord';
import { desktopClient } from '../desktop-client';

vi.mock('../records/globalRecord', () => ({ fetchGlobalRecord: vi.fn(), submitGlobalRecord: vi.fn() }));
const record = { name: 'Boris', score: 500, at: '2026-10-11T00:00:00Z' };
beforeEach(() => { vi.mocked(fetchGlobalRecord).mockReset();vi.mocked(submitGlobalRecord).mockReset(); });
describe('one global high score', () => {
    it.each([499, 500])('does not prompt for a score of %s against 500', async score => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        render(<GlobalRecordResult score={score} resultKey="lower" />);
        await waitFor(() => expect(fetchGlobalRecord).toHaveBeenCalled());
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    it('prompts for a higher result, rejects disguised profanity, and submits a public name', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        vi.mocked(submitGlobalRecord).mockResolvedValue({ accepted: true, record: { ...record, name: 'Ada', score: 501 } });
        render(<GlobalRecordResult score={501} resultKey="higher" />);
        await screen.findByRole('dialog', { name: 'New global high score' });
        fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 's.h.1.t' } });
        fireEvent.click(screen.getByRole('button', { name: 'Claim global record' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('That name is not going on the board');
        expect(submitGlobalRecord).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Nick Gera' } });
        fireEvent.click(screen.getByRole('button', { name: 'Claim global record' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('That name is not going on the board');
        expect(submitGlobalRecord).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Claim global record' }));
        await screen.findByRole('dialog', { name: 'The global record is yours' });
        expect(submitGlobalRecord).toHaveBeenCalledWith('Ada', 501, undefined);
    });
    it('allows the first positive score to establish the record and supports skipping', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record: null });
        render(<GlobalRecordResult score={1} resultKey="first" />);
        await screen.findByRole('dialog');
        fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(submitGlobalRecord).not.toHaveBeenCalled();
    });
    it('handles another player overtaking the pending record without claiming success', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        vi.mocked(submitGlobalRecord).mockResolvedValue({ accepted: false, record: { ...record, score: 999 } });
        render(<GlobalRecordResult score={600} resultKey="race" />);
        await screen.findByRole('dialog');
        fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Claim global record' }));
        await screen.findByRole('dialog', { name: 'A new score just arrived' });
        expect(screen.queryByText('The global record is yours')).not.toBeInTheDocument();
    });
    it('leaves a failed submission open for retry', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        vi.mocked(submitGlobalRecord).mockRejectedValue(new Error('Network unavailable'));
        render(<GlobalRecordResult score={600} resultKey="retry" />);
        await screen.findByRole('dialog');
        fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } });
        fireEvent.click(screen.getByRole('button', { name: 'Claim global record' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable');
        expect(screen.getByRole('button', { name: 'Claim global record' })).toBeEnabled();
    });
    it('does not check or prompt for debug/practice results', () => {
        render(<GlobalRecordResult score={999} resultKey="debug" eligible={false} />);
        expect(fetchGlobalRecord).not.toHaveBeenCalled();
    });
    it('shows the same single global record on the menu', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        const onChallenge = vi.fn();
        render(<GlobalRecordBadge onChallenge={onChallenge} />);
        expect(await screen.findByText('Boris')).toBeVisible();
        expect(screen.getByRole('heading', { name: 'Dungeon Master' })).toBeVisible();
        expect(screen.getByLabelText('Global high score')).toHaveTextContent('500World record');
        fireEvent.click(screen.getByRole('button', { name: 'Take the crown' }));
        expect(onChallenge).toHaveBeenCalledOnce();
    });
    it('invites the first champion and handles an unavailable record without inventing a holder', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record: null });
        const view = render(<GlobalRecordBadge onChallenge={vi.fn()} />);
        expect(await screen.findByText('The throne is unclaimed')).toBeVisible();
        view.unmount();
        vi.mocked(fetchGlobalRecord).mockRejectedValue(new Error('offline'));
        render(<GlobalRecordBadge onChallenge={vi.fn()} />);
        expect(await screen.findByText('Record unavailable')).toBeVisible();
        expect(screen.queryByText('World record')).not.toBeInTheDocument();
    });
    it('asks for the Steam floating keyboard over the name field once per focus and click (SR-C3)', async () => {
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        const showGamepadKeyboard = vi.spyOn(desktopClient, 'showGamepadKeyboard').mockResolvedValue(true);
        render(<GlobalRecordResult score={501} resultKey="keyboard" />);
        await screen.findByRole('dialog');
        const field = screen.getByLabelText('Your name');
        fireEvent.focus(field);
        fireEvent.click(field);
        expect(showGamepadKeyboard).toHaveBeenCalledTimes(1);
        expect(showGamepadKeyboard).toHaveBeenCalledWith({ x: 0, y: 0, width: 0, height: 0, padConnected: false });
        showGamepadKeyboard.mockRestore();
    });
});

describe('the Steam boards in the record badge\'s place (SR-B5)', () => {
    const view = {
        boardId: 'bestScore' as const,
        world: [
            { rank: 1, name: 'Ada', score: 90_000, isPlayer: false },
            { rank: 2, name: '', score: 4200, isPlayer: false }
        ],
        friends: [{ rank: 14, name: 'Me', score: 1200, isPlayer: true }]
    };

    it('shows the world board, then the friends board, and never asks the browser record', async () => {
        const getLeaderboard = vi.spyOn(desktopClient, 'getLeaderboard').mockResolvedValue(view);
        render(<GlobalRecordBadge onChallenge={vi.fn()} />);
        const board = await screen.findByTestId('steam-leaderboard');
        expect(getLeaderboard).toHaveBeenCalledWith('bestScore');
        expect(board).toHaveTextContent('Ada');
        // A name Steam has not resolved yet reads as a placeholder, never blank.
        expect(board).toHaveTextContent('Steam player');
        fireEvent.click(screen.getByRole('button', { name: 'Friends' }));
        expect(screen.getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true');
        expect(board).toHaveTextContent('You');
        expect(board).not.toHaveTextContent('Ada');
        expect(fetchGlobalRecord).not.toHaveBeenCalled();
        getLeaderboard.mockRestore();
    });

    it('says so when a board is empty', async () => {
        const getLeaderboard = vi.spyOn(desktopClient, 'getLeaderboard').mockResolvedValue({ boardId: 'bestScore', world: [], friends: [] });
        render(<GlobalRecordBadge onChallenge={vi.fn()} />);
        expect(await screen.findByText('No scores here yet')).toBeVisible();
        getLeaderboard.mockRestore();
    });

    it('offers no name claim on Steam: the run already went to the boards', async () => {
        const isSteamConnected = vi.spyOn(desktopClient, 'isSteamConnected').mockResolvedValue(true);
        vi.mocked(fetchGlobalRecord).mockResolvedValue({ record });
        render(<GlobalRecordResult score={9999} resultKey="steam" />);
        await waitFor(() => expect(isSteamConnected).toHaveBeenCalled());
        await Promise.resolve();
        expect(fetchGlobalRecord).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        isSteamConnected.mockRestore();
    });
});
