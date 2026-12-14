import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store/useAppStore';
import styles from './MainMenu.module.css';
import { FLASHING_NOTICE_COPY, FLASHING_NOTICE_STORAGE_KEY } from '../copy/flashingLightsCopy';
import MenuFirstBootNote from './MenuFirstBootNote';

/**
 * A word about flashing light before the first run (2026-11-13).
 *
 * The rooms throw lightning, flash on a break and blaze on reaching Fever. Reduce Motion stops all
 * of that, but a player sensitive to flashing light had to find it first. The menu says so once,
 * with the switch itself on the note; "Got it" or the switch puts it away for good on this device.
 * It shows to a new player only, and never while Reduce Motion is already on.
 */
const flashingNoticeSeen = (): boolean => {
    try {
        return window.localStorage.getItem(FLASHING_NOTICE_STORAGE_KEY) === 'yes';
    } catch {
        return false;
    }
};

export const rememberFlashingNotice = (): void => {
    try {
        window.localStorage.setItem(FLASHING_NOTICE_STORAGE_KEY, 'yes');
    } catch {
        // No storage: the note may come back next launch, which is the safe way to be wrong.
    }
};

/** The note is still owed: a new player, Reduce Motion off, not put away on this device. */
export const flashingNoticeDue = (newPlayer: boolean, reduceMotion: boolean): boolean => newPlayer && !reduceMotion && !flashingNoticeSeen();

/**
 * `onClosed` lets the menu re-render past the note, so the next first-boot note (`MemoryHelpNote`) can take its turn,
 * and give Play the focus the note's button had. On a narrow or short window the note is a sheet (`MenuFirstBootNote`).
 */
const FlashingLightsNotice = ({ onClosed, onSheetChange }: { onClosed?: () => void; onSheetChange?: (open: boolean) => void }) => {
    const { newPlayer, settings, updateSettings, playtestWelcomeDue } = useAppStore(
        useShallow((state) => ({
            newPlayer: !state.saveData.onboardingDismissed,
            settings: state.settings,
            updateSettings: state.updateSettings,
            playtestWelcomeDue: state.playtestWelcomeDue
        }))
    );
    const [dismissed, setDismissed] = useState(flashingNoticeSeen);
    // Before the first run, when a warning is any use: a returning player has met the storms already. While the
    // playtest's welcome is up it carries these words itself (`PlaytestLayer`), so a first boot asks once, not
    // twice in a row; closing the welcome puts this note away too (read again here when it closes).
    if (dismissed || playtestWelcomeDue || !flashingNoticeDue(newPlayer, settings.reduceMotion)) return null;
    const close = (): void => {
        rememberFlashingNotice();
        setDismissed(true);
        onClosed?.();
    };
    return (
        <MenuFirstBootNote onDismiss={close} onSheetChange={onSheetChange} testId="flashing-lights-notice" title={FLASHING_NOTICE_COPY.title}>
            <span>{FLASHING_NOTICE_COPY.body}</span>
            <button
                className={styles.noteAction}
                type="button"
                onClick={() => {
                    close();
                    void updateSettings({ ...settings, reduceMotion: true });
                }}
            >
                {FLASHING_NOTICE_COPY.reduce}
            </button>
            <button className={styles.noteAction} data-modal-initial-focus="" type="button" onClick={close}>
                {FLASHING_NOTICE_COPY.dismiss}
            </button>
        </MenuFirstBootNote>
    );
};

export default FlashingLightsNotice;
