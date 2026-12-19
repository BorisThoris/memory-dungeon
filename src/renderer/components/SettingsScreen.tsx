import { COMPONENT_PROSE } from '../copy/componentProse';
import { tr } from '../../shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
    type BoardPresentationMode,
    type BoardScreenSpaceAA,
    type CameraViewportModePreference,
    type DisplayMode,
    type GraphicsQualityPreset,
    type Settings,
    type WeakerShuffleMode
} from '../../shared/contracts';
import { FEATURE_CLOUD_SAVE } from '../../shared/feature-flags';
import { hasDesktopBridge } from '../desktop-client';
import { getProfileSummaryRows, getSaveTrustRows } from '../../shared/profile-summary';
import { getPremiumEconomyPolicyRows } from '../../shared/premium-economy-policy';

import { DEFAULT_SETTINGS, SETTINGS_NUMERIC_RANGES } from '../../shared/save-data';
import {
    isNarrowShortLandscapeForMenuStack,
    isShortLandscapeViewport,
    VIEWPORT_LANDSCAPE_STACK_MAX_WIDTH,
    VIEWPORT_MOBILE_MAX
} from '../breakpoints';
import { useEscapeLeaves } from '../hooks/useEscapeLeaves';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useViewportSize } from '../hooks/useViewportSize';
import { runPersistenceInBackground } from '../store/backgroundPersistence';
import {
    playUiBackSfx,
    playUiClickSfx,
    playUiConfirmSfx,
    playUiCounterSfx,
    resumeUiSfxContext,
    uiSfxGainFromSettings
} from '../audio/uiSfx';
import { useAppStore } from '../store/useAppStore';
import { OverlayActionDock } from '../ui';
import { pairProximityUiStrings } from '../ui/strings/pairProximityUi';
import packageJson from '../../../package.json';
import { GAMEPLAY_VISUAL_CSS_VARS } from './gameplayVisualConfig';
import OverlayModal from './OverlayModal';
import { ABOUT_COPY, CREDIT_GROUPS, PRIVACY_POLICY_URL, SOFTWARE_LICENCES } from '../copy/aboutCopy';
import { buildSupportMailto, currentSupportContext } from '../supportReport';
import { downloadPlaytestReport, downloadSaveExport, parseSaveExport } from '../saveTransfer';
import { buildPlaytestReport } from '../../shared/playtest-report';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import { playtestModeOn } from '../store/playtestState';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { DEFAULT_KEY_BINDINGS, keyCodeLabel } from '../../shared/key-bindings';
import { KEY_BINDINGS_COPY } from '../copy/keyBindingsCopy';
import { PATCH_NOTES, PATCH_NOTES_COPY } from '../copy/patchNotesCopy';
import KeyBindingsEditor from './KeyBindingsEditor';
import type { SaveData } from '../../shared/contracts';
import { DIAGNOSTICS_COPY, SAVE_FILE_COPY } from '../copy/diagnosticsSettings';
import { SETTINGS_FOOTER_HINT, SETTINGS_HINTS } from '../copy/settingsHints';
import { LanguageRow } from './LanguageRow';
import { SegmentedControl, SettingsSection, SliderRow, ToggleRow } from './SettingsControls';
import {
    DEFAULT_SUBSECTION_BY_CATEGORY,
    SETTINGS_CATEGORIES,
    SETTINGS_SUBSECTIONS,
    type SettingsCategory,
    type SettingsSubsection
} from './settingsNavigationModel';
import styles from './SettingsScreen.module.css';
import { useDevOptions } from '../dev/useDevOptions';
import { useGamepadPrompts } from '../input/lastInputDevice';

interface SettingsScreenProps {
    presentation?: 'page' | 'modal';
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

/**
 * Settings as a page of "The Margin": the categories are a numbered contents ladder in the
 * left margin, the chosen category is a chapter on the right — ruled sections, each control a
 * line with its name, its note and its value — and the actions are outlined words on the foot
 * rule. In a run it is the same page set over the board as a dialog. The shell's layout
 * (desktop, wide-short, stacked, short-stacked) is decided from the viewport as before and
 * reported on `data-settings-layout`; a stacked shell's category chooser is one <select>.
 */
const SettingsScreen = ({ presentation = 'page' }: SettingsScreenProps) => {
    /*
     * Window mode, crash logs and the save file belong to the desktop build (`src/main`): on the web
     * and in the Play app a window-mode choice was saved and never applied, the crash line spoke of
     * logs nobody writes, and Show save file opened nothing.
     */
    const desktop = hasDesktopBridge();
    const padPrompts = useGamepadPrompts();
    const comboPopEffects = useDevOptions(state => state.comboPopEffects);
    const setComboPopEffects = useDevOptions(state => state.setComboPopEffects);
    const {
        clearPersistenceWriteNotice,
        closeSettings,
        deleteAllProgress,
        endPlaytest,
        importSaveData,
        runInProgress,
        persistenceWriteNotice,
        priorCrashNotice,
        revealSaveFile,
        settings,
        saveData,
        updateSettings
    } = useAppStore(
        useShallow((state) => ({
            clearPersistenceWriteNotice: state.clearPersistenceWriteNotice,
            closeSettings: state.closeSettings,
            deleteAllProgress: state.deleteAllProgress,
            endPlaytest: state.endPlaytest,
            importSaveData: state.importSaveData,
            runInProgress: state.run !== null,
            persistenceWriteNotice: state.persistenceWriteNotice,
            priorCrashNotice: state.priorCrashNotice,
            revealSaveFile: state.revealSaveFile,
            settings: state.settings,
            saveData: state.saveData,
            updateSettings: state.updateSettings
        }))
    );
    const [draft, setDraft] = useState<Settings>(settings);
    const [activeCategory, setActiveCategory] = useState<SettingsCategory>('gameplay');
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [progressDeleted, setProgressDeleted] = useState(false);
    const [importCandidate, setImportCandidate] = useState<SaveData | null>(null);
    const [transferNote, setTransferNote] = useState<string | null>(null);
    const [playtestReportText, setPlaytestReportText] = useState<string | null>(null);
    const { copy: copyPlaytestReport, state: playtestCopyState } = useCopyToClipboard();
    // On a phone the status and the text open below the fold, and the press seemed to do nothing: bring them into view
    // whenever a status shows or the text is (re)built, whichever button did it; not when the status fades back.
    const playtestReportStatusRef = useRef<HTMLParagraphElement | null>(null);
    const playtestReportTextRef = useRef<HTMLTextAreaElement | null>(null);
    const playtestReportShownRef = useRef<string | null>(null);
    useEffect(() => {
        const textChanged = playtestReportText !== playtestReportShownRef.current;
        playtestReportShownRef.current = playtestReportText;
        if (playtestReportText === null || (!textChanged && playtestCopyState === 'idle')) return;
        playtestReportTextRef.current?.scrollIntoView?.({ block: 'nearest' });
        playtestReportStatusRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [playtestReportText, playtestCopyState]);
    // The self-guided playtest (ST-8, `playtest-answers.ts`): ended here, once the report is copied.
    const playtestOn = playtestModeOn(saveData);
    const [endPlaytestConfirmOpen, setEndPlaytestConfirmOpen] = useState(false);
    const [playtestEnded, setPlaytestEnded] = useState(false);
    const endPlaytestTitleId = useId();
    const [activeSubsection, setActiveSubsection] = useState<SettingsSubsection>(
        DEFAULT_SUBSECTION_BY_CATEGORY.gameplay
    );
    const isModal = presentation === 'modal';
    const modalShellRef = useRef<HTMLElement | null>(null);
    const { height: viewportHeight, width: viewportWidth } = useViewportSize();
    const titleId = useId();
    const title = isModal ? tr.s('Run Settings') : tr.s('Settings');
    const eyebrow = isModal ? tr.s('Paused') : tr.s('Preferences');
    const profileSummaryRows = getProfileSummaryRows(saveData);
    const saveTrustRows = getSaveTrustRows(saveData);
    const premiumEconomyRows = getPremiumEconomyPolicyRows();

    const isDirty = JSON.stringify(draft) !== JSON.stringify(settings);
    const draftKeyBindings = draft.keyBindings ?? DEFAULT_KEY_BINDINGS;
    const [unsavedBackOpen, setUnsavedBackOpen] = useState(false);
    const lastCounterTickAtRef = useRef(0);
    const isPhoneViewport = viewportWidth <= VIEWPORT_MOBILE_MAX;
    const isShortLandscapeShell = isShortLandscapeViewport(viewportWidth, viewportHeight);
    const stackedSettingsShell = isPhoneViewport || isNarrowShortLandscapeForMenuStack(viewportWidth, viewportHeight);
    const shortLandscapeStackedShell = stackedSettingsShell && isShortLandscapeShell;
    /** Non-stacked short-landscape wider than narrow-stack cap (961–1023px, etc.): same shell as 1280×720, not bare desktop. */
    const wideShortDesktopShell =
        !stackedSettingsShell &&
        isShortLandscapeViewport(viewportWidth, viewportHeight) &&
        viewportWidth > VIEWPORT_LANDSCAPE_STACK_MAX_WIDTH;
    const footerButtonSize = stackedSettingsShell ? 'sm' : 'md';
    const activeCategoryMeta = SETTINGS_CATEGORIES.find((item) => item.id === activeCategory) ?? SETTINGS_CATEGORIES[0];
    const subsectionOptions = SETTINGS_SUBSECTIONS[activeCategory];
    /** Wide-short (e.g. 1280×720): one subsection at a time so the right column scroll region stays usable with full Gameplay subsections. */
    const subsectionOneAtATime = subsectionOptions.length > 1;
    const showSubsectionNav = subsectionOneAtATime && subsectionOptions.length > 1;
    const showSubsection = (id: SettingsSubsection): boolean =>
        !subsectionOneAtATime || activeSubsection === id;
    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);
    const playUiClick = (): void => {
        resumeUiSfxContext();
        playUiClickSfx(uiGain);
    };
    const playUiConfirm = (): void => {
        resumeUiSfxContext();
        playUiConfirmSfx(uiGain);
    };
    const playUiCounter = (): void => {
        const now = Date.now();
        if (now - lastCounterTickAtRef.current < 70) {
            return;
        }
        lastCounterTickAtRef.current = now;
        resumeUiSfxContext();
        playUiCounterSfx(uiGain);
    };
    const playUiBack = (): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
    };

    useEffect(() => {
        setDraft(settings);
    }, [settings]);

    // A new category opens at its first subsection. A resize keeps the one open: the subsections depend only on the
    // category, and a phone's soft keyboard or a rotation flips the short-landscape shells, which reset the page
    // mid-task (the playtest report closed on the RT7 tablet when pasting opened the keyboard, 2026-12-05).
    useEffect(() => {
        setActiveSubsection(DEFAULT_SUBSECTION_BY_CATEGORY[activeCategory]);
    }, [activeCategory]);

    useModalFocusTrap({ active: isModal, containerRef: modalShellRef });

    const patchSettings = <Key extends keyof Settings>(key: Key, value: Settings[Key]): void => {
        if (draft[key] === value) {
            return;
        }
        if (typeof value === 'string') {
            playUiClick();
        } else {
            playUiCounter();
        }
        setDraft((current) => ({
            ...current,
            [key]: value
        }));
    };

    const handleSave = (): void => {
        playUiConfirm();
        runPersistenceInBackground(() => updateSettings(draft));
    };

    const handleBack = (): void => {
        playUiBack();
        if (isDirty) {
            setUnsavedBackOpen(true);
            return;
        }
        closeSettings();
    };

    useEscapeLeaves(handleBack);

    const handleResetToDefaults = (): void => {
        playUiConfirm();
        const next: Settings = {
            ...DEFAULT_SETTINGS,
            debugFlags: { ...DEFAULT_SETTINGS.debugFlags }
        };
        setDraft(next);
        runPersistenceInBackground(() => updateSettings(next));
    };

    return (
        <>
            {persistenceWriteNotice ? (
                <div className={styles.persistWriteBanner} role="alert">
                    <span>{persistenceWriteNotice}</span>
                    <button
                        type="button"
                        className={styles.persistWriteBannerDismiss}
                        onClick={clearPersistenceWriteNotice}
                    >
                        {tr.s("Dismiss")}
                    </button>
                </div>
            ) : null}
        <section
            aria-labelledby={isModal ? titleId : undefined}
            aria-modal={isModal ? 'true' : undefined}
            className={`${styles.shell} ${isModal ? styles.shellModal : ''} ${stackedSettingsShell ? styles.stackedShell : ''} ${wideShortDesktopShell ? styles.wideShortShell : ''} ${shortLandscapeStackedShell ? styles.shortLandscapeShell : ''}`.trim()}
            data-settings-layout={
                shortLandscapeStackedShell ? 'short-stacked' : wideShortDesktopShell ? 'wide-short' : stackedSettingsShell ? 'stacked' : 'desktop'
            }
            data-testid={isModal ? 'settings-modal-shell' : undefined}
            ref={modalShellRef}
            role={isModal ? 'dialog' : undefined}
            style={isModal ? GAMEPLAY_VISUAL_CSS_VARS : undefined}
            tabIndex={isModal ? -1 : undefined}
        >
            <div className={styles.fitViewport}>
                <div className={styles.fitMeasureOuter}>
                    <div
                        className={styles.fitZoomInner}
                        data-testid="settings-shell-fit-zoom"
                        style={{ zoom: 1 }}
                    >
                        <div
                            className={`${styles.panel} ${isModal ? styles.panelModal : ''}`.trim()}
                            data-testid="settings-shell-panel"
                        >
                            <div className={styles.frame}>
                                <aside className={styles.sidebar}>
                                    <div className={styles.sidebarHeader}>
                                        <p className={styles.eyebrow}>{eyebrow}</p>
                                        {isModal ? (
                                            <h2 className={styles.shellTitle} id={titleId}>
                                                {title}
                                            </h2>
                                        ) : (
                                            <h1 className={styles.shellTitle} id={titleId}>
                                                {title}
                                            </h1>
                                        )}
                                    </div>

                                    <nav className={styles.categoryNav}>
                                        {SETTINGS_CATEGORIES.map((category, index) => (
                                            <button
                                                aria-pressed={activeCategory === category.id}
                                                className={`${styles.categoryButton} ${activeCategory === category.id ? styles.categoryButtonActive : ''}`.trim()}
                                                key={category.id}
                                                onClick={() => {
                                                    playUiClick();
                                                    setActiveCategory(category.id);
                                                }}
                                                type="button"
                                            >
                                                {/* The rail picks; the header describes what was picked. */}
                                                <span aria-hidden="true" className={styles.numeral} translate="no">
                                                    {NUMERALS[index]}
                                                </span>
                                                <span className={styles.categoryLabel}>{category.label}</span>
                                                <span aria-hidden="true" className={styles.leader} />
                                            </button>
                                        ))}
                                    </nav>

                                    {/* Phones get the same choice as one menu row instead of six stacked cards. */}
                                    <label className={styles.categoryMenu}>
                                        <span className={styles.srOnly}>{tr.s("Settings category")}</span>
                                        <select
                                            className={styles.categorySelect}
                                            data-testid="settings-category-menu"
                                            onChange={(event) => {
                                                playUiClick();
                                                setActiveCategory(event.target.value as typeof activeCategory);
                                            }}
                                            value={activeCategory}
                                        >
                                            {SETTINGS_CATEGORIES.map((category) => (
                                                <option key={category.id} value={category.id}>
                                                    {category.label}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </aside>

                                <div className={styles.contentPane}>
                                    {/*
                                      * The category is named once. This header used to print it
                                      * as an eyebrow and again as the title, directly under the
                                      * rail entry that had just named it a third time.
                                      */}
                                    <header className={styles.contentHeader}>
                                        {isModal ? (
                                            <h3 className={styles.contentTitle}>{activeCategoryMeta.label}</h3>
                                        ) : (
                                            <h2 className={styles.contentTitle}>{activeCategoryMeta.label}</h2>
                                        )}
                                        <p className={styles.headerCopy}>{activeCategoryMeta.note}</p>
                                    </header>

                                    {showSubsectionNav ? (
                                        <div
                                            aria-label={tr`${activeCategoryMeta.label} sections`}
                                            className={styles.subsectionNav}
                                            data-testid="settings-subsection-nav"
                                            role="group"
                                        >
                                            {subsectionOptions.map((option) => (
                                                <button
                                                    aria-pressed={activeSubsection === option.id}
                                                    className={`${styles.subsectionButton} ${activeSubsection === option.id ? styles.subsectionButtonActive : ''}`.trim()}
                                                    key={option.id}
                                                    onClick={() => {
                                                        playUiClick();
                                                        setActiveSubsection(option.id);
                                                    }}
                                                    type="button"
                                                >
                                                    {option.label}
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}

                                    <div className={styles.contentScroll}>
                                        {activeCategory === 'gameplay' && showSubsection('board') ? (
                                            <SettingsSection title={tr.s("Board Presentation")}>
                                                <div className={styles.boardPresentationPair}>
                                                    <SegmentedControl<BoardPresentationMode>
                                                        hint={SETTINGS_HINTS.boardPresentation}
                                                        label={tr.s("Layout Style")}
                                                        onChange={(next) => patchSettings('boardPresentation', next)}
                                                        options={[
                                                            { label: tr.s('Standard'), value: 'standard' },
                                                            { label: tr.s('Flat'), value: 'spaghetti' },
                                                            { label: tr.s('Breathing'), value: 'breathing' }
                                                        ]}
                                                        value={draft.boardPresentation}
                                                    />
                                                    <SegmentedControl<CameraViewportModePreference>
                                                        hint={SETTINGS_HINTS.cameraViewportModePreference}
                                                        label={tr.s("Small-Screen View")}
                                                        onChange={(next) => patchSettings('cameraViewportModePreference', next)}
                                                        options={[
                                                            { label: tr.s('Auto'), value: 'auto' },
                                                            { label: tr.s('Always'), value: 'always' },
                                                            { label: tr.s('Never'), value: 'never' }
                                                        ]}
                                                        value={draft.cameraViewportModePreference}
                                                    />
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'gameplay' && showSubsection('timing') ? (
                                            <SettingsSection title={tr.s("Run Timing")}>
                                                <SliderRow
                                                    hint={SETTINGS_HINTS.resolveDelayMultiplier}
                                                    label={tr.s("Resolve Delay")}
                                                    max={SETTINGS_NUMERIC_RANGES.resolveDelayMultiplier.max}
                                                    min={SETTINGS_NUMERIC_RANGES.resolveDelayMultiplier.min}
                                                    onChange={(next) => patchSettings('resolveDelayMultiplier', next)}
                                                    step={0.05}
                                                    value={draft.resolveDelayMultiplier}
                                                    valueLabel={`${draft.resolveDelayMultiplier.toFixed(2)}x`}
                                                />
                                                <SegmentedControl<WeakerShuffleMode>
                                                    hint={SETTINGS_HINTS.weakerShuffleMode}
                                                    label={tr.s("Shuffle Strength")}
                                                    onChange={(next) => patchSettings('weakerShuffleMode', next)}
                                                    options={[
                                                        { label: tr.s('Full Shuffle'), value: 'full' },
                                                        { label: tr.s('Rows Only'), value: 'rows_only' }
                                                    ]}
                                                    value={draft.weakerShuffleMode}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'gameplay' && showSubsection('assist') ? (
                                            <SettingsSection title={tr.s("Assist Layers")}>
                                                <div className={styles.toggleStack}>
                                                    <ToggleRow
                                                        checked={draft.tileFocusAssist}
                                                        hint={SETTINGS_HINTS.tileFocusAssist}
                                                        label={tr.s("Focus Assist")}
                                                        onChange={(next) => patchSettings('tileFocusAssist', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.echoFeedbackEnabled}
                                                        hint={SETTINGS_HINTS.echoFeedbackEnabled}
                                                        label={tr.s("Echo Feedback")}
                                                        onChange={(next) => patchSettings('echoFeedbackEnabled', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.pairProximityHintsEnabled}
                                                        hint={pairProximityUiStrings.settingsHint}
                                                        label={pairProximityUiStrings.settingsLabel}
                                                        onChange={(next) => patchSettings('pairProximityHintsEnabled', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.seenCardMarksEnabled === true}
                                                        hint={SETTINGS_HINTS.seenCardMarksEnabled}
                                                        label={tr.s('Mark seen cards')}
                                                        onChange={(next) => patchSettings('seenCardMarksEnabled', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.distractionChannelEnabled}
                                                        hint={SETTINGS_HINTS.distractionChannelEnabled}
                                                        label={tr.s("Distraction Channel")}
                                                        onChange={(next) => patchSettings('distractionChannelEnabled', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.shuffleScoreTaxEnabled}
                                                        hint={SETTINGS_HINTS.shuffleScorePenalty}
                                                        label={tr.s("Shuffle Score Tax")}
                                                        onChange={(next) => patchSettings('shuffleScoreTaxEnabled', next)}
                                                    />
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'controls' && showSubsection('input') ? (
                                            <SettingsSection title={tr.s("Input")}>
                                                <p className={styles.headerCopy}>
                                                    {padPrompts ? COMPONENT_PROSE.settingsScreenPadInput : (
                                                        <>
                                                            {COMPONENT_PROSE.settingsScreenTapTwoCardsTo}{' '}
                                                            {draftKeyBindings.pause ? tr`${keyCodeLabel(draftKeyBindings.pause)} pauses.` : tr.s('Escape pauses.')}
                                                        </>
                                                    )}
                                                </p>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'controls' && showSubsection('keys') ? (
                                            <SettingsSection title={KEY_BINDINGS_COPY.title}>
                                                <KeyBindingsEditor
                                                    bindings={draftKeyBindings}
                                                    onChange={(next) => patchSettings('keyBindings', next)}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'audio' && showSubsection('volume') ? (
                                            <SettingsSection title={tr.s("Volume")}>
                                                <SliderRow
                                                    hint={SETTINGS_HINTS.masterVolume}
                                                    label={tr.s("Master Volume")}
                                                    max={SETTINGS_NUMERIC_RANGES.masterVolume.max}
                                                    min={SETTINGS_NUMERIC_RANGES.masterVolume.min}
                                                    onChange={(next) => patchSettings('masterVolume', next)}
                                                    step={0.05}
                                                    value={draft.masterVolume}
                                                    valueLabel={`${Math.round(draft.masterVolume * 100)}%`}
                                                />
                                                <SliderRow
                                                    hint={SETTINGS_HINTS.musicVolume}
                                                    label={tr.s("Music")}
                                                    max={SETTINGS_NUMERIC_RANGES.musicVolume.max}
                                                    min={SETTINGS_NUMERIC_RANGES.musicVolume.min}
                                                    onChange={(next) => patchSettings('musicVolume', next)}
                                                    step={0.05}
                                                    value={draft.musicVolume}
                                                    valueLabel={`${Math.round(draft.musicVolume * 100)}%`}
                                                />
                                                <ToggleRow
                                                    checked={draft.dailyMusicEnabled}
                                                    hint={SETTINGS_HINTS.dailyMusicEnabled}
                                                    label={tr.s("Today's Music")}
                                                    onChange={(next) => patchSettings('dailyMusicEnabled', next)}
                                                />
                                                <SliderRow
                                                    hint={SETTINGS_HINTS.sfxVolume}
                                                    label="SFX"
                                                    max={SETTINGS_NUMERIC_RANGES.sfxVolume.max}
                                                    min={SETTINGS_NUMERIC_RANGES.sfxVolume.min}
                                                    onChange={(next) => patchSettings('sfxVolume', next)}
                                                    step={0.05}
                                                    value={draft.sfxVolume}
                                                    valueLabel={`${Math.round(draft.sfxVolume * 100)}%`}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'video' && showSubsection('display') ? (
                                            <SettingsSection title={tr.s('Language')}>
                                                <LanguageRow inRun={isModal} />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'video' && showSubsection('display') ? (
                                            <SettingsSection title={tr.s("Display")}>
                                                {desktop ? (
                                                <SegmentedControl<DisplayMode>
                                                    hint={SETTINGS_HINTS.displayMode}
                                                    label={tr.s("Window Mode")}
                                                    onChange={(next) => patchSettings('displayMode', next)}
                                                    options={[
                                                        { label: tr.s('Windowed'), value: 'windowed' },
                                                        { label: tr.s('Fullscreen'), value: 'fullscreen' }
                                                    ]}
                                                    value={draft.displayMode}
                                                />
                                                ) : null}
                                                <SliderRow
                                                    hint={SETTINGS_HINTS.uiScale}
                                                    label={tr.s("UI Scale")}
                                                    max={SETTINGS_NUMERIC_RANGES.uiScale.max}
                                                    min={SETTINGS_NUMERIC_RANGES.uiScale.min}
                                                    onChange={(next) => patchSettings('uiScale', next)}
                                                    step={0.05}
                                                    value={draft.uiScale}
                                                    valueLabel={`${draft.uiScale.toFixed(2)}x`}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'video' && showSubsection('graphics') ? (
                                            <SettingsSection title={tr.s("Graphics")}>
                                                <SegmentedControl<GraphicsQualityPreset>
                                                    hint={SETTINGS_HINTS.graphicsQuality}
                                                    label={tr.s("Graphics quality")}
                                                    onChange={(next) => patchSettings('graphicsQuality', next)}
                                                    options={[
                                                        { label: tr.s('Low'), value: 'low' },
                                                        { label: tr.s('Medium'), value: 'medium' },
                                                        { label: tr.s('High'), value: 'high' }
                                                    ]}
                                                    value={draft.graphicsQuality}
                                                />
                                                <div className={styles.toggleStack}>
                                                    <ToggleRow
                                                        checked={draft.pixelArt === true}
                                                        hint={SETTINGS_HINTS.pixelArt}
                                                        label={tr.s("Pixel art")}
                                                        onChange={(next) => patchSettings('pixelArt', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.boardBloomEnabled}
                                                        disabled={draft.graphicsQuality === 'low'}
                                                        hint={SETTINGS_HINTS.boardBloomEnabled}
                                                        label={tr.s("Board bloom")}
                                                        onChange={(next) => patchSettings('boardBloomEnabled', next)}
                                                    />
                                                </div>
                                                <SegmentedControl<BoardScreenSpaceAA>
                                                    hint={SETTINGS_HINTS.boardScreenSpaceAA}
                                                    label={tr.s("Board anti-aliasing")}
                                                    onChange={(next) => patchSettings('boardScreenSpaceAA', next)}
                                                    options={[
                                                        { label: tr.s('Auto'), value: 'auto' },
                                                        { label: tr.s('Native'), value: 'smaa' },
                                                        { label: 'MSAA', value: 'msaa' },
                                                        { label: tr.s('Off'), value: 'off' }
                                                    ]}
                                                    value={draft.boardScreenSpaceAA}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'accessibility' && showSubsection('accessibility') ? (
                                            <SettingsSection title={tr.s("Accessibility")}>
                                                {/* Every market leader names its colour-blind support; this game's is built in, so it is said, not switched. */}
                                                <p className={styles.headerCopy} data-testid="settings-colour-vision">
                                                    {SETTINGS_HINTS.colourVision}
                                                </p>
                                                <div className={styles.toggleStack}>
                                                    <ToggleRow
                                                        checked={draft.reduceMotion}
                                                        hint={SETTINGS_HINTS.reduceMotion}
                                                        label={tr.s("Reduce Motion")}
                                                        onChange={(next) => patchSettings('reduceMotion', next)}
                                                    />
                                                    <SliderRow
                                                        disabled={draft.reduceMotion}
                                                        hint={SETTINGS_HINTS.screenShakeIntensity}
                                                        label={tr.s("Screen shake")}
                                                        max={SETTINGS_NUMERIC_RANGES.screenShakeIntensity.max}
                                                        min={SETTINGS_NUMERIC_RANGES.screenShakeIntensity.min}
                                                        onChange={(next) => patchSettings('screenShakeIntensity', next)}
                                                        step={0.05}
                                                        value={draft.screenShakeIntensity}
                                                        valueLabel={draft.reduceMotion ? tr.s('Off') : `${Math.round(draft.screenShakeIntensity * 100)}%`}
                                                    />
                                                    <ToggleRow
                                                        checked={!draft.reduceMotion && draft.vibration !== false}
                                                        disabled={draft.reduceMotion}
                                                        hint={SETTINGS_HINTS.vibration}
                                                        label={tr.s("Vibration")}
                                                        onChange={(next) => patchSettings('vibration', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.highContrast ?? false}
                                                        hint={SETTINGS_HINTS.highContrast}
                                                        label={tr.s("High Contrast")}
                                                        onChange={(next) => patchSettings('highContrast', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.largerText ?? false}
                                                        hint={SETTINGS_HINTS.largerText}
                                                        label={tr.s("Larger text")}
                                                        onChange={(next) => patchSettings('largerText', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.waitOnMiss === true}
                                                        hint={SETTINGS_HINTS.waitOnMiss}
                                                        label={tr.s("Wait for me on a miss")}
                                                        onChange={(next) => patchSettings('waitOnMiss', next)}
                                                    />
                                                    <ToggleRow
                                                        checked={draft.tileFocusAssist}
                                                        hint={SETTINGS_HINTS.tileFocusAssistRepeat}
                                                        label={tr.s("Board Focus Assist")}
                                                        onChange={(next) => patchSettings('tileFocusAssist', next)}
                                                    />
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'dev' ? (
                                            <SettingsSection title={tr.s("Visual effects")}>
                                                <ToggleRow
                                                    label={tr.s("Combo pop effects")}
                                                    hint={SETTINGS_HINTS.comboPopEffects}
                                                    checked={comboPopEffects}
                                                    onChange={setComboPopEffects}
                                                />
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'about' && showSubsection('build') ? (
                                            <SettingsSection title={tr.s("Memory Dungeon")}>
                                                <p className={styles.headerCopy}>{tr.s("Version")} {packageJson.version}.</p>
                                                <p className={styles.headerCopy}>
                                                    {COMPONENT_PROSE.settingsScreenNothingAboutHowYou}
                                                </p>
                                                {!FEATURE_CLOUD_SAVE ? (
                                                    <p className={styles.headerCopy}>
                                                        {COMPONENT_PROSE.settingsScreenSavesStayOnThis}
                                                    </p>
                                                ) : null}
                                                {/*
                                                 * Crash reports never leave the machine, so the only way anyone can send
                                                 * one is by being told where it is. Deliberately here rather than on the
                                                 * menu: a player who crashed once should not be reminded every launch.
                                                 */}
                                                {desktop ? (
                                                <p className={styles.headerCopy} data-testid="settings-crash-reports">
                                                    <strong>{DIAGNOSTICS_COPY.label}:</strong>{' '}
                                                    {priorCrashNotice ?? DIAGNOSTICS_COPY.none}{' '}
                                                    {DIAGNOSTICS_COPY.hint}
                                                </p>
                                                ) : null}
                                                <div className={styles.profileSummaryGrid} data-testid="settings-profile-summary">
                                                    {profileSummaryRows.map((row) => (
                                                        <div className={styles.profileSummaryRow} key={row.id}>
                                                            <strong>{row.label}</strong>
                                                            <span>{row.value}</span>
                                                            <em>{row.source}</em>
                                                        </div>
                                                    ))}
                                                </div>
                                                {desktop ? (
                                                <button
                                                    aria-label={SAVE_FILE_COPY.revealAriaLabel}
                                                    className={styles.word}
                                                    data-testid="settings-reveal-save-file"
                                                    onClick={revealSaveFile}
                                                    type="button"
                                                >
                                                    {SAVE_FILE_COPY.reveal}
                                                </button>
                                                ) : null}
                                                <div className={styles.profileSummaryGrid} data-testid="settings-save-trust">
                                                    {saveTrustRows.map((row) => (
                                                        <div className={styles.profileSummaryRow} key={row.id}>
                                                            <strong>{row.label}</strong>
                                                            <em>{row.description}</em>
                                                        </div>
                                                    ))}
                                                </div>
                                                <p className={styles.headerCopy}>
                                                    <a
                                                        className={styles.word}
                                                        data-testid="settings-privacy-link"
                                                        href={PRIVACY_POLICY_URL}
                                                        rel="noopener noreferrer"
                                                        target="_blank"
                                                        title={ABOUT_COPY.privacyHint}
                                                    >
                                                        {ABOUT_COPY.privacyLink}
                                                    </a>
                                                </p>
                                                <p className={styles.headerCopy}>
                                                    <a
                                                        className={styles.word}
                                                        data-testid="settings-report-problem"
                                                        href={buildSupportMailto(currentSupportContext())}
                                                        rel="noopener noreferrer"
                                                        target="_blank"
                                                        title={ABOUT_COPY.reportHint}
                                                    >
                                                        {ABOUT_COPY.reportLink}
                                                    </a>
                                                </p>
                                                <div className={styles.profileSummaryGrid} data-testid="settings-premium-economy-policy">
                                                    {premiumEconomyRows.map((row) => (
                                                        <div className={styles.profileSummaryRow} key={row.id}>
                                                            <strong>{row.title}</strong>
                                                            <em>{row.copy}</em>
                                                        </div>
                                                    ))}
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'about' && showSubsection('whatsNew') ? (
                                            <SettingsSection title={PATCH_NOTES_COPY.title}>
                                                <div className={styles.profileSummaryGrid} data-testid="settings-patch-notes">
                                                    {PATCH_NOTES.map((note) => (
                                                        <div className={styles.profileSummaryRow} key={note.week}>
                                                            <strong>{PATCH_NOTES_COPY.weekOf(note.week)}</strong>
                                                            <ul className={styles.patchNoteList}>
                                                                {note.items.map((item) => (
                                                                    <li key={item}>{item}</li>
                                                                ))}
                                                            </ul>
                                                        </div>
                                                    ))}
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'about' && showSubsection('credits') ? (
                                            <SettingsSection title={ABOUT_COPY.creditsTitle}>
                                                <div data-testid="settings-credits">
                                                    {CREDIT_GROUPS.map((group) => (
                                                        <div className={styles.profileSummaryGrid} key={group.title}>
                                                            <p className={styles.headerCopy}><strong>{group.title}</strong></p>
                                                            {group.lines.map((line) => (
                                                                <div className={styles.profileSummaryRow} key={line.what}>
                                                                    <strong>{line.what}</strong>
                                                                    <span>{line.who}</span>
                                                                    {line.note ? <em>{line.note}</em> : null}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ))}
                                                    <p className={styles.headerCopy}><strong>{ABOUT_COPY.licencesTitle}</strong></p>
                                                    <p className={styles.headerCopy}>{ABOUT_COPY.licencesLead}</p>
                                                    <div className={styles.profileSummaryGrid} data-testid="settings-licences">
                                                        {SOFTWARE_LICENCES.map((line) => (
                                                            <div className={styles.profileSummaryRow} key={line.what}>
                                                                <strong>{line.what}</strong>
                                                                <span>{line.who}</span>
                                                                {line.note ? <em>{line.note}</em> : null}
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </SettingsSection>
                                        ) : null}

                                        {/* Moving progress under a live run would let that run's end write over the import. */}
                                        {activeCategory === 'about' && showSubsection('transfer') && !runInProgress ? (
                                            <SettingsSection title={ABOUT_COPY.transferTitle}>
                                                <p className={styles.headerCopy}>{ABOUT_COPY.transferLead}</p>
                                                <button
                                                    className={styles.word}
                                                    data-testid="settings-export-progress"
                                                    onClick={() => downloadSaveExport(saveData)}
                                                    type="button"
                                                >
                                                    {ABOUT_COPY.exportAction}
                                                </button>
                                                <label className={styles.word} data-testid="settings-import-progress">
                                                    {ABOUT_COPY.importAction}
                                                    <input
                                                        accept="application/json,.json"
                                                        className={styles.visuallyHiddenFile}
                                                        onChange={(event) => {
                                                            const file = event.target.files?.[0];
                                                            event.target.value = '';
                                                            if (!file) return;
                                                            void file.text().then((text) => {
                                                                const parsed = parseSaveExport(text);
                                                                if (parsed.ok) {
                                                                    setTransferNote(null);
                                                                    setImportCandidate(parsed.save);
                                                                } else {
                                                                    setTransferNote(parsed.reason);
                                                                }
                                                            });
                                                        }}
                                                        type="file"
                                                    />
                                                </label>
                                                {transferNote ? (
                                                    <p className={styles.headerCopy} data-testid="settings-transfer-note" role="status">
                                                        {transferNote}
                                                    </p>
                                                ) : null}
                                            </SettingsSection>
                                        ) : null}

                                        {/*
                                         * The playtest report (ST-8, `playtest-report.ts`): one press copies it, and the
                                         * text stays on the page so a refused clipboard still leaves it to select.
                                         */}
                                        {activeCategory === 'about' && showSubsection('transfer') ? (
                                            <SettingsSection title={ABOUT_COPY.playtestTitle}>
                                                <p className={styles.headerCopy}>{ABOUT_COPY.playtestLead}</p>
                                                {playtestOn ? (
                                                    <p className={styles.headerCopy} data-testid="settings-playtest-on">
                                                        {PLAYTEST_COPY.settingsOn}
                                                    </p>
                                                ) : null}
                                                {playtestEnded && !playtestOn ? (
                                                    <p className={styles.headerCopy} data-testid="settings-playtest-ended" role="status">
                                                        {PLAYTEST_COPY.endDone}
                                                    </p>
                                                ) : null}
                                                <button
                                                    className={styles.word}
                                                    data-testid="settings-playtest-report-copy"
                                                    onClick={() => {
                                                        playUiClick();
                                                        // The run in play too: only an ended run is recorded, and a tester may copy mid-run.
                                                        const report = buildPlaytestReport(saveData, { nowMs: Date.now(), currentRun: useAppStore.getState().run });
                                                        setPlaytestReportText(report.text);
                                                        copyPlaytestReport(report.text);
                                                    }}
                                                    type="button"
                                                >
                                                    {ABOUT_COPY.playtestAction}
                                                </button>
                                                <button
                                                    className={styles.word}
                                                    data-testid="settings-playtest-report-save"
                                                    onClick={() => {
                                                        playUiClick();
                                                        // The same report as Copy, shown below too, so the file and the text agree.
                                                        const report = buildPlaytestReport(saveData, { nowMs: Date.now(), currentRun: useAppStore.getState().run });
                                                        setPlaytestReportText(report.text);
                                                        downloadPlaytestReport(report.text);
                                                    }}
                                                    type="button"
                                                >
                                                    {ABOUT_COPY.playtestSaveAction}
                                                </button>
                                                {playtestOn ? (
                                                    <button
                                                        className={styles.word}
                                                        data-testid="settings-playtest-end"
                                                        onClick={() => {
                                                            playUiClick();
                                                            setEndPlaytestConfirmOpen(true);
                                                        }}
                                                        type="button"
                                                    >
                                                        {PLAYTEST_COPY.endAction}
                                                    </button>
                                                ) : null}
                                                {/* Asked in place, not in a dialog: a dialog here opened under the in-run settings shell. */}
                                                {playtestOn && endPlaytestConfirmOpen ? (
                                                    <div aria-labelledby={endPlaytestTitleId} className={styles.playtestEndConfirm} data-testid="settings-playtest-end-modal" role="alertdialog">
                                                        <p className={styles.headerCopy} id={endPlaytestTitleId}>
                                                            <strong>{PLAYTEST_COPY.endConfirmTitle}</strong> {PLAYTEST_COPY.endConfirmBody}
                                                        </p>
                                                        <button
                                                            className={styles.word}
                                                            onClick={() => {
                                                                playUiClick();
                                                                setEndPlaytestConfirmOpen(false);
                                                                endPlaytest();
                                                                setPlaytestEnded(true);
                                                            }}
                                                            type="button"
                                                        >
                                                            {PLAYTEST_COPY.endConfirm}
                                                        </button>
                                                        <button
                                                            className={styles.word}
                                                            onClick={() => {
                                                                playUiBack();
                                                                setEndPlaytestConfirmOpen(false);
                                                            }}
                                                            type="button"
                                                        >
                                                            {PLAYTEST_COPY.endCancel}
                                                        </button>
                                                    </div>
                                                ) : null}
                                                {playtestReportText !== null ? (
                                                    <>
                                                        {playtestCopyState !== 'idle' ? (
                                                            <p className={styles.headerCopy} data-testid="settings-playtest-report-status" ref={playtestReportStatusRef} role="status">
                                                                {playtestCopyState === 'copied' ? ABOUT_COPY.playtestCopied : ABOUT_COPY.playtestCopyFailed}
                                                            </p>
                                                        ) : null}
                                                        <textarea
                                                            aria-label={ABOUT_COPY.playtestTextLabel}
                                                            className={styles.playtestReport}
                                                            data-testid="settings-playtest-report-text"
                                                            onFocus={(event) => event.currentTarget.select()}
                                                            readOnly
                                                            ref={playtestReportTextRef}
                                                            rows={10}
                                                            spellCheck={false}
                                                            value={playtestReportText}
                                                        />
                                                    </>
                                                ) : null}
                                            </SettingsSection>
                                        ) : null}

                                        {activeCategory === 'about' && showSubsection('reset') ? (
                                            <SettingsSection title={tr.s("Reset")}>
                                                <p className={styles.headerCopy}>
                                                    {COMPONENT_PROSE.settingsScreenPutsEverySettingBack}
                                                </p>
                                                <button className={styles.word} onClick={handleResetToDefaults} type="button">
                                                    {tr.s("Reset to defaults")}
                                                </button>
                                            </SettingsSection>
                                        ) : null}

                                        {/* Deleting progress under a live run would let that run's end write into the fresh profile. */}
                                        {activeCategory === 'about' && showSubsection('reset') && !runInProgress ? (
                                            <SettingsSection title={ABOUT_COPY.deleteTitle}>
                                                <p className={styles.headerCopy}>{progressDeleted ? ABOUT_COPY.deleteDone : ABOUT_COPY.deleteLead}</p>
                                                <button
                                                    className={styles.word}
                                                    data-testid="settings-delete-progress"
                                                    disabled={progressDeleted}
                                                    onClick={() => setDeleteConfirmOpen(true)}
                                                    type="button"
                                                >
                                                    {ABOUT_COPY.deleteAction}
                                                </button>
                                            </SettingsSection>
                                        ) : null}
                                    </div>

                                    <footer className={styles.footer} data-testid="settings-shell-footer">
                                        <OverlayActionDock
                                            actionClassName={styles.footerWord}
                                            actions={[
                                                {
                                                    label: tr.s('Back'),
                                                    onClick: handleBack,
                                                    variant: 'secondary'
                                                },
                                                {
                                                    disabled: !isDirty,
                                                    label: tr.s('Save'),
                                                    onClick: handleSave,
                                                    variant: 'primary'
                                                }
                                            ]}
                                            className={styles.footerActions}
                                            placement="dock"
                                            size={footerButtonSize}
                                            testId="settings-action-dock"
                                        />
                                    </footer>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
            {/* In a run the shell is a fixed z-24 layer on <body> and these confirms' backdrop is z-21: lifted above it, or they open unseen behind the shell. */}
            <div className={styles.confirmLayer}>
            {importCandidate ? (
                <OverlayModal
                    actions={[
                        {
                            label: ABOUT_COPY.importConfirm,
                            onClick: () => {
                                const incoming = importCandidate;
                                setImportCandidate(null);
                                runPersistenceInBackground(() => importSaveData(incoming).then(() => setTransferNote(ABOUT_COPY.importDone)));
                            },
                            variant: 'danger'
                        },
                        {
                            label: ABOUT_COPY.importCancel,
                            onClick: () => {
                                playUiBack();
                                setImportCandidate(null);
                            },
                            variant: 'secondary'
                        }
                    ]}
                    onEscape={() => {
                        playUiBack();
                        setImportCandidate(null);
                    }}
                    subtitle={ABOUT_COPY.importConfirmBody(importCandidate.bestScore)}
                    testId="settings-import-progress-modal"
                    title={ABOUT_COPY.importConfirmTitle}
                />
            ) : null}
            {deleteConfirmOpen ? (
                <OverlayModal
                    actions={[
                        {
                            label: ABOUT_COPY.deleteConfirm,
                            onClick: () => {
                                setDeleteConfirmOpen(false);
                                runPersistenceInBackground(() => deleteAllProgress().then(() => setProgressDeleted(true)));
                            },
                            variant: 'danger'
                        },
                        {
                            label: ABOUT_COPY.deleteCancel,
                            onClick: () => {
                                playUiBack();
                                setDeleteConfirmOpen(false);
                            },
                            variant: 'secondary'
                        }
                    ]}
                    onEscape={() => {
                        playUiBack();
                        setDeleteConfirmOpen(false);
                    }}
                    subtitle={ABOUT_COPY.deleteConfirmBody}
                    testId="settings-delete-progress-modal"
                    title={ABOUT_COPY.deleteConfirmTitle}
                />
            ) : null}
            {unsavedBackOpen ? (
                <OverlayModal
                    actions={[
                        {
                            label: tr.s('Save'),
                            onClick: () => {
                                playUiConfirm();
                                runPersistenceInBackground(() => updateSettings(draft));
                                setUnsavedBackOpen(false);
                                closeSettings();
                            },
                            variant: 'primary'
                        },
                        {
                            label: tr.s('Discard'),
                            onClick: () => {
                                playUiBack();
                                setUnsavedBackOpen(false);
                                closeSettings();
                            },
                            variant: 'danger'
                        },
                        {
                            label: tr.s('Cancel'),
                            onClick: () => {
                                playUiBack();
                                setUnsavedBackOpen(false);
                            },
                            variant: 'secondary'
                        }
                    ]}
                    onEscape={() => {
                        playUiBack();
                        setUnsavedBackOpen(false);
                    }}
                    subtitle={SETTINGS_FOOTER_HINT}
                    testId="settings-unsaved-back-modal"
                    title={tr.s("Unsaved settings")}
                />
            ) : null}
            </div>
        </>
    );
};

export default SettingsScreen;
