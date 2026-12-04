import { describe, expect, it } from 'vitest';
import {
    parseReportText,
    relicResolver,
    renderPlaytestTally,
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
