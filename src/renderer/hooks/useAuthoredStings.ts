import { useEffect, useRef } from 'react';
import { isActBossLevel } from '../../shared/floor-mutator-schedule';
import { playBossIntroSfx, playStoreOpenSfx } from '../audio/gameSfx';
import { useLatestRef } from './useLatestRef';

/**
 * Two stings the game did not have (authored cues, 2026-12-16; whether they play is the owner's call, so
 * this hook is their one call site and removing its line in `GameScreen` silences both):
 * - the store stop opening, once each time it opens;
 * - an act boss's floor dealt, once per boss floor, never on a restore of that floor.
 */
export const useAuthoredStings = ({
    storeOpen,
    level,
    rulesVersion,
    playing,
    sfxGain
}: {
    storeOpen: boolean;
    level: number | null;
    rulesVersion: number | undefined;
    playing: boolean;
    sfxGain: number;
}): void => {
    const gain = useLatestRef(sfxGain);
    const wasOpen = useRef(storeOpen);
    useEffect(() => {
        if (storeOpen && !wasOpen.current) playStoreOpenSfx(gain.current);
        wasOpen.current = storeOpen;
    }, [storeOpen, gain]);

    // The first level seen counts as heard: a run restored onto a boss floor does not sting again.
    const lastLevel = useRef(level);
    useEffect(() => {
        if (level == null || level === lastLevel.current) return;
        lastLevel.current = level;
        if (playing && isActBossLevel(level, rulesVersion)) playBossIntroSfx(gain.current);
    }, [level, rulesVersion, playing, gain]);
};
