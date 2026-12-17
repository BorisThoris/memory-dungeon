import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';
import { createDefaultSaveData } from '../../shared/save-data';
import { kitMarkFromRun, recordKitMark } from '../../shared/kit-marks-rules';

/** The mark the run has earned, in words for a failing line. */
const markOf = (r: RunState): string => JSON.stringify(kitMarkFromRun(r));

/**
 * Kit marks' room in the test hall (`kit-marks-rules.ts`): the Warden's floor of a Seer's Satchel run at Depth 4, behind the
 * wild door, where it falls only to a Hold released at twelve pairs (the `warden-felled` room's board). Before the release
 * the run has earned no mark; the release fells the Warden, and the run then holds the Seer's mark at Depth 4, which a
 * profile keeps, raising no other start's.
 */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'kit-marks',
        title: 'Kit marks: the Warden falls to the Seer at Depth 4',
        mechanic: 'Felling the Warden marks the start the run made at the run’s Depth: the Seer’s Satchel here, at Depth 4. A mark only rises.',
        graphMechanicIds: ['progression.kit_marks', 'hazard.warden'],
        tryThis: 'Hold, match twelve pairs and release: the Warden falls, and the Seer’s Satchel is marked at Depth 4 on the setup sheet.',
        build: () =>
            room(['a:e b:t c:m d:b e:e f:t g:m', 'h:b i:e j:t k:m l:b m:e m:e', 'l:b k:m j:t i:e h:b g:m f:t', 'e:e d:b c:m b:t a:e'], {
                level: 60,
                misses: 6,
                streak: 6,
                board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' },
                run: { realmSeverity: 'wild', holdLinks: 6, depth: 4, startingKit: 'seer' }
            }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold holds; the Warden stands, and no mark is earned yet', expect: (r) => (r.holding && kitMarkFromRun(r) === null ? null : `holding ${String(r.holding)}, mark ${markOf(r)}`) },
            ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map((pairKey) => ({
                step: { do: 'match' as const, pairKey },
                says: `hold the ${pairKey} pair`,
                expect: (r: RunState) => statusIs('playing')(r) ?? (kitMarkFromRun(r) === null ? null : `a mark before the Warden fell: ${markOf(r)}`)
            })),
            {
                step: { do: 'release' },
                says: 'the release fells the Warden: the Seer’s Satchel is marked at Depth 4, and a profile keeps it',
                expect: (r) => {
                    const mark = kitMarkFromRun(r);
                    if (r.wardenOutcome !== 'cleared' || mark?.start !== 'seer' || mark.depth !== 4) return `outcome ${String(r.wardenOutcome)}, mark ${markOf(r)}`;
                    const kept = recordKitMark(recordKitMark(createDefaultSaveData(), r), { ...r, depth: 2 }).playerStats?.kitMarks;
                    return JSON.stringify(kept) === JSON.stringify({ seer: 4 }) ? null : `the profile kept ${JSON.stringify(kept)}`;
                }
            }
        ]
    }
];
