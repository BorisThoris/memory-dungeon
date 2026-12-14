import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { focusFirstTabbableOrContainer } from '../a11y/focusables';
import { useLatestRef } from '../hooks/useLatestRef';
import styles from './MainMenu.module.css';

/**
 * A first-boot note on the menu (the flashing-light note, the memory-help note), and where it goes (2026-12-14).
 *
 * In the page, the memory-help note pushed the menu past the bottom edge on every phone (375x812, 360x640, 812x375
 * landscape), wherever in the page it was put. So on a phone-sized window the note lies over the menu as a sheet: a
 * dialog that takes the focus (a pad's first press lands on "Got it"), keeps it, answers Escape (a pad's B) as
 * "Got it", and holds the menu behind it inert until it is put away. On a larger window it reads in the page above
 * the menu, its words beside its buttons (`.noteFirstBoot`): stacked, it left 7px at 1280x720 and scrolled the
 * menu in a 1280x720 desktop window, whose title bar takes ~30px of that.
 */
export const MENU_NOTE_SHEET_QUERY = '(max-width: 600px), (max-height: 450px)';

interface MenuFirstBootNoteProps {
    readonly testId: string;
    readonly title: string;
    readonly children: ReactNode;
    /** Escape (a pad's B) while the note is a sheet: what "Got it" does. */
    readonly onDismiss: () => void;
    /** The menu holds what is behind the sheet inert while it is up. */
    readonly onSheetChange?: (open: boolean) => void;
}

const MenuFirstBootNote = ({ testId, title, children, onDismiss, onSheetChange }: MenuFirstBootNoteProps) => {
    const sheet = useMediaQuery(MENU_NOTE_SHEET_QUERY);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const titleId = useId();
    const onDismissRef = useLatestRef(onDismiss);
    const onSheetChangeRef = useLatestRef(onSheetChange);
    useModalFocusTrap({
        active: sheet,
        containerRef,
        onDocumentKeyDown: (event) => {
            // A key for another dialog over the sheet (the startup intro at boot, skipped with Escape) is not the
            // sheet's: it neither puts the note away nor has its Tab pulled into the sheet.
            const target = event.target;
            const container = containerRef.current;
            if (target instanceof Element && container && !container.contains(target) && target.closest('[aria-modal="true"]')) return true;
            if (event.key !== 'Escape') return false;
            event.preventDefault();
            event.stopImmediatePropagation();
            onDismissRef.current();
            return true;
        }
    });
    // The sheet keeps the focus it took. At boot the startup intro (a dialog over it) takes the focus and, closing,
    // hands it to the menu's root behind the sheet, which stays aria-hidden for a few frames more: the focus fell on the
    // sheet itself, not on "Got it", and a pad's press went nowhere a player could see. Focus that lands outside the
    // sheet and outside any other dialog, on the sheet's own box, or on nothing comes back to "Got it", frame by frame
    // until the sheet's buttons can take it.
    useEffect(() => {
        if (!sheet) return;
        let frame = 0;
        const misplaced = (container: HTMLElement): boolean => {
            const active = document.activeElement;
            return active === null || active === document.body || !active.isConnected || active === container;
        };
        const settle = (triesLeft: number): void => {
            const container = containerRef.current;
            if (!container?.isConnected || !misplaced(container)) return;
            focusFirstTabbableOrContainer(container);
            if (triesLeft > 0 && misplaced(container)) frame = requestAnimationFrame(() => settle(triesLeft - 1));
        };
        const settleSoon = (): void => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => settle(120));
        };
        const onFocusIn = (event: FocusEvent): void => {
            const container = containerRef.current;
            const target = event.target;
            if (!container || !(target instanceof Element)) return;
            if (target !== container && (container.contains(target) || target.closest('[aria-modal="true"]'))) return;
            if (target !== container) focusFirstTabbableOrContainer(container);
            settleSoon();
        };
        // Another dialog that closes may let the focus fall to the page.
        const onFocusOut = (event: FocusEvent): void => {
            const target = event.target;
            if (target instanceof Element && !containerRef.current?.contains(target) && target.closest('[aria-modal="true"]')) settleSoon();
        };
        document.addEventListener('focusin', onFocusIn);
        document.addEventListener('focusout', onFocusOut);
        return () => {
            document.removeEventListener('focusin', onFocusIn);
            document.removeEventListener('focusout', onFocusOut);
            cancelAnimationFrame(frame);
        };
    }, [sheet]);
    useEffect(() => {
        onSheetChangeRef.current?.(sheet);
        return () => onSheetChangeRef.current?.(false);
    }, [sheet, onSheetChangeRef]);

    const note = (
        <div
            aria-labelledby={titleId}
            aria-modal={sheet ? 'true' : undefined}
            className={`${styles.note} ${sheet ? styles.noteSheet : styles.noteFirstBoot}`}
            data-testid={testId}
            ref={containerRef}
            role={sheet ? 'dialog' : 'note'}
            tabIndex={sheet ? -1 : undefined}
        >
            <span className={styles.noteTitle} id={titleId}>
                {title}
            </span>
            {children}
        </div>
    );
    return sheet ? <div className={styles.noteSheetScrim}>{note}</div> : note;
};

export default MenuFirstBootNote;
