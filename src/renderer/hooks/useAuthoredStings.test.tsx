import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const played = vi.hoisted(() => [] as string[]);
vi.mock('../audio/gameSfx', () => ({
    playStoreOpenSfx: () => played.push('store') > 0,
    playBossIntroSfx: () => played.push('boss') > 0
}));

const { useAuthoredStings } = await import('./useAuthoredStings');
const { isActBossLevel } = await import('../../shared/floor-mutator-schedule');
const { GAME_RULES_VERSION } = await import('../../shared/contracts');

const bossLevel = Array.from({ length: 80 }, (_, index) => index + 1).find((level) => isActBossLevel(level, GAME_RULES_VERSION))!;
type Props = Parameters<typeof useAuthoredStings>[0];
const base: Props = { storeOpen: false, level: bossLevel - 1, rulesVersion: GAME_RULES_VERSION, playing: true, sfxGain: 1 };

describe('the store and boss stings', () => {
    afterEach(() => {
        played.length = 0;
    });

    it('sting once when the store stop opens, and again only after it closed', () => {
        const { rerender } = renderHook((props: Props) => useAuthoredStings(props), { initialProps: base });
        rerender({ ...base, storeOpen: true });
        rerender({ ...base, storeOpen: true, sfxGain: 0.5 });
        rerender({ ...base, storeOpen: false });
        rerender({ ...base, storeOpen: true });
        expect(played).toEqual(['store', 'store']);
    });

    it('sting when an act boss floor is dealt, not on a restore onto one or on an ordinary floor', () => {
        renderHook((props: Props) => useAuthoredStings(props), { initialProps: { ...base, level: bossLevel } });
        expect(played).toEqual([]);
        const { rerender } = renderHook((props: Props) => useAuthoredStings(props), { initialProps: { ...base, level: bossLevel - 2 } });
        rerender({ ...base, level: bossLevel - 1 });
        expect(played).toEqual([]);
        rerender({ ...base, level: bossLevel });
        rerender({ ...base, level: bossLevel });
        expect(played).toEqual(['boss']);
    });
});
