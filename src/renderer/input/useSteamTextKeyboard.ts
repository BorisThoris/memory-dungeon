import { useRef } from 'react';
import { desktopClient } from '../desktop-client';
import { useGamepadConnected } from '../hooks/useGamepadNavigation';

/** A focus and the click that caused it arrive together; one keyboard request covers both. */
export const STEAM_KEYBOARD_REQUEST_DEBOUNCE_MS = 400;

/**
 * Steam's floating keyboard for a text field (SR-C3; Deck Verified asks for it on every text entry). A Deck or a pad
 * player has no keyboard to type with; Steam can lay one over the game, placed clear of the field, and types into
 * whatever holds the focus. Main decides whether it is wanted (a Deck, or a pad plugged in); in a browser the request
 * resolves false and the platform's own keyboard serves.
 *
 * Wire it to the field's click (a pad's A clicks the focused control) and, where the field is the only thing on its
 * dialog, its focus too: a keyboard the player dismissed does not come back on focus alone. A filter the pad walks
 * past on the way somewhere else (the Codex's, the modes') asks on the click only, or every pass would raise it.
 */
export const useSteamTextKeyboard = (): ((field: HTMLInputElement | HTMLTextAreaElement) => void) => {
    const padConnected = useGamepadConnected();
    const lastRequestAt = useRef(0);
    return (field) => {
        const now = Date.now();
        if (now - lastRequestAt.current < STEAM_KEYBOARD_REQUEST_DEBOUNCE_MS) return;
        lastRequestAt.current = now;
        const rect = field.getBoundingClientRect();
        const scale = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
        try {
            void desktopClient.showGamepadKeyboard?.({
                x: Math.round(rect.left * scale),
                y: Math.round(rect.top * scale),
                width: Math.round(rect.width * scale),
                height: Math.round(rect.height * scale),
                padConnected
            })?.catch?.(() => {});
        } catch {
            /* No keyboard is no worse than before: the field still takes typing. */
        }
    };
};
