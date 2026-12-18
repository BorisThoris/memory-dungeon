import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';
import { createDefaultSaveData } from '../../shared/save-data';
import { challengeCompletedBy, isChallengeCompleted, recordChallengeCompleted } from '../../shared/authored-challenges';
import { getOwnedCosmeticIds } from '../../shared/cosmetics';

const PAIRS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'] as const;

/** The profile after this run: Every Vow completed and its title owned; the same run unrecorded completes nothing. */
const kept = (r: RunState): string | null => {
    const save = recordChallengeCompleted(createDefaultSaveData(), r);
    if (!isChallengeCompleted(save, 'every_vow')) return `completed ${JSON.stringify(save.playerStats?.challengesCompleted)}`;
    if (!getOwnedCosmeticIds(save).includes('title_vowbound')) return 'the Vowbound title is not owned';
    if (challengeCompletedBy({ ...r, practiceMode: true }) !== null) return 'an unrecorded run completed the challenge';
    return null;
};

/**
 * The authored challenges' room (`authored-challenges.ts`): the Warden's floor of Every Vow - Wild, the Scholar vow and the Pin
 * vow - behind the wild door, where the Warden falls only to a Hold released at twelve pairs. Before the release the challenge
 * is open; the release fells the Warden, which completes it, and a profile keeps it and owns its title.
 */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'authored-challenges',
        title: 'Challenges: the Warden falls under Every Vow',
        mechanic: 'An authored challenge is completed by felling the Warden under its setup; the profile keeps the mark and any title it names.',
        graphMechanicIds: ['progression.authored_challenges', 'hazard.warden'],
        tryThis: 'Hold, match twelve pairs and release: the Warden falls, and Every Vow is marked completed in the Challenges list.',
        build: () =>
            room(['a:e b:t c:m d:b e:e f:t g:m', 'h:b i:e j:t k:m l:b m:e m:e', 'l:b k:m j:t i:e h:b g:m f:t', 'e:e d:b c:m b:t a:e'], {
                level: 60,
                misses: 6,
                streak: 6,
                board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' },
                run: {
                    realmSeverity: 'wild',
                    holdLinks: 6,
                    wildMenuRun: true,
                    activeContract: { maxMismatches: null, maxPinsTotalRun: 10, noShuffle: true },
                    challengeId: 'every_vow'
                }
            }),
        script: [
            {
                step: { do: 'hold' },
                says: 'the Hold holds; the Warden stands, and the challenge is not yet completed',
                expect: (r) => (r.holding && challengeCompletedBy(r) === null ? null : `holding ${String(r.holding)}, completed ${String(challengeCompletedBy(r)?.id)}`)
            },
            ...PAIRS.map((pairKey) => ({
                step: { do: 'match' as const, pairKey },
                says: `hold the ${pairKey} pair`,
                expect: (r: RunState) => statusIs('playing')(r) ?? (challengeCompletedBy(r) === null ? null : 'completed before the Warden fell')
            })),
            {
                step: { do: 'release' },
                says: 'the release fells the Warden: Every Vow is completed, and the profile owns the Vowbound title',
                expect: (r) => (r.wardenOutcome === 'cleared' && challengeCompletedBy(r)?.id === 'every_vow' ? kept(r) : `outcome ${String(r.wardenOutcome)}`)
            }
        ]
    }
];
