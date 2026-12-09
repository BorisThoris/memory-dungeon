import type { SoakCheck } from '../../shared/run-soak';

/** Mason's Square's whole-run soak invariants (rules 118, `relic-pool-wayfinding.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a match and nothing else: an action that lights with it matched a pair, and each light is two cards at
    // most (the rectangle's other two corners), each face down as the action began. Where the corners lie is held by the
    // unit tests and the hall room; a card a mutator moves in the same action would blur it here.
    'a Mason’s Square light follows a match and lights two face-down cards at most': (before, run) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'masons_square');
        if (fired.length === 0 || !before?.board) return null;
        // The turned cards ending matched is the match; `matchedPairs` alone can fall in the same action (a floor's hazard
        // that takes a matched pair back), so it only stands in when the cards left the board.
        const turned = before.board.flippedTileIds.map((id) => run.board?.tiles.find((tile) => tile.id === id));
        // A matched pair a pop or a hazard takes off in the same action ends `removed`, not `matched` (seen at rules 119,
        // floor 29, where the match's own count fell from 17 to 11 in that action).
        const matched = turned.length > 0 && turned.every((tile) => tile === undefined || tile.state === 'matched' || tile.state === 'removed');
        if (!matched && (run.board?.matchedPairs ?? 0) <= before.board.matchedPairs && (run.board?.level ?? 0) === before.board.level) return 'Mason’s Square lit cards on an action that matched no pair';
        for (const entry of fired) {
            if ((entry.tileIds ?? []).length > 2) return `Mason’s Square lit ${entry.tileIds?.length} cards`;
            for (const id of entry.tileIds ?? []) {
                // A card risen from a lower deck in the action (Layers) was not on the board yet.
                const was = before.board.tiles.find((tile) => tile.id === id);
                if (was && was.state !== 'hidden') return `Mason’s Square lit ${id}, which was not face down`;
            }
        }
        return null;
    }
};
