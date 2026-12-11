import type { RunState, SaveData, SteamDailyResult, SteamDailyRun, SteamLeaderboardRun } from '../../shared/contracts';
import { isCountedDailyRun } from '../../shared/daily-seed';
import { isPassAndPlayRun } from '../../shared/pass-and-play-rules';
import { steamRunStatsFromSave } from '../../shared/steam-stats';
import { desktopClient } from '../desktop-client';

/**
 * Sends the profile's run totals to Steam stats once a recorded run has ended (SR-B4). Fire and
 * forget: outside Steam the desktop client's fallback is a no-op, and a failure never reaches the
 * results screen.
 */
export const publishSteamRunStats = (saveData: SaveData): void => {
    try {
        void desktopClient.recordRunStats?.(steamRunStatsFromSave(saveData))?.catch?.(() => {});
    } catch {
        /* A bridge that throws synchronously is as cosmetic as one that rejects. */
    }
};

/**
 * What a finished run offers the Steam leaderboards (SR-B5). The flags travel with it so main can
 * refuse a run that may not rank (`steamLeaderboardRunEligible`). The key lets main upload each run
 * once: the same ended run sent twice keys the same, and two runs on one seed differ by their
 * journal, score or depth (were all three equal, a second KeepBest upload would change nothing).
 */
export const steamLeaderboardRunFrom = (run: RunState): SteamLeaderboardRun | null => {
    const summary = run.lastRunSummary;
    if (!summary) return null;
    const journal = Array.isArray(run.gameplayCommandJournal) ? run.gameplayCommandJournal.length : 0;
    return {
        runKey: `${run.runSeed}:${summary.highestLevel}:${summary.totalScore}:${journal}`,
        score: summary.totalScore,
        floor: summary.highestLevel,
        testPace: run.descentPace === 'fast',
        sharedTable: isPassAndPlayRun(run.passAndPlay),
        practiceMode: summary.practiceMode === true || run.practiceMode,
        assisted: summary.assisted === true || run.assisted === true,
        debugUsed: run.debugUsed,
        achievementsEnabled: summary.achievementsEnabled
    };
};

/** The day's counted attempt as its own board takes it (`daily-seed.ts`); null for any other run. */
export const steamDailyRunFrom = (run: RunState): SteamDailyRun | null => {
    if (!run.dailySeed || !isCountedDailyRun(run)) return null;
    const entry = steamLeaderboardRunFrom(run);
    if (!entry) return null;
    return { ...entry, dateKey: run.dailySeed.dateKey, rulesVersion: run.lastRunSummary?.runRulesVersion ?? run.runRulesVersion };
};

/**
 * Sends the day's counted attempt to the day's Steam board and hands its place to `onResult` when Steam
 * answers. Never awaited by the results screen: outside Steam the answer is null and nothing is shown.
 */
export const publishSteamDailyRun = (run: RunState, onResult: (dateKey: string, result: SteamDailyResult) => void): void => {
    try {
        const entry = steamDailyRunFrom(run);
        if (!entry) return;
        void desktopClient
            .uploadDailyRun?.(entry)
            ?.then((result) => {
                if (result && result.rank > 0) onResult(entry.dateKey, result);
            })
            ?.catch?.(() => {});
    } catch {
        /* The day's board is a side channel like the others. */
    }
};

/** Sends a recorded run to the Steam leaderboards; fire and forget, a no-op outside Steam. */
export const publishSteamLeaderboardRun = (run: RunState): void => {
    try {
        const entry = steamLeaderboardRunFrom(run);
        if (entry) void desktopClient.uploadLeaderboardRun?.(entry)?.catch?.(() => {});
    } catch {
        /* Leaderboards are a side channel: nothing here reaches the results screen. */
    }
};
