/**
 * The tooling behind mechanic blocks (`docs/internal-wiki/MECHANIC_BLOCKS.md`): the generated
 * indexes, the graph JSON sync, the consistency check, the scaffold and the migration.
 *
 *   yarn mechanics:check            every inconsistency between the blocks and the registries, in words
 *   yarn mechanics:sync             regenerate src/mechanics/*-index.ts and write the blocks' nodes and
 *                                   edges into the graph JSON (in place, or appended)
 *   yarn new:mechanic <id>          scaffold src/mechanics/<name>/ (mechanic.ts + a hall room that
 *                                   fails until written); --mutator <id> for a mutator; --dry-run
 *   yarn mechanics:migrate <id>     move a legacy mechanic into a block; its Codex facet from --mutator <id>,
 *                                   --topic <list>:<id>, --see <refs> or --codex-none "<why>"; --batch
 *                                   <file.json> for a list of them; --dry-run prints what would change
 *
 * The block files are plain data the game imports; everything that touches the disk is here.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

import type { MechanicBlock, MechanicBlockCodexList } from '../src/mechanics/define';
import type { GameplayInteractionEdge, GameplayInteractionMechanic } from '../src/shared/gameplay-interaction-graph';

export const ROOT = resolve(import.meta.dirname, '..');
export const MECHANICS_DIR = 'src/mechanics';
export const GRAPH_PATH = 'src/shared/gameplay-interaction-graph-data.json';
/** Every placeholder the scaffold writes carries this, and `mechanics:check` fails while one is left. */
export const SCAFFOLD_MARK = 'TODO(scaffold)';

const NODE_KEYS = ['id', 'label', 'kind', 'role', 'evidence', 'reads', 'writes', 'enables', 'blocks', 'softlockGuards', 'tests'] as const;
const EDGE_KEYS = ['source', 'target', 'kind', 'label'] as const;
const MECHANIC_KINDS = new Set([
    'board', 'trait', 'power', 'core', 'economy', 'feedback', 'findable', 'hazard', 'inventory', 'persistence',
    'progression', 'simulation', 'stats', 'objective', 'safety'
]);

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');

// ---- Discovery and the generated indexes ---------------------------------------------------------

export interface BlockFolder {
    /** The folder under src/mechanics: the part of the id after the family. */
    readonly name: string;
    /** The graph id, read from the block's `id:` without running it. */
    readonly id: string | null;
    readonly hasHall: boolean;
    readonly hasSoak: boolean;
    /** Room ids in the block's `hall.ts`, read from its `rooms` array without running it. */
    readonly hallRoomIds: readonly string[];
}

const parse = (path: string, text: string): ts.SourceFile => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const stringProp = (object: ts.ObjectLiteralExpression, name: string): string | null => {
    for (const prop of object.properties) {
        if (ts.isPropertyAssignment(prop) && propName(prop) === name && ts.isStringLiteralLike(prop.initializer)) return prop.initializer.text;
    }
    return null;
};

const propName = (prop: ts.ObjectLiteralElementLike): string | null => {
    const name = prop.name;
    if (!name) return null;
    if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) return name.text;
    return null;
};

const walk = (node: ts.Node, visit: (node: ts.Node) => void): void => {
    visit(node);
    node.forEachChild((child) => walk(child, visit));
};

const blockIdFromSource = (path: string, text: string): string | null => {
    let id: string | null = null;
    walk(parse(path, text), (node) => {
        if (id === null && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'defineMechanic') {
            const arg = node.arguments[0];
            if (arg && ts.isObjectLiteralExpression(arg)) id = stringProp(arg, 'id');
        }
    });
    return id;
};

const hallRoomIdsFromSource = (path: string, text: string): string[] => {
    const ids: string[] = [];
    walk(parse(path, text), (node) => {
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'rooms' && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
            for (const element of node.initializer.elements) {
                if (ts.isObjectLiteralExpression(element)) {
                    const id = stringProp(element, 'id');
                    if (id) ids.push(id);
                }
            }
        }
    });
    return ids;
};

export const discoverBlockFolders = (root = ROOT): BlockFolder[] => {
    const dir = join(root, MECHANICS_DIR);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, 'mechanic.ts')))
        .sort()
        .map((name) => {
            const mechanicPath = join(dir, name, 'mechanic.ts');
            const hallPath = join(dir, name, 'hall.ts');
            return {
                name,
                id: blockIdFromSource(mechanicPath, readFileSync(mechanicPath, 'utf8')),
                hasHall: existsSync(hallPath),
                hasSoak: existsSync(join(dir, name, 'soak.ts')),
                hallRoomIds: existsSync(hallPath) ? hallRoomIdsFromSource(hallPath, readFileSync(hallPath, 'utf8')) : []
            };
        });
};

const identifierFor = (name: string): string => name.replace(/[^a-zA-Z0-9]+(.)/gu, (_, c: string) => c.toUpperCase()).replace(/^[^a-zA-Z_]/u, '_$&');

const GENERATED = '// Generated by `yarn mechanics:sync` from the folders in src/mechanics (docs/internal-wiki/MECHANIC_BLOCKS.md). Do not edit.\n';

/** The three generated index files, by repo path. */
export const renderIndexes = (folders: readonly BlockFolder[]): Record<string, string> => {
    const blocks = folders.map((folder) => ({ ...folder, ident: identifierFor(folder.name) }));
    const index = [
        GENERATED,
        "import type { MechanicBlock } from './define';",
        ...blocks.map((block) => `import ${block.ident} from './${block.name}/mechanic';`),
        '',
        '/** Every mechanic block, in folder order. */',
        `export const MECHANIC_BLOCKS: readonly MechanicBlock[] = [${blocks.map((block) => block.ident).join(', ')}];`,
        ''
    ];
    const halls = blocks.filter((block) => block.hasHall);
    const roomIds = halls.flatMap((block) => block.hallRoomIds);
    const hall = [
        GENERATED,
        "import type { TestHallRoom } from '../shared/test-hall-rooms';",
        ...halls.map((block) => `import { rooms as ${block.ident}Rooms } from './${block.name}/hall';`),
        '',
        "/** Each block's own test hall rooms, by mechanic id. */",
        `export const BLOCK_HALL_ROOMS: Readonly<Record<string, readonly TestHallRoom[]>> = {${halls.length ? '\n' + halls.map((block) => `    '${block.id ?? block.name}': ${block.ident}Rooms`).join(',\n') + '\n' : ''}};`,
        '',
        '/** The ids of those rooms, joined to `TestHallRoomId`. */',
        `export type BlockHallRoomId = ${roomIds.length ? roomIds.map((id) => `'${id}'`).join(' | ') : 'never'};`,
        ''
    ];
    const soaks = blocks.filter((block) => block.hasSoak);
    const soak = [
        GENERATED,
        "import type { SoakCheck } from '../shared/run-soak';",
        ...soaks.map((block) => `import { invariants as ${block.ident}Invariants } from './${block.name}/soak';`),
        '',
        "/** The blocks' whole-run soak invariants, merged into `SOAK_INVARIANTS`. */",
        `export const BLOCK_SOAK_INVARIANTS: Readonly<Record<string, SoakCheck>> = {${soaks.length ? '\n' + soaks.map((block) => `    ...${block.ident}Invariants`).join(',\n') + '\n' : ''}};`,
        ''
    ];
    return {
        [`${MECHANICS_DIR}/index.ts`]: index.join('\n'),
        [`${MECHANICS_DIR}/hall-index.ts`]: hall.join('\n'),
        [`${MECHANICS_DIR}/soak-index.ts`]: soak.join('\n')
    };
};

// ---- The graph JSON ---------------------------------------------------------------------------

interface GraphData {
    version: number;
    mechanics: GameplayInteractionMechanic[];
    edges: GameplayInteractionEdge[];
    coverage: unknown;
}

const ordered = <T extends object>(value: T, keys: readonly string[]): T => {
    const out: Record<string, unknown> = {};
    for (const key of keys) out[key] = (value as Record<string, unknown>)[key];
    for (const key of Object.keys(value)) if (!(key in out)) out[key] = (value as Record<string, unknown>)[key];
    return out as T;
};

const canonicalNode = (block: MechanicBlock): GameplayInteractionMechanic =>
    ordered({ id: block.id, ...block.node, evidence: [...block.node.evidence], reads: [...block.node.reads], writes: [...block.node.writes], enables: [...block.node.enables], blocks: [...block.node.blocks], softlockGuards: [...block.node.softlockGuards], tests: [...block.node.tests] }, NODE_KEYS);

const canonicalEdge = (edge: GameplayInteractionEdge): GameplayInteractionEdge => ordered({ ...edge }, EDGE_KEYS);

const edgeKey = (edge: GameplayInteractionEdge): string => JSON.stringify(canonicalEdge(edge));

const describeEdge = (edge: GameplayInteractionEdge): string => `${edge.source} -${edge.kind}-> ${edge.target} ("${edge.label}")`;

const stringifyGraph = (data: GraphData): string => `${JSON.stringify(data, null, 4)}\n`;

export interface GraphSyncResult {
    readonly text: string;
    /** What the sync changed, in words; empty when the JSON already matched the blocks. */
    readonly changes: readonly string[];
    /** Problems the sync cannot resolve by writing (an edge two blocks declare, an edge not touching its block). */
    readonly problems: readonly string[];
}

/**
 * Writes the blocks' nodes and edges into the graph JSON text. A block's node replaces the node
 * with its id where it stands, or is appended to `mechanics`; a declared edge already present stays
 * where it is, a new one is appended to `edges`; an edge touching a block mechanic that no block
 * declares is removed, because the block is where that mechanic's edges are written. Everything else
 * in the file is untouched, so a block that matches the JSON leaves it byte-identical.
 */
export const syncGraphText = (text: string, blocks: readonly MechanicBlock[]): GraphSyncResult => {
    const data = JSON.parse(text) as GraphData;
    if (stringifyGraph(data) !== text.replace(/\r\n/gu, '\n')) {
        throw new Error(`${GRAPH_PATH} is not in JSON.stringify(_, null, 4) form, so writing it would reformat it; fix the file first`);
    }
    const changes: string[] = [];
    const problems: string[] = [];
    const blockIds = new Set(blocks.map((block) => block.id));

    for (const block of blocks) {
        const node = canonicalNode(block);
        const at = data.mechanics.findIndex((candidate) => candidate.id === block.id);
        if (at < 0) {
            data.mechanics.push(node);
            changes.push(`added the node ${block.id}`);
        } else if (JSON.stringify(data.mechanics[at]) !== JSON.stringify(node)) {
            const fields = NODE_KEYS.filter((key) => JSON.stringify(data.mechanics[at]![key]) !== JSON.stringify(node[key]));
            data.mechanics[at] = node;
            changes.push(`updated the node ${block.id} (${fields.join(', ')})`);
        }
    }

    // Declared edges as a multiset: the JSON holds one pair of identical edges.
    const declared = new Map<string, { edge: GameplayInteractionEdge; count: number; by: string[] }>();
    for (const block of blocks) {
        for (const edge of block.edges) {
            if (edge.source !== block.id && edge.target !== block.id) {
                problems.push(`${block.id} declares the edge ${describeEdge(edge)}, which does not touch it: an edge belongs to a block it touches`);
                continue;
            }
            const key = edgeKey(edge);
            const entry = declared.get(key) ?? { edge: canonicalEdge(edge), count: 0, by: [] };
            entry.count += 1;
            entry.by.push(block.id);
            declared.set(key, entry);
        }
    }
    for (const entry of declared.values()) {
        const owners = new Set(entry.by);
        if (owners.size > 1) problems.push(`the edge ${describeEdge(entry.edge)} is declared by ${[...owners].join(' and ')}: keep it in one of them`);
    }
    const remaining = new Map([...declared].map(([key, entry]) => [key, entry.count]));
    const kept: GameplayInteractionEdge[] = [];
    for (const edge of data.edges) {
        const touches = blockIds.has(edge.source) || blockIds.has(edge.target);
        if (!touches) {
            kept.push(edge);
            continue;
        }
        const key = edgeKey(edge);
        const left = remaining.get(key) ?? 0;
        if (left > 0) {
            remaining.set(key, left - 1);
            kept.push(edge);
        } else {
            changes.push(`removed the edge ${describeEdge(edge)}, which touches a block mechanic but no block declares it`);
        }
    }
    for (const [key, left] of remaining) {
        for (let i = 0; i < left; i += 1) {
            const edge = declared.get(key)!.edge;
            kept.push(edge);
            changes.push(`added the edge ${describeEdge(edge)}`);
        }
    }
    data.edges = kept;
    return { text: stringifyGraph(data), changes, problems };
};

// ---- Loading what the check reads -----------------------------------------------------------

const tryImport = async <T>(label: string, load: () => Promise<T>, issues: string[]): Promise<T | null> => {
    try {
        return await load();
    } catch (error) {
        issues.push(`${label} failed to load: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
};

/**
 * Source a player's build is made of, comments stripped, tests, the ledger and the block files
 * left out: the corpus `system-refinement-ledger.test.ts` greps a ledger entry's tokens in.
 */
const readLiveSource = (root: string): { path: string; text: string }[] => {
    const skipped = new Set(['node_modules', '.git', 'dist', 'dist-electron', 'coverage', 'release', 'test-results']);
    const files: string[] = [];
    const visit = (directory: string): void => {
        for (const entry of readdirSync(directory)) {
            if (skipped.has(entry)) continue;
            const full = join(directory, entry);
            if (statSync(full).isDirectory()) visit(full);
            else files.push(full);
        }
    };
    visit(join(root, 'src'));
    visit(join(root, 'scripts'));
    return files
        .map((file) => relative(root, file).split('\\').join('/'))
        .filter((path) => extname(path) === '.ts' || extname(path) === '.tsx')
        .filter((path) => !/\.test\.tsx?$/u.test(path))
        .filter((path) => path !== 'src/shared/system-refinement-ledger.ts')
        .filter((path) => !/^src\/mechanics\/[^/]+\/mechanic\.ts$/u.test(path))
        .map((path) => ({
            path,
            text: read(root, path)
                .replace(/\/\*[\s\S]*?\*\//gu, '')
                .replace(/(^|[^:])\/\/[^\n]*/gu, '$1')
        }));
};

const strings = (value: unknown, at: string, out: Array<[string, string]>): void => {
    if (typeof value === 'string') out.push([at, value]);
    else if (Array.isArray(value)) value.forEach((item, index) => strings(item, `${at}[${index}]`, out));
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) strings(item, at ? `${at}.${key}` : key, out);
};

type Encyclopedia = typeof import('../src/shared/mechanics-encyclopedia');

/** The assembled Codex topic list a block's `codex.topic.list` names. */
const codexTopicList = (encyclopedia: Encyclopedia, list: MechanicBlockCodexList): readonly { id: string; description: string }[] =>
    ({
        core: encyclopedia.CODEX_CORE_TOPICS,
        power: encyclopedia.ENCYCLOPEDIA_POWER_TOPICS,
        scoring: encyclopedia.ENCYCLOPEDIA_SCORING_AND_SURVIVAL_TOPICS,
        settings: encyclopedia.ENCYCLOPEDIA_SETTINGS_AND_ASSISTS_TOPICS,
        pickup_and_board: encyclopedia.ENCYCLOPEDIA_PICKUP_AND_BOARD_TOPICS,
        contract: encyclopedia.ENCYCLOPEDIA_CONTRACT_TOPICS,
        featured_run: encyclopedia.ENCYCLOPEDIA_FEATURED_RUN_TOPICS
    })[list];

/**
 * Whether the copy is a locale key, or several joined end to end: an entry written as
 * `tr.s('one paragraph. ') + tr.s('the next.')` is two keys, and its text is their concatenation.
 */
const composedOfKeys = (text: string, keys: Readonly<Record<string, string>>): boolean => {
    if (Object.prototype.hasOwnProperty.call(keys, text)) return true;
    const reachable = new Array<boolean>(text.length + 1).fill(false);
    reachable[0] = true;
    for (let start = 0; start < text.length; start += 1) {
        if (!reachable[start]) continue;
        for (let end = start + 1; end <= text.length; end += 1) {
            if (!reachable[end] && Object.prototype.hasOwnProperty.call(keys, text.slice(start, end))) reachable[end] = true;
        }
    }
    return reachable[text.length]!;
};

/** The `withBlockTopics(list, ...)` call each Codex list is written in, in mechanics-encyclopedia.ts. */
const CODEX_LISTS: readonly MechanicBlockCodexList[] = ['core', 'power', 'scoring', 'settings', 'pickup_and_board', 'contract', 'featured_run'];

// ---- The check ------------------------------------------------------------------------------

/**
 * Every inconsistency between the mechanic blocks and the registries they feed, one sentence each.
 * Empty means the blocks and everything assembled from them agree.
 */
export const checkMechanicBlocks = async (root = ROOT): Promise<string[]> => {
    const issues: string[] = [];

    // The generated indexes.
    const folders = discoverBlockFolders(root);
    for (const [path, want] of Object.entries(renderIndexes(folders))) {
        const have = existsSync(join(root, path)) ? read(root, path) : null;
        if (have !== want) issues.push(`${path} is stale (a block folder, hall.ts or soak.ts was added, renamed or removed): run yarn mechanics:sync`);
    }
    for (const folder of folders) {
        if (!folder.id) issues.push(`${MECHANICS_DIR}/${folder.name}/mechanic.ts has no defineMechanic({ id: '...' }) the tools can read`);
    }

    const blocksModule = await tryImport('src/mechanics/index.ts', () => import('../src/mechanics/index'), issues);
    if (!blocksModule) return issues;
    const blocks = blocksModule.MECHANIC_BLOCKS;
    const blockIds = new Set(blocks.map((block) => block.id));

    // Each block on its own.
    for (const block of blocks) {
        const where = block.id;
        const name = block.id.split('.').slice(1).join('.');
        if (!/^[a-z]+\.[a-z0-9_]+$/u.test(block.id)) issues.push(`${where}: the id must be <family>.<name> in lower case with underscores`);
        if (!folders.some((folder) => folder.name === name && folder.id === block.id)) issues.push(`${where}: the block must live in ${MECHANICS_DIR}/${name}/mechanic.ts`);
        if (!MECHANIC_KINDS.has(block.node.kind)) issues.push(`${where}: node.kind ${block.node.kind} is not a mechanic kind`);
        const placeholders: Array<[string, string]> = [];
        strings(block, '', placeholders);
        for (const [at, value] of placeholders) {
            if (value.includes(SCAFFOLD_MARK)) issues.push(`${where}: ${at} is still the scaffold's placeholder (${SCAFFOLD_MARK})`);
        }
        for (const file of [...block.node.evidence, ...block.node.tests]) {
            if (!existsSync(join(root, file))) issues.push(`${where}: the node names ${file}, which does not exist`);
        }
        if (block.node.evidence.length === 0) issues.push(`${where}: the node names no evidence file`);
        if (block.node.tests.length === 0) issues.push(`${where}: the node names no test file`);
    }

    // The graph JSON.
    const graphText = read(root, GRAPH_PATH);
    let graph: GraphData | null = null;
    try {
        const synced = syncGraphText(graphText, blocks);
        issues.push(...synced.problems);
        for (const change of synced.changes) issues.push(`${GRAPH_PATH} is out of date with the blocks: it needs ${change.replace(/^(added|updated|removed)/u, (verb) => ({ added: 'to add', updated: 'to update', removed: 'to remove' })[verb] ?? verb)}; run yarn mechanics:sync`);
        graph = JSON.parse(synced.text) as GraphData;
    } catch (error) {
        issues.push(error instanceof Error ? error.message : String(error));
    }
    if (graph) {
        const known = new Set(graph.mechanics.map((mechanic) => mechanic.id));
        for (const block of blocks) {
            for (const edge of block.edges) {
                for (const end of [edge.source, edge.target]) {
                    if (!known.has(end)) issues.push(`${block.id}: the edge ${describeEdge(edge)} names ${end}, which is not a mechanic in the graph`);
                }
            }
            const readers = new Set(graph.mechanics.filter((mechanic) => mechanic.id !== block.id).flatMap((mechanic) => mechanic.reads));
            for (const field of block.node.writes) {
                // A report or a plan is an output for a person or a gate, as the graph's own audit
                // (`gameplay-interaction-graph.ts`) allows.
                if (field.endsWith('Report') || field.endsWith('Plan')) continue;
                if (!readers.has(field) && !block.node.reads.includes(field)) issues.push(`${block.id}: it writes ${field}, which no mechanic in the graph reads`);
            }
        }
    }

    // The refinement ledger.
    const ledgerModule = await tryImport('src/shared/system-refinement-ledger.ts', () => import('../src/shared/system-refinement-ledger'), issues);
    const occupancy = await tryImport('src/shared/system-occupancy-simulation.ts', () => import('../src/shared/system-occupancy-simulation'), issues);
    const deep = await tryImport('src/shared/deep-census.ts', () => import('../src/shared/deep-census'), issues);
    const counterIds = new Set([...(occupancy?.SYSTEM_OCCUPANCY_COUNTERS ?? []), ...(deep?.DEEP_OCCUPANCY_COUNTERS ?? [])].map((counter) => counter.id));
    const live = readLiveSource(root);
    if (ledgerModule) {
        for (const block of blocks) {
            const entry = block.ledger;
            const assembled = ledgerModule.SYSTEM_REFINEMENT_LEDGER.filter((candidate) => candidate.id === block.id);
            if (assembled.length !== 1) issues.push(`${block.id}: the assembled ledger holds ${assembled.length} entries for it, not one (a legacy entry left behind?)`);
            if (entry.generation < ledgerModule.SYSTEM_REFINEMENT_SWEEP_GENERATION) issues.push(`${block.id}: ledger.generation ${entry.generation} is before the sweep (${ledgerModule.SYSTEM_REFINEMENT_SWEEP_GENERATION})`);
            if (entry.note.trim().length < 40 || !/[.!?)]$/u.test(entry.note.trim())) issues.push(`${block.id}: ledger.note must be at least a sentence (40 characters, ending with a full stop)`);
            if (!entry.counter && (entry.present?.length ?? 0) === 0 && (entry.gone?.length ?? 0) === 0) issues.push(`${block.id}: the ledger entry needs evidence a test can re-check: a counter, present tokens or gone tokens`);
            if (entry.counter && occupancy && deep && !counterIds.has(entry.counter)) issues.push(`${block.id}: ledger.counter ${entry.counter} is not a census counter`);
            for (const token of entry.present ?? []) {
                if (!live.some((file) => file.text.includes(token))) issues.push(`${block.id}: ledger.present says "${token}" is in the live game, and no source file outside tests, the ledger and the blocks has it`);
            }
            for (const token of entry.gone ?? []) {
                const found = live.filter((file) => file.text.includes(token)).map((file) => file.path);
                if (found.length > 0) issues.push(`${block.id}: ledger.gone says "${token}" is gone, and ${found.join(', ')} still has it`);
            }
        }
    }

    // The census.
    const accountability = await tryImport('scripts/mechanic-accountability.ts', () => import('./mechanic-accountability'), issues);
    for (const block of blocks) {
        const census = block.census;
        if ('counters' in census || 'deepCounters' in census) {
            const ids = 'counters' in census ? census.counters : census.deepCounters;
            if (ids.length === 0) issues.push(`${block.id}: census names no counter`);
            const pool = 'counters' in census ? occupancy?.SYSTEM_OCCUPANCY_COUNTERS : deep?.DEEP_OCCUPANCY_COUNTERS;
            for (const id of ids) {
                if (pool && !pool.some((counter) => counter.id === id)) issues.push(`${block.id}: census counter ${id} is not in ${'counters' in census ? 'SYSTEM_OCCUPANCY_COUNTERS' : 'DEEP_OCCUPANCY_COUNTERS'}`);
            }
        } else {
            const { reason, generation } = census.exemption;
            if (reason.length <= 40 || !reason.endsWith('.')) issues.push(`${block.id}: the census exemption must be argued in over 40 characters ending with a full stop`);
            if (accountability && generation < accountability.MECHANIC_CENSUS_EXEMPTION_SWEEP_GENERATION) issues.push(`${block.id}: the census exemption's generation ${generation} is before the sweep (${accountability.MECHANIC_CENSUS_EXEMPTION_SWEEP_GENERATION})`);
        }
        if (accountability) {
            const answers = [accountability.MECHANIC_CENSUS_COUNTERS, accountability.MECHANIC_DEEP_CENSUS_COUNTERS, accountability.MECHANIC_CENSUS_EXEMPTIONS].filter((record) => block.id in record).length;
            if (answers !== 1) issues.push(`${block.id}: the assembled census maps answer for it ${answers} times, not once (a legacy row left behind?)`);
        }
    }

    // The test hall.
    const hall = await tryImport('src/shared/test-hall-rooms.ts', () => import('../src/shared/test-hall-rooms'), issues);
    const hallIndex = await tryImport('src/mechanics/hall-index.ts', () => import('../src/mechanics/hall-index'), issues);
    if (hall && hallIndex) {
        const checks = hall.testHallChecksByMechanic();
        for (const block of blocks) {
            const own = hallIndex.BLOCK_HALL_ROOMS[block.id] ?? [];
            if ('checkedElsewhere' in block.hall) {
                if (block.hall.checkedElsewhere.trim().length < 40) issues.push(`${block.id}: hall.checkedElsewhere must say where it is checked, in a sentence`);
                if (own.length > 0) issues.push(`${block.id}: it says it is checked elsewhere but its hall.ts has rooms`);
                continue;
            }
            for (const roomId of block.hall.rooms) {
                const found = hall.TEST_HALL_ROOMS.find((candidate) => candidate.id === roomId);
                if (!found) issues.push(`${block.id}: hall room ${roomId} does not exist in the hall`);
                else if (!found.graphMechanicIds.includes(block.id)) issues.push(`${block.id}: hall room ${roomId} does not name ${block.id} in graphMechanicIds`);
            }
            for (const ownRoom of own) {
                if (!block.hall.rooms.includes(ownRoom.id)) issues.push(`${block.id}: its hall.ts writes the room ${ownRoom.id}, which hall.rooms does not list`);
                const walks = [null, ...(ownRoom.seedPinned ? [] : hall.TEST_HALL_RESEEDS)];
                for (const seed of walks) {
                    const report = hall.walkTestHallRoom(ownRoom, seed);
                    for (const failure of report.failures) issues.push(`${block.id}: hall room ${ownRoom.id}${seed === null ? '' : ` at seed ${seed}`} fails: ${failure}`);
                }
            }
            const walked = checks.get(block.id) ?? 0;
            if (walked < hall.MIN_TEST_HALL_CHECKS) issues.push(`${block.id}: the hall walks it ${walked} time(s); it needs ${hall.MIN_TEST_HALL_CHECKS} (a room that is not seed-pinned is walked three times)`);
        }
    }

    // The Codex.
    const encyclopedia = await tryImport('src/shared/mechanics-encyclopedia.ts', () => import('../src/shared/mechanics-encyclopedia'), issues);
    const contracts = await tryImport('src/shared/contracts.ts', () => import('../src/shared/contracts'), issues);
    const english = existsSync(join(root, 'src/locales/en.json')) ? (JSON.parse(read(root, 'src/locales/en.json')) as Record<string, string>) : {};
    for (const block of blocks) {
        const copy: string[] = [];
        if ('mutator' in block.codex) {
            const { id, title, description } = block.codex.mutator;
            if (contracts && !(contracts.MUTATOR_IDS as readonly string[]).includes(id)) issues.push(`${block.id}: codex.mutator.id ${id} is not in MUTATOR_IDS (contracts.ts)`);
            if (encyclopedia && encyclopedia.MUTATOR_CATALOG[id]?.description !== description) issues.push(`${block.id}: the assembled mutator Codex does not carry its entry for ${id}`);
            copy.push(title, description);
        } else if ('topic' in block.codex) {
            const { list, entry } = block.codex.topic;
            copy.push(entry.title, entry.description);
            if (encyclopedia && !codexTopicList(encyclopedia, list).some((topic) => topic.id === entry.id && topic.description === entry.description)) {
                issues.push(`${block.id}: the assembled Codex ${list} topics do not carry its entry ${entry.id}`);
            }
        } else if ('see' in block.codex) {
            if (block.codex.see.length === 0) issues.push(`${block.id}: codex.see names no entry; use codex.none to say why the Codex has nothing on it`);
            for (const ref of block.codex.see) {
                if ('mutator' in ref) {
                    if (encyclopedia && !encyclopedia.MUTATOR_CATALOG[ref.mutator]) issues.push(`${block.id}: codex.see names the mutator ${ref.mutator}, which the Codex has no entry for`);
                } else if (encyclopedia && !codexTopicList(encyclopedia, ref.list).some((topic) => topic.id === ref.topic)) {
                    issues.push(`${block.id}: codex.see names the ${ref.list} topic ${ref.topic}, which the Codex does not have`);
                }
            }
        } else if (block.codex.none.trim().length < 20) {
            issues.push(`${block.id}: codex.none must say why the Codex has nothing on it`);
        }
        for (const text of copy) {
            if (text.trim().length === 0) issues.push(`${block.id}: a Codex string is empty`);
            else if (!text.includes(SCAFFOLD_MARK) && !composedOfKeys(text, english)) issues.push(`${block.id}: the Codex string "${text.slice(0, 60)}" is not in src/locales/en.json: write it as tr.s('...') and run yarn i18n:extract`);
        }
    }
    if (encyclopedia && contracts) {
        for (const id of contracts.MUTATOR_IDS) {
            if (!encyclopedia.MUTATOR_CATALOG[id]) issues.push(`the mutator ${id} has no Codex entry, legacy or block`);
        }
    }

    // The soak.
    const soakIndex = await tryImport('src/mechanics/soak-index.ts', () => import('../src/mechanics/soak-index'), issues);
    if (soakIndex) {
        const declared = new Set(blocks.flatMap((block) => block.soak?.invariants ?? []));
        for (const name of Object.keys(soakIndex.BLOCK_SOAK_INVARIANTS)) {
            if (!declared.has(name)) issues.push(`the soak invariant "${name}" comes from a block's soak.ts that does not list it in soak.invariants`);
        }
        for (const block of blocks) {
            for (const name of block.soak?.invariants ?? []) {
                if (!(name in soakIndex.BLOCK_SOAK_INVARIANTS)) issues.push(`${block.id}: soak.invariants names "${name}", which its soak.ts does not export`);
            }
        }
    }

    // Slots naming no block (the assembler throws on these at load; this says which file).
    for (const path of ['src/shared/system-refinement-ledger.ts', 'scripts/mechanic-accountability.ts', 'src/shared/test-hall-rooms.ts', 'src/shared/mechanics-encyclopedia.ts']) {
        for (const match of read(root, path).matchAll(/mechanicBlockSlot\('([^']+)'(?:, '[^']+')?\)/gu)) {
            if (!blockIds.has(match[1]!)) issues.push(`${path} has a slot for ${match[1]}, which has no block`);
        }
    }
    return issues;
};

// ---- Sync -----------------------------------------------------------------------------------

const writeIfChanged = (root: string, path: string, text: string, changes: string[]): void => {
    const full = join(root, path);
    if (existsSync(full) && readFileSync(full, 'utf8') === text) return;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
    changes.push(`wrote ${path}`);
};

/** Regenerates the indexes; then, unless `indexesOnly`, writes the blocks into the graph JSON. */
export const syncMechanicBlocks = async (root = ROOT, { indexesOnly = false } = {}): Promise<string[]> => {
    const changes: string[] = [];
    for (const [path, text] of Object.entries(renderIndexes(discoverBlockFolders(root)))) writeIfChanged(root, path, text, changes);
    if (indexesOnly) return changes;
    const { MECHANIC_BLOCKS } = await import('../src/mechanics/index');
    const synced = syncGraphText(read(root, GRAPH_PATH), MECHANIC_BLOCKS);
    if (synced.problems.length > 0) throw new Error(`cannot sync the graph:\n  ${synced.problems.join('\n  ')}`);
    writeIfChanged(root, GRAPH_PATH, synced.text, changes);
    changes.push(...synced.changes.map((change) => `${GRAPH_PATH}: ${change}`));
    return changes;
};

// ---- Writing TypeScript ---------------------------------------------------------------------

const quote = (value: string): string => `'${value.replace(/\\/gu, '\\\\').replace(/'/gu, "\\'").replace(/\n/gu, '\\n')}'`;

/** A value as a TypeScript literal in the repo's style: 4-space indents, single quotes, bare keys. */
export const toTsLiteral = (value: unknown, indent = 0): string => {
    const pad = ' '.repeat(indent + 4);
    const end = ' '.repeat(indent);
    if (typeof value === 'string') return quote(value);
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (value === null) return 'null';
    if (Array.isArray(value)) {
        if (value.length === 0) return '[]';
        const inline = `[${value.map((item) => toTsLiteral(item, indent)).join(', ')}]`;
        if (value.every((item) => typeof item !== 'object' || item === null) && inline.length + indent <= 100) return inline;
        return `[\n${value.map((item) => pad + toTsLiteral(item, indent + 4)).join(',\n')}\n${end}]`;
    }
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined);
    if (entries.length === 0) return '{}';
    return `{\n${entries.map(([key, item]) => `${pad}${/^[A-Za-z_$][\w$]*$/u.test(key) ? key : quote(key)}: ${toTsLiteral(item, indent + 4)}`).join(',\n')}\n${end}}`;
};

// ---- The scaffold -----------------------------------------------------------------------------

export interface ScaffoldOptions {
    readonly mutator?: string;
    readonly ledgerGeneration: number;
    readonly exemptionGeneration: number;
}

const splitId = (id: string): { family: string; name: string } => {
    const match = /^([a-z]+)\.([a-z0-9_]+)$/u.exec(id);
    if (!match) throw new Error(`a mechanic id is <family>.<name> in lower case with underscores (board.lantern_light), not ${id}`);
    return { family: match[1]!, name: match[2]! };
};

const titleOf = (name: string): string => name.replace(/_/gu, ' ').replace(/^./u, (c) => c.toUpperCase());

/** The files `yarn new:mechanic` writes, by repo path. */
export const renderScaffold = (id: string, options: ScaffoldOptions): Record<string, string> => {
    const { family, name } = splitId(id);
    const kind = MECHANIC_KINDS.has(family) ? family : 'board';
    const title = titleOf(name);
    const roomId = name.replace(/_/gu, '-');
    const T = SCAFFOLD_MARK;
    const codex = options.mutator
        ? `{\n        mutator: {\n            id: ${quote(options.mutator)},\n            title: tr.s(${quote(title)}),\n            description: tr.s(${quote(`${T} What the player is told, in the Codex's voice.`)})\n        }\n    }`
        : `{ none: ${quote(`${T} Say why the Codex has nothing on it, or use { topic: { list, entry } }.`)} }`;
    const mechanic = `${options.mutator ? "import { tr } from '../../shared/i18n';\n" : ''}import { defineMechanic } from '../define';

/**
 * ${title}: ${T} one line on what it does.
 *
 * Written by \`yarn new:mechanic ${id}\`. Fill in every ${T}, then \`yarn mechanics:sync\` writes the
 * node and edges into the graph JSON, and \`yarn mechanics:check\` says what is still missing.
 */
export default defineMechanic({
    id: ${quote(id)},
    node: {
        label: ${quote(title)},
        kind: ${quote(kind)},
        role: ${quote(`${T}_what_it_does_in_snake_case`)},
        evidence: [${quote(`src/shared/${name.replace(/_/gu, '-')}-rules.ts`)}],
        reads: [],
        writes: [],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [],
        tests: ['src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'core.board_turn_resolution', target: ${quote(id)}, kind: 'triggers', label: ${quote(`${T} what sets it off`)} },
        { source: ${quote(id)}, target: 'feedback.gameplay_hud', kind: 'displays', label: ${quote(`${T} how the player sees it`)} }
    ],
    ledger: {
        verdict: 'changed',
        generation: ${options.ledgerGeneration},
        present: [${quote(T)}],
        note: ${quote(`${T} What was built and how it was checked, in a sentence or more.`)}
    },
    census: {
        exemption: {
            generation: ${options.exemptionGeneration},
            reason: ${quote(`${T} Name census counters instead ({ counters: [...] }), or argue in over forty characters why nothing can count it.`)}
        }
    },
    hall: { rooms: [${quote(roomId)}] },
    codex: ${codex}
});
`;
    const hall = `import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';

/**
 * ${title}'s rooms in the test hall: \`test-hall-rooms.test.ts\` walks each at its own seed and at
 * \`TEST_HALL_RESEEDS\`, and \`/?hallRoom=<id>\` loads it in the browser. Probe the real behaviour with
 * a scratch tsx script before writing the expectations (CLAUDE.md, "Test hall").
 */
export const rooms: readonly TestHallRoom[] = [
    {
        id: ${quote(roomId)},
        title: ${quote(title)},
        mechanic: ${quote(`${T} The one thing this room is for.`)},
        graphMechanicIds: [${quote(id)}],
        tryThis: ${quote(`${T} What a person standing in the room should try.`)},
        build: () => room(['a:e b:t c:m d:b', 'b:t a:e d:b c:m']${options.mutator ? `, { mutators: [${quote(options.mutator)}] }` : ''}),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: ${quote(`${T} what the rules say is true after the step`)},
                expect: () => ${quote(`${T}: this room is not written yet`)}
            }
        ]
    }
];
`;
    return { [`${MECHANICS_DIR}/${name}/mechanic.ts`]: mechanic, [`${MECHANICS_DIR}/${name}/hall.ts`]: hall };
};

// ---- Migration --------------------------------------------------------------------------------

interface Span {
    readonly start: number;
    readonly end: number;
    readonly text: string;
}

const applySpans = (text: string, spans: readonly Span[]): string =>
    [...spans].sort((a, b) => b.start - a.start).reduce((out, span) => out.slice(0, span.start) + span.text + out.slice(span.end), text);

/** A property's source text with the comments written above it. */
const propertySource = (source: string, prop: ts.Node): string => {
    const comments = (ts.getLeadingCommentRanges(source, prop.getFullStart()) ?? []).map((range) => source.slice(range.pos, range.end));
    return [...comments, prop.getText()].join('\n        ');
};

const findObjectsWithId = (sf: ts.SourceFile, key: string, value: string): ts.ObjectLiteralExpression[] => {
    const found: ts.ObjectLiteralExpression[] = [];
    walk(sf, (node) => {
        if (ts.isObjectLiteralExpression(node) && stringProp(node, key) === value) found.push(node);
    });
    return found;
};

const findProperty = (sf: ts.SourceFile, recordName: string, key: string): ts.PropertyAssignment | null => {
    let found: ts.PropertyAssignment | null = null;
    walk(sf, (node) => {
        if (found || !ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || node.name.text !== recordName) return;
        walk(node, (inner) => {
            if (!found && ts.isPropertyAssignment(inner) && propName(inner) === key && inner.parent && ts.isObjectLiteralExpression(inner.parent)) {
                // Only the record's own keys, not a nested object's.
                let owner: ts.Node | undefined = inner.parent.parent;
                while (owner && (ts.isCallExpression(owner) || ts.isAsExpression(owner) || ts.isParenthesizedExpression(owner))) owner = owner.parent;
                if (owner === node) found = inner;
            }
        });
    });
    return found;
};

/** Removes an array element, its comma and its line. */
const elementRemoval = (source: string, element: ts.Node): Span => {
    let start = element.getStart();
    let end = element.getEnd();
    const after = source.slice(end);
    const comma = /^\s*,/u.exec(after);
    if (comma) end += comma[0].length;
    const lineStart = source.lastIndexOf('\n', start - 1);
    if (/^\s*$/u.test(source.slice(lineStart + 1, start))) start = lineStart;
    return { start, end, text: '' };
};

export interface MigrationPlan {
    /** Files written or changed, by repo path, with their new text. */
    readonly files: Record<string, string>;
    /** What the migration did and what it left for a person, in words. */
    readonly notes: readonly string[];
}

/** A Codex entry named on the command line: `mutator:<id>` or `<list>:<topic id>`. */
export type CodexRefArg = { readonly mutator: string } | { readonly list: MechanicBlockCodexList; readonly topic: string };

export interface MigrationOptions {
    readonly root?: string;
    /** Move this `MUTATOR_CATALOG` entry into the block (`codex.mutator`). */
    readonly mutator?: string;
    /** Move this topic out of its Codex list into the block (`codex.topic`). */
    readonly topic?: { readonly list: MechanicBlockCodexList; readonly id: string };
    /** Name Codex entries that stay where they are written (`codex.see`). */
    readonly see?: readonly CodexRefArg[];
    /** Why the Codex has nothing on it (`codex.none`). */
    readonly codexNone?: string;
    /**
     * Every hall room that names the mechanic, in hall order, read from the assembled hall (rooms a
     * helper builds have no literal id the AST can find). Without it, only literal rooms are listed.
     */
    readonly hallRoomIds?: readonly string[];
}

export const parseCodexRef = (text: string): CodexRefArg => {
    const [head, ...rest] = text.split(':');
    const tail = rest.join(':');
    if (!head || !tail) throw new Error(`a Codex entry is mutator:<id> or <list>:<topic id>, not ${text}`);
    if (head === 'mutator') return { mutator: tail };
    if (!(CODEX_LISTS as readonly string[]).includes(head)) throw new Error(`${head} is not a Codex list (${CODEX_LISTS.join(', ')})`);
    return { list: head as MechanicBlockCodexList, topic: tail };
};

const parseTopicArg = (text: string): { list: MechanicBlockCodexList; id: string } => {
    const ref = parseCodexRef(text);
    if ('mutator' in ref) throw new Error(`a topic is <list>:<id>, not ${text} (use --mutator for a mutator)`);
    return { list: ref.list, id: ref.topic };
};

/**
 * Copy a block may hold: `tr.s('...')` calls and string literals, joined with `+`. A `tr` template,
 * a constant or a helper call would need an import a block may not make (`define.ts`).
 */
const isPlainCopy = (node: ts.Expression): boolean => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return true;
    if (ts.isParenthesizedExpression(node)) return isPlainCopy(node.expression);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return isPlainCopy(node.left) && isPlainCopy(node.right);
    return (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'tr' &&
        node.expression.name.text === 's' &&
        node.arguments.length === 1 &&
        (ts.isStringLiteral(node.arguments[0]!) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]!))
    );
};

/**
 * Removes the named imports in `candidates` that the file no longer references, and an import
 * declaration left with none. Only the candidates are touched, so an import kept for its side
 * effects, or one the moved code did not use, is left alone.
 */
const pruneUnusedImports = (path: string, text: string, candidates: ReadonlySet<string>): string => {
    const sf = parse(path, text);
    // Resolve names by scope, so a local that shadows an import (a `const gone` in one room) is not
    // taken for a use of it: a one-file program with nothing resolved is enough for the binder.
    const host = ts.createCompilerHost({ noLib: true, noResolve: true, types: [] });
    const program = ts.createProgram({
        rootNames: [path],
        options: { noLib: true, noResolve: true, types: [] },
        host: { ...host, getSourceFile: (name) => (name === path ? sf : undefined), fileExists: (name) => name === path, readFile: (name) => (name === path ? text : undefined) }
    });
    const checker = program.getTypeChecker();
    const symbolOf = (node: ts.Identifier): ts.Symbol | undefined => {
        if (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) return checker.getShorthandAssignmentValueSymbol(node.parent);
        if (ts.isExportSpecifier(node.parent)) return checker.getExportSpecifierLocalTargetSymbol(node.parent);
        return checker.getSymbolAtLocation(node);
    };
    const uses = new Map<ts.Symbol, number>();
    walk(sf, (node) => {
        if (!ts.isIdentifier(node) || ts.isImportSpecifier(node.parent)) return;
        const symbol = symbolOf(node);
        if (symbol) uses.set(symbol, (uses.get(symbol) ?? 0) + 1);
    });
    const spans: Span[] = [];
    for (const statement of sf.statements) {
        if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings || !ts.isNamedImports(statement.importClause.namedBindings) || statement.importClause.name) continue;
        const elements = statement.importClause.namedBindings.elements;
        const unused = elements.filter((element) => {
            if (!candidates.has(element.name.text)) return false;
            const symbol = checker.getSymbolAtLocation(element.name);
            return symbol !== undefined && (uses.get(symbol) ?? 0) === 0;
        });
        if (unused.length === 0) continue;
        const kept = elements.filter((element) => !unused.includes(element));
        if (kept.length === 0) {
            let end = statement.getEnd();
            if (text[end] === '\n') end += 1;
            spans.push({ start: statement.getStart(), end, text: '' });
        } else {
            const bindings = statement.importClause.namedBindings;
            spans.push({ start: bindings.getStart(), end: bindings.getEnd(), text: `{ ${kept.map((element) => element.getText()).join(', ')} }` });
        }
    }
    return applySpans(text, spans);
};

/**
 * A node's source text for a new place `indent` spaces in: the first line goes where the caller puts
 * it, and every later line shifts by as many spaces as the first line moved.
 */
const reindent = (source: string, node: ts.Node, indent: number): string => {
    const lineStart = source.lastIndexOf('\n', node.getStart() - 1) + 1;
    const from = /^ */u.exec(source.slice(lineStart))![0].length;
    const delta = indent - from;
    return node
        .getText()
        .split('\n')
        .map((line, index) => {
            if (index === 0 || line.trim() === '') return line;
            if (delta >= 0) return ' '.repeat(delta) + line;
            const lead = /^ */u.exec(line)![0].length;
            return line.slice(Math.min(lead, -delta));
        })
        .join('\n');
};

/** Whether the elements sit next to each other, in order, in one array literal. */
const contiguous = (nodes: readonly ts.Node[]): boolean => {
    const parent = nodes[0]?.parent;
    if (!parent || !ts.isArrayLiteralExpression(parent)) return false;
    const at = nodes.map((candidate) => (candidate.parent === parent ? parent.elements.indexOf(candidate as ts.Expression) : -1));
    return at.every((index, k) => index >= 0 && (k === 0 || index === at[k - 1]! + 1));
};

/** An import specifier written in `src/shared/test-hall-rooms.ts`, as `src/mechanics/<name>/hall.ts` must write it. */
const hallImportFrom = (origin: string, blockDir: string): string => {
    if (!origin.startsWith('.')) return origin;
    const target = join('src/shared', origin).split('\\').join('/');
    const out = relative(blockDir, target).split('\\').join('/');
    return out.startsWith('.') ? out : `./${out}`;
};

/**
 * Plans moving one legacy mechanic into a block: its node and edges from the graph JSON, its
 * ledger entry, its census row or exemption, its own hall rooms (where they build with the kit),
 * its checked-elsewhere line and, with `mutator`, its Codex entry. The legacy text is cut by span
 * and a `mechanicBlockSlot` left where each entry was, so every assembled registry keeps its order.
 */
export const planMigration = (id: string, { root = ROOT, mutator, topic, see, codexNone, hallRoomIds }: MigrationOptions = {}): MigrationPlan => {
    const { name } = splitId(id);
    const notes: string[] = [];
    const files: Record<string, string> = {};
    const blockDir = `${MECHANICS_DIR}/${name}`;
    if (existsSync(join(root, blockDir, 'mechanic.ts'))) throw new Error(`${blockDir}/mechanic.ts already exists`);
    const codexChoices = [mutator, topic, see, codexNone].filter((choice) => choice !== undefined).length;
    if (codexChoices > 1) throw new Error(`${id}: give one of --mutator, --topic, --see and --codex-none, not ${codexChoices}`);
    const slot = `mechanicBlockSlot(${quote(id)})`;
    const slotImport = "import { mechanicBlockSlot } from '../mechanics/define';\n";
    const ensureSlotImport = (text: string, path: string): string => {
        const specifier = path.startsWith('scripts/') ? '../src/mechanics/define' : '../mechanics/define';
        if (/mechanicBlockSlot[,\s}][^;]*from '[^']*mechanics\/define'/u.test(text) || text.includes(`import { mechanicBlockSlot } from '${specifier}'`)) return text;
        const existing = new RegExp(`import \\{([^}]*)\\} from '${specifier.replace(/[./]/gu, '\\$&')}';`, 'u').exec(text);
        if (existing) return text.replace(existing[0], `import {${existing[1]!.trimEnd()}, mechanicBlockSlot } from '${specifier}';`);
        const at = text.indexOf(';\n', text.lastIndexOf('\nimport ')) + 2;
        return text.slice(0, at) + slotImport.replace('../mechanics/define', specifier) + text.slice(at);
    };

    // The graph.
    const graph = JSON.parse(read(root, GRAPH_PATH)) as GraphData;
    const node = graph.mechanics.find((mechanic) => mechanic.id === id);
    if (!node) throw new Error(`${id} is not a mechanic in ${GRAPH_PATH}`);
    const otherBlockEdges = new Set<string>();
    for (const folder of discoverBlockFolders(root)) {
        const path = `${MECHANICS_DIR}/${folder.name}/mechanic.ts`;
        walk(parse(path, read(root, path)), (candidate) => {
            if (!ts.isObjectLiteralExpression(candidate)) return;
            const [source, target, kind, label] = EDGE_KEYS.map((key) => stringProp(candidate, key));
            if (source && target && kind && label !== null) otherBlockEdges.add(edgeKey({ source, target, kind, label } as GameplayInteractionEdge));
        });
    }
    const edges = graph.edges.filter((edge) => (edge.source === id || edge.target === id) && !otherBlockEdges.has(edgeKey(edge)));
    const nodeRest = Object.fromEntries(Object.entries(node).filter(([key]) => key !== 'id'));

    // The ledger.
    const ledgerPath = 'src/shared/system-refinement-ledger.ts';
    const ledgerText = read(root, ledgerPath);
    const ledgerSf = parse(ledgerPath, ledgerText);
    const ledgerEntries = findObjectsWithId(ledgerSf, 'id', id).filter((object) => ts.isArrayLiteralExpression(object.parent));
    if (ledgerEntries.length !== 1) throw new Error(`${ledgerPath}: expected one ledger entry for ${id}, found ${ledgerEntries.length}`);
    const ledgerObject = ledgerEntries[0]!;
    const ledgerProps = ledgerObject.properties.filter((prop) => propName(prop) !== 'id').map((prop) => propertySource(ledgerText, prop));
    files[ledgerPath] = ensureSlotImport(applySpans(ledgerText, [{ start: ledgerObject.getStart(), end: ledgerObject.getEnd(), text: slot }]), ledgerPath);
    notes.push(`${ledgerPath}: the entry became ${slot}`);

    // The census.
    const censusPath = 'scripts/mechanic-accountability.ts';
    const censusText = read(root, censusPath);
    const censusSf = parse(censusPath, censusText);
    let census: string | null = null;
    for (const [record, facet] of [['MECHANIC_CENSUS_COUNTERS', 'counters'], ['MECHANIC_DEEP_CENSUS_COUNTERS', 'deepCounters'], ['MECHANIC_CENSUS_EXEMPTIONS', 'exemption']] as const) {
        const prop = findProperty(censusSf, record, id);
        if (!prop) continue;
        const answer = prop.initializer.getText();
        census = answer.includes('\n') ? `{\n        ${facet}: ${reindent(censusText, prop.initializer, 8)}\n    }` : `{ ${facet}: ${answer} }`;
        files[censusPath] = ensureSlotImport(applySpans(censusText, [{ start: prop.initializer.getStart(), end: prop.initializer.getEnd(), text: slot }]), censusPath);
        notes.push(`${censusPath}: the ${record} row became ${slot}`);
        break;
    }
    if (!census) {
        census = `{ exemption: { generation: 0, reason: ${quote(`${SCAFFOLD_MARK} it had no census answer; name counters or argue an exemption.`)} } }`;
        notes.push(`${id} had no census row or exemption: fill in census by hand`);
    }

    // The hall.
    const hallPath = 'src/shared/test-hall-rooms.ts';
    let hallText = read(root, hallPath);
    const hallSf = parse(hallPath, hallText);
    const topLevel = new Map<string, 'local' | string>();
    /** Names the hall imports as types only, which a block's hall.ts imports as types too. */
    const typeOnlyNames = new Set<string>(['TestHallRoom']);
    for (const statement of hallSf.statements) {
        if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name)) topLevel.set(declaration.name.text, 'local');
        if (ts.isFunctionDeclaration(statement) && statement.name) topLevel.set(statement.name.text, 'local');
        if (ts.isImportDeclaration(statement) && statement.importClause && ts.isStringLiteral(statement.moduleSpecifier)) {
            const from = statement.moduleSpecifier.text;
            const bindings = statement.importClause.namedBindings;
            if (bindings && ts.isNamedImports(bindings)) {
                for (const element of bindings.elements) {
                    topLevel.set(element.name.text, from);
                    if (statement.importClause.isTypeOnly || element.isTypeOnly) typeOnlyNames.add(element.name.text);
                }
            }
        }
    }
    const kitExports = new Set(['tile', 'layout', 'room']);
    const candidateRooms: ts.ObjectLiteralExpression[] = [];
    const sharedRooms: string[] = [];
    walk(hallSf, (nodeIn) => {
        if (!ts.isObjectLiteralExpression(nodeIn) || !ts.isArrayLiteralExpression(nodeIn.parent)) return;
        const ids = nodeIn.properties.find((prop) => propName(prop) === 'graphMechanicIds');
        if (!ids || !ts.isPropertyAssignment(ids) || !ts.isArrayLiteralExpression(ids.initializer)) return;
        const named = ids.initializer.elements.map((element) => (ts.isStringLiteralLike(element) ? element.text : null));
        const roomId = stringProp(nodeIn, 'id');
        if (named.length === 1 && named[0] === id && roomId) candidateRooms.push(nodeIn);
        else if (named.length > 1 && named.includes(id) && roomId) sharedRooms.push(roomId);
    });
    // Rooms whose ids are computed (a map over a list) cannot be named; the room ids the block lists
    // are only the ones the hall writes as literals.
    const moved: { id: string; text: string; imports: Map<string, Set<string>>; node: ts.ObjectLiteralExpression }[] = [];
    const referenced: string[] = [];
    const blockedBy = new Set<string>();
    for (const roomNode of candidateRooms) {
        const roomId = stringProp(roomNode, 'id')!;
        const imports = new Map<string, Set<string>>();
        const blockers = new Set<string>();
        // Names the room declares itself (parameters, locals) shadow the hall's: (tile) => ... is not the kit's tile.
        const ownNames = new Set<string>();
        walk(roomNode, (inner) => {
            if ((ts.isParameter(inner) || ts.isVariableDeclaration(inner) || ts.isBindingElement(inner)) && ts.isIdentifier(inner.name)) ownNames.add(inner.name.text);
        });
        walk(roomNode, (inner) => {
            if (!ts.isIdentifier(inner) || ownNames.has(inner.text)) return;
            const parent = inner.parent;
            if ((ts.isPropertyAssignment(parent) && parent.name === inner) || (ts.isPropertyAccessExpression(parent) && parent.name === inner)) return;
            const origin = topLevel.get(inner.text);
            if (!origin) return;
            if (kitExports.has(inner.text)) {
                imports.set('../../shared/test-hall-kit', (imports.get('../../shared/test-hall-kit') ?? new Set()).add(inner.text));
            } else if (origin === 'local') {
                blockers.add(inner.text);
            } else {
                const from = hallImportFrom(origin, blockDir);
                imports.set(from, (imports.get(from) ?? new Set()).add(inner.text));
            }
        });
        if (blockers.size === 0) moved.push({ id: roomId, text: roomNode.getText(), imports, node: roomNode });
        else {
            referenced.push(roomId);
            for (const name of blockers) blockedBy.add(name);
        }
    }
    // Rooms that stood together leave one slot where the first stood; rooms that stood apart each
    // leave a part slot, so the assembled hall keeps its order.
    const together = moved.length <= 1 || contiguous(moved.map((room) => room.node));
    const hallSpans: Span[] = moved.map((room, index) =>
        together
            ? index === 0
                ? { start: room.node.getStart(), end: room.node.getEnd(), text: slot }
                : elementRemoval(hallText, room.node)
            : { start: room.node.getStart(), end: room.node.getEnd(), text: `mechanicBlockSlot(${quote(id)}, ${quote(room.id)})` }
    );
    const elsewhere = findProperty(hallSf, 'TEST_HALL_CHECKED_ELSEWHERE', id);
    let hallFacet: string;
    if (elsewhere) {
        hallSpans.push({ start: elsewhere.initializer.getStart(), end: elsewhere.initializer.getEnd(), text: slot });
        hallFacet = `{ checkedElsewhere: ${elsewhere.initializer.getText()} }`;
        notes.push(`${hallPath}: the checked-elsewhere line became ${slot}`);
    } else {
        const listed = [...new Set([...moved.map((room) => room.id), ...referenced, ...(hallRoomIds ?? sharedRooms)])];
        hallFacet = `{ rooms: ${toTsLiteral(listed, 4)} }`;
        if (moved.length + referenced.length === 0) notes.push(`${id} has no room of its own in the hall${sharedRooms.length ? `; it is walked in ${sharedRooms.length} room(s) it shares, which the block names` : `: write one in ${blockDir}/hall.ts`}`);
    }
    if (hallSpans.length > 0) {
        hallText = applySpans(hallText, hallSpans);
        for (const room of moved) hallText = hallText.replace(`\n    | ${quote(room.id)}\n`, '\n');
        // Imports only the moved rooms used are now unused in the hall: drop them.
        const usedByMoved = new Set(moved.flatMap((room) => [...room.imports.values()].flatMap((names) => [...names])));
        hallText = pruneUnusedImports(hallPath, hallText, usedByMoved);
        files[hallPath] = ensureSlotImport(hallText, hallPath);
    }
    if (moved.length > 0) {
        const importLines = new Map<string, Set<string>>([['../../shared/test-hall-rooms', new Set(['TestHallRoom'])]]);
        for (const room of moved) for (const [from, names] of room.imports) importLines.set(from, new Set([...(importLines.get(from) ?? []), ...names]));
        const header = [...importLines].map(([from, names]) => {
            const list = [...names].sort((a, b) => a.localeCompare(b));
            if (list.every((name) => typeOnlyNames.has(name))) return `import type { ${list.join(', ')} } from '${from}';`;
            return `import { ${list.map((name) => (typeOnlyNames.has(name) ? `type ${name}` : name)).join(', ')} } from '${from}';`;
        });
        files[`${blockDir}/hall.ts`] = `${header.join('\n')}\n\n/** ${node.label}'s rooms in the test hall, moved out of test-hall-rooms.ts by \`yarn mechanics:migrate\`. */\nexport const rooms: readonly TestHallRoom[] = [\n    ${moved.map((room) => room.text).join(',\n    ')}\n];\n`;
        notes.push(`${hallPath}: moved the room(s) ${moved.map((room) => room.id).join(', ')} into ${blockDir}/hall.ts and left ${together ? `${slot} where the first stood` : 'a part slot where each stood'}`);
    }
    if (referenced.length > 0) notes.push(`${hallPath}: the room(s) ${referenced.join(', ')} use helpers local to that file (${[...blockedBy].sort().join(', ')}), so they stay there and the block names them`);

    // The Codex.
    let codex = `{ none: ${quote(`${SCAFFOLD_MARK} say why the Codex has nothing on it, or move its topic into codex.topic`)} }`;
    let usesTr = false;
    const encyclopediaPath = 'src/shared/mechanics-encyclopedia.ts';
    /** The copy's source text, moved to `indent` spaces: its later lines shift as far as its first. */
    const copyField = (source: string, entry: ts.ObjectLiteralExpression, key: string, what: string, indent: number): string => {
        const found = entry.properties.find((candidate) => propName(candidate) === key);
        if (!found || !ts.isPropertyAssignment(found)) throw new Error(`${encyclopediaPath}: ${what} has no ${key}`);
        if (!isPlainCopy(found.initializer)) {
            throw new Error(`${encyclopediaPath}: ${what}'s ${key} is not plain tr.s copy (a tr template or a constant), so a block cannot hold it: name it with --see instead`);
        }
        return reindent(source, found.initializer, indent);
    };
    if (mutator) {
        const encyclopediaText = read(root, encyclopediaPath);
        const prop = findProperty(parse(encyclopediaPath, encyclopediaText), 'MUTATOR_CATALOG', mutator);
        if (!prop || !ts.isObjectLiteralExpression(prop.initializer)) throw new Error(`${encyclopediaPath}: MUTATOR_CATALOG has no entry ${mutator}`);
        const entry = prop.initializer;
        codex = `{\n        mutator: {\n            id: ${quote(mutator)},\n            title: ${copyField(encyclopediaText, entry, 'title', mutator, 12)},\n            description:\n                ${copyField(encyclopediaText, entry, 'description', mutator, 16)}\n        }\n    }`;
        usesTr = /\btr\b/u.test(codex);
        files[encyclopediaPath] = ensureSlotImport(applySpans(encyclopediaText, [{ start: prop.initializer.getStart(), end: prop.initializer.getEnd(), text: slot }]), encyclopediaPath);
        notes.push(`${encyclopediaPath}: the MUTATOR_CATALOG entry ${mutator} became ${slot}`);
    } else if (topic) {
        const encyclopediaText = read(root, encyclopediaPath);
        const sf = parse(encyclopediaPath, encyclopediaText);
        let entry: ts.ObjectLiteralExpression | null = null;
        walk(sf, (candidate) => {
            if (entry || !ts.isCallExpression(candidate) || !ts.isIdentifier(candidate.expression) || candidate.expression.text !== 'withBlockTopics') return;
            const [listArg, items] = candidate.arguments;
            if (!listArg || !ts.isStringLiteralLike(listArg) || listArg.text !== topic.list || !items || !ts.isArrayLiteralExpression(items)) return;
            entry = (items.elements.find((element) => ts.isObjectLiteralExpression(element) && stringProp(element, 'id') === topic.id) as ts.ObjectLiteralExpression | undefined) ?? null;
        });
        const found = entry as ts.ObjectLiteralExpression | null;
        if (!found) throw new Error(`${encyclopediaPath}: the ${topic.list} topics have no entry ${topic.id}`);
        const extra = found.properties.map(propName).filter((key) => key !== 'id' && key !== 'title' && key !== 'description');
        if (extra.length > 0) throw new Error(`${encyclopediaPath}: the topic ${topic.id} has ${extra.join(', ')} beside id, title and description`);
        const what = `the ${topic.list} topic ${topic.id}`;
        codex = `{\n        topic: {\n            list: ${quote(topic.list)},\n            entry: {\n                id: ${quote(topic.id)},\n                title: ${copyField(encyclopediaText, found, 'title', what, 16)},\n                description:\n                    ${copyField(encyclopediaText, found, 'description', what, 20)}\n            }\n        }\n    }`;
        usesTr = /\btr\b/u.test(codex);
        files[encyclopediaPath] = ensureSlotImport(applySpans(encyclopediaText, [{ start: found.getStart(), end: found.getEnd(), text: slot }]), encyclopediaPath);
        notes.push(`${encyclopediaPath}: ${what} became ${slot}`);
    } else if (see) {
        if (see.length === 0) throw new Error(`${id}: --see names no entry`);
        const refs = see.map((ref) => ('mutator' in ref ? `{ mutator: ${quote(ref.mutator)} }` : `{ list: ${quote(ref.list)}, topic: ${quote(ref.topic)} }`));
        const inline = `{ see: [${refs.join(', ')}] }`;
        codex = inline.length <= 100 ? inline : `{\n        see: [\n            ${refs.join(',\n            ')}\n        ]\n    }`;
        notes.push(`the Codex: the block names ${see.map((ref) => ('mutator' in ref ? `the mutator ${ref.mutator}` : `the ${ref.list} topic ${ref.topic}`)).join(', ')}, which stay where they are written`);
    } else if (codexNone !== undefined) {
        codex = `{ none: ${quote(codexNone)} }`;
        notes.push('the Codex: the block says why it has nothing on it');
    } else {
        notes.push('the Codex entry was not moved (pass --mutator, --topic, --see or --codex-none); codex is left as a placeholder');
    }
    notes.push('the soak: nothing moved; a mechanic-specific invariant can move into the block\'s soak.ts by hand');

    files[`${blockDir}/mechanic.ts`] = `${usesTr ? "import { tr } from '../../shared/i18n';\n" : ''}import { defineMechanic } from '../define';

/**
 * ${node.label}: ${node.role.replace(/_/gu, ' ')}.
 *
 * Moved out of the legacy registries by \`yarn mechanics:migrate\`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: ${quote(id)},
    node: ${toTsLiteral(nodeRest, 4)},
    edges: ${toTsLiteral(edges, 4)},
    ledger: {
        ${ledgerProps.join(',\n        ')}
    },
    census: ${census},
    hall: ${hallFacet},
    codex: ${codex}
});
`;
    return { files, notes };
};

// ---- The command line ---------------------------------------------------------------------------

const flag = (args: string[], name: string): string | undefined => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : undefined;
};

const main = async (): Promise<void> => {
    const [command, ...args] = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    if (command === 'check') {
        const issues = await checkMechanicBlocks();
        const { MECHANIC_BLOCKS } = await import('../src/mechanics/index');
        if (issues.length === 0) {
            console.log(`mechanics:check: ${MECHANIC_BLOCKS.length} block(s), everything agrees.`);
            return;
        }
        console.log(`mechanics:check: ${issues.length} problem(s):`);
        for (const issue of issues) console.log(`  - ${issue}`);
        process.exitCode = 1;
        return;
    }
    if (command === 'sync') {
        const changes = await syncMechanicBlocks();
        console.log(changes.length ? changes.map((change) => `  ${change}`).join('\n') : 'mechanics:sync: nothing to change.');
        return;
    }
    if (command === 'new') {
        const id = args.find((arg) => !arg.startsWith('--') && arg !== flag(args, '--mutator'));
        if (!id) throw new Error('usage: yarn new:mechanic <family>.<name> [--mutator <MutatorId>] [--dry-run]');
        const { SYSTEM_REFINEMENT_SWEEP_GENERATION } = await import('../src/shared/system-refinement-ledger');
        const { MECHANIC_CENSUS_EXEMPTION_SWEEP_GENERATION } = await import('./mechanic-accountability');
        const files = renderScaffold(id, { mutator: flag(args, '--mutator'), ledgerGeneration: SYSTEM_REFINEMENT_SWEEP_GENERATION, exemptionGeneration: MECHANIC_CENSUS_EXEMPTION_SWEEP_GENERATION });
        for (const path of Object.keys(files)) if (existsSync(join(ROOT, path))) throw new Error(`${path} already exists`);
        if (dryRun) {
            const after = renderIndexes([...discoverBlockFolders(), { name: splitId(id).name, id, hasHall: true, hasSoak: false, hallRoomIds: [splitId(id).name.replace(/_/gu, '-')] }].sort((a, b) => a.name.localeCompare(b.name)));
            const regenerated = Object.entries(after).filter(([path, text]) => !existsSync(join(ROOT, path)) || read(ROOT, path) !== text).map(([path]) => path);
            console.log(`new:mechanic --dry-run ${id}\n  would write (by hand from here on):\n${Object.keys(files).map((path) => `    ${path}`).join('\n')}\n  would regenerate (tool-written):\n${regenerated.map((path) => `    ${path}`).join('\n')}\n  yarn mechanics:sync then writes (tool-written):\n    ${GRAPH_PATH}`);
            return;
        }
        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(ROOT, path)), { recursive: true });
            writeFileSync(join(ROOT, path), text);
            console.log(`  wrote ${path}`);
        }
        for (const change of await syncMechanicBlocks(ROOT, { indexesOnly: true })) console.log(`  ${change}`);
        console.log(`\nNext: write the rules, fill in every ${SCAFFOLD_MARK} in ${MECHANICS_DIR}/${splitId(id).name}/, write the hall room,\nthen yarn mechanics:sync && yarn mechanics:check. The hall room fails until it is written.`);
        return;
    }
    if (command === 'migrate') {
        const valued = new Set(['--mutator', '--topic', '--see', '--codex-none', '--batch'].map((name) => flag(args, name)).filter((value) => value !== undefined));
        const id = args.find((arg) => !arg.startsWith('--') && !valued.has(arg));
        const batchPath = flag(args, '--batch');
        const usage = 'usage: yarn mechanics:migrate <family>.<name> [--mutator <MutatorId> | --topic <list>:<id> | --see <ref>[,<ref>...] | --codex-none "<why>"] [--dry-run]\n       yarn mechanics:migrate --batch <file.json> [--dry-run]   (an array of { id, mutator?, topic?, see?, codexNone? })';
        if (!id && !batchPath) throw new Error(usage);
        const topicArg = flag(args, '--topic');
        const jobs: Array<{ id: string } & MigrationOptions> = batchPath
            ? (JSON.parse(readFileSync(resolve(batchPath), 'utf8')) as Array<{ id: string; mutator?: string; topic?: string; see?: readonly string[]; codexNone?: string }>).map((job) => ({
                  id: job.id,
                  mutator: job.mutator,
                  topic: job.topic ? parseTopicArg(job.topic) : undefined,
                  see: job.see?.map(parseCodexRef),
                  codexNone: job.codexNone
              }))
            : [
                  {
                      id: id!,
                      mutator: flag(args, '--mutator'),
                      topic: topicArg ? parseTopicArg(topicArg) : undefined,
                      see: flag(args, '--see')?.split(',').map(parseCodexRef),
                      codexNone: flag(args, '--codex-none')
                  }
              ];
        // The assembled hall, read once: room ids do not change when a room moves into a block.
        const { TEST_HALL_ROOMS } = await import('../src/shared/test-hall-rooms');
        for (const job of jobs) {
            console.log(`${job.id}:`);
            const plan = planMigration(job.id, { ...job, hallRoomIds: TEST_HALL_ROOMS.filter((room) => room.graphMechanicIds.includes(job.id)).map((room) => room.id) });
            for (const note of plan.notes) console.log(`  ${note}`);
            if (dryRun) {
                console.log(`  would write: ${Object.keys(plan.files).join(', ')}`);
                if (jobs.length > 1) console.log('  (a dry run plans each job against the files as they are, so later jobs do not see earlier ones)');
                continue;
            }
            for (const [path, text] of Object.entries(plan.files)) {
                mkdirSync(dirname(join(ROOT, path)), { recursive: true });
                writeFileSync(join(ROOT, path), text);
                console.log(`  wrote ${path}`);
            }
        }
        if (dryRun) return;
        for (const change of await syncMechanicBlocks(ROOT, { indexesOnly: true })) console.log(`  ${change}`);
        console.log('\nNext: yarn mechanics:sync (the graph JSON should not change) and yarn mechanics:check.');
        return;
    }
    console.error('usage: tsx scripts/mechanic-blocks.ts check | sync | new <id> | migrate <id>');
    process.exitCode = 1;
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/gu, '/').split('/').pop() ?? '')) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    });
}
