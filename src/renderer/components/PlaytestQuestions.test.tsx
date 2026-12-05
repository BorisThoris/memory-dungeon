import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { RunState } from '../../shared/contracts';
import PlaytestFloorQuestion from './PlaytestFloorQuestion';
import PlaytestPredictionCards from './PlaytestPredictionCards';
import PlaytestRunEndQuestions from './PlaytestRunEndQuestions';

vi.mock('./playtestShelf', () => ({
    shelfRelicsToPredict: () => [{ id: 'tallow_candle', title: 'Tallow Candle', body: 'A test body.', price: 72 }]
}));

describe('the self-guided playtest dialogs (ST-8)', () => {
    it('Skip on the ratings page goes on to the built-around question and keeps a half-rated relic', async () => {
        const user = userEvent.setup();
        const onDone = vi.fn();
        render(<PlaytestRunEndQuestions onDone={onDone} relicIds={['tallow_candle', 'deep_pockets']} />);
        await user.click(screen.getByTestId('playtest-fun-tallow_candle-4'));
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onDone).not.toHaveBeenCalled();
        expect(screen.getByTestId('playtest-run-end-built')).toBeInTheDocument();
        await user.selectOptions(screen.getByTestId('playtest-built-relic'), 'tallow_candle');
        await user.type(screen.getByTestId('playtest-built-why'), 'Clusters.');
        await user.click(screen.getByRole('button', { name: 'Save' }));
        expect(onDone).toHaveBeenCalledWith({
            ratings: [{ id: 'tallow_candle', fun: 4, power: null }],
            builtAround: { id: 'tallow_candle', why: 'Clusters.' }
        });
    });

    it('Skip on the built-around page keeps the ratings and leaves that question unanswered', async () => {
        const user = userEvent.setup();
        const onDone = vi.fn();
        render(<PlaytestRunEndQuestions onDone={onDone} relicIds={['tallow_candle']} />);
        await user.click(screen.getByTestId('playtest-power-tallow_candle-2'));
        await user.click(screen.getByRole('button', { name: 'Next' }));
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onDone).toHaveBeenCalledWith({ ratings: [{ id: 'tallow_candle', fun: null, power: 2 }] });
    });

    it('Skip on both pages with nothing given is a skip (null), which the report counts as skipped', async () => {
        const user = userEvent.setup();
        const onDone = vi.fn();
        render(<PlaytestRunEndQuestions onDone={onDone} relicIds={['tallow_candle']} />);
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onDone).toHaveBeenCalledWith(null);
    });

    it("the guess card says the relics are the store's and shows the shelf's price, and nothing more of the row", () => {
        render(<PlaytestPredictionCards floor={3} onDone={vi.fn()} onSave={vi.fn()} predictions={[]} run={{} as RunState} />);
        expect(screen.getByTestId('playtest-prediction-lead')).toHaveTextContent('The store is selling these relics at this stop.');
        expect(screen.getByTestId('playtest-prediction-price-tallow_candle')).toHaveTextContent('72 gold');
        expect(screen.getByTestId('playtest-prediction-relic-tallow_candle')).toHaveTextContent(/^Tallow Candle72 goldA test body\.$/);
    });

    it('a guess typed before Skip goes with the skip', async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        render(<PlaytestPredictionCards floor={3} onDone={vi.fn()} onSave={onSave} predictions={[]} run={{} as RunState} />);
        const save = screen.getByRole('button', { name: 'Save' });
        expect(save).toBeDisabled();
        await user.type(screen.getByTestId('playtest-prediction-text'), 'More gold.');
        expect(save).toBeEnabled();
        expect(screen.getByTestId('playtest-prediction')).toHaveAttribute('data-filled-primary', 'true');
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'tallow_candle', said: 'More gold.', skipped: true, floor: 3 }));
    });

    it('the floor question has a Skip that records no answer on purpose', async () => {
        const user = userEvent.setup();
        const onContinue = vi.fn();
        render(<PlaytestFloorQuestion floor={2} onContinue={onContinue} relics={[{ id: 'tallow_candle', title: 'Tallow Candle' }]} />);
        await user.click(screen.getByTestId('playtest-floor-relic-tallow_candle'));
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(onContinue).toHaveBeenCalledWith({ floor: 2, named: [], none: false, said: '' });
    });
});
