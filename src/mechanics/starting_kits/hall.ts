import { GAME_RULES_VERSION, type RunState } from '../../shared/contracts';
import type { TestHallRoom, TestHallStep } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { createNewRun } from '../../shared/game';
import { missesLeft } from '../../shared/miss-bank';
import { runGold } from '../../shared/run-store-rules';
import { gildedChainGold } from '../../shared/run-relic-rules';
import { applyStartingKit, startingKit, type StartingKitId } from '../../shared/starting-kit-rules';

/** What a run's start holds, in the terms a kit trades. */
const startOf = (r: RunState): string =>
    `peeks ${r.peekCharges}, bombs ${r.bombCharges}, misses ${missesLeft(r)}, gold ${runGold(r)}, relics ${(r.relics ?? []).join('/') || 'none'}, kit ${r.startingKit ?? 'none'}`;

/**
 * The room's start: the hall's plain floor-1 board with the plain start's inventory (one peek, one bomb, three misses, no
 * gold, no relic), then the kit applied by the rules' own `applyStartingKit`. The first step checks it against what
 * `createNewRun` itself starts a kit run with, so the room shows the run a player gets, not a copy of it.
 */
const kitStart = (kit: StartingKitId, rows: readonly string[], { level = 1, streak = 0 } = {}): RunState => {
    const plain = room(rows, { level, streak, misses: 3, run: { peekCharges: 1, bombCharges: 1, gold: 0, relics: [], runRulesVersion: GAME_RULES_VERSION } });
    const kitted = applyStartingKit(plain, kit);
    if (!kitted) throw new Error(`the plain start cannot pay for the ${kit} kit`);
    return kitted;
};

/** The first step's check: the room starts as `createNewRun` starts the kit, and as the kit's own shape says. */
const startsAsTheKitSays = (kit: StartingKitId) => (r: RunState): string | null => {
    const made = createNewRun(0, { runSeed: r.runSeed, realm: null, echoFeedbackEnabled: false, startingKit: kit });
    const shape = startingKit(kit)!.shape;
    const want = `peeks ${1 + shape.peeks}, bombs ${1 + shape.bombs}, misses ${3 + shape.misses}, gold ${shape.gold}, relics ${shape.relic ?? 'none'}, kit ${kit}`;
    return startOf(made) === want ? null : `createNewRun started ${startOf(made)}; the kit says ${want}`;
};

// Eight pairs; a match pops a pair of its own element, so each script names pairs the pops leave (probed).
const BOARD = ['a:e b:t c:m d:b', 'c:m d:b a:e b:t', 'f:e g:t h:m i:b', 'h:m i:b f:e g:t'];

const kitRoom = (kit: StartingKitId, rest: Omit<TestHallRoom, 'id' | 'title' | 'graphMechanicIds' | 'build' | 'script'> & {
    readonly build?: () => RunState;
    readonly script: TestHallRoom['script'];
    readonly first: TestHallStep;
    /** What else the first step must show, beside the start. */
    readonly firstAlso?: (r: RunState, b: RunState) => string | null;
}): Omit<TestHallRoom, 'id'> => ({
    title: `Starting kit: ${startingKit(kit)?.title ?? kit}`,
    graphMechanicIds: ['inventory.starting_kits'],
    mechanic: rest.mechanic,
    tryThis: rest.tryThis,
    build: rest.build ?? (() => kitStart(kit, BOARD)),
    script: [
        { step: rest.first, says: 'the run started as the kit says: what it gave and what it gave up', expect: (r, b) => startsAsTheKitSays(kit)(r) ?? rest.firstAlso?.(r, b) ?? null },
        ...rest.script
    ]
});

/**
 * Starting kits' rooms in the test hall (`starting-kit-rules.ts`): one per kit, each walked at its own seed and at
 * `TEST_HALL_RESEEDS`. Every room starts from the kit's swap and plays the thing the kit gave, so a kit whose gift
 * cannot be used fails its room.
 */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'starting-kit-seer',
        ...kitRoom('seer', {
        mechanic: 'The Seer’s Satchel starts the run with two peeks and no bomb, against the plain start’s one of each.',
        tryThis: 'Peek two cards: both peeks are there. There is no bomb to throw.',
        first: { do: 'peek', tileId: 'a-1' },
        script: [
            { step: { do: 'peek', tileId: 'b-1' }, says: 'the second peek is there too, and then none; no bomb was ever in hand', expect: (r) => (r.peekCharges === 0 && r.bombCharges === 0 ? null : startOf(r)) }
        ]
        })
    },
    {
        id: 'starting-kit-sapper',
        ...kitRoom('sapper', {
        mechanic: 'The Sapper’s Pouch starts the run with two bombs and no peek, against the plain start’s one of each.',
        tryThis: 'Turn a card and bomb it, then another: two bombs. There is no peek.',
        first: { do: 'flip', tileId: 'a-1' },
        script: [
            { step: { do: 'bomb' }, says: 'the first bomb takes the face-up card’s pair', expect: (r) => (r.bombCharges === 1 && r.peekCharges === 0 && r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state !== 'hidden') ? null : startOf(r)) },
            { step: { do: 'flip', tileId: 'b-1' }, says: 'another card up', expect: () => null },
            { step: { do: 'bomb' }, says: 'the second bomb takes its pair too, and the pouch is empty', expect: (r) => (r.bombCharges === 0 && r.board!.tiles.filter((t) => t.pairKey === 'b').every((t) => t.state !== 'hidden') ? null : startOf(r)) }
        ]
        })
    },
    {
        id: 'starting-kit-purse',
        ...kitRoom('purse', {
        mechanic: 'The Coin Purse starts the run with 30 gold and neither a peek nor a bomb. The gold is spent at the first stop.',
        tryThis: 'Clear floor 3: the stop opens with the purse’s gold and the clear’s. Buy a peek with it.',
        build: () => kitStart('purse', BOARD, { level: 3 }),
        first: { do: 'match', pairKey: 'a' },
        script: [
            { step: { do: 'clear' }, says: 'the stop opens with the purse’s 30 gold and the clear’s pay on top', expect: (r) => (r.status === 'levelComplete' && runGold(r) > 30 ? null : `status ${r.status}, gold ${runGold(r)}`) },
            { step: { do: 'buy', item: 'peek' }, says: 'the gold buys a peek the kit gave up', expect: (r, b) => (r.peekCharges === 1 && runGold(r) < runGold(b) ? null : startOf(r)) }
        ]
        })
    },
    {
        id: 'starting-kit-gilded',
        ...kitRoom('gilded', {
        mechanic: 'The Gilded Satchel starts the run holding the Gilded Chain, with no bomb. The fifth match in a row pays the Chain’s gold.',
        tryThis: 'Your chain stands at four. Match a pair: the fifth in a row pays the Chain’s gold on top of the combo’s. There is no bomb.',
        build: () => kitStart('gilded', BOARD, { streak: 4 }),
        first: { do: 'match', pairKey: 'a' },
        firstAlso: (r, b) => (gildedChainGold(r) > 0 && runGold(r) - runGold(b) >= gildedChainGold(r) && r.bombCharges === 0 ? null : `gold ${runGold(b)} -> ${runGold(r)}, chain gold ${gildedChainGold(r)}, bombs ${r.bombCharges}`),
        script: [
        ]
        })
    },
    {
        id: 'starting-kit-spare',
        ...kitRoom('spare', {
        mechanic: 'The Reserve Pouch starts the run with four misses and neither a peek nor a bomb, against the plain start’s three misses, a peek and a bomb.',
        tryThis: 'Miss four times: the run goes on after the fourth, where a plain start would have ended.',
        first: { do: 'miss', a: 'a-1', b: 'b-1' },
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'c-1' }, says: 'a second miss', expect: () => null },
            { step: { do: 'miss', a: 'a-1', b: 'd-1' }, says: 'a third: a plain start’s bank is empty here', expect: (r) => (missesLeft(r) === 1 ? null : startOf(r)) },
            { step: { do: 'miss', a: 'a-1', b: 'f-1' }, says: 'the fourth is the kit’s: the bank is empty and the run goes on', expect: (r) => (missesLeft(r) === 0 && r.status === 'playing' ? null : `${startOf(r)}, status ${r.status}`) }
        ]
        })
    }
];
