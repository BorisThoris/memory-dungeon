import { describe, expect, it } from 'vitest';
import { formatRunTrendValue, PROFILE_LEDGER_COPY, RUN_TRENDS_COPY } from './runHistory';

/** Every string the trends panel can print, filled with sample numbers. */
const trendStrings = (): string[] => [
    RUN_TRENDS_COPY.label,
    RUN_TRENDS_COPY.empty,
    ...Object.values(RUN_TRENDS_COPY.title),
    ...Object.values(RUN_TRENDS_COPY.hint),
    RUN_TRENDS_COPY.stats('12', '9.4', '18'),
    RUN_TRENDS_COPY.comparison(10, '11.2', '8.1'),
    RUN_TRENDS_COPY.noComparison,
    RUN_TRENDS_COPY.notRecorded,
    RUN_TRENDS_COPY.runs(1),
    RUN_TRENDS_COPY.runs(20),
    RUN_TRENDS_COPY.practiceExcluded(2),
    RUN_TRENDS_COPY.chartAriaLabel('Score', '1, 2'),
    RUN_TRENDS_COPY.notRecordedValue,
    PROFILE_LEDGER_COPY.tab.trends
];

describe('RUN_TRENDS_COPY', () => {
    it('describes the runs only: no claim about memory, the mind or getting better (SR-E4)', () => {
        for (const text of trendStrings()) {
            expect(text).not.toMatch(/memor|cogni|brain|mind|train|improv|sharper|better|worse|progress/iu);
        }
    });

    it('prints a rate as a percentage and an average to one decimal', () => {
        expect(formatRunTrendValue('matchRate', 0.756)).toBe('76%');
        expect(formatRunTrendValue('floor', 9.44)).toBe('9.4');
        expect(formatRunTrendValue('floor', 12)).toBe('12');
        expect(formatRunTrendValue('score', 12345.67)).toBe('12,346');
    });
});
