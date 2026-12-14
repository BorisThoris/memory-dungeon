import type { RelicId, RunState } from '../../shared/contracts';
import type { SoakCheck } from '../../shared/run-soak';
import { runChainTier } from '../../shared/chain-tier-rules';
import { anvilOnBeat, chainRungIndex, type ForgeRelicId, forgeTurned, quenchTongsPairs } from '../../shared/relic-pool-forge';

/**
 * What every forge relic's strike must be (rules 127, `relic-pool-forge.ts`): it answers a resolved match on its own beat
 * (`onBeat`, given the run the turn began on and the run after it, returning the most strikes the beat allows or a reason)
 * and nothing else, and each strike takes one pair both of whose cards lay face down as the turn began and neither of which
 * had been turned on the floor since its study; both are gone after it. Shared by the three forge blocks' soak files.
 */
export const forgeStrikeCheck = (id: ForgeRelicId & RelicId, name: string, onBeat: (before: RunState, run: RunState) => number | string): SoakCheck => (before, run, action) => {
    const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
    const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === id);
    if (fired.length === 0 || !before?.board || !run.board) return null;
    if (action !== 'resolve') return `the ${name} struck on a ${action}`;
    const beat = onBeat(before, run);
    if (typeof beat === 'string') return `the ${name} struck ${beat}`;
    if (fired.length > beat) return `the ${name} struck ${fired.length} times in one turn, its beat allows ${beat}`;
    const turned = forgeTurned(before, id);
    for (const entry of fired) {
        const ids = entry.tileIds ?? [];
        if (ids.length !== 2) return `the ${name} took ${ids.length} cards`;
        const cards = ids.map((tileId) => before.board!.tiles.find((tile) => tile.id === tileId));
        if (cards.some((card) => !card || card.state !== 'hidden')) return `the ${name} took ${ids.join(',')}, not both face down`;
        if (ids.some((tileId) => turned.includes(tileId))) return `the ${name} took ${ids.join(',')}, turned since the study`;
        // One pair as the strike found it: on an Element-pairs floor the match itself re-keys the leftover halves into a pair.
        const keys = ids.map((tileId, index) => run.board!.tiles.find((tile) => tile.id === tileId)?.pairKey ?? cards[index]!.pairKey);
        if (keys[0] !== keys[1]) return `the ${name} took ${ids.join(',')}, not one pair`;
        if (ids.some((tileId) => { const left = run.board!.tiles.find((tile) => tile.id === tileId); return left != null && left.state !== 'removed'; })) return `the ${name} left a card of ${ids.join(',')} on the board`;
    }
    return null;
};

/** The Flint's beat: the match's pop took no pair (the chain's broken-pair count did not grow). */
export const flintBeat = (before: RunState, run: RunState): number | string =>
    (run.chunkPairsThisChain ?? 0) > (before.chunkPairsThisChain ?? 0) ? 'for a match whose pop took a pair' : 1;

/** The Anvil's beat: the chain after the match stands on a multiple of its beat. */
export const anvilBeat = (_before: RunState, run: RunState): number | string => (anvilOnBeat(run.stats.currentStreak) ? 1 : `on chain link ${run.stats.currentStreak}`);

/** The Quench Tongs' beat: the match lifted the chain a rung, one strike more than the rung's place. */
export const quenchTongsBeat = (before: RunState, run: RunState): number | string => {
    const board = before.board ?? null;
    const from = runChainTier(before);
    const to = runChainTier({ ...run, board });
    const pairs = quenchTongsPairs(from, to);
    return pairs > 0 ? pairs : `for a match that left the chain on ${to} (rung ${chainRungIndex(to)}, from ${from})`;
};

/** The Flint's whole-run soak invariants (rules 127, `relic-pool-forge.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a Flint strike answers a match whose pop took no pair and takes one face-down pair not turned since the study': forgeStrikeCheck('flint', 'Flint', flintBeat)
};
