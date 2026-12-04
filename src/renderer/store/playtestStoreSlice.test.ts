import { describe, expect, it } from 'vitest';
import { createDefaultSaveData } from '../../shared/save-data';
import { withPlaytestModeOn } from './playtestAnswerHooks';
import { playtestRunEndAskAfterLeaving } from './playtestStoreSlice';

/** The self-guided playtest's R8 and ST-8 questions wait for the player to leave the results screen (ST-8). */
describe('playtestRunEndAskAfterLeaving', () => {
    const ended = { endedAtMs: 1_000, relicIds: ['tallow_candle' as const] };
    const on = withPlaytestModeOn(createDefaultSaveData(), 500);

    it('does nothing when no counted run has just ended', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: null })).toBeNull();
    });

    it('asks about the run that just ended while the playtest is on', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: ended })).toEqual({ playtestLastRunEnd: null, playtestRunEndAsk: ended });
    });

    it('lets the run go unasked when the playtest is off or the run held no relic', () => {
        expect(playtestRunEndAskAfterLeaving({ saveData: createDefaultSaveData(), playtestLastRunEnd: ended })).toEqual({
            playtestLastRunEnd: null,
            playtestRunEndAsk: null
        });
        expect(playtestRunEndAskAfterLeaving({ saveData: on, playtestLastRunEnd: { endedAtMs: 1_000, relicIds: [] } })).toEqual({
            playtestLastRunEnd: null,
            playtestRunEndAsk: null
        });
    });
});
