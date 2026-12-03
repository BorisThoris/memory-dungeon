/**
 * **The playtest report** (ST-8 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`; the kit is
 * `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`): everything the facilitator used to read out of a tester's save by
 * hand, as one text a non-developer copies from Settings > About > Move progress on the tester's normal build.
 *
 * It reads only what the save already keeps: the per-run record (`playtest-run-log.ts`: relics with rarity, each
 * relic's triggers by floor, how the run ended) and the replay record (`replay-record.ts`: whether the next run was
 * started, how fast, from the results screen), joined on the instant the run ended. A whitelist, never a spread of
 * the save: no seed, no share key, no session id, no install key, no settings.
 *
 * The prose is English on purpose: it is a research record for the facilitator, and reports from testers playing in
 * different languages have to read the same. The relic names are the game's own (in the tester's language); the
 * JSON block carries the ids.
 */
import type { PlaytestRunRecordPersisted, RelicId, RunState, SaveData } from './contracts';
import { GAME_RULES_VERSION } from './contracts';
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
        .map((row) => ({ floor: row.floor, id: row.id, times: row.times, amount: row.amount }))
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
}

export interface PlaytestReportData {
    kind: 'memory-dungeon-playtest-report';
    version: 1;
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
}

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

/** The report for a save: the data, and the text the facilitator pastes (a readable part, then the data as JSON). */
export const buildPlaytestReport = (save: Pick<SaveData, 'playerStats'>, { nowMs }: { nowMs: number }): PlaytestReport => {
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
                : null
        };
    });
    const data: PlaytestReportData = {
        kind: 'memory-dungeon-playtest-report',
        version: 1,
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
        runs: reportRuns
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
    if (reportRuns.length === 0) {
        lines.push('', 'No recorded run yet. Runs at the test pace (?pace=fast or the test site) are not recorded.');
    }
    for (const run of reportRuns) {
        lines.push(
            '',
            `Run ${run.n} - ${formatInstant(Date.parse(run.endedAt))} - rules ${run.rulesVersion} - reached floor ${run.floorsReached} - ${END_REASON_TEXT[run.endReason] ?? run.endReason}`,
            `  Relics held: ${run.relics.length === 0 ? 'none' : run.relics.map((relic) => `${relic.name} (${relic.rarity})`).join(', ')}`
        );
        const floors = [...new Set(run.triggers.map((row) => row.floor))].sort((a, b) => a - b);
        if (floors.length === 0) {
            lines.push('  R6 triggers: none');
        } else {
            lines.push('  R6 triggers by floor:');
            for (const floor of floors) {
                const rows = run.triggers.filter((row) => row.floor === floor);
                lines.push(`    F${floor}: ${rows.map((row) => `${row.name} x${row.times}`).join(', ')}`);
            }
        }
        lines.push(`  Next run: ${describeNextRun(run.nextRun)}`);
    }
    lines.push('', 'DATA (paste whole, including this block):', '```json', JSON.stringify(data, null, 2), '```');
    return { data, text: lines.join('\n') };
};
