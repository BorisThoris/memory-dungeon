import { tr } from '../../shared/i18n';
/** In-run hint when Gambit third flip is available (visible strip + HUD polite region). */
export const GAMBIT_OPPORTUNITY_HINT_LINE =
    tr.s('Gambit: one extra flip costs Perfect Memory. Tap a missed card to pass.');

/**
 * Wait for me on a miss (`isMissHeldForPlayer`): the board's prompt while a miss waits for the player.
 * Spoken once by its own status region; the button is the way on for touch, keyboard and a pad.
 */
export const MISS_HELD_COPY = {
    kicker: tr.s('Your turn is waiting'),
    line: (gambit: boolean, undo: boolean): string =>
        gambit && undo
            ? tr.s('Turn a third card for the Gambit, press Undo, or go on when you are ready.')
            : gambit
              ? tr.s('Turn a third card for the Gambit, or go on when you are ready.')
              : tr.s('Press Undo to take the miss back, or go on when you are ready.'),
    goOn: tr.s('Go on'),
    goOnLabel: tr.s('Go on: turn the missed cards back')
} as const;

/** Keyboard shortcuts overlay (non-row tip; mirrors Gambit mismatch-resolve behavior). */
export const GAMBIT_KEYBOARD_HELP_TIP =
    tr.s('Gambit: one extra flip after a miss, once per floor. Ends Perfect Memory eligibility.');
