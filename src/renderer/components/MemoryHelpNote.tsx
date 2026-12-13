import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store/useAppStore';
import styles from './MainMenu.module.css';
import { MEMORY_HELP_NOTE_COPY } from '../copy/memoryHelpNoteCopy';
import { flashingNoticeDue } from './FlashingLightsNotice';
import { memoryHelpNoteDue, playtestWelcomeAskedThisBoot } from './memoryHelpNote';

/** Whether the playtest's welcome has been up this boot: kept for the life of the page. */
let welcomeAskedThisBoot = false;

/**
 * The menu's one-time note on the helps for a weaker memory (2026-12-13, `memoryHelpNote.ts` says
 * when). It names the helps already in the game and where each is turned on; either button puts it
 * away for the profile. It waits behind the flashing-light note (the menu re-renders past it when it closes,
 * `onFirstBootNoteClosed` in `MainMenu.tsx`), and after the playtest welcome until the next launch: a first boot
 * asks once.
 */
const MemoryHelpNote = ({ onOpenSettings }: { onOpenSettings: () => void }) => {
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
    return (
        <div className={`${styles.note} ${styles.noteAfterContents}`} data-testid="memory-help-note" role="note">
            <span className={styles.noteTitle}>{MEMORY_HELP_NOTE_COPY.title}</span>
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
            <button className={styles.noteAction} data-testid="memory-help-note-dismiss" type="button" onClick={() => void dismissMemoryHelpNote()}>
                {MEMORY_HELP_NOTE_COPY.dismiss}
            </button>
        </div>
    );
};

export default MemoryHelpNote;
