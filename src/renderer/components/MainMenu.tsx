import { COMPONENT_PROSE } from '../copy/componentProse';
import { tr } from '../../shared/i18n';
import type { SaveData } from '../../shared/contracts';
import { getProfileSummaryRows } from '../../shared/profile-summary';
import { useRef, useState, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { UI_ART } from '../assets/ui';
import { desktopClient, hasDesktopBridge } from '../desktop-client';
import { useViewportSize } from '../hooks/useViewportSize';
import { usePlatformTiltField } from '../platformTilt/usePlatformTiltField';
import {
    playMenuOpenSfx,
    playUiBackSfx,
    resumeUiSfxContext,
    uiSfxGainFromSettings
} from '../audio/uiSfx';
import { CathedralScene } from './CathedralScene';
import MainMenuBackground from './MainMenuBackground';
import { SAVE_RECOVERY_COPY } from '../copy/saveRecoveryNotice';
import { useTutorialHall } from './tutorialHallContext';
import { useAppStore } from '../store/useAppStore';
import styles from './MainMenu.module.css';
import { GlobalRecordBadge } from './GlobalRecord';
import { SUSPENDED_RUN_COPY } from '../copy/suspendedRunCopy';
import FlashingLightsNotice from './FlashingLightsNotice';
import MemoryHelpNote from './MemoryHelpNote';
import { getReleaseTag } from '../releaseTag';

interface MainMenuProps {
    saveData: SaveData;
    reduceMotion: boolean;
    suppressMenuBackgroundFallback?: boolean;
    onPlay: () => void;
    onOpenCollection: () => void;
    onOpenProfile: () => void;
    onOpenCodex: () => void;
    onOpenInventory: () => void;
    onOpenSettings: () => void;
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'] as const;

/**
 * The start menu as the title page of the book the run is set in ("The Margin"): the title on
 * one side, the contents on the other — Play as the first entry, the rest as a numbered ladder
 * with leader rules — and a colophon at the foot that says where this profile stands.
 *
 * Layout is fluid, not fitted: type and spacing scale with the viewport through `clamp()` and
 * `dvh`, the spread goes to one column when the page is narrow or short, and nothing is zoomed.
 * The old shell scaled a fixed layout with CSS `zoom` behind six viewport regimes, which is why
 * phones got a left-aligned half-page and short landscapes an off-centre stack.
 */
const MainMenu = ({
    saveData,
    reduceMotion,
    suppressMenuBackgroundFallback = false,
    onPlay,
    onOpenCollection,
    onOpenProfile,
    onOpenCodex,
    onOpenInventory,
    onOpenSettings
}: MainMenuProps) => {
    const openTutorial = useTutorialHall();
    const releaseTag = getReleaseTag();
    const {
        achievementBridgeNotice,
        clearAchievementBridgeNotice,
        persistenceWriteNotice,
        clearPersistenceWriteNotice,
        recoverUnreadableSave,
        saveReadFailureNotice,
        saveWritesBlockedByReadFailure,
        suspendedRun,
        continueSuspendedRun
    } = useAppStore(
        useShallow((state) => ({
            suspendedRun: state.suspendedRun,
            continueSuspendedRun: state.continueSuspendedRun,
            achievementBridgeNotice: state.achievementBridgeNotice,
            clearAchievementBridgeNotice: state.clearAchievementBridgeNotice,
            persistenceWriteNotice: state.persistenceWriteNotice,
            clearPersistenceWriteNotice: state.clearPersistenceWriteNotice,
            recoverUnreadableSave: state.recoverUnreadableSave,
            saveReadFailureNotice: state.saveReadFailureNotice,
            saveWritesBlockedByReadFailure: state.saveWritesBlockedByReadFailure
        }))
    );
    const shellRef = useRef<HTMLElement | null>(null);
    const { tiltRef: menuFieldTiltRef } = usePlatformTiltField({
        enabled: true,
        reduceMotion,
        surfaceRef: shellRef,
        strength: 1
    });
    const { height, width } = useViewportSize();
    const profileRows = getProfileSummaryRows(saveData);
    const profileLevel = profileRows.find((row) => row.id === 'profile_level')?.value ?? '1';
    const bestScore = profileRows.find((row) => row.id === 'best_score')?.value ?? '0';
    const lastRun = saveData.lastRunSummary;
    const entries = [
        { label: tr.s('Tutorial Hall'), note: tr.s('Learn by playing'), onClick: () => openTutorial?.() },
        { label: tr.s('Collection'), note: tr.s('Achievements and unlocks'), onClick: onOpenCollection },
        { label: tr.s('Profile'), note: tr.s('Marks and records'), onClick: onOpenProfile },
        { label: tr.s('Inventory'), note: tr.s('What you carry'), onClick: onOpenInventory },
        { label: tr.s('Codex'), note: tr.s('How the dungeon works'), onClick: onOpenCodex },
        { label: tr.s('Settings'), note: tr.s('Sound, motion, display'), onClick: onOpenSettings }
    ];
    const uiGain = uiSfxGainFromSettings(saveData.settings.masterVolume, saveData.settings.sfxVolume);
    // The nave leans in with the player: while Play has the pointer or the focus its candles burn up.
    const [playWarm, setPlayWarm] = useState(false);
    // Bumped when a first-boot note closes, so the menu re-renders and the next one (`MemoryHelpNote`) can show.
    const [, setFirstBootNotesClosed] = useState(0);
    // The way in (Play, or Continue when a run is put down): a pad's first press lands here, and a first-boot note
    // put away hands its focus back here rather than dropping it on the page (2026-12-14).
    const primaryEntryRef = useRef<HTMLButtonElement | null>(null);
    const onFirstBootNoteClosed = (): void => {
        setFirstBootNotesClosed((count) => count + 1);
        // After the note has gone and a sheet's focus trap has handed back what it held: two frames.
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                const active = document.activeElement;
                if (active === null || active === document.body || !active.isConnected) {
                    primaryEntryRef.current?.focus({ preventScroll: true });
                }
            })
        );
    };
    // A first-boot note shown as a sheet over the menu (`MenuFirstBootNote`) holds the menu behind it inert.
    const [noteSheetOpen, setNoteSheetOpen] = useState(false);
    const playMenuOpen = (): void => {
        resumeUiSfxContext();
        playMenuOpenSfx(uiGain);
    };
    const playUiBack = (): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
    };

    return (
        <section className={styles.shell} ref={shellRef}>
            <MainMenuBackground
                fieldTiltRef={menuFieldTiltRef}
                graphicsQuality={saveData.settings.graphicsQuality}
                height={height}
                reduceMotion={reduceMotion}
                suppressLoadingFallback={suppressMenuBackgroundFallback}
                width={width}
            />
            <div aria-hidden="true" className={styles.sceneLayer}>
                <CathedralScene quality={saveData.settings.graphicsQuality} reduceMotion={reduceMotion} stirred={playWarm} />
            </div>
            <div aria-hidden="true" className={styles.scrim} />

            <div className={styles.page} data-testid="main-menu-page">
                {persistenceWriteNotice ? (
                    <div className={styles.note} role="alert">
                        <span>{persistenceWriteNotice}</span>
                        <button className={styles.noteAction} type="button" onClick={clearPersistenceWriteNotice}>
                            {tr.s("Dismiss")}
                        </button>
                    </div>
                ) : null}

                {saveReadFailureNotice ? (
                    <div className={styles.note} role="alert">
                        <span className={styles.noteTitle}>{SAVE_RECOVERY_COPY.title}</span>
                        <span>{saveReadFailureNotice}</span>
                        {saveWritesBlockedByReadFailure ? (
                            <>
                                <span className={styles.noteDetail}>{SAVE_RECOVERY_COPY.detail}</span>
                                <button
                                    className={styles.noteAction}
                                    type="button"
                                    onClick={() => {
                                        void recoverUnreadableSave();
                                    }}
                                >
                                    {SAVE_RECOVERY_COPY.action}
                                </button>
                            </>
                        ) : null}
                    </div>
                ) : null}

                <FlashingLightsNotice onClosed={onFirstBootNoteClosed} onSheetChange={setNoteSheetOpen} />
                <MemoryHelpNote onClosed={onFirstBootNoteClosed} onOpenSettings={onOpenSettings} onSheetChange={setNoteSheetOpen} />

                {achievementBridgeNotice ? (
                    <div className={styles.note} role="status">
                        <span>{achievementBridgeNotice}</span>
                        <button className={styles.noteAction} type="button" onClick={clearAchievementBridgeNotice}>
                            {tr.s("Dismiss")}
                        </button>
                    </div>
                ) : null}

                <div aria-hidden={noteSheetOpen || undefined} className={styles.spread} inert={noteSheetOpen || undefined}>
                    <header className={styles.titleBlock}>
                        {/* The crest hangs in its own light: the halo breathes behind it, the crest rides a slow swell. */}
                        <span aria-hidden="true" className={styles.crestMount}>
                            <img alt="" className={styles.crest} src={UI_ART.brandCrest} />
                        </span>
                        <p className={styles.eyebrow}>{tr.s("Seeker of Shards")}</p>
                        {/*
                          * The space between the words is real text, not a gap the layout draws.
                          * The two spans stack because `.title` is a column flex container, which
                          * also means a whitespace-only node between them renders nothing - but it
                          * is in the accessible name, and without it the `h1` read "MemoryDungeon"
                          * to a screen reader. Found in Gen 253 by a demo-readiness assertion that
                          * had been red on main long enough for nobody to notice.
                          */}
                        <div className={styles.titleMount}>
                            <h1 className={styles.title}>
                                <span>{tr.s("Memory")}</span>{' '}
                                <span>{tr.s("Dungeon")}</span>
                            </h1>
                            {/* A stamp beside the title, outside the h1 so its name stays "Memory Dungeon". */}
                            {releaseTag ? (
                                <span className={styles.releaseTag} data-testid="main-menu-release-tag">
                                    {tr.s("Beta")}
                                </span>
                            ) : null}
                        </div>
                        <span aria-hidden="true" className={styles.rule} />
                        <p className={styles.tagline}>{COMPONENT_PROSE.mainMenuTestYourMindConquer}</p>
                        <GlobalRecordBadge onChallenge={() => { playMenuOpen(); onPlay(); }} />
                    </header>

                    <section className={styles.contents} data-testid="main-menu-primary-meta-frame">
                        <p className={styles.contentsHead}>{tr.s("Contents")}</p>
                        <div aria-label={tr.s("Primary actions")} className={styles.ladder} role="group">
                            {suspendedRun ? (
                                // A run put down mid-way (`suspendedRun.ts`) is the first thing on the page: it picks
                                // up paused where it was left. A new run beside it starts over, and replaces it.
                                <div className={styles.playRow} data-testid="main-menu-continue-row">
                                    <button
                                        aria-label={tr.s("Continue")}
                                        className={`${styles.entry} ${styles.entryPlay}`}
                                        data-pad-initial-focus=""
                                        data-testid="main-menu-continue"
                                        ref={primaryEntryRef}
                                        type="button"
                                        onBlur={() => setPlayWarm(false)}
                                        onFocus={() => setPlayWarm(true)}
                                        onPointerEnter={() => setPlayWarm(true)}
                                        onPointerLeave={() => setPlayWarm(false)}
                                        onClick={() => {
                                            playMenuOpen();
                                            continueSuspendedRun();
                                        }}
                                    >
                                        <span className={styles.numeral} translate="no">{NUMERALS[0]}</span>
                                        <span className={styles.entryTitle}>{tr.s("Continue")}</span>
                                        <span aria-hidden="true" className={styles.leader} />
                                        <span className={styles.entryNote}>{SUSPENDED_RUN_COPY.note(suspendedRun)}</span>
                                    </button>
                                    <button
                                        aria-label={tr.s("New run")}
                                        className={`${styles.entry} ${styles.entryQuiet} ${styles.entryNewRun}`}
                                        type="button"
                                        onClick={() => {
                                            playMenuOpen();
                                            onPlay();
                                        }}
                                    >
                                        <span className={styles.entryTitle}>{tr.s("New run")}</span>
                                    </button>
                                </div>
                            ) : null}
                            {suspendedRun ? null : (
                            <div className={styles.playRow}>
                                <button
                                    aria-label={tr.s("Play")}
                                    className={`${styles.entry} ${styles.entryPlay}`}
                                    data-pad-initial-focus=""
                                    ref={primaryEntryRef}
                                    type="button"
                                    onBlur={() => setPlayWarm(false)}
                                    onFocus={() => setPlayWarm(true)}
                                    onPointerEnter={() => setPlayWarm(true)}
                                    onPointerLeave={() => setPlayWarm(false)}
                                    onClick={() => {
                                        playMenuOpen();
                                        onPlay();
                                    }}
                                >
                                    <span className={styles.numeral} translate="no">{NUMERALS[0]}</span>
                                    <span className={styles.entryTitle}>{tr.s("Play")}</span>
                                    <span aria-hidden="true" className={styles.leader} />
                                    <span className={styles.entryNote}>
                                        {lastRun ? tr`Floor ${lastRun.highestLevel} last time` : tr.s('Begin the descent')}
                                    </span>
                                </button>
                            </div>
                            )}
                            <div className={styles.entries} data-testid="main-menu-secondary-actions">
                                {entries.map((entry, index) => (
                                    <button
                                        aria-label={entry.label}
                                        className={styles.entry}
                                        key={entry.label}
                                        style={{ '--menu-entry-order': index + 1 } as CSSProperties}
                                        type="button"
                                        onClick={() => {
                                            playMenuOpen();
                                            entry.onClick();
                                        }}
                                    >
                                        <span className={styles.numeral} translate="no">{NUMERALS[index + 1]}</span>
                                        <span className={styles.entryTitle}>{entry.label}</span>
                                        <span aria-hidden="true" className={styles.leader} />
                                        <span className={styles.entryNote}>{entry.note}</span>
                                    </button>
                                ))}
                                {hasDesktopBridge() ? (
                                    <button
                                        aria-label={tr.s("Exit Game")}
                                        className={`${styles.entry} ${styles.entryQuiet}`}
                                        type="button"
                                        onClick={() => {
                                            playUiBack();
                                            void desktopClient.quitApp();
                                        }}
                                    >
                                        <span className={styles.numeral} translate="no">{NUMERALS[entries.length + 1]}</span>
                                        <span className={styles.entryTitle}>{tr.s("Exit Game")}</span>
                                        <span aria-hidden="true" className={styles.leader} />
                                        <span className={styles.entryNote}>{tr.s("Close the book")}</span>
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    </section>
                </div>

                <footer aria-hidden={noteSheetOpen || undefined} className={styles.colophon} data-testid="main-menu-colophon">
                    <span>{tr.s("Level")} {profileLevel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tr.s("Best")} {bestScore}</span>
                    {lastRun ? (
                        <>
                            <span aria-hidden="true">·</span>
                            <span>{tr.s("Last descent to floor")} {lastRun.highestLevel}</span>
                        </>
                    ) : null}
                </footer>
            </div>
        </section>
    );
};

export default MainMenu;
