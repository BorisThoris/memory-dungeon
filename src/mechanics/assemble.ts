/**
 * How a legacy registry and the mechanic blocks become the one registry the game and the gates
 * read (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 *
 * The legacy literal stays where it is. A migrated mechanic leaves a `mechanicBlockSlot(id)` where
 * its entry was, which is replaced by what the block contributes, so the order every printed output
 * depends on is unchanged; a block nobody slotted is appended. A slot naming no block, or a block
 * slotted twice, throws: a registry that silently lost an entry is the failure this guards.
 */
import { isMechanicBlockSlot, type MechanicBlock, type MechanicBlockSlot } from './define';

const blockById = (blocks: readonly MechanicBlock[]): Map<string, MechanicBlock> => {
    const byId = new Map<string, MechanicBlock>();
    for (const block of blocks) {
        if (byId.has(block.id)) throw new Error(`mechanic block ${block.id} is declared twice`);
        byId.set(block.id, block);
    }
    return byId;
};

/**
 * An array registry: each slot becomes the block's items (none, one or several), then the items of
 * every block without a slot, in block order.
 *
 * With `keyOf`, a slot may name one item by its key (`mechanicBlockSlot(id, key)`), for a block whose
 * items stood apart in the legacy list: each part slot becomes that one item, and the block's items
 * no part names follow the legacy list, in block order.
 */
export const assembleList = <T>(
    registry: string,
    legacy: ReadonlyArray<T | MechanicBlockSlot>,
    blocks: readonly MechanicBlock[],
    itemsOf: (block: MechanicBlock) => readonly T[],
    keyOf?: (item: T) => string
): T[] => {
    const byId = blockById(blocks);
    const slotted = new Set<string>();
    const parted = new Map<string, Set<string>>();
    const out: T[] = [];
    for (const entry of legacy) {
        if (!isMechanicBlockSlot(entry)) {
            out.push(entry);
            continue;
        }
        const id = entry.mechanicBlockSlot;
        const block = byId.get(id);
        if (!block) throw new Error(`${registry}: a slot names ${id}, which has no block in src/mechanics`);
        if (entry.part !== undefined) {
            if (!keyOf) throw new Error(`${registry}: ${id} is slotted by part (${entry.part}), which this registry does not take`);
            if (slotted.has(id)) throw new Error(`${registry}: ${id} is slotted whole and by parts`);
            const parts = parted.get(id) ?? new Set<string>();
            if (parts.has(entry.part)) throw new Error(`${registry}: ${id}'s part ${entry.part} is slotted twice`);
            const item = itemsOf(block).find((candidate) => keyOf(candidate) === entry.part);
            if (item === undefined) throw new Error(`${registry}: a slot names ${id}'s part ${entry.part}, which its block does not have`);
            parts.add(entry.part);
            parted.set(id, parts);
            out.push(item);
            continue;
        }
        if (slotted.has(id)) throw new Error(`${registry}: ${id} is slotted twice`);
        if (parted.has(id)) throw new Error(`${registry}: ${id} is slotted whole and by parts`);
        slotted.add(id);
        const items = itemsOf(block);
        if (items.length === 0) throw new Error(`${registry}: ${id} is slotted but its block puts nothing in this registry`);
        out.push(...items);
    }
    for (const block of blocks) {
        if (slotted.has(block.id)) continue;
        const parts = parted.get(block.id);
        out.push(...(parts && keyOf ? itemsOf(block).filter((item) => !parts.has(keyOf(item))) : itemsOf(block)));
    }
    return out;
};

/**
 * A record registry: a slot's value becomes the block's value under the same key, and every block
 * without a slot adds its own entry at the end. A block contributing nothing to this record (a
 * census exemption, say, when this is the counter map) must not be slotted in it.
 */
export const assembleRecord = <V>(
    registry: string,
    legacy: Readonly<Record<string, V | MechanicBlockSlot>>,
    blocks: readonly MechanicBlock[],
    entryOf: (block: MechanicBlock) => readonly [key: string, value: V] | null
): Record<string, V> => {
    const byId = blockById(blocks);
    const slotted = new Set<string>();
    const out: Record<string, V> = {};
    for (const [key, value] of Object.entries(legacy)) {
        if (!isMechanicBlockSlot(value)) {
            out[key] = value;
            continue;
        }
        const id = value.mechanicBlockSlot;
        const block = byId.get(id);
        if (!block) throw new Error(`${registry}: the slot at ${key} names ${id}, which has no block in src/mechanics`);
        if (slotted.has(id)) throw new Error(`${registry}: ${id} is slotted twice`);
        const entry = entryOf(block);
        if (!entry) throw new Error(`${registry}: ${id} is slotted at ${key} but its block puts nothing in this registry`);
        if (entry[0] !== key) throw new Error(`${registry}: ${id} is slotted at ${key} but its block's key is ${entry[0]}`);
        slotted.add(id);
        out[key] = entry[1];
    }
    for (const block of blocks) {
        if (slotted.has(block.id)) continue;
        const entry = entryOf(block);
        if (!entry) continue;
        if (entry[0] in out) throw new Error(`${registry}: ${block.id} adds ${entry[0]}, which the registry already has`);
        out[entry[0]] = entry[1];
    }
    return out;
};
