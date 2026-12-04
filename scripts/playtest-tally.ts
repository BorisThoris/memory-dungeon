/**
 * `yarn playtest:tally <folder> [--out=<file>]`: ST-8's numbers from a folder of playtest sessions
 * (`docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`, "Reporting").
 *
 * The folder holds, per tester, `<player>.report.txt` (the text copied from Settings > About > Move progress, whole,
 * json block included) and `<player>.sheet.json` (the facilitator's score sheet, `scripts/playtest-sheet.ts`). A tester
 * with only one of the two is still counted for what that file holds, and listed as incomplete.
 *
 * It writes the section the kit asks for under the ST-8 row of `STORE_TRAITS_REDESIGN_2026-11-27.md`: each bar, met or
 * not, with its numbers; the relics under R4's or R6's 80%; the fun/power table; runs started again, N of M. It
 * decides nothing about the game: a failed bar is a task for the next step.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { PlaytestSheet, PredictionScore } from './playtest-sheet';

/** The part of a report's json block the tally reads (`PlaytestReportData` in `src/shared/playtest-report.ts`). */
export interface TallyReport {
    kind: 'memory-dungeon-playtest-report';
    buildRulesVersion: number;
    replay: { runsEnded: number; runsStartedAgain: number; fromResults: number; sameSession: number; medianSecondsToNextRun: number | null };
    runs: {
        n: number;
        floorsReached: number;
        relics: { id: string; name: string; rarity: string }[];
        triggers: { floor: number; id: string; name: string; times: number }[];
    }[];
}

export interface TallyPlayer {
    player: string;
    report: TallyReport | null;
    sheet: PlaytestSheet | null;
    problems: string[];
}

/** The json block at the end of a pasted report, or why it could not be read. */
export const parseReportText = (text: string): TallyReport | string => {
    const match = /```json\s*([\s\S]*?)```/u.exec(text);
    if (!match) return 'no ```json block (paste the whole report, including the block at the end)';
    try {
        const data = JSON.parse(match[1]) as TallyReport;
        if (data?.kind !== 'memory-dungeon-playtest-report') return 'the json block is not a Memory Dungeon playtest report';
        return data;
    } catch (error) {
        return `the json block does not parse: ${(error as Error).message}`;
    }
};

const squash = (value: string): string => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Resolves a relic as the facilitator wrote it (id or shown name, any case) to its id, using every report's names. */
export const relicResolver = (reports: readonly TallyReport[]): ((written: string) => string) => {
    const byKey = new Map<string, string>();
    for (const report of reports) {
        for (const run of report.runs) {
            for (const relic of [...run.relics, ...run.triggers]) {
                byKey.set(squash(relic.id), relic.id);
                byKey.set(squash(relic.name), relic.id);
            }
        }
    }
    return (written) => byKey.get(squash(written)) ?? written.trim().toLowerCase().replace(/[^a-z0-9]+/gu, '_').replace(/^_|_$/gu, '');
};

export const readPlaytestFolder = (folder: string): TallyPlayer[] => {
    const players = new Map<string, TallyPlayer>();
    const entry = (player: string): TallyPlayer => {
        let found = players.get(player);
        if (!found) {
            found = { player, report: null, sheet: null, problems: [] };
            players.set(player, found);
        }
        return found;
    };
    for (const file of readdirSync(folder).sort()) {
        const reportMatch = /^(.+)\.report\.txt$/u.exec(file);
        const sheetMatch = /^(.+)\.sheet\.json$/u.exec(file);
        if (reportMatch) {
            const parsed = parseReportText(readFileSync(join(folder, file), 'utf8'));
            const player = entry(reportMatch[1]);
            if (typeof parsed === 'string') player.problems.push(`${file}: ${parsed}`);
            else player.report = parsed;
        } else if (sheetMatch) {
            const player = entry(sheetMatch[1]);
            try {
                player.sheet = JSON.parse(readFileSync(join(folder, file), 'utf8')) as PlaytestSheet;
            } catch (error) {
                player.problems.push(`${file}: does not parse: ${(error as Error).message}`);
            }
        }
    }
    for (const player of players.values()) {
        if (!player.report && !player.problems.some((line) => line.includes('.report.'))) player.problems.push('no report');
        if (!player.sheet && !player.problems.some((line) => line.includes('.sheet.'))) player.problems.push('no score sheet');
    }
    return [...players.values()];
};

const PREDICTION_POINTS: Record<PredictionScore, number> = { right: 1, half: 0.5, wrong: 0 };

export interface RelicShare {
    relic: string;
    name: string;
    score: number;
    of: number;
    share: number;
}

export interface FunPower {
    relic: string;
    name: string;
    ratings: number;
    fun: number;
    power: number;
    verdict: 'keep' | 'rework upward' | 'candidate to cut' | 'fine';
}

export interface PlaytestTally {
    players: number;
    complete: number;
    roguelitePlayers: number;
    incomplete: { player: string; problems: string[] }[];
    r4: { score: number; of: number; share: number | null; met: boolean | null; byRelic: RelicShare[] };
    r6: { noticed: number; triggers: number; share: number | null; met: boolean | null; falseAlarms: number; byRelic: RelicShare[]; unmatched: string[] };
    r8: FunPower[];
    r13: { startedAgain: number; runsEnded: number; share: number | null; fromResults: number; sameSession: number; meanFloorsReached: number | null; byPlayer: { player: string; startedAgain: number; runsEnded: number }[] };
    st8: { named: number; asked: number; met: boolean | null; byRelic: { relic: string; name: string; players: number }[] };
    pens: { competence: number | null; autonomy: number | null; relatedness: number | null };
}

const BAR = 0.8;
/** The ST-8 row's bar: at least 8 of 12 name a relic and the decision it changed. */
const ST8_SHARE = 8 / 12;

const ratio = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null);
const mean = (values: readonly number[]): number | null => (values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null);

export const tallyPlaytest = (players: readonly TallyPlayer[]): PlaytestTally => {
    const reports = players.flatMap((player) => (player.report ? [player.report] : []));
    const resolve = relicResolver(reports);
    const names = new Map<string, string>();
    for (const report of reports) for (const run of report.runs) for (const relic of [...run.relics, ...run.triggers]) names.set(relic.id, relic.name);
    const nameOf = (id: string): string => names.get(id) ?? id;

    // R4: predictions before buying, per relic.
    const r4ByRelic = new Map<string, { score: number; of: number }>();
    for (const player of players) {
        for (const row of player.sheet?.r4 ?? []) {
            const id = resolve(row.relic);
            const slot = r4ByRelic.get(id) ?? { score: 0, of: 0 };
            slot.score += PREDICTION_POINTS[row.score] ?? 0;
            slot.of += 1;
            r4ByRelic.set(id, slot);
        }
    }

    // R6: a floor asked about, against the triggers the report logged on it.
    const r6ByRelic = new Map<string, { score: number; of: number }>();
    let falseAlarms = 0;
    const unmatched: string[] = [];
    for (const player of players) {
        for (const row of player.sheet?.r6 ?? []) {
            const run = player.report?.runs.find((candidate) => candidate.n === row.run);
            if (!run) {
                unmatched.push(`${player.player}: run ${row.run} is not in the report`);
                continue;
            }
            const fired = new Set(run.triggers.filter((trigger) => trigger.floor === row.floor).map((trigger) => trigger.id));
            const named = new Set(row.named.map(resolve));
            for (const id of fired) {
                const slot = r6ByRelic.get(id) ?? { score: 0, of: 0 };
                slot.of += 1;
                if (named.has(id)) slot.score += 1;
                r6ByRelic.set(id, slot);
            }
            for (const id of named) if (!fired.has(id)) falseAlarms += 1;
        }
    }

    // R8: fun against power, per relic.
    const r8ByRelic = new Map<string, { fun: number[]; power: number[] }>();
    for (const player of players) {
        for (const row of player.sheet?.r8 ?? []) {
            const id = resolve(row.relic);
            const slot = r8ByRelic.get(id) ?? { fun: [], power: [] };
            slot.fun.push(row.fun);
            slot.power.push(row.power);
            r8ByRelic.set(id, slot);
        }
    }

    const shares = (map: Map<string, { score: number; of: number }>): RelicShare[] =>
        [...map.entries()]
            .map(([relic, { score, of }]) => ({ relic, name: nameOf(relic), score, of, share: score / of }))
            .sort((a, b) => a.share - b.share || a.name.localeCompare(b.name, 'en'));
    const sum = (map: Map<string, { score: number; of: number }>, key: 'score' | 'of'): number => [...map.values()].reduce((total, slot) => total + slot[key], 0);

    const r4Score = sum(r4ByRelic, 'score');
    const r4Of = sum(r4ByRelic, 'of');
    const r6Noticed = sum(r6ByRelic, 'score');
    const r6Triggers = sum(r6ByRelic, 'of');

    const r8: FunPower[] = [...r8ByRelic.entries()]
        .map(([relic, { fun, power }]) => {
            const f = mean(fun) ?? 0;
            const p = mean(power) ?? 0;
            const high = (value: number): boolean => value >= 3.5;
            const low = (value: number): boolean => value < 2.5;
            const verdict: FunPower['verdict'] = low(f) && low(p) ? 'candidate to cut' : high(f) && low(p) ? 'rework upward' : high(f) && high(p) ? 'keep' : 'fine';
            return { relic, name: nameOf(relic), ratings: fun.length, fun: f, power: p, verdict };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'en'));

    const byPlayer = players.flatMap((player) =>
        player.report ? [{ player: player.player, startedAgain: player.report.replay.runsStartedAgain, runsEnded: player.report.replay.runsEnded }] : []
    );
    const startedAgain = byPlayer.reduce((total, row) => total + row.startedAgain, 0);
    const runsEnded = byPlayer.reduce((total, row) => total + row.runsEnded, 0);

    const asked = players.filter((player) => player.sheet?.st8 !== undefined);
    const naming = asked.filter((player) => {
        const answer = player.sheet!.st8!;
        return answer.relic !== null && answer.relic.trim() !== '' && (answer.decisionChanged ?? answer.why ?? '').trim() !== '';
    });
    const st8ByRelic = new Map<string, number>();
    for (const player of naming) {
        const id = resolve(player.sheet!.st8!.relic!);
        st8ByRelic.set(id, (st8ByRelic.get(id) ?? 0) + 1);
    }

    const pensOf = (key: 'competence' | 'autonomy' | 'relatedness'): number | null =>
        mean(players.flatMap((player) => (typeof player.sheet?.pens?.[key] === 'number' ? [player.sheet.pens[key]!] : [])));

    const r4Share = ratio(r4Score, r4Of);
    const r6Share = ratio(r6Noticed, r6Triggers);
    return {
        players: players.length,
        complete: players.filter((player) => player.report && player.sheet && player.problems.length === 0).length,
        roguelitePlayers: players.filter((player) => player.sheet?.roguelite === 'some' || player.sheet?.roguelite === 'lots').length,
        incomplete: players.filter((player) => player.problems.length > 0).map(({ player, problems }) => ({ player, problems })),
        r4: { score: r4Score, of: r4Of, share: r4Share, met: r4Share === null ? null : r4Share >= BAR, byRelic: shares(r4ByRelic) },
        r6: { noticed: r6Noticed, triggers: r6Triggers, share: r6Share, met: r6Share === null ? null : r6Share >= BAR, falseAlarms, byRelic: shares(r6ByRelic), unmatched },
        r8,
        r13: {
            startedAgain,
            runsEnded,
            share: ratio(startedAgain, runsEnded),
            fromResults: reports.reduce((total, report) => total + report.replay.fromResults, 0),
            sameSession: reports.reduce((total, report) => total + report.replay.sameSession, 0),
            meanFloorsReached: mean(reports.flatMap((report) => report.runs.map((run) => run.floorsReached))),
            byPlayer
        },
        st8: {
            named: naming.length,
            asked: asked.length,
            met: asked.length === 0 ? null : naming.length / asked.length >= ST8_SHARE,
            byRelic: [...st8ByRelic.entries()].map(([relic, count]) => ({ relic, name: nameOf(relic), players: count })).sort((a, b) => b.players - a.players)
        },
        pens: { competence: pensOf('competence'), autonomy: pensOf('autonomy'), relatedness: pensOf('relatedness') }
    };
};

const percent = (value: number | null): string => (value === null ? 'n/a' : `${Math.round(value * 100)}%`);
const verdictWord = (met: boolean | null): string => (met === null ? 'NOT MEASURED' : met ? 'MET' : 'NOT MET');
const fixed = (value: number | null): string => (value === null ? 'n/a' : value.toFixed(1));

/** The markdown section for the ST-8 row. */
export const renderPlaytestTally = (tally: PlaytestTally, { title, dryRun }: { title: string; dryRun: boolean }): string => {
    const lines: string[] = [`### ${title}`, ''];
    if (dryRun) lines.push('**DRY RUN: simulated players, not a result.** It only shows the tally works.', '');
    lines.push(
        `Players: ${tally.players} (${tally.complete} with both a report and a score sheet; ${tally.roguelitePlayers} play roguelites).`,
        '',
        '| Bar | Result | Numbers |',
        '| --- | --- | --- |',
        `| R4: predictions right after one reading, at least 80% | ${verdictWord(tally.r4.met)} | ${percent(tally.r4.share)} (${tally.r4.score} of ${tally.r4.of}, half counts half) |`,
        `| R6: triggers noticed, at least 80% | ${verdictWord(tally.r6.met)} | ${percent(tally.r6.share)} (${tally.r6.noticed} of ${tally.r6.triggers}; ${tally.r6.falseAlarms} false alarms) |`,
        `| ST-8: at least 8 of 12 name a relic and the decision it changed | ${verdictWord(tally.st8.met)} | ${tally.st8.named} of ${tally.st8.asked} |`,
        `| R13 (headline): runs started again | reported, no bar | ${tally.r13.startedAgain} of ${tally.r13.runsEnded} (${percent(tally.r13.share)}; from results ${tally.r13.fromResults}, same session ${tally.r13.sameSession}); mean floor reached ${fixed(tally.r13.meanFloorsReached)} |`,
        ''
    );
    const under = (rows: readonly RelicShare[]): string =>
        rows.filter((row) => row.share < BAR).map((row) => `${row.name} ${percent(row.share)} (${row.score} of ${row.of})`).join('; ') || 'none';
    lines.push(`Relics under R4's 80% (rewrite the text, not the rule): ${under(tally.r4.byRelic)}.`);
    lines.push(`Relics under R6's 80% (a bigger beat or an on-board cue): ${under(tally.r6.byRelic)}.`, '');
    if (tally.r8.length > 0) {
        lines.push('R8, fun against power (1-5, mean; nothing is cut for being strong):', '', '| Relic | Ratings | Fun | Power | Reading |', '| --- | --- | --- | --- | --- |');
        for (const row of tally.r8) lines.push(`| ${row.name} | ${row.ratings} | ${row.fun.toFixed(1)} | ${row.power.toFixed(1)} | ${row.verdict} |`);
        lines.push('');
    }
    if (tally.st8.byRelic.length > 0) lines.push(`Built around: ${tally.st8.byRelic.map((row) => `${row.name} (${row.players})`).join(', ')}.`, '');
    lines.push(`Runs started again by player: ${tally.r13.byPlayer.map((row) => `${row.player} ${row.startedAgain} of ${row.runsEnded}`).join(', ') || 'none'}.`);
    if (tally.pens.competence !== null || tally.pens.autonomy !== null || tally.pens.relatedness !== null) {
        lines.push(`PENS means: competence ${fixed(tally.pens.competence)}, autonomy ${fixed(tally.pens.autonomy)}, relatedness ${fixed(tally.pens.relatedness)}.`);
    }
    const problems = [...tally.incomplete.map((row) => `${row.player}: ${row.problems.join('; ')}`), ...tally.r6.unmatched];
    if (problems.length > 0) lines.push('', 'To fix before trusting the numbers:', ...problems.map((line) => `- ${line}`));
    return `${lines.join('\n')}\n`;
};

const main = (): void => {
    const args = process.argv.slice(2);
    const folder = args.find((arg) => !arg.startsWith('--'));
    if (!folder || !existsSync(folder)) {
        console.error('usage: yarn playtest:tally <folder of <player>.report.txt and <player>.sheet.json> [--out=<file>]');
        process.exitCode = 2;
        return;
    }
    const players = readPlaytestFolder(folder);
    const dryRun = players.some((player) => /DRY RUN/u.test(player.sheet?.notes ?? ''));
    const markdown = renderPlaytestTally(tallyPlaytest(players), { title: `ST-8 playtest result (${basename(folder)})`, dryRun });
    const out = args.find((arg) => arg.startsWith('--out='))?.slice('--out='.length);
    if (out) {
        writeFileSync(out, markdown, 'utf8');
        console.log(`Wrote ${out}`);
    }
    console.log(markdown);
};

if (process.argv[1] && /playtest-tally\.ts$/u.test(process.argv[1])) main();
