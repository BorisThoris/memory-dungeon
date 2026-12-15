import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { FORGE_POOL_FROM } from '../../shared/relic-pool-forge';

/**
 * Twelve pairs on a checkerboard of grove and frost, so a match's pop takes nothing at the start of a floor. Six columns:
 * the F pair (cells 5, 6) and the L pair (17, 18) lie six steps apart, the widest on the board; F lies nearer the A cards.
 */
export const FORGE_FLOOR = ['a:m b:b c:m d:b e:m f:b', 'f:b e:m b:b a:m d:b c:m', 'g:m h:b i:m j:b k:m l:b', 'l:b k:m h:b g:m j:b i:m'];

const gone = (run: RunState, pairKey: string): boolean => (run.board?.tiles ?? []).filter((tile) => tile.pairKey === pairKey).every((tile) => tile.state === 'removed' || tile.state === 'matched');

/** A forge relic after a turn: null when it struck exactly the pairs `pairKeys` (none when empty), and the board was told. */
export const forgeStruck = (id: 'flint' | 'anvil' | 'quench_tongs', run: RunState, before: RunState, pairKeys: readonly string[]): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === id);
    if (pairKeys.length === 0) return fired.length === 0 ? null : `struck ${JSON.stringify(fired)}`;
    const keys = fired.map((entry) => (entry.tileIds ?? [])[0]?.replace(/-\d$/u, ''));
    return fired.length === pairKeys.length && fired.every((entry) => entry.effect === 'pop') && pairKeys.every((key, index) => keys[index] === key && gone(run, key))
        ? null
        : `triggers ${JSON.stringify(fired)}, wanted ${pairKeys.join(',')}`;
};

/** The Flint's room in the test hall (rules 127, `relic-pool-forge.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'flint',
        title: 'Flint: a match the pop leaves alone strikes the widest pair you have not turned',
        mechanic: 'From rules 127, while the Flint is held, a match whose pop takes no other pair takes the pair lying farthest apart of those neither of whose cards has been turned since the study off the board, with no turn and no score, up to three times a floor.',
        graphMechanicIds: ['inventory.flint', 'core.board_turn_resolution'],
        tryThis: 'You hold the Flint. Take the A pair: its pop takes nothing, so the Flint strikes the F pair, six steps apart and the nearer of the two widest. Take the B pair: it strikes the L pair, the other widest.',
        build: () => room(FORGE_FLOOR, { misses: 4, run: { relics: ['flint'], runRulesVersion: FORGE_POOL_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'the pop takes nothing: the Flint strikes the F pair, the widest pair not turned since the study, and the board is told', expect: (r, b) => forgeStruck('flint', r, b, ['f']) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'again the pop takes nothing: the Flint strikes the L pair', expect: (r, b) => forgeStruck('flint', r, b, ['l']) }
        ]
    }
];
