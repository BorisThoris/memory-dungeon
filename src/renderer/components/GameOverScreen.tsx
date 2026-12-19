import { tr } from '../../shared/i18n';
import { summarizeDescent } from '../../shared/descent-run-summary';
import { normalizeDescentRecord } from '../../shared/descent-record';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACHIEVEMENTS } from '../../shared/achievements';
import { achievementArtUrl } from '../assets/ui/achievements/achievementArt';
import { chainMeter } from '../../shared/chain-tier-rules';
import { getActiveContentLock } from '../../shared/content-lock-state';
import { MUTATOR_CATALOG } from '../../shared/game-catalog';
import { MutatorGlyph } from '../ui/inkGlyphs';
import { getSteamStorePageUrl } from '../steamStorePage';
import type { MutatorId, RunState } from '../../shared/contracts';
import { getGameOverNextRunRows } from '../../shared/game-over-next-run';
import { endgameChaseRows, showsEndgameChase, wardenEpilogue } from '../../shared/endgame-chase';
import { useShallow } from 'zustand/react/shallow';
import { playComboStageSfx, sfxGainFromSettings } from '../audio/gameSfx';
import { playGameOverOpenSfx, playUiBackSfx, playUiCopySfx, resumeUiSfxContext, uiSfxGainFromSettings } from '../audio/uiSfx';
import { achievementsNote, gameOverScreenCopy, runEndReasonLine, wardenEndLine, descentEndLine, descentFirstsLine } from '../copy/gameOverScreen';
import { personalBestResult } from '../../shared/personal-best';
import { runDeathCause, runDeathCauseText } from '../../shared/run-death-cause';
import { describeRematchComparison } from '../../shared/run-history-log';
import { buildRunShareText } from '../../shared/run-share-text';
import { describeRunShareKey, encodeRunShareKey } from '../../shared/run-share-key';
import { runStartingKit, startingKit } from '../../shared/starting-kit-rules';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { useEscapeLeaves } from '../hooks/useEscapeLeaves';
import { useViewportSize } from '../hooks/useViewportSize';
import { usePlatformTiltField } from '../platformTilt/usePlatformTiltField';
import { Eyebrow, Panel, StatTile, UiButton } from '../ui';
import { RunEndStamp, type RunEndStampAction } from './RunEndStamp';
import { RunEndCinematic } from './RunEndCinematic';
import { RunShareImageButton } from './RunShareImageButton';
import { RUN_END_STAMP_COPY } from '../copy/runEndStamp';
import { useAppStore } from '../store/useAppStore';
import { CathedralScene } from './CathedralScene';
import MainMenuBackground from './MainMenuBackground';
import styles from './GameOverScreen.module.css';
import { GlobalRecordResult } from './GlobalRecord';
import { GAME_OVER_LABELS } from '../copy/screenCopy';
import { PASS_AND_PLAY_COPY } from '../copy/passAndPlay';
import { DREAD_HUD_COPY } from '../copy/realmCopy';
import { dreadForRun, dreadTier } from '../../shared/dread-rules';
import { isPassAndPlayRun, resolvePassAndPlayOutcome } from '../../shared/pass-and-play-rules';
import { discoveryAt } from '../../shared/run-signature-rules';
import { GATE_OMEN_COPY } from '../copy/verbArrivalCopy';
import { markRateAsked, ratePromptFor } from '../rateGame';
import { fullGameLedgerLine } from '../copy/fullGameLedgerCopy';
import { CHALLENGE_COPY, trialCopyFor, trialResultHeading } from '../copy/trialsCopy';
import { authoredChallenge, challengeCompletedBy } from '../../shared/authored-challenges';
import { isCountedTrialRun } from '../../shared/daily-seed';
import { DailyBoard } from './DailyBoard';

interface GameOverScreenProps {
    run: RunState;
}

const mutatorLabel = (id: MutatorId): string => MUTATOR_CATALOG[id].title;

const runModeIdentityLine = (summary: NonNullable<RunState['lastRunSummary']>): string => {
    if (summary.activeContract?.noShuffle) {
        return gameOverScreenCopy.modeIdentity.scholar;
    }
    if (summary.activeContract?.maxPinsTotalRun != null) {
        return gameOverScreenCopy.modeIdentity.pinVow;
    }
    if (summary.wildMenuRun) {
        return gameOverScreenCopy.modeIdentity.wild;
    }
    if (summary.practiceMode) {
        return gameOverScreenCopy.modeIdentity.practice;
    }
    return gameOverScreenCopy.modeIdentity.classic;
};

const runModeHeading = (summary: NonNullable<RunState['lastRunSummary']>): string => {
    if (summary.activeContract?.noShuffle) {
        return gameOverScreenCopy.runModeHeadings.scholar;
    }
    if (summary.activeContract?.maxPinsTotalRun != null) {
        return gameOverScreenCopy.runModeHeadings.pinVow;
    }
    if (summary.wildMenuRun) {
        return gameOverScreenCopy.runModeHeadings.wild;
    }
    return summary.practiceMode
        ? gameOverScreenCopy.runModeHeadings.practice
        : gameOverScreenCopy.runModeHeadings.classic;
};

const GameOverScreen = ({ run }: GameOverScreenProps) => {
    const shellRef = useRef<HTMLElement | null>(null);
    const { height, width } = useViewportSize();
    const { dailyBoardResult, goToMenu, restartRun, runStartSaveData, saveData, settings, startSharedRun } = useAppStore(
        useShallow((state) => ({
            dailyBoardResult: state.dailyBoardResult,
            goToMenu: state.goToMenu,
            restartRun: state.restartRun,
            startSharedRun: state.startSharedRun,
            runStartSaveData: state.runStartSaveData,
            saveData: state.saveData,
            settings: state.settings
        }))
    );
    const { tiltRef: fieldTiltRef } = usePlatformTiltField({
        enabled: true,
        reduceMotion: settings.reduceMotion,
        surfaceRef: shellRef,
        strength: 1
    });
    const summary = run.lastRunSummary;
    const rematchComparison = describeRematchComparison(run, runStartSaveData?.runHistory);
    const passAndPlayOutcome = isPassAndPlayRun(run.passAndPlay) ? resolvePassAndPlayOutcome(run.passAndPlay) : null;

    const politeRunSummaryText = useMemo(
        () =>
            summary
                ? gameOverScreenCopy.politeRunSummary(summary.totalScore, summary.highestLevel, runEndReasonLine(summary))
                : '',
        [summary]
    );
    /*
     * The status region mounts empty and is filled a tick later. A live region that arrives in the
     * DOM already holding its text is not a change, and screen readers are entitled to say nothing
     * about it - which is how this screen could open in silence.
     */
    const [spokenRunSummary, setSpokenRunSummary] = useState('');
    /*
     * The end is a cut-scene first (`RunEndCinematic`): the verdict plastered across the screen,
     * then the choices. The ledger of numbers is one of those choices, not the page you land on.
     */
    const [page, setPage] = useState<'cinematic' | 'record'>('cinematic');
    useEffect(() => {
        if (page === 'record') shellRef.current?.querySelector('h1')?.focus({ preventScroll: true });
    }, [page]);
    useEffect(() => {
        const timer = window.setTimeout(() => setSpokenRunSummary(politeRunSummaryText), 0);
        return () => window.clearTimeout(timer);
    }, [politeRunSummaryText]);
    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);

    /*
     * B goes back to the menu, the route `NAVIGATION_ROUTE_CONTRACTS` already documents for
     * gameOver. The run is already over, so there is nothing here to lose by leaving - and Play
     * again stays a deliberate press rather than something back could trip.
     */
    const leaveToMenu = useCallback((): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
        goToMenu();
    }, [goToMenu, uiGain]);
    useEscapeLeaves(leaveToMenu);

    const { copy: copyToClipboard, state: copyState } = useCopyToClipboard();
    const runShare = buildRunShareText(run);
    const copyResultLabel =
        copyState === 'copied'
            ? gameOverScreenCopy.copyResultDone
            : copyState === 'failed'
              ? gameOverScreenCopy.copyResultFailed
              : gameOverScreenCopy.copyResultLabel;
    const copyRunResult = (): void => {
        resumeUiSfxContext();
        playUiCopySfx(uiGain);
        copyToClipboard(runShare.text);
    };
    /*
     * The rematch (thesis §56.3): the same board again, seed and rules and all. "I know this
     * board now" is the cheapest reason to go again, and it is the honest one: nothing is granted,
     * the record stands, the player just gets to prove they learned it. It rides the share key,
     * which already reproduces a run exactly, so a rematch and a shared run can never disagree.
     */
    const rematch = isPassAndPlayRun(run.passAndPlay) ? null : describeRunShareKey(run);
    const rematchKey = rematch && 'key' in rematch ? encodeRunShareKey(rematch.key) : null;
    // The starting kit is a run input (`starting-kit-rules.ts`): the result says which one the run was played with.
    const startingKitTitle = startingKit(runStartingKit(run))?.title ?? null;
    const startRematch = (): void => {
        if (rematchKey === null) {
            return;
        }
        resumeUiSfxContext();
        startSharedRun(rematchKey);
    };
    const contentLock = getActiveContentLock();
    const steamStoreUrl = getSteamStorePageUrl();
    // One quiet link to the store, once per device, after a run worth rating (rateGame.ts). Decided on
    // arrival so a re-render does not take it away; marked asked as soon as it is shown.
    const [ratePrompt] = useState(() => {
        const finished = saveData.playerStats?.runsFinished ?? 0;
        return ratePromptFor({
            wardenCleared: summary?.runEndReason === 'warden_cleared',
            runsFinished: finished,
            counted: runStartSaveData != null && finished === (runStartSaveData.playerStats?.runsFinished ?? 0) + 1
        });
    });
    useEffect(() => {
        if (ratePrompt) markRateAsked();
    }, [ratePrompt]);

    useEffect(() => {
        resumeUiSfxContext();
        playGameOverOpenSfx(uiGain);
    }, [uiGain]);

    if (!summary) {
        return null;
    }

    const unlockedAchievements = summary.unlockedAchievements
        .map((achievementId) => ACHIEVEMENTS.find((achievement) => achievement.id === achievementId))
        .filter((achievement): achievement is (typeof ACHIEVEMENTS)[number] => Boolean(achievement));

    const nextRunRows = getGameOverNextRunRows(run, saveData, runStartSaveData ?? undefined);
    const personalBest = personalBestResult({
        achievementsEnabled: summary.achievementsEnabled,
        saveAtRunStart: runStartSaveData,
        summary
    });
    const mutatorChips = summary.activeMutators?.map((id) => ({ id, label: mutatorLabel(id) })) ?? [];
    const curioChips = gameOverScreenCopy.curioChips(run);
    // How bad the dungeon had become where the run ended: the run bar's own table (`dread-rules.ts`).
    const dreadReached = isPassAndPlayRun(run.passAndPlay) ? null : dreadTier(dreadForRun(run));
    const stampActions: RunEndStampAction[] = [
        { id: 'play-again', label: RUN_END_STAMP_COPY.playAgain, ariaLabel: gameOverScreenCopy.playAgainAriaLabel, testId: 'game-over-play-again', onClick: restartRun },
        ...(rematchKey !== null
            ? [{ id: 'rematch' as const, label: RUN_END_STAMP_COPY.rematch, ariaLabel: gameOverScreenCopy.rematchAriaLabel, testId: 'game-over-rematch', onClick: startRematch }]
            : []),
        { id: 'main-menu', label: RUN_END_STAMP_COPY.mainMenu, ariaLabel: gameOverScreenCopy.mainMenuAriaLabel, onClick: leaveToMenu }
    ];
    // R12 (`run-death-cause.ts`): a death says what ended it, with the run's numbers, and what in reach would have helped.
    const deathCause = run.runEndReason === summary.runEndReason ? runDeathCause(run) : null;
    const deathLine = deathCause ? runDeathCauseText(deathCause) : null;
    const endReasonLine = deathLine?.cause ?? runEndReasonLine(summary);
    const wardenLine = wardenEndLine(summary, run);
    // The Descent's place (DGE-007): the act, the distance to the next boss, and the firsts against the record at the start.
    const descent = isPassAndPlayRun(run.passAndPlay)
        ? null
        : summarizeDescent(run, runStartSaveData?.playerStats?.descent ? normalizeDescentRecord(runStartSaveData.playerStats.descent) : null);
    const firstsLine = descent ? descentFirstsLine(descent) : null;
    // What waits below (`endgame-chase.ts`): after the Warden falls, its epilogue for this Depth and what to chase next.
    const chaseShown = showsEndgameChase(run);
    const epilogueLine = chaseShown ? wardenEpilogue(run) : null;
    const chaseRows = chaseShown ? endgameChaseRows(run, saveData) : [];
    // The dungeon remembers (`run-signature-rules.ts`): the run that took the profile to a discovery says what the next one holds.
    const runsFinished = saveData.playerStats?.runsFinished ?? 0;
    const countedThisRun = runStartSaveData != null && runsFinished === (runStartSaveData.playerStats?.runsFinished ?? 0) + 1;
    const discovery = countedThisRun ? discoveryAt(runsFinished) : null;
    const discoveryLine = discovery ? GATE_OMEN_COPY.discovered(discovery.omen, discovery.secondOmen) : null;
    // The nave the run ends in burns at the best chain the run actually reached, measured on the
    // meter's own scale rather than a second one invented here: the board is gone, so the streak
    // goes against the standard Fever rung. A run that never chained ends on guttering candles.
    const endingHeat = chainMeter(summary.bestStreak).fill;
    // Today's descent (`daily-seed.ts`): the day, and where the counted attempt landed once Steam answers.
    const daily = run.dailySeed ?? null;
    // The day's or the week's trial (`daily-seed.ts`): one record and one board, its words by the key.
    const DAILY_SEED_COPY = trialCopyFor(daily?.dateKey ?? '');
    const dailyCounted = daily !== null && isCountedTrialRun(run);
    // An authored challenge (`authored-challenges.ts`): named, and whether this run completed it.
    const challenge = authoredChallenge(run.challengeId);
    const challengeLine = challenge ? (challengeCompletedBy(run) ? CHALLENGE_COPY.resultCompleted(challenge.name) : CHALLENGE_COPY.resultOpen(challenge.name)) : null;
    const dailyRank = dailyCounted && dailyBoardResult?.dateKey === daily.dateKey ? dailyBoardResult : null;
    const dailyLine = daily === null
        ? null
        : !dailyCounted
          ? DAILY_SEED_COPY.resultReplay()
          : summary.assisted
            ? DAILY_SEED_COPY.resultAssisted()
            : dailyRank
              ? `${DAILY_SEED_COPY.resultCounted()} ${DAILY_SEED_COPY.resultRank(dailyRank.rank, dailyRank.entries)}`
              : `${DAILY_SEED_COPY.resultCounted()} ${DAILY_SEED_COPY.resultLocal()}`;

    return (
        <section className={styles.shell} ref={shellRef}>
            {/* Pixel art: the pixel hall below is the whole backdrop; the soft glow field would blur it. */}
            {settings.pixelArt === true ? null : <MainMenuBackground
                fieldTiltRef={fieldTiltRef}
                graphicsQuality={settings.graphicsQuality}
                height={height}
                reduceMotion={settings.reduceMotion}
                width={width}
            />}
            <div aria-hidden="true" className={styles.sceneLayer}>
                <CathedralScene
                    heat={endingHeat}
                    mood="ended"
                    quality={settings.graphicsQuality}
                    reduceMotion={settings.reduceMotion}
                />
            </div>
            <div className={styles.scrim} />
            <GlobalRecordResult key={`${run.runSeed}:${summary.totalScore}:${summary.highestLevel}`} score={summary.totalScore} resultKey={`${run.runSeed}:${summary.totalScore}:${summary.highestLevel}`}
                eligible={!summary.practiceMode && !summary.assisted && !run.debugUsed && (summary.achievementsEnabled || passAndPlayOutcome !== null)}
                evidence={{ floor: summary.highestLevel, shareKey: rematchKey, rules: summary.runRulesVersion ?? null }} />
            <p
                aria-atomic="true"
                aria-label={tr.s("Run summary announcement")}
                aria-live="polite"
                className={styles.visuallyHidden}
                role="status"
            >
                {spokenRunSummary}
                {rematchComparison}
            </p>

            {page === 'cinematic' ? (
                <RunEndCinematic
                    comparison={rematchComparison}
                    deathLine={deathLine}
                    actions={[
                        ...stampActions,
                        { id: 'record', label: RUN_END_STAMP_COPY.record, ariaLabel: gameOverScreenCopy.recordAriaLabel, testId: 'run-end-cinematic-record', onClick: () => setPage('record') }
                    ]}
                    personalBest={personalBest}
                    reason={summary.runEndReason}
                    onReplayStamp={(stage) => playComboStageSfx(sfxGainFromSettings(settings.masterVolume, settings.sfxVolume), stage)}
                    reduceMotion={settings.reduceMotion}
                    runSeed={run.runSeed}
                    summary={summary}
                />
            ) : (
            <div className={styles.foreground}>
                {/* The result the table came for, above the run's own numbers: at a shared device
                    the first question is who won, and only then how the run went. */}
                {passAndPlayOutcome ? (
                    <section
                        aria-label={PASS_AND_PLAY_COPY.standingsLabel}
                        className={styles.passAndPlay}
                        data-testid="game-over-pass-and-play"
                    >
                        <strong className={styles.passAndPlayTitle} data-testid="game-over-pass-and-play-result">
                            {passAndPlayOutcome.tied
                                ? PASS_AND_PLAY_COPY.drawTitle
                                : PASS_AND_PLAY_COPY.winnerTitle(passAndPlayOutcome.winners[0]?.label ?? '')}
                        </strong>
                        {passAndPlayOutcome.tied ? <span>{PASS_AND_PLAY_COPY.drawBody}</span> : null}
                        <ol className={styles.passAndPlayStandings}>
                            {passAndPlayOutcome.standings.map((row) => (
                                <li
                                    className={styles.passAndPlayStanding}
                                    data-testid={`game-over-standing-${row.seat.id}`}
                                    data-winner={row.winner ? 'true' : 'false'}
                                    key={row.seat.id}
                                >
                                    <span>
                                        {row.seat.label}
                                        {row.seat.bestChain > 0 ? (
                                            <span
                                                className={styles.passAndPlayStandingChain}
                                                data-testid={`game-over-standing-${row.seat.id}-chain`}
                                            >
                                                {' · '}
                                                {PASS_AND_PLAY_COPY.seatChainNote(row.seat.bestChain)}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span>{row.seat.score.toLocaleString()}</span>
                                </li>
                            ))}
                        </ol>
                        <span className={styles.passAndPlayNote}>{PASS_AND_PLAY_COPY.notRecordedNote}</span>
                    </section>
                ) : null}

                <div className={styles.layout}>
                    <Panel aria-label={GAME_OVER_LABELS.region} className={styles.heroPanel} data-testid="game-over-above-fold-summary" padding="lg" variant="strong">
                        {/* Outcome and next action share one layout on desktop and mobile. */}
                        <RunEndStamp
                            actions={stampActions}
                            showFlourish={false}
                            eyebrow={
                                <Eyebrow data-testid="game-over-mode-heading">
                                    {gameOverScreenCopy.heroEyebrow} · {runModeHeading(summary)}
                                </Eyebrow>
                            }
                            personalBest={personalBest}
                            reason={summary.runEndReason}
                            reduceMotion={settings.reduceMotion}
                            runSeed={run.runSeed}
                            summary={summary}
                        />
                        {daily ? (
                            <p className={styles.copy} data-daily-counted={dailyCounted ? 'true' : 'false'} data-testid="game-over-daily-seed">
                                <strong>{trialResultHeading(daily.dateKey)}</strong>
                                <br />
                                {dailyLine}
                            </p>
                        ) : null}
                        {challengeLine ? (
                            <p className={styles.copy} data-challenge-completed={challengeCompletedBy(run) ? 'true' : 'false'} data-testid="game-over-challenge">
                                {challengeLine}
                            </p>
                        ) : null}
                        {/* The counted day's board, read again once Steam has taken the upload (its rank arriving). */}
                        {daily && dailyCounted ? (
                            <DailyBoard
                                dateKey={daily.dateKey}
                                refreshKey={dailyRank ? `${dailyRank.rank}:${dailyRank.entries}` : ''}
                                rulesVersion={summary?.runRulesVersion ?? run.runRulesVersion}
                                testId="game-over-daily-board"
                            />
                        ) : null}
                        {/* How it ended, before how far it got: the one fact this screen has that the run bar did not. */}
                        {endReasonLine ? (
                            <p className={styles.copy} data-testid="game-over-end-reason">
                                {endReasonLine}
                            </p>
                        ) : null}
                        {deathLine?.help ? (
                            <p className={styles.copy} data-testid="game-over-death-help">
                                {deathLine.help}
                            </p>
                        ) : null}
                        {descent ? (
                            <p className={styles.copy} data-testid="game-over-descent">
                                {descentEndLine(descent)}
                            </p>
                        ) : null}
                        {firstsLine ? (
                            <p className={styles.copy} data-testid="game-over-firsts">
                                {firstsLine}
                            </p>
                        ) : null}
                        {discoveryLine ? (
                            <p className={styles.copy} data-testid="game-over-discovery">
                                {discoveryLine}
                            </p>
                        ) : null}
                        {wardenLine ? (
                            <p className={styles.copy} data-testid="game-over-warden">
                                {wardenLine}
                            </p>
                        ) : null}
                        {epilogueLine ? (
                            <p className={styles.epilogue} data-testid="game-over-epilogue">
                                {epilogueLine}
                            </p>
                        ) : null}
                        {/* Old summaries may not include an ending reason. */}
                        {endReasonLine ? null : (
                            <p className={styles.copy}>{gameOverScreenCopy.floorCaption(summary.highestLevel)}</p>
                        )}
                        <div className={styles.summaryGrid}>
                            <StatTile
                                density="minimal"
                                label={gameOverScreenCopy.statLabels.bestStreak}
                                value={summary.bestStreak}
                            />
                            <StatTile
                                density="minimal"
                                label={gameOverScreenCopy.statLabels.perfectFloors}
                                value={summary.perfectClears}
                            />
                            <StatTile
                                density="minimal"
                                label={gameOverScreenCopy.statLabels.largestBreak}
                                value={gameOverScreenCopy.largestBreakValue(summary.biggestChunk ?? 0)}
                            />

                        </div>

                        {rematchComparison ? <p className={styles.personalBest} data-testid="rematch-comparison">{rematchComparison}</p> : null}
                        {startingKitTitle ? (
                            <p className={styles.copy} data-testid="game-over-starting-kit">{gameOverScreenCopy.startingKitRun(startingKitTitle)}</p>
                        ) : null}
                        {summary.assisted ? (
                            <p className={styles.copy} data-testid="game-over-assisted">{gameOverScreenCopy.assistedRun}</p>
                        ) : null}
                        {ratePrompt ? (
                            <p className={styles.copy} data-testid="game-over-rate">
                                <a className={styles.wishlistLink} href={ratePrompt.url} rel="noopener noreferrer" target="_blank">
                                    {ratePrompt.store === 'play' ? gameOverScreenCopy.rateOnPlay : gameOverScreenCopy.rateOnSteam}
                                </a>
                            </p>
                        ) : null}
                        {personalBest === null ? null : (
                            <p
                                className={styles.personalBest}
                                data-personal-best={personalBest}
                                data-testid="game-over-personal-best"
                            >
                                {personalBest === 'beaten'
                                    ? gameOverScreenCopy.personalBestBeaten
                                    : gameOverScreenCopy.personalBestMatched}
                            </p>
                        )}
                        {/* What waits below (`endgame-chase.ts`): in the panel a player reads, not behind Run details. */}
                        {chaseRows.length > 0 ? (
                            <section aria-label={tr.s('What waits below')} className={styles.chase} data-testid="game-over-chase">
                                <span className={styles.panelKicker}>{tr.s('What waits below')}</span>
                                <div className={styles.nextRunGrid}>
                                    {chaseRows.map((row) => (
                                        <div className={styles.nextRunCard} data-chase-row={row.id} key={row.id}>
                                            <strong>{row.title}</strong>
                                            <span>{row.value}</span>
                                            <p>{row.detail}</p>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                    </Panel>

                    <details className={styles.runDetails} data-testid="game-over-run-details">
                        <summary>{tr.s("Run details")}</summary>
                        <div className={styles.detailsBody}>
                            {/* The rules this run ran under: a fact the score means nothing without. */}
                            <p className={styles.copy} data-testid="game-over-mode-identity">
                                {runModeIdentityLine(summary)}
                            </p>

                            {mutatorChips.length > 0 ? (
                                <div className={styles.metaStrip} data-testid="game-over-meta-strip">
                                    {mutatorChips.map(({ id, label }) => (
                                        <span className={styles.metaChip} data-testid="game-over-mutator-chip" key={id}>
                                            <MutatorGlyph id={id} />
                                            {label}
                                        </span>
                                    ))}
                                </div>
                            ) : null}

                            {dreadReached ? (
                                <div className={styles.metaStrip} data-testid="game-over-dread">
                                    <span className={styles.metaChip}>{DREAD_HUD_COPY.results(dreadReached.tier.name, dreadReached.beyond)}</span>
                                </div>
                            ) : null}

                            {curioChips.length > 0 ? (
                                <div className={styles.metaStrip} data-testid="game-over-curio-strip">
                                    {curioChips.map((label) => (
                                        <span className={styles.metaChip} key={label}>
                                            {label}
                                        </span>
                                    ))}
                                </div>
                            ) : null}

                                <StatTile
                                    density="minimal"
                                    label={gameOverScreenCopy.statLabels.bestScore}
                                    value={summary.bestScore.toLocaleString()}
                                />
                            <p className={styles.note}>
                                {achievementsNote({
                                    achievementsEnabled: summary.achievementsEnabled,
                                    practiceMode: summary.practiceMode,
                                    sharedTable: passAndPlayOutcome !== null,
                                    testPace: run.descentPace === 'fast',
                                    powersUsed: run.powersUsedThisRun === true
                                })}
                            </p>
                            <div className={styles.actionButtons}>
                                <UiButton
                                    fullWidth
                                    aria-label={gameOverScreenCopy.copyResultAriaLabel}
                                    data-copy-state={copyState}
                                    data-testid="game-over-copy-result"
                                    disabled={!runShare.shareable}
                                    onClick={copyRunResult}
                                    size="lg"
                                    title={runShare.text}
                                    variant="secondary"
                                >
                                    {copyResultLabel}
                                </UiButton>
                                <RunShareImageButton onPress={() => { resumeUiSfxContext(); playUiCopySfx(uiGain); }} run={run} />
                            </div>
                            {/*
                              * Only the rows that change the next run. "Run it back" restated the
                              * mode the buttons already offer, "Build recap" restated the mutator
                              * chips above, and "Local share" printed an export string.
                              */}
                            <div className={styles.nextRunGrid} data-testid="game-over-next-run-loop">
                                {nextRunRows
                                    .filter((row) => row.id === 'chain_target' || row.id === 'next_goal')
                                    .map((row) => (
                                        <div className={styles.nextRunCard} data-next-run-row={row.id} key={row.id}>
                                            <strong>{row.title}</strong>
                                            <span>{row.value}</span>
                                            <p>{row.detail}</p>
                                        </div>
                                    ))}
                            </div>

                            {contentLock.flavour === 'demo' ? (
                                <Panel padding="lg" variant="default" data-testid="game-over-demo-ledger">
                                    <span className={styles.panelKicker}>{tr.s("The full game adds")}</span>
                                    <ul className={styles.demoLedger}>
                                        {contentLock.fullGameLedger.map((id) => (
                                            <li key={id}>{fullGameLedgerLine(id)}</li>
                                        ))}
                                    </ul>
                                    {steamStoreUrl ? (
                                        <a
                                            className={styles.wishlistLink}
                                            data-testid="game-over-wishlist"
                                            href={steamStoreUrl}
                                            rel="noopener noreferrer"
                                            target="_blank"
                                        >
                                            {tr.s("Wishlist on Steam")}
                                        </a>
                                    ) : null}
                                </Panel>
                            ) : null}
                        </div>
                    </details>
                </div>

                {unlockedAchievements.length > 0 ? (
                    <Panel className={styles.achievementPanel} padding="lg" variant="default">
                        <h2 className={styles.achievementHeading}>
                            {gameOverScreenCopy.achievementHeading}
                        </h2>
                        <ul className={styles.achievementList}>
                            {unlockedAchievements.map((achievement) => {
                                // The medallion (`achievementArt.ts`); the results screen is after the run, so it loads here.
                                const art = achievementArtUrl(achievement.id);
                                return (
                                    <li className={styles.achievementItem} data-art={art ? 'true' : undefined} key={achievement.id}>
                                        {art ? <img alt="" aria-hidden="true" className={styles.achievementArt} decoding="async" draggable={false} src={art} /> : null}
                                        <strong>{achievement.title}</strong>
                                        <span>{achievement.description}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </Panel>
                ) : null}

            </div>
            )}
        </section>
    );
};

export default GameOverScreen;
