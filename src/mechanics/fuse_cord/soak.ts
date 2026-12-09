import type { SoakCheck } from '../../shared/run-soak';
import { fuseCordFirstMatch } from '../../shared/relic-pool-kindling';

/** The Fuse Cord's whole-run soak invariants (rules 119, `relic-pool-kindling.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It answers the floor's first match and nothing else: an action where it fired began with no match resolved on the
    // floor, and it fired once. A Zone's close replays several turns in one action, and the Cord stands aside there.
    'a Fuse Cord pop answers the floor’s first match, once': (before, run) => {
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'fuse_cord');
        if (fired.length === 0 || !before) return null;
        if (fired.length > 1) return `the Fuse Cord fired ${fired.length} times in one action`;
        if (!fuseCordFirstMatch(before)) return `the Fuse Cord fired with ${before.matchResolutionsThisFloor} matches already made on the floor`;
        return fired[0]!.effect === 'pop' && fired[0]!.amount > 0 ? null : `the Fuse Cord fired ${JSON.stringify(fired[0])}`;
    }
};
