/**
 * The boards the card pictures are taken of, as runs in JSON: the test hall's rooms (`hall/<room>.json`: the run each
 * step leaves, the first being the room as it opens) and the gallery of markings (`md-app/src/gallery.json`) laid on
 * a TypeScript run (`gallery.json`, `gallery-study.json`). md-app shows them with `?hall=<room>&step=<n>`, and
 * `cards-shots.mjs` puts the same runs into the TypeScript game.
 * Usage: tsx rust/parity/cards-gallery.mts <out dir>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunState, Tile } from '../../src/shared/contracts';
import { playTestHallStep, testHallRoom, TEST_HALL_ROOMS } from '../../src/shared/test-hall-rooms';

const out = process.argv[2];
if (!out) throw new Error('usage: tsx rust/parity/cards-gallery.mts <out dir>');
mkdirSync(join(out, 'hall'), { recursive: true });

let rooms = 0;
for (const room of TEST_HALL_ROOMS) {
    const runs: RunState[] = [room.build()];
    for (const { step } of room.script) {
        const next = playTestHallStep(runs.at(-1)!, step);
        if (!next) break;
        runs.push(next);
    }
    writeFileSync(join(out, 'hall', `${room.id}.json`), JSON.stringify(runs));
    rooms += 1;
}

interface Entry { name: string; tile: Partial<Tile>; as?: string }
const entries = JSON.parse(readFileSync(new URL('../md-app/src/gallery.json', import.meta.url), 'utf8')) as Entry[];
const base = testHallRoom('spotlight').build();
const tiles = entries.map(({ tile }, i): Tile => ({
    id: `g${i}`, pairKey: `g${i}`, symbol: String((i % 30) + 1).padStart(2, '0'), label: String(i), state: 'hidden', ...tile
}));
const ids = (as: string): string[] => entries.flatMap((entry, i) => (entry.as === as ? [tiles[i]!.id] : []));
const key = (as: string): string => entries.flatMap((entry, i) => (entry.as === as ? [tiles[i]!.pairKey] : []))[0]!;
// The two faces of a ward and of a bounty are one pair each.
for (const as of ['ward', 'bounty']) entries.forEach((entry, i) => { if (entry.as === as) tiles[i]!.pairKey = key(as); });
const columns = 8;
const run: RunState = {
    ...base,
    status: 'playing',
    board: { ...base.board!, tiles, columns, rows: Math.ceil(tiles.length / columns), pairCount: tiles.length, flippedTileIds: [], wardPairKey: key('ward'), bountyPairKey: key('bounty'), cursedPairKey: 'g1' },
    activeMutators: ['shifting_spotlight', 'n_back_anchor'],
    nBackAnchorPairKey: key('anchor'),
    pinnedTileIds: ids('pinned'),
    stickyBlockIndex: entries.findIndex((entry) => entry.as === 'sticky'),
    lanternLitTileIds: ids('lit'),
    peekRevealedTileIds: []
};
writeFileSync(join(out, 'gallery.json'), JSON.stringify({ run, seen: ids('seen'), names: entries.map((entry) => entry.name) }));
writeFileSync(join(out, 'gallery-study.json'), JSON.stringify({ run: { ...run, status: 'memorize' }, seen: [], names: entries.map((entry) => entry.name) }));
console.log(`wrote ${rooms} rooms and the gallery to ${out}`);
