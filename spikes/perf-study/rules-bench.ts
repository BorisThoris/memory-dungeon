/* Rules cost per board size: building a floor and resolving turns, in Node (no renderer). */
import { flipTile, resolveBoardTurn } from '../../src/shared/turn-resolution';
import { runAtLevel } from './runAtLevel';

const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;
const levels = (process.argv[2] ?? '17,102,162,222,282').split(',').map(Number);
for (const level of levels) {
    let t = performance.now();
    let run = runAtLevel(level);
    const buildMs = performance.now() - t;
    const tiles = run.board!.tiles;
    const byKey = new Map<string, string[]>();
    for (const tile of tiles) if (tile.state === 'hidden') byKey.set(tile.pairKey, [...(byKey.get(tile.pairKey) ?? []), tile.id]);
    const pairs = [...byKey.values()].filter((ids) => ids.length === 2);
    const flipMs: number[] = [], resolveMs: number[] = [];
    // alternate miss and match turns
    for (let i = 0; i < Number(process.env.TURNS ?? 40) && run.status === 'playing'; i += 1) {
        const a = pairs[i]!, b = pairs[i + 1]!;
        const ids = i % 2 === 0 ? [a[0]!, a[1]!] : [a[0]!, b[0]!];
        if (!run.board!.tiles.find((x) => x.id === ids[0] && x.state === 'hidden')) continue;
        if (!run.board!.tiles.find((x) => x.id === ids[1] && x.state === 'hidden')) continue;
        t = performance.now(); run = flipTile(run, ids[0]!); run = flipTile(run, ids[1]!); flipMs.push((performance.now() - t) / 2);
        t = performance.now(); run = resolveBoardTurn(run); resolveMs.push(performance.now() - t);
    }
    console.log(JSON.stringify({ level, pairs: run.board!.pairCount, tiles: tiles.length, buildMs: +buildMs.toFixed(1),
        flipP50: +q(flipMs, .5).toFixed(2), flipMax: +Math.max(...flipMs).toFixed(2),
        resolveP50: +q(resolveMs, .5).toFixed(2), resolveMax: +Math.max(...resolveMs).toFixed(2), turns: resolveMs.length }));
}
