import type { SoakCheck } from '../../shared/run-soak';
import { PENDULUM_EVERY, pendulumCount } from '../../shared/relic-pool-loom';

/** The Pendulum's whole-run soak invariants (rules 123, built as 121; `relic-pool-loom.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a card turned on its beat and nothing else, and lights that card's own partner, face down as the flip began.
    'a Pendulum light answers a card turned on its beat and shows that card’s partner': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'pendulum');
        if (fired.length === 0 || !before?.board || !run.board) return null;
        if (action !== 'flip') return `the Pendulum fired on a ${action}`;
        if (pendulumCount(run) % PENDULUM_EVERY !== 0) return `the Pendulum fired on card ${pendulumCount(run)} of the floor`;
        const turnedId = run.board.flippedTileIds.at(-1);
        const turned = run.board.tiles.find((tile) => tile.id === turnedId);
        for (const entry of fired) {
            for (const id of entry.tileIds ?? []) {
                const was = before.board.tiles.find((tile) => tile.id === id);
                if (!was || was.state !== 'hidden') return `the Pendulum lit ${id}, which was not face down`;
                if (was.pairKey !== turned?.pairKey) return `the Pendulum lit ${id}, which is not ${turned?.id}’s partner`;
            }
        }
        return null;
    }
};
