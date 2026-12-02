# Mechanic blocks

**Status:** in use since 2026-12-02. Every mechanic in the interaction graph lives in a block (95:
`board.lantern_light` first, the other 94 moved by `yarn mechanics:migrate --batch` the same day).
The legacy registries still hold the slots that keep their order, the entries that belong to no
single mechanic, the rooms that stay in `test-hall-rooms.ts` and the soak invariants (see
[What is left](#what-is-left)).

## Why

Every mechanic is described again in about eight shared files: the interaction graph JSON, the
refinement ledger, the census map and its count test, the test hall, the Codex, the soak and the
locale catalogs. Measured on 2026-12-02, recent mechanic commits touched 18 to 46 files, and the
"every mechanic in the graph must also have" list in `CLAUDE.md` was a checklist agents worked
through by hand. Those shared files are also the hottest merge spots when several agents work at
once.

A **mechanic block** is one declarative file per mechanic that holds all of that bookkeeping. The
registries build themselves from the legacy data plus the blocks. One command checks that everything
agrees, and one command scaffolds a new mechanic.

A block is bookkeeping, not rules. The rules module, the `RunState` fields, the `MutatorId`, the
schedule and the HUD stay in `src/shared` and `src/renderer` as before.

## The format

```
src/mechanics/
  define.ts            the types, defineMechanic, mechanicBlockSlot
  assemble.ts          assembleList / assembleRecord (legacy literal + blocks -> registry)
  index.ts             GENERATED: MECHANIC_BLOCKS
  hall-index.ts        GENERATED: BLOCK_HALL_ROOMS, type BlockHallRoomId
  soak-index.ts        GENERATED: BLOCK_SOAK_INVARIANTS
  mechanic-blocks.test.ts
  <name>/
    mechanic.ts        export default defineMechanic({...})   (pure data + tr.s copy)
    hall.ts            export const rooms: readonly TestHallRoom[]   (optional)
    soak.ts            export const invariants: Record<string, SoakCheck>   (optional)
```

`<name>` is the part of the graph id after the family: `board.lantern_light` lives in
`src/mechanics/lantern_light/`.

`hall.rooms` lists every room that names the mechanic: its own rooms in `hall.ts`, and by id the
rooms that stay in `test-hall-rooms.ts` (shared with other mechanics, or built with a helper that
lives there). `codex.see` names Codex entries written elsewhere: one several mechanics share, one
written as a `tr` template over rule constants (a block may not import them, and turning a template
into `tr.s` would change its locale key), or one of several a mechanic has. `mechanics:check`
verifies that each named entry is in the assembled Codex.

```ts
export default defineMechanic({
    id: 'board.lantern_light',
    node: { label, kind, role, evidence, reads, writes, enables, blocks, softlockGuards, tests },
    edges: [ /* every edge touching it, incoming ones too */ ],
    ledger: { counter?, verdict, generation, present?, gone?, note },
    census: { counters: [...] } | { deepCounters: [...] } | { exemption: { generation, reason } },
    hall: { rooms: ['lantern'] } | { checkedElsewhere: '...' },
    codex: { mutator: { id, title: tr.s('...'), description: tr.s('...') } }
         | { topic: { list: 'pickup_and_board' | 'power' | ..., entry: { id, title, description } } }
         | { see: [{ mutator: 'id' } | { list: 'scoring', topic: 'sys_x' }, ...] }
         | { none: 'why the Codex has nothing on it' },
    soak?: { invariants: ['names exported by soak.ts'] }
});
```

| Facet | Feeds | Was written in |
| --- | --- | --- |
| `node`, `edges` | `gameplay-interaction-graph-data.json` (via `yarn mechanics:sync`) | the JSON, by hand |
| `ledger` | `SYSTEM_REFINEMENT_LEDGER` (and so the appendix) | `system-refinement-ledger.ts` |
| `census` | `MECHANIC_CENSUS_COUNTERS` / `MECHANIC_DEEP_CENSUS_COUNTERS` / `MECHANIC_CENSUS_EXEMPTIONS` | `scripts/mechanic-accountability.ts` |
| mechanic count | `mechanic-accountability.test.ts` counts the blocks (no legacy row is left) | the test, by hand |
| `hall` + `hall.ts` | `TEST_HALL_ROOMS`, `TestHallRoomId`, `TEST_HALL_CHECKED_ELSEWHERE` | `test-hall-rooms.ts` |
| `codex` | `MUTATOR_CATALOG` or one of the seven topic lists | `mechanics-encyclopedia.ts` |
| copy | `src/locales/*.json` through `yarn i18n:extract` (the `tr.s('...')` literals are found in `src/**`) | the same |
| `soak` + `soak.ts` | `SOAK_INVARIANTS` | `run-soak.ts` |

Each `mechanic.ts` is imported by the shipping Codex, so it imports only types, `defineMechanic` and
`tr`. Never `node:` or `scripts/`. Hall rooms build with `room()` from `src/shared/test-hall-kit.ts`,
which was split out of `test-hall-rooms.ts` so a block's `hall.ts` does not import the file that
imports it.

## How the registries are assembled (the hybrid, and why)

Three options were weighed:

1. **A build-time generator that writes every registry.** This keeps every consumer unchanged.
   But it makes the TS registries generated files, so an agent edits a block and then has to
   remember to regenerate five files. It also turns the hot files into machine output nobody can
   hand-edit.
2. **Registries that import blocks at runtime only** (`import.meta.glob` or an index). This keeps
   the TS side simple, but it cannot cover the graph: `import.meta.glob` is Vite-only, and `scripts/mechanic-accountability.ts`, the soak and the
   sims run under tsx. `scripts/system-diagrams.mjs` and `scripts/ai-repo-model.mjs` also read
   the graph JSON **by path**, so the JSON has to stay a complete file.
3. **The hybrid. Chosen.**
   - **The graph JSON is generated for block mechanics.** `yarn mechanics:sync` writes each block's
     node over the node with its id where it already stands, or appends it to `mechanics`. A
     declared edge that is already present stays where it is; a new one is appended to `edges`.
     An edge that touches a block mechanic but that no block declares is removed, because the
     block is the only place that mechanic's edges are written.
   - The file is re-serialised with `JSON.stringify(_, null, 4)`. The sync refuses to write if the
     file is not already in that form, so a block that matches the JSON leaves it
     **byte-identical**, and a new block is a pure append (plus a comma on the previous last item).
     The JSON is never rewritten wholesale by hand.
   - Edges are compared as a multiset on the full `{source, target, kind, label}`, because the
     graph holds one pair of identical edges.
   - **The TS registries import an explicit generated index** (`src/mechanics/index.ts`, written by
     `mechanics:sync` and `new:mechanic`, verified by `mechanics:check`). Each registry wraps its
     legacy literal: `assembleList('the refinement ledger', [...legacy...], MECHANIC_BLOCKS, block =>
     [blockLedgerEntry(block)])`.
   - **Slots keep the order.** The appendix prints the ledger in array order, and the hall and
     Codex lists are ordered too. So a migrated mechanic leaves `mechanicBlockSlot('board.x')`
     exactly where its entry was, and the assembler puts the block's entry there. A new block needs
     no slot: its entries are appended. A slot naming no block, a block slotted twice, or a slot
     whose block contributes nothing throws when the registry loads.
   - **Part slots** keep the order of rooms that stood apart. A mechanic whose rooms were not next
     to each other in the hall (a feat room far from its main rooms) leaves
     `mechanicBlockSlot('board.x', 'room-id')` where each stood; `assembleList` takes a `keyOf` for
     this (the hall passes the room id). A block is slotted whole or by parts, never both, and a room
     no part names (a new one) follows the legacy list.

The result: every existing test, gate and generated doc keeps reading the same registries in the
same order, and an agent touches one folder.

## The commands

| Command | What it does |
| --- | --- |
| `yarn new:mechanic <family>.<name> [--mutator <MutatorId>] [--dry-run]` | Writes `src/mechanics/<name>/mechanic.ts` and `hall.ts`, then regenerates the indexes. Every placeholder carries `TODO(scaffold)`, and the hall room's only step returns `TODO(scaffold): this room is not written yet`, so `test-hall-rooms.test.ts` and `mechanics:check` fail until it is written. |
| `yarn mechanics:sync` | Regenerates the three indexes, then writes the blocks' nodes and edges into the graph JSON (in place, or appended). |
| `yarn mechanics:check` | Lists every inconsistency in plain words and exits 1 if there is one. `src/mechanics/mechanic-blocks.test.ts` runs the same check in the full `yarn vitest run`. |
| `yarn mechanics:migrate <family>.<name> [--mutator <id> \| --topic <list>:<id> \| --see <ref>,... \| --codex-none "<why>"] [--dry-run]` | Moves one legacy mechanic into a block (see below). `--batch <file.json>` takes an array of `{ id, mutator?, topic?, see?, codexNone? }` and moves them in order. |

What `mechanics:check` checks, per block:

- **The block itself.** The indexes are fresh. The id has the form `<family>.<name>`, the folder
  matches it, and `node.kind` is a real kind. No `TODO(scaffold)` is left. Every evidence and test
  file exists.
- **The graph.** The JSON matches the block, edge for edge. Every edge touches its block and is
  declared once, and every edge endpoint is a mechanic. Every field the block writes is read by
  some mechanic.
- **The ledger.** There is exactly one assembled entry. Its generation is at or after the sweep,
  and its note is a full sentence. It carries evidence (a counter, `present` or `gone`). The
  `present` tokens exist in live source and the `gone` tokens do not; the corpus is the one
  `system-refinement-ledger.test.ts` uses, with block files excluded like the ledger itself. The
  counter exists.
- **The census.** Every named counter exists in its census. An exemption is over 40 characters,
  ends with a full stop and is re-read at or after the exemption sweep. The assembled maps answer
  for the mechanic exactly once.
- **The hall.** The listed rooms exist and name the mechanic. The block's own rooms are walked at
  their own seed and at `TEST_HALL_RESEEDS`, and are all listed. The mechanic is walked at least
  `MIN_TEST_HALL_CHECKS` times, unless it is checked elsewhere.
- **The Codex.** The mutator id is in `MUTATOR_IDS`, and the assembled catalog carries the entry.
  Every string is in `src/locales/en.json`; if not, the message says to run `yarn i18n:extract`.
  Every `MUTATOR_IDS` entry has a Codex entry from either source.
- **The soak.** `soak.invariants` and the block's `soak.ts` agree.
- **Slots.** Every slot names a block.

## Migration (blocks and legacy data coexist)

`yarn mechanics:migrate board.lantern_light --mutator lantern_light` did the proof migration.
The script:

1. Reads the node and every edge touching it from the graph JSON, skipping edges another block
   already declares.
2. Finds the ledger entry, the census row or exemption, the hall's checked-elsewhere line and,
   with `--mutator`, the `MUTATOR_CATALOG` entry. It finds them with the TypeScript AST and cuts
   them **by span**: the property text is copied into the block verbatim, comments above it
   included, and a `mechanicBlockSlot(id)` replaces it in the legacy file.
3. Moves the rooms whose `graphMechanicIds` is exactly `[id]`, if they build only with the kit or
   imported helpers, into `hall.ts`, with their imports rewritten (type-only names stay type-only)
   and the imports only they used pruned from the hall. It drops their ids from the
   `TestHallRoomId` union. Rooms that stood together leave one slot; rooms that stood apart leave a
   part slot each. Rooms that lean on a helper local to `test-hall-rooms.ts` stay there, and the
   note names the helper. `hall.rooms` lists every room naming the mechanic, read from the
   assembled hall, so rooms a helper builds (the feat rooms) are named too.
4. The Codex: `--mutator <id>` moves a `MUTATOR_CATALOG` entry, `--topic <list>:<id>` moves a topic
   out of its list, `--see mutator:<id>,<list>:<id>` names entries that stay where they are, and
   `--codex-none "<why>"` says why there is none. It refuses to move copy that is not plain `tr.s`
   literals (a `tr` template or a constant), and says to use `--see`.
5. Writes `mechanic.ts`, regenerates the indexes, and leaves `mechanics:sync` to confirm that the
   JSON does not change.

**Edges go to the first block migrated.** A block declares every edge touching it that no block
declares yet, and an edge is declared once. So the hubs (the HUD, the turn resolution, the command
core, the floor clear, the run flow, the score economy) were migrated last: migrated first, the HUD
would have declared all eighty `displays` edges.

**The checks and boards the rooms share** (`expectAll`, `statusIs`, `realmRun`, `colossusRoom` and 61
more) moved verbatim from `test-hall-rooms.ts` into `test-hall-kit.ts` before the migration, so a
block's `hall.ts` can import them. `matchPaysBeside` stays: it walks a step with `playTestHallStep`,
and the kit importing the hall would be a cycle; the rooms that use it stay in the hall.

It does not move soak invariants: they are keyed by sentence rather than by mechanic, lean on
helpers local to `run-soak.ts`, and the blocks' invariants are appended after the legacy ones, so
moving one would reorder the soak's report.

**The proof.** Before and after the lantern migration, a script dumped every assembled registry:
the ledger in order, all three census maps and the accountability audit, the hall rooms in order
with their walks at every seed, the checked-elsewhere list, `MUTATOR_CATALOG` and its key order,
`ENCYCLOPEDIA_VERSION`, the soak invariant names and the graph. The two dumps are identical, and
the graph JSON, the appendix and the locale catalogs are byte-identical.

The full migration was proved the same way after every batch of about ten, with the dump extended
to the seven Codex topic lists, the achievement catalog, the census maps' key order and a hash of
each room's built board and of its `build` and `expect` source. (tsx prints a call to an imported
helper as `(0, import_x.name)(...)` and renames a shadowed parameter `tile` to `tile2`, so the source
hashes strip those first.) Each batch regenerated the graph JSON (`mechanics:sync`), the locales
(`i18n:extract`), the appendix and its snapshot before hashing them.

## What is left

- **Rooms still in the hall.** A room shared by several mechanics stays in `test-hall-rooms.ts`,
  and so does a room built by a helper there (the feat rooms, the camp rooms) or one that uses
  `matchPaysBeside`. The blocks name them in `hall.rooms`.
- **Codex entries still in the encyclopedia.** A topic several mechanics share, or one written as a
  `tr` template over rule constants, stays in `mechanics-encyclopedia.ts`, and the blocks name it in
  `codex.see`. Moving a template would mean letting a block import rule modules.
- **Soak invariants** stay in `run-soak.ts` (see above). **Soak counters**, the `SoakReport` tallies
  such as stop choices and relic buys, are not a facet yet either.
- **The assemblers stay.** The legacy literals now hold mostly slots, but the slots are what keep
  the printed order (the ledger in the appendix, the hall, the Codex lists), and `MECHANIC_BLOCKS` is
  in folder order. Replacing a registry with a plain `MECHANIC_BLOCKS.map(...)` would reorder it.
- Mechanics that share one census counter (the chain, the chunk and Fever) need their slots
  placed with care. The assembler allows it: each block names its own counters.
- Removing a block mechanic means deleting its folder and its node. Sync cannot tell a deleted
  block from a legacy node, so the node goes by hand (or by a future `mechanics:remove`).
- To drop the slots, a registry would need its own order (an explicit id list, or a sort the
  printed outputs agree to), and the snapshot and appendix would move once.
