import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from '../../shared/contracts';
import { storeOffer } from '../../shared/run-store-rules';
import { storeRelicPool } from '../../shared/run-soak';
import { playTestHallStep, testHallRoom } from '../../shared/test-hall-rooms';
import { getRelicArtUrls, relicArtUrl } from '../assets/ui/relics/relicArt';
import { getWareArtUrls, wareArtUrl } from '../assets/ui/wares/wareArt';
import { getRunPaintingUrls } from '../assets/preloadStartupAssets';
import StoreVault from './StoreVault';
import { storeWhatIf } from './storeWhatIf';
import { leaveNeedsAsking } from './storeLeave';

/** The rules-116 stop: the hall's `stop-rarity-rank` room, its floor 6 cleared (900 gold, a rare Long Look set aside). */
const stopRun = (patch: Partial<RunState> = {}): RunState => {
    const run = playTestHallStep({ ...testHallRoom('stop-rarity-rank').build(), ...patch }, { do: 'clear' });
    if (!run) throw new Error('the stop room did not clear');
    return run;
};

const renderStop = (run: RunState, overrides: Partial<Parameters<typeof StoreVault>[0]> = {}) => {
    const props = { run, floor: 6, onBuy: vi.fn(() => true), onDescend: vi.fn(), onEvolve: vi.fn(), onFuse: vi.fn(), onReroll: vi.fn(), onSell: vi.fn(), onSetAside: vi.fn(), reduceMotion: true, ...overrides };
    return { ...render(<StoreVault {...props} />), props };
};

describe('ST-7: the stop looks like a shop', () => {
    it('paints every relic the rules-116 shelf can offer, and every painting is in the run preload list', () => {
        const urls = new Set(getRelicArtUrls());
        for (const id of storeRelicPool()) {
            const url = relicArtUrl(id);
            expect(url, id).toBeTruthy();
            expect(urls.has(url!), id).toBe(true);
        }
    });

    it('paints the store tools and the Coin Purse kit, every painting in the run preload list', () => {
        const preload = new Set(getRunPaintingUrls());
        for (const ware of ['miss', 'peek', 'shuffle', 'bomb', 'sweep', 'inscribe']) {
            const url = wareArtUrl(ware);
            expect(url, ware).toBeTruthy();
            expect(preload.has(url!), ware).toBe(true);
        }
        expect(getWareArtUrls()).toHaveLength(6);
        expect(relicArtUrl('misers_purse')).toBeTruthy();
    });

    it('frames each shelf relic by rarity with a price tag and one verb on its button', () => {
        const run = stopRun();
        renderStop(run);
        const relics = storeOffer(run).filter((row) => row.kind === 'relic' && row.rarity);
        expect(relics.length).toBeGreaterThan(0);
        for (const row of relics) {
            const card = screen.getByTestId(`store-row-${row.id}`);
            expect(card.getAttribute('data-rarity')).toBe(row.rarity);
            expect(card.querySelector(`[data-rarity="${row.rarity}"]`)).not.toBeNull();
            expect(screen.getByTestId(`store-price-${row.id}`)).toHaveTextContent(`${row.price} gold`);
            if (row.blocked === null) expect(screen.getByTestId(`store-buy-${row.id}`).textContent).toBe('Buy');
        }
        // The long look set aside comes back rare: three pips on its frame.
        expect(screen.getByTestId('store-row-long_look').querySelectorAll('[data-rarity="rare"] i')).toHaveLength(3);
    });

    it('says which held relic an offer works with', () => {
        // Hold a relic sharing a tag with offers: the rule's own pick (`worksWithHeld`, rules 113) is what the line names.
        const run = stopRun({ relics: ['cinder_heart' as RelicId] });
        renderStop(run);
        const works = storeOffer(run).filter((candidate) => candidate.worksWith);
        expect(works.length).toBeGreaterThan(0);
        for (const offer of works) {
            expect(screen.getByTestId(`store-works-${offer.id}`)).toHaveTextContent('With your Cinder Heart');
            expect(screen.getByTestId(`store-row-${offer.id}`).getAttribute('data-synergy')).toBe('true');
        }
    });

    it('holds the build on a rail of four slots and sells from it with one verb', () => {
        const run = stopRun({ relics: ['cinder_heart' as RelicId], relicPaid: { cinder_heart: 40 } });
        const { props } = renderStop(run);
        const rail = screen.getByTestId('store-held');
        expect(within(rail).getAllByRole('listitem')).toHaveLength(4);
        const sell = screen.getByTestId('store-sell-cinder_heart');
        expect(sell).toHaveTextContent('Sell 20 gold');
        fireEvent.click(sell);
        expect(props.onSell).toHaveBeenCalledWith('cinder_heart');
    });

    it('asks on Escape while gold is unspent and a relic affordable; the Descend button never asks', () => {
        const run = stopRun();
        expect(leaveNeedsAsking(storeOffer(run))).not.toBeNull();
        const { props } = renderStop(run);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onDescend).not.toHaveBeenCalled();
        expect(screen.getByTestId('store-leave-confirm')).toBeInTheDocument();
        expect(screen.getByTestId('store-leave-stay')).toHaveFocus();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByTestId('store-leave-confirm')).toBeNull();
        fireEvent.keyDown(document, { key: 'Escape' });
        fireEvent.click(screen.getByTestId('store-leave-anyway'));
        expect(props.onDescend).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('store-descend'));
        expect(props.onDescend).toHaveBeenCalledTimes(2);
    });

    it('leaves on Escape at once when nothing on the relic shelf is affordable', () => {
        const run = stopRun({ gold: 0 });
        const poor = { ...run, gold: 0 };
        expect(leaveNeedsAsking(storeOffer(poor))).toBeNull();
        const { props } = renderStop(poor);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(props.onDescend).toHaveBeenCalledTimes(1);
    });

    it('marks the bought relic on the rail and flies nothing under reduced motion', () => {
        const run = stopRun();
        const row = storeOffer(run).find((candidate) => candidate.kind === 'relic' && candidate.blocked === null)!;
        const { props } = renderStop(run);
        fireEvent.click(screen.getByTestId(`store-buy-${row.id}`));
        expect(props.onBuy).toHaveBeenCalledWith(row.id);
        expect(screen.queryByTestId('store-flight')).toBeNull();
    });
});

describe('the what-if line', () => {
    const cleared = (mistakes: number) => ({ level: 6, scoreGained: 0, rating: 'B', perfect: mistakes === 0, mistakes }) as RunState['lastLevelResult'];

    it('says what the Glass Crown would multiply by from the clean floors the run already counts', () => {
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(0), cleanFloorStreak: 3, runRulesVersion: 116 }, 'glass_crown')).toBe('Your 3 clean floors in a row: every match would score ×1.75 from now.');
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(0), cleanFloorStreak: 1, runRulesVersion: 116 }, 'glass_crown')).toBe('Your 1 clean floor in a row: every match would score ×1.25 from now.');
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(0), cleanFloorStreak: 0, runRulesVersion: 116 }, 'glass_crown')).toBeNull();
    });

    it('speaks for Second Wind and the Mend Thread only after a floor with a miss and no relic that forgives one', () => {
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(2) }, 'second_wind')).toBe('Last floor this would have made one miss free.');
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(1) }, 'mend_thread')).toBe('Last floor this would have put a spent miss back in the bank.');
        expect(storeWhatIf({ relics: [], lastLevelResult: cleared(0) }, 'second_wind')).toBeNull();
        expect(storeWhatIf({ relics: ['tide_heart'], lastLevelResult: cleared(2) }, 'mend_thread')).toBeNull();
    });

    it('says nothing for a relic the record cannot settle', () => {
        for (const id of ['hot_streak', 'blood_price', 'cinder_heart', 'interest_coin', 'deep_pockets'] as RelicId[]) {
            expect(storeWhatIf({ relics: [], lastLevelResult: cleared(3), cleanFloorStreak: 4, runRulesVersion: 116 }, id), id).toBeNull();
        }
    });
});
