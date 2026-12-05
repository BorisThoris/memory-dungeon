import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    mergeSheets,
    parseReportText,
    readPlaytestFolder,
    relicResolver,
    renderPlaytestTally,
    reportHasAnswers,
    sheetFromReport,
    tallyPlaytest,
    type TallyPlayer,
    type TallyReport
} from '../../scripts/playtest-tally';
import type { PlaytestSheet } from '../../scripts/playtest-sheet';
import { buildPlaytestReport } from './playtest-report';

const replay = (runsEnded: number, runsStartedAgain: number): TallyReport['replay'] => ({
    runsEnded,
    runsStartedAgain,
    fromResults: runsStartedAgain,
    sameSession: runsStartedAgain,
    medianSecondsToNextRun: null
});

const TALLOW = { id: 'tallow_candle', name: 'Tallow Candle', rarity: 'uncommon' };
const WIND = { id: 'second_wind', name: 'Second Wind', rarity: 'uncommon' };

const report = (runs: TallyReport['runs'], replayRecord = replay(1, 0)): TallyReport => ({
    kind: 'memory-dungeon-playtest-report',
    buildRulesVersion: 116,
    replay: replayRecord,
    runs
});

const oneRun = (): TallyReport =>
    report([
        {
            n: 1,
            floorsReached: 4,
            relics: [TALLOW, WIND],
            triggers: [
                { floor: 3, id: 'tallow_candle', name: 'Tallow Candle', times: 2 },
                { floor: 3, id: 'second_wind', name: 'Second Wind', times: 1 }
            ]
        }
    ]);

const player = (id: string, sheet: Partial<PlaytestSheet> | null, rep: TallyReport | null = oneRun()): TallyPlayer => ({
    player: id,
    report: rep,
    sheet: sheet === null ? null : { player: id, ...sheet },
    problems: []
});

describe('playtest tally (ST-8)', () => {
    it('reads the json block of the report the game actually writes', () => {
        const { text } = buildPlaytestReport({ playerStats: undefined } as never, { nowMs: Date.UTC(2026, 11, 4) });
        const parsed = parseReportText(`Player P01\n\n${text}\n\nthanks`);
        expect(typeof parsed).toBe('object');
        expect((parsed as TallyReport).kind).toBe('memory-dungeon-playtest-report');
        expect(parseReportText('no block here')).toMatch(/no ```json block/u);
        expect(parseReportText('```json\n{"kind":"other"}\n```')).toMatch(/not a Memory Dungeon/u);
        expect(parseReportText('```json\n{oops\n```')).toMatch(/does not parse/u);
    });

    it("counts the floor answers of a run still in play for R6, and nothing else of it", () => {
        const report: TallyReport = {
            kind: 'memory-dungeon-playtest-report',
            version: 2,
            buildRulesVersion: 116,
            replay: { runsEnded: 0, runsStartedAgain: 0, fromResults: 0, sameSession: 0, medianSecondsToNextRun: null },
            runs: [],
            unfinishedRun: {
                n: 1,
                floorsReached: 4,
                relics: [{ id: 'tallow_candle', name: 'Tallow Candle', rarity: 'uncommon' }],
                triggers: [{ floor: 2, id: 'tallow_candle', name: 'Tallow Candle', times: 3 }],
                answers: { floors: [{ floor: 2, named: [{ id: 'tallow_candle', name: 'Tallow Candle' }], none: false, said: '' }], ratings: [], builtAround: null }
            }
        };
        expect(reportHasAnswers(report)).toBe(true);
        const tally = tallyPlaytest([{ player: 'P01', report, sheet: null, problems: [] }]);
        expect(tally.r6.noticed).toBe(1);
        expect(tally.r6.triggers).toBe(1);
        expect(tally.r13.meanFloorsReached).toBeNull();
    });

    it('reads a report whose fence a chat app dropped, or whose long lines a mail client wrapped', () => {
        const { text } = buildPlaytestReport({ playerStats: undefined } as never, { nowMs: Date.UTC(2026, 11, 4) });
        const unfenced = text.replace(/```json\s*/u, '').replace(/```/gu, '');
        expect((parseReportText(`Hi! here it is\n${unfenced}\nbye {not json}`) as TallyReport).kind).toBe('memory-dungeon-playtest-report');
        const block = /```json\s*([\s\S]*?)```/u.exec(text)![1];
        const wrapped = block.replace(/(.{60})(?=.)/gu, '$1\n');
        expect((parseReportText(`\`\`\`json\n${wrapped}\n\`\`\``) as TallyReport).kind).toBe('memory-dungeon-playtest-report');
        expect((parseReportText(wrapped) as TallyReport).kind).toBe('memory-dungeon-playtest-report');
        expect(parseReportText('{"kind":"memory-dungeon-playtest-report"')).toMatch(/no ```json block/u);
    });

    it('resolves a relic written by id or by its shown name, in any case', () => {
        const resolve = relicResolver([oneRun()]);
        expect(resolve('tallow_candle')).toBe('tallow_candle');
        expect(resolve('Tallow Candle')).toBe('tallow_candle');
        expect(resolve('tallow  candle')).toBe('tallow_candle');
        expect(resolve('Long Look')).toBe('long_look');
    });

    it('scores R6 against the triggers the report logged on that floor', () => {
        const tally = tallyPlaytest([
            player('P01', {
                r6: [
                    { run: 1, floor: 3, named: ['Tallow Candle', 'long_look'] },
                    { run: 9, floor: 1, named: [] }
                ]
            })
        ]);
        expect(tally.r6).toMatchObject({ noticed: 1, triggers: 2, falseAlarms: 1, met: false });
        expect(tally.r6.byRelic.find((row) => row.relic === 'second_wind')?.share).toBe(0);
        expect(tally.r6.unmatched).toEqual(['P01: run 9 is not in the report']);
    });

    it('scores R4 with half answers counting half', () => {
        const rows = (scores: ('right' | 'half' | 'wrong')[]) => scores.map((score) => ({ stop: 1, relic: 'tallow_candle', score }));
        const mixed = tallyPlaytest([player('P01', { r4: rows(['right', 'half', 'wrong']) })]);
        expect(mixed.r4).toMatchObject({ score: 1.5, of: 3, share: 0.5, met: false });
        expect(tallyPlaytest([player('P01', { r4: rows(['right', 'right', 'right', 'right']) })]).r4.met).toBe(true);
    });

    it('adds R13 across players from their reports', () => {
        const tally = tallyPlaytest([player('P01', {}, report(oneRun().runs, replay(3, 2))), player('P02', {}, report(oneRun().runs, replay(2, 0)))]);
        expect(tally.r13).toMatchObject({ startedAgain: 2, runsEnded: 5, share: 0.4, meanFloorsReached: 4 });
    });

    it("holds ST-8 to 8 of 12 naming a relic and the decision it changed", () => {
        const answers = (naming: number) =>
            Array.from({ length: 12 }, (_, index) =>
                player(`P${index + 1}`, { st8: index < naming ? { relic: 'Tallow Candle', decisionChanged: 'bought peeks' } : { relic: null } })
            );
        expect(tallyPlaytest(answers(8)).st8).toMatchObject({ named: 8, asked: 12, met: true });
        expect(tallyPlaytest(answers(7)).st8.met).toBe(false);
        const noReason = tallyPlaytest([player('P01', { st8: { relic: 'tallow_candle', why: ' ' } })]);
        expect(noReason.st8.named).toBe(0);
    });

    it('reads R8 as fun against power: only low on both is a candidate to cut', () => {
        const tally = tallyPlaytest([
            player('P01', { r8: [{ relic: 'tallow_candle', fun: 1, power: 2 }, { relic: 'second_wind', fun: 5, power: 1 }] }),
            player('P02', { r8: [{ relic: 'tallow_candle', fun: 2, power: 1 }] })
        ]);
        expect(tally.r8.find((row) => row.relic === 'tallow_candle')?.verdict).toBe('candidate to cut');
        expect(tally.r8.find((row) => row.relic === 'second_wind')?.verdict).toBe('rework upward');
    });

    it('marks a dry run and lists what is missing', () => {
        const players = [player('P01', { r4: [{ stop: 1, relic: 'tallow_candle', score: 'right' }] }), { ...player('P02', null), problems: ['no score sheet'] }];
        const markdown = renderPlaytestTally(tallyPlaytest(players), { title: 'test', dryRun: true });
        expect(markdown).toContain('DRY RUN');
        expect(markdown).toContain('| R4:');
        expect(markdown).toContain('To fix before trusting the numbers');
        expect(markdown).toContain('P02: no score sheet');
    });
});

describe('playtest tally from a self-guided report (version 2)', () => {
    /** A report as the game writes it with answers: the real builder, through its pasted text. */
    const selfGuided = (): TallyReport => {
        const T = Date.parse('2026-12-04T12:00:00.000Z');
        const { text } = buildPlaytestReport(
            {
                playerStats: {
                    bestFloorNoPowers: 0,
                    encorePairKeysLastRun: [],
                    playtestMode: { sinceMs: T - 60_000 },
                    playtestPredictions: [
                        { id: 'tallow_candle', said: 'lights cards after a match', floor: 3, atMs: 1 },
                        { id: 'long_look', said: 'see more', floor: 3, atMs: 2 },
                        { id: 'second_wind', said: '', floor: 3, atMs: 3, skipped: true }
                    ],
                    playtestRuns: [
                        {
                            endedAtMs: T,
                            rulesVersion: 116,
                            floorsReached: 4,
                            endReason: 'miss_budget',
                            relics: [
                                { id: 'tallow_candle', rarity: 'uncommon' },
                                { id: 'second_wind', rarity: 'uncommon' }
                            ],
                            triggers: [
                                { floor: 3, id: 'tallow_candle', times: 2, amount: 4 },
                                { floor: 3, id: 'second_wind', times: 1, amount: 1 }
                            ],
                            answers: {
                                floors: [{ floor: 3, named: ['tallow_candle'], none: false }],
                                ratings: [
                                    { id: 'tallow_candle', fun: 4, power: 4 },
                                    { id: 'second_wind', fun: 2, power: 2 }
                                ],
                                builtAround: { id: 'tallow_candle', why: 'bought peeks instead of misses' }
                            }
                        }
                    ]
                }
            },
            { nowMs: T }
        );
        return parseReportText(text) as TallyReport;
    };

    it('reads R6, R8 and ST-8 from the answers and lists R4 to score, counting none of it', () => {
        const tally = tallyPlaytest([player('P01', null, selfGuided())]);
        expect(tally.r6).toMatchObject({ noticed: 1, triggers: 2, falseAlarms: 0 });
        expect(tally.r8.map((row) => [row.relic, row.fun, row.power])).toEqual([
            ['second_wind', 2, 2],
            ['tallow_candle', 4, 4]
        ]);
        expect(tally.st8).toMatchObject({ named: 1, asked: 1 });
        expect(tally.r4).toMatchObject({ score: 0, of: 0, met: null });
        expect(tally.r4.toScore).toEqual([
            { player: 'P01', relic: 'tallow_candle', name: 'Tallow Candle', said: 'lights cards after a match' },
            { player: 'P01', relic: 'long_look', name: 'Long Look', said: 'see more' }
        ]);
        expect(tally.complete).toBe(1);
        const markdown = renderPlaytestTally(tally, { title: 'test', dryRun: false });
        expect(markdown).toContain('R4 predictions to score (2, not counted above)');
        expect(markdown).toContain('- P01, Long Look (long_look): "see more"');
        expect(markdown).not.toContain('To fix before trusting the numbers');
    });

    it('a sheet beside it scores R4 by relic and wins row for row', () => {
        const tally = tallyPlaytest([
            player(
                'P01',
                {
                    r4: [{ stop: 3, relic: 'Tallow Candle', score: 'right' }],
                    r6: [{ run: 1, floor: 3, named: ['tallow_candle', 'second_wind'] }],
                    r8: [{ relic: 'second_wind', fun: 5, power: 1 }],
                    st8: { relic: null }
                },
                selfGuided()
            )
        ]);
        expect(tally.r4).toMatchObject({ score: 1, of: 1 });
        expect(tally.r4.toScore.map((row) => row.relic)).toEqual(['long_look']);
        expect(tally.r6).toMatchObject({ noticed: 2, triggers: 2 });
        expect(tally.r8.find((row) => row.relic === 'second_wind')).toMatchObject({ ratings: 1, fun: 5, power: 1 });
        expect(tally.r8.find((row) => row.relic === 'tallow_candle')).toMatchObject({ ratings: 1, fun: 4 });
        expect(tally.st8).toMatchObject({ named: 0, asked: 1 });
    });

    it('a half rating counts only the half given, never the missing half as 0', () => {
        const T = Date.parse('2026-12-04T12:00:00.000Z');
        const halfRated = (ratings: { id: 'tallow_candle' | 'second_wind'; fun: number | null; power: number | null }[], skipped = false): TallyReport =>
            parseReportText(
                buildPlaytestReport(
                    {
                        playerStats: {
                            bestFloorNoPowers: 0,
                            encorePairKeysLastRun: [],
                            playtestRuns: [
                                {
                                    endedAtMs: T,
                                    rulesVersion: 116,
                                    floorsReached: 4,
                                    endReason: 'quit',
                                    relics: [{ id: 'tallow_candle', rarity: 'uncommon' }],
                                    triggers: [],
                                    answers: { floors: [], ratings, ...(skipped ? { runEndSkipped: true as const } : {}) }
                                }
                            ]
                        }
                    },
                    { nowMs: T }
                ).text
            ) as TallyReport;
        const tally = tallyPlaytest([
            player('P01', null, halfRated([{ id: 'tallow_candle', fun: 4, power: null }])),
            player('P02', null, halfRated([{ id: 'tallow_candle', fun: null, power: 2 }, { id: 'second_wind', fun: 1, power: null }])),
            // A skip carries no rating and still tallies as a report with answers.
            player('P03', null, halfRated([], true))
        ]);
        expect(tally.r8).toEqual([
            { relic: 'second_wind', name: 'Second Wind', ratings: 1, fun: 1, power: null, verdict: 'fine' },
            { relic: 'tallow_candle', name: 'Tallow Candle', ratings: 1, fun: 4, power: 2, verdict: 'rework upward' }
        ]);
        expect(renderPlaytestTally(tally, { title: 'test', dryRun: false })).toContain('| Second Wind | 1 | 1.0 | - | fine |');
    });

    it('a report alone is incomplete only when it has no answers', () => {
        const dir = mkdtempSync(join(tmpdir(), 'playtest-tally-'));
        try {
            const v2 = buildPlaytestReport({ playerStats: { bestFloorNoPowers: 0, encorePairKeysLastRun: [], playtestPredictions: [{ id: 'tallow_candle', said: 'x', floor: 3, atMs: 1 }] } }, { nowMs: 0 });
            writeFileSync(join(dir, 'P01.report.txt'), v2.text);
            writeFileSync(join(dir, 'P02.report.txt'), buildPlaytestReport({ playerStats: undefined } as never, { nowMs: 0 }).text);
            const players = readPlaytestFolder(dir);
            expect(players.find((row) => row.player === 'P01')!.problems).toEqual([]);
            expect(players.find((row) => row.player === 'P02')!.problems).toEqual(['no score sheet']);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('still tallies a version-1 report, which has no answers fields', () => {
        const v1 = { ...oneRun(), version: 1 };
        expect(reportHasAnswers(v1)).toBe(false);
        const tally = tallyPlaytest([player('P01', { r6: [{ run: 1, floor: 3, named: ['tallow_candle'] }] }, v1)]);
        expect(tally.r6).toMatchObject({ noticed: 1, triggers: 2 });
        expect(tally.r4.toScore).toEqual([]);
    });

    it('builds the sheet from the latest run that names a relic and why for ST-8, skipping skipped predictions', () => {
        const report = selfGuided();
        const second = { ...report.runs[0]!, n: 2, answers: { floors: [], ratings: [], builtAround: { id: null, name: null, why: '' } } };
        const sheet = sheetFromReport('P01', { ...report, runs: [report.runs[0]!, second] });
        expect(sheet.st8).toEqual({ relic: 'tallow_candle', why: 'bought peeks instead of misses', decisionChanged: 'bought peeks instead of misses' });
        expect(sheet.r4!.map((row) => row.relic)).toEqual(['tallow_candle', 'long_look']);
        expect(mergeSheets(sheet, null, (written) => written)).toBe(sheet);
    });
});
