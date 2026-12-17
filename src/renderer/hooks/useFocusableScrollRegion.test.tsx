import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFocusableScrollRegion } from './useFocusableScrollRegion';

const sized = (element: HTMLElement, scrollHeight: number, clientHeight: number): void => {
    Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
    Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight });
};

const Pane = ({ withButton, overflow }: { withButton: boolean; overflow: boolean }) => {
    const region = useFocusableScrollRegion('title');
    return (
        <div
            data-testid="pane"
            ref={(element) => {
                if (element) sized(element, overflow ? 900 : 300, 300);
                return region(element);
            }}
        >
            <p>Text</p>
            {withButton ? <button type="button">Act</button> : null}
        </div>
    );
};

describe('useFocusableScrollRegion', () => {
    it('lets the focus stand on a pane that scrolls and holds no control', () => {
        const { getByTestId } = render(<Pane overflow withButton={false} />);
        const pane = getByTestId('pane');
        expect(pane.getAttribute('tabindex')).toBe('0');
        expect(pane.getAttribute('role')).toBe('region');
        expect(pane.getAttribute('aria-labelledby')).toBe('title');
    });

    it('leaves a pane that fits, or one with its own controls, alone', () => {
        const fits = render(<Pane overflow={false} withButton={false} />);
        expect(fits.getByTestId('pane').hasAttribute('tabindex')).toBe(false);
        fits.unmount();
        const controls = render(<Pane overflow withButton />);
        expect(controls.getByTestId('pane').hasAttribute('tabindex')).toBe(false);
    });
});
