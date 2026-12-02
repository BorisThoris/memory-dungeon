import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { CASH_IN_FLOOR, comboIs, expectAll, gone, isGone, isStanding, potIs, room, statusIs } from '../../shared/test-hall-kit';
import { COMBO_STRIKES_FROM } from '../../shared/combo-pay-rules';

/** Chain, Chunk and Fever's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'clean-pop',
        title: 'The Clean pop',
        mechanic: 'At Clean a match pops the one same-suit pair it is touching; below Clean it pops nothing.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Your chain is at two. Match a: it reaches Clean and pops b, which is touching it.',
        build: () => room(['a:e a:e b:e b:e c:e c:e d:e d:e t:t t:t s:t s:t'], { streak: 2 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'Clean pops b and nothing further', expect: expectAll(isGone('a'), isGone('b'), isStanding('c'), isStanding('d')) }
        ]
    },
    {
        id: 'fever-bridge',
        title: 'The Fever bridge',
        mechanic: 'At Fever a break crosses into the clump its cards were touching, up to four pairs.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Chain at Fever. Match a: the ember clump breaks and the fire bridges into tide.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e e:t f:t', 'd:t c:e e:t f:t'], { streak: 9 }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'b and c break, then the bridge takes tide up to the cap of four',
                expect: (run, before) => {
                    const took = (run.board?.matchedPairs ?? 0) - (before.board?.matchedPairs ?? 0) - 1;
                    if (!gone(run, 'b') || !gone(run, 'c')) return 'the ember clump did not break';
                    if (!['d', 'e', 'f'].some((key) => gone(run, key))) return 'the fire did not bridge into tide';
                    return took <= 5 ? null : `the break took ${took} pairs, past the cap`;
                }
            }
        ]
    },
    {
        id: 'cash-in',
        title: 'Cash in: the combo as push your luck (prototype)',
        mechanic: 'Behind ?combo2=1 only. A match banks what it would pay at x1; what the combo multiplier adds, and the gold a rung pays, wait in a pot under the combo. Bank pays the pot and halves the combo. A miss that breaks the combo loses the pot.',
        graphMechanicIds: ['board.chain_chunk_fever'],
        tryThis: 'Your combo stands at two. Match a: Clean, and the pot fills. Match b: it grows (the pop takes the tide and fire pairs). Bank: the pot pays and the combo halves to two. Match d, then miss on two moss cards: the new pot goes with the combo.',
        // Rules 107: the combo pays from 106, and the hall's own rules version predates it.
        build: () => room(CASH_IN_FLOOR, { level: 4, streak: 2, run: { comboCashIn: true, runRulesVersion: COMBO_STRIKES_FROM } }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the third link reaches Clean: what the multiplier adds goes into the pot, not the score', expect: expectAll(potIs((pot) => pot.score > 0 && pot.gold > 0), comboIs(3)) },
            { step: { do: 'match', pairKey: 'b' }, says: 'the fourth: the pot grows', expect: expectAll(potIs((pot) => pot.score > 60), comboIs(4)) },
            {
                step: { do: 'cashIn' },
                says: 'Bank: the pot pays into the score and the combo halves to two',
                expect: expectAll(potIs((pot) => pot.score === 0 && pot.gold === 0), comboIs(2), (r) => (r.lastComboCashIn && r.lastComboCashIn.score > 0 && r.lastComboCashIn.combo === 4 ? null : `last cash-in ${JSON.stringify(r.lastComboCashIn)}`))
            },
            { step: { do: 'match', pairKey: 'd' }, says: 'the third link again: a new pot', expect: expectAll(potIs((pot) => pot.score > 0), comboIs(3)) },
            {
                step: { do: 'miss', a: 'c-1', b: 'g-1' },
                says: 'the miss breaks the combo and takes the pot with it',
                expect: expectAll(potIs((pot) => pot.score === 0), comboIs(0), (r) => (r.comboPotsLost === 1 && (r.lastComboPotLoss?.score ?? 0) > 0 ? null : `pots lost ${r.comboPotsLost}`))
            },
            { step: { do: 'clear' }, says: 'the floor clears', expect: statusIs('levelComplete') }
        ]
    }
];
