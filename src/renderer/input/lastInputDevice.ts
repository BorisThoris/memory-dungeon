/**
 * Which hand is on the game right now: the keyboard and mouse, or a controller (SR-C2).
 *
 * Prompts follow the LAST input, not what is plugged in: a pad left connected on a desk does not
 * turn every hint into button glyphs while the player types and clicks, and the first press on the
 * pad turns them all at once. The pad loop (`useGamepadNavigation`) is the only writer, in the same
 * place it sets `data-gamepad-active`, so the focus-ring styling and the glyphs cannot disagree.
 */

import { useSyncExternalStore } from 'react';

export type LastInputDevice = 'keyboard' | 'gamepad';

/**
 * Which face of controller to draw. Both have A/B/X/Y in the same places and the same Menu and View
 * buttons; they differ in what the bumpers are called (LB/RB against L1/R1).
 */
export type GamepadGlyphFamily = 'xbox' | 'deck';

export interface LastInputState {
    readonly device: LastInputDevice;
    readonly family: GamepadGlyphFamily;
}

const KEYBOARD_STATE: LastInputState = { device: 'keyboard', family: 'xbox' };

let state: LastInputState = KEYBOARD_STATE;
const listeners = new Set<() => void>();

/**
 * The Deck's own controls, read raw (Steam Input off), report themselves by name or by Valve's
 * vendor id with the Deck's product id. Under Steam Input (the default for a Steam game) the Deck
 * presents an Xbox-layout virtual pad, and Xbox glyphs are what it shows; there is no renderer
 * signal that tells that pad apart from a PC player's, so this does not guess.
 */
export const glyphFamilyForPadId = (id: string | undefined): GamepadGlyphFamily => {
    if (!id) return 'xbox';
    if (/steam\s*deck/i.test(id)) return 'deck';
    if (/vendor:\s*28de\b.*product:\s*1205\b/i.test(id) || /\b28de-1205\b/i.test(id)) return 'deck';
    return 'xbox';
};

export const getLastInputState = (): LastInputState => state;

export const setLastInputDevice = (device: LastInputDevice, family: GamepadGlyphFamily = state.family): void => {
    const next: LastInputState = device === 'keyboard' ? { device, family: state.family } : { device, family };
    if (next.device === state.device && next.family === state.family) return;
    state = next;
    for (const listener of listeners) listener();
};

export const subscribeLastInput = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/** The last input device and controller face, re-rendering when either changes. */
export const useLastInput = (): LastInputState =>
    useSyncExternalStore(subscribeLastInput, getLastInputState, () => KEYBOARD_STATE);

/** True while the controller is the last thing the player touched. */
export const useGamepadPrompts = (): boolean => useLastInput().device === 'gamepad';

/** Tests only: back to a fresh boot. */
export const resetLastInputForTests = (): void => {
    state = KEYBOARD_STATE;
    for (const listener of listeners) listener();
};
