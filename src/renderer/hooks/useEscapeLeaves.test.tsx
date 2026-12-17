import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyGamepadAction } from '../input/gamepadNavigation';
import { targetAllowsEscapeToLeave, useEscapeLeaves } from './useEscapeLeaves';

afterEach(() => {
    document.body.innerHTML = '';
});

const field = (tag: 'input' | 'select'): HTMLElement => {
    const element = document.createElement(tag);
    document.body.append(element);
    element.focus();
    return element;
};

describe('useEscapeLeaves', () => {
    it('leaves a text field\'s own Escape to the field for a typist', () => {
        const onBack = vi.fn();
        renderHook(() => useEscapeLeaves(onBack));
        const input = field('input');
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(onBack).not.toHaveBeenCalled();
        expect(targetAllowsEscapeToLeave(input)).toBe(false);
    });

    it('takes a pad\'s B as back from a text field or a list (Deck: B is back wherever the focus stands)', () => {
        const onBack = vi.fn();
        renderHook(() => useEscapeLeaves(onBack));
        field('input');
        applyGamepadAction('back');
        field('select');
        applyGamepadAction('back');
        expect(onBack).toHaveBeenCalledTimes(2);
    });
});
