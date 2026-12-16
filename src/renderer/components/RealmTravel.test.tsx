import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RealmTravel from './RealmTravel';

describe('arena decisions', () => {
    it('shows depth-dependent danger, both confluence effects, and chooses only the pressed door', () => {
        const choose = vi.fn();
        render(<RealmTravel doors={[{ realmId: 'grove', severity: 'calm' }, { realmId: 'tide', severity: 'raging', confluence: 'ember' }]}
            attunement={{ grove: 6 }} floorsIn={{ grove: 3 }} endedIn="grove" onChoose={choose} reduceMotion />);
        const first = screen.getByTestId('realm-door-0');
        expect(first).toHaveFocus();
        expect(first).toHaveTextContent('Misses trigger hazards');
        expect(first).toHaveTextContent('No timed hazards');
        expect(first).toHaveTextContent('3 floors here this run');
        const second = screen.getByTestId('realm-door-1');
        expect(within(second).getByText('Wet ground · Fire makes steam')).toBeInTheDocument();
        expect(within(second).getByText('Hot ground · Water makes steam')).toBeInTheDocument();
        // A door not yet visited still has the line, so its Enter lines up with the others.
        expect(second).toHaveTextContent('Not visited yet this run');
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(choose).not.toHaveBeenCalled();
        fireEvent.click(second);
        expect(choose).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('paints every realm door, splits a confluence, and lets its material drift unless motion is reduced', () => {
        const doors = [{ realmId: 'frost' as const, severity: 'wild' as const }, { realmId: 'storm' as const, severity: 'calm' as const, confluence: 'grove' as const }];
        const { unmount } = render(<RealmTravel doors={doors} attunement={{}} floorsIn={{}} endedIn={null} onChoose={vi.fn()} emblem="emblem.webp" />);
        expect(within(screen.getByTestId('realm-door-0')).getAllByTestId('realm-door-painting')).toHaveLength(1);
        const split = within(screen.getByTestId('realm-door-1')).getAllByTestId('realm-door-painting');
        expect(split.map((pane) => pane.getAttribute('data-realm'))).toEqual(['storm', 'grove']);
        expect(split[0]!.querySelectorAll('i').length).toBeGreaterThan(0);
        expect(screen.getByTestId('realm-travel-emblem')).toHaveAttribute('src', 'emblem.webp');
        unmount();
        render(<RealmTravel doors={doors} attunement={{}} floorsIn={{}} endedIn={null} onChoose={vi.fn()} reduceMotion />);
        for (const pane of screen.getAllByTestId('realm-door-painting')) expect(pane.querySelectorAll('i')).toHaveLength(0);
        expect(screen.queryByTestId('realm-travel-emblem')).toBeNull();
    });
});
