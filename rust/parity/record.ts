/**
 * The parity corpus: plays the TypeScript rules (read-only imports of `src/shared`) and writes each run as a trace
 * md-parity replays through md-core (`docs/rust-rewrite/PLAN.md`, section 4).
 *
 * A trace is gzipped JSON lines:
 *   line 1: {"trace", "kind": "soak" | "hall", "seed", "player"?, "room"?, "initial": RunState}
 *   then one line per action: {"i", "action": {...}, "set": {key: value}, "del": [key]}
 * where `set`/`del` turn the state before the action into the state after it (top-level keys only).
 * The journals are left out of every state: they are on the harness's ignore list.
 *
 * Usage: tsx rust/parity/record.ts <outDir> [--seeds=1-8] [--players=careful,average,sloppy] [--floors=30] [--hall]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type RunState } from '../../src/shared/contracts';
import { SOAK_PLAYERS, soakRelicBans, soakRun, soakStartingKit } from '../../src/shared/run-soak';
import { playTestHallStep, testHallWalks, type TestHallStep } from '../../src/shared/test-hall-rooms';
import { chooseRealmDoor } from '../../src/shared/realm-rules';

/**
 * A study with Flurry grabs, as its presses. An odd last press is held, then either a wrong tap ended the study (the held
 * card goes back down) or the sim's next press was refused (a card frozen in the grab) and the card stays up into play:
 * `held` says which, read off the run after.
 */
const studyFlurryAction = (before: RunState, after: RunState) => {
    const presses = after.flipHistory.slice(before.flipHistory.length);
    const last = presses[presses.length - 1];
    const held = presses.length % 2 === 1 && last !== undefined && (after.board?.flippedTileIds ?? []).includes(last);
    return held ? { do: 'studyFlurry', presses, held: true } : { do: 'studyFlurry', presses };
};

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type State = Record<string, Json>;
type Action = Record<string, Json>;

const IGNORED_KEYS = new Set(['gameplayEventJournal', 'gameplayCommandJournal']);

const strip = (run: RunState): State => {
    const out: State = {};
    for (const [key, value] of Object.entries(JSON.parse(JSON.stringify(run)) as State)) {
        if (!IGNORED_KEYS.has(key)) out[key] = value;
    }
    return out;
};

const patch = (before: State, after: State): { set: State; del: string[] } => {
    const set: State = {};
    const del: string[] = [];
    for (const key of Object.keys(after)) {
        if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) set[key] = after[key]!;
    }
    for (const key of Object.keys(before)) if (!(key in after)) del.push(key);
    return { set, del };
};

const flipped = (run: RunState): string[] => run.board?.flippedTileIds ?? [];

/** The soak's action strings carry no target: read it off the states before and after. */
const soakAction = (label: string, before: RunState, after: RunState): Action => {
    const [head, ...rest] = label.split(':');
    switch (head) {
        case 'study':
            // The soak's study may grab pairs in the Flurry first (`studyWithFlurry`): only a plain study is a plain action.
            return JSON.stringify(before.board) === JSON.stringify(after.board) && before.flipHistory.length === after.flipHistory.length ? { do: 'study' } : studyFlurryAction(before, after);
        case 'resolve':
        case 'descend':
        case 'shuffle':
            return { do: head };
        case 'flip': {
            const added = flipped(after).filter((id) => !flipped(before).includes(id));
            // A flip that resolves at once (a three's third, a match turned at once) leaves no card face up: the history names it.
            const turned = after.flipHistory.length === before.flipHistory.length + 1 ? after.flipHistory[before.flipHistory.length] : undefined;
            if (added.length === 1) return { do: 'flip', tileId: added[0]! };
            if (turned) return { do: 'flip', tileId: turned };
            // A flip the rules refused (the soak names no card) left the run as it was: md-core is asked to flip no
            // card, and must leave the run as it was too.
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'flip', tileId: '' } : { do: 'raw', label };
        }
        case 'bomb':
            return flipped(before).length === 1 ? { do: 'bomb', tileId: flipped(before)[0]! } : { do: 'raw', label };
        case 'peek': {
            const added = after.peekRevealedTileIds.filter((id) => !before.peekRevealedTileIds.includes(id));
            return added.length > 0 ? { do: 'peek', tileId: added[0]! } : { do: 'raw', label };
        }
        case 'travel': {
            // The soak names no door: the one walked through is the first that leads where the run now heads.
            const next = (after as { nextRealm?: { realmId: string; severity: string } }).nextRealm;
            const doors = ((before as { realmDoors?: { realmId: string; severity: string }[] }).realmDoors ?? []);
            const door = next ? doors.findIndex((_, index) => JSON.stringify(chooseRealmDoor(before, index).nextRealm) === JSON.stringify(next)) : -1;
            return door >= 0 ? { do: 'travel', door } : { do: 'raw', label };
        }
        case 'buy':
            return { do: 'buy', id: rest.join(':') };
        case 'zone-flip': {
            // The Zone's flip names no card: it is the first card the flip history gained (the last one resolves the Zone,
            // whose replay turns the cards again after it).
            const tileId = after.flipHistory[before.flipHistory.length];
            if (tileId) return { do: 'zoneFlip', tileId };
            // A zone flip the rules refused (the soak's pick, no card named) left the run as it was, as one of no card must.
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'zoneFlip', tileId: '' } : { do: 'raw', label };
        }
        case 'carve': {
            // The soak's carve names no direction: it is the one the run carries after it (none when the carve was refused).
            const direction = (after as { carveDirection?: string }).carveDirection;
            if (direction && JSON.stringify(after) !== JSON.stringify(before)) return { do: 'carve', direction };
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'carve', direction: '' } : { do: 'raw', label };
        }
        case 'zone-resolve':
            return { do: 'zoneResolve' };
        default:
            return { do: 'raw', label };
    }
};

const arg = (name: string, fallback: string): string =>
    process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const range = (spec: string): number[] => {
    const [from, to] = spec.split('-').map(Number);
    return Array.from({ length: (to ?? from!) - from! + 1 }, (_, index) => from! + index);
};

const outDir = process.argv[2];
if (!outDir || outDir.startsWith('--')) {
    console.error('usage: tsx rust/parity/record.ts <outDir> [--seeds=1-8] [--players=careful,average,sloppy] [--floors=30] [--hall]');
    process.exit(2);
}
mkdirSync(outDir, { recursive: true });

const write = (name: string, header: Record<string, Json>, initial: State, steps: Array<{ action: Action; after: State }>): number => {
    const lines = [JSON.stringify({ trace: name, ...header, initial })];
    let previous = initial;
    steps.forEach(({ action, after }, i) => {
        lines.push(JSON.stringify({ i, action, ...patch(previous, after) }));
        previous = after;
    });
    writeFileSync(join(outDir, `${name}.jsonl.gz`), gzipSync(lines.join('\n') + '\n'));
    return steps.length;
};

const players = arg('players', 'careful,average,sloppy').split(',').filter(Boolean) as Array<keyof typeof SOAK_PLAYERS>;
const floors = Number(arg('floors', '30'));
let traces = 0;
let actions = 0;
for (const player of players) {
    for (const seed of range(arg('seeds', '1-8'))) {
        let initial: State | null = null;
        const steps: Array<{ action: Action; after: State }> = [];
        soakRun({
            seed,
            player: SOAK_PLAYERS[player],
            playerName: player,
            maxFloors: floors,
            observe: (before, after, label) => {
                initial ??= strip(before);
                steps.push({ action: soakAction(label, before, after), after: strip(after) });
            }
        });
        if (initial) {
            // The createNewRun options soakRun passes this player (`run-soak.ts`), so md-parity can create the run itself.
            // The Wild player starts a Wild run; the banning player its own legal ban list; the kitted player a kit of its seed.
            const self = SOAK_PLAYERS[player];
            const bans = self.bans ? soakRelicBans(seed, self.bans) : [];
            const kit = self.kit === 'random' ? soakStartingKit(seed) : self.kit ?? null;
            const create = {
                runSeed: seed,
                waitOnMiss: self.waitOnMiss === true,
                runsFinished: seed % 12,
                depth: 0,
                ...(self.wild ? { wild: true } : {}),
                ...(bans.length > 0 ? { relicBans: bans } : {}),
                ...(kit ? { startingKit: kit } : {}),
                // Not a creation option: the soak sets it over the created run for a player who cashes in.
                ...(self.cashInPot != null ? { comboCashIn: true } : {})
            };
            actions += write(`soak-${player}-${seed}`, { kind: 'soak', seed, player, floors, create }, initial, steps);
            traces += 1;
        }
    }
}

if (process.argv.includes('--hall')) {
    for (const { room, runSeed } of testHallWalks()) {
        const built = room.build();
        let run: RunState = runSeed == null ? built : { ...built, runSeed };
        const initial = strip(run);
        const steps: Array<{ action: Action; after: State }> = [];
        for (const line of room.script) {
            const next = playTestHallStep(run, line.step as TestHallStep);
            if (next === null) break;
            steps.push({ action: line.step as unknown as Action, after: strip(next) });
            run = next;
        }
        actions += write(`hall-${room.id}-${runSeed ?? 'own'}`, { kind: 'hall', room: room.id, seed: run.runSeed }, initial, steps);
        traces += 1;
    }
}

console.log(JSON.stringify({ outDir, traces, actions }));
