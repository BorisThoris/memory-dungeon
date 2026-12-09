import type { SoakCheck } from '../../shared/run-soak';
import { comboHeatStage } from '../../shared/combo-heat-rules';

/** The Bellows' whole-run soak invariants (rules 119, `relic-pool-kindling.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It lights only on a match carried in at Warm or hotter, and only cards that were face down as the action began.
    // The study's Flurry grabs and a Zone's close play several matches in one action, the combo climbing between them,
    // so the heat is judged per match there by the unit tests, not here.
    'a Bellows light follows a match at Warm or hotter and lights face-down cards': (before, run, action) => {
        if (action === 'study' || action === 'zone-flip' || action === 'zone-resolve') return null;
        const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'bellows');
        if (fired.length === 0 || !before?.board) return null;
        if (comboHeatStage(before.stats?.currentStreak ?? 0) === 'cold') return `the Bellows lit cards from a cold combo of ${before.stats?.currentStreak}`;
        for (const entry of fired) {
            for (const id of entry.tileIds ?? []) {
                const was = before.board.tiles.find((tile) => tile.id === id);
                if (was && was.state !== 'hidden') return `the Bellows lit ${id}, which was not face down`;
            }
        }
        return null;
    }
};
