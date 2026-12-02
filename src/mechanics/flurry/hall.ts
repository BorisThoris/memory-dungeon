import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { finishable, room } from '../../shared/test-hall-kit';
import { FLURRY_FROM } from '../../shared/flurry-rules';
import { createNewRun } from '../../shared/game';

/** The Flurry's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'flurry-study',
        title: 'The Flurry: grab pairs while the faces are up',
        mechanic: 'From rules 99 the study of every plain floor past the Gate is a Flurry: two cards of a pair tapped while the faces are shown are claimed at once, through the floor’s own turn; two that are not a pair end the study, with no miss. It stops when half the floor’s pairs are gone.',
        graphMechanicIds: ['board.flurry'],
        tryThis: 'While the faces are up, tap both cards of one picture: they are yours, the study goes on. Then tap two different pictures: the faces go down, no miss, and the floor is memory again.',
        build: () =>
            room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], {
                level: 14,
                misses: 4,
                run: { runRulesVersion: FLURRY_FROM, status: 'memorize', timerState: { ...createNewRun(0).timerState, memorizeRemainingMs: 20000 } }
            }),
        script: [
            {
                step: { do: 'flurry', a: 'a-1', b: 'a-2' },
                says: 'both cards of a pair, tapped in the study, are claimed at once: matched, no miss, the study still running',
                expect: (r, b) =>
                    r.status === 'memorize' && r.stats.mismatches === b.stats.mismatches && r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state === 'matched') && (r.flurryGrabsThisFloor ?? 0) === 1
                        ? null
                        : `status ${r.status}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, a ${r.board!.tiles.filter((t) => t.pairKey === 'a').map((t) => t.state).join('/')}, grabs ${r.flurryGrabsThisFloor ?? 0}`
            },
            {
                step: { do: 'flurry', a: 'b-1', b: 'c-1' },
                says: 'two that are not a pair end the study: both go back down, and no miss is charged',
                expect: (r, b) =>
                    r.status === 'playing' && r.stats.mismatches === b.stats.mismatches && r.board!.flippedTileIds.length === 0 && r.board!.tiles.filter((t) => t.state === 'hidden').length === b.board!.tiles.filter((t) => t.state === 'hidden').length && finishable(r) === null
                        ? null
                        : `status ${r.status}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, hidden ${b.board!.tiles.filter((t) => t.state === 'hidden').length} -> ${r.board!.tiles.filter((t) => t.state === 'hidden').length}`
            }
        ]
    }
];
