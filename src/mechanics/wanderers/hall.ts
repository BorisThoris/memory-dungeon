import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, finishable, noFootprints, room, wanderersStepped, wanderersStill } from '../../shared/test-hall-kit';
import { dealWanderers, WANDERER_STEP_EVERY_TURNS } from '../../shared/wanderer-rules';
import { gateOmensToldOn } from '../../shared/run-signature-rules';

/** Wanderers's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'gate-omen',
        title: 'The omen walks the Gate',
        mechanic: 'From rules 90 every run has an omen: a Wanderer pair or a mask on each Gate floor from 6 that can hold one, the deep family met early. The hall’s seed draws the Wanderer.',
        graphMechanicIds: ['board.wanderers'],
        seedPinned: 'The omen is drawn from the run seed: the hall seed draws the Wanderer, and another seed may draw the mask.',
        tryThis: 'Floor 6 of this run: one pair is a Wanderer, and the crown names the omen. Match a plain pair; the board keeps a way to finish.',
        build: () => {
            const run = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 6, misses: 4 });
            return { ...run, board: dealWanderers(run.board!, { runSeed: run.runSeed, rulesVersion: run.runRulesVersion }) };
        },
        script: [
            {
                step: { do: 'match', pairKey: 'h' },
                says: 'one Wanderer pair on floor 6, and the crown tells the omen',
                expect: (r) => {
                    const wanderers = new Set(r.board!.tiles.filter((t) => t.wanderer).map((t) => t.pairKey)).size;
                    return wanderers === 1 && gateOmensToldOn(r).join() === 'wanderer' && finishable(r) === null ? null : `wanderers ${wanderers}, told ${gateOmensToldOn(r).join()}`;
                }
            }
        ]
    },
    {
        id: 'wanderers-step',
        title: 'Wanderers step on turn three',
        mechanic: `From the Living Dungeon some pairs are Wanderers: every ${WANDERER_STEP_EVERY_TURNS}rd turn each one face down steps a cell into a face-down neighbour and leaves a footprint for one turn.`,
        graphMechanicIds: ['board.wanderers'],
        tryThis: 'Miss three times with the corner cards: on the third, both halves of the fire pair a step one cell and leave a footprint where they stood. Play one more turn and the footprints are gone.',
        build: () =>
            room(['b:t c:m d:b e:e', 'f:t a:e g:m h:b', 'b:t c:m a:e e:e', 'f:t d:b g:m h:b'], {
                level: 13,
                misses: 6,
                tiles: (tiles) => tiles.map((t) => (t.pairKey === 'a' ? { ...t, wanderer: true } : t))
            }),
        script: [
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'one turn: the Wanderers wait', expect: expectAll(wanderersStill(['a-1', 'a-2']), noFootprints) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'two turns: still waiting', expect: expectAll(wanderersStill(['a-1', 'a-2']), noFootprints) },
            {
                step: { do: 'miss', a: 'b-1', b: 'c-1' },
                says: 'the third turn: each Wanderer steps one cell and leaves a footprint',
                expect: expectAll(wanderersStepped(['a-1', 'a-2']), finishable)
            },
            { step: { do: 'match', pairKey: 'h' }, says: 'one turn later the footprints are gone', expect: expectAll(noFootprints, wanderersStill(['a-1', 'a-2']), finishable) }
        ]
    }
];
