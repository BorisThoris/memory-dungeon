import type { SoakCheck } from '../../shared/run-soak';
import { cellsBetween } from '../../shared/relic-pool-loom';

/** The Surveyor's Chain's whole-run soak invariants (rules 123, built as 121; `relic-pool-loom.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a resolved match whose two cards lay in one row or column, and lights only face-down cards between them.
    'a Surveyor’s Chain light lies between a match’s two cards in line': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'surveyors_chain');
        if (fired.length === 0 || !before?.board) return null;
        if (action !== 'resolve') return `the Surveyor’s Chain fired on a ${action}`;
        const cells = before.board.flippedTileIds.map((id) => before.board!.tiles.findIndex((tile) => tile.id === id));
        if (cells.length !== 2 || cells.some((cell) => cell < 0)) return `the Surveyor’s Chain fired on a turn of ${cells.length} cards`;
        const between = new Set(cellsBetween(before.board.columns, cells[0]!, cells[1]!).map((cell) => before.board!.tiles[cell]?.id));
        for (const entry of fired) {
            for (const id of entry.tileIds ?? []) {
                if (!between.has(id)) return `the Surveyor’s Chain lit ${id}, which is not between ${before.board.flippedTileIds.join(' and ')}`;
                if (before.board.tiles.find((tile) => tile.id === id)?.state !== 'hidden') return `the Surveyor’s Chain lit ${id}, which was not face down`;
            }
        }
        return null;
    }
};
