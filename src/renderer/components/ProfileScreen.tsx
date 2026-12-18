import { tr } from '../../shared/i18n';
import { dailyDateKeyUtc, summarizeDailyRecord, weeklyWeekKeyUtc } from '../../shared/daily-seed';
import { AUTHORED_CHALLENGES, challengesCompleted } from '../../shared/authored-challenges';
import { CHALLENGE_COPY, WEEKLY_TRIAL_COPY } from '../copy/trialsCopy';
import { DAILY_SEED_COPY } from '../copy/dailySeedCopy';
import { TRIAL_CALENDAR_COPY } from '../copy/trialCalendarCopy';
import TrialCalendarSheet from './TrialCalendarSheet';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { countEligibleHonors, totalHonorUnlocks } from '../../shared/honorUnlocks';
import { getMetaProgressionBoard, getMetaProgressionMilestones } from '../../shared/meta-progression';
import {
    getLocalProgressRegistryRows,
    type LocalProgressRegistryRow
} from '../../shared/local-progress-registry';
import { getObjectiveBoardItems } from '../../shared/objective-board';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { getProfileSummaryRows } from '../../shared/profile-summary';
import { summarizeReplayRecord } from '../../shared/replay-record';
import { playUiBackSfx, playUiClickSfx, resumeUiSfxContext, uiSfxGainFromSettings } from '../audio/uiSfx';
import {
    PROFILE_PROGRESS_COPY,
    PROFILE_PROGRESS_SOURCE_LABEL,
    PROFILE_PROGRESS_STATUS_LABEL
} from '../copy/profileProgress';
import type { RunHistoryRecord } from '../../shared/contracts';
import { normalizeRunHistory } from '../../shared/run-history-log';
import { getModeRecords, type ModeRecord } from '../../shared/mode-records';
import { getRunTrends, type RunTrendSeries } from '../../shared/run-trends';
import {
    formatRunHistoryDate,
    formatRunTrendValue,
    MODE_RECORDS_COPY,
    PROFILE_LEDGER_COPY,
    PROFILE_LEDGER_VIEWS,
    RUN_HISTORY_COPY,
    RUN_TRENDS_COPY,
    type ProfileLedgerView
} from '../copy/runHistory';
import RunTrendSparkline from './RunTrendSparkline';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { useViewportSize } from '../hooks/useViewportSize';
import { FittedGrid, MetaShell, UiButton } from '../ui';
import { useAppStore } from '../store/useAppStore';
import styles from './ProfileScreen.module.css';

/**
 * Profile. Six numbers, the tier rail, everything the player is part-way through, the next goal,
 * and the claim when one is ready. It fits one screen at every size: the recent-run payoff burst,
 * lane map, impact grid and save-trust ledger restated the archive and the settings page, and are
 * gone.
 *
 * The ledger below the tier rail is one paged region with four tabs — what the player is
 * part-way through, their recent runs, their record in each mode, and those runs over time
 * (`run-trends.ts`: floor, score, match rate and best chain, oldest to newest). Three stacked lists could
 * not fit: with a full run history, thirteen rows sat past the bottom edge with nothing able to
 * scroll them into view. It is also the first screen to show the daily archive and the quest
 * campaign at all — both were tracked in the save with nothing rendering them, so a player's
 * daily streak existed only in a file.
 */

const ProfileScreen = () => {
    const { claimMetaProgressionReward, closeSubscreen, saveData, settings } = useAppStore(
        useShallow((state) => ({
            claimMetaProgressionReward: state.claimMetaProgressionReward,
            closeSubscreen: state.closeSubscreen,
            saveData: state.saveData,
            settings: state.settings
        }))
    );
    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);
    const summaryRows = getProfileSummaryRows(saveData);
    const board = getMetaProgressionBoard(saveData);
    const milestones = getMetaProgressionMilestones(saveData);
    const objectives = getObjectiveBoardItems(saveData);
    const nextObjective = objectives.find((item) => item.status === 'active') ?? objectives[0] ?? null;
    const readyReward = board.rows.find((row) => row.status === 'available') ?? null;
    const honorsEarned = countEligibleHonors(saveData);
    const { copy: copyToClipboard, state: copyState } = useCopyToClipboard();
    const sharpFloors = runNonNegativeInteger(saveData.playerStats?.sharpFloors);
    const progressRows = getLocalProgressRegistryRows(saveData);
    const runHistory = normalizeRunHistory(saveData.runHistory);
    /*
     * Which recorded run is the best one, by score. Read off the history rather than compared to
     * `saveData.bestScore`: a record set before the history existed, or one older than the twenty
     * kept, would mark nothing here and leave the player looking for a row that is not there.
     */
    const bestRecordedScore = runHistory.reduce((best, entry) => Math.max(best, entry.totalScore), 0);
    const modeRecords = getModeRecords(runHistory);
    // Your runs over time (`run-trends.ts`): the same history, oldest first, practice left out.
    const runTrends = getRunTrends(runHistory);
    const trendSeries = runTrends.runs > 0 ? runTrends.series : [];
    // Voluntary replay (R13): how many finished runs were followed by another, beside the runs themselves.
    const replayRecord = summarizeReplayRecord(saveData.playerStats?.replayRecord);
    // Today's descent (`daily-seed.ts`): the days played, the best and the days in a row, as an observation only.
    const dailyRecord = summarizeDailyRecord(saveData, dailyDateKeyUtc(Date.now()));
    // The weekly trial: weeks played, the best week and this week's counted score.
    const weeklyRecord = summarizeDailyRecord(saveData, weeklyWeekKeyUtc(Date.now()));
    const challengesDone = challengesCompleted(saveData).length;
    // The trials' calendar (`TrialCalendarSheet.tsx`): the daily's last sixty days and the weekly trial's weeks, opened from the daily line.
    const [calendarOpenedAt, setCalendarOpenedAt] = useState<number | null>(null);
    const trialsPlayed = dailyRecord.daysPlayed > 0 || weeklyRecord.daysPlayed > 0;
    // One copy state per screen would make every row read "Copied" at once, so each row owns which
    // one of them was pressed.
    const [copiedRunKey, setCopiedRunKey] = useState<string | null>(null);
    const [ledgerView, setLedgerView] = useState<ProfileLedgerView>('progress');
    // A phone held sideways leaves the ledger about 180px. A 104px row plus the pager's 58 and the
    // header did not fit, and the pager landed on the next goal; there the card sheds its kicker and
    // two lines need about 72px.
    const { height: viewportHeight } = useViewportSize();
    const progressRowHeight = viewportHeight > 0 && viewportHeight <= 480 ? 72 : 104;
    // A trend card is a name, a 36px chart and two lines; sideways on a phone the chart thins to 22px.
    // Sideways on a phone the ledger has one ~92px row: two wide cards keep each line on one line there.
    const trendRowHeight = viewportHeight > 0 && viewportHeight <= 480 ? 92 : 132;
    const trendColumnWidth = viewportHeight > 0 && viewportHeight <= 480 ? 330 : 250;

    return (
        <MetaShell
            eyebrow="Local profile"
            label={tr.s("Profile")}
            onBack={() => {
                resumeUiSfxContext();
                playUiBackSfx(uiGain);
                closeSubscreen();
            }}
            subtitle={tr`Level ${board.level} · ${honorsEarned} of ${totalHonorUnlocks} honors · ${PROFILE_PROGRESS_COPY.sharpFloors(sharpFloors)} · stored on this device only.`}
            testId="profile-screen"
            title={tr.s("Profile")}
        >
            <dl aria-label={tr.s("Profile summary")} className={styles.summary} data-testid="profile-summary-grid">
                {summaryRows.map((row) => (
                    <div className={styles.summaryCell} key={row.id}>
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                    </div>
                ))}
            </dl>

            <div aria-label={tr.s("Profile tiers")} className={styles.tiers} data-testid="profile-milestone-rail" role="group">
                {milestones.map((milestone) => (
                    <div className={styles.tier} data-status={milestone.status} key={milestone.tier}>
                        <span className={styles.tierLevel}>{tr.s("Lv")} {milestone.level}</span>
                        <strong className={styles.tierTitle}>{milestone.label}</strong>
                        <span className={styles.tierNote}>
                            {milestone.status === 'current'
                                ? tr.s('Current')
                                : milestone.status === 'reached'
                                  ? tr.s('Reached')
                                  : tr`${milestone.marksRequired} honor marks`}
                        </span>
                    </div>
                ))}
            </div>

            <section aria-label={PROFILE_LEDGER_COPY.label} className={styles.ledger} data-testid="profile-ledger">
                <div className={styles.ledgerHeader}>
                    <h2 className={styles.ledgerHeading}>{PROFILE_LEDGER_COPY.label}</h2>
                    {ledgerView === 'runs' && replayRecord.runsEnded > 0 ? (
                        <span className={styles.ledgerNote} data-testid="profile-replay-record">
                            {RUN_HISTORY_COPY.replayed(replayRecord.replays, replayRecord.runsEnded)}
                        </span>
                    ) : null}
                    {ledgerView === 'trends' && runTrends.runs > 0 ? (
                        <span className={styles.ledgerNote} data-testid="profile-run-trends-count">
                            {RUN_TRENDS_COPY.runs(runTrends.runs)}
                            {runTrends.practiceExcluded > 0
                                ? ` · ${RUN_TRENDS_COPY.practiceExcluded(runTrends.practiceExcluded)}`
                                : ''}
                        </span>
                    ) : null}
                    {ledgerView === 'runs' && dailyRecord.daysPlayed > 0 ? (
                        <span className={styles.ledgerNote} data-testid="profile-daily-seed-record">
                            {DAILY_SEED_COPY.profileLine(dailyRecord)}
                        </span>
                    ) : null}
                    {ledgerView === 'runs' && weeklyRecord.daysPlayed > 0 ? (
                        <span className={styles.ledgerNote} data-testid="profile-weekly-trial-record">
                            {WEEKLY_TRIAL_COPY.profileLine(weeklyRecord)}
                        </span>
                    ) : null}
                    {ledgerView === 'runs' && trialsPlayed ? (
                        <button
                            aria-label={TRIAL_CALENDAR_COPY.openAria()}
                            className={styles.ledgerLink}
                            data-testid="profile-trial-calendar-open"
                            onClick={() => {
                                resumeUiSfxContext();
                                playUiClickSfx(uiGain);
                                setCalendarOpenedAt(Date.now());
                            }}
                            type="button"
                        >
                            {TRIAL_CALENDAR_COPY.open()}
                        </button>
                    ) : null}
                    {ledgerView === 'runs' && challengesDone > 0 ? (
                        <span className={styles.ledgerNote} data-testid="profile-challenges-record">
                            {`${CHALLENGE_COPY.title()}: ${CHALLENGE_COPY.progress(challengesDone, AUTHORED_CHALLENGES.length)}`}
                        </span>
                    ) : null}
                    <div aria-label={PROFILE_LEDGER_COPY.tabAriaLabel} className={styles.ledgerTabs} role="tablist">
                        {PROFILE_LEDGER_VIEWS.map((view) => (
                            <button
                                aria-selected={ledgerView === view}
                                className={styles.ledgerTab}
                                data-selected={ledgerView === view}
                                data-testid={`profile-ledger-${view}`}
                                key={view}
                                onClick={() => {
                                    resumeUiSfxContext();
                                    playUiClickSfx(uiGain);
                                    setLedgerView(view);
                                }}
                                role="tab"
                                type="button"
                            >
                                {PROFILE_LEDGER_COPY.tab[view]}
                            </button>
                        ))}
                    </div>
                </div>
                {ledgerView === 'progress' ? (
                    <FittedGrid
                        ariaLabel={PROFILE_PROGRESS_COPY.label}
                        emptyState={PROFILE_PROGRESS_COPY.noRows}
                        items={progressRows}
                        itemNoun="entries"
                        keyForItem={(row) => `${row.source}:${row.id}`}
                        minColumnWidth={220}
                        renderItem={(row: LocalProgressRegistryRow) => (
                            <article className={styles.progressCard} data-status={row.status}>
                                <span className={styles.progressKicker}>{PROFILE_PROGRESS_SOURCE_LABEL[row.source]}</span>
                                <strong className={styles.progressTitle}>{row.title}</strong>
                                <span className={styles.progressMeta}>
                                    {PROFILE_PROGRESS_STATUS_LABEL[row.status]} · {row.progressLabel}
                                </span>
                            </article>
                        )}
                        resetKey="progress"
                        rowHeight={progressRowHeight}
                        testId="profile-progress-grid"
                    />
                ) : ledgerView === 'trends' ? (
                    <FittedGrid
                        ariaLabel={RUN_TRENDS_COPY.label}
                        emptyState={RUN_TRENDS_COPY.empty}
                        items={trendSeries}
                        itemNoun="trends"
                        keyForItem={(series) => series.metric}
                        minColumnWidth={trendColumnWidth}
                        renderItem={(series: RunTrendSeries) => {
                            const format = (value: number): string => formatRunTrendValue(series.metric, value);
                            const title = RUN_TRENDS_COPY.title[series.metric];
                            return (
                                <article
                                    className={styles.trendCard}
                                    data-metric={series.metric}
                                    data-testid={`profile-run-trend-${series.metric}`}
                                >
                                    <div className={styles.trendTop}>
                                        <strong className={styles.trendTitle}>{title}</strong>
                                        <span className={styles.trendHint}>{RUN_TRENDS_COPY.hint[series.metric]}</span>
                                    </div>
                                    {series.known === 0 ? (
                                        <span className={styles.historyDate}>{RUN_TRENDS_COPY.notRecorded}</span>
                                    ) : (
                                        <>
                                            <RunTrendSparkline
                                                ariaLabel={RUN_TRENDS_COPY.chartAriaLabel(
                                                    title,
                                                    series.points
                                                        .map((value) => (value === null ? RUN_TRENDS_COPY.notRecordedValue : format(value)))
                                                        .join(', ')
                                                )}
                                                points={series.points}
                                                testId={`profile-run-trend-chart-${series.metric}`}
                                            />
                                            <span className={styles.historyResult}>
                                                {RUN_TRENDS_COPY.stats(
                                                    format(series.latest ?? 0),
                                                    format(series.average ?? 0),
                                                    format(series.best ?? 0)
                                                )}
                                            </span>
                                            <span className={styles.historyDate} data-testid={`profile-run-trend-compare-${series.metric}`}>
                                                {series.comparison
                                                    ? RUN_TRENDS_COPY.comparison(
                                                          series.comparison.size,
                                                          format(series.comparison.recentAverage),
                                                          format(series.comparison.earlierAverage)
                                                      )
                                                    : RUN_TRENDS_COPY.noComparison}
                                            </span>
                                        </>
                                    )}
                                </article>
                            );
                        }}
                        resetKey="trends"
                        rowHeight={trendRowHeight}
                        testId="profile-run-trends"
                    />
                ) : ledgerView === 'records' ? (
                    <FittedGrid
                        ariaLabel={MODE_RECORDS_COPY.label}
                        emptyState={MODE_RECORDS_COPY.empty}
                        items={modeRecords}
                        itemNoun="records"
                        keyForItem={(record) => record.mode}
                        minColumnWidth={240}
                        renderItem={(record: ModeRecord) => (
                            <article className={styles.ledgerCard}>
                                <strong className={styles.historyMode}>{record.mode}</strong>
                                <span className={styles.historyResult}>
                                    {MODE_RECORDS_COPY.result(record.totalScore, record.highestLevel)}
                                </span>
                                {MODE_RECORDS_COPY.chain(record.bestChain, record.biggestChunk) ? (
                                    <span className={styles.historyResult} data-testid="profile-mode-record-chain">
                                        {MODE_RECORDS_COPY.chain(record.bestChain, record.biggestChunk)}
                                    </span>
                                ) : null}
                                <span className={styles.historyDate}>{MODE_RECORDS_COPY.runs(record.runs)}</span>
                            </article>
                        )}
                        resetKey="records"
                        rowHeight={92}
                        testId="profile-mode-records"
                    />
                ) : (
                    <FittedGrid
                        ariaLabel={RUN_HISTORY_COPY.label}
                        emptyState={RUN_HISTORY_COPY.empty}
                        items={runHistory}
                        itemNoun="runs"
                        keyForItem={(record) => `${record.endedAtIso}:${record.mode}`}
                        minColumnWidth={240}
                        renderItem={(record: RunHistoryRecord) => (
                            <article className={styles.ledgerCard}>
                                {/*
                                 * The badge sits beside the name rather than inside it: the name
                                 * ellipsises a long mode away, and a box that clips its overflow
                                 * was cutting the badge off at the narrowest width.
                                 */}
                                <div className={styles.ledgerCardTop}>
                                    <strong className={styles.historyMode}>{record.mode}</strong>
                                    {bestRecordedScore > 0 && record.totalScore === bestRecordedScore ? (
                                        <span
                                            aria-label={RUN_HISTORY_COPY.bestAriaLabel}
                                            className={styles.historyBest}
                                            data-testid="profile-run-history-best"
                                            role="img"
                                        >
                                            {RUN_HISTORY_COPY.best}
                                        </span>
                                    ) : null}
                                    {record.assisted ? (
                                        <span
                                            aria-label={RUN_HISTORY_COPY.assistedAriaLabel}
                                            className={styles.historyBest}
                                            data-testid="profile-run-history-assisted"
                                            role="img"
                                        >
                                            {RUN_HISTORY_COPY.assisted}
                                        </span>
                                    ) : null}
                                </div>
                                <span className={styles.historyResult}>{RUN_HISTORY_COPY.result(record)}</span>
                                <div className={styles.ledgerCardFoot}>
                                    <span className={styles.historyDate}>{formatRunHistoryDate(record.endedAtIso)}</span>
                                    {record.shareKey === null ? null : (
                                        <UiButton
                                            aria-label={RUN_HISTORY_COPY.copyAriaLabel(record)}
                                            data-testid="profile-run-history-copy"
                                            onClick={() => {
                                                resumeUiSfxContext();
                                                playUiClickSfx(uiGain);
                                                setCopiedRunKey(record.shareKey);
                                                copyToClipboard(record.shareKey ?? '');
                                            }}
                                            size="sm"
                                            type="button"
                                            variant="secondary"
                                        >
                                            {copiedRunKey === record.shareKey && copyState === 'copied'
                                                ? RUN_HISTORY_COPY.copyDone
                                                : copiedRunKey === record.shareKey && copyState === 'failed'
                                                  ? RUN_HISTORY_COPY.copyFailed
                                                  : RUN_HISTORY_COPY.copy}
                                        </UiButton>
                                    )}
                                </div>
                            </article>
                        )}
                        resetKey="runs"
                        rowHeight={92}
                        testId="profile-run-history"
                    />
                )}
            </section>

            {calendarOpenedAt !== null ? (
                <TrialCalendarSheet
                    initialTab={dailyRecord.daysPlayed > 0 ? 'days' : 'weeks'}
                    nowMs={calendarOpenedAt}
                    onClose={() => {
                        resumeUiSfxContext();
                        playUiBackSfx(uiGain);
                        setCalendarOpenedAt(null);
                    }}
                    saveData={saveData}
                />
            ) : null}

            <div className={styles.footer}>
                {nextObjective ? (
                    <p className={styles.nextGoal} data-testid="profile-objective-board">
                        <span className={styles.nextGoalLabel}>{tr.s("Next goal")}</span>
                        <strong>{nextObjective.title}</strong> {nextObjective.description}
                    </p>
                ) : null}
                {readyReward ? (
                    <UiButton
                        data-testid="profile-claim-reward"
                        onClick={() => {
                            resumeUiSfxContext();
                            playUiClickSfx(uiGain);
                            claimMetaProgressionReward(readyReward.id);
                        }}
                        size="lg"
                        type="button"
                        variant="primary"
                    >
                        {tr.s("Claim")} {readyReward.title}
                    </UiButton>
                ) : null}
            </div>
        </MetaShell>
    );
};

export default ProfileScreen;
