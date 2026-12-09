import type { SoakCheck } from '../../shared/run-soak';

/** The Gravedigger's Spade's whole-run soak invariants (rules 120, `relic-pool-workshop.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a resolved match and nothing else, digs one pair a time, both of whose cards lay face down as the action
    // began and are gone after it (removed, or dropped from the board), of the element of the pair just matched; and the floor is not cleared by the dig.
    'a Gravedigger’s Spade dig follows a match of the same element and takes one face-down pair of it': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'gravediggers_spade');
        if (fired.length === 0 || !before?.board || !run.board) return null;
        if (action !== 'resolve') return `the Gravedigger’s Spade dug on a ${action}`;
        if (fired.length > 1) return `the Gravedigger’s Spade dug ${fired.length} times in one turn`;
        const turned = before.board.tiles.filter((tile) => before.board!.flippedTileIds.includes(tile.id));
        const ids = fired[0]!.tileIds ?? [];
        if (ids.length !== 2) return `the Gravedigger’s Spade took ${ids.length} cards`;
        const cards = ids.map((id) => before.board!.tiles.find((tile) => tile.id === id));
        if (cards.some((card) => !card || card.state !== 'hidden')) return `the Gravedigger’s Spade took ${ids.join(',')}, not both face down`;
        // One pair as the dig found it: on an Element-pairs floor the match itself re-keys the leftover halves into a pair, so
        // read the keys the cards carry after the action where they are still on the board.
        const keys = ids.map((id, index) => run.board!.tiles.find((tile) => tile.id === id)?.pairKey ?? cards[index]!.pairKey);
        if (keys[0] !== keys[1]) return `the Gravedigger’s Spade took ${ids.join(',')}, not one pair`;
        if (!turned.some((tile) => tile.suit === cards[0]!.suit)) return `the Gravedigger’s Spade took a ${cards[0]!.suit} pair after a match of ${turned.map((tile) => tile.suit).join('/')}`;
        // Gone means removed, or no longer on the board at all (a later step of the same action may drop removed cards).
        if (ids.some((id) => { const left = run.board!.tiles.find((tile) => tile.id === id); return left != null && left.state !== 'removed'; })) return `the Gravedigger’s Spade left a card of ${ids.join(',')} on the board`;
        return null;
    }
};
