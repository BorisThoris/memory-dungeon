import type { SoakCheck } from '../../shared/run-soak';

/** The Almanac's whole-run soak invariants (rules 120, `relic-pool-workshop.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a turn's first card on a match-rule floor and nothing else, and lights that card's own partners, face down
    // as the flip began.
    'an Almanac light answers a turn’s first card on a match-rule floor and shows its own partners': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'almanac');
        if (fired.length === 0 || !before?.board || !run.board) return null;
        if (action !== 'flip') return `the Almanac fired on a ${action}`;
        if (before.board.matchRule == null) return 'the Almanac fired on a floor with no match rule';
        if (before.board.flippedTileIds.length !== 0 || run.board.flippedTileIds.length !== 1) return 'the Almanac fired on a turn’s second card';
        const first = run.board.tiles.find((tile) => tile.id === run.board!.flippedTileIds[0]);
        for (const entry of fired) {
            for (const id of entry.tileIds ?? []) {
                const was = before.board.tiles.find((tile) => tile.id === id);
                if (!was || was.state !== 'hidden') return `the Almanac lit ${id}, which was not face down`;
                if (was.pairKey !== first?.pairKey) return `the Almanac lit ${id}, which does not pair with ${first?.id}`;
            }
        }
        return null;
    }
};
