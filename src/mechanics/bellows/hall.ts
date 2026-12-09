import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, room } from '../../shared/test-hall-kit';
import { KINDLING_POOL_FROM } from '../../shared/relic-pool-kindling';

/** A 4x4 floor of mixed elements, so the afterglow has face-down cards beside every match to light. */
const BELLOWS_FLOOR = ['a:e b:t c:m d:b', 'e:m f:b g:e h:t', 'b:t a:e d:b c:m', 'f:b e:m h:t g:e'];

/** The Bellows' light after a match: null when exactly `count` cards were lit and the Bellows said so. */
const bellowsLit = (run: RunState, before: RunState, count: number): string | null => {
    const fired = newTriggers(run, before).filter((entry) => entry.id === 'bellows');
    const lit = run.lanternLitTileIds ?? [];
    const ok = count === 0 ? fired.length === 0 && lit.length === 0 : fired.length === 1 && fired[0]!.effect === 'light' && fired[0]!.amount === count && lit.length === count;
    return ok ? null : `streak ${before.stats.currentStreak}, lit ${lit.join(',')}, triggers ${JSON.stringify(fired)}`;
};

/** The Bellows' room in the test hall (rules 119, `relic-pool-kindling.ts`). */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'bellows',
        title: 'Bellows: the combo’s perks a stage early',
        mechanic: 'From rules 119, while the Bellows is held, the combo’s heat perks count one stage hotter from Warm: a match at Warm lights a face-down card beside it, as Hot would. Cold stays cold.',
        graphMechanicIds: ['inventory.bellows', 'board.combo_heat_perks'],
        tryThis: 'You hold the Bellows with a combo of three (Warm). Take the two A cards: one card beside them lights, which Warm alone never shows. Miss on a B and a C to put the fire out, then take the D pair: nothing lights.',
        build: () => room(BELLOWS_FLOOR, { misses: 4, streak: 3, run: { relics: ['bellows'], runRulesVersion: KINDLING_POOL_FROM } }),
        script: [
            { step: { do: 'turn', a: 'a-1', b: 'a-2' }, says: 'a match at Warm lights one card beside it, as Hot would, and the board is told', expect: (r, b) => bellowsLit(r, b, 1) },
            { step: { do: 'turn', a: 'b-1', b: 'c-1' }, says: 'a miss puts the combo out', expect: (r) => (r.stats.currentStreak === 0 ? null : `streak ${r.stats.currentStreak}`) },
            { step: { do: 'turn', a: 'd-1', b: 'd-2' }, says: 'a match from cold lights nothing: the Bellows heats from Warm', expect: (r, b) => bellowsLit(r, b, 0) }
        ]
    }
];
