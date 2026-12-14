import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store/useAppStore';
import styles from './MainMenu.module.css';
import { MEMORY_HELP_NOTE_COPY } from '../copy/memoryHelpNoteCopy';
import { flashingNoticeDue } from './FlashingLightsNotice';
import { memoryHelpNoteDue, playtestWelcomeAskedThisBoot } from './memoryHelpNote';
import MenuFirstBootNote from './MenuFirstBootNote';

/** Whether the playtest's welcome has been up this boot: kept for the life of the page. */
let welcomeAskedThisBoot = false;

/**
 * The menu's one-time note on the helps for a weaker memory (2026-12-13, `memoryHelpNote.ts` says
 * when). It names the helps already in the game and where each is turned on; either button puts it
 * away for the profile. It waits behind the flashing-light note (the menu re-renders past it when it closes,
 * `onFirstBootNoteClosed` in `MainMenu.tsx`), and after the playtest welcome until the next launch: a first boot
 * asks once. On a narrow or short window it is a sheet over the menu (`MenuFirstBootNote`); put away with "Got it"
 * (or Escape, a pad's B), it hands the focus back to Play (`onClosed`).
 */
interface MemoryHelpNoteProps {
    readonly onOpenSettings: () => void;
    /** Put away without leaving the menu: the menu gives Play the focus the note's button had. */
    readonly onClosed?: () => void;
    readonly onSheetChange?: (open: boolean) => void;
}

const MemoryHelpNote = ({ onOpenSettings, onClosed, onSheetChange }: MemoryHelpNoteProps) => {
    const { saveData, settings, playtestWelcomeDue, dismissMemoryHelpNote } = useAppStore(
        useShallow((state) => ({
            saveData: state.saveData,
            settings: state.settings,
            playtestWelcomeDue: state.playtestWelcomeDue,
            dismissMemoryHelpNote: state.dismissMemoryHelpNote
        }))
    );
    welcomeAskedThisBoot = playtestWelcomeAskedThisBoot(welcomeAskedThisBoot, playtestWelcomeDue);
    const otherNoteShowing = welcomeAskedThisBoot || flashingNoticeDue(!saveData.onboardingDismissed, settings.reduceMotion);
    if (!memoryHelpNoteDue({ save: saveData, settings, otherNoteShowing })) return null;
    const dismiss = (): void => {
        void dismissMemoryHelpNote().finally(() => onClosed?.());
    };
    return (
        <MenuFirstBootNote onDismiss={dismiss} onSheetChange={onSheetChange} testId="memory-help-note" title={MEMORY_HELP_NOTE_COPY.title}>
            <span>{MEMORY_HELP_NOTE_COPY.body}</span>
            <button
                className={styles.noteAction}
                type="button"
                onClick={() => {
                    void dismissMemoryHelpNote();
                    onOpenSettings();
                }}
            >
                {MEMORY_HELP_NOTE_COPY.settings}
            </button>
            <button className={styles.noteAction} data-modal-initial-focus="" data-testid="memory-help-note-dismiss" type="button" onClick={dismiss}>
                {MEMORY_HELP_NOTE_COPY.dismiss}
            </button>
        </MenuFirstBootNote>
    );
};

export default MemoryHelpNote;
