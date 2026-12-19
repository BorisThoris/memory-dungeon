import { COMPONENT_PROSE } from '../copy/componentProse';
import { plural, tr } from '../../shared/i18n';
import { GAME_RULES_VERSION } from '../../shared/contracts';
import { legalRelicBans } from '../../shared/relic-ban-rules';
import { normalizeDescentRecord } from '../../shared/descent-record';
import { DEPTH_RUNGS, MAX_DEPTH } from '../../shared/depth-rules';
import { KIT_MARK_PLAIN, kitMarkDepth, kitMarkLine, normalizeKitMarks } from '../../shared/kit-marks-rules';
import { hasFeatOption } from '../../shared/feat-unlocks';
import { useCallback, useId, useMemo, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getChallengeModeGateRows } from '../../shared/challenge-progression';
import {
    choosePathHeroModes,
    choosePathLibraryModes,
    RUN_MODE_GROUP_LABEL,
    RUN_MODE_GROUP_ORDER,
    type RunModeDefinition,
    type RunModeGroup
} from '../../shared/run-mode-catalog';
import { passAndPlaySeatCounts } from '../../shared/pass-and-play-rules';
import { PASS_AND_PLAY_COPY } from '../copy/passAndPlay';
import { parseRunShareKey } from '../../shared/run-share-key';
import { isModePosterFallback, resolveModePosterUrl } from '../assets/ui/modeArt';
import { UI_ART } from '../assets/ui';
import {
    playMenuOpenSfx,
    playUiBackSfx,
    playUiClickSfx,
    resumeUiSfxContext,
    uiSfxGainFromSettings
} from '../audio/uiSfx';
import { useEscapeLeaves } from '../hooks/useEscapeLeaves';
import { useAppStore } from '../store/useAppStore';
import OverlayModal from './OverlayModal';
import { PortalScene } from './PortalScene';
import { DepthMark, VowGlyph } from '../ui/inkGlyphs';
import styles from './ChooseYourPathScreen.module.css';
import { useSteamTextKeyboard } from '../input/useSteamTextKeyboard';
import { CHOOSE_YOUR_PATH_COPY, CLASSIC_SETUP_COPY } from '../copy/screenCopy';
import { DEFAULT_CLASSIC_RUN_SETUP, type ClassicRunSetup } from '../../shared/classic-run-setup';
import { dailyDateKeyUtc, dailyDayOf, dailyModifiers, weeklyWeekKeyUtc } from '../../shared/daily-seed';
import { trialModifierLine, trialModifierName, trialModifiersLine, weeklyTrialModifiers } from '../../shared/trial-modifiers';
import { AUTHORED_CHALLENGES, challengeSetupLine, challengesCompleted } from '../../shared/authored-challenges';
import { COSMETIC_CATALOG } from '../../shared/cosmetics';
import { CHALLENGE_COPY, dailyModifierNote, WEEKLY_TRIAL_COPY } from '../copy/trialsCopy';
import { DAILY_SEED_COPY } from '../copy/dailySeedCopy';
import { DailyBoard } from './DailyBoard';
import { STARTING_KITS } from '../../shared/starting-kit-rules';
import StoreRelicArt from './StoreRelicArt';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { getActiveContentLock, isStartingKitInBuild } from '../../shared/content-lock-state';
import { DEMO_LOCK_COPY } from '../copy/fullGameLedgerCopy';

/**
 * Mode select as the first chapter page of the book the run is set in ("The Margin"): the
 * chapter title on one side, the roads down on the other as a numbered ladder with leader
 * rules — the recommended run first and in gold, opened out with its summary, its first-run
 * beats and its two actions; the rest of the library as one line each; and a shared run as
 * the last entry, a field to paste a key into. Each mode states what it is once; the detail
 * dialog carries everything else on demand.
 */

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'] as const;

const numeral = (index: number): string => NUMERALS[index] ?? String(index + 1);

/** Where the setup sheet's kits are a row of their art: a phone, or a window as short as a phone held sideways (the CSS's own breakpoints). */
const KIT_TILES_QUERY = '(max-width: 560px), (max-height: 480px)';
/** A phone held sideways: the setup sheet's three columns (the CSS's own breakpoint). */
const SETUP_LANDSCAPE_QUERY = '(max-height: 480px) and (orientation: landscape)';

type SetupFold = 'kits' | 'depth' | 'vows' | 'pacing';

const BackChevron = (): ReactElement => (
    <svg aria-hidden="true" className={styles.chevron} fill="none" viewBox="0 0 24 24">
        <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
);

const launchSummary = (def: RunModeDefinition, freshClassic: boolean): string =>
    freshClassic
        ? CHOOSE_YOUR_PATH_COPY.guidedBlurb
        : def.id === 'classic'
          ? CHOOSE_YOUR_PATH_COPY.dungeonBlurb
          : def.shortDescription;


/*
 * The short note beside a mode's title. It printed the group, and since the mode collapse there is
 * one group, so every row said "Core modes" - a label that told a player nothing about the row it
 * sat on. A mode's own identity tag says what sets it apart; the group is the fallback.
 */
const modeNote = (def: RunModeDefinition): string => def.identityTag ?? RUN_MODE_GROUP_LABEL[def.group];

const ChooseYourPathScreen = (): ReactElement => {
    const {
        closeSubscreen,
        openSettings,
        startChallengeRun,
        startDailySeedRun,
        startPassAndPlayRun,
        startWeeklyTrialRun,
        startRun,
        startSharedRun,
        saveData,
        settings
    } = useAppStore(
        useShallow((state) => ({
            closeSubscreen: state.closeSubscreen,
            openSettings: state.openSettings,
            startChallengeRun: state.startChallengeRun,
            startDailySeedRun: state.startDailySeedRun,
            startWeeklyTrialRun: state.startWeeklyTrialRun,
            startPassAndPlayRun: state.startPassAndPlayRun,
            startRun: state.startRun,
            startSharedRun: state.startSharedRun,
            saveData: state.saveData,
            settings: state.settings
        }))
    );

    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);
    const playClick = useCallback((): void => {
        resumeUiSfxContext();
        playUiClickSfx(uiGain);
    }, [uiGain]);
    const playBack = useCallback((): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
    }, [uiGain]);
    const playOpen = useCallback((): void => {
        resumeUiSfxContext();
        playMenuOpenSfx(uiGain);
    }, [uiGain]);

    /*
     * B leaves Choose Your Path for the menu, the same thing the running head's Back word does.
     * The detail sheet and the setup sheet are `OverlayModal`s that take Escape first, so an open
     * sheet closes itself rather than dropping the player out of the screen behind it.
     */
    const leaveToMenu = useCallback((): void => {
        playBack();
        closeSubscreen();
    }, [closeSubscreen, playBack]);
    useEscapeLeaves(leaveToMenu);

    const [browseOpen, setBrowseOpen] = useState(true);
    const [challengesOpen, setChallengesOpen] = useState(false);
    // The day and the week as the screen opens; the store reads the clock again on the press, so the press decides.
    const [screenNow] = useState(() => Date.now());
    const [query, setQuery] = useState('');
    const [group, setGroup] = useState<RunModeGroup | null>(null);
    const [sharedKeyText, setSharedKeyText] = useState('');
    const openSteamKeyboard = useSteamTextKeyboard();
    const [sharedKeyRejected, setSharedKeyRejected] = useState(false);
    const [detailMode, setDetailMode] = useState<RunModeDefinition | null>(null);
    const [setupOpen, setSetupOpen] = useState(false);
    const [setup, setSetup] = useState<ClassicRunSetup>(DEFAULT_CLASSIC_RUN_SETUP);

    const heroModes = useMemo(() => choosePathHeroModes(), []);
    // Classic leads. The showcase this used to prefer after onboarding was retired into the
    // setup sheet's unrecorded option, so the preference fell through to Classic anyway.
    const launchMode = useMemo(
        (): RunModeDefinition | null =>
            heroModes.find((mode) => mode.id === 'classic' && mode.availability === 'available') ??
            heroModes.find((mode) => mode.availability === 'available') ??
            null,
        [heroModes]
    );
    const browseModes = useMemo(
        (): readonly RunModeDefinition[] => [
            ...heroModes.filter((mode) => mode.id !== launchMode?.id),
            ...choosePathLibraryModes()
        ],
        [heroModes, launchMode?.id]
    );
    /*
     * The catalog sorts every mode into a group; when the library is long these chips make that
     * taxonomy the way you narrow it, so the kind of run you want is one click away. A library
     * of one line needs neither the chips nor the search and prints without them.
     */
    const groupCounts = useMemo(() => {
        const counts = new Map<RunModeGroup, number>();
        for (const mode of browseModes) {
            counts.set(mode.group, (counts.get(mode.group) ?? 0) + 1);
        }
        return counts;
    }, [browseModes]);
    const visibleModes = useMemo(() => {
        const q = query.trim().toLowerCase();
        return browseModes.filter(
            (mode) =>
                (group === null || mode.group === group) &&
                (q === '' ||
                    mode.title.toLowerCase().includes(q) ||
                    mode.shortDescription.toLowerCase().includes(q))
        );
    }, [browseModes, group, query]);
    const gateRows = useMemo(() => getChallengeModeGateRows(saveData), [saveData]);
    const bestDepthOpened = normalizeDescentRecord(saveData.playerStats?.descent).bestDepth;
    // Kit marks (`kit-marks-rules.ts`): the deepest Depth the Warden fell at with each start, on its tile.
    const kitMarks = normalizeKitMarks(saveData.playerStats?.kitMarks);
    /*
     * The setup sheet's kits as a row of their art rather than a list: on a phone or a short window, where
     * six rows of art and words are taller than the sheet, and wherever the Depths add their group, which
     * left no room for the list even on the Deck. The chosen kit is then named under the row.
     */
    const compactSetup = useMediaQuery(KIT_TILES_QUERY);
    const kitTiles = compactSetup || bestDepthOpened > 0;
    /*
     * With the Depths open, a phone or a short window had no room for every group: the sheet scrolled
     * upright and sideways (2026-12-15). There the groups fold to one line each, the group's name and
     * what is chosen in it, a button that opens it. One is open at a time, and while one is open the
     * other folds step aside (opening it again puts them back), so the sheet never grows past the
     * window and Start stays in it. Upright every group but the camp picker folds; sideways the
     * vows and pacing keep their own columns and only the kits and the Depth fold, stacked in the
     * middle one. The Deck and wider keep every group open, as before.
     */
    const landscapeSetup = useMediaQuery(SETUP_LANDSCAPE_QUERY);
    const foldGroups: readonly SetupFold[] =
        compactSetup && bestDepthOpened > 0 ? (landscapeSetup ? ['kits', 'depth'] : ['kits', 'depth', 'vows', 'pacing']) : [];
    const [setupFold, setSetupFold] = useState<SetupFold | null>(null);
    const openFold = setupFold !== null && foldGroups.includes(setupFold) ? setupFold : null;
    const setupFoldId = useId();
    const foldState = (group: SetupFold): 'open' | 'shut' | undefined =>
        foldGroups.includes(group) ? (openFold === group ? 'open' : 'shut') : undefined;
    const setupLegend = (group: SetupFold, label: string, chosen: string): ReactNode =>
        foldGroups.includes(group) ? (
            <legend className={styles.setupLegend}>
                <button aria-controls={`${setupFoldId}-${group}`} aria-expanded={openFold === group} className={styles.setupFold}
                    data-testid={`setup-fold-${group}`} onClick={() => setSetupFold((open) => (open === group ? null : group))} type="button">
                    <span className={styles.setupFoldLabel}>{label}</span>
                    <span className={styles.setupFoldChosen}>{chosen}</span>
                    <svg aria-hidden="true" className={styles.setupFoldChevron} fill="none" viewBox="0 0 24 24">
                        <path d="M6 9l6 6 6-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                    </svg>
                </button>
            </legend>
        ) : (
            <legend className={styles.setupLegend}>{label}</legend>
        );
    const foldPanel = (group: SetupFold, children: ReactNode): ReactNode => (
        <div className={styles.setupFoldPanel} hidden={foldState(group) === 'shut'} id={`${setupFoldId}-${group}`}>
            {children}
        </div>
    );
    const vowsChosen = [
        setup.vows.includes('scholar') ? CLASSIC_SETUP_COPY.scholarShort : null,
        setup.vows.includes('pin_vow') ? CLASSIC_SETUP_COPY.pinVowShort : null
    ].filter((word): word is string => word !== null);
    const pacingChosen = [
        setup.pacing === 'calm' ? CLASSIC_SETUP_COPY.calmShort : CLASSIC_SETUP_COPY.standardShort,
        setup.chaos ? CLASSIC_SETUP_COPY.chaosShort : null,
        setup.unrecorded ? CLASSIC_SETUP_COPY.unrecordedShort : null
    ].filter((word): word is string => word !== null);
    // The ban list (`relic-ban-rules.ts`) the run will keep: the profile's, held to the current rules.
    const relicBansHeld = legalRelicBans(saveData.relicBans, GAME_RULES_VERSION).length;
    // The build's content lock (`content-lock.ts`): the demo opens fewer kits, holds back relics and closes Today's descent.
    const contentLock = getActiveContentLock();
    const relicsHeldBack = contentLock.relicBanListOpen ? 0 : legalRelicBans(contentLock.heldBackRelicIds, GAME_RULES_VERSION).length;
    const hasLibrary = browseModes.length > 1;

    const runModeAction = useCallback(
        (def: RunModeDefinition): void => {
            const { action } = def;
            switch (action.type) {
                case 'startRun':
                    /*
                     * Straight into the run. The setup sheet is a door beside Start, not in front
                     * of it: a player who just wants to play should not pay a dialog every time,
                     * and the whole point of retiring the preset cards was to stop asking people
                     * to make a decision before they know anything about the run.
                     */
                    startRun();
                    return;
                case 'startPassAndPlayRun':
                    startPassAndPlayRun(action.seats);
                    return;
                case 'locked':
                    return;
            }
        },
        [startPassAndPlayRun, startRun]
    );

    const closeDetail = useCallback((): void => {
        playBack();
        setDetailMode(null);
    }, [playBack]);

    const detailActions = (def: RunModeDefinition) => {
        const close = { label: tr.s('Close'), onClick: closeDetail, variant: 'secondary' as const };
        if (def.availability !== 'available') {
            return [close];
        }
        /*
         * One press per seat count, rather than a Play button and a setup screen behind it. The
         * rules always allowed up to four seats and only two were reachable, which is the same
         * "declared but unreachable" shape this project keeps finding; a table deciding how many
         * are playing should not have to walk through a second screen to say so.
         */
        if (def.action.type === 'startPassAndPlayRun') {
            return [
                close,
                /*
                 * All one variant, deliberately. The dock renders every secondary and then every
                 * primary, so marking two players as the primary tore it out of its own ordered
                 * set and the table read "3 players, 4 players, 2 players". These are equal
                 * choices along one dimension; the count is the only thing that differs, so they
                 * belong together in the order a person counts.
                 */
                ...passAndPlaySeatCounts().map((seats) => ({
                    label: PASS_AND_PLAY_COPY.seatCountLabel(seats),
                    onClick: (): void => {
                        setDetailMode(null);
                        startPassAndPlayRun(seats);
                    },
                    variant: 'primary' as const
                }))
            ];
        }
        return [
            close,
            {
                label: tr.s('Play'),
                onClick: (): void => {
                    setDetailMode(null);
                    runModeAction(def);
                },
                variant: 'primary' as const
            }
        ];
    };

    /* Entry I: the recommended run, opened out — summary, first-run beats, Start and its door. */
    const renderLaunch = (def: RunModeDefinition): ReactElement => {
        const freshClassic = def.id === 'classic' && !saveData.onboardingDismissed;
        const canStart = def.availability === 'available';
        return (
            <section aria-label={tr.s("Recommended run")} className={styles.launch} data-testid="choose-path-launcher">
                <div className={styles.launchLine}>
                    <span className={styles.numeral} translate="no">{numeral(0)}</span>
                    <h2 className={styles.launchTitle}>{def.title}</h2>
                    <span aria-hidden="true" className={styles.leader} />
                    <span className={styles.launchNote}>{tr.s("Recommended")}</span>
                </div>
                <div className={styles.launchBody}>
                    <p className={styles.launchSummary}>{launchSummary(def, freshClassic)}</p>
                    <div className={styles.launchActions}>
                        <button
                            className={`${styles.word} ${styles.wordGold}`}
                            disabled={!canStart}
                            onClick={() => runModeAction(def)}
                            type="button"
                        >
                            {tr.s("Start run")}
                        </button>
                        {/* The door beside Start, not in front of it: the eight retired preset
                            cards live behind this, and a player who just wants to play never has
                            to open it. */}
                        {def.action.type === 'startRun' ? (
                            <button
                                className={styles.word}
                                onClick={() => {
                                    playOpen();
                                    setSetupFold(null);
                                    setSetupOpen(true);
                                }}
                                type="button"
                            >
                                {CLASSIC_SETUP_COPY.title}
                            </button>
                        ) : null}
                        {hasLibrary ? (
                            <button
                                aria-controls="choose-path-more-modes"
                                aria-expanded={browseOpen}
                                className={`${styles.word} ${styles.wordQuiet}`}
                                onClick={() => {
                                    playClick();
                                    setBrowseOpen((open) => !open);
                                }}
                                type="button"
                            >
                                {browseOpen ? tr.s('Hide modes') : tr.s('Browse modes')}
                            </button>
                        ) : null}
                    </div>
                </div>
            </section>
        );
    };

    /* A library entry: one line of the contents, the whole line the button. */
    const renderEntry = (def: RunModeDefinition, index: number): ReactElement => {
        const locked = def.availability !== 'available';
        return (
            <button
                aria-label={`${def.title}. Open details.`}
                className={`${styles.entry} ${locked ? styles.entryLocked : ''}`.trim()}
                data-testid={def.testId}
                key={def.id}
                onClick={() => {
                    playOpen();
                    setDetailMode(def);
                }}
                type="button"
            >
                <img
                    alt=""
                    className={styles.entryPoster}
                    data-mode-art-fallback={isModePosterFallback(def.posterKey) ? 'true' : 'false'}
                    src={resolveModePosterUrl(def.posterKey)}
                />
                <span className={styles.numeral} translate="no">{numeral(index)}</span>
                <span className={styles.entryTitle}>{def.title}</span>
                <span aria-hidden="true" className={styles.leader} />
                <span className={styles.entryNote}>{locked ? tr.s('In the full game') : modeNote(def)}</span>
                <span className={styles.entryDescription}>{def.id === 'pass_and_play' ? tr.s('2–4 players · 3 floors') : def.shortDescription}</span>
            </button>
        );
    };

    /*
     * Entry II: today's descent (`daily-seed.ts`), a seed in the one mode rather than a mode of its own. The
     * day is read as the screen renders; the store reads it again on the press, so the press decides the day.
     */
    const todayKey = dailyDateKeyUtc(screenNow);
    const todayPlayed = dailyDayOf(saveData, todayKey);
    const todayModifiers = dailyModifiers(todayKey);
    /* Entry III: the weekly trial (`daily-seed.ts`), the daily's machinery with a week for a day and a fixed set of modifiers. */
    const weekKey = weeklyWeekKeyUtc(screenNow);
    const weekPlayed = dailyDayOf(saveData, weekKey);
    const weekModifiers = weeklyTrialModifiers(weekKey);
    const renderWeeklyTrial = (index: number): ReactElement | null => contentLock.dailySeedOpen ? (
        <section aria-label={WEEKLY_TRIAL_COPY.title()} className={styles.dailySeed} data-testid="choose-path-weekly-trial">
            <span className={styles.numeral} translate="no">{numeral(index)}</span>
            <h2 className={styles.entryTitle}>{WEEKLY_TRIAL_COPY.title()}</h2>
            <span className={styles.entryNote} data-testid="choose-path-weekly-trial-note">
                {weekPlayed ? WEEKLY_TRIAL_COPY.playedNote(weekPlayed.floor, weekPlayed.score, weekPlayed.ended) : WEEKLY_TRIAL_COPY.weekNote(weekKey)}
            </span>
            <button
                className={`${styles.word} ${weekPlayed ? '' : styles.wordGold} ${styles.wordSmall}`.trim()}
                data-testid="choose-path-weekly-trial-start"
                onClick={() => {
                    playOpen();
                    startWeeklyTrialRun();
                }}
                type="button"
            >
                {weekPlayed ? DAILY_SEED_COPY.again() : DAILY_SEED_COPY.start()}
            </button>
            <ul aria-label={WEEKLY_TRIAL_COPY.modifiersLabel()} className={styles.trialModifierList} data-testid="choose-path-weekly-trial-modifiers">
                {weekModifiers.map((modifier) => (
                    <li key={trialModifierName(modifier)} title={trialModifierLine(modifier)}>{trialModifierName(modifier)}</li>
                ))}
            </ul>
            <DailyBoard className={styles.dailyBoard} dateKey={weekKey} rulesVersion={GAME_RULES_VERSION} testId="choose-path-weekly-board" />
        </section>
    ) : null;
    /* Entry IV: the authored challenges (`authored-challenges.ts`), a list on a sheet of its own. */
    const challengesDone = challengesCompleted(saveData);
    const renderChallenges = (index: number): ReactElement | null => contentLock.dailySeedOpen ? (
        <section aria-label={CHALLENGE_COPY.title()} className={styles.dailySeed} data-testid="choose-path-challenges">
            <span className={styles.numeral} translate="no">{numeral(index)}</span>
            <h2 className={styles.entryTitle}>{CHALLENGE_COPY.title()}</h2>
            <span className={styles.entryNote} data-testid="choose-path-challenges-note">{CHALLENGE_COPY.progress(challengesDone.length, AUTHORED_CHALLENGES.length)}</span>
            <button
                className={`${styles.word} ${styles.wordSmall}`}
                data-testid="choose-path-challenges-open"
                onClick={() => {
                    playOpen();
                    setChallengesOpen(true);
                }}
                type="button"
            >
                {CHALLENGE_COPY.open()}
            </button>
            <span className={styles.entryDescription}>{CHALLENGE_COPY.blurb()}</span>
        </section>
    ) : null;
    const renderDailySeed = (index: number): ReactElement => contentLock.dailySeedOpen ? (
        <section aria-label={DAILY_SEED_COPY.title()} className={styles.dailySeed} data-testid="choose-path-daily-seed">
            <span className={styles.numeral} translate="no">{numeral(index)}</span>
            <h2 className={styles.entryTitle}>{DAILY_SEED_COPY.title()}</h2>
            <span className={styles.entryNote} data-testid="choose-path-daily-seed-note">
                {todayPlayed ? DAILY_SEED_COPY.playedNote(todayPlayed.floor, todayPlayed.score, todayPlayed.ended) : DAILY_SEED_COPY.dateNote(todayKey)}
            </span>
            <button
                className={`${styles.word} ${todayPlayed ? '' : styles.wordGold} ${styles.wordSmall}`.trim()}
                data-testid="choose-path-daily-seed-start"
                onClick={() => {
                    playOpen();
                    startDailySeedRun();
                }}
                type="button"
            >
                {todayPlayed ? DAILY_SEED_COPY.again() : DAILY_SEED_COPY.start()}
            </button>
            <span className={styles.entryDescription}>
                {/* The blurb on its own, so a page too small for it keeps the day's modifier. */}
                <span className={styles.blurb}>{DAILY_SEED_COPY.blurb()}</span>
                {/* The day's modifier (`trial-modifiers.ts`), from 2026-12-19 UTC. */}
                {todayModifiers.length > 0 ? (
                    <span className={styles.trialModifiers} data-testid="choose-path-daily-seed-modifier"> {dailyModifierNote(trialModifiersLine(todayModifiers))}</span>
                ) : null}
            </span>
            {/* The day's board at today's rules: top five, friends and the player's place on Steam; a quiet line elsewhere. */}
            <DailyBoard className={styles.dailyBoard} dateKey={todayKey} rulesVersion={GAME_RULES_VERSION} testId="choose-path-daily-board" />
        </section>
    ) : (
        // The demo (`content-lock.ts`): the entry stays on the page as what the full game adds, with nothing to start.
        <section aria-label={DAILY_SEED_COPY.title()} className={`${styles.dailySeed} ${styles.entryLocked}`} data-locked="true" data-testid="choose-path-daily-seed">
            <span className={styles.numeral} translate="no">{numeral(index)}</span>
            <h2 className={styles.entryTitle}>{DAILY_SEED_COPY.title()}</h2>
            <span className={styles.entryNote} data-testid="choose-path-daily-seed-note">{DEMO_LOCK_COPY.inFullGame()}</span>
            <span className={styles.entryDescription}>{DEMO_LOCK_COPY.dailyTeaser()}</span>
        </section>
    );
    const dailyEntryIndex = launchMode ? 1 : 0;
    const trialEntries = contentLock.dailySeedOpen ? 2 : 0;
    const libraryStart = dailyEntryIndex + 1 + trialEntries;

    const detailGate = detailMode ? gateRows.find((row) => row.modeId === detailMode.id) : null;
    const sharedEntryIndex = libraryStart + browseModes.length;

    return (
        <section aria-label={tr.s("Choose your path")} className={styles.screen} role="region" data-testid="choose-path-screen">
            {/* The recommended run's poster is the scene behind the page, sunk into the ink as the
                cathedral is behind the title page; the stage art stands in when there is none. The
                Classic poster is a living scene (`PortalScene`); the other posters are stills. */}
            {launchMode?.posterKey === 'classic' || settings.pixelArt === true ? (
                <div aria-hidden="true" className={styles.scene} data-testid="choose-path-scene-layer" data-scene="portal">
                    <PortalScene quality={settings.graphicsQuality} reduceMotion={settings.reduceMotion} />
                </div>
            ) : (
                <div
                    aria-hidden="true"
                    className={styles.scene}
                    data-testid="choose-path-scene-layer"
                    style={{ backgroundImage: `url(${launchMode ? resolveModePosterUrl(launchMode.posterKey) : UI_ART.choosePathScene})` }}
                />
            )}
            {/*
              * The air of the place: a painted haze of mist and candlelight that drifts across the
              * stage whichever poster is behind it, so a mode without a living scene is still in a
              * room rather than on a picture. It is already blurred in the art, so it moves with a
              * transform and an opacity and never a filter.
              */}
            {/* Pixel art keeps the pixel portal for every mode and drops the painted haze, a blur. */}
            {settings.pixelArt === true ? null : <div
                aria-hidden="true"
                className={styles.ambient}
                data-still={settings.reduceMotion ? 'true' : 'false'}
                data-testid="choose-path-ambient"
                style={{ backgroundImage: `url(${UI_ART.choosePathAmbient})` }}
            />}
            <div aria-hidden="true" className={styles.scrim} />

            <div className={styles.page}>
                {/* The running head: the way back on the left, the settings on the right, one rule. */}
                <header className={styles.runningHead}>
                    <button
                        className={styles.headWord}
                        data-testid="choose-path-inline-back"
                        onClick={leaveToMenu}
                        type="button"
                    >
                        <BackChevron />
                        <span>{tr.s("Back")}</span>
                    </button>
                    <span className={styles.headKicker}>{tr.s("Chapter One")}</span>
                    <button
                        className={styles.headWord}
                        data-testid="choose-path-settings"
                        onClick={() => {
                            playOpen();
                            openSettings('modeSelect');
                        }}
                        type="button"
                    >
                        {tr.s("Settings")}
                    </button>
                </header>

                <div className={styles.spread}>
                    <div className={styles.titleBlock}>
                        <p className={styles.eyebrow}>{tr.s("Start a run")}</p>
                        <h1 className={styles.title}>
                            <span>{tr.s("Choose")}</span>
                            <span>{tr.s("Your Path")}</span>
                        </h1>
                        <span aria-hidden="true" className={styles.rule} />
                        <p className={styles.tagline}>{COMPONENT_PROSE.chooseYourPathScreenEveryDescentBeginsWith}</p>
                    </div>

                    <main className={styles.contents}>
                        <p className={styles.contentsHead}>{tr.s("The runs")}</p>

                        {launchMode ? renderLaunch(launchMode) : null}

                        {/* Entries II on, in one box: sideways on a phone they are the spread's second column. */}
                        <div className={styles.ladder}>
                            {renderDailySeed(dailyEntryIndex)}
                            {renderWeeklyTrial(dailyEntryIndex + 1)}
                            {renderChallenges(dailyEntryIndex + 2)}

                            {browseOpen ? (
                                <section
                                    aria-label={tr.s("Browse modes")}
                                    className={styles.browse}
                                    data-testid="choose-path-more-modes"
                                    id="choose-path-more-modes"
                                >
                                    {hasLibrary ? (
                                        <>
                                            <div className={styles.browseHead}>
                                                <label className={styles.search}>
                                                    <span className={styles.srOnly}>{tr.s("Filter modes")}</span>
                                                    <input
                                                        autoComplete="off"
                                                        id="choose-path-mode-filter"
                                                        onChange={(event) => setQuery(event.target.value)}
                                                        onClick={(event) => openSteamKeyboard(event.currentTarget)}
                                                        placeholder={tr.s("Search modes")}
                                                        type="search"
                                                        value={query}
                                                    />
                                                </label>
                                                <p
                                                    aria-live="polite"
                                                    className={styles.browseCount}
                                                    data-testid="choose-path-mode-count"
                                                >
                                                    {CHOOSE_YOUR_PATH_COPY.modeCount(visibleModes.length, browseModes.length)}
                                                </p>
                                            </div>
                                            <div
                                                aria-label={CHOOSE_YOUR_PATH_COPY.groupFilterLabel}
                                                className={styles.groupChips}
                                                data-testid="choose-path-group-filter"
                                                role="group"
                                            >
                                                <button
                                                    aria-pressed={group === null}
                                                    className={`${styles.chip} ${group === null ? styles.chipOn : ''}`.trim()}
                                                    onClick={() => {
                                                        playClick();
                                                        setGroup(null);
                                                    }}
                                                    type="button"
                                                >
                                                    {CHOOSE_YOUR_PATH_COPY.groupFilterAll}
                                                    <span className={styles.chipCount}>{browseModes.length}</span>
                                                </button>
                                                {RUN_MODE_GROUP_ORDER.filter((name) => (groupCounts.get(name) ?? 0) > 0).map((name) => (
                                                    <button
                                                        aria-pressed={group === name}
                                                        className={`${styles.chip} ${group === name ? styles.chipOn : ''}`.trim()}
                                                        key={name}
                                                        onClick={() => {
                                                            playClick();
                                                            setGroup(group === name ? null : name);
                                                        }}
                                                        type="button"
                                                    >
                                                        {RUN_MODE_GROUP_LABEL[name]}
                                                        <span className={styles.chipCount}>{groupCounts.get(name)}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </>
                                    ) : null}

                                    {visibleModes.length > 0 ? (
                                        <div aria-label={tr.s("Modes")} className={styles.entries} data-testid="choose-path-mode-grid" role="list">
                                            {visibleModes.map((def, index) => (
                                                <div key={def.id} role="listitem">
                                                    {renderEntry(def, libraryStart + index)}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className={styles.empty} data-testid="choose-path-mode-grid">
                                            {CHOOSE_YOUR_PATH_COPY.noSearchResults}
                                        </p>
                                    )}

                                    {/* The last entry: a run someone else played, pasted in. */}
                                    <form
                                        className={styles.sharedRun}
                                        data-testid="choose-path-shared-run"
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            playClick();
                                            if (!parseRunShareKey(sharedKeyText)) {
                                                setSharedKeyRejected(true);
                                                return;
                                            }
                                            setSharedKeyRejected(false);
                                            startSharedRun(sharedKeyText);
                                        }}
                                    >
                                        <span className={styles.numeral} translate="no">{numeral(sharedEntryIndex)}</span>
                                        <span className={styles.entryTitle}>{CHOOSE_YOUR_PATH_COPY.sharedRunLabel}</span>
                                        <label className={styles.sharedRunField}>
                                            <span className={styles.srOnly}>{CHOOSE_YOUR_PATH_COPY.sharedRunLabel}</span>
                                            <input
                                                autoComplete="off"
                                                data-testid="choose-path-shared-run-key"
                                                onClick={(event) => openSteamKeyboard(event.currentTarget)}
                                                onChange={(event) => {
                                                    setSharedKeyText(event.target.value);
                                                    setSharedKeyRejected(false);
                                                }}
                                                placeholder={CHOOSE_YOUR_PATH_COPY.sharedRunPlaceholder}
                                                type="text"
                                                value={sharedKeyText}
                                            />
                                        </label>
                                        <button
                                            className={`${styles.word} ${styles.wordSmall}`}
                                            disabled={sharedKeyText.trim() === ''}
                                            type="submit"
                                        >
                                            {CHOOSE_YOUR_PATH_COPY.sharedRunPlay}
                                        </button>
                                        {sharedKeyRejected ? (
                                            <p className={styles.sharedRunError} data-testid="choose-path-shared-run-error" role="alert">
                                                {CHOOSE_YOUR_PATH_COPY.sharedRunUnreadable}
                                            </p>
                                        ) : null}
                                    </form>
                                </section>
                            ) : null}
                        </div>
                    </main>
                </div>

            </div>

            {detailMode ? (
                <OverlayModal
                    actions={detailActions(detailMode)}
                    onEscape={closeDetail}
                    subtitle={modeNote(detailMode)}
                    testId="library-mode-detail-modal"
                    title={detailMode.title}
                >
                    <p className={styles.detailLead}>{detailMode.shortDescription}</p>
                    {detailMode.eligibilityNote ? <p className={styles.detailMuted}>{detailMode.eligibilityNote}</p> : null}
                    {/*
                      * The gate line appears only while the mode is actually gated. On an unlocked
                      * mode it read "Gate: <condition> · 1/1 · Unlocked locally" - a requirement
                      * stated to the one player who has already met it, beside a paragraph that
                      * had just said the same thing in words ("Offline and local. It needs no
                      * account."). That is the duplication §105 exists to remove, and it was also
                      * the line the sheet ran out of room for: at 812x375 the body clipped at
                      * y=307 with this line laid out at 310-330 and the action row painted over it
                      * at 321-357, so it was cut AND covered. The cost, stated rather than left to
                      * be noticed: a player who wants reassurance that a mode is unlocked no
                      * longer gets it in those words - the mode simply opens and plays.
                      */}
                    {detailGate && detailGate.status !== 'available' ? (
                        <p className={styles.detailMuted}>
                            {tr.s("Gate:")} {detailGate.entryCondition} · {detailGate.progress.current}/{detailGate.progress.target} {tr.s("· Locked locally")}
                        </p>
                    ) : null}
                    {detailMode.availability !== 'available' ? (
                        <p className={styles.detailMuted}>{COMPONENT_PROSE.chooseYourPathScreenThisModeIsIntentionally}</p>
                    ) : null}
                </OverlayModal>
            ) : null}

            {challengesOpen ? (
                <OverlayModal
                    actions={[
                        {
                            label: CHALLENGE_COPY.close(),
                            onClick: () => {
                                playBack();
                                setChallengesOpen(false);
                            },
                            variant: 'secondary'
                        }
                    ]}
                    onEscape={() => {
                        playBack();
                        setChallengesOpen(false);
                    }}
                    subtitle={CHALLENGE_COPY.sheetSubtitle()}
                    testId="challenges-sheet"
                    title={CHALLENGE_COPY.title()}
                    wide
                >
                    <ol className={styles.challengeList} data-testid="challenge-list">
                        {AUTHORED_CHALLENGES.map((challenge) => {
                            const done = challengesDone.includes(challenge.id);
                            const reward = Object.values(COSMETIC_CATALOG).find((def) => def.earnedByChallenge === challenge.id) ?? null;
                            return (
                                <li className={styles.challengeRow} data-completed={done ? 'true' : 'false'} data-testid={`challenge-${challenge.id}`} key={challenge.id}>
                                    <span className={styles.challengeText}>
                                        <strong>{challenge.name}</strong>
                                        <span>{challenge.premise}</span>
                                        <em>{challengeSetupLine(challenge)}{reward ? ` · ${CHALLENGE_COPY.reward(reward.label)}` : ''}</em>
                                    </span>
                                    {done ? <span className={styles.challengeDone} data-testid={`challenge-${challenge.id}-completed`}>{CHALLENGE_COPY.completed()}</span> : null}
                                    <button
                                        aria-label={`${CHALLENGE_COPY.start()}: ${challenge.name}`}
                                        className={`${styles.word} ${styles.wordSmall}`}
                                        data-testid={`challenge-${challenge.id}-start`}
                                        onClick={() => {
                                            playOpen();
                                            setChallengesOpen(false);
                                            startChallengeRun(challenge.id);
                                        }}
                                        type="button"
                                    >
                                        {CHALLENGE_COPY.start()}
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </OverlayModal>
            ) : null}

            {setupOpen ? (
                <OverlayModal
                    actions={[
                        {
                            label: CLASSIC_SETUP_COPY.cancelLabel,
                            onClick: () => {
                                playBack();
                                setSetupOpen(false);
                            },
                            variant: 'secondary'
                        },
                        {
                            label: CLASSIC_SETUP_COPY.startLabel,
                            onClick: () => {
                                startRun(setup);
                                setSetupOpen(false);
                            },
                            variant: 'primary'
                        }
                    ]}
                    onEscape={() => {
                        playBack();
                        setSetupOpen(false);
                    }}
                    subtitle={CLASSIC_SETUP_COPY.subtitle}
                    testId="classic-setup-sheet"
                    title={CLASSIC_SETUP_COPY.title}
                    wide
                >
                    <div className={styles.setupGroups} data-fold-open={openFold ?? undefined} data-folds={foldGroups.length > 0 ? (landscapeSetup ? 'sideways' : 'upright') : undefined}>
                        <fieldset className={styles.setupGroup} data-group="camp">
                            <legend className={styles.setupLegend}>{CLASSIC_SETUP_COPY.campLabel}</legend>
                            <p className={styles.setupHint} data-hint="camp">{CLASSIC_SETUP_COPY.campHint}</p>
                            <select aria-label={CLASSIC_SETUP_COPY.campLabel} value={setup.campPreference ?? 'default'}
                                onChange={event => setSetup({ ...setup, campPreference: event.target.value === 'default' ? undefined : event.target.value as 'survive' | 'study' | 'score' | 'evolve' })}>
                                <option value="default">{CLASSIC_SETUP_COPY.campDefault}</option>
                                <option value="survive">{CLASSIC_SETUP_COPY.campSurvive}</option>
                                <option value="study">{CLASSIC_SETUP_COPY.campStudy}</option>
                                <option value="score">{CLASSIC_SETUP_COPY.campScore}</option>
                                {/* A feat's option (`feat-unlocks.ts`): shown once the Alchemist feat has opened it. */}
                                {hasFeatOption(saveData, 'camp_evolve') ? <option value="evolve">{CLASSIC_SETUP_COPY.campEvolve}</option> : null}
                            </select>
                        </fieldset>
                        {/* The kits and the Depth: one column of the sheet sideways while they fold, otherwise not a box at all. */}
                        <div className={styles.setupStack}>
                        {/* Starting kits (`starting-kit-rules.ts`): each swaps the start, none adds to it; all open. */}
                        <fieldset className={styles.setupGroup} data-fold={foldState('kits')} data-group="kits" data-kits={kitTiles ? 'tiles' : 'list'} data-testid="setup-kits">
                            {setupLegend('kits', CLASSIC_SETUP_COPY.kitLabel, STARTING_KITS.find((kit) => kit.id === setup.kit)?.title ?? CLASSIC_SETUP_COPY.kitNone)}
                            <div className={styles.setupFoldPanel} hidden={foldState('kits') === 'shut'} id={`${setupFoldId}-kits`}>
                            <p className={styles.setupHint} data-hint="kit">{CLASSIC_SETUP_COPY.kitHint}</p>
                            {contentLock.startingKitIds !== null ? <p className={styles.setupHint} data-testid="setup-kits-demo">{DEMO_LOCK_COPY.kitHint()}</p> : null}
                            <div className={styles.kitOptions} role="radiogroup" aria-label={CLASSIC_SETUP_COPY.kitLabel}>
                                {[null, ...STARTING_KITS].map((kit) => {
                                    // A kit the build does not open (the demo) stays on the sheet, unpickable and labelled.
                                    const kitLocked = kit !== null && !isStartingKitInBuild(kit.id, contentLock);
                                    return (
                                    <label className={styles.kitOption} data-locked={kitLocked ? 'true' : undefined} data-selected={(setup.kit ?? null) === (kit?.id ?? null) ? 'true' : 'false'} data-testid={`setup-kit-${kit?.id ?? 'none'}`} key={kit?.id ?? 'none'} title={kit ? kit.title : CLASSIC_SETUP_COPY.kitNone}>
                                        <input checked={(setup.kit ?? null) === (kit?.id ?? null)} disabled={kitLocked} name="starting-kit" type="radio"
                                            onChange={() => setSetup(kit ? { ...setup, kit: kit.id } : (({ kit: _kit, ...rest }) => rest)(setup))} />
                                        {kit ? <StoreRelicArt id={kit.art} rarity="common" size="rail" /> : <span aria-hidden="true" className={styles.kitNoArt} />}
                                        <span className={styles.kitText}>
                                            <strong>{kit ? kit.title : CLASSIC_SETUP_COPY.kitNone}</strong>
                                            <span>{kit ? kit.body : CLASSIC_SETUP_COPY.kitNoneBody}</span>
                                            {kitLocked ? <em className={styles.kitLockedNote}>{DEMO_LOCK_COPY.inFullGame()}</em> : null}
                                            {kitMarkDepth(kitMarks, kit?.id ?? KIT_MARK_PLAIN) !== null ? <em className={styles.kitMarkNote}>{kitMarkLine(kitMarks, kit?.id ?? KIT_MARK_PLAIN)}</em> : null}
                                        </span>
                                        {/* The mark on the tile: the Depth the Warden fell at with this start (a dot at Depth 0). */}
                                        {(() => {
                                            const marked = kitMarkDepth(kitMarks, kit?.id ?? KIT_MARK_PLAIN);
                                            return marked === null ? null : (
                                                <span aria-hidden="true" className={styles.kitMark} data-testid={`setup-kit-mark-${kit?.id ?? 'none'}`}>{marked > 0 ? marked : '\u2022'}</span>
                                            );
                                        })()}
                                    </label>
                                    );
                                })}
                            </div>
                            {/* The chosen kit in words, where the kits are a row of art (`kitTiles`); the list says every kit's own. */}
                            {kitTiles ? (() => {
                                const chosen = STARTING_KITS.find((kit) => kit.id === setup.kit) ?? null;
                                return (
                                    <p className={styles.kitChosen} data-testid="setup-kit-chosen">
                                        <strong>{chosen ? chosen.title : CLASSIC_SETUP_COPY.kitNone}</strong>
                                        <span>{chosen ? chosen.body : CLASSIC_SETUP_COPY.kitNoneBody}</span>
                                        <em className={styles.kitMarkNote} data-testid="setup-kit-chosen-mark">{kitMarkLine(kitMarks, chosen?.id ?? KIT_MARK_PLAIN)}</em>
                                    </p>
                                );
                            })() : null}
                            </div>
                        </fieldset>
                        {/* The Depths (`depth-rules.ts`, DGE-025): shown once the Warden has fallen. */}
                        {bestDepthOpened > 0 ? (
                            <fieldset className={styles.setupGroup} data-fold={foldState('depth')} data-group="depth">
                                {setupLegend('depth', CLASSIC_SETUP_COPY.depthLabel, (() => {
                                    const rung = DEPTH_RUNGS.find((held) => held.depth === setup.depth);
                                    return rung ? CLASSIC_SETUP_COPY.depthOption(rung.depth, rung.name) : CLASSIC_SETUP_COPY.depthNone;
                                })())}
                                <div className={styles.setupFoldPanel} hidden={foldState('depth') === 'shut'} id={`${setupFoldId}-depth`}>
                                <p className={styles.setupHint}>{CLASSIC_SETUP_COPY.depthHint}</p>
                                <p aria-label={CLASSIC_SETUP_COPY.depthLadder(bestDepthOpened, MAX_DEPTH)} aria-valuemax={MAX_DEPTH} aria-valuemin={0} aria-valuenow={bestDepthOpened}
                                    className={styles.depthLadder} data-testid="setup-depth-ladder" role="progressbar" style={{ '--depth-open': bestDepthOpened / MAX_DEPTH } as CSSProperties}>
                                    {CLASSIC_SETUP_COPY.depthLadder(bestDepthOpened, MAX_DEPTH)}
                                    {/* A mark per rung (`DepthMark`): lit where the player has opened it, the chosen one drawn in. */}
                                    <span aria-hidden="true" className={styles.depthMarks} data-testid="setup-depth-marks">
                                        {DEPTH_RUNGS.map((rung) => (
                                            <DepthMark className={styles.depthMark} data-chosen={rung.depth === setup.depth ? 'true' : undefined} data-open={rung.depth <= bestDepthOpened ? 'true' : 'false'} id={rung.id} key={rung.id} live={rung.depth === setup.depth} />
                                        ))}
                                    </span>
                                </p>
                                <select aria-label={CLASSIC_SETUP_COPY.depthLabel} data-testid="setup-depth" value={setup.depth ?? 0}
                                    onChange={event => setSetup({ ...setup, depth: Number(event.target.value) || undefined })}>
                                    <option value={0}>{CLASSIC_SETUP_COPY.depthNone}</option>
                                    {DEPTH_RUNGS.filter((rung) => rung.depth <= bestDepthOpened).map((rung) => (
                                        <option key={rung.id} value={rung.depth}>{CLASSIC_SETUP_COPY.depthOption(rung.depth, rung.name)}</option>
                                    ))}
                                </select>
                                </div>
                            </fieldset>
                        ) : null}
                        {/* The ban list (`relic-ban-rules.ts`): kept in the Collection; the run starts with it, so the sheet says so. Under both
                            columns, or sideways under the kits and the Depth (it is in their wrapper for that). */}
                        {relicsHeldBack > 0 ? (
                            <p className={`${styles.setupHint} ${styles.setupShelf}`} data-testid="setup-relics-held-back">{DEMO_LOCK_COPY.heldBackRelics(relicsHeldBack)}</p>
                        ) : null}
                        {contentLock.relicBanListOpen && relicBansHeld > 0 ? (
                            <p className={`${styles.setupHint} ${styles.setupShelf}`} data-testid="setup-relic-bans">
                                {plural(relicBansHeld, { one: '{0} relic is banned from the shelf (Collection, Relics).', other: '{0} relics are banned from the shelf (Collection, Relics).' })}
                            </p>
                        ) : null}
                        </div>
                        <fieldset className={styles.setupGroup} data-fold={foldState('vows')} data-group="vows">
                            {setupLegend('vows', CLASSIC_SETUP_COPY.vowsLabel, vowsChosen.length > 0 ? vowsChosen.join(' · ') : CLASSIC_SETUP_COPY.vowsNone)}
                            {foldPanel('vows', <>
                            <p className={styles.setupHint} data-hint="vows">{CLASSIC_SETUP_COPY.vowsHint}</p>
                            {([
                                ['scholar', CLASSIC_SETUP_COPY.scholarLabel],
                                ['pin_vow', CLASSIC_SETUP_COPY.pinVowLabel]
                            ] as const).map(([vow, label]) => (
                                <label className={styles.setupRow} key={vow}>
                                    <input
                                        checked={setup.vows.includes(vow)}
                                        onChange={(event) =>
                                            setSetup((current) => ({
                                                ...current,
                                                vows: event.target.checked
                                                    ? [...current.vows, vow]
                                                    : current.vows.filter((held) => held !== vow)
                                            }))
                                        }
                                        type="checkbox"
                                    />
                                    <span className={styles.setupMark} aria-hidden="true" />
                                    <span><VowGlyph className={styles.vowGlyph} key={setup.vows.includes(vow) ? 'taken' : 'open'} live={setup.vows.includes(vow)} vow={vow} />{label}</span>
                                </label>
                            ))}
                            </>)}
                        </fieldset>

                        <fieldset className={styles.setupGroup} data-fold={foldState('pacing')} data-group="pacing">
                            {setupLegend('pacing', CLASSIC_SETUP_COPY.pacingLabel, pacingChosen.join(' · '))}
                            {foldPanel('pacing', <>
                            <p className={styles.setupHint} data-testid="setup-pacing-hint">{CLASSIC_SETUP_COPY.pacingHint}</p>
                            <label className={styles.setupRow}>
                                <input
                                    checked={setup.pacing === 'calm'}
                                    onChange={(event) =>
                                        setSetup((current) => ({
                                            ...current,
                                            pacing: event.target.checked ? 'calm' : 'standard'
                                        }))
                                    }
                                    type="checkbox"
                                />
                                <span className={styles.setupMark} aria-hidden="true" />
                                <span>{CLASSIC_SETUP_COPY.calmLabel}</span>
                            </label>
                            <label className={styles.setupRow}>
                                <input
                                    checked={setup.chaos}
                                    onChange={(event) =>
                                        setSetup((current) => ({ ...current, chaos: event.target.checked }))
                                    }
                                    type="checkbox"
                                />
                                <span className={styles.setupMark} aria-hidden="true" />
                                <span>{CLASSIC_SETUP_COPY.chaosLabel}</span>
                            </label>
                            <label className={styles.setupRow}>
                                <input
                                    checked={setup.unrecorded}
                                    onChange={(event) =>
                                        setSetup((current) => ({ ...current, unrecorded: event.target.checked }))
                                    }
                                    type="checkbox"
                                />
                                <span className={styles.setupMark} aria-hidden="true" />
                                <span>{CLASSIC_SETUP_COPY.unrecordedLabel}</span>
                            </label>
                            </>)}
                        </fieldset>
                    </div>
                </OverlayModal>
            ) : null}
        </section>
    );
};

export default ChooseYourPathScreen;
