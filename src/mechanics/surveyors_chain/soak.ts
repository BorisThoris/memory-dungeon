import type { SoakCheck } from '../../shared/run-soak';
import { SURVEYORS_CHAIN_CARDS, surveyorsChainTurned } from '../../shared/relic-pool-loom';

/** The Surveyor's Chain's whole-run soak invariants (rules 125; `relic-pool-loom.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a resolved match, and lights at most two face-down cards in a matched card's row or column that no one has
    // turned on the floor since its study.
    'a Surveyor’s Chain light lies in a matched card’s row or column, on a card not turned since the study': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'surveyors_chain');
        if (fired.length === 0 || !before?.board) return null;
        if (action !== 'resolve') return `the Surveyor’s Chain fired on a ${action}`;
        if (fired.length > 1) return `the Surveyor’s Chain fired ${fired.length} times in one action`;
        const board = before.board;
        const cols = Math.max(1, Math.floor(board.columns));
        const cells = board.flippedTileIds.map((id) => board.tiles.findIndex((tile) => tile.id === id)).filter((cell) => cell >= 0);
        const turned = new Set(surveyorsChainTurned(before));
        const lit = fired[0]!.tileIds ?? [];
        if (lit.length > SURVEYORS_CHAIN_CARDS) return `the Surveyor’s Chain lit ${lit.length} cards`;
        for (const id of lit) {
            const cell = board.tiles.findIndex((tile) => tile.id === id);
            if (board.tiles[cell]?.state !== 'hidden') return `the Surveyor’s Chain lit ${id}, which was not face down`;
            if (turned.has(id)) return `the Surveyor’s Chain lit ${id}, which was turned on this floor`;
            if (!cells.some((at) => Math.floor(at / cols) === Math.floor(cell / cols) || at % cols === cell % cols)) return `the Surveyor’s Chain lit ${id}, in no row or column of ${board.flippedTileIds.join(' and ')}`;
        }
        return null;
    }
};
