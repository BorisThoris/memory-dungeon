import type { SoakCheck } from '../../shared/run-soak';
import { shareRowOrColumn } from '../../shared/relic-pool-wayfinding';

/** The Plumb Line's whole-run soak invariants (rules 118, `relic-pool-wayfinding.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // Read on the board as the action began. A Zone's close replays several turns in one action (`zone-rules.ts`), each on
    // the board the turns before it left, so its free misses are judged by the unit tests, not here.
    'a Plumb Line free miss is two cards on one row or column': (before, run, action) => {
        if (action === 'zone-flip' || action === 'zone-resolve') return null;
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'plumb_line');
        const board = before?.board;
        if (fired.length === 0 || !board) return null;
        for (const entry of fired) {
            const cells = (entry.tileIds ?? []).map((id) => board.tiles.findIndex((tile) => tile.id === id));
            if (entry.effect !== 'free_miss' || cells.length < 2 || !shareRowOrColumn(board, cells[0]!, cells[1]!)) {
                return `the Plumb Line forgave ${JSON.stringify(entry.tileIds)}, cards on no shared row or column`;
            }
        }
        return null;
    }
};
