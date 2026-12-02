import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, isGone, isStanding, oddRoom, sandIs, statusIs } from '../../shared/test-hall-kit';

/** Hourglass pair's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'hourglass-runs-out',
        title: 'Hourglass: the sand runs out',
        mechanic: 'An Hourglass whose sand runs out loses its prize and nothing else: it is a pair like any other from then on.',
        graphMechanicIds: ['findable.hourglass_pair'],
        tryThis: 'Pair a has one turn of sand. Take a turn elsewhere: the mark is gone, and matching it pays what any pair pays.',
        build: () => oddRoom((t) => ({ ...t, hourglass: 1 })),
        script: [
            { step: { do: 'match', pairKey: 'h' }, says: 'the last of the sand goes with the turn, and the mark with it', expect: expectAll(sandIs('a', undefined), isStanding('a'), (r) => (r.lastHourglassEvent?.kind === 'spent' && r.hourglassesSpentThisFloor === 1 ? null : 'the hourglass did not report running out')) },
            { step: { do: 'match', pairKey: 'a' }, says: 'it matches as a plain pair: no prize, no penalty', expect: expectAll(isGone('a'), (r) => ((r.hourglassesCaughtThisRun ?? 0) === 0 ? null : 'a spent hourglass paid'), (r) => (r.lastHourglassEvent?.kind === 'spent' ? null : 'a second hourglass beat fired')) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    }
];
