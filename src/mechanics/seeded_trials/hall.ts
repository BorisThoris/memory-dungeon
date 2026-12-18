import type { RunState } from '../../shared/contracts';
import { GAME_RULES_VERSION } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';
import { createDefaultSaveData } from '../../shared/save-data';
import { recordDescent } from '../../shared/descent-record';
import { createRunFromShareKey } from '../../shared/run-from-share-key';
import { dailyDayOf, isCountedWeeklyRun, recordDailyAttemptEnd, recordDailyAttemptStart, trialLeaderboardName, weeklyShareKey } from '../../shared/daily-seed';
import { runFelledWarden } from '../../shared/descent-record';

const WEEK = '2026W52';
const PAIRS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'] as const;

/** What the week's share key deals, against what the trial says it plays: the Seer's Satchel, the Pin vow, Depth 3. */
const weekDealsItsSet = (): string | null => {
    const dealt = createRunFromShareKey(weeklyShareKey(WEEK, GAME_RULES_VERSION), 0);
    return dealt.startingKit === 'seer' && dealt.activeContract?.maxPinsTotalRun === 10 && dealt.depth === 3
        ? null
        : `the week's key dealt kit ${String(dealt.startingKit)}, pins ${String(dealt.activeContract?.maxPinsTotalRun)}, Depth ${String(dealt.depth)}`;
};

/** The week's counted attempt ended as this run did, on a fresh profile: what the record and the ladder keep. */
const weekKept = (r: RunState): string | null => {
    const started = recordDailyAttemptStart(createDefaultSaveData(), WEEK, GAME_RULES_VERSION);
    const ended = recordDailyAttemptEnd(started, WEEK, { score: 100, floor: 40, assisted: false, wardenFelled: runFelledWarden(r) });
    const week = dailyDayOf(ended, WEEK);
    if (!week?.ended || week.wardenFelled !== true) return `the week's entry ${JSON.stringify(week)}`;
    if (ended.playerStats?.dailySeed) return 'the week was written to the daily record';
    // The trial set Depth 3; a fresh profile's ladder opens one rung, never four.
    const ladder = recordDescent(createDefaultSaveData(), r).playerStats?.descent?.bestDepth;
    if (ladder !== 1) return `a fresh profile's ladder opened to Depth ${String(ladder)}`;
    const board = trialLeaderboardName(WEEK, GAME_RULES_VERSION);
    return board === `WEEKLY_${WEEK}_R${GAME_RULES_VERSION}_K0PD3` ? null : `the week's board is ${board}`;
};

/**
 * The weekly trial's room (`daily-seed.ts`, `trial-modifiers.ts`): the Warden's floor of 2026-W52's trial, the Seer's Satchel
 * under the Pin vow at Depth 3, behind the wild door where the Warden falls only to a Hold released at twelve pairs (the
 * `warden-felled` room's board). The week's key deals exactly that set; the release fells the Warden, the counted attempt
 * writes the week (not the day), the board is named for the week and its set, and a fresh profile's ladder opens one rung.
 */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'seeded-trials',
        title: 'Weekly trial: the Warden of 2026-W52 (Seer, Pin vow, Depth 3)',
        mechanic: 'A week deals one seed with a fixed set of modifiers; its first attempt counts for the week, on the week’s own board.',
        graphMechanicIds: ['progression.seeded_trials', 'hazard.warden'],
        tryThis: 'Hold, match twelve pairs and release: the Warden falls, and the week’s counted descent is written with the Warden felled.',
        build: () =>
            room(['a:e b:t c:m d:b e:e f:t g:m', 'h:b i:e j:t k:m l:b m:e m:e', 'l:b k:m j:t i:e h:b g:m f:t', 'e:e d:b c:m b:t a:e'], {
                level: 60,
                misses: 6,
                streak: 6,
                board: { floorArchetypeId: 'warden_hall', floorTag: 'boss' },
                run: {
                    realmSeverity: 'wild',
                    holdLinks: 6,
                    depth: 3,
                    startingKit: 'seer',
                    activeContract: { maxMismatches: null, maxPinsTotalRun: 10, noShuffle: false },
                    dailySeed: { dateKey: WEEK, counted: true }
                }
            }),
        script: [
            {
                step: { do: 'hold' },
                says: 'the week’s key deals the set this run plays, and this is the week’s counted attempt',
                expect: (r) => weekDealsItsSet() ?? (isCountedWeeklyRun(r) ? null : 'not the week’s counted attempt')
            },
            ...PAIRS.map((pairKey) => ({
                step: { do: 'match' as const, pairKey },
                says: `hold the ${pairKey} pair`,
                expect: (r: RunState) => statusIs('playing')(r)
            })),
            {
                step: { do: 'release' },
                says: 'the release fells the Warden: the week keeps the descent with the Warden felled, on the week’s own board',
                expect: (r) => (r.wardenOutcome === 'cleared' ? weekKept(r) : `outcome ${String(r.wardenOutcome)}`)
            }
        ]
    }
];
