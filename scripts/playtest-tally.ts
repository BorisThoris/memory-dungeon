/**
 * `yarn playtest:tally <folder> [--out=<file>]`: ST-8's numbers from a folder of playtest sessions
 * (`docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`, "Reporting").
 *
 * The folder holds, per tester, `<player>.report.txt` (the text copied from Settings > About > Move progress, whole,
 * json block included) and `<player>.sheet.json` (the facilitator's score sheet, `scripts/playtest-sheet.ts`). A tester
 * with only one of the two is still counted for what that file holds, and listed as incomplete.
 *
 * A report from the self-guided playtest (version 2, `src/shared/playtest-answers.ts`) carries the answers a sheet
 * would hold, so it stands alone: R6, R8 and ST-8 are read from it, and its R4 predictions wait for a person's score
 * (listed under "R4 predictions to score" until a `<player>.sheet.json` gives one by relic). A sheet beside it wins
 * row for row.
 *
 * It writes the section the kit asks for under the ST-8 row of `STORE_TRAITS_REDESIGN_2026-11-27.md`: each bar, met or
 * not, with its numbers; the relics under R4's or R6's 80%; the fun/power table; runs started again, N of M. It
 * decides nothing about the game: a failed bar is a task for the next step.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isRelicId, relicDefinition } from '../src/shared/run-relic-rules';
import type { PlaytestSheet, PredictionScore } from './playtest-sheet';

/** The part of a report's json block the tally reads (`PlaytestReportData` in `src/shared/playtest-report.ts`). */
type TallyRun = {
    n: number;
    floorsReached: number;
    relics: { id: string; name: string; rarity: string }[];
    triggers: { floor: number; id: string; name: string; times: number }[];
    answers?: {
        floors: { floor: number; named: { id: string; name: string }[]; none: boolean; said: string }[];
        /** Either half null (reports since 2026-12-05) when the tester gave only the other: skipped, never counted as 0. */
        ratings: { id: string; name: string; fun: number | null; power: number | null }[];
        builtAround: { id: string | null; name: string | null; why: string } | null;
    } | null;
};

export interface TallyReport {
    kind: 'memory-dungeon-playtest-report';
    /** 1, or 2 with the self-guided playtest's answers; absent fields read as none. */
    version?: number;
    buildRulesVersion: number;
    replay: { runsEnded: number; runsStartedAgain: number; fromResults: number; sameSession: number; medianSecondsToNextRun: number | null };
    /** The run still in play when the report was copied: its floor answers count for R6, nothing else. */
    unfinishedRun?: TallyRun | null;
    runs: TallyRun[];
    predictions?: { id: string; name: string; said: string; floor: number; skipped: boolean }[];
}

/** A score sheet as the tally reads it: an R4 row taken from a report has no score until a person gives one. */
/** The runs whose floor answers count for R6: the recorded ones, then the one still in play, if any. */
const answeredRuns = (report: TallyReport): TallyRun[] => [...report.runs, ...(report.unfinishedRun ? [report.unfinishedRun] : [])];

export type TallySheet = Omit<PlaytestSheet, 'r4' | 'r8'> & {
    r4?: { stop: number; relic: string; said?: string; score?: PredictionScore }[];
    /** A half rating taken from a report has the other half null. */
    r8?: { relic: string; fun: number | null; power: number | null }[];
};

export interface TallyPlayer {
    player: string;
    report: TallyReport | null;
    sheet: PlaytestSheet | null;
    problems: string[];
}

/** Whether a report carries the self-guided playtest's answers, so it stands in for a score sheet. */
export const reportHasAnswers = (report: TallyReport | null): boolean =>
    report !== null && ((report.predictions ?? []).length > 0 || answeredRuns(report).some((run) => run.answers != null));

/**
 * The score sheet a self-guided report already is: R6 from each run's floor answers, R8 from the ratings (the latest
 * run's, per relic: the kit asks once per relic held), ST-8 from the latest run that names a relic and why (else the
 * latest answered), and R4 from the predictions, unscored. A skipped prediction is no answer and is left out.
 */
export const sheetFromReport = (player: string, report: TallyReport): TallySheet => {
    const r8 = new Map<string, { relic: string; fun: number | null; power: number | null }>();
    let st8: TallySheet['st8'];
    let st8Names = false;
    for (const run of report.runs) {
        for (const row of run.answers?.ratings ?? []) r8.set(row.id, { relic: row.id, fun: row.fun, power: row.power });
        const built = run.answers?.builtAround;
        if (built) {
            const names = built.id !== null && built.why.trim() !== '';
            if (names || !st8Names) {
                st8 = { relic: built.id, why: built.why, decisionChanged: built.why };
                st8Names = names;
            }
        }
    }
    return {
        player,
        r4: (report.predictions ?? []).filter((entry) => !entry.skipped).map((entry) => ({ stop: entry.floor, relic: entry.id, said: entry.said })),
        r6: answeredRuns(report).flatMap((run) =>
            (run.answers?.floors ?? []).map((entry) => ({ run: run.n, floor: entry.floor, said: entry.said, named: entry.named.map((relic) => relic.id) }))
        ),
        r8: [...r8.values()],
        ...(st8 ? { st8 } : {})
    };
};

/**
 * A report's answers and a facilitator's sheet together; the sheet wins row for row (R6 by run and floor, R8 by relic,
 * ST-8 whole), and its R4 rows give the report's predictions their scores by relic.
 */
export const mergeSheets = (fromReport: TallySheet | null, sheet: PlaytestSheet | null, resolve: (written: string) => string): TallySheet | null => {
    if (!fromReport) return sheet;
    if (!sheet) return fromReport;
    const sheetR4 = new Map((sheet.r4 ?? []).map((row) => [resolve(row.relic), row]));
    const r4 = (fromReport.r4 ?? []).map((row) => {
        const scored = sheetR4.get(resolve(row.relic));
        return scored ? { ...row, said: scored.said ?? row.said, score: scored.score } : row;
    });
    const predicted = new Set(r4.map((row) => resolve(row.relic)));
    const sheetR6 = new Set((sheet.r6 ?? []).map((row) => `${row.run}:${row.floor}`));
    const sheetR8 = new Set((sheet.r8 ?? []).map((row) => resolve(row.relic)));
    const st8 = sheet.st8 ?? fromReport.st8;
    return {
        ...sheet,
        r4: [...r4, ...(sheet.r4 ?? []).filter((row) => !predicted.has(resolve(row.relic)))],
        r6: [...(fromReport.r6 ?? []).filter((row) => !sheetR6.has(`${row.run}:${row.floor}`)), ...(sheet.r6 ?? [])],
        r8: [...(fromReport.r8 ?? []).filter((row) => !sheetR8.has(resolve(row.relic))), ...(sheet.r8 ?? [])],
        ...(st8 ? { st8 } : {})
    };
};

const REPORT_KIND = 'memory-dungeon-playtest-report';

/**
 * JSON that came back through a chat or an email: as written, or with the line breaks a mail client wrapped
 * long lines at removed (the pretty-printed block needs none of them, and a wrap lands beside a space).
 */
const parseLenient = (json: string): unknown => {
    try {
        return JSON.parse(json);
    } catch (error) {
        try {
            return JSON.parse(json.replace(/\r?\n/gu, ''));
        } catch {
            throw error;
        }
    }
};

/** The `{...}` that opens at `start`, braces inside strings ignored; undefined when it never closes. */
const balancedObjectAt = (text: string, start: number): string | undefined => {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i += 1) {
        const ch = text[i];
        if (inString) {
            if (ch === '\\') i += 1;
            else if (ch === '"') inString = false;
        } else if (ch === '"') inString = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}') {
            depth -= 1;
            if (depth === 0) return text.slice(start, i + 1);
        }
    }
    return undefined;
};

/**
 * The report's object when the ```json fence did not survive the trip (a chat app that renders markdown drops
 * it on copy): the outermost `{...}` around the report's `kind`.
 */
const unfencedReport = (raw: string): TallyReport | undefined => {
    // A wrap can split the kind itself; the report needs no line breaks, so look again without them.
    const text = raw.includes(`"${REPORT_KIND}"`) ? raw : raw.replace(/\r?\n/gu, '');
    const kindAt = text.indexOf(`"${REPORT_KIND}"`);
    if (kindAt < 0) return undefined;
    // `start > 0` before stepping back: lastIndexOf reads a negative position as 0 and would find the same brace.
    for (let start = text.lastIndexOf('{', kindAt); start >= 0; start = start > 0 ? text.lastIndexOf('{', start - 1) : -1) {
        const candidate = balancedObjectAt(text, start);
        if (!candidate || start + candidate.length <= kindAt) continue;
        try {
            const data = parseLenient(candidate) as TallyReport;
            if (data?.kind === REPORT_KIND) return data;
        } catch {
            // An inner object of the report, or prose before it: try the next brace out.
        }
    }
    return undefined;
};

/** The json block at the end of a pasted report, or why it could not be read. */
export const parseReportText = (text: string): TallyReport | string => {
    const match = /```json\s*([\s\S]*?)```/u.exec(text);
    if (!match) {
        return unfencedReport(text) ?? 'no ```json block (paste the whole report, including the block at the end)';
    }
    try {
        const data = parseLenient(match[1]) as TallyReport;
        if (data?.kind !== REPORT_KIND) return 'the json block is not a Memory Dungeon playtest report';
        return data;
    } catch (error) {
        return `the json block does not parse: ${(error as Error).message}`;
    }
};

const squash = (value: string): string => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Every relic a report names with its shown name: held, fired, predicted, noticed, rated or built around. */
const reportRelicNames = (report: TallyReport): { id: string; name: string }[] => [
    ...answeredRuns(report).flatMap((run) => [
        ...run.relics,
        ...run.triggers,
        ...(run.answers?.floors ?? []).flatMap((entry) => entry.named),
        ...(run.answers?.ratings ?? []),
        ...(run.answers?.builtAround?.id != null && run.answers.builtAround.name != null
            ? [{ id: run.answers.builtAround.id, name: run.answers.builtAround.name }]
            : [])
    ]),
    ...(report.predictions ?? [])
];

/** Resolves a relic as the facilitator wrote it (id or shown name, any case) to its id, using every report's names. */
export const relicResolver = (reports: readonly TallyReport[]): ((written: string) => string) => {
    const byKey = new Map<string, string>();
    for (const report of reports) {
        for (const relic of reportRelicNames(report)) {
            byKey.set(squash(relic.id), relic.id);
            byKey.set(squash(relic.name), relic.id);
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
        // A self-guided report carries its own answers; only a facilitated one needs the sheet beside it.
        if (!player.sheet && !reportHasAnswers(player.report) && !player.problems.some((line) => line.includes('.sheet.'))) player.problems.push('no score sheet');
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
    /** The most ratings either half had; a half rating counts toward its own half only. */
    ratings: number;
    /** Mean, or null when no tester gave that half. */
    fun: number | null;
    power: number | null;
    verdict: 'keep' | 'rework upward' | 'candidate to cut' | 'fine';
}

export interface PlaytestTally {
    players: number;
    complete: number;
    roguelitePlayers: number;
    incomplete: { player: string; problems: string[] }[];
    /** `toScore`: predictions from a report no sheet has scored yet; not counted until scored. */
    r4: { score: number; of: number; share: number | null; met: boolean | null; byRelic: RelicShare[]; toScore: { player: string; relic: string; name: string; said: string }[] };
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
    for (const report of reports) for (const relic of reportRelicNames(report)) names.set(relic.id, relic.name);
    // A relic no report names (predicted on a facilitator's sheet, never held) takes the game's own name.
    const nameOf = (id: string): string => names.get(id) ?? (isRelicId(id) ? relicDefinition(id).title : id);
    // Each player's sheet: the facilitator's, the self-guided report's answers, or both merged (the sheet wins).
    const sheets = new Map(
        players.map((player) => [
            player,
            mergeSheets(player.report && reportHasAnswers(player.report) ? sheetFromReport(player.player, player.report) : null, player.sheet, resolve)
        ])
    );
    const sheetOf = (player: TallyPlayer): TallySheet | null => sheets.get(player) ?? null;

    // R4: predictions before buying, per relic; one taken from a report counts once a person has scored it.
    const r4ByRelic = new Map<string, { score: number; of: number }>();
    const toScore: PlaytestTally['r4']['toScore'] = [];
    for (const player of players) {
        for (const row of sheetOf(player)?.r4 ?? []) {
            const id = resolve(row.relic);
            if (row.score === undefined) {
                toScore.push({ player: player.player, relic: id, name: nameOf(id), said: row.said ?? '' });
                continue;
            }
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
        for (const row of sheetOf(player)?.r6 ?? []) {
            const run = player.report ? answeredRuns(player.report).find((candidate) => candidate.n === row.run) : undefined;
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
        for (const row of sheetOf(player)?.r8 ?? []) {
            const id = resolve(row.relic);
            const slot = r8ByRelic.get(id) ?? { fun: [], power: [] };
            // A half rating counts only the half given.
            if (typeof row.fun === 'number') slot.fun.push(row.fun);
            if (typeof row.power === 'number') slot.power.push(row.power);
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
            const f = mean(fun);
            const p = mean(power);
            const high = (value: number | null): boolean => value !== null && value >= 3.5;
            const low = (value: number | null): boolean => value !== null && value < 2.5;
            const verdict: FunPower['verdict'] = low(f) && low(p) ? 'candidate to cut' : high(f) && low(p) ? 'rework upward' : high(f) && high(p) ? 'keep' : 'fine';
            return { relic, name: nameOf(relic), ratings: Math.max(fun.length, power.length), fun: f, power: p, verdict };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'en'));

    const byPlayer = players.flatMap((player) =>
        player.report ? [{ player: player.player, startedAgain: player.report.replay.runsStartedAgain, runsEnded: player.report.replay.runsEnded }] : []
    );
    const startedAgain = byPlayer.reduce((total, row) => total + row.startedAgain, 0);
    const runsEnded = byPlayer.reduce((total, row) => total + row.runsEnded, 0);

    const asked = players.filter((player) => sheetOf(player)?.st8 !== undefined);
    const naming = asked.filter((player) => {
        const answer = sheetOf(player)!.st8!;
        return answer.relic !== null && answer.relic.trim() !== '' && (answer.decisionChanged ?? answer.why ?? '').trim() !== '';
    });
    const st8ByRelic = new Map<string, number>();
    for (const player of naming) {
        const id = resolve(sheetOf(player)!.st8!.relic!);
        st8ByRelic.set(id, (st8ByRelic.get(id) ?? 0) + 1);
    }

    const pensOf = (key: 'competence' | 'autonomy' | 'relatedness'): number | null =>
        mean(
            players.flatMap((player) => {
                const value = sheetOf(player)?.pens?.[key];
                return typeof value === 'number' ? [value] : [];
            })
        );

    const r4Share = ratio(r4Score, r4Of);
    const r6Share = ratio(r6Noticed, r6Triggers);
    return {
        players: players.length,
        complete: players.filter((player) => player.report && (player.sheet || reportHasAnswers(player.report)) && player.problems.length === 0).length,
        roguelitePlayers: players.filter((player) => player.sheet?.roguelite === 'some' || player.sheet?.roguelite === 'lots').length,
        incomplete: players.filter((player) => player.problems.length > 0).map(({ player, problems }) => ({ player, problems })),
        r4: { score: r4Score, of: r4Of, share: r4Share, met: r4Share === null ? null : r4Share >= BAR, byRelic: shares(r4ByRelic), toScore },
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
        `Players: ${tally.players} (${tally.complete} complete: a report with its answers or a score sheet; ${tally.roguelitePlayers} play roguelites, by their score sheets).`,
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
        const meanText = (value: number | null): string => (value === null ? '-' : value.toFixed(1));
        for (const row of tally.r8) lines.push(`| ${row.name} | ${row.ratings} | ${meanText(row.fun)} | ${meanText(row.power)} | ${row.verdict} |`);
        lines.push('');
    }
    if (tally.st8.byRelic.length > 0) lines.push(`Built around: ${tally.st8.byRelic.map((row) => `${row.name} (${row.players})`).join(', ')}.`, '');
    lines.push(`Runs started again by player: ${tally.r13.byPlayer.map((row) => `${row.player} ${row.startedAgain} of ${row.runsEnded}`).join(', ') || 'none'}.`);
    if (tally.pens.competence !== null || tally.pens.autonomy !== null || tally.pens.relatedness !== null) {
        lines.push(`PENS means: competence ${fixed(tally.pens.competence)}, autonomy ${fixed(tally.pens.autonomy)}, relatedness ${fixed(tally.pens.relatedness)}.`);
    }
    if (tally.r4.toScore.length > 0) {
        lines.push(
            '',
            `R4 predictions to score (${tally.r4.toScore.length}, not counted above): add each to that player's sheet.json r4 as { "stop", "relic", "score": "right" | "half" | "wrong" }.`,
            ...tally.r4.toScore.map((row) => `- ${row.player}, ${row.name} (${row.relic}): "${row.said}"`)
        );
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
