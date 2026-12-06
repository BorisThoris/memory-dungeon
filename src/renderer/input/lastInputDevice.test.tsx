import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STANDARD_GAMEPAD_BUTTONS } from '../../shared/gamepad-input';
import { useGamepadNavigation } from '../hooks/useGamepadNavigation';
import { GAMEPAD_ACTIVE_ATTRIBUTE } from './gamepadNavigation';
import {
    getLastInputState,
    glyphFamilyForPadId,
    resetLastInputForTests,
    setLastInputDevice,
    useLastInput
} from './lastInputDevice';

const pad = (pressed: number[] = [], id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'): Gamepad =>
    ({
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_unused, index) => ({ pressed: pressed.includes(index) })),
        id
    }) as unknown as Gamepad;

let frames: Array<() => void> = [];
let pads: Array<Gamepad | null> = [];

const stepFrame = (): void => {
    const queued = frames;
    frames = [];
    act(() => {
        for (const run of queued) run();
    });
};

beforeEach(() => {
    frames = [];
    pads = [];
    resetLastInputForTests();
    document.body.innerHTML = '<button>only</button>';
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.push(() => callback(0));
        return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
        frames = [];
    });
    Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => pads as ReturnType<Navigator['getGamepads']>,
        writable: true
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'getGamepads');
    document.documentElement.removeAttribute(GAMEPAD_ACTIVE_ATTRIBUTE);
    resetLastInputForTests();
});

describe('glyphFamilyForPadId', () => {
    it('reads the Deck from its own name or its vendor and product ids', () => {
        expect(glyphFamilyForPadId('Steam Deck (Vendor: 28de Product: 1205)')).toBe('deck');
        expect(glyphFamilyForPadId('Valve Software Steam Deck Controller')).toBe('deck');
        expect(glyphFamilyForPadId('28de-1205-Steam Controller')).toBe('deck');
    });

    it('draws Xbox glyphs for everything else, the Steam Input virtual pad included', () => {
        expect(glyphFamilyForPadId('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
        expect(glyphFamilyForPadId('Steam Virtual Gamepad (Vendor: 28de Product: 11ff)')).toBe('xbox');
        expect(glyphFamilyForPadId('')).toBe('xbox');
        expect(glyphFamilyForPadId(undefined)).toBe('xbox');
    });
});

describe('the last-input store', () => {
    it('starts on the keyboard and notifies only on a real change', () => {
        const { result } = renderHook(() => useLastInput());
        expect(result.current).toEqual({ device: 'keyboard', family: 'xbox' });
        const before = result.current;
        act(() => setLastInputDevice('keyboard'));
        expect(result.current).toBe(before);
        act(() => setLastInputDevice('gamepad', 'deck'));
        expect(result.current).toEqual({ device: 'gamepad', family: 'deck' });
    });

    it('keeps the pad face it last saw when the keyboard takes over', () => {
        setLastInputDevice('gamepad', 'deck');
        setLastInputDevice('keyboard');
        expect(getLastInputState()).toEqual({ device: 'keyboard', family: 'deck' });
    });
});

describe('the pad loop drives the store', () => {
    it('a pad press switches prompts to the pad, and to the face of that pad', () => {
        pads = [pad([STANDARD_GAMEPAD_BUTTONS.dpadDown], 'Steam Deck (Vendor: 28de Product: 1205)')];
        renderHook(() => useGamepadNavigation());
        stepFrame();
        expect(getLastInputState()).toEqual({ device: 'gamepad', family: 'deck' });
    });

    it('a connected pad that is not pressed changes nothing', () => {
        pads = [pad()];
        renderHook(() => useGamepadNavigation());
        stepFrame();
        expect(getLastInputState().device).toBe('keyboard');
    });

    it('the keys the pad dispatches itself do not hand prompts back to the keyboard', () => {
        (document.querySelector('button') as HTMLButtonElement).focus();
        pads = [pad([STANDARD_GAMEPAD_BUTTONS.b])];
        renderHook(() => useGamepadNavigation());
        stepFrame();
        expect(getLastInputState().device).toBe('gamepad');
    });

    it('a real key or a pointer press hands prompts back to the keyboard', () => {
        pads = [pad([STANDARD_GAMEPAD_BUTTONS.dpadDown])];
        renderHook(() => useGamepadNavigation());
        stepFrame();
        expect(getLastInputState().device).toBe('gamepad');
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Shift' }));
        });
        expect(getLastInputState().device).toBe('keyboard');

        pads = [pad([STANDARD_GAMEPAD_BUTTONS.dpadUp])];
        stepFrame();
        expect(getLastInputState().device).toBe('gamepad');
        act(() => {
            window.dispatchEvent(new Event('pointerdown'));
        });
        expect(getLastInputState().device).toBe('keyboard');
    });

    it('unplugging the last pad hands prompts back to the keyboard', () => {
        pads = [pad([STANDARD_GAMEPAD_BUTTONS.a])];
        renderHook(() => useGamepadNavigation());
        stepFrame();
        expect(getLastInputState().device).toBe('gamepad');
        pads = [];
        act(() => {
            window.dispatchEvent(new Event('gamepaddisconnected'));
        });
        expect(getLastInputState().device).toBe('keyboard');
    });
});
