import { tr } from '../shared/i18n';
import { setPixelArtActive } from './pixel/pixelArtMode';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import ChooseYourPathScreen from './components/ChooseYourPathScreen';
import CodexScreen from './components/CodexScreen';
import CollectionScreen from './components/CollectionScreen';
import ProfileScreen from './components/ProfileScreen';
import GameOverScreen from './components/GameOverScreen';
import InventoryScreen from './components/InventoryScreen';
import MainMenu from './components/MainMenu';
import { RunLoadingScreen } from './components/RunLoadingScreen';
import PlaytestLayer from './components/PlaytestLayer';
import SettingsScreen from './components/SettingsScreen';
import { GAMEPLAY_VISUAL_CSS_VARS } from './components/gameplayVisualConfig';
import metaScreenStyles from './components/MetaScreen.module.css';
import StartupIntro from './components/StartupIntro';
import type { IntroPlaybackState } from './components/startupIntroConfig';
import { resolveStartupIntroAppContract } from './components/startupIntroContract';
import { VIEWPORT_MOBILE_MAX, VIEWPORT_TABLET_MAX } from './breakpoints';
import { isCompactUiViewport, safeUiScaleFor } from './uiScaleLimits';
import { useViewportSize } from './hooks/useViewportSize';
import { useEffectiveReducedMotion } from './hooks/useEffectiveReducedMotion';
import { UiInteractionParticles } from './components/UiInteractionParticles';
import { TutorialHallContext } from './components/tutorialHallContext';
import { useGamepadNavigation } from './hooks/useGamepadNavigation';
import { useRichPresence } from './hooks/useRichPresence';
import styles from './styles/App.module.css';
import { applyHighContrastToDocument, applyLargerTextToDocument, buildRendererThemeStyle } from './styles/theme';
import { resolveAdaptiveMusicState, useGameplayMusic } from './audio/gameplayMusic';
import { useFeverDuck } from './audio/feverDuck';
import { resolutionGapDuckMultiplier } from './audio/resolutionGapDuck';
import { setTelemetrySink } from '../shared/telemetry';
import { createGameOverRunSummary } from '../shared/run-summary-rules';
import type { MutatorId } from '../shared/contracts';
import type { TestHallRoomId } from '../shared/test-hall-rooms';
import { runRealmId } from '../shared/realm-rules';
import {
    createPlayablePathFixture,
    type PlayablePathFixtureId
} from '../shared/playable-path-fixtures';
import { useAppStore } from './store/useAppStore';
import { hasDesktopBridge } from './desktop-client';
import { hardwareBackApplies, useHardwareBack } from './hooks/useHardwareBack';
import { setVibrationEnabled } from './input/vibrationSwitch';
import { noteRunBoardReleased, preloadRunAssets } from './assets/preloadRunAssets';
import { preloadEquippedCardBackImages, showEquippedCardBack } from './components/tileTextures';
import { noteBootMilestone } from './bootMilestones';
import { getNavigationShellChromeContract } from './store/navigationModel';
import { summarizeReplayRecord, type ReplayRecordSummary } from '../shared/replay-record';

/** Landmark id for A11Y-002 skip link (`href` / programmatic focus). */
export const APP_MAIN_LANDMARK_ID = 'app-main';

/*
 * The board waits for its assets as well as its code: the run's loading screen is this lazy
 * boundary's fallback, so it stays up until the card art, tiles, scene, sounds, music and type are
 * all in memory (`preloadRunAssets`, bounded per step). Normally the boot preload has finished long
 * before Play is pressed and this resolves as soon as the chunk does.
 */
const GameScreen = lazy(async () => {
    noteBootMilestone('run-load-start');
    const [module] = await Promise.all([
        import('./components/GameScreen').then((loaded) => {
            noteBootMilestone('run-chunk');
            return loaded;
        }),
        preloadRunAssets().then(() => noteBootMilestone('run-assets-awaited')),
        // The Collection's card back, if it was picked after boot's preload began (`cardBackArt.ts`).
        preloadEquippedCardBackImages()
    ]);
    noteBootMilestone('run-board-released');
    // From here the board is on its way, and nothing new may be fetched for it (`e2e/asset-streaming.spec.ts`).
    noteRunBoardReleased();
    // The first floor's card textures, drawn while the loading screen still covers the board (the
    // GPU half runs in `TileBoardScene` before its first frame). Imported here, not at the top, so
    // three.js stays in the gameplay chunk.
    const { board } = useAppStore.getState().run ?? {};
    if (board) {
        const [{ drawBoardTileTextures }, { cardFaceHeightFor, currentCardFaceView }] = await Promise.all([
            import('./components/tileTextureWarmup'),
            import('./components/cardFaceDetail')
        ]);
        noteBootMilestone('run-texture-modules');
        const { graphicsQuality } = useAppStore.getState().settings;
        const faceHeight = cardFaceHeightFor(board, currentCardFaceView(), graphicsQuality);
        await drawBoardTileTextures(board, graphicsQuality, 4, faceHeight).catch(() => undefined);
    }
    noteBootMilestone('run-textures-drawn');
    return module;
});
const DevBlueprintExplorer = import.meta.env.DEV ? lazy(() => import('./dev/BlueprintExplorer')) : null;
const DevTestHall = import.meta.env.DEV ? lazy(() => import('./dev/TestHall')) : null;
const DevTestHallBadge = import.meta.env.DEV ? lazy(() => import('./dev/TestHallBadge')) : null;
const TutorialHall = lazy(async () => {
    const [module] = await Promise.all([import('./components/TutorialHall'), preloadRunAssets()]);
    return module;
});

const focusAppMainLandmark = (): void => {
    document.getElementById(APP_MAIN_LANDMARK_ID)?.focus({ preventScroll: true });
};

const App = () => {
    const [tutorial, setTutorial] = useState<{ lessonId?: string; resume: boolean; runSeed?: number } | null>(null);
    const tutorialReturnFocus = useRef<HTMLElement | null>(null);
    const openTutorial = useCallback((lessonId?: string) => {
        const state = useAppStore.getState();
        const resume = state.view === 'playing' && state.run != null && state.run.status !== 'paused';
        tutorialReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (resume) state.pause();
        setTutorial({ lessonId, resume, runSeed: state.run?.runSeed });
    }, []);
    const closeTutorial = useCallback(() => {
        const state = useAppStore.getState();
        if (tutorial?.resume && state.view === 'playing' && state.run?.runSeed === tutorial.runSeed && state.run?.status === 'paused') state.resume();
        setTutorial(null);
        requestAnimationFrame(() => {
            if (tutorialReturnFocus.current?.isConnected) tutorialReturnFocus.current.focus();
            else focusAppMainLandmark();
        });
    }, [tutorial]);
    // Every interactive surface here is a real focusable element, so one directional focus driver
    // gives the whole game controller support rather than each screen needing its own.
    useGamepadNavigation();
    const { height, width } = useViewportSize();
    const {
        hydrated,
        hydrate,
        newlyUnlockedAchievements,
        openCollection,
        openProfile,
        openCodexFromMenu,
        openInventoryFromMenu,
        openModeSelect,
        openSettings,
        playtestRunEndAsk,
        run,
        saveData,
        settingsReturnView,
        subscreenReturnView,
        settings,
        view
    } = useAppStore(
        useShallow((state) => ({
            hydrated: state.hydrated,
            hydrate: state.hydrate,
            newlyUnlockedAchievements: state.newlyUnlockedAchievements,
            openCollection: state.openCollection,
            openProfile: state.openProfile,
            openCodexFromMenu: state.openCodexFromMenu,
            openInventoryFromMenu: state.openInventoryFromMenu,
            openModeSelect: state.openModeSelect,
            openSettings: state.openSettings,
            playtestRunEndAsk: state.playtestRunEndAsk !== null,
            run: state.run,
            saveData: state.saveData,
            settingsReturnView: state.settingsReturnView,
            subscreenReturnView: state.subscreenReturnView,
            settings: state.settings,
            view: state.view
        }))
    );
    // The Android app's back answers as Escape away from the menu (useHardwareBack.ts).
    useHardwareBack(view, hydrated && !hasDesktopBridge() && hardwareBackApplies());
    /*
     * The scale the app applies, and whether this window lays out roomy or compact. Both used to be
     * three literals here behind a variable called `safeUiScale` that nothing checked; they live in
     * `uiScaleLimits.ts` now, with the measurement that says what is actually safe.
     */
    const isCompactViewport = isCompactUiViewport({ height, width });
    const safeUiScale = safeUiScaleFor(settings.uiScale, { height, width });
    const reduceMotion = useEffectiveReducedMotion(settings.reduceMotion);
    const highContrast = settings.highContrast === true;
    const themeStyle = buildRendererThemeStyle(
        safeUiScale,
        isCompactViewport ? 'compact' : 'roomy',
        reduceMotion,
        highContrast
    );
    // Dialogs portal to `document.body`, outside the app root's inline theme: High Contrast goes on `<html>` too.
    useEffect(() => applyHighContrastToDocument(highContrast), [highContrast]);
    // Pixel art: the class on <html> and the flag the card textures read, set before anything below renders.
    setPixelArtActive(settings.pixelArt === true);
    const largerText = settings.largerText === true;
    useEffect(() => applyLargerTextToDocument(largerText), [largerText]);
    // Phone taps and controller rumble read this switch directly (vibrationSwitch.ts).
    setVibrationEnabled(settings.vibration !== false);
    const activeView = hydrated ? view : 'boot';
    const [introPlayback, setIntroPlayback] = useState<Exclude<IntroPlaybackState, 'playing'>>('pending');
    const shellChromeContract = getNavigationShellChromeContract({
        runPresent: Boolean(run),
        settingsReturnView,
        subscreenReturnView,
        view: activeView
    });
    const inGameSettingsOverlay =
        hydrated && view === 'settings' && shellChromeContract.shellChrome === 'gameplay_modal';
    /* SIDE-013/014 — logical `view` is inventory/codex but `data-view` stays `playing` so GameScreen stays mounted under the meta shell; store still owns `view` for Back/closeSubscreen. */
    const inGameShellOverlay =
        hydrated &&
        (view === 'inventory' || view === 'codex') &&
        shellChromeContract.shellChrome === 'gameplay_modal';
    const visualView = shellChromeContract.visualView;
    const suppressGameplayStatusOverlays = shellChromeContract.shellChrome === 'gameplay_modal';
    const showDevBlueprintExplorer = import.meta.env.DEV && window.location.pathname === '/__blueprint';
    // The test hall (`dev/TestHall.tsx`): every authored room, loadable into play.
    const showDevTestHall = import.meta.env.DEV && window.location.pathname === '/__hall';

    /*
     * What the friends list sees. A run in progress names its mode and floor; anything else is
     * just "in the menus" — presence says where a player is, never how a run is going.
     */
    useRichPresence({
        endless: run?.endless === true,
        floor: run?.board?.level ?? null,
        gameMode: run?.gameMode ?? null,
        inRun: visualView === 'playing'
    });

    const musicState = resolveAdaptiveMusicState({ run, view: visualView });
    const musicShellActive = hydrated && (visualView === 'menu' || visualView === 'playing');

    const feverDuck = useFeverDuck(run);
    const gapDuck = resolutionGapDuckMultiplier(run);
    useGameplayMusic({
        active: musicShellActive && musicState.active,
        track: musicState.track,
        // On a floor in a realm, that realm's music is the run music (`gameplayMusic.ts`).
        realm: run ? runRealmId(run) : null,
        masterVolume: settings.masterVolume,
        musicVolume: settings.musicVolume * musicState.volumeMultiplier * feverDuck * gapDuck,
        dailyMusic: settings.dailyMusicEnabled,
        suppressed: musicState.suppressed
    });

    const ambientGridState =
        hydrated &&
        (visualView === 'menu' ||
            visualView === 'playing' ||
            view === 'modeSelect' ||
            view === 'collection' ||
            view === 'profile' ||
            (view === 'inventory' && subscreenReturnView === 'menu') ||
            (view === 'codex' && subscreenReturnView === 'menu'))
            ? 'off'
            : 'on';
    const startupIntroContract = resolveStartupIntroAppContract({
        hydrated,
        introPlayback,
        view
    });
    const introOverlayVisible = startupIntroContract.overlayVisible;
    const showMainMenu = hydrated && view === 'menu';
    const showMenuShell = startupIntroContract.renderMenuShell;
    const menuShellBlurred = showMainMenu && startupIntroContract.menuPointerState === 'blocked';

    useEffect(() => {
        void hydrate();
    }, [hydrate]);

    // The card back the player picked in the Collection goes on the board; set before the preload below asks for it.
    useEffect(() => {
        if (hydrated) showEquippedCardBack(saveData);
    }, [hydrated, saveData]);

    /*
     * Start loading everything a run needs as soon as the save (and so the graphics setting) is
     * known - behind the intro and the menu - so by the time Play is pressed there is nothing left to
     * stream. The run's loading screen waits on the same promise.
     */
    useEffect(() => {
        if (hydrated) {
            noteBootMilestone('hydrated');
            void preloadRunAssets({ graphicsQuality: settings.graphicsQuality });
        }
        // Once: a later quality change does not need a second preload.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hydrated]);

    /** Dev-only: `/?hallRoom=<id>` boots straight into that test hall room once the save is loaded. */
    const [hallRoomId, setHallRoomId] = useState<TestHallRoomId | null>(null);
    useEffect(() => {
        if (!import.meta.env.DEV || !hydrated) {
            return;
        }
        void import('./dev/testHallLoader').then(({ startTestHallRoom, testHallRoomFromUrl }) => {
            const id = testHallRoomFromUrl();
            if (id !== null) {
                startTestHallRoom(id);
                setHallRoomId(id);
            }
        });
    }, [hydrated]);

    /** Dev-only: log telemetry to console so `trackEvent` calls are visible without a host sink. */
    useEffect(() => {
        if (!import.meta.env.DEV) {
            return undefined;
        }
        setTelemetrySink((event, payload) => {
            console.debug(`[telemetry] ${event}`, payload);
        });
        return () => {
            setTelemetrySink(null);
        };
    }, []);

    /** Performance study seam (`dev/perfSeam.ts`): only in a build made with VITE_PERF_SEAM=1. */
    useEffect(() => {
        if (import.meta.env.VITE_PERF_SEAM === '1') {
            void import('./dev/perfSeam').then((seam) => seam.installPerfSeam());
        }
    }, []);

    /** Dev-only E2E seam: keep long post-run UI tests focused on post-run behavior, not mismatch burn time. */
    useEffect(() => {
        if (!import.meta.env.DEV) {
            return undefined;
        }
        const w = window as Window & {
            __memoryDungeonE2e?: {
                forceGameOver: () => void;
                /** Voluntary replay (R13, `replay-record.ts`): the playtest's headline number, read off the save. */
                replayRecord: () => ReplayRecordSummary;
                startClassicGameOver: () => void;
                startFixture: (id: PlayablePathFixtureId) => Promise<void>;
                startTestHallRoom: (id: string) => Promise<boolean>;
                setRunProgress: (progress: {
                    totalScore?: number;
                    level?: number;
                    turnsThisFloor?: number;
                    activeMutators?: MutatorId[];
                    currentStreak?: number;
                }) => void;
            };
        };
        const forceCurrentRunGameOver = (): void => {
            const current = useAppStore.getState().run;
            if (!current) {
                return;
            }
            useAppStore.setState({
                view: 'gameOver',
                run: createGameOverRunSummary(current, [], 'quit')
            });
        };
        /*
         * Put a deep run's numbers into a shell that is standing on floor 1 (Gen 212).
         *
         * Every layout test this repository has ever run starts a fresh run, so the HUD has only
         * been laid out around the smallest numbers the game produces - a three-digit score and a
         * one-digit floor. The run census (Gen 207) says a real run carries **seven digits by floor
         * 60**, and the score lane is a fixed `min-width` box with `overflow: hidden` under it.
         * Playing sixty floors in a browser to find out is not a test anybody runs, so the seam
         * hands the shell the numbers instead.
         */
        const setRunProgress = (progress: {
            totalScore?: number;
            level?: number;
            turnsThisFloor?: number;
            /* The HUD grows a fifth lane once a mutator is on, and the chain lane grows a tier
               name and a multiplier chip once a streak holds. A fresh run has neither. */
            activeMutators?: MutatorId[];
            currentStreak?: number;
        }): void => {
            const current = useAppStore.getState().run;
            if (!current) {
                return;
            }
            useAppStore.setState({
                run: {
                    ...current,
                    activeMutators: progress.activeMutators ?? current.activeMutators,
                    turnsThisFloor: progress.turnsThisFloor ?? current.turnsThisFloor,
                    board: current.board && progress.level != null ? { ...current.board, level: progress.level } : current.board,
                    stats: {
                        ...current.stats,
                        totalScore: progress.totalScore ?? current.stats.totalScore,
                        currentLevelScore: progress.totalScore ?? current.stats.currentLevelScore,
                        currentStreak: progress.currentStreak ?? current.stats.currentStreak,
                        highestLevel: progress.level ?? current.stats.highestLevel
                    }
                }
            });
        };
        w.__memoryDungeonE2e = {
            forceGameOver: forceCurrentRunGameOver,
            replayRecord: () => summarizeReplayRecord(useAppStore.getState().saveData.playerStats?.replayRecord),
            setRunProgress,
            startClassicGameOver: () => {
                useAppStore.getState().startRun();
                forceCurrentRunGameOver();
            },
            /* Loads a test hall room (`test-hall-rooms.ts`) the way startFixture loads a fixture.
               Resolves false for an id the hall does not have, so a sweep cannot pass on a typo. */
            startTestHallRoom: async (id: string) => {
                const { isTestHallRoomId, startTestHallRoom } = await import('./dev/testHallLoader');
                if (!isTestHallRoomId(id)) {
                    return false;
                }
                startTestHallRoom(id);
                return true;
            },
            startFixture: async (id: PlayablePathFixtureId) => {
                const fixture = createPlayablePathFixture(id, {
                    bestScore: useAppStore.getState().saveData.bestScore
                });
                useAppStore.setState({
                    view: fixture.view,
                    run: fixture.run,
                    saveData: fixture.saveData,
                    settings: fixture.saveData.settings,
                    boardPinMode: false,
                    peekModeArmed: false,
                    tileSwapArmed: false,
                    tileSwapFirstTileId: null,
                    matchScorePop: null,
                    mismatchScorePop: null
                });
            }
        };
        return () => {
            delete w.__memoryDungeonE2e;
        };
    }, []);

    /*
     * OVR-008 / HUD-013 — z-index ladder (single reference; low → high where applicable):
     *
     * App shell (.content / App.module.css):
     *   0–1: menu / game shells (.menuLayer, .content).
     *   9000: StartupIntro root overlay (portaled to document.body — StartupIntro.module.css .overlay; inner UI uses local z-index).
     *   21: OverlayModal backdrop (pause, floor clear, abandon).
     *   22: Meta in-run modal (inventory/codex) — MetaScreen.module.css .modalOverlay (+ META-010 .modalOverlayDesk / .modalInnerDesk).
     *   24: Settings shell modal — SettingsScreen.module.css (in-run modal portaled to `document.body`).
     *   26: Settings' own confirms (unsaved, import, delete) — SettingsScreen.module.css .confirmLayer, over the shell
     *       and the write banner (25); their OverlayModal backdrop alone is 21 and opened unseen behind the shell.
     *
     * In-game column (GameScreen.module.css — SIDE-010 / safe-area QA):
     *   `.gameForeground` 1 — frames the scrollport; children establish sub-stacks. 10 while the store or the
     *       doors are up (`data-sheet-open`), in front of the ice sheet 8, the realm overlay 6 and the item drop 9.
     *   `gamePlayLayout` row: `.mainGameColumn` 0; `.leftToolbar` 3 (`.mobileCameraLeftToolbar` 8 on phones so the rail
     *       stays above the main column / HUD stack).
     *   Within `.mainGameColumn`: `.hudRow` 2; `.boardStage` 1; board tiles `.boardStage > :global(*)` 1;
     *       `.distractionHud` 4 (above tiles, still under the HUD row because `.boardStage` roots below `.hudRow`).
     *       `.matchScoreFloater` / `.mismatchScoreFloater` 5 — transient +score or “Miss” pop
     *       (`data-testid` `match-score-floater` / `mismatch-score-floater`); above distraction HUD, under in-run
     *       OverlayModal shells (21+).
     *       Anchored per `data-shell-layout` (`boardFloaterPlacement.ts`): pair centroid for a pointer, above
     *       the pair for touch / phone upright, a docked strip under the HUD for a phone sideways.
     */
    return (
        <TutorialHallContext.Provider value={openTutorial}>
        <div
            className={styles.app}
            data-ambient-grid={ambientGridState}
            data-reduce-motion={reduceMotion ? 'true' : 'false'}
            data-density={isCompactViewport ? 'compact' : 'roomy'}
            data-view={visualView}
            data-viewport={
                width <= VIEWPORT_MOBILE_MAX ? 'mobile' : width <= VIEWPORT_TABLET_MAX ? 'tablet' : 'desktop'
            }
            data-orientation={width > height ? 'landscape' : 'portrait'}
            style={themeStyle}
        >
            <a
                className={styles.skipLink}
                href={`#${APP_MAIN_LANDMARK_ID}`}
                onClick={(event: MouseEvent<HTMLAnchorElement>): void => {
                    /* Fragment navigation alone does not always move focus in embedded runtimes (e.g. Vitest). */
                    event.preventDefault();
                    focusAppMainLandmark();
                }}
            >
                {tr.s("Skip to main content")}
            </a>
            <div className={styles.ambientGlow} />
            <UiInteractionParticles reduceMotion={reduceMotion} lowQuality={settings.graphicsQuality === 'low'} />
            <main className={styles.content} data-app-scrollport id={APP_MAIN_LANDMARK_ID} tabIndex={-1}>
                {tutorial ? (
                    <Suspense fallback={<div role="status">{tr.s("Opening Tutorial Hall…")}</div>}>
                        <TutorialHall initialLessonId={tutorial.lessonId} onClose={closeTutorial} reduceMotion={reduceMotion} graphicsQuality={settings.graphicsQuality} />
                    </Suspense>
                ) : showDevBlueprintExplorer && DevBlueprintExplorer ? (
                    <Suspense fallback={<div role="status">{tr.s("Loading blueprint explorer...")}</div>}>
                        <DevBlueprintExplorer />
                    </Suspense>
                ) : showDevTestHall && DevTestHall ? (
                    <Suspense fallback={<div role="status">{tr.s("Loading the test hall...")}</div>}>
                        <DevTestHall />
                    </Suspense>
                ) : (
                    <>
                        {showMenuShell && (
                            <div
                                aria-hidden={introOverlayVisible}
                                className={`${styles.menuLayer} ${menuShellBlurred ? styles.menuLayerIntro : ''}`}
                                data-e2e-menu-pointer={startupIntroContract.menuPointerState}
                                data-startup-hydration={startupIntroContract.hydrationState}
                                data-startup-return-focus={startupIntroContract.returnFocusTestId}
                                data-testid="main-menu-focus-root"
                                tabIndex={-1}
                            >
                                {showMainMenu ? (
                                    <MainMenu
                                        saveData={saveData}
                                        reduceMotion={reduceMotion}
                                        suppressMenuBackgroundFallback={introOverlayVisible}
                                        onOpenSettings={() => openSettings('menu')}
                                        onOpenProfile={openProfile}
                                        onOpenCollection={openCollection}
                                        onOpenCodex={openCodexFromMenu}
                                        onOpenInventory={openInventoryFromMenu}
                                        onPlay={openModeSelect}
                                    />
                                ) : null}
                            </div>
                        )}

                        {introOverlayVisible &&
                            createPortal(
                                <StartupIntro
                                    graphicsQuality={hydrated ? settings.graphicsQuality : undefined}
                                    onComplete={() => setIntroPlayback('done')}
                                    reduceMotion={reduceMotion}
                                />,
                                document.body
                            )}

                        {hydrated && view === 'modeSelect' && <ChooseYourPathScreen />}

                        {hydrated && view === 'collection' && <CollectionScreen />}

                        {hydrated && view === 'profile' && <ProfileScreen />}

                        {hydrated && view === 'inventory' && subscreenReturnView === 'menu' && <InventoryScreen />}

                        {hydrated && view === 'codex' && subscreenReturnView === 'menu' && <CodexScreen />}

                        {hydrated && view === 'settings' && !inGameSettingsOverlay && <SettingsScreen />}

                        {/* The self-guided playtest's questions about the last run come before the next run's board (`PlaytestLayer`). */}
                        {hydrated && view === 'playing' && run && playtestRunEndAsk ? (
                            <RunLoadingScreen quality={settings.graphicsQuality} reduceMotion={reduceMotion} run={run} />
                        ) : null}

                        {hydrated &&
                            (view === 'playing' || shellChromeContract.boardMounted) &&
                            run &&
                            !playtestRunEndAsk && (
                                <Suspense
                                    fallback={
                                        <RunLoadingScreen
                                            quality={settings.graphicsQuality}
                                            reduceMotion={reduceMotion}
                                            run={run}
                                        />
                                    }
                                >
                                    {/*
                                     * Inert while a shell is stacked over it. The board stays mounted so the run
                                     * survives, but it is covered: leaving it live left every tool button and the
                                     * board itself in the tab order behind a panel that hides them, and a click at
                                     * their centre landed on the panel instead. Covered and unusable should say so.
                                     */}
                                    <div
                                        className={styles.gameplayLayer}
                                        inert={inGameShellOverlay}
                                    >
                                        <GameScreen
                                            achievements={newlyUnlockedAchievements}
                                            run={run}
                                            suppressStatusOverlays={suppressGameplayStatusOverlays}
                                        />
                                    </div>
                                </Suspense>
                            )}

                {/* Portal: `main` uses CSS `zoom` for UI scale; fixed overlays inside it become positioned
                    relative to the zoomed box and can inflate `data-app-scrollport` scrollHeight (mobile-layout). */}
                        {inGameSettingsOverlay &&
                            createPortal(<SettingsScreen presentation="modal" />, document.body)}

                        {inGameShellOverlay ? (
                            <div
                                className={`${metaScreenStyles.modalOverlay} ${metaScreenStyles.modalOverlayDesk}`}
                                data-in-run-meta-shell="desk"
                                style={GAMEPLAY_VISUAL_CSS_VARS}
                            >
                                <div className={`${metaScreenStyles.modalInner} ${metaScreenStyles.modalInnerDesk}`}>
                                    {view === 'inventory' ? (
                                        <InventoryScreen stackedOnGameplay />
                                    ) : (
                                        <CodexScreen stackedOnGameplay />
                                    )}
                                </div>
                            </div>
                        ) : null}

                        {hydrated && view === 'gameOver' && run?.lastRunSummary && <GameOverScreen run={run} />}

                        <PlaytestLayer ready={hydrated && !introOverlayVisible && !tutorial} />

                        {hallRoomId !== null && DevTestHallBadge && view === 'playing' ? (
                            <Suspense fallback={null}>
                                <DevTestHallBadge roomId={hallRoomId} />
                            </Suspense>
                        ) : null}
                    </>
                )}
            </main>
        </div>
        </TutorialHallContext.Provider>
    );
};

export default App;
