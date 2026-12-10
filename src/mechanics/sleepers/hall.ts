import type { RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { newTriggers, realmRun, room, statusIs } from '../../shared/test-hall-kit';
import { SLEEPER_WAKES_CLEAN_FROM } from '../../shared/sleeper-rules';

/**
 * The Sleeper the magpie took back while it slept (`magpie-rules.ts`): its cards lie face down where the bird put them and
 * the pair is still on the sleeping list, due to wake on the floor's second turn; vines hold it and a Water pair, a whole
 * cohort of two (`realm-hold-policy.ts`). The U and W pairs are the floor's other Fire pairs, so the Spade's dig is the S pair;
 * S lies across the room from them, out of their casts' reach (a fire cast burns vines away). A calm Frost realm runs the
 * turn's hold policy, so the V pair goes free once S is gone.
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
        graphMechanicIds: ['board.sleepers', 'hazard.magpie_thief', 'inventory.gravediggers_spade'],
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
    }
];
