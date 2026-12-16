/**
 * The game lab: one tool for probing what a rule really does (`yarn lab`, `scripts/game-lab.ts`, and the MCP
 * server `scripts/game-lab-mcp.ts`). Docs: `docs/internal-wiki/GAME_LAB.md`.
 *
 * Agents are the only developers of this repo, and before every test-hall room they used to write a throwaway
 * `tsx` script against `src/shared` to see what a rule does. This is that script, written once: start a run
 * (by seed, rules version, pace, setup, or from a test-hall room), act on it, and read it back as JSON.
 *
 * It holds no rules of its own. Every action goes through an entry point the game, the hall or the soak already
 * uses: `reduceGameplayCommand` (`gameplay-core.ts`) for commands, `playTestHallStep` (`test-hall-rooms.ts`)
 * for the hall's steps (match, miss, bomb, buy, descend, ...), and `soakRun` (`run-soak.ts`) for autoplay.
 * A step the rules refuse comes back as an error naming why, never as a silent no-op.
 */
import { GAME_RULES_VERSION, type RunState, type Tile, type TileSuit } from '../src/shared/contracts';
import { reduceGameplayCommand } from '../src/shared/gameplay-core';
import { GAMEPLAY_CORE_SCHEMA_VERSION } from '../src/shared/gameplay-core-contracts';
import { createNewRun, createWildRun } from '../src/shared/run-creation-rules';
import { withFastDescent } from '../src/shared/descent-pace-rules';
import { missBankCap, missesLeft } from '../src/shared/miss-bank';
import { isMissHeldForPlayer } from '../src/shared/scoring-rules';
import { isStoreStopFloor, runGold, storeOffer } from '../src/shared/run-store-rules';
import { playerVisibleBoard } from '../src/shared/player-visible-board';
import { isTileFlipBlocked } from '../src/shared/realm-weather-rules';
import { INFORMED_SOAK_PLAYERS, SOAK_PLAYERS, soakRun, type SoakPlayer } from '../src/shared/run-soak';
import { playTestHallStep, testHallStepRefusal, TEST_HALL_ROOMS, type TestHallRoom, type TestHallStep } from '../src/shared/test-hall-rooms';

// ---- Inputs --------------------------------------------------------------------------------------

export type LabMode = 'classic' | 'wild' | 'pass_and_play';

export interface LabStartOptions {
    /** The run seed. Omitted: 1 (the lab is deterministic; it never draws a random seed). */
    seed?: number;
    /** A rules version up to `GAME_RULES_VERSION` (the current one when omitted). */
    rulesVersion?: number;
    /** `classic` (the default), `wild` (a joker and the chaos mutators) or `pass_and_play` (with `seats`). */
    mode?: LabMode;
    seats?: number;
    /** `fast`: the test pace (`?pace=fast`, `descent-pace-rules.ts`). */
    pace?: 'fast' | 'normal';
    /** The Depths (`depth-rules.ts`). */
    depth?: number;
    /** Finished runs on the profile (`run-signature-rules.ts`: which omens the Gate may draw). */
    runsFinished?: number;
    /** Cash in (`?combo2=1`). */
    comboCashIn?: boolean;
    /** Wait for me on a miss (the setting, or a Calm run): `RunState.waitOnMiss`, `isMissHeldForPlayer`. */
    waitOnMiss?: boolean;
    /** How much of each command's events to print: `brief` (the default: no source, no turn announcement), `full` or `none`. */
    events?: 'brief' | 'full' | 'none';
    /** Start in a test-hall room instead (`test-hall-rooms.ts`); `seed` then overrides the room's run seed, as a reseeded walk does. */
    hallRoom?: string;
}

/** One action. The aliases map onto a command or a hall step; nothing here decides what a rule does. */
export type LabAction =
    | { step: TestHallStep }
    | { command: Record<string, unknown> }
    | { flip: number | string }
    | { resolve: true }
    | { turn: [number | string, number | string] }
    | { match: string }
    | { study: true }
    | { descend: true }
    | { buy: string }
    | { bomb: number | string | true }
    | { peek: number | string }
    | { shuffle: true }
    | { walk: true }
    | { autoplay: LabAutoplayOptions }
    | { inspect: LabInspectWhat[] | LabInspectWhat };

export type LabInspectWhat = 'board' | 'visible' | 'run' | 'tiles' | 'store';

export interface LabAutoplayOptions {
    floors?: number;
    /** A soak player by name (`SOAK_PLAYERS`, `INFORMED_SOAK_PLAYERS`): `average` when omitted. */
    player?: string;
    maxActions?: number;
}

export interface LabScript {
    start: LabStartOptions;
    actions?: LabAction[];
    /** What to print at the end (`run` when omitted). */
    inspect?: LabInspectWhat[] | LabInspectWhat;
    /** Stop at the first failed action (the default) or carry on and report every one. */
    stopOnError?: boolean;
}

// ---- Errors --------------------------------------------------------------------------------------

/** An error the lab means: printed as JSON, never as a stack. */
export class LabError extends Error {
    constructor(
        message: string,
        readonly detail?: unknown
    ) {
        super(message);
        this.name = 'LabError';
    }
}

export const labErrorJson = (error: unknown): { message: string; detail?: unknown; kind: string } => {
    if (error instanceof LabError) return { kind: 'lab', message: error.message, ...(error.detail !== undefined ? { detail: error.detail } : {}) };
    if (error instanceof Error) return { kind: 'exception', message: `${error.name}: ${error.message}` };
    return { kind: 'exception', message: String(error) };
};

// ---- Sessions ------------------------------------------------------------------------------------

export interface LabSession {
    readonly start: LabStartOptions;
    readonly room: TestHallRoom | null;
    run: RunState;
    /** Actions applied (accepted ones), for autoplay's "fresh runs only" rule and for the record. */
    actionsApplied: number;
    commandSeq: number;
}

const ALL_PLAYERS: Readonly<Record<string, SoakPlayer>> = { ...SOAK_PLAYERS, ...INFORMED_SOAK_PLAYERS };

export const labPlayerNames = (): string[] => Object.keys(ALL_PLAYERS);

export const labRoomList = (): Array<{ id: string; title: string; mechanic: string; steps: number }> =>
    TEST_HALL_ROOMS.map((room) => ({ id: room.id, title: room.title, mechanic: room.mechanic, steps: room.script.length }));

const intOption = (value: unknown, name: string, min: number, max: number): number | undefined => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
        throw new LabError(`${name} must be an integer from ${min} to ${max}`, { got: value });
    }
    return value;
};

export const startLabSession = (options: LabStartOptions = {}): LabSession => {
    if (typeof options !== 'object' || options === null) throw new LabError('start must be an object');
    const seed = intOption(options.seed, 'seed', 0, 0x7fffffff);
    const rulesVersion = intOption(options.rulesVersion, 'rulesVersion', 1, GAME_RULES_VERSION);
    const depth = intOption(options.depth, 'depth', 0, 1000);
    const runsFinished = intOption(options.runsFinished, 'runsFinished', 0, 100_000);
    if (options.hallRoom !== undefined) {
        const room = TEST_HALL_ROOMS.find((candidate) => candidate.id === options.hallRoom);
        if (!room) throw new LabError(`no test-hall room "${String(options.hallRoom)}"`, { hint: 'list the rooms with {"list":"rooms"}' });
        const built = room.build();
        // The same override a reseeded walk makes (`walkTestHallRoom`): the layout is authored, the draws are the seed's.
        const run = seed === undefined ? built : { ...built, runSeed: seed };
        return { start: options, room, run: options.pace === 'fast' ? withFastDescent(run) : run, actionsApplied: 0, commandSeq: 0 };
    }
    const mode = options.mode ?? 'classic';
    if (mode !== 'classic' && mode !== 'wild' && mode !== 'pass_and_play') throw new LabError(`mode must be classic, wild or pass_and_play`, { got: mode });
    const seats = intOption(options.seats, 'seats', 2, 8);
    const createOptions = {
        echoFeedbackEnabled: false,
        gameMode: 'endless' as const,
        runSeed: seed ?? 1,
        ...(depth !== undefined ? { depth } : {}),
        ...(runsFinished !== undefined ? { runsFinished } : {}),
        ...(rulesVersion !== undefined ? { runRulesVersionOverride: rulesVersion } : {}),
        ...(mode === 'pass_and_play' ? { passAndPlaySeats: seats ?? 2 } : {}),
        ...(options.waitOnMiss === true ? { waitOnMiss: true } : {})
    };
    const created = mode === 'wild' ? createWildRun(0, createOptions) : createNewRun(0, createOptions);
    // The renderer's run start (`runStartState.ts`): the test pace and cash in are both patches on the created run.
    const paced = options.pace === 'fast' && mode !== 'pass_and_play' ? withFastDescent(created) : created;
    const run = options.comboCashIn && mode !== 'pass_and_play' ? { ...paced, comboCashIn: true } : paced;
    return { start: options, room: null, run, actionsApplied: 0, commandSeq: 0 };
};

// ---- Inspecting ----------------------------------------------------------------------------------

const SUIT_LETTER: Readonly<Record<TileSuit, string>> = { ember: 'e', tide: 't', moss: 'm', bone: 'b' };
const STATE_MARK: Readonly<Record<Tile['state'], string>> = { hidden: '.', flipped: '^', matched: '=', removed: 'x' };

/** The fields of a tile worth a glance, beyond its pair, state and suit. */
const tileFlags = (tile: Tile): string[] => {
    const flags: string[] = [];
    if (tile.tileTraitKind) flags.push(tile.tileTraitKind);
    if (tile.findableKind) flags.push(`find:${tile.findableKind}`);
    if (tile.inscribed) flags.push('inscribed');
    if (tile.frost != null && tile.frost > 0) flags.push(`frost${tile.frost}`);
    if (tile.snowed) flags.push('snowed');
    if (tile.mask) flags.push(`mask:${tile.mask}`);
    if (tile.hourglass != null) flags.push(`hourglass${tile.hourglass}`);
    if (tile.turncoat) flags.push(`turncoat>${tile.turncoat}`);
    if (tile.wanderer) flags.push('wanderer');
    if (tile.sleeper) flags.push('sleeper');
    if (tile.three) flags.push('three');
    if (tile.seq != null) flags.push(`seq${tile.seq}`);
    if (tile.fuse != null) flags.push(`fuse${tile.fuse}`);
    if (tile.vined) flags.push('vined');
    return flags;
};

const cell = (tile: Tile, visible: boolean): string => {
    const suit = tile.suit ? SUIT_LETTER[tile.suit] : '-';
    // Face down on the player's board: the element is all a player sees (`player-visible-board.ts`), never the pair.
    const key = visible && tile.state === 'hidden' ? '?' : tile.pairKey;
    const trait = tile.tileTraitKind && (!visible || tile.state !== 'hidden' || tile.inscribed) ? `+${tile.tileTraitKind.slice(0, 2)}` : '';
    // A frozen or vined card (`realm-weather-rules.ts`) cannot be turned; its frost and vines show on the back.
    const blocked = tile.state === 'hidden' && isTileFlipBlocked(tile) ? '!' : '';
    return `${key}${STATE_MARK[tile.state]}${suit}${trait}${blocked}`;
};

const gridLines = (run: RunState, visible: boolean): string[] => {
    const board = run.board;
    if (!board) return [];
    const shown = visible ? playerVisibleBoard(board) : board;
    const columns = Math.max(1, board.columns);
    const cells = shown.tiles.map((tile) => cell(tile, visible));
    const width = Math.max(...cells.map((text) => text.length), 1);
    const indexWidth = String(Math.max(0, cells.length - 1)).length;
    const lines: string[] = [];
    for (let start = 0; start < cells.length; start += columns) {
        lines.push(`${String(start).padStart(indexWidth)}| ${cells.slice(start, start + columns).map((text) => text.padEnd(width)).join(' ')}`.trimEnd());
    }
    return lines;
};

const BOARD_LEGEND = 'each cell: pairKey + state (. down, ^ up, = matched, x removed) + suit (e ember, t tide, m moss, b bone, - none) + trait (+ec echo, +he heavy, +co conduit, +st stasis) + "!" when frozen or vined (cannot be turned); the left number is the index of the row\'s first tile; "?" hides a face-down pair on the visible board';

export const inspectBoard = (run: RunState, visible = false): Record<string, unknown> | null => {
    const board = run.board;
    if (!board) return null;
    const beneath = board.beneath?.filter(Boolean).length ?? 0;
    return {
        view: visible ? 'player-visible (playerVisibleBoard: what the screen is told)' : 'truth (what the rules hold)',
        level: board.level,
        columns: board.columns,
        rows: board.rows,
        pairs: board.pairCount,
        matchedPairs: board.matchedPairs,
        flipped: board.flippedTileIds,
        ...(board.matchRule ? { matchRule: board.matchRule } : {}),
        ...(board.floorTag ? { floorTag: board.floorTag } : {}),
        ...(beneath > 0 ? { beneath } : {}),
        legend: BOARD_LEGEND,
        grid: gridLines(run, visible)
    };
};

export const inspectTiles = (run: RunState): Array<Record<string, unknown>> =>
    (run.board?.tiles ?? []).map((tile, index) => ({ index, id: tile.id, pairKey: tile.pairKey, state: tile.state, ...(tile.suit ? { suit: tile.suit } : {}), ...(tileFlags(tile).length > 0 ? { flags: tileFlags(tile) } : {}) }));

/** Every count of something the run holds (`shuffleCharges`, `bombCharges`, `sweepCharges`, ...), read off the state, not listed by hand. */
const runCharges = (run: RunState): Record<string, number> => {
    const charges: Record<string, number> = {};
    for (const [key, value] of Object.entries(run)) {
        if (key.endsWith('Charges') && typeof value === 'number' && value > 0) charges[key.slice(0, -'Charges'.length)] = value;
    }
    return charges;
};

export const inspectStore = (run: RunState): Record<string, unknown> | null => {
    const stopOpen = run.status === 'levelComplete' && isStoreStopFloor(run.lastLevelResult?.level ?? run.board?.level);
    if (!stopOpen) return null;
    return {
        gold: runGold(run),
        offer: storeOffer(run).map((row) => ({ id: row.id, kind: row.kind, price: row.price, blocked: row.blocked }))
    };
};

export const inspectRun = (run: RunState): Record<string, unknown> => ({
    status: run.status,
    ...(run.runEndReason ? { runEndReason: run.runEndReason } : {}),
    seed: run.runSeed,
    rulesVersion: run.runRulesVersion,
    level: run.board?.level ?? null,
    ...(run.descentPace ? { pace: run.descentPace } : {}),
    ...(run.depth ? { depth: run.depth } : {}),
    score: run.stats.totalScore,
    tries: run.stats.tries,
    mismatches: run.stats.mismatches,
    streak: run.stats.currentStreak,
    levelsCleared: run.stats.levelsCleared,
    missesLeft: missesLeft(run),
    missBankCap: missBankCap(run),
    missBank: run.missBank ?? null,
    gold: runGold(run),
    relics: run.relics ?? [],
    mutators: run.activeMutators,
    charges: runCharges(run),
    ...(run.realmId ? { realm: run.realmId } : {}),
    storeStop: inspectStore(run) !== null,
    // A turn face up: how long until it resolves by itself (null: no clock), and whether it waits for the player.
    ...(run.status === 'resolving' ? { resolveMs: run.timerState?.resolveRemainingMs ?? null, missHeld: isMissHeldForPlayer(run) } : {})
});

export const inspectSession = (session: LabSession, what: LabInspectWhat[] | LabInspectWhat = 'run'): Record<string, unknown> => {
    const list = Array.isArray(what) ? what : [what];
    const out: Record<string, unknown> = {};
    for (const item of list) {
        switch (item) {
            case 'run':
                out.run = inspectRun(session.run);
                break;
            case 'board':
                out.board = inspectBoard(session.run, false);
                break;
            case 'visible':
                out.visible = inspectBoard(session.run, true);
                break;
            case 'tiles':
                out.tiles = inspectTiles(session.run);
                break;
            case 'store':
                out.store = inspectStore(session.run);
                break;
            default:
                throw new LabError(`unknown inspect "${String(item)}"`, { allowed: ['run', 'board', 'visible', 'tiles', 'store'] });
        }
    }
    return out;
};

// ---- Acting --------------------------------------------------------------------------------------

export interface LabActResult {
    ok: boolean;
    /** What was played, after the aliases were expanded. */
    played?: unknown;
    error?: ReturnType<typeof labErrorJson>;
    /** The command's events (`reduceGameplayCommand`), without their envelopes. */
    events?: Array<Record<string, unknown>>;
    /** A one-line summary of the run after the action. */
    after?: Record<string, unknown>;
    /** The hall walk's per-line report, the autoplay's report, or an inspection. */
    report?: unknown;
}

const tileIdOf = (run: RunState, ref: number | string): string => {
    const tiles = run.board?.tiles ?? [];
    if (typeof ref === 'number') {
        const tile = tiles[ref];
        if (!tile) throw new LabError(`no tile at index ${ref}`, { tiles: tiles.length });
        return tile.id;
    }
    if (typeof ref === 'string' && tiles.some((tile) => tile.id === ref)) return ref;
    throw new LabError(`no tile "${String(ref)}"`, { hint: 'a tile is its index in board.tiles or its id; inspect "tiles" lists both' });
};

const shortRun = (run: RunState): Record<string, unknown> => ({
    status: run.status,
    level: run.board?.level ?? null,
    score: run.stats.totalScore,
    tries: run.stats.tries,
    streak: run.stats.currentStreak,
    missesLeft: missesLeft(run),
    gold: runGold(run),
    matchedPairs: run.board?.matchedPairs ?? null
});

/** The envelope every event carries; `brief` also drops the source and the turn's long announcement. */
const EVENT_ENVELOPE = new Set(['commandId', 'eventId', 'schemaVersion', 'sequence']);
const EVENT_BRIEF_DROP = new Set(['source', 'announcement']);

const stripEvent = (event: Record<string, unknown>, detail: 'brief' | 'full'): Record<string, unknown> =>
    Object.fromEntries(Object.entries(event).filter(([key]) => !EVENT_ENVELOPE.has(key) && (detail === 'full' || !EVENT_BRIEF_DROP.has(key))));

/**
 * Commands that stand or fall together: a turn is two flips and a resolve. Played on the side and kept only if every
 * one is accepted, so a refused second flip (a frozen card, say) leaves no half turn behind; the refusal says which.
 */
const applyCommandsTogether = (session: LabSession, commands: ReadonlyArray<Record<string, unknown>>, played: unknown): LabActResult => {
    const trial: LabSession = { ...session };
    const events: Array<Record<string, unknown>> = [];
    for (const [index, command] of commands.entries()) {
        const result = applyCommand(trial, command);
        events.push(...(result.events ?? []));
        if (!result.ok) {
            session.commandSeq = trial.commandSeq;
            return { ok: false, played, error: { ...result.error!, message: `${String((command as { type?: unknown }).type)} (${index + 1} of ${commands.length}) refused: ${result.error!.message}` }, ...(result.events ? { events } : {}) };
        }
    }
    session.run = trial.run;
    session.commandSeq = trial.commandSeq;
    session.actionsApplied += 1;
    return { ok: true, played, ...(session.start.events === 'none' ? {} : { events }), after: shortRun(session.run) };
};

const turnCommands = (a: string, b: string): Array<Record<string, unknown>> => [
    { type: 'board.tile_flip', targetTileId: a },
    { type: 'board.tile_flip', targetTileId: b },
    { type: 'board.turn_resolve' }
];

const applyCommand = (session: LabSession, command: Record<string, unknown>): LabActResult => {
    session.commandSeq += 1;
    const full = { schemaVersion: GAMEPLAY_CORE_SCHEMA_VERSION, commandId: `lab-${session.commandSeq}`, ...command };
    const result = reduceGameplayCommand(session.run, full);
    const detail = session.start.events ?? 'brief';
    const events = result.events.map((event) => stripEvent(event as unknown as Record<string, unknown>, detail === 'full' ? 'full' : 'brief'));
    const shown = detail === 'none' ? {} : { events };
    if (!result.accepted) {
        const rejected = events.find((event) => event.type === 'command.rejected');
        return { ok: false, played: { command }, error: { kind: 'rejected', message: String(rejected?.reason ?? 'rejected') }, ...shown };
    }
    session.run = result.run;
    session.actionsApplied += 1;
    return { ok: true, played: { command }, ...shown, after: shortRun(session.run) };
};

const applyStep = (session: LabSession, step: TestHallStep): LabActResult => {
    if (typeof step !== 'object' || step === null || typeof (step as { do?: unknown }).do !== 'string') {
        throw new LabError('a step is an object with "do" (a TestHallStep, `test-hall-rooms.ts`)', { got: step });
    }
    const next = playTestHallStep(session.run, step);
    if (next === null) {
        // A turn step whose card the rules refuse (a frozen or vined card) fails whole in the hall (`playTestHallStep`):
        // the lab names it as the half turn it would have been, with the card and the reason.
        const refused = testHallStepRefusal(session.run, step);
        return refused
            ? { ok: false, played: { step }, error: { kind: 'half-turn', message: `the turn cannot be played whole: ${refused}` } }
            : { ok: false, played: { step }, error: { kind: 'refused', message: 'the step could not be played (the rules refused it, or what it names is not there)' } };
    }
    // A step that changed nothing is reported, not hidden (a new object can still hold the same run).
    const unchanged = next === session.run || JSON.stringify(next) === JSON.stringify(session.run);
    // The hall now fails a turn step whose card the rules refuse (above). This stays as a backstop: a turn step that
    // ever comes back with a card left up and no try counted is reported, not passed.
    const turnStep = step.do === 'turn' || step.do === 'miss' || step.do === 'gambit';
    const halfTurn = turnStep && next.status === 'playing' && (next.board?.flippedTileIds.length ?? 0) > 0 && next.stats.tries === session.run.stats.tries;
    session.run = next;
    if (!unchanged) session.actionsApplied += 1;
    const warning = halfTurn ? 'the turn did not resolve: a card was left face up and no try was counted (a refused flip?)' : null;
    return {
        ok: !halfTurn,
        played: { step },
        after: shortRun(session.run),
        ...(unchanged ? { report: { unchanged: true } } : {}),
        ...(warning ? { error: { kind: 'half-turn', message: warning } } : {})
    };
};

/** Walk the session's hall room's script from where the session stands, line by line, as `walkTestHallRoom` does. */
const walkRoom = (session: LabSession): LabActResult => {
    const room = session.room;
    if (!room) throw new LabError('walk needs a session started from a test-hall room (start.hallRoom)');
    const lines = room.script.map((line, index) => {
        const before = session.run;
        const next = playTestHallStep(before, line.step);
        if (next === null) {
            const refused = testHallStepRefusal(before, line.step);
            return { line: index + 1, says: line.says, step: line.step, ok: false, problem: `could not be played${refused ? ` (${refused})` : ''}` };
        }
        session.run = next;
        session.actionsApplied += 1;
        const problem = line.expect(next, before);
        return { line: index + 1, says: line.says, step: line.step, ok: problem === null, ...(problem ? { problem } : {}), after: shortRun(next) };
    });
    const failures = lines.filter((line) => !line.ok).length;
    return { ok: failures === 0, played: { walk: room.id }, report: { room: room.id, failures, lines }, after: shortRun(session.run), ...(failures > 0 ? { error: { kind: 'expectation', message: `${failures} of ${lines.length} script lines failed` } } : {}) };
};

/**
 * Autoplay N floors with one of the soak's players (`soakRun`, every action checked against `SOAK_INVARIANTS`).
 * The soak builds its own run from a seed, so this plays the session's seed from the start (a classic or Wild run,
 * at the session's rules version and Depth) and leaves the session on the run the soak ended with.
 */
export const autoplaySession = (session: LabSession, options: LabAutoplayOptions = {}): LabActResult => {
    if (session.room) throw new LabError('autoplay plays whole runs from a seed; a hall room is an authored board (start a run by seed instead)');
    if (session.actionsApplied > 0) throw new LabError('autoplay plays from the run\'s start: use it before any other action, or start a new session');
    if (session.start.pace === 'fast' || session.start.mode === 'pass_and_play' || session.start.comboCashIn) {
        throw new LabError('autoplay plays the soak\'s runs: classic or wild, normal pace, no cash in (set by the player)');
    }
    const playerName = options.player ?? (session.start.mode === 'wild' ? 'wild' : 'average');
    const player = ALL_PLAYERS[playerName];
    if (!player) throw new LabError(`no soak player "${playerName}"`, { players: labPlayerNames() });
    if (Boolean(player.wild) !== (session.start.mode === 'wild')) throw new LabError(`player "${playerName}" ${player.wild ? 'plays only' : 'does not play'} the Wild setup; match start.mode`);
    const floors = intOption(options.floors, 'floors', 1, 500) ?? 1;
    const maxActions = intOption(options.maxActions, 'maxActions', 1, 200_000) ?? Math.max(4000, floors * 400);
    let last: RunState | null = null;
    const actionCounts: Record<string, number> = {};
    const report = soakRun({
        seed: session.run.runSeed,
        player,
        playerName,
        maxFloors: floors,
        maxActions,
        depth: session.start.depth ?? 0,
        ...(session.start.rulesVersion !== undefined ? { rulesVersion: session.start.rulesVersion } : {}),
        observe: (_before, next, action) => {
            last = next;
            const kind = action.split(':')[0]!;
            actionCounts[kind] = (actionCounts[kind] ?? 0) + 1;
        }
    });
    if (last) {
        session.run = last;
        session.actionsApplied += 1;
    }
    return {
        ok: report.violations.length === 0,
        played: { autoplay: { player: playerName, floors, maxActions } },
        report: {
            player: playerName,
            floorsCleared: report.floorsCleared,
            turns: report.turns,
            ended: report.ended,
            purchases: report.purchases,
            bombsUsed: report.bombsUsed,
            relicsBought: report.relicsBought,
            goldEarned: report.goldEarned,
            missesGranted: report.missesGranted,
            actions: actionCounts,
            violations: report.violations
        },
        after: shortRun(session.run),
        ...(report.violations.length > 0 ? { error: { kind: 'invariant', message: `${report.violations.length} soak invariant violation(s)` } } : {})
    };
};

const onlyKey = (action: object): string => {
    const keys = Object.keys(action);
    if (keys.length !== 1) throw new LabError('an action is an object with exactly one key', { got: keys, allowed: LAB_ACTION_KEYS });
    return keys[0]!;
};

export const LAB_ACTION_KEYS = ['step', 'command', 'flip', 'resolve', 'turn', 'match', 'study', 'descend', 'buy', 'bomb', 'peek', 'shuffle', 'walk', 'autoplay', 'inspect'] as const;

/** Apply one action. Throws a `LabError` for a malformed action; a refused one comes back `ok: false`. */
export const actOnSession = (session: LabSession, action: LabAction): LabActResult => {
    if (typeof action !== 'object' || action === null || Array.isArray(action)) throw new LabError('an action must be an object', { got: action });
    const key = onlyKey(action);
    const value = (action as Record<string, unknown>)[key];
    switch (key) {
        case 'step':
            return applyStep(session, value as TestHallStep);
        case 'command':
            if (typeof value !== 'object' || value === null || typeof (value as { type?: unknown }).type !== 'string') {
                throw new LabError('a command is an object with "type" (`gameplay-core-contracts.ts`); schemaVersion and commandId are filled in');
            }
            return applyCommand(session, value as Record<string, unknown>);
        case 'flip':
            return applyCommand(session, { type: 'board.tile_flip', targetTileId: tileIdOf(session.run, value as number | string) });
        case 'resolve':
            return applyCommand(session, { type: 'board.turn_resolve' });
        case 'turn': {
            if (!Array.isArray(value) || value.length !== 2) throw new LabError('turn takes two tiles: [a, b]');
            const [a, b] = [tileIdOf(session.run, value[0] as number | string), tileIdOf(session.run, value[1] as number | string)];
            return applyCommandsTogether(session, turnCommands(a, b), { turn: [a, b] });
        }
        case 'match': {
            if (typeof value !== 'string') throw new LabError('match takes a pair key');
            const halves = (session.run.board?.tiles ?? []).filter((tile) => tile.pairKey === value && tile.state === 'hidden');
            if (halves.length !== 2) throw new LabError(`pair "${value}" does not have two face-down cards`, { faceDown: halves.map((tile) => tile.id) });
            return applyCommandsTogether(session, turnCommands(halves[0]!.id, halves[1]!.id), { match: value, tiles: halves.map((tile) => tile.id) });
        }
        case 'study':
            return applyStep(session, { do: 'study' });
        case 'descend':
            return applyStep(session, { do: 'advance' });
        case 'buy': {
            if (typeof value !== 'string') throw new LabError('buy takes a store item id');
            const result = applyStep(session, { do: 'buy', item: value as never });
            if (result.ok) return result;
            const row = inspectStore(session.run) ? storeOffer(session.run).find((candidate) => candidate.id === value) : undefined;
            return { ...result, error: { kind: 'refused', message: row ? `the store refused ${value}: ${row.blocked ?? 'not sold'}` : `${value} is not on sale (no store stop open, or not stocked)` } };
        }
        case 'bomb':
            return value === true ? applyStep(session, { do: 'bomb' }) : applyCommand(session, { type: 'board.bomb', targetTileId: tileIdOf(session.run, value as number | string) });
        case 'peek':
            return applyCommand(session, { type: 'board.peek', targetTileId: tileIdOf(session.run, value as number | string) });
        case 'shuffle':
            return applyCommand(session, { type: 'board.shuffle' });
        case 'walk':
            return walkRoom(session);
        case 'autoplay':
            return autoplaySession(session, (value ?? {}) as LabAutoplayOptions);
        case 'inspect':
            return { ok: true, played: { inspect: value }, report: inspectSession(session, value as LabInspectWhat[]) };
        default:
            throw new LabError(`unknown action "${key}"`, { allowed: LAB_ACTION_KEYS });
    }
};

/** Apply a list of actions; a malformed one is reported in place like a refused one. */
export const actOnSessionAll = (session: LabSession, actions: readonly LabAction[], stopOnError = true): LabActResult[] => {
    const results: LabActResult[] = [];
    for (const action of actions) {
        let result: LabActResult;
        try {
            result = actOnSession(session, action);
        } catch (error) {
            result = { ok: false, played: action, error: labErrorJson(error) };
        }
        results.push(result);
        if (!result.ok && stopOnError) break;
    }
    return results;
};

// ---- A whole script (the CLI) --------------------------------------------------------------------

export interface LabScriptOutput {
    ok: boolean;
    start?: Record<string, unknown>;
    results?: Array<LabActResult & { index: number }>;
    final?: Record<string, unknown>;
    error?: ReturnType<typeof labErrorJson>;
    list?: unknown;
}

export const runLabScript = (input: unknown): LabScriptOutput => {
    try {
        if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new LabError('the script must be a JSON object: {"start": {...}, "actions": [...], "inspect": [...]}');
        const script = input as Partial<LabScript> & { list?: unknown };
        if (script.list !== undefined) {
            if (script.list === 'rooms') return { ok: true, list: labRoomList() };
            if (script.list === 'players') return { ok: true, list: labPlayerNames() };
            throw new LabError('list is "rooms" or "players"');
        }
        if (script.actions !== undefined && !Array.isArray(script.actions)) throw new LabError('actions must be an array');
        const session = startLabSession(script.start ?? {});
        const results = actOnSessionAll(session, script.actions ?? [], script.stopOnError !== false).map((result, index) => ({ index, ...result }));
        return {
            ok: results.every((result) => result.ok),
            start: { ...script.start, ...(session.room ? { room: session.room.id, mechanic: session.room.mechanic } : {}) },
            results,
            final: inspectSession(session, script.inspect ?? 'run')
        };
    } catch (error) {
        return { ok: false, error: labErrorJson(error) };
    }
};
