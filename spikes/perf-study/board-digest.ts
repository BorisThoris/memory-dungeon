/* Digest of the boards a run deals at given floors: equal digests before and after a rules
   optimisation mean the optimisation kept every seeded board bit for bit. */
import { createHash } from 'node:crypto';
import { runAtLevel } from './runAtLevel';
const levels = (process.argv[2] ?? '16,103,163,222').split(',').map(Number);
const seeds = (process.argv[3] ?? '4242,7,1234567').split(',').map(Number);
for (const level of levels) for (const seed of seeds) {
    const t = performance.now();
    const run = runAtLevel(level, seed);
    const ms = performance.now() - t;
    console.log(level, seed, run.board!.pairCount, createHash('sha256').update(JSON.stringify(run.board)).digest('hex').slice(0, 16), `${ms.toFixed(0)}ms`);
}
