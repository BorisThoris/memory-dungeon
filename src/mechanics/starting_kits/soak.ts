import type { SoakCheck } from '../../shared/run-soak';
import { missesLeft, openingMissBank } from '../../shared/miss-bank';
import { runStartingKit, startingKit } from '../../shared/starting-kit-rules';

/** The starting kits' whole-run soak invariants (`starting-kit-rules.ts`). */
export const invariants: Record<string, SoakCheck> = {
    // Checked after every action; the start itself is read on the run's first action, before anything could be spent.
    'a kit run starts as its kit says': (before, run) => {
        if (before && (before.startingKit ?? null) !== (run.startingKit ?? null)) return `the kit changed in play: ${before.startingKit ?? 'none'} -> ${run.startingKit ?? 'none'}`;
        const kit = startingKit(runStartingKit(run));
        const opening = before && before.board?.level === 1 && before.status === 'memorize' && before.turnsThisFloor === 0 && before.flipHistory.length === 0;
        if (!kit || !before || !opening) return null;
        // The plain start a soak run makes: one peek, one bomb (rules 51 on), the Depth's opening misses, no gold, no relic.
        const plainMisses = openingMissBank(before.depth ?? 0)[0]!.misses;
        const want = { peeks: 1 + kit.shape.peeks, bombs: 1 + kit.shape.bombs, misses: plainMisses + kit.shape.misses, gold: kit.shape.gold };
        const held = { peeks: before.peekCharges, bombs: before.bombCharges, misses: missesLeft(before), gold: before.gold ?? 0 };
        const relicHeld = kit.shape.relic === null || (before.relics ?? []).includes(kit.shape.relic);
        return held.peeks === want.peeks && held.bombs === want.bombs && held.misses === want.misses && held.gold === want.gold && relicHeld
            ? null
            : `${kit.id} started with ${JSON.stringify(held)} and relics ${(before.relics ?? []).join('/') || 'none'}; the kit says ${JSON.stringify(want)} and ${kit.shape.relic ?? 'no relic'}`;
    }
};
