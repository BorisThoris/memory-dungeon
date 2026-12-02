/**
 * The game lab as an MCP server (stdio), for Claude Code: `.mcp.json` at the repo root registers it as `game-lab`.
 * Run by hand: node --import tsx scripts/game-lab-mcp.ts   (stdout carries the protocol only; logs go to stderr)
 *
 * The same operations as `yarn lab` (`scripts/game-lab-core.ts`), with sessions kept in memory for as long as the
 * server runs: `lab_start` makes one, `lab_act` plays actions on it, `lab_inspect` reads it, `lab_autoplay` plays
 * floors with a soak player. Every result is JSON text; a refused action is a result with `ok: false`, not a crash.
 * Docs: docs/internal-wiki/GAME_LAB.md.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { LabAction, LabSession } from './game-lab-core';

// Anything the rules log must not reach stdout, which is the protocol's.
console.log = console.info = console.debug = (...args: unknown[]): void => {
    process.stderr.write(`${args.map(String).join(' ')}\n`);
};

const main = async (): Promise<void> => {
    // Imported after the console is pointed at stderr, so nothing the rules log at load can reach stdout.
    const lab = await import('./game-lab-core');

    const sessions = new Map<string, LabSession>();
    let nextSession = 1;
    const MAX_SESSIONS = 64;

    type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };

    const reply = (value: unknown, isError = false): ToolResult => ({
        content: [{ type: 'text', text: JSON.stringify(value) }],
        ...(isError ? { isError: true } : {})
    });

    /** Run a tool body; a thrown error comes back as JSON, never as a stack. */
    const guarded = (body: () => unknown): ToolResult => {
        try {
            return reply(body());
        } catch (error) {
            return reply({ ok: false, error: lab.labErrorJson(error) }, true);
        }
    };

    const sessionOf = (id: string): LabSession => {
        const session = sessions.get(id);
        if (!session) throw new lab.LabError(`no session "${id}"`, { open: [...sessions.keys()] });
        return session;
    };

    const inspectWhat = z
        .array(z.enum(['run', 'board', 'visible', 'tiles', 'store']))
        .optional()
        .describe('What to read: run (floor, misses, bank, gold, relics, mutators, charges), board (the truth grid), visible (playerVisibleBoard: what the screen is told), tiles (every tile with index and id), store (the stop\'s offer). Default ["run"].');

    const startShape = {
        seed: z.number().int().min(0).optional().describe('Run seed (default 1). With hallRoom: overrides the room\'s run seed, as a reseeded walk does.'),
        rulesVersion: z.number().int().min(1).optional().describe('A rules version up to GAME_RULES_VERSION (the current one when omitted).'),
        mode: z.enum(['classic', 'wild', 'pass_and_play']).optional().describe('Run setup; classic by default.'),
        seats: z.number().int().optional().describe('pass_and_play seats (2 by default).'),
        pace: z.enum(['fast', 'normal']).optional().describe('fast = the test pace (?pace=fast): the Descent\'s ladder in 15 floors.'),
        depth: z.number().int().min(0).optional().describe('The Depths rung.'),
        runsFinished: z.number().int().min(0).optional().describe('Finished runs on the profile (which omens the Gate may draw).'),
        comboCashIn: z.boolean().optional().describe('Cash in (?combo2=1).'),
        hallRoom: z.string().optional().describe('Start in a test-hall room by id (test-hall-rooms.ts); lab_inspect with list "rooms" lists them.'),
        events: z.enum(['brief', 'full', 'none']).optional().describe('How much of each command\'s events lab_act returns (brief by default).')
    };

    const server = new McpServer({ name: 'game-lab', version: '1.0.0' });

    server.registerTool(
        'lab_start',
        {
            description:
                'Start a Memory Dungeon run in the game lab (the pure rules in src/shared, no browser) and return a session id with the run\'s state. ' +
                'By seed/rules version/mode/pace, or from a test-hall room. Use it to probe what a rule really does instead of writing a scratch tsx script.',
            inputSchema: { ...startShape, inspect: inspectWhat }
        },
        ({ inspect, ...start }) =>
            guarded(() => {
                if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
                const session = lab.startLabSession(start);
                const id = `s${nextSession++}`;
                sessions.set(id, session);
                return { ok: true, session: id, ...(session.room ? { room: session.room.id, mechanic: session.room.mechanic, script: session.room.script.map((line) => ({ step: line.step, says: line.says })) } : {}), ...lab.inspectSession(session, inspect ?? ['run', 'board']) };
            })
    );

    server.registerTool(
        'lab_act',
        {
            description:
                'Apply actions to a lab session, in order, through the game\'s own entry points. Each action is an object with one key: ' +
                '{"study":true} end the study window; {"flip":3} or {"flip":"tile-id"}; {"resolve":true}; {"turn":[a,b]} flip two and resolve; ' +
                '{"match":"pairKey"}; {"descend":true}; {"buy":"miss"} at a store stop; {"bomb":true} (at the face-up card) or {"bomb":tile}; {"peek":tile}; {"shuffle":true}; ' +
                '{"step":{...TestHallStep}} any hall step (test-hall-rooms.ts: sweep, inscribe, reroll, sell, hold, carve, travel, ...); ' +
                '{"command":{"type":"board.meteor","targetTileId":"..."}} any gameplay command (gameplay-core-contracts.ts; ids filled in); ' +
                '{"walk":true} play the hall room\'s scripted walkthrough and check each line; {"autoplay":{"floors":3,"player":"average"}}; {"inspect":["board"]}. ' +
                'A refused action returns ok:false with the rules\' reason and stops the list unless stopOnError is false.',
            inputSchema: {
                session: z.string().describe('The id lab_start returned.'),
                actions: z.array(z.record(z.string(), z.unknown())).describe('The actions, each an object with one key.'),
                stopOnError: z.boolean().optional().describe('Stop at the first refused action (default true).'),
                inspect: inspectWhat
            }
        },
        ({ session: id, actions, stopOnError, inspect }) =>
            guarded(() => {
                const session = sessionOf(id);
                const results = lab.actOnSessionAll(session, actions as unknown as LabAction[], stopOnError !== false).map((result, index) => ({ index, ...result }));
                return { ok: results.every((result) => result.ok), results, ...lab.inspectSession(session, inspect ?? ['run']) };
            })
    );

    server.registerTool(
        'lab_inspect',
        {
            description:
                'Read a lab session: the run state, the board as a compact text grid (truth), the player-visible board, every tile, or the store stop. ' +
                'Without a session, list "rooms" (test-hall rooms) or "players" (soak players), or "sessions".',
            inputSchema: {
                session: z.string().optional(),
                what: inspectWhat,
                list: z.enum(['rooms', 'players', 'sessions']).optional()
            }
        },
        ({ session: id, what, list }) =>
            guarded(() => {
                if (list === 'rooms') return { ok: true, rooms: lab.labRoomList() };
                if (list === 'players') return { ok: true, players: lab.labPlayerNames() };
                if (list === 'sessions') return { ok: true, sessions: [...sessions.entries()].map(([key, session]) => ({ session: key, start: session.start, status: session.run.status, level: session.run.board?.level ?? null })) };
                if (!id) throw new lab.LabError('give a session, or a list');
                return { ok: true, session: id, ...lab.inspectSession(sessionOf(id), what ?? ['run', 'board']) };
            })
    );

    server.registerTool(
        'lab_autoplay',
        {
            description:
                'Play whole floors with one of the soak\'s players (run-soak.ts: careful, average, sloppy, wild, planned, banker, informed-average, informed-careful), ' +
                'every action checked against the soak\'s invariants. Plays the session\'s seed from the start, so it needs a fresh classic/wild session ' +
                '(or give start options instead of a session to make one). Leaves the session on the run the soak ended with.',
            inputSchema: {
                session: z.string().optional(),
                start: z.object(startShape).optional().describe('Start options for a new session, when no session is given.'),
                floors: z.number().int().min(1).optional().describe('Floors to clear (default 1).'),
                player: z.string().optional().describe('A soak player (average by default; wild for a wild session).'),
                maxActions: z.number().int().min(1).optional(),
                inspect: inspectWhat
            }
        },
        ({ session: id, start, floors, player, maxActions, inspect }) =>
            guarded(() => {
                let key = id;
                if (!key) {
                    key = `s${nextSession++}`;
                    sessions.set(key, lab.startLabSession(start ?? {}));
                }
                const session = sessionOf(key);
                const result = lab.autoplaySession(session, { ...(floors !== undefined ? { floors } : {}), ...(player !== undefined ? { player } : {}), ...(maxActions !== undefined ? { maxActions } : {}) });
                return { session: key, ...result, ...lab.inspectSession(session, inspect ?? ['run']) };
            })
    );

    await server.connect(new StdioServerTransport());
};

main().catch((error: unknown) => {
    process.stderr.write(`game-lab MCP server failed to start: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
});
