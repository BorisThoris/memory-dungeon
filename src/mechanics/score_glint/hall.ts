import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';

/** Score Glint Findable's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'score-glint',
        title: 'The score glint',
        mechanic: 'A glint pair pays 25 on top of its match.',
        graphMechanicIds: ['findable.score_glint'],
        tryThis: 'Match the glint pair, then a plain one, and compare what each paid.',
        build: () =>
            room(['a:e b:t', 'c:m a:e', 'b:t c:m'], {
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, findableKind: 'score_glint' as const } : t))
            }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the glint pays its 25',
                expect: (r, before) => (r.stats.totalScore - before.stats.totalScore >= 25 && r.findablesClaimedThisFloor === 1 ? null : `paid ${r.stats.totalScore - before.stats.totalScore}, claimed ${r.findablesClaimedThisFloor}`)
            }
        ]
    }
];
