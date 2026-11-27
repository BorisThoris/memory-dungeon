import { describe, expect, it } from 'vitest';
import { CURIO_RELIC_IDS, RELIC_IDS, relicText } from './run-relic-rules';
import { RELIC_DESIGN, relicsDecide, RELICS_DECIDE_FROM } from './relic-design-rules';
import type { RelicId } from './contracts';

const sold: RelicId[] = RELIC_IDS.filter((id) => !CURIO_RELIC_IDS.includes(id));

describe('relics that decide the run (rules 109)', () => {
    it('describes every relic the shelf sells', () => {
        expect(sold.filter((id) => RELIC_DESIGN[id] == null)).toEqual([]);
    });

    it('keeps pure score relics under a fifth of the pool (R2)', () => {
        const score = sold.filter((id) => RELIC_DESIGN[id]?.actsOn === 'score');
        expect(score.length / sold.length).toBeLessThan(0.2);
    });

    it('keeps chance-based triggers under a fifth of the pool (R3)', () => {
        const chance = sold.filter((id) => RELIC_DESIGN[id]?.chance);
        expect(chance.length / sold.length).toBeLessThan(0.2);
    });

    it('has most of the pool act on what ends runs (R1)', () => {
        const decides = sold.filter((id) => ['lives', 'mistakes', 'knowledge'].includes(RELIC_DESIGN[id]!.actsOn));
        expect(decides.length / sold.length).toBeGreaterThan(0.5);
    });

    it('says every relic that is not a build-around piece in one clause on rules 109 (R4)', () => {
        const long = sold
            .filter((id) => !RELIC_DESIGN[id]?.buildAround)
            .filter((id) => (relicText(id, { runRulesVersion: RELICS_DECIDE_FROM }).body.match(/\./g) ?? []).length > 1);
        expect(long).toEqual([]);
    });

    it('starts at rules 109', () => {
        expect(relicsDecide({ runRulesVersion: RELICS_DECIDE_FROM - 1 })).toBe(false);
        expect(relicsDecide({ runRulesVersion: RELICS_DECIDE_FROM })).toBe(true);
    });
});
