import { describe, expect, it } from 'vitest';
import type { BoardState, RelicId, RunState } from '../../shared/contracts';
import { recordRelicTrigger } from '../../shared/relic-trigger-log';
import { relicDefinition } from '../../shared/run-relic-rules';
import { itemEffectRecipe, relicTriggerItemEffect } from '../components/itemEffects';
import {
    mergeRelicTriggerChips,
    RELIC_TRIGGER_FEEDBACK_MAX,
    relicTriggerBeat,
    relicTriggerFeedback
} from './relicTriggerFeedbackModel';

type Run = Partial<Pick<RunState, 'relicTriggers' | 'board'>>;

const board = (ids: string[], removed: string[] = []): BoardState =>
    ({
        level: 4,
        columns: 4,
        rows: 2,
        flippedTileIds: [],
        tiles: ids.map((id) => ({ id, pairKey: id.slice(0, 1), state: removed.includes(id) ? 'removed' : 'hidden' }))
    }) as unknown as BoardState;

const withTriggers = (run: Run, ...triggers: Parameters<typeof recordRelicTrigger>[1][]): Run =>
    triggers.reduce((acc, trigger) => recordRelicTrigger(acc, trigger), run);

describe('relic trigger feedback (R5-R6)', () => {
    it('labels each effect, names the relic and badges the amount', () => {
        const run = withTriggers(
            { board: board(['a1', 'a2', 'b1', 'b2']) },
            { id: 'moss_heart', effect: 'life', amount: 1 },
            { id: 'tide_heart', effect: 'free_miss', amount: 1 },
            { id: 'tallow_candle', effect: 'light', amount: 3, tileIds: ['a1', 'b1', 'b2'] }
        );
        const { items, nextSeq } = relicTriggerFeedback(run, 0);
        expect(nextSeq).toBe(3);
        expect(items.map((item) => [item.relicTitle, item.label, item.badge])).toEqual([
            [relicDefinition('moss_heart').title, 'Life back', '+1'],
            [relicDefinition('tide_heart').title, 'Miss forgiven', null],
            [relicDefinition('tallow_candle').title, 'Cards lit', '3']
        ]);
        expect(items[2]!.tileIds).toEqual(['a1', 'b1', 'b2']);
    });

    it('labels every effect kind with words and a gold amount with a plus', () => {
        const run = withTriggers(
            {},
            { id: 'long_look', effect: 'reveal', amount: 2 },
            { id: 'deep_pockets', effect: 'cap', amount: 1 },
            { id: 'long_look', effect: 'time', amount: 2 },
            { id: 'interest_coin', effect: 'gold', amount: 12 },
            { id: 'glass_crown', effect: 'score', amount: 1500 }
        );
        const items = relicTriggerFeedback(run, 0).items;
        // Only the newest RELIC_TRIGGER_FEEDBACK_MAX come through.
        expect(items).toHaveLength(RELIC_TRIGGER_FEEDBACK_MAX);
        expect(items.map((item) => item.label)).toEqual(['Longer look', 'Gold', 'Score']);
        expect(items[1]!.badge).toBe('+12');
        const all = relicTriggerFeedback(run, 0);
        expect(all.nextSeq).toBe(5);
        expect(relicTriggerFeedback(run, 1).items.map((item) => item.label)).toEqual(['Longer look', 'Gold', 'Score']);
        expect(relicTriggerFeedback(withTriggers({}, { id: 'long_look', effect: 'reveal', amount: 2 }, { id: 'deep_pockets', effect: 'cap', amount: 1 }), 0).items.map((item) => item.label)).toEqual(['Cards shown', 'Extra life spent']);
    });

    it('sizes the beat by what happened: survival is big, knowledge medium, a little gold small', () => {
        expect(relicTriggerBeat('life', 1)).toBe('big');
        expect(relicTriggerBeat('free_miss', 1)).toBe('big');
        expect(relicTriggerBeat('reveal', 3)).toBe('medium');
        expect(relicTriggerBeat('reveal', 1)).toBe('small');
        expect(relicTriggerBeat('light', 6)).toBe('big');
        expect(relicTriggerBeat('cap', 1)).toBe('medium');
        expect(relicTriggerBeat('gold', 1)).toBe('small');
        expect(relicTriggerBeat('gold', 12)).toBe('medium');
        expect(relicTriggerBeat('gold', 40)).toBe('big');
        expect(relicTriggerBeat('score', 50)).toBe('small');
        // Rules 114: a link more is small; a combo kept through a miss is big, and says the links it stands at.
        expect(relicTriggerBeat('links', 1)).toBe('small');
        expect(relicTriggerBeat('combo', 4)).toBe('big');
        expect(relicTriggerFeedback(withTriggers({}, { id: 'conduit_lens', effect: 'links', amount: 1 }, { id: 'echo_drum', effect: 'combo', amount: 4 }), 0).items.map((item) => [item.label, item.badge])).toEqual([['Combo links', '+1'], ['Combo kept', '4']]);
        // A big beat stays up longer than a small one.
        const run = withTriggers({}, { id: 'moss_heart', effect: 'life', amount: 1 }, { id: 'interest_coin', effect: 'gold', amount: 1 });
        const [life, gold] = relicTriggerFeedback(run, 0).items;
        expect(life!.holdMs).toBeGreaterThan(gold!.holdMs);
    });

    it('shows each trigger once, by seq', () => {
        let run = withTriggers({}, { id: 'moss_heart', effect: 'life', amount: 1 });
        const first = relicTriggerFeedback(run, 0);
        expect(first.items).toHaveLength(1);
        expect(relicTriggerFeedback(run, first.nextSeq).items).toEqual([]);
        run = withTriggers(run, { id: 'interest_coin', effect: 'gold', amount: 3 });
        const second = relicTriggerFeedback(run, first.nextSeq);
        expect(second.items.map((item) => item.seq)).toEqual([2]);
        expect(relicTriggerFeedback(run, second.nextSeq).items).toEqual([]);
    });

    it('replays nothing from a replaced log (a new run or a restore) and picks up from its newest entry', () => {
        const run = withTriggers({}, { id: 'moss_heart', effect: 'life', amount: 1 });
        const result = relicTriggerFeedback(run, 9);
        expect(result.items).toEqual([]);
        expect(result.nextSeq).toBe(1);
        expect(relicTriggerFeedback({}, 0)).toEqual({ items: [], nextSeq: 0 });
    });

    it('tolerates a relic id it does not know and an amount that is not a number', () => {
        const run = withTriggers({}, { id: 'not_a_relic' as RelicId, effect: 'gold', amount: Number.NaN });
        const [item] = relicTriggerFeedback(run, 0).items;
        expect(item!.relicTitle).toBe('Relic');
        expect(item!.badge).toBeNull();
        expect(item!.beat).toBe('small');
    });

    it('keeps only the cards still on the board', () => {
        const run = withTriggers({ board: board(['a1', 'a2', 'b1', 'b2'], ['a2']) }, { id: 'long_look', effect: 'reveal', amount: 3, tileIds: ['a1', 'a2', 'zz'] });
        expect(relicTriggerFeedback(run, 0).items[0]!.tileIds).toEqual(['a1']);
    });

    it('keeps the newest chips when more arrive than fit', () => {
        const chip = (seq: number) => ({ seq });
        expect(mergeRelicTriggerChips([chip(1), chip(2)], [chip(3), chip(4)]).map((entry) => entry.seq)).toEqual([2, 3, 4]);
    });

    it('rings the cards on the board in proportion, never shakes, and draws nothing on a card being read', () => {
        const run = withTriggers(
            { board: board(['a1', 'a2', 'b1', 'b2']) },
            { id: 'moss_heart', effect: 'life', amount: 1, tileIds: ['a1'] },
            { id: 'interest_coin', effect: 'gold', amount: 1, tileIds: ['b1'] },
            { id: 'tallow_candle', effect: 'light', amount: 2, tileIds: ['a2', 'b2'] }
        );
        const [life, gold, light] = relicTriggerFeedback(run, 0).items;
        const [cap] = relicTriggerFeedback(withTriggers({}, { id: 'deep_pockets', effect: 'cap', amount: 1 }), 0).items;
        expect(relicTriggerItemEffect(cap!, 7)).toBeNull();
        const anchors = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }];
        const recipe = (item: typeof life) => itemEffectRecipe({ effect: relicTriggerItemEffect(item!, 7)!, anchors: anchors.slice(0, item!.tileIds.length), time: 0, quality: 'high', reduceMotion: false });
        const big = recipe(life);
        const small = recipe(gold);
        expect(big.bursts.length).toBeGreaterThan(small.bursts.length);
        const maxEnergy = (bursts: { energy?: number }[]) => Math.max(...bursts.map((burst) => burst.energy ?? 0));
        expect(maxEnergy(big.bursts)).toBeGreaterThan(maxEnergy(small.bursts));
        // Lit cards are face up: rings on the table only, no motes over their faces.
        expect(recipe(light).bursts.every((burst) => burst.kind === 'ripple')).toBe(true);
        expect(relicTriggerItemEffect(life!, 7)!.key).toBe('relic:7:1');
    });
});
