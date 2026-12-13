import { describe, expect, it, vi } from 'vitest';
import type { SteamDailyBoardView } from '../../shared/contracts';
import { dailyBoardDisplay, readDailyBoard } from './dailyBoard';

const row = (rank: number, name: string, score: number, isPlayer = false) => ({ rank, name, score, isPlayer });

const view = (over: Partial<SteamDailyBoardView> = {}): SteamDailyBoardView => ({
    dateKey: '20261213',
    rulesVersion: 125,
    world: [row(1, 'Ada', 12_400), row(2, 'Grace', 9_050), row(3, '', 8_000), row(4, 'Linus', 7_200), row(5, 'Ken', 6_100)],
    friends: [row(2, 'Grace', 9_050), row(41, 'Me', 3_300, true)],
    player: row(41, 'Me', 3_300, true),
    entries: 1_204,
    ...over
});

describe("reading today's board over the bridge", () => {
    it('hands back the bridge\'s view for the day asked', async () => {
        const getDailyLeaderboard = vi.fn(() => Promise.resolve(view()));
        await expect(readDailyBoard({ getDailyLeaderboard }, '20261213', 125, false)).resolves.toEqual(view());
        expect(getDailyLeaderboard).toHaveBeenCalledWith('20261213', 125);
    });

    it('reads null without Steam, with no bridge method, when it throws or rejects, and for another day', async () => {
        await expect(readDailyBoard({ getDailyLeaderboard: () => Promise.resolve(null) }, '20261213', 125, false)).resolves.toBeNull();
        await expect(readDailyBoard({}, '20261213', 125, false)).resolves.toBeNull();
        await expect(readDailyBoard({ getDailyLeaderboard: () => { throw new Error('gone'); } }, '20261213', 125, false)).resolves.toBeNull();
        await expect(readDailyBoard({ getDailyLeaderboard: () => Promise.reject(new Error('gone')) }, '20261213', 125, false)).resolves.toBeNull();
        await expect(readDailyBoard({ getDailyLeaderboard: () => Promise.resolve(view()) }, '20261212', 125, false)).resolves.toBeNull();
        await expect(readDailyBoard({ getDailyLeaderboard: () => Promise.resolve(view()) }, '20261213', 124, false)).resolves.toBeNull();
    });

    it('never asks the bridge in the demo', async () => {
        const getDailyLeaderboard = vi.fn(() => Promise.resolve(view()));
        await expect(readDailyBoard({ getDailyLeaderboard }, '20261213', 125, true)).resolves.toBeNull();
        expect(getDailyLeaderboard).not.toHaveBeenCalled();
    });
});

describe("today's board as lines", () => {
    it('shows the world top five, the player apart below it, and their place of the day', () => {
        const shown = dailyBoardDisplay(view(), 'world');
        expect(shown.lines.map((line) => [line.rank, line.name, line.score])).toEqual([
            ['1', 'Ada', '12,400'],
            ['2', 'Grace', '9,050'],
            // A name Steam has not resolved falls back to a plain label.
            ['3', 'Steam player', '8,000'],
            ['4', 'Linus', '7,200'],
            ['5', 'Ken', '6,100']
        ]);
        expect(shown.own).toEqual(expect.objectContaining({ rank: '41', name: 'You', score: '3,300', isPlayer: true, rankLabel: 'Position 41' }));
        expect(shown.place).toBe('Your place today: 41 of 1,204');
        expect(shown.empty).toBeNull();
    });

    it('does not repeat the player when they are in the top five, nor below the friends list', () => {
        const inTop = view({ world: [row(1, 'Me', 20_000, true), row(2, 'Ada', 12_400)], player: row(1, 'Me', 20_000, true), entries: 0 });
        const world = dailyBoardDisplay(inTop, 'world');
        expect(world.own).toBeNull();
        expect(world.lines[0]).toEqual(expect.objectContaining({ name: 'You', isPlayer: true }));
        expect(world.place).toBe('Your place today: 1');
        const friends = dailyBoardDisplay(view(), 'friends');
        expect(friends.own).toBeNull();
        expect(friends.lines.map((line) => line.name)).toEqual(['Grace', 'You']);
    });

    it('says what an empty day and an empty friends list are, and no place before the player posts', () => {
        const empty = view({ world: [], friends: [], player: null, entries: 0 });
        expect(dailyBoardDisplay(empty, 'world')).toEqual({ lines: [], own: null, place: null, empty: "No one has posted today's descent yet." });
        expect(dailyBoardDisplay(empty, 'friends').empty).toBe("None of your friends has posted today's descent yet.");
    });
});
