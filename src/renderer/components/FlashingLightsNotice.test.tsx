import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '../../shared/save-data';
import { useAppStore } from '../store/useAppStore';
import FlashingLightsNotice from './FlashingLightsNotice';
import { FLASHING_NOTICE_STORAGE_KEY } from '../copy/flashingLightsCopy';

const newPlayer = (reduceMotion: boolean, onboardingDismissed = false): void => {
    const saveData = createDefaultSaveData();
    const settings = { ...saveData.settings, reduceMotion };
    useAppStore.setState({ saveData: { ...saveData, onboardingDismissed, settings }, settings, updateSettings: vi.fn().mockResolvedValue(undefined) });
};

describe('the word about flashing light', () => {
    beforeEach(() => window.localStorage.clear());

    it('tells a new player once, and turns Reduce Motion on from the note itself', async () => {
        newPlayer(false);
        const user = userEvent.setup();
        const { unmount } = render(<FlashingLightsNotice />);
        expect(screen.getByTestId('flashing-lights-notice')).toHaveTextContent('Reduce Motion stops the flashing');
        await user.click(screen.getByRole('button', { name: 'Turn on Reduce Motion' }));
        expect(useAppStore.getState().updateSettings).toHaveBeenCalledWith(expect.objectContaining({ reduceMotion: true }));
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
        unmount();
        // Put away for good on this device.
        render(<FlashingLightsNotice />);
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
        expect(window.localStorage.getItem(FLASHING_NOTICE_STORAGE_KEY)).toBe('yes');
    });

    it('says nothing with Reduce Motion already on, or to a returning player', () => {
        newPlayer(true);
        const { unmount } = render(<FlashingLightsNotice />);
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
        unmount();
        newPlayer(false, true);
        render(<FlashingLightsNotice />);
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
    });

    it('waits behind the playtest welcome, which says it, and stays away once the welcome has put it away', () => {
        newPlayer(false);
        useAppStore.setState({ playtestWelcomeDue: true });
        const { rerender } = render(<FlashingLightsNotice />);
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
        // The welcome closed with the note read (`PlaytestLayer` remembers it): the menu does not ask a second time.
        window.localStorage.setItem(FLASHING_NOTICE_STORAGE_KEY, 'yes');
        useAppStore.setState({ playtestWelcomeDue: false });
        rerender(<FlashingLightsNotice />);
        expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
        useAppStore.setState({ playtestWelcomeDue: false });
    });

    it('on a phone-sized window is a sheet that holds the focus, and Escape puts it away', async () => {
        newPlayer(false);
        const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
            (query: string) =>
                ({ matches: true, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }) as MediaQueryList
        );
        try {
            const onClosed = vi.fn();
            const onSheetChange = vi.fn();
            const user = userEvent.setup();
            render(<FlashingLightsNotice onClosed={onClosed} onSheetChange={onSheetChange} />);
            const sheet = screen.getByRole('dialog', { name: 'Flashing light' });
            expect(sheet).toHaveAttribute('aria-modal', 'true');
            expect(onSheetChange).toHaveBeenLastCalledWith(true);
            await waitFor(() => expect(screen.getByRole('button', { name: 'Got it' })).toHaveFocus());
            // Escape for another dialog over the sheet (the startup intro, skipped with Escape) leaves the note up.
            const intro = document.createElement('div');
            intro.setAttribute('aria-modal', 'true');
            const skip = document.createElement('button');
            intro.append(skip);
            document.body.append(intro);
            skip.focus();
            await user.keyboard('{Escape}');
            expect(screen.getByTestId('flashing-lights-notice')).toBeInTheDocument();
            intro.remove();
            screen.getByRole('button', { name: 'Got it' }).focus();
            await user.keyboard('{Escape}');
            expect(screen.queryByTestId('flashing-lights-notice')).toBeNull();
            expect(onClosed).toHaveBeenCalledTimes(1);
            expect(onSheetChange).toHaveBeenLastCalledWith(false);
        } finally {
            matchMedia.mockRestore();
        }
    });
});
