/**
 * Shards for the gate's long simulations (`gate-shards.mjs` runs them).
 *
 * A sharded script keeps its whole-run behaviour when called bare. With `--shard=i/n` it measures
 * only the items whose index is `i - 1` modulo `n` (round robin, so a slow tail is spread) and
 * prints them as one partial line; with `--merge` it reads every shard's partial line from stdin,
 * puts the items back in their original order, refuses a set with an item missing or doubled, and
 * then reports and checks exactly as the whole run does. Every aggregate (a share, a median, a
 * band) is therefore still computed over the whole set, by the same code, in the same order.
 *
 * Nothing here touches the file system: the partials travel over pipes, so a sharded script stays
 * pure for the gate cache (`gate-cache.mjs`) and is keyed by its own import closure.
 */

export type ShardMode = { kind: 'whole' } | { kind: 'shard'; index: number; count: number } | { kind: 'merge' };

/** The marker of a shard's partial line on stdout. */
export const SHARD_PARTIAL_PREFIX = '@@gate-shard-partial ';

export interface ShardItem<T> {
    /** The item's index in the whole run's order. */
    index: number;
    value: T;
}

export const readShardMode = (argv: readonly string[]): ShardMode => {
    if (argv.includes('--merge')) {
        return { kind: 'merge' };
    }
    const raw = argv.find((arg) => arg.startsWith('--shard='))?.slice('--shard='.length);
    if (raw === undefined) {
        return { kind: 'whole' };
    }
    const match = /^(\d+)\/(\d+)$/u.exec(raw);
    const index = Number(match?.[1]);
    const count = Number(match?.[2]);
    if (!match || count < 1 || index < 1 || index > count) {
        throw new Error(`--shard=${raw}: expected --shard=i/n with 1 <= i <= n`);
    }
    return { kind: 'shard', index, count };
};

/**
 * The indexes of `total` items this mode measures: all of them unless it is a shard. A shard deals
 * round robin down `dealOrder` (default: index order), so a script that knows its costliest items can
 * list them first and they land on different shards. The order changes only who measures what: the
 * merge puts every item back at its own index.
 */
export const shardIndexes = (total: number, mode: ShardMode, dealOrder?: readonly number[]): number[] => {
    if (mode.kind !== 'shard') {
        return Array.from({ length: total }, (_unused, index) => index);
    }
    const order = dealOrder ?? Array.from({ length: total }, (_unused, index) => index);
    if (order.length !== total || new Set(order).size !== total || order.some((index) => !Number.isInteger(index) || index < 0 || index >= total)) {
        throw new Error(`shard deal order must list each of the ${total} items once`);
    }
    return order.filter((_index, position) => position % mode.count === mode.index - 1).sort((a, b) => a - b);
};

export const formatShardPartial = <T>(items: readonly ShardItem<T>[]): string => `${SHARD_PARTIAL_PREFIX}${JSON.stringify(items)}\n`;

export const writeShardPartial = <T>(items: readonly ShardItem<T>[]): void => {
    process.stdout.write(formatShardPartial(items));
};

/** Every partial line in a text (the merge step's stdin), flattened. */
export const parseShardPartials = <T>(text: string): ShardItem<T>[] =>
    text
        .split(/\r?\n/u)
        .filter((line) => line.startsWith(SHARD_PARTIAL_PREFIX))
        .flatMap((line) => JSON.parse(line.slice(SHARD_PARTIAL_PREFIX.length)) as ShardItem<T>[]);

/** The values in whole-run order; throws unless every index below `total` came exactly once. */
export const assembleShardItems = <T>(total: number, items: readonly ShardItem<T>[]): T[] => {
    const values = new Array<T>(total);
    const seen = new Array<boolean>(total).fill(false);
    for (const item of items) {
        if (!Number.isInteger(item.index) || item.index < 0 || item.index >= total) {
            throw new Error(`shard merge: item index ${item.index} is outside 0..${total - 1}`);
        }
        if (seen[item.index]) {
            throw new Error(`shard merge: item ${item.index} came from two shards`);
        }
        seen[item.index] = true;
        values[item.index] = item.value;
    }
    const missing = seen.flatMap((was, index) => (was ? [] : [index]));
    if (missing.length > 0) {
        throw new Error(`shard merge: ${missing.length} of ${total} items missing (first: ${missing.slice(0, 5).join(', ')})`);
    }
    return values;
};

export const readStdinText = (): Promise<string> =>
    new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
        process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        process.stdin.on('error', reject);
    });

/** The merge step's input: every shard's items, back in whole-run order. */
export const readShardItems = async <T>(total: number): Promise<T[]> => assembleShardItems(total, parseShardPartials<T>(await readStdinText()));

/**
 * Runs `measure` over the items this mode owns. A shard prints its partial and returns null; the
 * whole run and the merge return every value in order, for the caller to report and check.
 */
export const measureSharded = async <T>(
    mode: ShardMode,
    total: number,
    measure: (index: number) => T,
    dealOrder?: readonly number[]
): Promise<T[] | null> => {
    if (mode.kind === 'merge') {
        return readShardItems<T>(total);
    }
    const values = shardIndexes(total, mode, dealOrder).map((index) => ({ index, value: measure(index) }));
    if (mode.kind === 'shard') {
        writeShardPartial(values);
        return null;
    }
    return values.map((item) => item.value);
};
