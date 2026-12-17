import { useCallback } from 'react';
import { getFocusableElements } from '../a11y/focusables';

/**
 * A pane that scrolls but holds no control of its own takes the focus itself, so a keyboard's Tab and a pad's
 * d-pad can stand on it and scroll it (the pad's up and down scroll the pane they stand in, `gamepadNavigation.ts`).
 * Without this the pause sheet at 1280x720 cut off its act ladder and nothing but a mouse wheel could reach the rest
 * (Deck walk, 2026-12-17). A pane that fits, or that has its own controls to walk through, is left alone.
 *
 * Returns a ref callback for the pane (it cleans up after itself, React 19).
 */
export const useFocusableScrollRegion = (labelledBy?: string): ((pane: HTMLElement | null) => (() => void) | undefined) =>
    useCallback(
        (pane: HTMLElement | null) => {
            if (!pane) {
                return undefined;
            }
            const update = (): void => {
                const needs = pane.scrollHeight > pane.clientHeight + 1 && getFocusableElements(pane).length === 0;
                if (needs && pane.getAttribute('tabindex') !== '0') {
                    pane.setAttribute('tabindex', '0');
                    pane.setAttribute('role', 'region');
                    if (labelledBy) {
                        pane.setAttribute('aria-labelledby', labelledBy);
                    }
                    pane.dataset.scrollRegion = 'true';
                } else if (!needs && pane.dataset.scrollRegion === 'true') {
                    pane.removeAttribute('tabindex');
                    pane.removeAttribute('role');
                    pane.removeAttribute('aria-labelledby');
                    delete pane.dataset.scrollRegion;
                }
            };
            update();
            if (typeof ResizeObserver === 'undefined') {
                return undefined;
            }
            // The pane's own size and its contents' sizes both move the overflow; new contents are watched as they come.
            const resize = new ResizeObserver(update);
            const watchChildren = (): void => {
                resize.disconnect();
                resize.observe(pane);
                for (const child of Array.from(pane.children)) {
                    resize.observe(child);
                }
                update();
            };
            watchChildren();
            const mutations = new MutationObserver(watchChildren);
            mutations.observe(pane, { childList: true, subtree: true });
            return () => {
                resize.disconnect();
                mutations.disconnect();
            };
        },
        [labelledBy]
    );
