import type { SoakCheck } from '../../shared/run-soak';
import { missBankCap, missesLeft } from '../../shared/miss-bank';
import { KINSHIP_KNOT_PER_FLOOR } from '../../shared/relic-pool-loom';
import { relicUsesThisFloor } from '../../shared/relic-trigger-log';

/** The Kinship Knot's whole-run soak invariants (rules 125; `relic-pool-loom.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers a resolved match of the element the match before it was, gives one life, never past the bank's cap, and
    // no more than its allowance a floor.
    'a Kinship Knot life answers a second match in a row of one element, one life inside the cap, or forgives one later miss': (before, run, action) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'kinship_knot');
        if (fired.length === 0 || !before?.board || !run.board) return null;
        if (fired.length > 1) return `the Kinship Knot fired ${fired.length} times in one action`;
        if (action !== 'resolve') return `the Kinship Knot fired on a ${action}`;
        const missed = (run.stats.mismatches ?? 0) > (before.stats.mismatches ?? 0);
        // On a full bank the knot held, and forgives the floor's next miss: that miss costs nothing.
        if (fired[0]!.effect === 'free_miss') {
            if (fired[0]!.amount !== 1 || !missed) return `the Kinship Knot forgave ${fired[0]!.amount} on a turn that missed: ${missed}`;
            if ((missesLeft(run) ?? 0) < (missesLeft(before) ?? 0)) return `the Kinship Knot forgave a miss that cost ${(missesLeft(before) ?? 0) - (missesLeft(run) ?? 0)}`;
            return null;
        }
        if (fired[0]!.effect !== 'life' || fired[0]!.amount !== 1) return `the Kinship Knot gave ${fired[0]!.amount} ${fired[0]!.effect}`;
        // A match, not a miss (the matched count alone can fall on a match: a Sleeper wakes or the magpie takes a pair back).
        if (before.board.flippedTileIds.length < 2 || missed) return 'the Kinship Knot fired on a turn that matched nothing';
        const left = missesLeft(run);
        if (left != null && left > missBankCap(run)) return `the Kinship Knot left ${left} misses against a cap of ${missBankCap(run)}`;
        if (run.board.level === before.board.level && relicUsesThisFloor(run, 'kinship_knot') > KINSHIP_KNOT_PER_FLOOR) return `the Kinship Knot gave ${relicUsesThisFloor(run, 'kinship_knot')} lives on one floor`;
        return null;
    }
};
