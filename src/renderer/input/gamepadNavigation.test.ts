import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyGamepadAction, listNavigableElements } from './gamepadNavigation';

/** happy-dom lays nothing out, so each control is told where it sits. */
const place = (element: HTMLElement, left: number, top: number, width = 100, height = 40): void => {
    element.getBoundingClientRect = () =>
        ({
            bottom: top + height,
            height,
            left,
            right: left + width,
            toJSON: () => ({}),
            top,
            width,
            x: left,
            y: top
        }) as DOMRect;
};

const button = (label: string, left: number, top: number): HTMLButtonElement => {
    const element = document.createElement('button');
    element.textContent = label;
    place(element, left, top);
    document.body.append(element);
    return element;
};

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('listNavigableElements', () => {
    it('drops controls that lay out to nothing', () => {
        const real = button('real', 0, 0);
        const collapsed = button('collapsed', 0, 0);
        place(collapsed, 0, 0, 0, 0);
        expect(listNavigableElements(document)).toEqual([real]);
    });

    it('leaves the screen-reader skip link to Tab, so up from the crown reaches the menu', () => {
        // The main menu at 1280x800: a 1x1 skip link at -1,-1 used to win "up" from Take the crown.
        const skip = document.createElement('a');
        skip.href = '#app-main';
        skip.textContent = 'Skip to main content';
        place(skip, -1, -1, 1, 1);
        document.body.append(skip);
        const settings = button('Settings', 697, 537);
        place(settings, 697, 537, 480, 48);
        const crown = button('Take the crown', 173, 585);
        place(crown, 173, 585, 365, 44);
        expect(listNavigableElements(document)).not.toContain(skip);
        crown.focus();
        applyGamepadAction('up', document);
        expect(document.activeElement).toBe(settings);
    });
});

describe('a visually hidden checkbox', () => {
    it('stands where its label is, so the pad walks the run setup sheet\'s rows', () => {
        // The setup sheet's rows: a 1px input inside a label the player sees as the row.
        const row = (text: string, top: number): HTMLInputElement => {
            const label = document.createElement('label');
            place(label, 20, top, 300, 44);
            const input = document.createElement('input');
            input.type = 'checkbox';
            place(input, 20, top, 1, 1);
            label.append(input, text);
            document.body.append(label);
            return input;
        };
        const fold = button('Vows', 20, 100);
        place(fold, 20, 100, 300, 44);
        const scholar = row('Scholar', 150);
        const pin = row('Pin vow', 200);
        const start = button('Start run', 20, 300);
        place(start, 20, 300, 300, 44);
        expect(listNavigableElements(document)).toEqual([fold, scholar, pin, start]);
        fold.focus();
        applyGamepadAction('down', document);
        expect(document.activeElement).toBe(scholar);
        applyGamepadAction('down', document);
        expect(document.activeElement).toBe(pin);
        applyGamepadAction('down', document);
        expect(document.activeElement).toBe(start);
    });
});

describe('a dialog', () => {
    it('keeps the pad inside it, however near a control behind it lies', () => {
        // The launcher's Start run sat just under the setup sheet's fold line on a phone, nearer than the sheet's own rows.
        const behind = button('Start run behind', 20, 150);
        const dialog = document.createElement('div');
        dialog.setAttribute('aria-modal', 'true');
        dialog.getClientRects = () => [{}] as unknown as DOMRectList;
        document.body.append(dialog);
        const fold = button('Vows', 20, 100);
        const row = button('Scholar', 20, 260);
        dialog.append(fold, row);
        fold.focus();
        applyGamepadAction('down', document);
        expect(document.activeElement).toBe(row);
        expect(document.activeElement).not.toBe(behind);
    });
});

describe('applyGamepadAction', () => {
    it('walks a roving toolbar with its own arrow keys, whose other tools are tabIndex -1', () => {
        // The in-run dock: one tab stop, the rest reachable only by the toolbar's arrows.
        const toolbar = document.createElement('div');
        toolbar.setAttribute('role', 'toolbar');
        document.body.append(toolbar);
        const tools = ['pin', 'bomb', 'pause'].map((label, index) => {
            const tool = button(label, index * 120, 600);
            tool.tabIndex = index === 0 ? 0 : -1;
            toolbar.append(tool);
            return tool;
        });
        toolbar.addEventListener('keydown', (event) => {
            const at = tools.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : -1;
            if (next >= 0 && next < tools.length && next !== at) {
                event.preventDefault();
                tools[next]?.focus();
            }
        });
        tools[0]?.focus();
        expect(applyGamepadAction('right')).toBe(true);
        expect(document.activeElement).toBe(tools[1]);
        // At the end the toolbar does not consume it, and the spatial walk has its turn.
        tools[2]?.focus();
        applyGamepadAction('right');
        expect(document.activeElement).toBe(tools[2]);
    });

    it('moves the focus ring in the pushed direction', () => {
        const left = button('left', 0, 0);
        const right = button('right', 200, 0);
        left.focus();
        expect(applyGamepadAction('right')).toBe(true);
        expect(document.activeElement).toBe(right);
    });

    it('reports that nothing happened when the ring is already at the edge', () => {
        const only = button('only', 0, 0);
        only.focus();
        expect(applyGamepadAction('right')).toBe(false);
        expect(document.activeElement).toBe(only);
    });

    it('takes the ring somewhere when nothing is focused yet', () => {
        const first = button('first', 0, 0);
        button('second', 0, 100);
        document.body.focus();
        expect(applyGamepadAction('down')).toBe(true);
        expect(document.activeElement).toBe(first);
    });

    it('lands the first press where the screen names it, past a note above it (the menu\'s Play)', () => {
        button('Open Settings', 0, 0);
        button('Got it', 120, 0);
        const play = button('Play', 0, 200);
        play.setAttribute('data-pad-initial-focus', '');
        document.body.focus();
        expect(applyGamepadAction('down')).toBe(true);
        expect(document.activeElement).toBe(play);
    });

    it('lands there too from a container that holds the focus but is no stop of its own', () => {
        const shell = document.createElement('div');
        shell.tabIndex = -1;
        place(shell, 0, 0, 400, 400);
        document.body.append(shell);
        button('Got it', 120, 0);
        button('Tutorial Hall', 0, 260);
        const play = button('Play', 0, 200);
        play.setAttribute('data-pad-initial-focus', '');
        shell.focus();
        expect(applyGamepadAction('down')).toBe(true);
        expect(document.activeElement).toBe(play);
    });

    it('lands the first press inside a dialog that is up, on the control it opens on', () => {
        const play = button('Play', 0, 200);
        play.setAttribute('data-pad-initial-focus', '');
        const sheet = document.createElement('div');
        sheet.setAttribute('aria-modal', 'true');
        sheet.getClientRects = () => [{}] as unknown as DOMRectList;
        document.body.append(sheet);
        const settings = button('Open Settings', 0, 400);
        const gotIt = button('Got it', 120, 400);
        gotIt.setAttribute('data-modal-initial-focus', '');
        sheet.append(settings, gotIt);
        document.body.focus();
        expect(applyGamepadAction('down')).toBe(true);
        expect(document.activeElement).toBe(gotIt);
    });

    it('activates the focused control on confirm', () => {
        const target = button('play', 0, 0);
        const clicked = vi.fn();
        target.addEventListener('click', clicked);
        target.focus();
        expect(applyGamepadAction('confirm')).toBe(true);
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    it('sends the keys the screens already listen for', () => {
        const target = button('anything', 0, 0);
        target.focus();
        const seen: string[] = [];
        document.addEventListener('keydown', (event) => seen.push(event.key), true);
        applyGamepadAction('back');
        applyGamepadAction('pause');
        applyGamepadAction('help');
        expect(seen).toEqual(['Escape', 'p', 'F1']);
    });

    it('steps through every control in order on the bumpers, wrapping at the ends', () => {
        const first = button('first', 0, 0);
        const second = button('second', 0, 100);
        first.focus();
        applyGamepadAction('tabNext');
        expect(document.activeElement).toBe(second);
        applyGamepadAction('tabNext');
        expect(document.activeElement).toBe(first);
        applyGamepadAction('tabPrev');
        expect(document.activeElement).toBe(second);
    });

    describe('inside the board', () => {
        const board = (): HTMLElement => {
            const region = document.createElement('div');
            region.setAttribute('role', 'application');
            region.tabIndex = 0;
            place(region, 0, 0, 400, 400);
            document.body.append(region);
            return region;
        };

        it('lets the board handle a direction it consumes', () => {
            const region = board();
            const outside = button('hud', 600, 0);
            region.addEventListener('keydown', (event) => event.preventDefault());
            region.focus();
            expect(applyGamepadAction('right')).toBe(true);
            expect(document.activeElement).toBe(region);
            expect(outside).not.toBe(document.activeElement);
        });

        it('walks out of the board when it leaves the direction unhandled', () => {
            const region = board();
            const outside = button('hud', 600, 0);
            region.focus();
            expect(applyGamepadAction('right')).toBe(true);
            expect(document.activeElement).toBe(outside);
        });

        it('flips a tile with Enter rather than clicking the region', () => {
            const region = board();
            const keys: string[] = [];
            region.addEventListener('keydown', (event) => {
                keys.push(event.key);
                event.preventDefault();
            });
            region.focus();
            expect(applyGamepadAction('confirm')).toBe(true);
            expect(keys).toEqual(['Enter']);
        });
    });
});

describe('a slider or a list under the pad', () => {
    it('steps a slider on left and right and tells its change handler, and stays on it at the ends', () => {
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '0';
        slider.max = '2';
        slider.step = '1';
        slider.value = '1';
        place(slider, 0, 0);
        document.body.append(slider);
        const neighbour = button('neighbour', 200, 0);
        const heard: string[] = [];
        slider.addEventListener('input', () => heard.push(slider.value));
        slider.focus();
        expect(applyGamepadAction('right')).toBe(true);
        expect(slider.value).toBe('2');
        // At the top it holds the push: the ring does not jump to the button beside it.
        expect(applyGamepadAction('right')).toBe(true);
        expect(document.activeElement).toBe(slider);
        applyGamepadAction('left');
        applyGamepadAction('left');
        expect(heard).toEqual(['2', '1', '0']);
        expect(neighbour).not.toBe(document.activeElement);
    });

    it('walks a drop-down list\'s options on left and right, past a disabled one', () => {
        const list = document.createElement('select');
        for (const [value, disabled] of [['en', false], ['de', true], ['fr', false]] as const) {
            const option = document.createElement('option');
            option.value = value;
            option.disabled = disabled;
            list.append(option);
        }
        place(list, 0, 0);
        document.body.append(list);
        const changed: string[] = [];
        list.addEventListener('change', () => changed.push(list.value));
        list.focus();
        applyGamepadAction('right');
        expect(list.value).toBe('fr');
        applyGamepadAction('left');
        expect(changed).toEqual(['fr', 'en']);
    });

    it('still leaves a slider up and down', () => {
        const slider = document.createElement('input');
        slider.type = 'range';
        place(slider, 0, 0);
        document.body.append(slider);
        const below = button('below', 0, 100);
        slider.focus();
        applyGamepadAction('down');
        expect(document.activeElement).toBe(below);
    });
});

describe('a scrolling pane under the pad', () => {
    const pane = (scrollTop: number): HTMLElement => {
        const element = document.createElement('div');
        element.style.overflowY = 'auto';
        Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 1000 });
        Object.defineProperty(element, 'clientHeight', { configurable: true, value: 400 });
        element.scrollTop = scrollTop;
        element.scrollBy = vi.fn() as unknown as HTMLElement['scrollBy'];
        place(element, 0, 0, 600, 400);
        document.body.append(element);
        return element;
    };

    it('scrolls a page down from the last control before the focus leaves, so the rows after it can be read', () => {
        const scroller = pane(0);
        const last = document.createElement('button');
        place(last, 0, 300);
        scroller.append(last);
        const outside = button('outside', 0, 500);
        last.focus();
        expect(applyGamepadAction('down')).toBe(true);
        expect(scroller.scrollBy).toHaveBeenCalledWith({ top: 300 });
        expect(document.activeElement).toBe(last);
        expect(outside).not.toBe(document.activeElement);
    });

    it('walks to the next control in the pane when it is within a page', () => {
        const scroller = pane(0);
        const first = document.createElement('button');
        const second = document.createElement('button');
        place(first, 0, 100);
        place(second, 0, 600);
        scroller.append(first, second);
        first.focus();
        applyGamepadAction('down');
        expect(document.activeElement).toBe(second);
        expect(scroller.scrollBy).not.toHaveBeenCalled();
    });

    it('leaves the pane once it is scrolled to the end', () => {
        const scroller = pane(600);
        const last = document.createElement('button');
        place(last, 0, 300);
        scroller.append(last);
        const outside = button('outside', 0, 500);
        last.focus();
        applyGamepadAction('down');
        expect(document.activeElement).toBe(outside);
    });
});

describe('a shut details', () => {
    it('keeps its controls off the pad until it is opened, but not its summary', () => {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.tabIndex = 0;
        const inside = document.createElement('button');
        details.append(summary, inside);
        document.body.append(details);
        place(summary, 0, 0);
        place(inside, 0, 50);
        expect(listNavigableElements(document)).toEqual([summary]);
        details.open = true;
        expect(listNavigableElements(document)).toEqual([summary, inside]);
    });
});
