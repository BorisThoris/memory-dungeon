import { describe, expect, it } from 'vitest';
import {
    actOnSession,
    actOnSessionAll,
    autoplaySession,
    inspectSession,
    LabError,
    runLabScript,
    startLabSession,
    type LabAction
} from '../../scripts/game-lab-core';
import { GAME_RULES_VERSION } from './contracts';
import { testHallRoom, walkTestHallRoom } from './test-hall-rooms';

/** The game lab (`scripts/game-lab-core.ts`, `yarn lab`): start, act, inspect, a hall walk and autoplay, all by seed. */

const gridCells = (grid: unknown): string[] =>
    (grid as string[]).flatMap((line) => line.split('|')[1]!.trim().split(/\s+/u));

describe('game lab', () => {
    it('starts a run by seed, the same way every time', () => {
        const session = startLabSession({ seed: 42 });
        expect(session.run.status).toBe('memorize');
        expect(session.run.runSeed).toBe(42);
        expect(session.run.runRulesVersion).toBe(GAME_RULES_VERSION);
        expect(inspectSession(startLabSession({ seed: 42 }), ['run', 'board'])).toEqual(inspectSession(session, ['run', 'board']));
        expect(inspectSession(startLabSession({ seed: 43 }), ['board'])).not.toEqual(inspectSession(session, ['board']));
    });

    it('starts at an older rules version and at the test pace, and refuses what does not exist', () => {
        expect(startLabSession({ seed: 42, rulesVersion: 100 }).run.runRulesVersion).toBe(100);
        expect(startLabSession({ seed: 42, pace: 'fast' }).run.descentPace).toBe('fast');
        expect(() => startLabSession({ rulesVersion: GAME_RULES_VERSION + 1 })).toThrow(LabError);
        expect(() => startLabSession({ hallRoom: 'no-such-room' })).toThrow(LabError);
    });

    it('acts through the game\'s commands and reports a refusal instead of throwing', () => {
        const session = startLabSession({ seed: 42 });
        const results = actOnSessionAll(session, [{ study: true }, { flip: 0 }, { flip: 1 }, { resolve: true }]);
        expect(results.map((result) => result.ok)).toEqual([true, true, true, true]);
        expect(session.run.stats.tries).toBe(1);
        // Seed 42's first two cards are not a pair: the miss came out of the bank.
        expect(inspectSession(session).run).toMatchObject({ status: 'playing', missesLeft: 2, mismatches: 1 });

        const [badTile] = actOnSessionAll(session, [{ flip: 999 }]);
        expect(badTile).toMatchObject({ ok: false, error: { kind: 'lab' } });
        const [noStore] = actOnSessionAll(session, [{ buy: 'miss' }]);
        expect(noStore!.ok).toBe(false);
        const [rejected] = actOnSessionAll(session, [{ resolve: true }]);
        expect(rejected).toMatchObject({ ok: false, error: { kind: 'rejected' } });
        expect(() => actOnSession(session, { nonsense: 1 } as unknown as LabAction)).toThrow(LabError);
    });

    it('plays a turn whole or not at all: a frozen card refuses it and leaves no half turn', () => {
        // Seed 42 opens in the frost realm: this first-turn miss leaves the tide cards frozen (a first-turn match does not),
        // among them the second card turned.
        // Pinned to rules 116: the deal is the rules version's, and rules 117 (the wayfinding relics) deals seed 42 another board.
        const session = startLabSession({ seed: 42, rulesVersion: 116 });
        actOnSessionAll(session, [{ study: true }, { turn: [0, 1] }]);
        expect(session.run.stats.tries).toBe(1);
        const before = JSON.stringify(session.run);
        const [again] = actOnSessionAll(session, [{ turn: [0, 1] }]);
        expect(again).toMatchObject({ ok: false, error: { kind: 'rejected' } });
        expect(again!.error!.message).toContain('2 of 3');
        expect(JSON.stringify(session.run)).toBe(before);
        const { board } = inspectSession(session, ['board']) as { board: { grid: string[] } };
        expect(gridCells(board.grid)[1]).toMatch(/!$/u);
        // The hall's own turn step refuses the half turn (a card left up, no try) and the lab names it, frozen card and all.
        const [half] = actOnSessionAll(session, [{ step: { do: 'turn', a: '1-3-A', b: '1-2-B' } }]);
        expect(half).toMatchObject({ ok: false, error: { kind: 'half-turn' } });
        expect(half!.error!.message).toContain('1-2-B is frozen');
        expect(JSON.stringify(session.run)).toBe(before);
        expect(session.run.stats.tries).toBe(1);
    });

    it('shows the truth board and the player-visible board, which never names a face-down pair', () => {
        const session = startLabSession({ seed: 42 });
        actOnSessionAll(session, [{ study: true }, { flip: 0 }]);
        const { board, visible } = inspectSession(session, ['board', 'visible']) as { board: { grid: string[]; rows: number }; visible: { grid: string[] } };
        expect(board.grid).toHaveLength(board.rows);
        const truth = gridCells(board.grid);
        const shown = gridCells(visible.grid);
        expect(truth.every((text) => !text.startsWith('?'))).toBe(true);
        // The one face-up card shows its pair on both; every face-down card hides it on the visible board.
        expect(shown[0]).toBe(truth[0]);
        expect(truth[0]).toMatch(/\^/u);
        expect(shown.slice(1).every((text) => text.startsWith('?.'))).toBe(true);
    });

    it('walks a test-hall room\'s script to the result the hall gets, at its own seed and a reseed', () => {
        expect(walkTestHallRoom(testHallRoom('bomb')).failures).toEqual([]);
        for (const seed of [undefined, 7_331]) {
            const session = startLabSession({ hallRoom: 'bomb', ...(seed !== undefined ? { seed } : {}) });
            const result = actOnSession(session, { walk: true });
            expect(result.ok).toBe(true);
            expect(result.report).toMatchObject({ room: 'bomb', failures: 0 });
            // The bomb took pair b and nothing else: no turn, no miss.
            expect(session.run.board!.tiles.filter((tile) => tile.pairKey === 'b').every((tile) => tile.state !== 'hidden')).toBe(true);
            expect(inspectSession(session).run).toMatchObject({ tries: 0, missesLeft: 3 });
        }
    });

    it('runs a whole script as JSON, and answers bad input with a JSON error', () => {
        const listed = runLabScript({ list: 'rooms' });
        expect(listed.ok).toBe(true);
        expect((listed.list as unknown[]).length).toBeGreaterThan(0);
        const script = runLabScript({ start: { hallRoom: 'bomb' }, actions: [{ step: { do: 'flip', tileId: 'b-1' } }, { step: { do: 'bomb' } }], inspect: ['run'] });
        expect(script.ok).toBe(true);
        expect(script.final).toMatchObject({ run: { tries: 0 } });
        expect(runLabScript('nope')).toMatchObject({ ok: false, error: { kind: 'lab' } });
        expect(runLabScript({ start: { seed: -1 } })).toMatchObject({ ok: false, error: { kind: 'lab' } });
    });

    it('autoplays floors with a soak player, the same at the same seed', () => {
        const first = startLabSession({ seed: 42 });
        const report = autoplaySession(first, { floors: 2 });
        expect(report.ok).toBe(true);
        expect(report.report).toMatchObject({ player: 'average', floorsCleared: 2, violations: [] });
        expect(autoplaySession(startLabSession({ seed: 42 }), { floors: 2 }).report).toEqual(report.report);
        // Autoplay plays from the start: not after other actions.
        const acted = startLabSession({ seed: 42 });
        actOnSession(acted, { study: true });
        expect(() => autoplaySession(acted, { floors: 1 })).toThrow(LabError);
    });
});
