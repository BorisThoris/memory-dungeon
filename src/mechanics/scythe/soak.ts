import type { RelicId, RunState } from '../../shared/contracts';
import type { SoakCheck } from '../../shared/run-soak';
import { cellsInLine, gleanersBasketArmed, type HarvestRelicId, harvestTurned, SCYTHE_EVERY, scytheCount } from '../../shared/relic-pool-harvest';

/**
 * What every harvest relic's reap must be (rules 126, `relic-pool-harvest.ts`): it answers a resolved match on its own beat
 * (`onBeat`, read on the run the turn began on) and nothing else, once a turn, and takes one pair both of whose cards lay
 * face down as the turn began and neither of which had been turned on the floor since its study; both are gone after it.
 * Shared by the three harvest blocks' soak files.
 */
export const harvestReapCheck = (id: HarvestRelicId & RelicId, name: string, onBeat: (before: RunState) => string | null): SoakCheck => (before, run, action) => {
    const last = before?.relicTriggers?.at(-1)?.seq ?? 0;
    const fired = (run.relicTriggers ?? []).filter((entry) => entry.seq > last && entry.id === id);
    if (fired.length === 0 || !before?.board || !run.board) return null;
    if (action !== 'resolve') return `the ${name} reaped on a ${action}`;
    if (fired.length > 1) return `the ${name} reaped ${fired.length} times in one turn`;
    const beat = onBeat(before);
    if (beat) return `the ${name} reaped ${beat}`;
    const ids = fired[0]!.tileIds ?? [];
    if (ids.length !== 2) return `the ${name} took ${ids.length} cards`;
    const cards = ids.map((tileId) => before.board!.tiles.find((tile) => tile.id === tileId));
    if (cards.some((card) => !card || card.state !== 'hidden')) return `the ${name} took ${ids.join(',')}, not both face down`;
    const turned = harvestTurned(before, id);
    if (ids.some((tileId) => turned.includes(tileId))) return `the ${name} took ${ids.join(',')}, turned since the study`;
    // One pair as the reap found it: on an Element-pairs floor the match itself re-keys the leftover halves into a pair.
    const keys = ids.map((tileId, index) => run.board!.tiles.find((tile) => tile.id === tileId)?.pairKey ?? cards[index]!.pairKey);
    if (keys[0] !== keys[1]) return `the ${name} took ${ids.join(',')}, not one pair`;
    if (ids.some((tileId) => { const left = run.board!.tiles.find((tile) => tile.id === tileId); return left != null && left.state !== 'removed'; })) return `the ${name} left a card of ${ids.join(',')} on the board`;
    return null;
};

/** The cells of the two cards the turn turned, on the board the turn began on. */
const turnedCells = (before: RunState): number[] => (before.board?.flippedTileIds ?? []).map((tileId) => before.board!.tiles.findIndex((tile) => tile.id === tileId));

/** The Scythe's whole-run soak invariants (rules 126, `relic-pool-harvest.ts`). */
export const invariants: Record<string, SoakCheck> = {
    'a Scythe reap answers a match on its beat and takes one face-down pair not turned since the study': harvestReapCheck('scythe', 'Scythe', (before) =>
        (scytheCount(before) + 1) % SCYTHE_EVERY === 0 ? null : `on match ${scytheCount(before) + 1} of the floor`)
};

/** Re-exported for the Sickle's and the Basket's soak files. */
export const sickleBeat = (before: RunState): string | null => {
    const [a, b] = turnedCells(before);
    return a != null && b != null && cellsInLine(before.board!.columns, a, b) ? null : 'for a match not in line';
};
export const basketBeat = (before: RunState): string | null => (gleanersBasketArmed(before) ? null : 'for a match with a card turned since the study');
