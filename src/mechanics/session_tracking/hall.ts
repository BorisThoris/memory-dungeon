import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, withTrait } from '../../shared/test-hall-kit';

/** Session Stat Tracking's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'session-stats',
        title: 'Session stats',
        mechanic: 'The run counts matches, misses, tries, the best chain, trait cards and floors cleared.',
        graphMechanicIds: ['stats.session_tracking'],
        tryThis: 'Miss with the Echo card, match it and one more, then clear: watch each count move once.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { tiles: withTrait('a', 'echo') }),
        script: [
            {
                step: { do: 'miss', a: 'a-1', b: 'b-1' },
                says: 'one mismatch, one try, one Echo card missed',
                expect: (r) => (r.stats.mismatches === 1 && r.stats.tries === 1 && r.stats.tileTraitMismatches.echo === 1 ? null : `mismatches ${r.stats.mismatches}, tries ${r.stats.tries}, echo missed ${r.stats.tileTraitMismatches.echo}`)
            },
            { step: { do: 'match', pairKey: 'a' }, says: 'one match, one Echo pair matched', expect: (r) => (r.stats.matchesFound === 1 && r.stats.tileTraitMatches.echo === 1 ? null : `matches ${r.stats.matchesFound}, echo matched ${r.stats.tileTraitMatches.echo}`) },
            { step: { do: 'match', pairKey: 'c' }, says: 'two in a row is the best chain', expect: (r) => (r.stats.matchesFound === 2 && r.stats.bestStreak === 2 ? null : `matches ${r.stats.matchesFound}, best chain ${r.stats.bestStreak}`) },
            { step: { do: 'clear' }, says: 'one floor cleared, and the miss still counted', expect: (r, b) => (r.stats.levelsCleared === b.stats.levelsCleared + 1 && r.stats.mismatches === 1 ? null : `cleared ${r.stats.levelsCleared}, mismatches ${r.stats.mismatches}`) }
        ]
    }
];
