import { describe, expect, it } from 'vitest';

import { assembleList, assembleRecord } from './assemble';
import { defineMechanic, mechanicBlockSlot, type MechanicBlock } from './define';
import {
    checkMechanicBlocks,
    renderIndexes,
    renderScaffold,
    SCAFFOLD_MARK,
    syncGraphText,
    toTsLiteral
} from '../../scripts/mechanic-blocks';
import type { GameplayInteractionEdge } from '../shared/gameplay-interaction-graph';

/**
 * Mechanic blocks (`docs/internal-wiki/MECHANIC_BLOCKS.md`): the assembler, the graph sync, the
 * generated indexes, the scaffold, and `mechanics:check` run against the repository itself, so a
 * block out of step with the registries fails the full test run as well as `yarn mechanics:check`.
 */

const shown = (id: string): GameplayInteractionEdge => ({ source: id, target: 'feedback.gameplay_hud', kind: 'displays', label: 'shown' });

const fixture = (id: string, extra: Partial<MechanicBlock> = {}): MechanicBlock =>
    defineMechanic({
        id,
        node: {
            label: 'X',
            kind: 'board',
            role: 'r',
            evidence: ['src/shared/game.ts'],
            reads: [],
            writes: [],
            enables: [],
            blocks: [],
            softlockGuards: [],
            tests: ['src/shared/game.test.ts']
        },
        edges: [shown(id)],
        ledger: { verdict: 'changed', generation: 300, present: ['x'], note: 'A note long enough to be a full sentence for the check.' },
        census: { counters: ['c'] },
        hall: { rooms: ['r'] },
        codex: { none: 'nothing to say in the Codex here' },
        ...extra
    });

const nodeOf = (block: MechanicBlock) => ({ id: block.id, ...block.node });

const graphText = (mechanics: unknown[], edges: GameplayInteractionEdge[]): string =>
    `${JSON.stringify({ version: 1, mechanics, edges, coverage: {} }, null, 4)}\n`;

const hud = { ...nodeOf(fixture('feedback.gameplay_hud')), kind: 'feedback' };

describe('assembleList', () => {
    const one = fixture('board.one');
    const two = fixture('board.two');
    const ids = (block: MechanicBlock) => [block.id];

    it('puts a slotted block where its slot is and appends the rest', () => {
        expect(assembleList('t', ['a', mechanicBlockSlot('board.one'), 'b'], [one, two], ids)).toEqual(['a', 'board.one', 'b', 'board.two']);
    });

    describe('part slots', () => {
        const items = (block: MechanicBlock) => (block.id === 'board.one' ? ['x', 'y', 'z'] : [block.id]);
        const key = (item: string) => item;

        it('puts each part where its slot is and appends the parts no slot names', () => {
            const legacy = ['a', mechanicBlockSlot('board.one', 'y'), 'b', mechanicBlockSlot('board.one', 'x'), 'c'];
            expect(assembleList('t', legacy, [one, two], items, key)).toEqual(['a', 'y', 'b', 'x', 'c', 'z', 'board.two']);
        });

        it('throws on a part the block does not have, a part slotted twice, or a block slotted whole and by parts', () => {
            expect(() => assembleList('t', [mechanicBlockSlot('board.one', 'q')], [one], items, key)).toThrow(/does not have/u);
            expect(() => assembleList('t', [mechanicBlockSlot('board.one', 'x'), mechanicBlockSlot('board.one', 'x')], [one], items, key)).toThrow(/slotted twice/u);
            expect(() => assembleList('t', [mechanicBlockSlot('board.one', 'x'), mechanicBlockSlot('board.one')], [one], items, key)).toThrow(/whole and by parts/u);
            expect(() => assembleList('t', [mechanicBlockSlot('board.one'), mechanicBlockSlot('board.one', 'x')], [one], items, key)).toThrow(/whole and by parts/u);
        });

        it('refuses a part slot in a registry without keys', () => {
            expect(() => assembleList('t', [mechanicBlockSlot('board.one', 'x')], [one], items)).toThrow(/does not take/u);
        });
    });

    it('throws on a slot naming no block', () => {
        expect(() => assembleList('t', ['a', mechanicBlockSlot('board.one')], [], ids)).toThrow(/no block/);
    });

    it('throws on a block slotted twice', () => {
        expect(() => assembleList('t', [mechanicBlockSlot('board.one'), mechanicBlockSlot('board.one')], [one], ids)).toThrow(/slotted twice/);
    });

    it('throws on a slotted block that contributes nothing', () => {
        expect(() => assembleList('t', [mechanicBlockSlot('board.one')], [one], () => [])).toThrow(/puts nothing/);
    });

    it('throws on a block declared twice', () => {
        expect(() => assembleList('t', [], [one, one], ids)).toThrow(/declared twice/);
    });
});

describe('assembleRecord', () => {
    const one = fixture('board.one');
    const two = fixture('board.two');

    it('keeps the key order around a slot and appends the rest', () => {
        const out = assembleRecord('t', { a: 1, 'board.one': mechanicBlockSlot('board.one'), b: 2 }, [one, two], (block) => [block.id, 9] as const);
        expect(Object.keys(out)).toEqual(['a', 'board.one', 'b', 'board.two']);
        expect(out['board.one']).toBe(9);
    });

    it('throws when the slot sits under a different key from the block', () => {
        expect(() => assembleRecord('t', { elsewhere: mechanicBlockSlot('board.one') }, [one], (block) => [block.id, 9] as const)).toThrow(/key is board.one/);
    });

    it('skips blocks that put nothing in this record, and refuses a slot for one', () => {
        expect(assembleRecord('t', { a: 1 }, [one], () => null)).toEqual({ a: 1 });
        expect(() => assembleRecord('t', { 'board.one': mechanicBlockSlot('board.one') }, [one], () => null)).toThrow(/puts nothing/);
    });

    it('throws when an appended block collides with a legacy key', () => {
        expect(() => assembleRecord('t', { 'board.one': 1 }, [one], (block) => [block.id, 9] as const)).toThrow(/already has/);
    });
});

describe('syncGraphText', () => {
    const one = fixture('board.one');
    const two = fixture('board.two');

    it('leaves the JSON byte-identical when the blocks already match it', () => {
        const text = graphText([nodeOf(one), hud, nodeOf(two)], [shown('board.one'), shown('board.two')]);
        const result = syncGraphText(text, [one, two]);
        expect(result.text).toBe(text);
        expect(result.changes).toEqual([]);
        expect(result.problems).toEqual([]);
    });

    it('appends a new block: its node after the others, its edge after the others (a pure addition)', () => {
        const text = graphText([nodeOf(one), hud], [shown('board.one')]);
        const result = syncGraphText(text, [one, two]);
        const data = JSON.parse(result.text);
        expect(data.mechanics.map((node: { id: string }) => node.id)).toEqual(['board.one', 'feedback.gameplay_hud', 'board.two']);
        expect(data.edges.at(-1)).toEqual(shown('board.two'));
        expect(result.changes).toEqual(['added the node board.two', 'added the edge board.two -displays-> feedback.gameplay_hud ("shown")']);
        // Every line of the old file survives, in order; only the closing brace of each array's last item gains a comma.
        const after = result.text.split('\n');
        let at = 0;
        for (const line of text.split('\n')) {
            while (at < after.length && after[at] !== line && after[at] !== `${line},`) at += 1;
            expect(at, `lost: ${line}`).toBeLessThan(after.length);
            at += 1;
        }
    });

    it('updates a changed node where it stands, with its key order', () => {
        const text = graphText([hud, nodeOf(one)], [shown('board.one')]);
        const changed = fixture('board.one', { node: { ...one.node, label: 'Y' } });
        const result = syncGraphText(text, [changed]);
        const data = JSON.parse(result.text);
        expect(data.mechanics[1].label).toBe('Y');
        expect(Object.keys(data.mechanics[1])[0]).toBe('id');
        expect(result.changes).toEqual(['updated the node board.one (label)']);
    });

    it('removes an edge touching a block mechanic that no block declares', () => {
        const stray: GameplayInteractionEdge = { source: 'feedback.gameplay_hud', target: 'board.one', kind: 'modifies', label: 'stray' };
        const result = syncGraphText(graphText([nodeOf(one), hud], [shown('board.one'), stray]), [one]);
        expect(JSON.parse(result.text).edges).toEqual([shown('board.one')]);
        expect(result.changes[0]).toMatch(/^removed the edge feedback.gameplay_hud -modifies-> board.one/);
    });

    it('treats declared edges as a multiset, so a doubled edge stays doubled', () => {
        const doubled = fixture('board.one', { edges: [shown('board.one'), shown('board.one')] });
        const text = graphText([nodeOf(one), hud], [shown('board.one'), shown('board.one')]);
        expect(syncGraphText(text, [doubled]).text).toBe(text);
        expect(JSON.parse(syncGraphText(text, [one]).text).edges).toHaveLength(1);
    });

    it('reports an edge that does not touch the block declaring it, and one two blocks declare', () => {
        const wrong = fixture('board.one', { edges: [shown('board.two')] });
        expect(syncGraphText(graphText([nodeOf(one), hud], []), [wrong]).problems[0]).toMatch(/does not touch it/);
        const link: GameplayInteractionEdge = { source: 'board.one', target: 'board.two', kind: 'enables', label: 'both' };
        const a = fixture('board.one', { edges: [link] });
        const b = fixture('board.two', { edges: [link] });
        expect(syncGraphText(graphText([nodeOf(a), nodeOf(b)], [link]), [a, b]).problems[0]).toMatch(/declared by board.one and board.two/);
    });

    it('refuses to write a file that is not in JSON.stringify(_, null, 4) form', () => {
        expect(() => syncGraphText('{\n  "version": 1,\n  "mechanics": [],\n  "edges": [],\n  "coverage": {}\n}\n', [])).toThrow(/would reformat/);
    });
});

describe('renderIndexes', () => {
    it('writes empty indexes with no blocks', () => {
        const indexes = renderIndexes([]);
        expect(indexes['src/mechanics/index.ts']).toContain('MECHANIC_BLOCKS: readonly MechanicBlock[] = [];');
        expect(indexes['src/mechanics/hall-index.ts']).toContain('BlockHallRoomId = never');
        expect(indexes['src/mechanics/soak-index.ts']).toContain('BLOCK_SOAK_INVARIANTS: Readonly<Record<string, SoakCheck>> = {};');
    });

    it('imports each block, its hall rooms and its soak invariants', () => {
        const indexes = renderIndexes([
            { name: 'lantern_light', id: 'board.lantern_light', hasHall: true, hasSoak: true, hallRoomIds: ['lantern', 'lantern-dark'] }
        ]);
        expect(indexes['src/mechanics/index.ts']).toContain("import lanternLight from './lantern_light/mechanic';");
        expect(indexes['src/mechanics/index.ts']).toContain('= [lanternLight];');
        expect(indexes['src/mechanics/hall-index.ts']).toContain("'board.lantern_light': lanternLightRooms");
        expect(indexes['src/mechanics/hall-index.ts']).toContain("BlockHallRoomId = 'lantern' | 'lantern-dark';");
        expect(indexes['src/mechanics/soak-index.ts']).toContain('...lanternLightInvariants');
    });
});

describe('renderScaffold', () => {
    const generations = { ledgerGeneration: 300, exemptionGeneration: 217 };

    it('writes a block and a hall room, both marked as placeholders', () => {
        const files = renderScaffold('hazard.foo_bar', generations);
        expect(Object.keys(files)).toEqual(['src/mechanics/foo_bar/mechanic.ts', 'src/mechanics/foo_bar/hall.ts']);
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain(SCAFFOLD_MARK);
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain("id: 'hazard.foo_bar'");
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain("kind: 'hazard'");
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain('generation: 300');
        expect(files['src/mechanics/foo_bar/hall.ts']).toContain("id: 'foo-bar'");
        // The room fails until it is written.
        expect(files['src/mechanics/foo_bar/hall.ts']).toContain(`expect: () => '${SCAFFOLD_MARK}: this room is not written yet'`);
    });

    it('gives a mutator its Codex entry and puts it on the room', () => {
        const files = renderScaffold('board.foo_bar', { ...generations, mutator: 'foo_bar' });
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain("import { tr } from '../../shared/i18n';");
        expect(files['src/mechanics/foo_bar/mechanic.ts']).toContain("mutator: {\n            id: 'foo_bar'");
        expect(files['src/mechanics/foo_bar/hall.ts']).toContain("{ mutators: ['foo_bar'] }");
    });

    it('rejects an id without a family', () => {
        expect(() => renderScaffold('foo_bar', generations)).toThrow(/<family>.<name>/);
    });
});

describe('toTsLiteral', () => {
    it('writes the repo style: bare keys, single quotes, short arrays inline', () => {
        const out = toTsLiteral({ a: ['x', 'y'], 'b-c': "it's", d: [] });
        expect(out).toContain("a: ['x', 'y']");
        expect(out).toContain("'b-c': 'it\\'s'");
        expect(out).toContain('d: []');
    });
});

describe('mechanics:check on the repository', () => {
    it('finds the blocks and every registry they feed in agreement', async () => {
        expect(await checkMechanicBlocks()).toEqual([]);
    }, 180_000);
});
