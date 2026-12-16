import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '../../shared/save-data';
import {
    createSaveFileWatch,
    normalizeSaveFileCheck,
    SAVE_FILE_CHECK_INTERVAL_MS,
    startSaveFileWatch
} from './saveFileWatch';

describe('the save-file watch (SR-B3)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('reads a reload only when main hands over a readable save and a revision', () => {
        const saveData = createDefaultSaveData();
        expect(normalizeSaveFileCheck({ status: 'reloaded', saveData, revision: 2 })).toMatchObject({ kind: 'reload', revision: 2 });
        expect(normalizeSaveFileCheck({ status: 'reloaded', saveData })).toEqual({ kind: 'none' });
        expect(normalizeSaveFileCheck({ status: 'reloaded', saveData: 'junk', revision: 1 })).toEqual({ kind: 'none' });
        expect(normalizeSaveFileCheck({ status: 'rewrite' })).toEqual({ kind: 'rewrite' });
        expect(normalizeSaveFileCheck({ status: 'unreadable' })).toEqual({ kind: 'none' });
        expect(normalizeSaveFileCheck(undefined)).toEqual({ kind: 'none' });
    });

    it('loads a replaced save, rewrites a damaged one, and does nothing before hydration', async () => {
        const saveData = createDefaultSaveData();
        let answer: unknown = { status: 'reloaded', saveData, revision: 1 };
        let active = true;
        const onReload = vi.fn();
        const onRewrite = vi.fn();
        const watch = createSaveFileWatch({ check: async () => answer, isActive: () => active, onReload, onRewrite });

        await watch.checkNow();
        expect(onReload).toHaveBeenCalledWith(saveData, 1);

        answer = { status: 'rewrite' };
        await watch.checkNow();
        expect(onRewrite).toHaveBeenCalledTimes(1);

        active = false;
        await watch.checkNow();
        expect(onRewrite).toHaveBeenCalledTimes(1);
    });

    it('never runs two checks at once, and a failing check is no change', async () => {
        const check = vi.fn(async () => ({ status: 'unchanged' }));
        const watch = createSaveFileWatch({ check, isActive: () => true, onReload: vi.fn(), onRewrite: vi.fn() });
        await Promise.all([watch.checkNow(), watch.checkNow()]);
        expect(check).toHaveBeenCalledTimes(1);

        const failing = createSaveFileWatch({
            check: async () => {
                throw new Error('main went away');
            },
            isActive: () => true,
            onReload: vi.fn(),
            onRewrite: vi.fn()
        });
        await expect(failing.checkNow()).resolves.toEqual({ kind: 'none' });
    });

    it('checks on the clock, after a long suspend, on focus and when the page is shown again', () => {
        vi.useFakeTimers();
        const checkNow = vi.fn();
        const stop = startSaveFileWatch(checkNow);

        vi.advanceTimersByTime(SAVE_FILE_CHECK_INTERVAL_MS);
        expect(checkNow).toHaveBeenCalledTimes(1);

        // A Deck asleep for an hour: the timer fires again on waking.
        vi.advanceTimersByTime(60 * 60 * 1000);
        expect(checkNow.mock.calls.length).toBeGreaterThan(1);

        checkNow.mockClear();
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
        expect(checkNow).toHaveBeenCalledTimes(document.visibilityState === 'visible' ? 2 : 1);

        stop();
        checkNow.mockClear();
        vi.advanceTimersByTime(SAVE_FILE_CHECK_INTERVAL_MS * 3);
        window.dispatchEvent(new Event('focus'));
        expect(checkNow).not.toHaveBeenCalled();
    });
});
