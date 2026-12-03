/**
 * How the gate runner (`gate-run.mjs`) runs a sharded step (`node scripts/gate-shards.mjs <n> <command>`):
 * not as one process that forks n shards, but as n one-core tasks in its own queue, then a merge task
 * once all of them are done. So the shards take cores as they come free, beside every other step and
 * within the runner's budget, instead of a whole step either waiting for n free cores or crowding the
 * machine past its budget. The merge reads every shard's partial line out of the shard logs and gets
 * them on stdin, exactly as `gate-shards.mjs` hands them over (`gate-shard.ts` says what it does).
 */
import fs from 'node:fs';
import { parseShardedCommand, SHARD_PARTIAL_PREFIX } from './gate-shards.mjs';

/** The shard tasks of a sharded step, or null for any other step. Each is one core. */
export const shardTasksFor = (step) => {
    const sharded = parseShardedCommand(step.command);
    if (!sharded) {
        return null;
    }
    return Array.from({ length: sharded.count }, (_unused, index) => ({
        kind: 'shard',
        parent: step,
        index,
        command: `${sharded.command} --shard=${index + 1}/${sharded.count}`,
        weight: 1,
        /* The step's own length, not a share of it: its shards are the long pole and go first. */
        expectedMs: step.expectedMs
    }));
};

/** The merge task, given every shard task once they have all exited 0. */
export const mergeTaskFor = (step, shards) => ({
    kind: 'merge',
    parent: step,
    command: `${parseShardedCommand(step.command).command} --merge`,
    weight: 1,
    expectedMs: 0,
    input: `${shards
        .flatMap((shard) => fs.readFileSync(shard.log, 'utf8').split('\n'))
        .filter((line) => line.startsWith(SHARD_PARTIAL_PREFIX))
        .join('\n')}\n`
});
