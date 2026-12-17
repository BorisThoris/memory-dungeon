import { expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { pressPad } from './fakeGamepad';
import { describeFit } from './uiFit';

/**
 * What the Deck walk (`steam-deck-readiness.spec.ts`) asks of every screen it stands on, with the pad as the only
 * input. Valve's Deck Verified review checks, among other things, that the default controller reaches all content,
 * that the focus is always visible, that text is legible on the 1280x800 panel (Valve's guidance: no smaller than
 * 9 px there; this game's own bar is 12, `scripts/min-type-size.ts`) and that prompts show the controller, not keys.
 *
 * Reachability is asked of the shipping code, not of a model of it: starting from where the pad's focus stands, the
 * page's own `applyGamepadAction` is run in every direction from every control it reaches (a breadth-first walk,
 * the focus put back after), and whatever the screen offers that the walk never stood on is unreachable by the
 * d-pad. The walk is also how `padTo` plans its presses, which it then makes for real on the fake pad.
 */

export const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 } as const;
type Direction = 'up' | 'down' | 'left' | 'right';

export interface PadTarget {
    /** A regular expression source matched against the element's `data-testid`. */
    readonly testId?: string;
    /** A regular expression source (case-insensitive) matched against its aria-label or text. */
    readonly name?: string;
    /** A CSS selector the element must match (a field with no name of its own, by its id). */
    readonly selector?: string;
}

interface Explored {
    readonly error?: string;
    readonly start: string;
    readonly reached: number;
    readonly unreachable: string[];
    readonly noRing: string[];
    readonly path: Direction[] | null;
    readonly capped: boolean;
}

/** The breadth-first walk over the d-pad's moves, run in the page with the shipping navigation module. */
const explore = (page: Page, target: PadTarget | null, cap = 160): Promise<Explored> =>
    page.evaluate(
        async ({ target, cap }) => {
            const nav = await import('/src/renderer/input/gamepadNavigation.ts');
            const nameOf = (el: Element): string =>
                (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/gu, ' ').trim();
            const label = (el: Element): string => {
                const testId = el.getAttribute('data-testid');
                return `${el.tagName.toLowerCase()}${testId ? `#${testId}` : ''}[${nameOf(el).slice(0, 48)}]`;
            };
            const matches = (el: Element): boolean =>
                target !== null &&
                (!target.testId || new RegExp(target.testId, 'u').test(el.getAttribute('data-testid') ?? '')) &&
                (!target.name || new RegExp(target.name, 'iu').test(nameOf(el))) &&
                (!target.selector || el.matches(target.selector)) &&
                !(el as HTMLButtonElement).disabled;
            const active = document.activeElement;
            if (!(active instanceof HTMLElement) || active === document.body) {
                return { error: 'nothing focused', start: '', reached: 0, unreachable: [], noRing: [], path: null, capped: false };
            }
            const start = active;
            const modal = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'))
                .filter((element) => element.getClientRects().length > 0)
                .pop();
            const scope = nav.listNavigableElements(document).filter((element) => !modal || modal.contains(element));
            const isBoard = (el: Element): boolean => el.getAttribute('role') === 'application';
            const adjusts = (el: Element): boolean =>
                el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === 'range');
            /*
             * A ring the player can see: an outline or a shadow on the control, on the label a visually hidden
             * checkbox stands in, or on a pseudo-element. The board draws its ring on the card in the scene
             * (`data-focused-tile-id`), which is what it is asked for.
             */
            const ringOn = (el: Element, pseudo?: string): boolean => {
                const style = getComputedStyle(el, pseudo);
                return (
                    (style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0) ||
                    (style.boxShadow !== '' && style.boxShadow !== 'none')
                );
            };
            const hasRing = (el: HTMLElement): boolean => {
                if (isBoard(el)) return el.hasAttribute('data-focused-tile-id');
                if (ringOn(el) || ringOn(el, '::before') || ringOn(el, '::after')) return true;
                const holder = el instanceof HTMLInputElement ? el.labels?.[0] ?? el.closest('label') : el.closest('label');
                return holder ? ringOn(holder) || ringOn(holder, '::before') || ringOn(holder, '::after') : false;
            };
            // Every scroll position, put back after the walk: focusing a control scrolls it into view.
            const scrolls = Array.from(document.querySelectorAll<HTMLElement>('*'))
                .filter((element) => element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth)
                .map((element) => [element, element.scrollTop, element.scrollLeft] as const);
            const parent = new Map<HTMLElement, [HTMLElement, string] | null>([[start, null]]);
            const queue: HTMLElement[] = [start];
            const noRing: string[] = [];
            let found: HTMLElement | null = matches(start) ? start : null;
            while (queue.length > 0 && parent.size < cap && !found) {
                const el = queue.shift()!;
                el.focus();
                // The board puts its cursor on a card from its focus handler, a React render later.
                if (isBoard(el)) await new Promise((resolve) => setTimeout(resolve, 120));
                if (!hasRing(el)) noRing.push(label(el));
                for (const direction of ['up', 'down', 'left', 'right'] as const) {
                    if (adjusts(el) && (direction === 'left' || direction === 'right')) continue;
                    el.focus();
                    let to: Element | null = null;
                    // The board keeps a direction while it has cards that way: push until the ring leaves it.
                    for (let push = 0; push < (isBoard(el) ? 40 : 1); push += 1) {
                        nav.applyGamepadAction(direction);
                        if (document.activeElement !== el) {
                            to = document.activeElement;
                            break;
                        }
                    }
                    if (to instanceof HTMLElement && !parent.has(to)) {
                        parent.set(to, [el, direction]);
                        queue.push(to);
                        if (matches(to)) {
                            found = to;
                            break;
                        }
                    }
                }
            }
            let path: string[] | null = null;
            if (found) {
                path = [];
                for (let step = parent.get(found); step; step = parent.get(step[0])) path.unshift(step[1]);
            }
            start.focus({ preventScroll: true });
            for (const [element, top, left] of scrolls) {
                element.scrollTop = top;
                element.scrollLeft = left;
            }
            return {
                start: label(start),
                reached: parent.size,
                unreachable: target ? [] : scope.filter((element) => !parent.has(element)).map(label),
                noRing,
                path,
                capped: parent.size >= cap
            };
        },
        { target, cap }
    ) as Promise<Explored>;

/** Tags the focused element so two reads can tell whether the focus moved. */
const focusKey = (page: Page): Promise<string> =>
    page.evaluate(() => {
        const store = window as unknown as { __deckIds?: WeakMap<Element, number>; __deckNext?: number };
        store.__deckIds ??= new WeakMap();
        const el = document.activeElement;
        if (!el || el === document.body) return 'body';
        if (!store.__deckIds.has(el)) store.__deckIds.set(el, (store.__deckNext = (store.__deckNext ?? 0) + 1));
        return String(store.__deckIds.get(el));
    });

const focusedMatches = (page: Page, target: PadTarget): Promise<boolean> =>
    page.evaluate((wanted) => {
        const el = document.activeElement;
        if (!el || el === document.body) return false;
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/gu, ' ').trim();
        return (
            (!wanted.testId || new RegExp(wanted.testId, 'u').test(el.getAttribute('data-testid') ?? '')) &&
            (!wanted.name || new RegExp(wanted.name, 'iu').test(name)) &&
            (!wanted.selector || el.matches(wanted.selector)) &&
            !(el as HTMLButtonElement).disabled
        );
    }, target);

const DIRECTION_BUTTON: Record<Direction, number> = { up: PAD.up, down: PAD.down, left: PAD.left, right: PAD.right };

/** Where the d-pad alone could not go and the bumpers had to: findings for the report, not failures. */
export const dpadGaps: string[] = [];

/**
 * Walk the pad's focus to a control with real d-pad presses: plan with `explore`, press each step until the focus
 * moves (the board keeps a direction while it has cards that way), check, re-plan. Falls back to the bumpers, which
 * step through every control in order, and records that; fails only when the pad cannot reach it at all.
 */
export const padTo = async (page: Page, target: PadTarget, what: string): Promise<void> => {
    if ((await focusKey(page)) === 'body') await pressPad(page, PAD.down);
    for (let attempt = 0; attempt < 4; attempt += 1) {
        if (await focusedMatches(page, target)) return;
        const plan = await explore(page, target);
        if (!plan.path) break;
        for (const direction of plan.path) {
            const before = await focusKey(page);
            for (let push = 0; push < 40 && (await focusKey(page)) === before; push += 1) {
                await pressPad(page, DIRECTION_BUTTON[direction]);
            }
        }
    }
    if (await focusedMatches(page, target)) return;
    for (let step = 0; step < 120; step += 1) {
        await pressPad(page, PAD.rb);
        if (await focusedMatches(page, target)) {
            dpadGaps.push(`${what}: reached on the bumpers only`);
            return;
        }
    }
    throw new Error(`the pad never reached ${what}`);
};

/** Walk to a control and press A on it. */
export const padPress = async (page: Page, target: PadTarget, what: string): Promise<void> => {
    await padTo(page, target, what);
    await pressPad(page, PAD.a);
};

export interface ScreenFindings {
    readonly screen: string;
    readonly unreachable: string[];
    readonly noRing: string[];
    readonly underValve: string[];
    readonly underHouse: string[];
    readonly keyWords: string[];
    readonly clipped: string[];
    /** Text another element paints over, or two text boxes running into each other (`describeFit`). */
    readonly overlapping: string[];
    /** A pane that scrolls with nothing in it a pad can stand on, so the pad cannot scroll it (`scrollBeforeLeaving`). */
    readonly stuckPanes: string[];
    readonly capped: boolean;
}

/** Every screen's findings, in the order walked; the spec prints and checks them. */
export const deckFindings: ScreenFindings[] = [];

/** Text a controller player should not be shown: keys to press, rather than buttons. */
const KEYBOARD_WORDS = /\b(?:press|hit|tap)\s+(?:esc|escape|enter|space|tab|shift|ctrl|[a-z])\b|\barrow keys\b|\bEsc\b|\(P \/ Esc\)/iu;

/**
 * Audit the screen the pad stands on and screenshot it. The focus must already be on it (press a direction first).
 */
export const auditScreen = async (page: Page, shotsDir: string, screen: string): Promise<ScreenFindings> => {
    mkdirSync(shotsDir, { recursive: true });
    await expect(page.locator('html'), `${screen}: the pad is driving`).toHaveAttribute('data-gamepad-active', 'true');
    // Looked at and measured before the walk below, which scrolls whatever it focuses into view.
    await page.screenshot({ path: `${shotsDir}/${String(deckFindings.length + 1).padStart(2, '0')}-${screen}.png` });
    const text = await page.evaluate((source) => {
        const pattern = new RegExp(source.slice(1, source.lastIndexOf('/')), source.slice(source.lastIndexOf('/') + 1));
        const shown = (el: Element): boolean => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (rect.width <= 1 || rect.height <= 1 || style.visibility === 'hidden' || style.opacity === '0') return false;
            if (rect.bottom <= 0 || rect.right <= 0 || rect.left >= innerWidth || rect.top >= innerHeight) return false;
            for (let node: Element | null = el; node; node = node.parentElement) {
                const cs = getComputedStyle(node);
                if (cs.clipPath !== 'none' || cs.clip !== 'auto') {
                    const r = node.getBoundingClientRect();
                    if (r.width <= 1 || r.height <= 1) return false;
                }
                if (node.closest('[aria-hidden="true"][inert], [inert]')) return false;
            }
            return true;
        };
        const leaves = Array.from(document.querySelectorAll('body *')).filter(
            (el) => Array.from(el.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim()) && shown(el)
        );
        const describe = (el: Element, size: number): string =>
            `${size.toFixed(1)}px ${el.getAttribute('data-testid') ?? el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 40)}"`;
        const sized = leaves.map((el) => ({ el, size: Number.parseFloat(getComputedStyle(el).fontSize) }));
        return {
            underValve: sized.filter(({ size }) => size < 9).map(({ el, size }) => describe(el, size)),
            underHouse: sized.filter(({ size }) => size < 12 - 0.01).map(({ el, size }) => describe(el, size)),
            keyWords: [
                ...leaves.filter((el) => pattern.test(el.textContent ?? '')).map((el) => (el.textContent ?? '').trim().slice(0, 90)),
                ...Array.from(document.querySelectorAll('kbd')).filter(shown).map((el) => `<kbd>${el.textContent ?? ''}`)
            ]
        };
    }, String(KEYBOARD_WORDS));
    const fit = await describeFit(page);
    /*
     * Text a scrolling pane holds below its fold is not clipped for a pad player: up and down scroll the pane before
     * the focus leaves it (`scrollBeforeLeaving`). `describeFit` names it as clipped, or as running into the header the
     * pane scrolls under, so those names are set aside here; a pane the pad cannot scroll is its own finding below.
     */
    const inPanes = new Set(
        await page.evaluate(() => {
            const name = (el: Element): string => {
                const testId = el.getAttribute('data-testid');
                const text = (el.textContent ?? '').trim().slice(0, 32);
                return testId ? `[${testId}] ${text}` : `${el.tagName.toLowerCase()} ${text}`;
            };
            const panes = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(
                (el) => /auto|scroll/u.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1
            );
            // What a shut <details> holds is not on screen either, though Chromium still gives it boxes.
            const shut = Array.from(document.querySelectorAll('details:not([open])')).flatMap((details) =>
                Array.from(details.querySelectorAll('*')).filter((el) => !el.closest('summary'))
            );
            return [...panes.flatMap((pane) => Array.from(pane.querySelectorAll('*'))), ...shut].map(name);
        })
    );
    const outsidePanes = (entry: string): boolean => !entry.split(' × ').some((part) => inPanes.has(part));
    const walk = await explore(page, null);
    expect(walk.error, `${screen}: the pad's focus stands on something`).toBeUndefined();
    const stuckPanes = await page.evaluate(async () => {
        const nav = await import('/src/renderer/input/gamepadNavigation.ts');
        const navigable = nav.listNavigableElements(document);
        return Array.from(document.querySelectorAll<HTMLElement>('body *'))
            .filter((el) => /auto|scroll/u.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
            .filter((el) => el.getClientRects().length > 0 && !navigable.some((control) => el.contains(control)))
            .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60));
    });
    const findings: ScreenFindings = {
        screen,
        unreachable: walk.unreachable,
        noRing: walk.noRing,
        underValve: text.underValve,
        underHouse: text.underHouse,
        keyWords: [...new Set(text.keyWords)],
        clipped: fit.clipped.filter(outsidePanes),
        overlapping: [...fit.covered, ...fit.overlapping].filter(outsidePanes),
        stuckPanes,
        capped: walk.capped
    };
    deckFindings.push(findings);
    // Printed as it is found, so a walk that fails later still reports the screens before it.
    console.log(`[deck] ${screen} ${JSON.stringify({ ...findings, underHouse: findings.underHouse.length })}`);
    return findings;
};

/** Spy on the request for Steam's floating keyboard (the browser build's bridge answers false and asks nothing). */
export const spyOnSteamKeyboard = (page: Page): Promise<void> =>
    page.evaluate(async () => {
        const { desktopClient } = await import('/src/renderer/desktop-client.ts');
        const store = window as unknown as { __steamKeyboard: unknown[] };
        store.__steamKeyboard = [];
        desktopClient.showGamepadKeyboard = async (request) => {
            store.__steamKeyboard.push(request);
            return true;
        };
    });

export const steamKeyboardRequests = (page: Page): Promise<number> =>
    page.evaluate(() => (window as unknown as { __steamKeyboard?: unknown[] }).__steamKeyboard?.length ?? 0);
