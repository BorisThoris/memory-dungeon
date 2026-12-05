import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../shared/contracts';
import { createDefaultSaveData } from '../../shared/save-data';
import { useAppStore } from '../store/useAppStore';
import SettingsScreen from './SettingsScreen';
import { useDevOptions } from '../dev/useDevOptions';
import { serializeSaveExport } from '../saveTransfer';

/* The window's size as the screen reads it, set by a test (the test DOM's own resize does not reach the hook). */
const viewport = vi.hoisted(() => {
    let size = { width: 1024, height: 768 };
    const listeners = new Set<() => void>();
    return {
        get: () => size,
        set: (next: { width: number; height: number }) => {
            size = next;
            listeners.forEach((listener) => listener());
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };
});
vi.mock('../hooks/useViewportSize', async () => {
    const { useSyncExternalStore } = await import('react');
    return { useViewportSize: () => useSyncExternalStore(viewport.subscribe, viewport.get) };
});

vi.mock('../hooks/useViewportSize', () => ({
    useViewportSize: () => ({ width: 1280, height: 800 })
}));

describe('SettingsScreen', () => {
    beforeEach(() => {
        useDevOptions.getState().setComboPopEffects(true);
        const saveData = createDefaultSaveData();
        useAppStore.setState({
            hydrated: true,
            saveData,
            settings: saveData.settings,
            closeSettings: vi.fn(),
            updateSettings: vi.fn().mockResolvedValue(undefined)
        });
    });

    it('remembers the immediate combo pop switch in Effects without changing run settings', async () => {
        const user = userEvent.setup();
        const { unmount } = render(<SettingsScreen />);
        await user.click(screen.getByRole('button', { name: /^effects$/i }));
        await user.click(screen.getByRole('checkbox', { name: /combo pop effects/i }));
        expect(useDevOptions.getState().comboPopEffects).toBe(false);
        expect(localStorage.getItem('memory-dungeon.dev.combo-pop-effects')).toBe('off');
        expect(useAppStore.getState().updateSettings).not.toHaveBeenCalled();
        unmount();
        render(<SettingsScreen />);
        await user.click(screen.getByRole('button', { name: /^effects$/i }));
        expect(screen.getByRole('checkbox', { name: /combo pop effects/i })).not.toBeChecked();
        await user.click(screen.getByRole('checkbox', { name: /combo pop effects/i }));
        expect(localStorage.getItem('memory-dungeon.dev.combo-pop-effects')).toBe('on');
    });
    it('opens a confirmation when Back is pressed with a dirty draft', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);

        await user.click(screen.getByRole('button', { name: /accessibility/i }));
        const reduceMotion = screen.getByRole('checkbox', { name: /reduce motion/i });
        await user.click(reduceMotion);

        await user.click(screen.getByRole('button', { name: 'Back' }));

        expect(screen.getByTestId('settings-unsaved-back-modal')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Discard' }));

        expect(useAppStore.getState().closeSettings).toHaveBeenCalled();
    });

    it('REG-006 keeps mobile settings footer reachable in stacked layout', () => {
        render(<SettingsScreen presentation="modal" />);

        const shell = screen.getByTestId('settings-modal-shell');
        expect(shell).toHaveAttribute('data-settings-layout', 'wide-short');
        expect(screen.getByTestId('settings-shell-footer')).toHaveTextContent('Back');
        expect(screen.getByTestId('settings-shell-footer')).toHaveTextContent('Save');
    });

    it('REG-032 explains local save scope, profile summary, and destructive reset boundaries', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);

        await user.click(screen.getByRole('button', { name: /about/i }));
        expect(screen.getByTestId('settings-save-trust')).toHaveTextContent(/One profile, saved on this device/);
        expect(screen.getByTestId('settings-save-trust')).toHaveTextContent(/Cloud sync/);
        expect(screen.getByTestId('settings-profile-summary')).toHaveTextContent(/Profile level/);

        await user.click(screen.getByRole('button', { name: /^reset$/i }));
        expect(screen.getByText(/Your saves, profile level,\s+history, honors and cosmetics are kept/)).toBeInTheDocument();
    });

    it('leaves unavailable settings and implementation notes out of player controls', () => {
        render(<SettingsScreen presentation="page" />);
        expect(screen.queryByRole('button', { name: /^gameplay reference$/i })).not.toBeInTheDocument();
        expect(screen.queryByTestId('settings-gameplay-reference')).not.toBeInTheDocument();
        expect(screen.queryByText(/GAME_RULES_VERSION/)).not.toBeInTheDocument();
    });

    it('REG-054 surfaces premium economy policy without ad or IAP promises', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);

        await user.click(screen.getByRole('button', { name: /about/i }));
        const policy = screen.getByTestId('settings-premium-economy-policy');
        expect(policy).toHaveTextContent(/Premium offline-first/);
        expect(policy).toHaveTextContent(/Fairness is never monetized/);
        expect(policy).toHaveTextContent(/No rewarded ads/);
        expect(policy).not.toHaveTextContent(/buy gems|microtransaction|premium currency/i);
    });

    it('opens on the settings themselves, with no developer control-center strip', () => {
        render(<SettingsScreen presentation="page" />);

        expect(screen.queryByTestId('settings-control-center-strip')).toBeNull();
        expect(screen.getByTestId('settings-shell-panel')).toBeInTheDocument();
        expect(screen.queryByText(/Live controls|Reference placeholders|Profile trust|Mobile reachability/)).toBeNull();
    });
});

describe('About: credits, licences, the privacy policy and deleting progress', () => {
    beforeEach(() => {
        const saveData = createDefaultSaveData();
        useAppStore.setState({
            closeSettings: vi.fn(),
            hydrated: true,
            run: null,
            saveData,
            settings: saveData.settings,
            updateSettings: vi.fn().mockResolvedValue(undefined),
            deleteAllProgress: vi.fn().mockResolvedValue(undefined)
        });
    });

    it('credits the people and the software the game is made with, and links the privacy policy', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        const privacy = screen.getByTestId('settings-privacy-link');
        expect(privacy).toHaveAttribute('href', 'https://memory-dungeon-git.pages.dev/privacy');
        expect(privacy).toHaveAttribute('rel', expect.stringContaining('noopener'));
        await user.click(screen.getByRole('button', { name: /^credits$/i }));
        expect(screen.getByTestId('settings-credits')).toHaveTextContent('Kenney');
        expect(screen.getByTestId('settings-credits')).toHaveTextContent('SIL Open Font License 1.1');
        expect(screen.getByTestId('settings-licences')).toHaveTextContent('three.js');
    });

    it('deletes progress only after a second, explicit yes', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /^reset$/i }));
        await user.click(screen.getByTestId('settings-delete-progress'));
        expect(screen.getByTestId('settings-delete-progress-modal')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Keep my progress' }));
        expect(useAppStore.getState().deleteAllProgress).not.toHaveBeenCalled();
        await user.click(screen.getByTestId('settings-delete-progress'));
        await user.click(screen.getByRole('button', { name: 'Delete everything' }));
        expect(useAppStore.getState().deleteAllProgress).toHaveBeenCalledTimes(1);
        expect(await screen.findByText(/Progress deleted/)).toBeInTheDocument();
    });

    it('imports progress from another device only after a yes, and refuses a file that is not a save', async () => {
        useAppStore.setState({ importSaveData: vi.fn().mockResolvedValue(undefined) });
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /^move progress$/i }));
        expect(screen.getByTestId('settings-export-progress')).toBeInTheDocument();
        const picker = screen.getByTestId('settings-import-progress').querySelector('input[type="file"]')!;

        await user.upload(picker as HTMLInputElement, new File(['not a save'], 'notes.json', { type: 'application/json' }));
        expect(await screen.findByTestId('settings-transfer-note')).toHaveTextContent('not a Memory Dungeon save');

        const exported = serializeSaveExport({ ...createDefaultSaveData(), bestScore: 777 }, new Date());
        await user.upload(picker as HTMLInputElement, new File([exported], 'save.json', { type: 'application/json' }));
        const modal = await screen.findByTestId('settings-import-progress-modal');
        expect(modal).toHaveTextContent('best score 777');
        await user.click(screen.getByRole('button', { name: 'Replace it' }));
        expect(useAppStore.getState().importSaveData).toHaveBeenCalledWith(expect.objectContaining({ bestScore: 777 }));
        expect(await screen.findByText('Progress imported.')).toBeInTheDocument();
    });

    it('copies the playtest report and leaves its text on the page, even when the clipboard refuses', async () => {
        const save = createDefaultSaveData();
        useAppStore.setState({
            saveData: {
                ...save,
                playerStats: {
                    ...save.playerStats!,
                    playtestRuns: [{ endedAtMs: 0, rulesVersion: 116, floorsReached: 3, endReason: 'miss_budget', relics: [{ id: 'tallow_candle', rarity: 'uncommon' }], triggers: [{ floor: 2, id: 'tallow_candle', times: 2, amount: 4 }] }]
                }
            }
        });
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /^move progress$/i }));
        const writeText = vi.fn().mockRejectedValue(new Error('refused'));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        await user.click(screen.getByTestId('settings-playtest-report-copy'));
        const text = (screen.getByTestId('settings-playtest-report-text') as HTMLTextAreaElement).value;
        expect(text).toContain('reached floor 3 - ran out of misses');
        expect(text).toContain('F2: Tallow Candle x2');
        expect(writeText).toHaveBeenCalledWith(text);
        expect(await screen.findByTestId('settings-playtest-report-status')).toHaveTextContent('Could not copy');
        useAppStore.setState({ saveData: save });
    });

    it('keeps the open subsection and the report through a resize (a soft keyboard, a rotation)', async () => {
        const user = userEvent.setup();
        const { container } = render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /^move progress$/i }));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
        await user.click(screen.getByTestId('settings-playtest-report-copy'));
        const layoutBefore = container.querySelector('[data-settings-layout]')?.getAttribute('data-settings-layout');
        const size = viewport.get();
        const resizeTo = (width: number, height: number): void => act(() => viewport.set({ width, height }));
        try {
            // The shell changes (wide-short to a stacked phone), as it does when a keyboard opens or a device turns.
            resizeTo(390, 844);
            expect(container.querySelector('[data-settings-layout]')?.getAttribute('data-settings-layout')).not.toBe(layoutBefore);
            expect(screen.getByTestId('settings-playtest-report-text')).toBeInTheDocument();
            expect(screen.getByTestId('settings-export-progress')).toBeInTheDocument();
        } finally {
            resizeTo(size.width, size.height);
        }
    });

    it('does not offer it in the middle of a run', async () => {
        useAppStore.setState({ run: { status: 'playing' } as never });
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /^reset$/i }));
        expect(screen.queryByTestId('settings-delete-progress')).toBeNull();
        useAppStore.setState({ run: null });
    });
});

describe('the crash reports line in Settings', () => {
    beforeEach(() => {
        const saveData = createDefaultSaveData();
        useAppStore.setState({
            closeSettings: vi.fn(),
            hydrated: true,
            saveData,
            settings: saveData.settings,
            updateSettings: vi.fn().mockResolvedValue(undefined)
        });
    });

    const openAbout = async (user: ReturnType<typeof userEvent.setup>) => {
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
    };

    // Crash logs are the desktop build's (`src/main`): the rows below exist only with its bridge.
    beforeEach(() => {
        (window as Window & { desktop?: DesktopApi }).desktop = {} as DesktopApi;
    });
    afterEach(() => {
        delete (window as Window & { desktop?: DesktopApi }).desktop;
    });

    it('leaves crash logs, Show save file and Window Mode out of the web and Play builds', async () => {
        delete (window as Window & { desktop?: DesktopApi }).desktop;
        const user = userEvent.setup();
        await openAbout(user);
        expect(screen.queryByTestId('settings-crash-reports')).toBeNull();
        expect(screen.queryByTestId('settings-reveal-save-file')).toBeNull();
        await user.click(screen.getByRole('button', { name: /video|display|graphics/i }));
        expect(screen.queryByText('Window Mode')).toBeNull();
    });

    it('names the folder so a report can actually be found and sent', async () => {
        useAppStore.setState({
            priorCrashNotice: '2 crash reports from earlier sessions, in /home/p/.config/Memory Dungeon/crash-logs'
        });
        await openAbout(userEvent.setup());

        // The summary existed for a long time with a console.warn as its only consumer, which no
        // player has ever read. Local-only logs are worth nothing if nobody is told where they are.
        const row = screen.getByTestId('settings-crash-reports');
        expect(row).toHaveTextContent('2 crash reports');
        expect(row).toHaveTextContent('crash-logs');
        expect(row).toHaveTextContent('Reports stay on this machine');
    });

    it('says so plainly when nothing has crashed', async () => {
        useAppStore.setState({ priorCrashNotice: null });
        await openAbout(userEvent.setup());

        expect(screen.getByTestId('settings-crash-reports')).toHaveTextContent('No crash reports');
    });
});

describe('Keys, High Contrast and What’s new', () => {
    beforeEach(() => {
        const saveData = createDefaultSaveData();
        useAppStore.setState({
            closeSettings: vi.fn(),
            hydrated: true,
            run: null,
            saveData,
            settings: saveData.settings,
            updateSettings: vi.fn().mockResolvedValue(undefined)
        });
    });

    it('saves a rebound key with the rest of the settings, and the Input line follows it', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /^controls/i }));
        expect(screen.getByText(/P pauses\./)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /^keys$/i }));
        await user.click(screen.getByRole('button', { name: 'Change Pause key' }));
        await user.keyboard('o');
        await user.click(screen.getByRole('button', { name: 'Save' }));
        expect(useAppStore.getState().updateSettings).toHaveBeenCalledWith(
            expect.objectContaining({ keyBindings: expect.objectContaining({ pause: 'KeyO' }) })
        );
    });

    it('offers High Contrast beside Reduce Motion and saves it', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /accessibility/i }));
        await user.click(screen.getByRole('checkbox', { name: /high contrast/i }));
        await user.click(screen.getByRole('button', { name: 'Save' }));
        expect(useAppStore.getState().updateSettings).toHaveBeenCalledWith(expect.objectContaining({ highContrast: true }));
    });

    it('offers Vibration apart from Reduce Motion and saves it off', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /accessibility/i }));
        const vibration = screen.getByRole('checkbox', { name: /^vibration/i });
        expect(vibration).toBeChecked();
        await user.click(vibration);
        await user.click(screen.getByRole('button', { name: 'Save' }));
        expect(useAppStore.getState().updateSettings).toHaveBeenCalledWith(expect.objectContaining({ vibration: false }));
    });

    it('offers Larger text and saves it', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /accessibility/i }));
        await user.click(screen.getByRole('checkbox', { name: /^larger text/i }));
        await user.click(screen.getByRole('button', { name: 'Save' }));
        expect(useAppStore.getState().updateSettings).toHaveBeenCalledWith(expect.objectContaining({ largerText: true }));
    });

    it('lists what changed, newest week first', async () => {
        const user = userEvent.setup();
        render(<SettingsScreen presentation="page" />);
        await user.click(screen.getByRole('button', { name: /about/i }));
        await user.click(screen.getByRole('button', { name: /what’s new/i }));
        const notes = screen.getByTestId('settings-patch-notes');
        expect(notes.firstElementChild).toHaveTextContent('Week of 2026-11-09');
        expect(notes).toHaveTextContent('Continue');
    });
});
