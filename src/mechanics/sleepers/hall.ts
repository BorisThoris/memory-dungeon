import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, realmRun, room, statusIs } from '../../shared/test-hall-kit';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { SLEEPER_STOLEN_LEAVES_LIST_FROM, SLEEPER_WAKES_CLEAN_FROM } from '../../shared/sleeper-rules';

/**
 * The Sleeper the magpie took back while it slept (`magpie-rules.ts`): its cards lie face down where the bird put them and
 * the pair is still on the sleeping list, due to wake on the floor's second turn; vines hold it and a Water pair, a whole
 * cohort of two (`realm-hold-policy.ts`). The U and W pairs are the floor's other Fire pairs, so the Spade's dig is the S pair;
 * S lies across the room from them, out of their casts' reach (a fire cast burns vines away). A calm Frost realm runs the
 * turn's hold policy, so the V pair goes free once S is gone. The room plays at rules 122: from 124 a stolen Sleeper leaves
 * the sleeping list (`magpie-stolen-sleeper`). The theft is laid by hand here, so the room does not claim the magpie.
 */
const STOLEN_SLEEPER_FLOOR = ['u:e a:b b:m c:b d:m s:e', 'u:e a:b b:m c:b d:m s:e', 'w:e f:m g:b h:m i:b v:t', 'w:e f:m g:b h:m i:b v:t'];

/** No face-down card held by vines or ice alone: every hold covers whole pairs, two or more of them. */
const holdsWhole = (run: RunState): string | null => {
    for (const kind of ['frost', 'vined'] as const) {
        const held = (run.board?.tiles ?? []).filter((tile) => tile.state === 'hidden' && tile[kind]);
        const keys = new Set(held.map((tile) => tile.pairKey));
        if (held.length > 0 && (keys.size < 2 || [...keys].some((key) => held.filter((tile) => tile.pairKey === key).length !== 2))) return `${kind} holds ${held.map((tile) => tile.id).join(',')} alone`;
    }
    return null;
};

/**
 * The floor the magpie steals a sleeping Sleeper on (rules 124): S, U and W are the Fire pairs, no two Fire cards touching
 * (corners too), so S's own match pops nothing of them. Every other pair is Metal, Tide or Bramble.
 */
const MAGPIE_SLEEPER_FLOOR = ['s:e a:m b:t c:b d:m u:e', 'f:t g:b w:e h:m i:t j:b', 'a:m b:t c:b d:m f:t g:b', 'u:e h:m i:t w:e j:b s:e'];

/**
 * Built for the run's first two misses, then S matched with no chain behind it (it sleeps, due on turn 7), then the run's
 * third miss: the magpie (`magpie-rules.ts`) comes for it, and S is the one pair cleared, so S is what it takes back. Only
 * the Sleeper mark is laid by hand; the sleep and the theft are played.
 */
const magpieStealsSleeper = (): RunState => {
    const run = room(MAGPIE_SLEEPER_FLOOR, { level: 41, misses: 8, mutators: ['magpie_thief'], run: { runRulesVersion: SLEEPER_STOLEN_LEAVES_LIST_FROM } });
    return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true } : tile)) } };
};

const sCards = (run: RunState) => (run.board?.tiles ?? []).filter((tile) => tile.pairKey === 's');
const sOff = (run: RunState): boolean => sCards(run).every((tile) => tile.state === 'removed' || tile.state === 'matched');

const STEAL_OPENING: TestHallRoom['script'] = [
    { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'the run’s first miss', expect: statusIs('playing') },
    { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'the second', expect: statusIs('playing') },
    {
        step: { do: 'match', pairKey: 's' },
        says: 'S matched with no chain behind it: the Sleeper sleeps, due back four turns on',
        expect: (r) => ((r.sleepingPairs ?? []).some((pair) => pair.pairKey === 's') ? null : `asleep ${JSON.stringify(r.sleepingPairs ?? [])}`)
    },
    {
        step: { do: 'miss', a: 'f-1', b: 'g-1' },
        says: 'the run’s third miss: the magpie takes S back face down, and S leaves the sleeping list',
        expect: (r) => {
            if (r.magpieTheftsThisFloor !== 1 || !sCards(r).every((tile) => tile.state === 'hidden')) return `thefts ${String(r.magpieTheftsThisFloor)}, s ${sCards(r).map((tile) => tile.state).join(' ')}`;
            return (r.sleepingPairs ?? []).length === 0 ? null : `still asleep: ${JSON.stringify(r.sleepingPairs)}`;
        }
    }
];

/** After S's old wake turn: nothing woke, nothing was counted kept down, nothing sleeps. */
const noWakeNoKeep = (r: RunState): string | null =>
    runNonNegativeInteger(r.sleepersWokenThisFloor) === 0 && runNonNegativeInteger(r.sleepersKeptDownThisFloor) === 0 && (r.sleepingPairs ?? []).length === 0
        ? null
        : `woken ${String(r.sleepersWokenThisFloor)}, kept down ${String(r.sleepersKeptDownThisFloor)}, asleep ${JSON.stringify(r.sleepingPairs ?? [])}`;

/** Sleepers's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'sleeper-wakes',
        title: 'Sleeper wakes',
        mechanic: 'From the Abyss some pairs are Sleepers: matched on a chain under three, they come back face down four turns later, in other cleared cells.',
        graphMechanicIds: ['board.sleepers'],
        tryThis: 'Match s with no chain behind you, then play four turns: s comes back, face down, somewhere else.',
        build: () => {
            const run = room(['s:e a:t b:m c:b', 'd:e e:t f:m g:b', 's:e a:t b:m c:b', 'd:e e:t f:m g:b'], { level: 41, misses: 6, streak: 0 });
            return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true } : tile)) } };
        },
        script: [
            { step: { do: 'match', pairKey: 's' }, says: 'a match under the chain of three: the Sleeper sleeps', expect: (r) => ((r.sleepingPairs ?? []).length === 1 ? null : `asleep ${(r.sleepingPairs ?? []).length}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'one turn', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            { step: { do: 'missAny' }, says: 'three', expect: statusIs('playing') },
            {
                step: { do: 'missAny' },
                says: 'the fourth turn wakes it, face down, in other cells',
                expect: (r) => {
                    const cards = (r.board?.tiles ?? []).map((tile, index) => ({ tile, index })).filter(({ tile }) => tile.pairKey === 's');
                    return r.sleepersWokenThisFloor === 1 && cards.every(({ tile }) => tile.state === 'hidden') && cards.every(({ index }) => index !== 0 && index !== 8)
                        ? null
                        : `woken ${String(r.sleepersWokenThisFloor)}, s at ${cards.map(({ index, tile }) => `${index}:${tile.state}`).join(' ')}`;
                }
            }
        ]
    },
    {
        id: 'sleeper-wakes-unheld',
        title: 'A Sleeper wakes free of vines',
        mechanic: 'From rules 122 a Sleeper comes back as a fresh card: whatever held it before a pop or a dig took it (vines, ice, a fuse) stays behind, so no pair is held alone.',
        graphMechanicIds: ['board.sleepers', 'inventory.gravediggers_spade'],
        tryThis: 'The magpie took the sleeping S pair back, and vines hold it with the V pair. Take U, then W: the Spade digs S, and S wakes this very turn in two cleared cells, with no vine on it; the V pair goes free.',
        build: () => {
            const run = room(STOLEN_SLEEPER_FLOOR, { misses: 4, run: { ...realmRun('frost', 'calm'), relics: ['gravediggers_spade'], runRulesVersion: SLEEPER_WAKES_CLEAN_FROM } });
            return {
                ...run,
                sleepingPairs: [{ pairKey: 's', wakeTurn: 2 }],
                board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true, vined: true } : tile.pairKey === 'v' ? { ...tile, vined: true } : tile)) }
            };
        },
        script: [
            { step: { do: 'turn', a: 'u-1', b: 'u-2' }, says: 'the first Fire match starts the Spade’s row', expect: holdsWhole },
            {
                step: { do: 'turn', a: 'w-1', b: 'w-2' },
                says: 'a second Fire match: the Spade digs the vined S pair, S wakes on this turn in two cleared cells, and nothing is held alone',
                expect: (r, b) => {
                    const dug = newTriggers(r, b).some((entry) => entry.id === 'gravediggers_spade' && (entry.tileIds ?? []).every((id) => id.startsWith('s-')));
                    const s = (r.board?.tiles ?? []).filter((tile) => tile.pairKey === 's');
                    if (!dug || r.sleepersWokenThisFloor !== 1 || !s.every((tile) => tile.state === 'hidden')) return `dug ${dug}, woken ${String(r.sleepersWokenThisFloor)}, s ${s.map((tile) => tile.state).join(' ')}`;
                    if (s.some((tile) => tile.vined || tile.frost)) return `S woke still held: ${s.map((tile) => `${tile.id}${tile.vined ? ' vined' : ''}`).join(', ')}`;
                    return holdsWhole(r);
                }
            }
        ]
    },
    {
        id: 'magpie-stolen-sleeper',
        title: 'The magpie takes a Sleeper back: it sleeps no more',
        mechanic: 'From rules 124 a Sleeper the magpie takes back while it sleeps leaves the sleeping list: it lies face down where the bird put it, a pair to find again, and its old wake turn passes with nothing woken and nothing counted kept down.',
        graphMechanicIds: ['board.sleepers', 'hazard.magpie_thief'],
        tryThis: 'Miss twice, match S (a Sleeper) with no chain, then miss a third time: the magpie takes S back. Match A, B and C: S’s wake turn comes and goes, and S still lies face down where the bird put it.',
        build: () => magpieStealsSleeper(),
        script: [
            ...STEAL_OPENING,
            { step: { do: 'match', pairKey: 'a' }, says: 'turn five', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'turn six', expect: statusIs('playing') },
            {
                step: { do: 'match', pairKey: 'c' },
                says: 'turn seven, S’s old wake turn: nothing wakes and nothing is counted kept down; S is still face down',
                expect: (r) => noWakeNoKeep(r) ?? (sCards(r).every((tile) => tile.state === 'hidden') ? null : `s ${sCards(r).map((tile) => tile.state).join(' ')}`)
            }
        ]
    },
    {
        id: 'magpie-stolen-sleeper-popped',
        title: 'A Sleeper the magpie took, then a pop took, stays gone',
        mechanic: 'From rules 124 a Sleeper the magpie takes back while it sleeps leaves the sleeping list, so when a pop (or the Gravedigger’s Spade) then takes it off the board it stays gone: it does not come back at its old wake turn.',
        graphMechanicIds: ['board.sleepers', 'hazard.magpie_thief', 'board.chain_chunk_fever'],
        tryThis: 'Miss twice, match S (a Sleeper) with no chain, miss a third time: the magpie takes S back. Take U, then W, both Fire: the chain’s pop takes S, the one Fire pair left face down. On S’s old wake turn it does not come back.',
        build: () => magpieStealsSleeper(),
        script: [
            ...STEAL_OPENING,
            { step: { do: 'turn', a: 'u-1', b: 'u-2' }, says: 'the first Fire match', expect: statusIs('playing') },
            {
                step: { do: 'turn', a: 'w-1', b: 'w-2' },
                says: 'a second Fire match, on a chain: its pop takes S, the one Fire pair left face down',
                expect: (r, b) => (sOff(r) && runNonNegativeInteger(r.chunkPairsThisChain) > runNonNegativeInteger(b.chunkPairsThisChain) ? null : `popped ${String(r.chunkPairsThisChain)}, s ${sCards(r).map((tile) => tile.state).join(' ')}`)
            },
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'turn seven, S’s old wake turn: S stays gone and nothing woke',
                expect: (r) => noWakeNoKeep(r) ?? (sOff(r) ? null : `S came back: ${sCards(r).map((tile) => tile.state).join(' ')}`)
            }
        ]
    }
];
