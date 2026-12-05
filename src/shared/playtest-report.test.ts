import { describe, expect, it } from 'vitest';
import type { PlaytestRunRecordPersisted, RunState, SaveData } from './contracts';
import { GAME_RULES_VERSION } from './contracts';
import { advanceToNextLevel, createNewRun } from './game-core';
import { buildPlaytestReport, buildPlaytestRunRecord } from './playtest-report';
import { appendPlaytestRun, normalizePlaytestRuns, PLAYTEST_RUN_LIMIT } from './playtest-run-log';
import { recordRelicTrigger } from './relic-trigger-log';
import { createDefaultSaveData, normalizeSaveData } from './save-data';

/** Two recorded runs, the first followed by another from the results screen 42 s later, the second not (yet). */
const T1 = Date.parse('2026-12-03T13:40:00.000Z');
const T2 = Date.parse('2026-12-03T14:05:30.000Z');

const FIXTURE_SAVE: Pick<SaveData, 'playerStats'> = {
    playerStats: {
        bestFloorNoPowers: 0,
        encorePairKeysLastRun: [],
        runsFinished: 2,
        replayRecord: {
            runsEnded: 2,
            replays: 1,
            replaysSameSession: 1,
            replaysWithinTenMinutes: 1,
            replaysFromResults: 1,
            recent: [
                { endedAtMs: T1, sessionId: 'boot-a', replay: { afterSeconds: 42, fromResults: true, sameSession: true } },
                { endedAtMs: T2, sessionId: 'boot-a', replay: null }
            ]
        },
        playtestRuns: [
            {
                endedAtMs: T1,
                rulesVersion: 116,
                floorsReached: 4,
                endReason: 'miss_budget',
                relics: [
                    { id: 'tallow_candle', rarity: 'uncommon' },
                    { id: 'second_wind', rarity: 'uncommon' }
                ],
                triggers: [
                    { floor: 3, id: 'tallow_candle', times: 2, amount: 4 },
                    { floor: 4, id: 'tallow_candle', times: 1, amount: 2 },
                    { floor: 4, id: 'second_wind', times: 1, amount: 1 }
                ]
            },
            { endedAtMs: T2, rulesVersion: 116, floorsReached: 2, endReason: 'quit', relics: [], triggers: [] }
        ]
    }
};

describe('the playtest report', () => {
    const report = buildPlaytestReport(FIXTURE_SAVE, { nowMs: Date.parse('2026-12-03T15:00:00.000Z') });

    it('carries the replay record totals (R13: N of M)', () => {
        expect(report.data.replay).toEqual({
            runsEnded: 2,
            runsStartedAgain: 1,
            sameSession: 1,
            withinTenMinutes: 1,
            fromResults: 1,
            medianSecondsToNextRun: 42
        });
        expect(report.text).toContain('R13 runs started again: 1 of 2');
    });

    it('gives each run its floor, end, relics with rarity, triggers by floor and what followed it', () => {
        expect(report.data.runsInReport).toBe(2);
        expect(report.data.runsFinished).toBe(2);
        const [first, second] = report.data.runs;
        expect(first).toMatchObject({ n: 1, endedAt: '2026-12-03T13:40:00.000Z', rulesVersion: 116, floorsReached: 4, endReason: 'miss_budget' });
        expect(first!.relics.map((relic) => [relic.id, relic.rarity])).toEqual([
            ['tallow_candle', 'uncommon'],
            ['second_wind', 'uncommon']
        ]);
        expect(first!.relics[0]!.name).toBe('Tallow Candle');
        expect(first!.triggers.map((row) => [row.floor, row.id, row.times])).toEqual([
            [3, 'tallow_candle', 2],
            [4, 'tallow_candle', 1],
            [4, 'second_wind', 1]
        ]);
        expect(first!.nextRun).toEqual({ startedAgain: true, afterSeconds: 42, fromResults: true, sameSession: true });
        expect(second!.nextRun).toEqual({ startedAgain: false, afterSeconds: null, fromResults: null, sameSession: null });
        expect(report.text).toContain('Run 1 - 2026-12-03 13:40 UTC - rules 116 - reached floor 4 - ran out of misses');
        expect(report.text).toContain('Relics held: Tallow Candle (uncommon)');
        expect(report.text).toContain('    F4: Tallow Candle x1, ');
        expect(report.text).toContain('Next run: started again after 42 s, from the results screen, same session');
        expect(report.text).toContain('Next run: no run started after it');
    });

    it('ends with the data as JSON that parses back to the same numbers', () => {
        const block = /```json\n([\s\S]*?)\n```/u.exec(report.text)?.[1];
        expect(block).toBeDefined();
        expect(JSON.parse(block!)).toEqual(report.data);
        expect(report.data.buildRulesVersion).toBe(GAME_RULES_VERSION);
    });

    it('carries nothing personal: no session id, seed or share key', () => {
        expect(report.text).not.toContain('boot-a');
        expect(report.text).not.toMatch(/seed|shareKey|installKey/iu);
    });

    it('says so when a profile has no recorded run, and reads an older save without the list', () => {
        const empty = buildPlaytestReport(createDefaultSaveData(), { nowMs: 0 });
        expect(empty.data.runs).toEqual([]);
        expect(empty.text).toContain('No recorded run yet');
    });
});

describe('the per-run record', () => {
    it('is built from the run as it ends: relics with rarity and the run’s trigger totals', () => {
        let run = { ...createNewRun(0, { runSeed: 17, gameMode: 'endless' }), relics: ['tallow_candle' as const], stopOfferRanks: { tallow_candle: 3 }, storePurchases: { tallow_candle: 3 } };
        run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 2, floor: 1 });
        run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 1, floor: 1 });
        run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 2, floor: 2 });
        const record = buildPlaytestRunRecord({ ...run, status: 'gameOver', runEndReason: 'miss_budget' }, T1);
        expect(record).toEqual({
            endedAtMs: T1,
            rulesVersion: run.runRulesVersion,
            floorsReached: run.stats.highestLevel,
            endReason: 'miss_budget',
            relics: [{ id: 'tallow_candle', rarity: 'rare' }],
            triggers: [
                { floor: 1, id: 'tallow_candle', times: 2, amount: 3 },
                { floor: 2, id: 'tallow_candle', times: 1, amount: 2 }
            ]
        });
    });

    it('keeps every floor’s triggers across the stairs (the floor read off the board, as the rules record it)', () => {
        let run: RunState = { ...createNewRun(0, { runSeed: 23, gameMode: 'endless' }), relics: ['tallow_candle'] };
        const floor1 = run.board!.level;
        run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 2 });
        run = advanceToNextLevel({ ...run, status: 'levelComplete' });
        const floor2 = run.board!.level;
        expect(floor2).toBeGreaterThan(floor1);
        run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 1 });
        // A suspended run is kept as JSON and read back whole (`suspendedRun.ts`): the totals ride along.
        run = JSON.parse(JSON.stringify(run)) as RunState;
        expect(buildPlaytestRunRecord(run, T1).triggers).toEqual([
            { floor: floor1, id: 'tallow_candle', times: 1, amount: 2 },
            { floor: floor2, id: 'tallow_candle', times: 1, amount: 1 }
        ]);
    });

    it('keeps the last thirty runs', () => {
        let list: PlaytestRunRecordPersisted[] = [];
        for (let i = 0; i < PLAYTEST_RUN_LIMIT + 4; i += 1) {
            list = appendPlaytestRun(list, { endedAtMs: i, rulesVersion: 116, floorsReached: 1, endReason: 'quit', relics: [], triggers: [] });
        }
        expect(list).toHaveLength(PLAYTEST_RUN_LIMIT);
        expect(list[0]!.endedAtMs).toBe(4);
    });
});

describe('the save migration for the per-run record', () => {
    it('reads a save from before the field as having no recorded run, and keeps the field out', () => {
        const old = normalizeSaveData({ ...createDefaultSaveData(), playerStats: { bestFloorNoPowers: 3, encorePairKeysLastRun: [] } });
        expect(old.playerStats?.playtestRuns).toBeUndefined();
        expect(old.playerStats?.bestFloorNoPowers).toBe(3);
    });

    it('round-trips a stored list and drops what it cannot read', () => {
        const saved = normalizeSaveData({
            ...createDefaultSaveData(),
            playerStats: {
                bestFloorNoPowers: 0,
                encorePairKeysLastRun: [],
                playtestRuns: [
                    ...FIXTURE_SAVE.playerStats!.playtestRuns!,
                    'junk',
                    { endedAtMs: -1, relics: [] },
                    {
                        endedAtMs: 5,
                        rulesVersion: '116',
                        floorsReached: 2.7,
                        endReason: 'Drop table <script>',
                        relics: [{ id: 'tallow_candle', rarity: 'legendary' }, { id: 'Not An Id' }, null],
                        triggers: [{ floor: 1, id: 'tallow_candle', times: 0 }, { floor: 2, id: 'tallow_candle', times: 1, amount: -3 }]
                    }
                ]
            }
        });
        const runs = saved.playerStats!.playtestRuns!;
        expect(runs.slice(0, 2)).toEqual(FIXTURE_SAVE.playerStats!.playtestRuns);
        expect(runs).toHaveLength(3);
        expect(runs[2]).toEqual({
            endedAtMs: 5,
            rulesVersion: 0,
            floorsReached: 2,
            endReason: 'unknown',
            relics: [{ id: 'tallow_candle', rarity: 'common' }],
            triggers: [{ floor: 2, id: 'tallow_candle', times: 1, amount: 0 }]
        });
        expect(normalizePlaytestRuns(JSON.parse(JSON.stringify(runs)))).toEqual(runs);
    });
});

describe('the self-guided playtest answers in the report (version 2)', () => {
    const run1 = FIXTURE_SAVE.playerStats!.playtestRuns![0]!;
    const ANSWERED: Pick<SaveData, 'playerStats'> = {
        playerStats: {
            ...FIXTURE_SAVE.playerStats!,
            playtestMode: { sinceMs: Date.parse('2026-12-03T13:00:00.000Z') },
            playtestPredictions: [
                { id: 'tallow_candle', said: 'lights cards after a `match`', floor: 3, atMs: 1 },
                { id: 'second_wind', said: '', floor: 3, atMs: 2, skipped: true }
            ],
            playtestRuns: [
                {
                    ...run1,
                    answers: {
                        floors: [
                            { floor: 3, named: ['tallow_candle'], none: false, said: 'the candle showed two' },
                            { floor: 4, named: [], none: true }
                        ],
                        ratings: [{ id: 'tallow_candle', fun: 4, power: 3 }],
                        builtAround: { id: 'tallow_candle', why: 'took risks on big floors' }
                    }
                },
                FIXTURE_SAVE.playerStats!.playtestRuns![1]!
            ]
        }
    };
    const report = buildPlaytestReport(ANSWERED, { nowMs: Date.parse('2026-12-03T15:00:00.000Z') });

    it('carries the mode, the predictions and each floor answer beside what fired on that floor', () => {
        expect(report.data.version).toBe(2);
        expect(report.data.playtestMode).toEqual({ sinceMs: Date.parse('2026-12-03T13:00:00.000Z') });
        expect(report.data.predictions).toEqual([
            { id: 'tallow_candle', name: 'Tallow Candle', said: "lights cards after a 'match'", floor: 3, skipped: false },
            { id: 'second_wind', name: 'Second Wind', said: '', floor: 3, skipped: true }
        ]);
        const [first, second] = report.data.runs;
        expect(first!.answers).toEqual({
            floors: [
                {
                    floor: 3,
                    named: [{ id: 'tallow_candle', name: 'Tallow Candle' }],
                    none: false,
                    said: 'the candle showed two',
                    fired: [{ id: 'tallow_candle', name: 'Tallow Candle', times: 2 }]
                },
                {
                    floor: 4,
                    named: [],
                    none: true,
                    said: '',
                    fired: [
                        { id: 'tallow_candle', name: 'Tallow Candle', times: 1 },
                        { id: 'second_wind', name: 'Second Wind', times: 1 }
                    ]
                }
            ],
            ratings: [{ id: 'tallow_candle', name: 'Tallow Candle', fun: 4, power: 3 }],
            builtAround: { id: 'tallow_candle', name: 'Tallow Candle', why: 'took risks on big floors' }
        });
        expect(second!.answers).toBeNull();
    });

    it('reads as sections a person can score', () => {
        expect(report.text).toContain('Self-guided playtest on since 2026-12-03 13:00 UTC.');
        expect(report.text).toContain('R4 predictions (score each right / half / wrong):');
        expect(report.text).toContain(`  Tallow Candle (stop on floor 3): "lights cards after a 'match'"`);
        expect(report.text).toContain('  Second Wind (stop on floor 3): skipped');
        expect(report.text).toContain('    F3: said Tallow Candle ("the candle showed two") | fired Tallow Candle x2');
        expect(report.text).toContain('    F4: said none | fired Tallow Candle x1, Second Wind x1');
        expect(report.text).toContain('  R8 ratings: Tallow Candle fun 4 power 3');
        expect(report.text).toContain('  Built around: Tallow Candle - "took risks on big floors"');
    });

    it('keeps a tester’s backticks from closing the data block early', () => {
        const block = /```json\n([\s\S]*?)\n```/u.exec(report.text)?.[1];
        expect(JSON.parse(block!)).toEqual(report.data);
    });

    it('reads a profile outside the playtest as off, with no predictions and no answers', () => {
        const plain = buildPlaytestReport(FIXTURE_SAVE, { nowMs: 0 });
        expect(plain.data.playtestMode).toBeNull();
        expect(plain.data.predictions).toEqual([]);
        expect(plain.data.runs.every((run) => run.answers === null)).toBe(true);
        expect(plain.text).not.toContain('R4 predictions');
        expect(plain.text).not.toContain('R6 answers');
    });

    it('the record copies the run’s floor answers as it ends, and a run without them gets no answers', () => {
        const run: RunState = { ...createNewRun(0, { runSeed: 31, gameMode: 'endless' }), relics: ['tallow_candle'] };
        expect('answers' in buildPlaytestRunRecord(run, T1)).toBe(false);
        // Across the stairs and a suspend (`suspendedRun.ts` keeps the run as JSON), the answers ride along.
        let answered: RunState = { ...run, playtestFloorAnswers: [{ floor: 1, named: ['tallow_candle'], none: false }] };
        answered = advanceToNextLevel({ ...answered, status: 'levelComplete' });
        answered = JSON.parse(JSON.stringify(answered)) as RunState;
        expect(buildPlaytestRunRecord(answered, T1).answers).toEqual({ floors: [{ floor: 1, named: ['tallow_candle'], none: false }], ratings: [] });
    });

    it('a report copied mid-run carries the run in play and its floor answers, numbered after the recorded runs', () => {
        const base: RunState = { ...createNewRun(0, { runSeed: 32, gameMode: 'endless' }), relics: ['tallow_candle'] };
        const inPlay: RunState = { ...base, status: 'playing', playtestFloorAnswers: [{ floor: 1, named: ['tallow_candle'], none: false, said: 'it lit up' }] };
        const report = buildPlaytestReport(ANSWERED, { nowMs: T2 + 5, currentRun: inPlay });
        expect(report.data.unfinishedRun?.n).toBe(report.data.runs.length + 1);
        expect(report.data.unfinishedRun?.answers?.floors).toEqual([
            { floor: 1, named: [{ id: 'tallow_candle', name: 'Tallow Candle' }], none: false, said: 'it lit up', fired: [] }
        ]);
        expect(report.text).toContain(`Run ${report.data.runs.length + 1} - still in play`);
        expect(report.text).toContain('F1: said Tallow Candle ("it lit up")');
        // Recorded runs and R13 are untouched; R8 and ST-8 are not asked of a run in play.
        expect(report.data.runs).toEqual(buildPlaytestReport(ANSWERED, { nowMs: T2 + 5 }).data.runs);
        expect(report.text.split(/Run \d+ - still in play/u)[1]).not.toMatch(/R8 ratings|Built around/u);
        // An ended run is recorded already; a test-pace or shared-table run never is.
        for (const run of [{ ...inPlay, status: 'gameOver' as const }, { ...inPlay, descentPace: 'fast' as const }, null]) {
            expect(buildPlaytestReport(ANSWERED, { nowMs: T2 + 5, currentRun: run }).data.unfinishedRun).toBeNull();
        }
    });

    it('an earlier run keeps its answers when the next run is appended, and through the save', () => {
        const runs = appendPlaytestRun(ANSWERED.playerStats!.playtestRuns, {
            endedAtMs: T2 + 1,
            rulesVersion: 116,
            floorsReached: 1,
            endReason: 'quit',
            relics: [],
            triggers: []
        });
        expect(runs[0]!.answers).toEqual(ANSWERED.playerStats!.playtestRuns![0]!.answers);
        const saved = normalizeSaveData({ ...createDefaultSaveData(), playerStats: ANSWERED.playerStats });
        expect(saved.playerStats?.playtestRuns).toEqual(ANSWERED.playerStats!.playtestRuns);
        expect(saved.playerStats?.playtestMode).toEqual(ANSWERED.playerStats!.playtestMode);
        expect(saved.playerStats?.playtestPredictions).toEqual(ANSWERED.playerStats!.playtestPredictions);
        expect(normalizeSaveData(JSON.parse(JSON.stringify(saved))).playerStats).toEqual(saved.playerStats);
    });

    it('drops what it cannot read: a damaged flag, an unknown relic, a second prediction, a rating out of range', () => {
        const saved = normalizeSaveData({
            ...createDefaultSaveData(),
            playerStats: {
                bestFloorNoPowers: 0,
                encorePairKeysLastRun: [],
                playtestMode: { sinceMs: 'yesterday' },
                playtestPredictions: [
                    { id: 'tallow_candle', said: 'a', floor: 1, atMs: 1 },
                    { id: 'tallow_candle', said: 'b', floor: 2, atMs: 2 },
                    { id: 'made_up_relic', said: 'c', floor: 2, atMs: 3 },
                    'junk'
                ],
                playtestRuns: [
                    {
                        ...run1,
                        answersPending: 'yes',
                        answers: {
                            floors: [{ floor: 0 }, { floor: 2, named: ['tallow_candle', 7] }],
                            ratings: [
                                { id: 'tallow_candle', fun: 0, power: 9 },
                                { id: 'second_wind', fun: 0, power: 3 }
                            ],
                            runEndSkipped: 'no'
                        }
                    }
                ]
            }
        } as never);
        expect(saved.playerStats?.playtestMode).toBeUndefined();
        expect(saved.playerStats?.playtestPredictions).toEqual([{ id: 'tallow_candle', said: 'a', floor: 1, atMs: 1 }]);
        // A half out of range reads as not given; a rating with neither half is dropped; damaged marks read as absent.
        expect(saved.playerStats?.playtestRuns?.[0]?.answers).toEqual({
            floors: [{ floor: 2, named: ['tallow_candle'], none: false }],
            ratings: [{ id: 'second_wind', fun: null, power: 3 }]
        });
        expect('answersPending' in saved.playerStats!.playtestRuns![0]!).toBe(false);
    });

    it('tells questions never asked from skipped ones, prints half ratings and the text of a skipped prediction', () => {
        const run2 = FIXTURE_SAVE.playerStats!.playtestRuns![1]!;
        const save: Pick<SaveData, 'playerStats'> = {
            playerStats: {
                ...ANSWERED.playerStats!,
                playtestPredictions: [{ id: 'second_wind', said: 'heals `once`', floor: 3, atMs: 2, skipped: true }],
                playtestRuns: [
                    { ...run1, answers: { floors: [], ratings: [{ id: 'tallow_candle', fun: 4, power: null }, { id: 'second_wind', fun: null, power: 2 }] } },
                    { ...run2, answers: { floors: [{ floor: 2, named: [], none: true }], ratings: [], runEndSkipped: true } },
                    { ...run2, endedAtMs: run2.endedAtMs + 1, answersPending: true },
                    { ...run2, endedAtMs: run2.endedAtMs + 2 }
                ]
            }
        };
        const saved = normalizeSaveData({ ...createDefaultSaveData(), playerStats: save.playerStats });
        expect(saved.playerStats?.playtestRuns).toEqual(save.playerStats!.playtestRuns);
        const report = buildPlaytestReport(saved, { nowMs: Date.parse('2026-12-03T15:00:00.000Z') });
        expect(report.data.runs.map((run) => run.runEndQuestions)).toEqual(['answered', 'skipped', 'not_asked', null]);
        expect(report.data.runs[0]!.answers!.ratings).toEqual([
            { id: 'tallow_candle', name: 'Tallow Candle', fun: 4, power: null },
            { id: 'second_wind', name: 'Second Wind', fun: null, power: 2 }
        ]);
        expect(report.data.predictions).toEqual([{ id: 'second_wind', name: 'Second Wind', said: "heals 'once'", floor: 3, skipped: true }]);
        const sections = report.text.split(/\nRun \d+ - /u);
        expect(sections[1]).toContain('  R8 ratings: Tallow Candle fun 4, Second Wind power 2');
        expect(sections[2]).toContain('  R8 ratings: skipped');
        expect(sections[2]).toContain('  Built around: skipped');
        expect(sections[2]).toContain('    F2: said none');
        expect(sections[3]).toContain('  R8 ratings: not asked yet');
        expect(sections[3]).toContain('  Built around: not asked yet');
        expect(sections[4]).not.toMatch(/R8 ratings|Built around/u);
        expect(report.text).toContain(`  Second Wind (stop on floor 3): skipped ("heals 'once'")`);
    });
});
