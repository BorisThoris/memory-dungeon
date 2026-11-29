import { describe, expect, it } from 'vitest';
import { CURIO_RELIC_IDS, RELIC_IDS, relicText, STREAK_RELICS } from './run-relic-rules';
import { RELIC_DESIGN, relicDesign, relicsDecide, RELICS_DECIDE_FROM } from './relic-design-rules';
import { RELIC_REWORK_FROM } from './relic-rework-rules';
import { RELIC_STREAK_FROM } from './relic-streak-rules';
import { RELIC_POOL_FROM, RELIC_POOL_IDS, RELIC_POOL_READY, RELIC_POOL_REWORKS } from './relic-pool-rules';
import type { RelicId } from './contracts';

/** The least a gamble may pay for each unit it can take (R10: most players refuse below 3:1 to 4:1). */
const RELIC_GAMBLE_MIN_WIN_PER_LOSS = 3;

/** The relics only the rules-112 shelf sells (`relic-streak-rules.ts`): the rules-109 and -110 tables never list them. */
const STREAK_RELIC_IDS: readonly RelicId[] = STREAK_RELICS.map((relic) => relic.id);
/** The relic pool's new relics (`relic-pool-rules.ts`, rules 114): no table before rules 114 lists them. */
const POOL_IDS: readonly RelicId[] = RELIC_POOL_IDS;
const sold: RelicId[] = RELIC_IDS.filter((id) => !CURIO_RELIC_IDS.includes(id) && !STREAK_RELIC_IDS.includes(id) && !POOL_IDS.includes(id));
const soldAt112: RelicId[] = RELIC_IDS.filter((id) => !CURIO_RELIC_IDS.includes(id) && !POOL_IDS.includes(id));
const soldAt114: RelicId[] = RELIC_IDS.filter((id) => !CURIO_RELIC_IDS.includes(id));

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

    it('names what every relic that can cost the player takes, and prices any gamble at 3:1 on a streak (R10)', () => {
        const all = sold.filter((id) => RELIC_DESIGN[id] != null);
        const costs = all.filter((id) => /fewer|costs? (a|one) life|lose/i.test(relicText(id, { runRulesVersion: RELICS_DECIDE_FROM }).body));
        expect(costs.filter((id) => RELIC_DESIGN[id]?.downside == null)).toEqual([]);
        for (const id of all.filter((id) => RELIC_DESIGN[id]?.downside === 'gamble')) {
            expect(RELIC_DESIGN[id]?.gamble?.winPerLoss ?? 0, id).toBeGreaterThanOrEqual(RELIC_GAMBLE_MIN_WIN_PER_LOSS);
            expect(RELIC_DESIGN[id]?.gamble?.offeredOnStreak, id).toBe(true);
        }
    });

    it('never names a fixed number of lives, since the cap grows with the floor (R15)', () => {
        const fixed = RELIC_IDS.filter((id) => /\b(two|three|four|five|six|seven|\d+) lives\b/i.test(relicText(id, { runRulesVersion: RELICS_DECIDE_FROM }).body));
        expect(fixed).toEqual([]);
    });

    it('starts at rules 109', () => {
        expect(relicsDecide({ runRulesVersion: RELICS_DECIDE_FROM - 1 })).toBe(false);
        expect(relicsDecide({ runRulesVersion: RELICS_DECIDE_FROM })).toBe(true);
    });
});

describe('the relic rework (rules 110)', () => {
    const at110 = { runRulesVersion: RELIC_REWORK_FROM };
    const design = (id: RelicId) => relicDesign(id, RELIC_REWORK_FROM);

    it('says every relic that is not a build-around piece in one clause (R4)', () => {
        const long = sold.filter((id) => !design(id)?.buildAround).filter((id) => (relicText(id, at110).body.match(/\./g) ?? []).length > 1);
        expect(long).toEqual([]);
    });

    it('declares a downside for every relic whose words name a cost, and none for the Glass Crown, which no longer takes a life (R10)', () => {
        const all = RELIC_IDS.filter((id) => design(id) != null);
        const costs = all.filter((id) => /fewer|costs? (a|one) life|lose/i.test(relicText(id, at110).body));
        expect(costs.filter((id) => design(id)?.downside == null)).toEqual([]);
        expect(design('glass_crown')?.downside).toBeUndefined();
        expect(relicText('glass_crown', at110).body).not.toMatch(/fewer/i);
        // Rules 109 still say what the Crown charged there.
        expect(relicDesign('glass_crown', RELICS_DECIDE_FROM)?.downside).toBe('trade');
    });

    it('never names a fixed number of lives (R15)', () => {
        expect(RELIC_IDS.filter((id) => /(two|three|four|five|six|seven|\d+) lives/i.test(relicText(id, at110).body))).toEqual([]);
    });

    it('rewords only the relics it reworks, and leaves the rules-109 words alone', () => {
        const changed = sold.filter((id) => relicText(id, at110).body !== relicText(id, { runRulesVersion: RELICS_DECIDE_FROM }).body);
        expect(changed.sort()).toEqual(['frenzy_dial', 'glass_crown', 'long_look', 'moss_heart', 'tallow_candle']);
        expect(relicText('long_look', { runRulesVersion: RELICS_DECIDE_FROM }).body).toBe(relicText('long_look', {}).body);
    });
});

describe('relics on a streak (rules 112)', () => {
    const at112 = { runRulesVersion: RELIC_STREAK_FROM };
    const design = (id: RelicId) => relicDesign(id, RELIC_STREAK_FROM);

    it('describes every relic the shelf sells, the Gambler’s Purse with it', () => {
        expect(soldAt112.filter((id) => design(id) == null)).toEqual([]);
        expect(STREAK_RELIC_IDS).toEqual(['gamblers_purse']);
    });

    it('keeps score relics under a fifth, chance under a fifth, and most of the pool on what ends runs (R1-R3)', () => {
        expect(soldAt112.filter((id) => design(id)?.actsOn === 'score').length / soldAt112.length).toBeLessThan(0.2);
        expect(soldAt112.filter((id) => design(id)?.chance).length / soldAt112.length).toBeLessThan(0.2);
        expect(soldAt112.filter((id) => ['lives', 'mistakes', 'knowledge'].includes(design(id)!.actsOn)).length / soldAt112.length).toBeGreaterThan(0.5);
    });

    it('says every relic that is not a build-around piece in one clause (R4)', () => {
        expect(soldAt112.filter((id) => !design(id)?.buildAround).filter((id) => (relicText(id, at112).body.match(/\./g) ?? []).length > 1)).toEqual([]);
    });

    it('has one gamble, priced at 3:1 or better and offered on a streak, and names its cost (R10)', () => {
        const gambles = soldAt112.filter((id) => design(id)?.downside === 'gamble');
        expect(gambles).toEqual(['gamblers_purse']);
        expect(design('gamblers_purse')?.gamble?.winPerLoss ?? 0).toBeGreaterThanOrEqual(RELIC_GAMBLE_MIN_WIN_PER_LOSS);
        expect(design('gamblers_purse')?.gamble?.offeredOnStreak).toBe(true);
        expect(design('gamblers_purse')?.chance).toBe(false);
        const costs = soldAt112.filter((id) => /fewer|costs? (a|one) life|lose/i.test(relicText(id, at112).body));
        expect(costs.filter((id) => design(id)?.downside == null)).toEqual([]);
    });

    it('never names a fixed number of lives under the cap (R15)', () => {
        expect(RELIC_IDS.filter((id) => /(two|three|four|five|six|seven|\d+) lives/i.test(relicText(id, at112).body))).toEqual([]);
    });

    it('rewords only the Tide Heart, the Frenzy Dial and the Tallow Candle, and leaves the rules-111 words alone', () => {
        const changed = sold.filter((id) => relicText(id, at112).body !== relicText(id, { runRulesVersion: RELIC_STREAK_FROM - 1 }).body);
        expect(changed.sort()).toEqual(['frenzy_dial', 'tallow_candle', 'tide_heart']);
        expect(design('tide_heart')?.actsOn).toBe('mistakes');
    });
});

describe('the relic pool (rules 114)', () => {
    const at114 = { runRulesVersion: RELIC_POOL_FROM };
    const design = (id: RelicId) => relicDesign(id, RELIC_POOL_FROM);

    it('describes every relic, the pool with it', () => {
        expect(soldAt114.filter((id) => design(id) == null)).toEqual([]);
    });

    it('keeps score relics under a fifth, chance under a fifth, and most of the pool on what ends runs (R1-R3)', () => {
        expect(soldAt114.filter((id) => design(id)?.actsOn === 'score').length / soldAt114.length).toBeLessThan(0.2);
        expect(soldAt114.filter((id) => design(id)?.chance).length / soldAt114.length).toBeLessThan(0.2);
        expect(soldAt114.filter((id) => ['lives', 'mistakes', 'knowledge'].includes(design(id)!.actsOn)).length / soldAt114.length).toBeGreaterThan(0.5);
    });

    it('says every relic in one clause (R4), names no fixed number of lives (R15), and prices every gamble at 3:1 on a streak (R10)', () => {
        expect(soldAt114.filter((id) => !design(id)?.buildAround).filter((id) => (relicText(id, at114).body.match(/\./g) ?? []).length > 1)).toEqual([]);
        expect(RELIC_IDS.filter((id) => /(two|three|four|five|six|seven|\d+) lives/i.test(relicText(id, at114).body))).toEqual([]);
        for (const id of soldAt114.filter((id) => design(id)?.downside === 'gamble')) {
            expect(design(id)?.gamble?.winPerLoss ?? 0, id).toBeGreaterThanOrEqual(RELIC_GAMBLE_MIN_WIN_PER_LOSS);
            expect(design(id)?.gamble?.offeredOnStreak, id).toBe(true);
        }
        const costs = soldAt114.filter((id) => /fewer|costs? (a|one) life|lose/i.test(relicText(id, at114).body));
        expect(costs.filter((id) => design(id)?.downside == null)).toEqual([]);
    });

    it('rewords no relic of the older pool but a rework that is ready', () => {
        const reworded = soldAt112.filter((id) => relicText(id, at114).body !== relicText(id, { runRulesVersion: RELIC_POOL_FROM - 1 }).body);
        expect(reworded.sort()).toEqual(RELIC_POOL_REWORKS.filter((id) => RELIC_POOL_READY.has(id)).sort());
    });
});
