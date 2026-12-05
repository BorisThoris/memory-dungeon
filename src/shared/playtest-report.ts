/**
 * **The playtest report** (ST-8 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`; the kit is
 * `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`): everything the facilitator used to read out of a tester's save by
 * hand, as one text a non-developer copies from Settings > About > Move progress on the tester's normal build.
 *
 * It reads only what the save already keeps: the per-run record (`playtest-run-log.ts`: relics with rarity, each
 * relic's triggers by floor, how the run ended) and the replay record (`replay-record.ts`: whether the next run was
 * started, how fast, from the results screen), joined on the instant the run ended. A whitelist, never a spread of
 * the save: no seed, no share key, no session id, no install key, no settings. Since version 2 it also carries the
 * self-guided playtest's answers (`playtest-answers.ts`): the R4 predictions, and per run each floor's R6 answer beside
 * what fired on it, the R8 ratings and the relic built around.
 *
 * The prose is English on purpose: it is a research record for the facilitator, and reports from testers playing in
 * different languages have to read the same. The relic names are the game's own (in the tester's language); the
 * JSON block carries the ids.
 */
import type { PlaytestRunRecordPersisted, RelicId, RunState, SaveData } from './contracts';
import { GAME_RULES_VERSION } from './contracts';
import { normalizePlaytestFloorAnswers, normalizePlaytestMode, normalizePlaytestPredictions } from './playtest-answers';
import { isPassAndPlayRun } from './pass-and-play-rules';
import { normalizePlaytestRuns, PLAYTEST_RUN_RELIC_LIMIT, PLAYTEST_RUN_TRIGGER_LIMIT } from './playtest-run-log';
import { isRankedOffer, rarityOfRank } from './rarity-rank-rules';
import { normalizeReplayRecord, summarizeReplayRecord } from './replay-record';
import { heldRelicIds, isRelicId, relicDefinition, relicRank } from './run-relic-rules';
import { runNonNegativeInteger } from './run-number-guards';
import { relicRarity, type RelicRarity } from './stop-choice-rules';

/** The rarity a held relic was found at: a ranked one's rank from rules 116 (`rarity-rank-rules.ts`), else the shelf's. */
export const heldRelicRarityOf = (run: RunState, id: RelicId): RelicRarity =>
    isRankedOffer(run, id) ? rarityOfRank(relicRank(run, id)) : relicRarity(id, run.runRulesVersion);

/** The record of a run that has just ended, written beside its replay-record end at the same `endedAtMs`. */
export const buildPlaytestRunRecord = (run: RunState, endedAtMs: number): PlaytestRunRecordPersisted => ({
    endedAtMs: Math.max(0, endedAtMs),
    rulesVersion: runNonNegativeInteger(run.runRulesVersion),
    floorsReached: runNonNegativeInteger(run.lastRunSummary?.highestLevel ?? run.stats.highestLevel),
    endReason: run.lastRunSummary?.runEndReason ?? run.runEndReason ?? 'unknown',
    relics: heldRelicIds(run)
        .slice(0, PLAYTEST_RUN_RELIC_LIMIT)
        .map((id) => ({ id, rarity: heldRelicRarityOf(run, id) })),
    triggers: [...(run.relicTriggerTotals ?? [])]
        .sort((a, b) => a.floor - b.floor)
        .slice(-PLAYTEST_RUN_TRIGGER_LIMIT)
        .map((row) => ({ floor: row.floor, id: row.id, times: row.times, amount: row.amount })),
    // The self-guided playtest's R6 answers ride on the run (`playtest-answers.ts`); R8 and ST-8 join after the end.
    ...((run.playtestFloorAnswers ?? []).length > 0
        ? { answers: { floors: normalizePlaytestFloorAnswers(run.playtestFloorAnswers, isRelicId), ratings: [] } }
        : {})
});

const END_REASON_TEXT: Readonly<Record<string, string>> = {
    miss_budget: 'ran out of misses',
    turn_ceiling: 'hit the turn ceiling',
    quit: 'quit',
    contract: 'broke a contract',
    warden_cleared: 'felled the Warden',
    rent_unpaid: 'could not pay the rent in Endless',
    slain: 'was slain',
    pass_and_play_final_floor: 'pass-and-play final floor'
};

const relicName = (id: string): string => (isRelicId(id) ? relicDefinition(id).title : id);

/** UTC, minutes: the same text wherever the facilitator opens it. */
const formatInstant = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

export interface PlaytestReportRun {
    /** 1 for the oldest run kept. */
    n: number;
    endedAt: string;
    rulesVersion: number;
    floorsReached: number;
    endReason: string;
    relics: { id: string; name: string; rarity: string }[];
    /** Each relic's triggers by floor: `times` it fired, `amount` it did in all (cards lit, lives, gold...). */
    triggers: { floor: number; id: string; name: string; times: number; amount: number }[];
    /** null: the replay record has no entry for this run (it keeps the last fifty ends). */
    nextRun: { startedAgain: boolean; afterSeconds: number | null; fromResults: boolean | null; sameSession: boolean | null } | null;
    /** What the tester answered about this run in the self-guided playtest; null when nothing was asked. */
    answers: PlaytestReportRunAnswers | null;
    /**
     * Where this run's R8 and ST-8 questions stand: `not_asked` still owed (the tester left before they showed, or a
     * newer run was asked instead), `skipped`, `answered`, or null when the record cannot tell (a run without relics,
     * the playtest off, or a record made before 2026-12-05). Absent in older reports: read absent as null.
     */
    runEndQuestions?: PlaytestRunEndQuestionsStatus | null;
}

export type PlaytestRunEndQuestionsStatus = 'not_asked' | 'skipped' | 'answered';

/** One run's answers (`playtest-answers.ts`), each floor's answer beside what really fired on it (noticed vs fired). */
export interface PlaytestReportRunAnswers {
    /** R6: `named` the relics the tester said did something; `none` they said none did; `fired` that floor's triggers. */
    floors: { floor: number; named: { id: string; name: string }[]; none: boolean; said: string; fired: { id: string; name: string; times: number }[] }[];
    /** R8, 1 to 5 per relic held; either half null when the tester gave only the other (null in reports since 2026-12-05). */
    ratings: { id: string; name: string; fun: number | null; power: number | null }[];
    /** ST-8: `id` and `name` null when the tester named none; the whole thing null until asked. */
    builtAround: { id: string | null; name: string | null; why: string } | null;
}

/** R4: one prediction, made at a stop before buying. Scored by a person: right, half or wrong. */
export interface PlaytestReportPrediction {
    id: string;
    name: string;
    said: string;
    /** The floor of the stop it was asked at. */
    floor: number;
    skipped: boolean;
}

export interface PlaytestReportData {
    kind: 'memory-dungeon-playtest-report';
    /** 2 adds `playtestMode`, `predictions` and each run's `answers` (the self-guided playtest); a reader of 1 still reads it. */
    version: 2;
    generatedAt: string;
    buildRulesVersion: number;
    /** R13's headline number over every counted run end: `runsStartedAgain` of `runsEnded`. */
    replay: {
        runsEnded: number;
        runsStartedAgain: number;
        sameSession: number;
        withinTenMinutes: number;
        fromResults: number;
        medianSecondsToNextRun: number | null;
    };
    /** Runs this profile has ever finished, and how many of them the report has in full. */
    runsFinished: number;
    runsInReport: number;
    runs: PlaytestReportRun[];
    /** The self-guided playtest: when this profile turned it on, or null when it is off. */
    playtestMode: { sinceMs: number } | null;
    /** R4 predictions, in the order they were made. */
    predictions: PlaytestReportPrediction[];
    /**
     * The run still being played when the report was copied (from the in-run settings), numbered after the recorded
     * ones; null when there was none. Only an ended run is recorded, so without this a tester who copies mid-run would
     * send none of that run's R6 answers. Absent in reports made before it (2026-12-05): read absent as null.
     */
    unfinishedRun?: PlaytestReportUnfinishedRun | null;
}

/** A run in play: what a recorded run carries, less its end and what followed it. Its R8 and ST-8 are never asked yet. */
export type PlaytestReportUnfinishedRun = Omit<PlaytestReportRun, 'endedAt' | 'endReason' | 'nextRun' | 'runEndQuestions'>;

/** Whether a run in hand counts for the report: in play, and one the game would record when it ends. */
export const isReportableUnfinishedRun = (run: RunState | null | undefined): run is RunState =>
    !!run && run.status !== 'gameOver' && run.descentPace !== 'fast' && !isPassAndPlayRun(run.passAndPlay);

export interface PlaytestReport {
    data: PlaytestReportData;
    text: string;
}

const describeNextRun = (next: PlaytestReportRun['nextRun']): string => {
    if (next === null) return 'not in the replay record';
    if (!next.startedAgain) return 'no run started after it';
    const where = next.fromResults ? 'from the results screen' : 'from the menu';
    const session = next.sameSession ? 'same session' : 'a later session';
    return `started again after ${next.afterSeconds ?? 0} s, ${where}, ${session}`;
};

/*
 * A tester's own words go into the report twice, once inside the JSON block the tally finds by its closing fence: a
 * backtick in them could end that block early, so they are swapped for a plain quote.
 */
const testerText = (value: string | undefined): string => (value ?? '').replace(/`/gu, "'");

const reportRunAnswers = (record: PlaytestRunRecordPersisted): PlaytestReportRunAnswers | null => {
    const answers = record.answers;
    if (!answers) return null;
    return {
        floors: answers.floors.map((entry) => ({
            floor: entry.floor,
            named: entry.named.map((id) => ({ id, name: relicName(id) })),
            none: entry.none,
            said: testerText(entry.said),
            fired: record.triggers
                .filter((row) => row.floor === entry.floor)
                .map((row) => ({ id: row.id, name: relicName(row.id), times: row.times }))
        })),
        ratings: answers.ratings.map((row) => ({ id: row.id, name: relicName(row.id), fun: row.fun, power: row.power })),
        builtAround: answers.builtAround
            ? {
                  id: answers.builtAround.id,
                  name: answers.builtAround.id === null ? null : relicName(answers.builtAround.id),
                  why: testerText(answers.builtAround.why)
              }
            : null
    };
};

const runEndQuestionsStatus = (record: PlaytestRunRecordPersisted): PlaytestRunEndQuestionsStatus | null => {
    if (record.answersPending === true) return 'not_asked';
    const answers = record.answers;
    if (!answers) return null;
    if (answers.ratings.length > 0 || answers.builtAround !== undefined) return 'answered';
    return answers.runEndSkipped === true ? 'skipped' : null;
};

const quoted = (said: string): string => (said ? ` ("${said}")` : '');

const ratingText = (row: PlaytestReportRunAnswers['ratings'][number]): string =>
    [row.name, ...(row.fun === null ? [] : [`fun ${row.fun}`]), ...(row.power === null ? [] : [`power ${row.power}`])].join(' ');

/** The R8 and ST-8 lines of a run its record says were never asked, or skipped; null when they were answered or it cannot tell. */
const runEndQuestionsLines = (status: PlaytestRunEndQuestionsStatus | null | undefined): string[] | null =>
    status === 'not_asked'
        ? ['  R8 ratings: not asked yet', '  Built around: not asked yet']
        : status === 'skipped'
          ? ['  R8 ratings: skipped', '  Built around: skipped']
          : null;

const answerLines = (answers: PlaytestReportRunAnswers, status: PlaytestRunEndQuestionsStatus | null = null): string[] => {
    const lines: string[] = [];
    if (answers.floors.length === 0) {
        lines.push('  R6 answers: none asked');
    } else {
        lines.push('  R6 answers (said | fired):');
        for (const entry of answers.floors) {
            const said = entry.named.length > 0 ? entry.named.map((relic) => relic.name).join(', ') : entry.none ? 'none' : 'no answer';
            const fired = entry.fired.length > 0 ? entry.fired.map((row) => `${row.name} x${row.times}`).join(', ') : 'nothing';
            lines.push(`    F${entry.floor}: said ${said}${quoted(entry.said)} | fired ${fired}`);
        }
    }
    const unanswered = runEndQuestionsLines(status);
    if (unanswered) return [...lines, ...unanswered];
    lines.push(`  R8 ratings: ${answers.ratings.length === 0 ? 'none given' : answers.ratings.map(ratingText).join(', ')}`);
    const built = answers.builtAround;
    lines.push(`  Built around: ${built === null ? 'not answered' : `${built.name ?? 'none named'}${built.why ? ` - "${built.why}"` : ''}`}`);
    return lines;
};

/** The report for a save: the data, and the text the facilitator pastes (a readable part, then the data as JSON). */
export const buildPlaytestReport = (
    save: Pick<SaveData, 'playerStats'>,
    { nowMs, currentRun = null }: { nowMs: number; currentRun?: RunState | null }
): PlaytestReport => {
    const runs = normalizePlaytestRuns(save.playerStats?.playtestRuns);
    const replayRecord = normalizeReplayRecord(save.playerStats?.replayRecord);
    const summary = summarizeReplayRecord(replayRecord);
    const endsByInstant = new Map(replayRecord.recent.map((entry) => [entry.endedAtMs, entry]));
    const reportRuns: PlaytestReportRun[] = runs.map((record, index) => {
        const end = endsByInstant.get(record.endedAtMs);
        return {
            n: index + 1,
            endedAt: new Date(record.endedAtMs).toISOString(),
            rulesVersion: record.rulesVersion,
            floorsReached: record.floorsReached,
            endReason: record.endReason,
            relics: record.relics.map((relic) => ({ ...relic, name: relicName(relic.id) })),
            triggers: record.triggers.map((row) => ({ floor: row.floor, id: row.id, name: relicName(row.id), times: row.times, amount: row.amount })),
            nextRun: end
                ? end.replay
                    ? { startedAgain: true, afterSeconds: end.replay.afterSeconds, fromResults: end.replay.fromResults, sameSession: end.replay.sameSession }
                    : { startedAgain: false, afterSeconds: null, fromResults: null, sameSession: null }
                : null,
            answers: reportRunAnswers(record),
            runEndQuestions: runEndQuestionsStatus(record)
        };
    });
    // The run in play, read the way its record would be written if it ended now.
    let unfinishedRun: PlaytestReportUnfinishedRun | null = null;
    if (isReportableUnfinishedRun(currentRun)) {
        const record = buildPlaytestRunRecord(currentRun, nowMs);
        unfinishedRun = {
            n: runs.length + 1,
            rulesVersion: record.rulesVersion,
            floorsReached: record.floorsReached,
            relics: record.relics.map((relic) => ({ ...relic, name: relicName(relic.id) })),
            triggers: record.triggers.map((row) => ({ floor: row.floor, id: row.id, name: relicName(row.id), times: row.times, amount: row.amount })),
            answers: reportRunAnswers(record)
        };
    }
    const mode = normalizePlaytestMode(save.playerStats?.playtestMode);
    const predictions: PlaytestReportPrediction[] = normalizePlaytestPredictions(save.playerStats?.playtestPredictions, isRelicId).map((entry) => ({
        id: entry.id,
        name: relicName(entry.id),
        said: testerText(entry.said),
        floor: entry.floor,
        skipped: entry.skipped === true
    }));
    const data: PlaytestReportData = {
        kind: 'memory-dungeon-playtest-report',
        version: 2,
        generatedAt: new Date(nowMs).toISOString(),
        buildRulesVersion: GAME_RULES_VERSION,
        replay: {
            runsEnded: summary.runsEnded,
            runsStartedAgain: summary.replays,
            sameSession: summary.replaysSameSession,
            withinTenMinutes: summary.replaysWithinTenMinutes,
            fromResults: summary.replaysFromResults,
            medianSecondsToNextRun: summary.medianSecondsToNextRun
        },
        runsFinished: Math.max(runNonNegativeInteger(save.playerStats?.runsFinished), runs.length),
        runsInReport: runs.length,
        runs: reportRuns,
        playtestMode: mode ? { sinceMs: mode.sinceMs } : null,
        predictions,
        unfinishedRun
    };

    const lines: string[] = [
        'MEMORY DUNGEON PLAYTEST REPORT',
        `Made ${formatInstant(nowMs)} on build rules ${GAME_RULES_VERSION}.`,
        '',
        `R13 runs started again: ${data.replay.runsStartedAgain} of ${data.replay.runsEnded}` +
            ` (from results ${data.replay.fromResults}, same session ${data.replay.sameSession}, within 10 min ${data.replay.withinTenMinutes}` +
            `${data.replay.medianSecondsToNextRun === null ? '' : `, median ${data.replay.medianSecondsToNextRun} s to the next run`}).`,
        `Runs in this report: ${data.runsInReport} of ${data.runsFinished} finished on this profile.`
    ];
    if (mode) lines.push(`Self-guided playtest on since ${formatInstant(mode.sinceMs)}.`);
    if (predictions.length > 0) {
        lines.push('', 'R4 predictions (score each right / half / wrong):');
        for (const entry of predictions) {
            const answer = entry.skipped ? `skipped${quoted(entry.said)}` : entry.said ? `"${entry.said}"` : 'no answer';
            lines.push(`  ${entry.name} (stop on floor ${entry.floor}): ${answer}`);
        }
    }
    if (reportRuns.length === 0 && unfinishedRun === null) {
        lines.push('', 'No recorded run yet. Runs at the test pace (?pace=fast or the test site) are not recorded.');
    }
    const runBody = (run: PlaytestReportUnfinishedRun): string[] => {
        const body = [`  Relics held: ${run.relics.length === 0 ? 'none' : run.relics.map((relic) => `${relic.name} (${relic.rarity})`).join(', ')}`];
        const floors = [...new Set(run.triggers.map((row) => row.floor))].sort((a, b) => a - b);
        if (floors.length === 0) {
            body.push('  R6 triggers: none');
        } else {
            body.push('  R6 triggers by floor:');
            for (const floor of floors) {
                const rows = run.triggers.filter((row) => row.floor === floor);
                body.push(`    F${floor}: ${rows.map((row) => `${row.name} x${row.times}`).join(', ')}`);
            }
        }
        return body;
    };
    for (const run of reportRuns) {
        lines.push(
            '',
            `Run ${run.n} - ${formatInstant(Date.parse(run.endedAt))} - rules ${run.rulesVersion} - reached floor ${run.floorsReached} - ${END_REASON_TEXT[run.endReason] ?? run.endReason}`,
            ...runBody(run)
        );
        if (run.answers) lines.push(...answerLines(run.answers, run.runEndQuestions ?? null));
        else lines.push(...(runEndQuestionsLines(run.runEndQuestions) ?? []));
        lines.push(`  Next run: ${describeNextRun(run.nextRun)}`);
    }
    if (unfinishedRun) {
        lines.push('', `Run ${unfinishedRun.n} - still in play - rules ${unfinishedRun.rulesVersion} - on floor ${unfinishedRun.floorsReached}`, ...runBody(unfinishedRun));
        // Its R8 and ST-8 are asked when it ends; only the floors answered so far are in.
        if (unfinishedRun.answers) lines.push(...answerLines(unfinishedRun.answers).filter((line) => !/^ {2}(R8 ratings|Built around):/u.test(line)));
    }
    lines.push('', 'DATA (paste whole, including this block):', '```json', JSON.stringify(data, null, 2), '```');
    return { data, text: lines.join('\n') };
};
