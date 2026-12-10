import { describe, expect, it } from 'vitest';

import type { RelicId } from './contracts';
import {
    arrivalOutcome,
    bossLevels,
    controlLevels,
    differenceOfDifferences,
    flagCounter,
    relicContrasts,
    relicStrata,
    stratifiedRiskDifference,
    type BossCounterRun,
    type RelicContrast,
    type RiskDifference
} from '../../scripts/soak-boss-counters';

/*
 * The pure parts of the boss-counter report (`scripts/soak-boss-counters.ts`, `yarn soak --boss-counters`): how an
 * arrival ended, the stratified death-rate difference and its interval, the control floors, and the flag rule.
 */

const Z = 1.959_964;
const LOUPE = 'jewelers_loupe' as RelicId;
const POCKETS = 'deep_pockets' as RelicId;

const run = (player: string, arrivals: BossCounterRun['arrivals'], lastCleared: number, deathLevel: number | null): BossCounterRun => ({
    base: 1,
    player,
    seedIndex: 0,
    arrivals,
    lastCleared,
    deathLevel,
    violations: 0
});

describe('arrivalOutcome', () => {
    const at = run('p', [{ level: 1, relics: [] }, { level: 2, relics: [] }], 1, null);
    it('is null for a floor the run never opened', () => expect(arrivalOutcome(at, 3)).toBeNull());
    it('is cleared for a floor at or below the deepest cleared', () => expect(arrivalOutcome(at, 1)).toBe('cleared'));
    it('is censored for a floor opened, not cleared and not died on', () => expect(arrivalOutcome(at, 2)).toBe('censored'));
    it('is died for the death floor', () => expect(arrivalOutcome({ ...at, deathLevel: 2 }, 2)).toBe('died'));
});

describe('stratifiedRiskDifference', () => {
    it('is the plain difference with Agresti-Caffo variance in one stratum', () => {
        const result = stratifiedRiskDifference([{ with: { deaths: 3, n: 10 }, without: { deaths: 1, n: 10 } }]);
        const pw = 4 / 12;
        const po = 2 / 12;
        const variance = (pw * (1 - pw)) / 12 + (po * (1 - po)) / 12;
        expect(result.diff).toBeCloseTo(0.2, 12);
        expect(result.variance).toBeCloseTo(variance, 12);
        expect(result.low).toBeCloseTo(0.2 - Z * Math.sqrt(variance), 12);
        expect(result.high).toBeCloseTo(0.2 + Z * Math.sqrt(variance), 12);
    });

    it('gives a stratum missing an arm no weight', () => {
        const one = stratifiedRiskDifference([{ with: { deaths: 3, n: 10 }, without: { deaths: 1, n: 10 } }]);
        const two = stratifiedRiskDifference([
            { with: { deaths: 3, n: 10 }, without: { deaths: 1, n: 10 } },
            { with: { deaths: 5, n: 5 }, without: { deaths: 0, n: 0 } }
        ]);
        expect(two).toEqual(one);
    });

    it('is NaN when no stratum has both arms', () => {
        expect(stratifiedRiskDifference([{ with: { deaths: 0, n: 0 }, without: { deaths: 1, n: 10 } }]).diff).toBeNaN();
        expect(stratifiedRiskDifference([]).diff).toBeNaN();
    });

    it('keeps a positive-width interval when neither arm has a death', () => {
        const result = stratifiedRiskDifference([{ with: { deaths: 0, n: 30 }, without: { deaths: 0, n: 30 } }]);
        expect(result.diff).toBe(0);
        expect(result.high - result.low).toBeGreaterThan(0);
    });

    it('weights strata by n1 n0 / (n1 + n0), so a skill gap between players is not read as the relic', () => {
        // A weak player (dies 90%) rarely holds the relic; a strong one (dies 2%) mostly does. Within each the relic changes nothing.
        const strata = [
            { with: { deaths: 9, n: 10 }, without: { deaths: 45, n: 50 } },
            { with: { deaths: 1, n: 50 }, without: { deaths: 0, n: 10 } }
        ];
        const pooled = 10 / 60 - 45 / 60;
        expect(pooled).toBeLessThan(-0.5);
        const w1 = (10 * 50) / 60;
        const w2 = (50 * 10) / 60;
        const byHand = (w1 * (0.9 - 0.9) + w2 * (1 / 50 - 0)) / (w1 + w2);
        expect(stratifiedRiskDifference(strata).diff).toBeCloseTo(byHand, 12);
        expect(Math.abs(stratifiedRiskDifference(strata).diff)).toBeLessThan(0.02);
    });
});

describe('differenceOfDifferences', () => {
    it('subtracts the differences and adds the variances', () => {
        const boss: RiskDifference = { diff: 0.3, variance: 0.01, low: 0, high: 0 };
        const control: RiskDifference = { diff: 0.1, variance: 0.02, low: 0, high: 0 };
        const result = differenceOfDifferences(boss, control);
        expect(result.diff).toBeCloseTo(0.2, 12);
        expect(result.variance).toBeCloseTo(0.03, 12);
        expect(result.low).toBeCloseTo(0.2 - Z * Math.sqrt(0.03), 12);
    });
});

describe('relicStrata and relicContrasts', () => {
    const runs: BossCounterRun[] = [
        run('a', [{ level: 1, relics: [] }, { level: 2, relics: [LOUPE] }], 1, 2),
        run('a', [{ level: 1, relics: [] }, { level: 2, relics: [] }], 2, null),
        // Censored on floor 2: in neither arm.
        run('a', [{ level: 1, relics: [] }, { level: 2, relics: [LOUPE] }], 1, null),
        run('b', [{ level: 1, relics: [] }, { level: 2, relics: [LOUPE, POCKETS] }], 2, null),
        // Never reached floor 2.
        run('b', [{ level: 1, relics: [POCKETS] }], 0, 1)
    ];

    it('counts uncensored arrivals by player, holding or not', () => {
        expect(relicStrata(runs, ['a', 'b'], LOUPE, [2])).toEqual([
            { with: { deaths: 1, n: 1 }, without: { deaths: 0, n: 1 } },
            { with: { deaths: 0, n: 1 }, without: { deaths: 0, n: 0 } }
        ]);
        expect(relicStrata(runs, ['b'], POCKETS, [1])).toEqual([{ with: { deaths: 1, n: 1 }, without: { deaths: 0, n: 1 } }]);
    });

    it('keeps only relics with both arms at the minimum', () => {
        // Floor 2: the Loupe 2 holders against 1 without; Deep Pockets 1 against 2.
        expect(relicContrasts(runs, ['a', 'b'], 2, 1).map((contrast) => contrast.relic)).toEqual([POCKETS, LOUPE].sort());
        expect(relicContrasts(runs, ['a', 'b'], 2, 2)).toEqual([]);
        const loupe = relicContrasts(runs, ['a', 'b'], 2, 1).find((contrast) => contrast.relic === LOUPE)!;
        expect(loupe.holders).toBe(2);
        expect(loupe.others).toBe(1);
        expect(loupe.holderRate).toBe(0.5);
        expect(loupe.otherRate).toBe(0);
    });
});

describe('flagCounter', () => {
    const interval = (low: number): RiskDifference => ({ diff: low + 0.1, variance: 0.001, low, high: low + 0.2 });
    const contrast = (bossLow: number, excessLow: number): RelicContrast => ({
        relic: LOUPE,
        holders: 30,
        others: 30,
        holderRate: 0.2,
        otherRate: 0.1,
        boss: interval(bossLow),
        control: interval(-0.1),
        excess: interval(excessLow)
    });

    it('flags nothing without every base', () => {
        expect(flagCounter([])).toBeNull();
        expect(flagCounter([contrast(0.05, 0.05), undefined])).toBeNull();
    });
    it('flags nothing when one base reaches zero at the boss', () => expect(flagCounter([contrast(0.05, 0.05), contrast(-0.01, 0.05)])).toBeNull());
    it('flags boss when holders die more there but not more than before it on every base', () => expect(flagCounter([contrast(0.05, 0.05), contrast(0.05, -0.01)])).toBe('boss'));
    it('flags counter when both hold on every base', () => expect(flagCounter([contrast(0.05, 0.05), contrast(0.02, 0.01)])).toBe('counter'));
});

describe('the boss floors', () => {
    it('are the Keeper, the Cartographer and the Warden on rules 120 within 40 floors', () => expect(bossLevels(40, 120)).toEqual([16, 26, 40]));
    it('are controlled by the three floors before', () => expect(controlLevels(16, 120)).toEqual([15, 14, 13]));
});
