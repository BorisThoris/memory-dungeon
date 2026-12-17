import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopClient } from '../desktop-client';
import { useSteamTextKeyboard } from './useSteamTextKeyboard';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('useSteamTextKeyboard (Deck Verified: every text entry gets the on-screen keyboard)', () => {
    it('asks Steam for its keyboard over the field, once for a focus and the click that caused it', () => {
        const show = vi.spyOn(desktopClient, 'showGamepadKeyboard').mockResolvedValue(true);
        const { result } = renderHook(() => useSteamTextKeyboard());
        const field = document.createElement('input');
        field.getBoundingClientRect = () => ({ left: 10, top: 20, width: 300, height: 40 }) as DOMRect;
        result.current(field);
        result.current(field);
        expect(show).toHaveBeenCalledTimes(1);
        expect(show).toHaveBeenCalledWith(expect.objectContaining({ width: 300 * window.devicePixelRatio, padConnected: false }));
    });

    it('leaves the field typeable when the bridge throws', () => {
        vi.spyOn(desktopClient, 'showGamepadKeyboard').mockImplementation(() => {
            throw new Error('no bridge');
        });
        const { result } = renderHook(() => useSteamTextKeyboard());
        expect(() => result.current(document.createElement('input'))).not.toThrow();
    });
});
