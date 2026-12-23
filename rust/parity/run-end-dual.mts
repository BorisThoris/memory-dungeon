/**
 * What the soak never plays, on both cores: the Warden's win taken or walked past, the shuffle that keeps to its rows, and
 * the relics that grow under the rules they were retired from (the Glass Crown's slot, the four fusions). TypeScript
 * plays; every step is asked of md-core from the same state.
 *
 * Usage: tsx rust/parity/run-end-dual.mts [--seeds=1-4] [--floors=7] [--red]
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunState } from '../../src/shared/contracts';
// First: `game.ts` cannot be the way into the import cycle it is part of.
import '../../src/shared/run-soak';
import { advanceToNextLevel, applyShuffle, createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from '../../src/shared/game';
import { turnTripleThird } from '../../src/shared/match-rule-rules';
import { buyStoreItem } from '../../src/shared/run-store-rules';
import { applyFusion, availableFusions } from '../../src/shared/snowball-relic-rules';
import { descendIntoEndless, endRunAfterWardenClear } from '../../src/shared/warden-rules';
import { arg, field, firstDifference, range } from './compare';
import { type Json, type State, strip } from './soak-actions';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..', 'target', 'wasm', 'pkg', 'md_wasm.js');
const md = createRequire(import.meta.url)(pkg) as { apply(run: string, action: string): string };
const red = process.argv.includes('--red');
const floors = Number(arg('floors', '7'));
const tally: Record<string, { same: number; differ: number; refused: number }> = {};
const differences = new Map<string, { count: number; example: string }>();

const ask = (kind: string, where: string, before: RunState, action: Record<string, Json>, after: RunState): RunState => {
    const row = (tally[kind] ??= { same: 0, differ: 0, refused: 0 });
    const from = strip(before);
    if (red) from.gold = Number(from.gold ?? 0) + 7;
    const answer = JSON.parse(md.apply(JSON.stringify(from), JSON.stringify(action))) as { ok?: State; refused?: string; error?: string };
    const found = answer.ok ? firstDifference(answer.ok, strip(after), '') : `refused ${answer.refused ?? answer.error}`;
    if (!found) row.same += 1;
    else {
        row[answer.ok ? 'differ' : 'refused'] += 1;
        const key = `${kind} ${field(found)}`;
        differences.set(key, { count: (differences.get(key)?.count ?? 0) + 1, example: differences.get(key)?.example ?? `${where}: ${found}` });
    }
    return after;
};

/** Turns whose result each fusion changed: a fusion that never did anything was not compared. */
const acted: Record<string, number> = { twin_hearts: 0, gilded_heart: 0, storm_crown: 0, compound_coin: 0 };
const resolve = (run: RunState): RunState => {
    const after = resolveBoardTurn(run);
    for (const id of run.fusions ?? []) {
        const without = resolveBoardTurn({ ...run, fusions: run.fusions!.filter((other) => other !== id) });
        if (firstDifference(strip({ ...without, fusions: run.fusions }), strip(after), '')) acted[id] = (acted[id] ?? 0) + 1;
    }
    return after;
};

/** Plays a floor to its end: matches, and `misses` turns that are not. */
const playFloor = (start: RunState, where: string, misses: number): RunState => {
    let run = ask('study', where, start, { do: 'study' }, finishMemorizePhase(start));
    for (let turn = 0; turn < 200 && run.status === 'playing'; turn += 1) {
        for (let card = 0; card < 2 && run.status === 'playing'; card += 1) {
            const hidden = run.board!.tiles.filter((tile) => tile.state === 'hidden');
            const up = run.board!.tiles.find((tile) => tile.id === run.board!.flippedTileIds[0]);
            const wanted = up ? hidden.filter((tile) => (tile.pairKey === up.pairKey) === (turn >= misses)) : hidden;
            const pick = [...wanted, ...hidden].find((tile) => flipTile(run, tile.id) !== run);
            if (!pick) return run;
            run = ask('flip', where, run, { do: 'flip', tileId: pick.id }, flipTile(run, pick.id));
        }
        const third = turnTripleThird(run, flipTile);
        if (third !== run) run = ask('flip', where, run, { do: 'flip', tileId: third.board!.flippedTileIds[2] ?? third.flipHistory.at(-1)! }, third);
        if (run.status === 'resolving') run = ask('resolve', where, run, { do: 'resolve' }, resolve(run));
    }
    return run;
};

for (const seed of range(arg('seeds', '1-4'))) {
    // Rows only, on boards a few floors deep, twice a floor.
    for (const rules of [51, 66, 92, 110, 127]) {
        let run = createNewRun(0, { runSeed: seed, runRulesVersionOverride: rules, gameMode: 'endless', weakerShuffleMode: 'rows_only' });
        for (let floor = 1; floor <= floors; floor += 1) {
            const where = `rows, rules ${rules} seed ${seed} floor ${floor}`;
            let shuffled: RunState = { ...finishMemorizePhase(run), shuffleCharges: 2 };
            for (let n = 0; n < 2; n += 1) shuffled = ask('shuffle', where, shuffled, { do: 'shuffle' }, applyShuffle(shuffled));
            // A board with one pair left in each row, or none, has nothing to shuffle.
            const spare = { ...shuffled, shuffleCharges: 1, board: { ...shuffled.board!, tiles: shuffled.board!.tiles.map((tile, at) => (at < shuffled.board!.columns * 2 ? tile : { ...tile, state: 'matched' })) } } as RunState;
            ask('shuffle', `${where}, few left`, spare, { do: 'shuffle' }, applyShuffle(spare));
            const played = playFloor(run, where, 0);
            if (played.status !== 'levelComplete') break;
            run = ask('descend', where, played, { do: 'descend' }, advanceToNextLevel(played));
        }
    }

    // Every pair of relics that fuses, and the crown alone, under the rules that shelve them.
    const builds = [['glass_crown'], ['cinder_heart', 'tide_heart'], ['moss_heart', 'minted_halo'], ['glass_crown', 'frenzy_dial'], ['interest_coin', 'minted_halo'], ['spyglass']];
    for (const rules of [100, 102, 103, 106, 107, 109, 110]) {
        for (const relics of builds) {
            const where = `rules ${rules} seed ${seed} ${relics.join('+')}`;
            const made = createNewRun(0, { runSeed: seed, runRulesVersionOverride: rules, gameMode: 'endless' });
            let run: RunState = { ...made, relics: relics as never, gold: 45, flurryGrabsThisRun: 3 };
            for (const fusion of availableFusions(run)) run = ask('fuse', where, run, { do: 'fuse', fusion: fusion.id }, applyFusion(run, fusion.id)!);
            for (let floor = 1; floor <= floors; floor += 1) {
                const played = playFloor(run, `${where} floor ${floor}`, floor % 3);
                if (played.status !== 'levelComplete') break;
                run = ask('descend', where, played, { do: 'descend' }, advanceToNextLevel(played));
            }
        }
        // The crown bought takes a life the bank holds.
        const shop = { ...createNewRun(0, { runSeed: seed, runRulesVersionOverride: rules, gameMode: 'endless' }), gold: 90, storeStock: ['glass_crown'], missBank: [{ floor: 1, misses: 5 }] } as unknown as RunState;
        const stop = { ...shop, status: 'levelComplete', board: { ...shop.board!, level: 3 } } as RunState;
        const bought = buyStoreItem(stop, 'glass_crown');
        ask(bought ? 'buy the crown' : 'the crown is not sold', `rules ${rules}`, stop, { do: 'buy', id: 'glass_crown' }, bought ?? stop);
    }

    // The Warden's floor cleared: the win, with and without a pot, and Endless two floors on.
    for (const rules of [109, 123, 127]) {
        const made = createNewRun(0, { runSeed: seed, runRulesVersionOverride: rules, gameMode: 'endless' });
        const level = rules === 127 ? 40 : 60;
        const cleared = { ...made, status: 'levelComplete', wardenOutcome: 'cleared', gold: 9, board: { ...made.board!, level, floorArchetypeId: 'warden_hall' } } as RunState;
        const pot = { comboCashIn: true, comboPot: { score: 1234, gold: 5 }, stats: { ...cleared.stats, totalScore: 900, currentStreak: 6 } };
        const runs: Array<[string, RunState]> = [['plain', cleared], ['a pot', { ...cleared, ...pot }], ['an empty pot', { ...cleared, comboCashIn: true } as RunState],
            ['already in Endless', { ...cleared, endless: true }], ['not the Warden', { ...cleared, wardenOutcome: undefined } as RunState], ['still playing', { ...cleared, status: 'playing' }]];
        for (const [name, run] of runs) {
            const where = `rules ${rules} seed ${seed} ${name}`;
            ask('take the win', where, run, { do: 'raw', label: 'take-win' }, endRunAfterWardenClear(run));
            ask('endless', where, run, { do: 'raw', label: 'endless' }, descendIntoEndless(run));
        }
        let run = descendIntoEndless(cleared);
        for (let floor = 0; floor < 2 && run.status === 'levelComplete'; floor += 1) {
            run = ask('past the Warden', `rules ${rules} seed ${seed}`, run, { do: 'descend' }, advanceToNextLevel(run));
            run = playFloor(run, `rules ${rules} seed ${seed} in Endless`, 0);
        }
    }
}

console.log(JSON.stringify({ tally, acted, differences: Object.fromEntries(differences) }, null, 1));
// A step that was never asked proves nothing.
const unasked = ['shuffle', 'fuse', 'buy the crown', 'take the win', 'past the Warden'].filter((kind) => !tally[kind]).concat(red ? [] : Object.keys(acted).filter((id) => !acted[id]));
if (unasked.length > 0) console.log(`never asked: ${unasked.join(', ')}`);
process.exitCode = unasked.length > 0 || red === (differences.size === 0) ? 1 : 0;
