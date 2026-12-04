import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DRY_RUN_NOTE, generatePlaytestDryRun } from '../../scripts/playtest-dry-run';
import type { PlaytestSheet } from '../../scripts/playtest-sheet';
import type { PlaytestReportData } from './playtest-report';

/** The playtest dry run (`yarn playtest:dry-run`): simulated testers' reports and sheets, as the tally reads them. */
const dirs: string[] = [];
const freshDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'playtest-dry-run-'));
    dirs.push(dir);
    return dir;
};
afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const parseReportJson = (text: string): PlaytestReportData => {
    const match = /```json\n([\s\S]*)\n```$/u.exec(text);
    expect(match, 'the report ends with its json block').not.toBeNull();
    return JSON.parse(match![1]!) as PlaytestReportData;
};

describe('playtest dry run', () => {
    const outDir = freshDir();
    const players = generatePlaytestDryRun({ players: 2, seed: 7, outDir });

    it('writes a report and a sheet per player, the report exactly the game text', () => {
        expect(readdirSync(outDir).sort()).toEqual(['P01.report.txt', 'P01.sheet.json', 'P02.report.txt', 'P02.sheet.json']);
        for (const entry of players) {
            const text = readFileSync(join(outDir, `${entry.player}.report.txt`), 'utf8');
            expect(text).toBe(entry.report.text);
            const data = parseReportJson(text);
            expect(data.kind).toBe('memory-dungeon-playtest-report');
            expect(data.runsInReport).toBeGreaterThanOrEqual(2);
            expect(data.runsInReport).toBeLessThanOrEqual(4);
            expect(data.replay.runsEnded).toBe(data.runsInReport);
            // Every run between two played runs was started again.
            expect(data.replay.runsStartedAgain).toBeGreaterThanOrEqual(data.runsInReport - 1);
            const sheet = JSON.parse(readFileSync(join(outDir, `${entry.player}.sheet.json`), 'utf8')) as PlaytestSheet;
            expect(sheet.notes).toBe(DRY_RUN_NOTE);
            expect(sheet.player).toBe(entry.player);
        }
    });

    it('holds relics and their triggers, and the sheet asks only about runs and floors in the report', () => {
        let relicsHeld = 0;
        let triggerRows = 0;
        for (const { report, sheet } of players) {
            const runs = report.data.runs;
            relicsHeld += runs.reduce((sum, run) => sum + run.relics.length, 0);
            triggerRows += runs.reduce((sum, run) => sum + run.triggers.length, 0);
            for (const run of runs) for (const relic of run.relics) expect(report.text).toContain(relic.name);
            for (const answer of sheet.r6 ?? []) {
                const run = runs.find((candidate) => candidate.n === answer.run);
                expect(run, `run ${answer.run}`).toBeDefined();
                expect(answer.floor).toBeGreaterThanOrEqual(1);
                expect(answer.floor).toBeLessThanOrEqual(Math.max(run!.floorsReached, ...run!.triggers.map((row) => row.floor)));
                // A relic sold at a stop still shows on the floors it fired before it went.
                const held = new Set([...run!.relics.map((relic) => relic.id), ...run!.triggers.map((row) => row.id)]);
                for (const named of answer.named) expect(held.has(named)).toBe(true);
            }
            for (const rating of sheet.r8 ?? []) {
                expect(rating.fun).toBeGreaterThanOrEqual(1);
                expect(rating.power).toBeLessThanOrEqual(5);
            }
        }
        expect(relicsHeld).toBeGreaterThan(0);
        expect(triggerRows).toBeGreaterThan(0);
    });

    it('is deterministic for a seed', () => {
        const again = freshDir();
        generatePlaytestDryRun({ players: 2, seed: 7, outDir: again });
        for (const name of readdirSync(outDir)) {
            expect(readFileSync(join(again, name), 'utf8')).toBe(readFileSync(join(outDir, name), 'utf8'));
        }
    });
});
