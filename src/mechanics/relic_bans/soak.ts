import type { SoakCheck } from '../../shared/run-soak';
import { legalRelicBans, runRelicBans } from '../../shared/relic-ban-rules';
import { stopShelfRelics } from '../../shared/run-store-rules';

/** The ban list's whole-run soak invariants (`relic-ban-rules.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // Checked after every action: a stop opening, a reroll, a purchase. The list itself must be one the rules allow and never change.
    'a banned relic is never on a stop’s shelf': (before, run) => {
        const bans = runRelicBans(run);
        if ((before?.relicBans ?? []).join() !== (run.relicBans ?? []).join() && before) return `the ban list changed in play: ${(before.relicBans ?? []).join('/')} -> ${(run.relicBans ?? []).join('/')}`;
        if (bans.length === 0) return null;
        if (legalRelicBans(bans, run.runRulesVersion).length !== bans.length) return `the run holds a ban list the rules refuse: ${bans.join('/')}`;
        const shown = stopShelfRelics(run).filter((id) => bans.includes(id));
        return shown.length > 0 ? `banned ${shown.join('/')} on the shelf` : null;
    }
};
