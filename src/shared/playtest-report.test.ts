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
