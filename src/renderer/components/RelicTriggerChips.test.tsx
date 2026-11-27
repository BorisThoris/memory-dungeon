import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunState } from '../../shared/contracts';
import { recordRelicTrigger } from '../../shared/relic-trigger-log';
import { useItemEffectChannel } from './itemEffects';
import { RelicTriggerChips } from './RelicTriggerChips';

type Run = Pick<RunState, 'relicTriggers' | 'board' | 'runSeed'>;

const base: Run = {
    runSeed: 11,
    relicTriggers: [],
    board: { level: 3, columns: 2, rows: 1, flippedTileIds: [], tiles: [{ id: 'a1', pairKey: 'a', state: 'hidden' }, { id: 'a2', pairKey: 'a', state: 'hidden' }] } as unknown as RunState['board']
};

describe('RelicTriggerChips', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('shows nothing already in the log when it opens, then each new trigger once, and lets it go', () => {
        const opened = recordRelicTrigger(base, { id: 'moss_heart', effect: 'life', amount: 1 });
        const { rerender } = render(<RelicTriggerChips run={opened} reduceMotion={false} />);
        expect(screen.queryByTestId('relic-trigger-chip')).toBeNull();

        const serial = useItemEffectChannel.getState().serial;
        const fired = recordRelicTrigger(opened, { id: 'tide_heart', effect: 'free_miss', amount: 1, tileIds: ['a1', 'a2'] });
        rerender(<RelicTriggerChips run={fired} reduceMotion={false} />);
        const chip = screen.getByTestId('relic-trigger-chip');
        expect(chip).toHaveAttribute('data-beat', 'big');
        expect(chip).toHaveTextContent('Miss forgiven');
        expect(useItemEffectChannel.getState().serial).toBe(serial + 1);
        expect(useItemEffectChannel.getState().latest[0]).toMatchObject({ kind: 'relic', tileIds: ['a1', 'a2'] });

        // The same log again shows nothing new.
        rerender(<RelicTriggerChips run={{ ...fired }} reduceMotion={false} />);
        expect(screen.getAllByTestId('relic-trigger-chip')).toHaveLength(1);

        act(() => vi.advanceTimersByTime(3000));
        expect(screen.queryByTestId('relic-trigger-chip')).toBeNull();
    });

    it('starts over for a new run without replaying its log', () => {
        const { rerender } = render(<RelicTriggerChips run={base} reduceMotion />);
        const next = recordRelicTrigger({ ...base, runSeed: 12 }, { id: 'interest_coin', effect: 'gold', amount: 4 });
        rerender(<RelicTriggerChips run={next} reduceMotion />);
        expect(screen.queryByTestId('relic-trigger-chip')).toBeNull();
        rerender(<RelicTriggerChips run={recordRelicTrigger(next, { id: 'interest_coin', effect: 'gold', amount: 4 })} reduceMotion />);
        expect(screen.getByTestId('relic-trigger-chips')).toHaveAttribute('data-reduce-motion', 'true');
        expect(screen.getByTestId('relic-trigger-chip')).toHaveTextContent('+4');
    });
});
