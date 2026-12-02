import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { realmRun, room } from '../../shared/test-hall-kit';
import { BLUEPRINT_ORDER } from '../../shared/boss-reward-rules';

/** Boss rewards by the door's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'boss-doors',
        title: 'Doors before the boss',
        mechanic: 'The clear before an act boss offers three doors again - calm, wild, raging - and the one you take is how hard the boss fights and what it gives.',
        graphMechanicIds: ['progression.boss_reward'],
        tryThis: 'Clear floor 23: three doors, each naming the boss reward behind it, and no realm picked for you.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 23, run: realmRun('storm', 'calm') }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear before the boss offers three doors, one of each severity',
                expect: (r) => {
                    const doors = r.realmDoors ?? [];
                    if (r.status !== 'levelComplete') return `status ${r.status}`;
                    if (doors.length !== 3 || new Set(doors.map((door) => door.severity)).size !== 3) return `doors ${doors.map((door) => door.severity).join(',')}`;
                    return r.nextRealm ? 'a realm was picked for the player' : null;
                }
            }
        ]
    },
    {
        id: 'boss-raging-blueprint',
        title: 'A raging boss drops a blueprint',
        mechanic: 'An act boss met behind the raging door drops the next blueprint, in order, whichever boss it is.',
        graphMechanicIds: ['progression.boss_reward'],
        tryThis: 'Clear the Deep\u2019s boss on raging with no blueprints yet: it drops the first, the Lantern of Recall.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 40, board: { floorTag: 'boss' }, run: { ...realmRun('storm', 'raging'), blueprints: [] } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the boss drops the first blueprint',
                expect: (r) => (r.blueprints?.length === 1 && r.blueprints[0] === BLUEPRINT_ORDER[0] && r.lastBossReward?.kind === 'blueprint' ? null : `blueprints ${String(r.blueprints)}`)
            }
        ]
    }
];
