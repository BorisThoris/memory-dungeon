import type { SoakCheck } from '../../shared/run-soak';
import { runChainTier } from '../../shared/chain-tier-rules';
import { POWDER_KEG_MISS_COST, POWDER_KEG_PAIRS } from '../../shared/relic-pool-kindling';

/** The Powder Keg's whole-run soak invariants (rules 119, `relic-pool-kindling.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // It acts only at Fever: a pop past the cap of at most its pairs, or a miss that cost its one more. A miss is read on
    // the run as the action began; a pop on the chain the match made, so the match that reaches Fever pops at Fever. A
    // Zone's close and the study's Flurry play several matches in one action, so they are judged by the unit tests.
    'a Powder Keg acts only at Fever, by its own numbers': (before, run, action) => {
        if (action === 'zone-flip' || action === 'zone-resolve' || action === 'study' || !before) return null;
        const last = before.relicTriggers?.at(-1)?.seq ?? 0;
        const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === 'powder_keg');
        if (fired.length === 0) return null;
        const atFever = runChainTier(before) === 'fever' || runChainTier(run) === 'fever' || run.status === 'levelComplete';
        if (fired.some((entry) => entry.effect === 'loss') && runChainTier(before) !== 'fever') return `the Powder Keg charged a miss at ${runChainTier(before)}: ${JSON.stringify(fired)}`;
        if (!atFever) return `the Powder Keg popped at ${runChainTier(run)}: ${JSON.stringify(fired)}`;
        for (const entry of fired) {
            if (entry.effect === 'pop' && entry.amount >= 1 && entry.amount <= POWDER_KEG_PAIRS) continue;
            if (entry.effect === 'loss' && entry.amount === POWDER_KEG_MISS_COST) continue;
            return `the Powder Keg fired ${JSON.stringify(entry)}`;
        }
        return null;
    }
};
