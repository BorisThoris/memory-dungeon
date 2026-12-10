import { allBoardCards } from '../../shared/board-inspection';
import type { SoakCheck } from '../../shared/run-soak';

/** The Kinship Knot's whole-run soak invariants (rules 123, built as 121; `relic-pool-loom.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a turn's two cards of one element of different pairs on a floor with no match rule, and leaves every pair
    // it touched two cards: the two turned share a key, and the two old partners share the other.
    'a Kinship Knot match is two cards of one element and leaves the pairs it ties two cards each': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'kinship_knot');
        if (fired.length === 0 || !before?.board || !run.board) return null;
        if (fired.length > 1) return `the Kinship Knot fired ${fired.length} times in one action`;
        if (action !== 'resolve') return `the Kinship Knot fired on a ${action}`;
        if (before.board.matchRule != null) return `the Kinship Knot fired on a ${before.board.matchRule} floor`;
        const turned = before.board.flippedTileIds.map((id) => before.board!.tiles.find((tile) => tile.id === id));
        const [a, b] = turned;
        if (turned.length !== 2 || !a || !b) return `the Kinship Knot fired on a turn of ${turned.length} cards`;
        if (a.suit !== b.suit) return `the Kinship Knot tied a ${a.suit} card to a ${b.suit} card`;
        if (a.pairKey === b.pairKey) return 'the Kinship Knot fired on a plain pair';
        // A card the same action took off the board for good (a Spiral ring sealed and dealt afresh) is no longer counted.
        const cards = allBoardCards(run.board);
        const keyOf = (id: string): string | undefined => cards.find((tile) => tile.id === id)?.pairKey;
        const apart = (x: string, y: string): boolean => keyOf(x) != null && keyOf(y) != null && keyOf(x) !== keyOf(y);
        if (apart(a.id, b.id)) return `the Kinship Knot left ${a.id} and ${b.id} apart`;
        const partners = before.board.tiles.filter((tile) => (tile.pairKey === a.pairKey && tile.id !== a.id) || (tile.pairKey === b.pairKey && tile.id !== b.id));
        if (partners.length !== 2) return `the Kinship Knot tied cards with ${partners.length} old partners`;
        if (apart(partners[0]!.id, partners[1]!.id)) return `the Kinship Knot left ${partners[0]!.id} and ${partners[1]!.id} apart`;
        // The tie keeps both keys (a's for the matched two, b's for the old partners). Each is a pair of two cards, or
        // none when the same action took both (a pop, then a Spiral ring sealed and dealt afresh): never one card alone.
        for (const key of [a.pairKey, b.pairKey]) {
            const held = cards.filter((tile) => tile.pairKey === key).length;
            if (held !== 2 && held !== 0) return `the Kinship Knot left pair ${key} with ${held} cards`;
        }
        for (const id of fired[0]!.tileIds ?? []) {
            if (fired[0]!.amount > 0 && !partners.some((tile) => tile.id === id)) return `the Kinship Knot lit ${id}, which is not an old partner`;
        }
        return null;
    }
};
