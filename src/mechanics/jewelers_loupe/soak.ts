import type { SoakCheck } from '../../shared/run-soak';

/** The Jeweler's Loupe's whole-run soak invariants (rules 120, `relic-pool-workshop.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a peek and nothing else, and what it lights is the peeked card's own partner (or the rest of its three),
    // face down as the peek began.
    'a Jeweler’s Loupe light answers a peek and shows the peeked card’s own partners': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'jewelers_loupe');
        if (fired.length === 0 || !before?.board) return null;
        if (action !== 'peek') return `the Jeweler’s Loupe fired on a ${action}`;
        const peeked = (run.peekRevealedTileIds ?? []).filter((id) => !(before.peekRevealedTileIds ?? []).includes(id));
        const card = before.board.tiles.find((tile) => tile.id === peeked[0]);
        if (peeked.length !== 1 || !card) return `the Jeweler’s Loupe fired on a peek that showed ${peeked.length} cards`;
        for (const entry of fired) {
            for (const id of entry.tileIds ?? []) {
                const was = before.board.tiles.find((tile) => tile.id === id);
                if (!was || was.state !== 'hidden') return `the Jeweler’s Loupe lit ${id}, which was not face down`;
                if (was.pairKey !== card.pairKey) return `the Jeweler’s Loupe lit ${id}, which is not ${card.id}’s partner`;
            }
        }
        return null;
    }
};
