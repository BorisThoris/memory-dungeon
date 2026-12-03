import type { RunState, SaveData } from '../../shared/contracts';
import { buildPlaytestRunRecord } from '../../shared/playtest-report';
import { appendPlaytestRun } from '../../shared/playtest-run-log';
import { normalizeReplayRecord, recordReplayRunEnd, recordReplayRunStart } from '../../shared/replay-record';

/**
 * The store's two hooks into the replay record (`replay-record.ts`, research rule R13): a counted
 * run end, and the next run's start. The clock and this boot's session id live here so the rules
 * stay pure. Nothing here leaves the device: no telemetry event carries any of it.
 */

/** One id per boot of the game: "the same session" means the same page load or app launch. */
const SESSION_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const replayRecordSessionId = (): string => SESSION_ID;

/** The save with one more counted run end, waiting to see whether another run follows it. */
export const withReplayRunEnd = (save: SaveData, nowMs: number = Date.now()): SaveData => ({
    ...save,
    playerStats: {
        bestFloorNoPowers: save.playerStats?.bestFloorNoPowers ?? 0,
        encorePairKeysLastRun: save.playerStats?.encorePairKeysLastRun ?? [],
        ...save.playerStats,
        replayRecord: recordReplayRunEnd(save.playerStats?.replayRecord, { nowMs, sessionId: SESSION_ID })
    }
});

/**
 * The save with the ended run's playtest record (`playtest-run-log.ts`, ST-8): its relics and their triggers by floor,
 * at `endedAtMs`, the instant its replay-record end was written with.
 */
export const withPlaytestRun = (save: SaveData, run: RunState, endedAtMs: number): SaveData => ({
    ...save,
    playerStats: {
        bestFloorNoPowers: save.playerStats?.bestFloorNoPowers ?? 0,
        encorePairKeysLastRun: save.playerStats?.encorePairKeysLastRun ?? [],
        ...save.playerStats,
        playtestRuns: appendPlaytestRun(save.playerStats?.playtestRuns, buildPlaytestRunRecord(run, endedAtMs))
    }
});

/**
 * The save with the newest run end marked as followed by a run, or null when there was nothing to
 * mark (no end yet, or the newest one already followed) and the save need not be written.
 */
export const withReplayRunStart = (
    save: SaveData,
    { fromResults, nowMs = Date.now() }: { fromResults: boolean; nowMs?: number }
): SaveData | null => {
    const before = save.playerStats?.replayRecord;
    if (!before) return null;
    const after = recordReplayRunStart(before, { nowMs, sessionId: SESSION_ID, fromResults });
    if (after.replays === normalizeReplayRecord(before).replays) return null;
    return {
        ...save,
        playerStats: {
            bestFloorNoPowers: save.playerStats?.bestFloorNoPowers ?? 0,
            encorePairKeysLastRun: save.playerStats?.encorePairKeysLastRun ?? [],
            ...save.playerStats,
            replayRecord: after
        }
    };
};
