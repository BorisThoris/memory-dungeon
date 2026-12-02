/**
 * Mechanic blocks: one declarative file per game mechanic for everything the repo's bookkeeping
 * says about it (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 *
 * A mechanic used to be described again in eight shared files: the interaction graph, the
 * refinement ledger, the census map, the mechanic count, the test hall, the Codex, the soak and the
 * locale catalogs. A block holds the first seven facets in one place; the registries assemble
 * themselves from the legacy data plus the blocks (`assemble.ts`), and `yarn mechanics:sync` writes
 * the block's node and edges into the graph JSON that the docs scripts read by path.
 *
 * A block is bookkeeping, not rules: the rules module, the `RunState` fields, the mutator id and
 * the schedule stay in `src/shared` where the game reads them. This file and every `mechanic.ts`
 * are imported by the shipping Codex, so they import types and `tr` only - never `node:` or
 * `scripts/`.
 */
import type { MutatorId } from '../shared/contracts';
import type { GameplayInteractionEdge, GameplayInteractionMechanic } from '../shared/gameplay-interaction-graph';
import type { CodexCoreTopic, MutatorDefinition } from '../shared/mechanics-encyclopedia';
import type { SystemRefinementEntry } from '../shared/system-refinement-ledger';

/** How the occupancy census answers for the mechanic: exactly one of the three. */
export type MechanicBlockCensus =
    /** Counter ids in `SYSTEM_OCCUPANCY_COUNTERS` (`system-occupancy-simulation.ts`). */
    | { readonly counters: readonly string[] }
    /** Counter ids in `DEEP_OCCUPANCY_COUNTERS` (`deep-census.ts`), for mechanics dealt past floor 24. */
    | { readonly deepCounters: readonly string[] }
    /** Why nothing can count it: over 40 characters, ending with a full stop, re-read at `generation`. */
    | { readonly exemption: { readonly generation: number; readonly reason: string } };

/** Where the test hall walks the mechanic. */
export type MechanicBlockHall =
    /**
     * Room ids that belong to this mechanic. Rooms written in the block's own `hall.ts` (exported as
     * `rooms`) must all be listed; an id may also name a room still in `test-hall-rooms.ts`.
     */
    | { readonly rooms: readonly string[] }
    /** No room can stand in for it (it acts before a board or after a run): where it is checked instead. */
    | { readonly checkedElsewhere: string };

/** The Codex lists a topic can join (`mechanics-encyclopedia.ts`). */
export type MechanicBlockCodexList = 'core' | 'power' | 'scoring' | 'settings' | 'pickup_and_board' | 'contract' | 'featured_run';

/** A Codex entry written somewhere else: in `mechanics-encyclopedia.ts`, or in another block. */
export type MechanicBlockCodexRef =
    | { readonly mutator: MutatorId }
    | { readonly list: MechanicBlockCodexList; readonly topic: string };

/** What the Codex says about it. Copy is written with `tr.s('...')` literals so `yarn i18n:extract` finds it. */
export type MechanicBlockCodex =
    | { readonly mutator: { readonly id: MutatorId; readonly title: string; readonly description: string } }
    | { readonly topic: { readonly list: MechanicBlockCodexList; readonly entry: CodexCoreTopic } }
    /**
     * The entries that tell the player about it are written elsewhere: one shared with other
     * mechanics, one a `tr` template over rule constants (which a block may not import), or one of
     * several. `mechanics:check` verifies each is in the assembled Codex.
     */
    | { readonly see: readonly MechanicBlockCodexRef[] }
    | { readonly none: string };

/** The whole-run soak (`run-soak.ts`): names of the invariants the block's `soak.ts` adds. */
export interface MechanicBlockSoak {
    readonly invariants: readonly string[];
}

export interface MechanicBlockDefinition {
    /** The interaction-graph id, `<family>.<name>`; the block lives in `src/mechanics/<name>/`. */
    readonly id: string;
    /** The graph node, written into `gameplay-interaction-graph-data.json` by `yarn mechanics:sync`. */
    readonly node: Omit<GameplayInteractionMechanic, 'id'>;
    /**
     * Every graph edge that touches this mechanic, incoming ones included. An edge between two
     * block mechanics is declared by exactly one of them.
     */
    readonly edges: readonly GameplayInteractionEdge[];
    /** The refinement ledger entry (`system-refinement-ledger.ts`). */
    readonly ledger: Omit<SystemRefinementEntry, 'id'>;
    readonly census: MechanicBlockCensus;
    readonly hall: MechanicBlockHall;
    readonly codex: MechanicBlockCodex;
    readonly soak?: MechanicBlockSoak;
}

export type MechanicBlock = MechanicBlockDefinition;

/** Declares a block. An identity function, so the object literal is checked against the type. */
export const defineMechanic = (block: MechanicBlockDefinition): MechanicBlock => block;

/**
 * Marks where a migrated mechanic's entry used to sit in a legacy registry, so the assembled
 * registry keeps its order (the appendix prints the ledger in array order). New mechanics need no
 * slot: their entries are appended.
 */
export interface MechanicBlockSlot {
    readonly mechanicBlockSlot: string;
    /**
     * One item of the block's, by its key (a hall room's id), for a block whose items stood apart in
     * the legacy list. A block is slotted whole or by parts, never both; items no part names follow
     * the legacy list like a new block's.
     */
    readonly part?: string;
}

export const mechanicBlockSlot = (id: string, part?: string): MechanicBlockSlot =>
    part === undefined ? { mechanicBlockSlot: id } : { mechanicBlockSlot: id, part };

export const isMechanicBlockSlot = (value: unknown): value is MechanicBlockSlot =>
    typeof value === 'object' && value !== null && typeof (value as MechanicBlockSlot).mechanicBlockSlot === 'string';

/** The block's ledger entry as the ledger stores it. */
export const blockLedgerEntry = (block: MechanicBlock): SystemRefinementEntry => ({ id: block.id, ...block.ledger });

/** The block's graph node as the graph JSON stores it. */
export const blockGraphNode = (block: MechanicBlock): GameplayInteractionMechanic => ({ id: block.id, ...block.node });

/** The block's mutator Codex entry, if it has one. */
export const blockMutatorCodex = (block: MechanicBlock): MutatorDefinition | null =>
    'mutator' in block.codex ? { ...block.codex.mutator } : null;
