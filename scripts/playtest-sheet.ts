/**
 * The facilitator's score sheet as a file (ST-8, `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`): one
 * `<player>.sheet.json` per tester beside that tester's pasted `<player>.report.txt`, so
 * `yarn playtest:tally <folder>` can total every bar instead of a person adding up paper.
 *
 * Relics are named by id (`tallow_candle`) or by the name the shelf shows ("Tallow Candle"); the tally
 * reads either. Everything the save already knows (triggers, runs started again, floors reached) comes
 * from the report, never from this sheet.
 */
export type PredictionScore = 'right' | 'half' | 'wrong';

export interface PlaytestSheet {
    player: string;
    /** "none" | "some" | "lots": the kit wants at least half the players to play roguelites. */
    roguelite?: 'none' | 'some' | 'lots';
    build?: 'web' | 'desktop';
    /** R4: before buying, per relic on the shelf: "what do you think this does in play? When would you see it work?" */
    r4?: { stop: number; relic: string; said?: string; score: PredictionScore }[];
    /**
     * R6: after a floor clear, "Did any of your relics do something on that floor? Which, and what?" `named` is every
     * relic the player named or described; an empty list is "nothing". Run numbers are the report's ("Run 2").
     */
    r6?: { run: number; floor: number; said?: string; named: string[] }[];
    /** R8: after the session, per relic held, 1 to 5. */
    r8?: { relic: string; fun: number; power: number }[];
    /** ST-8: "Which relic did you build around, and why?" `relic` null when the player names none. */
    st8?: { relic: string | null; why?: string; decisionChanged?: string };
    /** Optional PENS subscale means (1-7). */
    pens?: { competence?: number; autonomy?: number; relatedness?: number };
    notes?: string;
}

export const PLAYTEST_SHEET_TEMPLATE: PlaytestSheet = {
    player: 'P01',
    roguelite: 'some',
    build: 'web',
    r4: [{ stop: 1, relic: 'tallow_candle', said: 'lights cards after a match', score: 'half' }],
    r6: [{ run: 1, floor: 3, said: 'the candle showed two cards', named: ['tallow_candle'] }],
    r8: [{ relic: 'tallow_candle', fun: 4, power: 3 }],
    st8: { relic: 'tallow_candle', why: 'it let me take risks on big floors', decisionChanged: 'bought peeks instead of misses' }
};
