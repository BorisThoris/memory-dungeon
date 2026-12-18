import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DailyDayPersisted, SaveData } from '../../shared/contracts';
import { dailyModifierForDateKey, trialModifiersLine, weeklyTrialModifiers } from '../../shared/trial-modifiers';
import { applyGamepadAction } from '../input/gamepadNavigation';
import { TrialCalendarSheet } from './TrialCalendarSheet';

const NOW = Date.parse('2026-12-24T12:00:00Z');

const entry = (dateKey: string, extra: Partial<DailyDayPersisted> = {}): DailyDayPersisted => ({
    dateKey,
    rulesVersion: 130,
    score: 4_210,
    floor: 23,
    ended: true,
    ...extra
});

const save: Pick<SaveData, 'playerStats'> = {
    playerStats: {
        bestFloorNoPowers: 0,
        encorePairKeysLastRun: [],
        dailySeed: {
            daysPlayed: 5,
            days: [
                entry('20261201', { rank: 88 }),
                entry('20261220', { score: 12_400, floor: 60, wardenFelled: true, rank: 3 }),
                entry('20261222', { ended: false, score: 0, floor: 0 }),
                entry('20261223', { score: 980, floor: 7 }),
                entry('20261224', { score: 2_100, floor: 14, rank: 41 })
            ]
        },
        weeklyTrial: { daysPlayed: 1, days: [entry('2026W51', { score: 7_700, floor: 31, rank: 12 })] }
    }
};

const renderSheet = (onClose = vi.fn()) => render(<TrialCalendarSheet nowMs={NOW} onClose={onClose} saveData={save} />);

describe('the trials calendar sheet', () => {
    it('opens on today, with its place provisional until the day closes at UTC midnight', () => {
        renderSheet();
        const today = screen.getByTestId('trial-calendar-day-20261224');
        expect(today).toHaveAttribute('tabindex', '0');
        expect(today).toHaveAttribute('aria-selected', 'true');
        expect(today).toHaveAttribute('data-today', 'true');
        expect(screen.getByTestId('trial-calendar-detail-result')).toHaveTextContent('floor 14, 2,100 score');
        expect(screen.getByTestId('trial-calendar-detail-modifier')).toHaveTextContent(trialModifiersLine([dailyModifierForDateKey('20261224')]));
        expect(screen.getByTestId('trial-calendar-detail-place')).toHaveTextContent('Place 41, provisional until December 25, 00:00 UTC');
        // Only one day holds the tab stop.
        const stops = screen.getAllByRole('gridcell').filter((cell) => cell.getAttribute('tabindex') === '0');
        expect(stops).toHaveLength(1);
    });

    it('marks each day played, unfinished, Warden-felled or open, and names everything in its label', () => {
        renderSheet();
        expect(screen.getByTestId('trial-calendar-day-20261220')).toHaveAttribute('data-state', 'warden');
        expect(screen.getByTestId('trial-calendar-day-20261222')).toHaveAttribute('data-state', 'unfinished');
        expect(screen.getByTestId('trial-calendar-day-20261223')).toHaveAttribute('data-state', 'played');
        expect(screen.getByTestId('trial-calendar-day-20261221')).toHaveAttribute('data-state', 'open');
        const warden = screen.getByTestId('trial-calendar-day-20261220');
        expect(warden).toHaveTextContent('2060');
        expect(warden.getAttribute('aria-label')).toBe(
            `Sunday, December 20, 2026. floor 60, 12,400 score, the Warden fell. modifier: ${trialModifiersLine([dailyModifierForDateKey('20261220')])}. Place 3 when posted`
        );
        // Before 2026-12-19 a day has no modifier.
        expect(screen.getByTestId('trial-calendar-day-20261201').getAttribute('aria-label')).toBe('Tuesday, December 1, 2026. floor 23, 4,210 score. Place 88 when posted');
        expect(screen.getByTestId('trial-calendar-day-20261218')).not.toHaveAttribute('data-modifier');
        expect(screen.getByTestId('trial-calendar-day-20261219')).toHaveAttribute('data-modifier', 'true');
        expect(screen.getByTestId('trial-calendar-streak')).toHaveTextContent('5 of the last 60 days played · 3 days in a row');
        // Sixty days in the window; a date still to come is on the grid but not a day.
        expect(screen.getAllByRole('gridcell').filter((cell) => cell.hasAttribute('data-date'))).toHaveLength(60);
        expect(screen.queryByTestId('trial-calendar-day-20261225')).toBeNull();
    });

    it('walks day by day and week by week on the arrow keys, and gives the key back at the window’s ends', () => {
        renderSheet();
        const today = screen.getByTestId('trial-calendar-day-20261224');
        today.focus();
        fireEvent.keyDown(today, { key: 'ArrowLeft' });
        const yesterday = screen.getByTestId('trial-calendar-day-20261223');
        expect(yesterday).toHaveFocus();
        expect(yesterday).toHaveAttribute('tabindex', '0');
        expect(today).toHaveAttribute('tabindex', '-1');
        expect(screen.getByTestId('trial-calendar-detail-result')).toHaveTextContent('floor 7, 980 score');
        expect(screen.queryByTestId('trial-calendar-detail-place')).toBeNull();
        fireEvent.keyDown(yesterday, { key: 'ArrowUp' });
        expect(screen.getByTestId('trial-calendar-day-20261216')).toHaveFocus();
        expect(screen.getByTestId('trial-calendar-detail-result')).toHaveTextContent('Not played');
        // Across a month: the 1st of December, then back a week into November.
        fireEvent.keyDown(document.activeElement!, { key: 'Home' });
        expect(screen.getByTestId('trial-calendar-day-20261026')).toHaveFocus();
        const atStart = fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
        // Off the window's start the key is not taken: a pad's push walks out of the grid.
        expect(atStart).toBe(true);
        expect(screen.getByTestId('trial-calendar-day-20261026')).toHaveFocus();
        fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
        expect(screen.getByTestId('trial-calendar-day-20261102')).toHaveFocus();
        fireEvent.keyDown(document.activeElement!, { key: 'End' });
        expect(today).toHaveFocus();
        expect(fireEvent.keyDown(today, { key: 'ArrowRight' })).toBe(true);
    });

    it('moves the same way on a pad: the grid gets the d-pad first', () => {
        renderSheet();
        screen.getByTestId('trial-calendar-day-20261224').focus();
        expect(applyGamepadAction('left')).toBe(true);
        expect(screen.getByTestId('trial-calendar-day-20261223')).toHaveFocus();
        expect(applyGamepadAction('up')).toBe(true);
        expect(screen.getByTestId('trial-calendar-day-20261216')).toHaveFocus();
    });

    it('picks a day by pointer', () => {
        renderSheet();
        fireEvent.click(screen.getByTestId('trial-calendar-day-20261220'));
        expect(screen.getByTestId('trial-calendar-detail-place')).toHaveTextContent('Place 3 when posted');
        expect(screen.getByTestId('trial-calendar-detail')).toHaveAttribute('data-state', 'warden');
    });

    it('lists the weekly trial week by week, this week first, its place provisional until Monday', () => {
        renderSheet();
        fireEvent.click(screen.getByTestId('trial-calendar-tab-weeks'));
        expect(screen.getByTestId('trial-calendar-tab-weeks')).toHaveAttribute('aria-selected', 'true');
        const weeks = screen.getByTestId('trial-calendar-weeks');
        expect(within(weeks).getAllByRole('listitem').map((item) => item.getAttribute('data-testid'))).toEqual([
            'trial-calendar-week-2026W52',
            'trial-calendar-week-2026W51'
        ]);
        expect(screen.getByTestId('trial-calendar-week-2026W52')).toHaveTextContent('(this week)');
        expect(screen.getByTestId('trial-calendar-week-2026W52')).toHaveTextContent('Not played yet');
        const last = screen.getByTestId('trial-calendar-week-2026W51');
        expect(last).toHaveTextContent('floor 31, 7,700 score');
        expect(last).toHaveTextContent(trialModifiersLine(weeklyTrialModifiers('2026W51')));
        expect(last).toHaveTextContent('Place 12 when posted');
        expect(screen.getByTestId('trial-calendar-weeks-line')).toHaveTextContent('1 week played');
    });

    it('closes on its button and on Escape', () => {
        const onClose = vi.fn();
        renderSheet(onClose);
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
    });
});
