import { describe, expect, it } from 'vitest';
import { countRelicUse, lastRelicTriggerSeq, recordRelicTrigger, RELIC_TRIGGER_LOG_MAX, relicTriggersSince, relicUsesThisFloor } from './relic-trigger-log';

describe('relic trigger log', () => {
    it('numbers triggers in order and keeps the floor', () => {
        const a = recordRelicTrigger({ board: { level: 4 } } as Parameters<typeof recordRelicTrigger>[0], { id: 'deep_pockets', effect: 'life', amount: 1 });
        const b = recordRelicTrigger(a, { id: 'tallow_candle', effect: 'light', amount: 3, tileIds: ['x', 'y', 'z'] });
        expect(b.relicTriggers!.map((entry) => [entry.seq, entry.floor, entry.id])).toEqual([
            [1, 4, 'deep_pockets'],
            [2, 4, 'tallow_candle']
        ]);
        expect(lastRelicTriggerSeq(b)).toBe(2);
        expect(relicTriggersSince(b, 1).map((entry) => entry.id)).toEqual(['tallow_candle']);
    });

    it('keeps only the newest triggers, still numbered from the run', () => {
        let run = {};
        for (let i = 0; i < RELIC_TRIGGER_LOG_MAX + 5; i += 1) run = recordRelicTrigger(run, { id: 'long_look', effect: 'time', amount: 1 });
        const log = (run as { relicTriggers: { seq: number }[] }).relicTriggers;
        expect(log).toHaveLength(RELIC_TRIGGER_LOG_MAX);
        expect(log[log.length - 1]!.seq).toBe(RELIC_TRIGGER_LOG_MAX + 5);
    });

    it('counts a relic’s uses on the floor', () => {
        const run = countRelicUse(countRelicUse({}, 'deep_pockets'), 'deep_pockets');
        expect(relicUsesThisFloor(run, 'deep_pockets')).toBe(2);
        expect(relicUsesThisFloor(run, 'long_look')).toBe(0);
    });
});
