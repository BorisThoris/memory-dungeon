import { describe, expect, it } from 'vitest';
import type { RunState } from '../../shared/contracts';
import { finishMemorizePhase } from '../../shared/memorize-phase-rules';
import { advanceToNextLevel } from '../../shared/next-floor-transition-rules';
import { createNewRun } from '../../shared/run-creation-rules';
import { buildCardProgramKeeperRow } from './cardProgramKeeper';
import { boardDrawsDistantCards } from './tileBoardCardWindow';

const boardAt = (level: number) => {
    const base = createNewRun(0, { runSeed: 4242, gameMode: 'endless' });
    const prior = { ...base, status: 'levelComplete', board: { ...base.board!, level: level - 1 } } as RunState;
    return finishMemorizePhase(advanceToNextLevel(prior)).board!;
};

describe('the card that keeps a detailed card\'s programs on a board of atlas pages', () => {
    it('is there only on a board that draws distant cards', () => {
        const small = boardAt(16);
        expect(boardDrawsDistantCards(small)).toBe(false);
        expect(buildCardProgramKeeperRow(small, false, false)).toBeNull();
        const large = boardAt(103);
        expect(boardDrawsDistantCards(large)).toBe(true);
        expect(buildCardProgramKeeperRow(large, false, false)).not.toBeNull();
    });

    it('is a plain face-down card of the board, marked with nothing', () => {
        const board = boardAt(103);
        const row = buildCardProgramKeeperRow(board, false, false)!;
        expect(board.tiles).toContain(row.tile);
        expect(row.tile.state).toBe('hidden');
        expect(row.tile.findableKind ?? null).toBeNull();
        expect(row.faceUp).toBe(false);
        expect(row.resolvingSelection).toBeNull();
        expect(row.powerBackAccent).toBeNull();
        expect(row.shuffleBoardOrderIndex).toBe(board.tiles.indexOf(row.tile));
    });

    it('is absent when no card is face down', () => {
        const board = boardAt(103);
        const cleared = { ...board, tiles: board.tiles.map((tile) => ({ ...tile, state: 'matched' as const })) };
        expect(buildCardProgramKeeperRow(cleared, false, false)).toBeNull();
    });
});
