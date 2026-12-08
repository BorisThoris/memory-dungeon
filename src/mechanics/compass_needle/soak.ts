import type { SoakCheck } from '../../shared/run-soak';
import { shareRowOrColumn } from '../../shared/relic-pool-wayfinding';

/** The Compass Needle's whole-run soak invariants (rules 117, `relic-pool-wayfinding.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // Read on the board as the action began. A Zone replays several turns in one action (`zone-rules.ts`): a light from a
    // replayed turn's first card was read on the board as that turn found it, which earlier replayed turns may have changed.
    // The light is judged per turn, on a turn's own first flip.
    'a Compass Needle light is a card with a partner on its row or column': (before, run, action) => {
        if (action === 'zone-flip' || action === 'zone-resolve') return null;
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'compass_needle');
        const board = before?.board;
        if (fired.length === 0 || !board) return null;
        for (const id of fired.flatMap((entry) => entry.tileIds ?? [])) {
            const cell = board.tiles.findIndex((tile) => tile.id === id);
            const partner = board.tiles.findIndex((tile, other) => other !== cell && tile.pairKey === board.tiles[cell]?.pairKey && shareRowOrColumn(board, cell, other));
            if (cell < 0 || partner < 0) return `the Needle lit ${id}, with no partner on its row or column`;
        }
        return null;
    }
};
