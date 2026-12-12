import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { LOOM_RETIED_FROM } from '../../shared/relic-pool-loom';

/** A row with the a pair at its two ends; the b pair one above the other in the first column. */
const CHAIN_FLOOR = ['a:e c:t d:m e:b f:t a:e', 'b:m g:b h:e i:t j:b k:e', 'b:m c:t d:m e:b f:t g:b', 'h:e i:t j:b k:e l:m l:m'];

/** The Chain on this step: null when exactly `ids` were lit by it (and the board told), or nothing at all when `ids` is empty. */
const chainShown = (ids: readonly string[]) => (run: RunState, before: RunState): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'surveyors_chain');
    const lit = [...(run.lanternLitTileIds ?? [])].filter((id) => !(before.lanternLitTileIds ?? []).includes(id)).sort();
    const seen = `lit ${lit.join(',') || 'none'}, triggers ${JSON.stringify(fired)}`;
    if (ids.length === 0) return fired.length === 0 ? null : seen;
    return fired.length === 1 && fired[0]!.effect === 'light' && JSON.stringify(lit) === JSON.stringify([...ids].sort()) ? null : seen;
};

/** The Surveyor's Chain's room in the test hall (rules 125, `relic-pool-loom.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'surveyors-chain',
        title: 'Surveyor’s Chain: a match lights the unturned cards in its lines',
        mechanic: `From rules ${LOOM_RETIED_FROM}, while the Surveyor’s Chain is held, every match lights the nearest face-down card in its cards’ rows and columns that no one has turned since the study, until the next flip. A card turned on the floor is passed over.`,
        graphMechanicIds: ['inventory.surveyors_chain'],
        tryThis: 'You hold the Surveyor’s Chain. Take the A pair at the two ends of the top row: the nearest unturned card in its lines, the C beside it, lights. Then turn the G and the C beside the B pair (a miss), and take the B pair: the two cards beside it were turned, so the Chain passes them over and lights the H below it.',
        build: () => room(CHAIN_FLOOR, { misses: 4, run: { relics: ['surveyors_chain'], runRulesVersion: LOOM_RETIED_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'a match: the nearest face-down card in its row and columns lights', expect: chainShown(['c-1']) },
            { step: { do: 'turn', a: 'g-1', b: 'c-2' }, says: 'a miss turns the two cards beside the B pair, and the Chain is still', expect: chainShown([]) },
            { step: { do: 'turn', a: 'b-1', b: 'b-2' }, says: 'the B pair: the turned cards beside it are passed over, and the next unturned one, below it, lights', expect: chainShown(['h-2']) }
        ]
    }
];
