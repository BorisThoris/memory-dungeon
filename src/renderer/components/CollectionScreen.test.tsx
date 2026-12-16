import { act, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveData } from '../../shared/contracts';
import { createDefaultSaveData } from '../../shared/save-data';
import CollectionScreen from './CollectionScreen';

const collectionStoreMocks = vi.hoisted(() => ({
    closeSubscreen: vi.fn(),
    toggleRelicBan: vi.fn(),
    equipCosmetic: vi.fn(),
    saveData: null as SaveData | null
}));

vi.mock('../audio/uiSfx', () => ({
    playUiBackSfx: vi.fn(),
    playUiClickSfx: vi.fn(),
    resumeUiSfxContext: vi.fn(),
    uiSfxGainFromSettings: () => 0
}));
vi.mock('zustand/react/shallow', () => ({
    useShallow: <T,>(fn: T) => fn
}));

vi.mock('../store/useAppStore', () => ({
    useAppStore: (selector: (state: unknown) => unknown) => {
        const saveData = collectionStoreMocks.saveData ?? createDefaultSaveData();
        saveData.achievements.ACH_FIRST_CLEAR = true;
        return selector({
            closeSubscreen: collectionStoreMocks.closeSubscreen,
            toggleRelicBan: collectionStoreMocks.toggleRelicBan,
            equipCosmetic: collectionStoreMocks.equipCosmetic,
            saveData,
            settings: saveData.settings
        });
    }
}));

describe('CollectionScreen', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        collectionStoreMocks.saveData = null;
    });

    it('opens on achievements with one rail, one grid and an earned count per section', () => {
        render(<CollectionScreen />);

        const rail = screen.getByRole('tablist', { name: /collection sections/i });
        expect(within(rail).getAllByRole('tab')).toHaveLength(6);
        expect(screen.getByTestId('collection-tab-achievements')).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByTestId('collection-tab-achievements')).toHaveTextContent(/\d+\/\d+/);

        const entries = screen.getByTestId('collection-entries');
        const cards = within(entries).getAllByRole('listitem');
        expect(cards.length).toBeGreaterThan(0);
        // A first clear is seeded, so at least one card reads Earned.
        expect(entries).toHaveTextContent('Earned');

        // The gallery, reward-signal and payoff strips restated these rows and are gone.
        for (const gone of [
            'collection-reward-gallery',
            'collection-reward-signals',
            'collection-last-run-payoff-burst',
            'collection-last-run-payoff-lane-map',
            'collection-progression-impact-grid',
            'collection-meta-progression-board'
        ]) {
            expect(screen.queryByTestId(gone)).toBeNull();
        }
    });

    it('switches sections from the rail and states each entry once', () => {
        render(<CollectionScreen />);

        for (const [id, kicker] of [
            ['cosmetics', 'Cosmetic'],
            ['upgrades', 'Permanent upgrade'],
            ['honors', 'Honor']
        ] as const) {
            act(() => {
                screen.getByTestId(`collection-tab-${id}`).click();
            });
            expect(screen.getByTestId(`collection-tab-${id}`)).toHaveAttribute('aria-selected', 'true');
            const entries = screen.getByTestId('collection-entries');
            expect(entries).toHaveTextContent(kicker);
            expect(within(entries).getAllByRole('listitem').length).toBeGreaterThan(0);
        }
    });

    it('lists the shelf’s relics as ban toggles, counts the list against its cap and disables a press the rules refuse', () => {
        // Ten banned: the cap at rules 127 (a third of 30). Every other relic's press is refused.
        collectionStoreMocks.saveData = {
            ...createDefaultSaveData(),
            relicBans: ['cinder_heart', 'frenzy_dial', 'interest_coin', 'lead_apron', 'conduit_coil', 'cartographers_pin', 'mend_thread', 'compass_needle', 'masons_square', 'scythe']
        };
        render(<CollectionScreen />);
        act(() => {
            screen.getByTestId('collection-tab-relics').click();
        });
        expect(screen.getByTestId('collection-tab-relics')).toHaveTextContent(/10\/10 banned/u);
        const banned = screen.getByTestId('collection-relic-cinder_heart');
        expect(banned).toHaveAttribute('aria-pressed', 'true');
        expect(banned).not.toBeDisabled();
        act(() => banned.click());
        expect(collectionStoreMocks.toggleRelicBan).toHaveBeenCalledWith('cinder_heart');
        const full = screen.getByTestId('collection-relic-deep_pockets');
        expect(full).toHaveAttribute('aria-pressed', 'false');
        expect(full).toBeDisabled();
        expect(full).toHaveTextContent('Ban list full');
    });

    it('leads the cosmetics with the card backs: an owned back is a pick, a locked one says what earns it', () => {
        collectionStoreMocks.saveData = createDefaultSaveData();
        collectionStoreMocks.saveData.achievements.ACH_FIRST_FEVER = true;
        render(<CollectionScreen />);
        act(() => {
            screen.getByTestId('collection-tab-cosmetics').click();
        });
        // The newest earned back is on until the player picks; the classic stays a pick.
        const ember = screen.getByTestId('collection-cosmetic-card_back_ember_crown');
        expect(ember).toHaveAttribute('aria-pressed', 'true');
        expect(ember.querySelector('img')?.getAttribute('src')).toContain('card-back-ember-crown');
        const classic = screen.getByTestId('collection-cosmetic-card_back_classic');
        expect(classic).toHaveAttribute('aria-pressed', 'false');
        act(() => classic.click());
        expect(collectionStoreMocks.equipCosmetic).toHaveBeenCalledWith('card_back_classic');
        // Locked: not a button, and its card names the achievement.
        expect(screen.queryByTestId('collection-cosmetic-card_back_warden_seal')).toBeNull();
        expect(screen.getByText(/Earned by Achievement: Warden Felled/u)).toBeInTheDocument();
    });
});
