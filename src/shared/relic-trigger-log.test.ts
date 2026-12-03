import { describe, expect, it } from 'vitest';
import { countRelicUse, lastRelicTriggerSeq, recordRelicTrigger, RELIC_TRIGGER_LOG_MAX, RELIC_TRIGGER_TOTALS_MAX, relicTriggersSince, relicUsesThisFloor } from './relic-trigger-log';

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

    it('counts every trigger of the run by floor and relic, past the feed’s twelve (the playtest report reads it)', () => {
        let run: Parameters<typeof recordRelicTrigger>[0] = { board: { level: 1 } } as Parameters<typeof recordRelicTrigger>[0];
        for (let i = 0; i < RELIC_TRIGGER_LOG_MAX + 3; i += 1) run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: 2 });
        run = recordRelicTrigger(run, { id: 'second_wind', effect: 'free_miss', amount: 1 });
        run = recordRelicTrigger({ ...run, board: { level: 2 } } as typeof run, { id: 'tallow_candle', effect: 'light', amount: 1 });
        expect(run.relicTriggers).toHaveLength(RELIC_TRIGGER_LOG_MAX);
        expect(run.relicTriggerTotals).toEqual([
            { floor: 1, id: 'tallow_candle', times: RELIC_TRIGGER_LOG_MAX + 3, amount: 2 * (RELIC_TRIGGER_LOG_MAX + 3) },
            { floor: 1, id: 'second_wind', times: 1, amount: 1 },
            { floor: 2, id: 'tallow_candle', times: 1, amount: 1 }
        ]);
    });

    it('keeps the totals bounded, the oldest rows falling off', () => {
        let run: Parameters<typeof recordRelicTrigger>[0] = {};
        for (let floor = 1; floor <= RELIC_TRIGGER_TOTALS_MAX + 10; floor += 1) run = recordRelicTrigger(run, { id: 'long_look', effect: 'reveal', amount: 1, floor });
        expect(run.relicTriggerTotals).toHaveLength(RELIC_TRIGGER_TOTALS_MAX);
        expect(run.relicTriggerTotals![0]!.floor).toBe(11);
    });

    it('counts a relic’s uses on the floor', () => {
        const run = countRelicUse(countRelicUse({}, 'deep_pockets'), 'deep_pockets');
        expect(relicUsesThisFloor(run, 'deep_pockets')).toBe(2);
        expect(relicUsesThisFloor(run, 'long_look')).toBe(0);
    });
});
