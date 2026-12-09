import type { SoakCheck } from '../../shared/run-soak';
import { COMPASS_NEEDLE_ZONE_GUARD_FROM, shareRowOrColumn } from '../../shared/relic-pool-wayfinding';

/** The Compass Needle's whole-run soak invariants (rules 117, `relic-pool-wayfinding.ts`; the Zone's guard from rules 118). */
export const invariants: Record<string, SoakCheck> = {
    // Read on the board as the action began. A Zone replays several turns in one action (`zone-rules.ts`): on rules 117 a
    // light from a replayed turn's first card was read on the board as that turn found it, which earlier replayed turns may
    // have changed, so those actions are skipped. From rules 118 the Needle lights nothing on them at all.
    'a Compass Needle light is a card with a partner on its row or column': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'compass_needle');
        if (action === 'zone-flip' || action === 'zone-resolve') {
            return fired.length > 0 && (run.runRulesVersion ?? 0) >= COMPASS_NEEDLE_ZONE_GUARD_FROM ? `the Needle lit ${JSON.stringify(fired.flatMap((entry) => entry.tileIds ?? []))} on a Zone's replayed turn` : null;
        }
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
