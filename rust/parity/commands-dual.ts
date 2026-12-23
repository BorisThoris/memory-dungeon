/**
 * The command reducer on both cores (`docs/rust-rewrite/PLAN.md`, Phase 2): `soakRun` plays the TypeScript rules, and at
 * the states it passes through a battery of gameplay commands goes to `reduceGameplayCommand` in TypeScript and in
 * md-core (`md-wasm`). The run after, the command as parsed, every event and whether it was accepted must all agree.
 *
 * The battery is every command type, aimed at cards it may and may not be aimed at, and malformed commands. Each state is
 * asked twice: as the soak left it, and with charges of everything in hand, so powers a soak player rarely holds are used
 * too. What a flip or a pause leaves is asked again. Card picks are drawn from the seed and the step, so a run repeats.
 *
 * Usage: tsx rust/parity/commands-dual.ts [--players=careful,...] [--seeds=1-4] [--floors=30] [--every=5] [--shard=0/2]
 *        [--hall] [--hall-only] (the test hall's rooms besides the soak, or alone)
 * Needs the wasm build: `rust/parity/build-wasm.sh`. Fails on any difference or refusal, and when a command type was
 * never accepted (`--partial` allows that, for a small run).
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunState } from '../../src/shared/contracts';
import { reduceGameplayCommand } from '../../src/shared/gameplay-core';
import { gameplayCommandSchema } from '../../src/shared/gameplay-core-contracts';
import { createMulberry32, hashStringToSeed, pickRngIndex } from '../../src/shared/rng';
import { GAME_RULES_VERSION } from '../../src/shared/contracts';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';
import { playTestHallStep, testHallWalks } from '../../src/shared/test-hall-rooms';
import { WILD_PAIR_KEY } from '../../src/shared/tile-identity';
import { rerollPrice, storeOffer } from '../../src/shared/run-store-rules';
import { arg, field, firstDifference, range } from './compare';
import { type Json, type State, strip } from './soak-actions';

type MdWasm = { reduceCommand(run: string, command: string): string; storeOffer(run: string): string };
const require = createRequire(import.meta.url);
const pkg = arg('pkg', join(dirname(fileURLToPath(import.meta.url)), '..', 'target', 'wasm', 'pkg'));
const md = require(join(pkg, 'md_wasm.js')) as MdWasm;

type Command = Record<string, Json>;
type Answer = { ok?: { run: State; command: Json; events: Json; accepted: boolean }; refused?: string; error?: string };

const players = arg('players', Object.keys(SOAK_PLAYERS).join(',')).split(',').filter(Boolean) as Array<keyof typeof SOAK_PLAYERS>;
const [shard, shards] = arg('shard', '0/1').split('/').map(Number) as [number, number];
const seeds = range(arg('seeds', '1-4')).filter((_, index) => index % shards === shard);
const floors = Number(arg('floors', '30'));
const every = Number(arg('every', '5'));

const types = gameplayCommandSchema.options.map((option) => option.shape.type.value);
const accepted = new Map<string, number>(types.map((type) => [type, 0]));
const rejected = new Map<string, number>(types.map((type) => [type, 0]));
const tally = { runs: 0, states: 0, commands: 0, matched: 0, differed: 0, refused: 0, tsThrew: 0 };
const refusals = new Map<string, number>();
const throws = new Map<string, number>();
const differences = new Map<string, { count: number; example: string }>();
let storeRowsSeen = 0;

/** Plays one command on both cores and compares; answers TypeScript's run after it. */
const play = (run: RunState, command: Json, where: string): RunState => {
    tally.commands += 1;
    const type = String((command as Command | null)?.type ?? 'none');
    let result;
    try {
        result = reduceGameplayCommand(run, command);
    } catch (error) {
        // TypeScript's own event schema refused what it wrote: nothing to hold md-core to.
        tally.tsThrew += 1;
        throws.set(`${type}: ${String(error).slice(0, 160)}`, (throws.get(`${type}: ${String(error).slice(0, 160)}`) ?? 0) + 1);
        return run;
    }
    const into = result.accepted ? accepted : rejected;
    into.set(type, (into.get(type) ?? 0) + 1);
    const answer = JSON.parse(md.reduceCommand(JSON.stringify(strip(run)), JSON.stringify(command))) as Answer;
    if (!answer.ok) {
        tally.refused += 1;
        const feature = `${type}: ${answer.refused ?? `error ${answer.error}`}`;
        refusals.set(feature, (refusals.get(feature) ?? 0) + 1);
        return result.run;
    }
    const ts = JSON.parse(JSON.stringify({ command: result.command, events: result.events, accepted: result.accepted })) as State;
    const found = firstDifference(answer.ok as unknown as State, { ...ts, run: strip(result.run) }, '');
    if (found) {
        tally.differed += 1;
        const entry = differences.get(`${type} ${field(found)}`) ?? { count: 0, example: `${where} ${JSON.stringify(command)}: ${found}` };
        entry.count += 1;
        differences.set(`${type} ${field(found)}`, entry);
    } else tally.matched += 1;
    return result.run;
};

/** The stop's rows and its reroll price, as both cores give them (md-core has the shipped rules' only). */
const askStore = (run: RunState, where: string) => {
    if (run.runRulesVersion !== GAME_RULES_VERSION) return;
    tally.commands += 1;
    storeRowsSeen += 1;
    const answer = JSON.parse(md.storeOffer(JSON.stringify(strip(run)))) as { ok?: Json; refused?: string; error?: string };
    if (!answer.ok) {
        tally.refused += 1;
        const feature = `store: ${answer.refused ?? answer.error}`;
        refusals.set(feature, (refusals.get(feature) ?? 0) + 1);
        return;
    }
    const found = firstDifference(answer.ok, JSON.parse(JSON.stringify({ rows: storeOffer(run), reroll: rerollPrice(run) })) as Json, '');
    if (found) {
        tally.differed += 1;
        const entry = differences.get(`store ${field(found)}`) ?? { count: 0, example: `${where}: ${found}` };
        entry.count += 1;
        differences.set(`store ${field(found)}`, entry);
    } else tally.matched += 1;
};

/** A run holding a charge of everything, so a power is refused for its target and not for want of a charge. */
const stocked = (run: RunState): RunState => ({
    ...run,
    peekCharges: 2, bombCharges: 2, shuffleCharges: 2, regionShuffleCharges: 1, flashPairCharges: 2, meteorCharges: 1,
    crucibleCharges: 1, stormGlassCharges: 1, stillBellCharges: 2, sweepCharges: 1, inscribeCharges: 1,
    undoUsesThisFloor: 1, wildMatchesRemaining: 2, misersPurseOffers: 1, practiceMode: true,
    // Every card seen, so an Inscription is refused for its pair and not for a card not yet turned.
    sightedTileIds: (run.board?.tiles ?? []).map((tile) => tile.id),
    ...(run.status === 'resolving' && run.board?.flippedTileIds.length === 2 ? { gambitAvailableThisFloor: true, gambitThirdFlipUsed: false } : {})
});

const battery = (run: RunState, rng: () => number, id: (type: string) => string): Command[] => {
    const tiles = run.board?.tiles ?? [];
    const pick = <T,>(items: readonly T[]): T | undefined => (items.length > 0 ? items[pickRngIndex(rng, items.length)] : undefined);
    const hidden = tiles.filter((tile) => tile.state === 'hidden');
    const up = tiles.filter((tile) => tile.state === 'flipped');
    const sighted = hidden.filter((tile) => ((run as { sightedTileIds?: string[] }).sightedTileIds ?? []).includes(tile.id) && tile.tileTraitKind == null);
    const down = pick(hidden)?.id ?? 'no-card';
    const other = pick(hidden)?.id ?? 'no-card';
    const facing = pick(up)?.id ?? 'no-card';
    const traits = ['echo', 'heavy', 'conduit', 'stasis'] as const;
    const trait = pick(tiles.filter((tile) => tile.state === 'hidden' && tile.tileTraitKind != null))?.tileTraitKind ?? pick(traits)!;
    const columns = Number(run.board?.columns ?? 1);
    const make = (type: string, fields: Command = {}): Command => ({ schemaVersion: 1, commandId: id(type), type, ...fields });
    return [
        make('board.tile_flip', { targetTileId: down }),
        make('board.tile_flip', { targetTileId: facing }),
        make('board.turn_resolve'),
        make('board.turn_resolve', { encorePairKeys: [...new Set(up.map((tile) => tile.pairKey))] }),
        make('phase.memorize_complete'),
        make('phase.memorize_complete', { skipMomentum: 1 + pickRngIndex(rng, 2) }),
        make('floor.advance'),
        make('board.peek', { targetTileId: down }),
        make('board.pin_toggle', { targetTileId: down }),
        make('board.pin_toggle', { targetTileId: run.pinnedTileIds?.[0] ?? facing }),
        make('board.bomb', { targetTileId: facing }),
        make('board.meteor', { targetTileId: down }),
        make('board.crucible', { targetTileId: facing }),
        make('board.storm_glass'),
        make('board.still_bell'),
        make('board.sweep', { trait }),
        make('board.inscribe', { targetTileId: pick(sighted)?.id ?? down, trait: pick(['echo', 'conduit', 'stasis'])! }),
        make('board.shuffle'),
        make('board.region_shuffle', { rowIndex: pickRngIndex(rng, Math.max(1, Math.ceil(tiles.length / columns))) }),
        make('board.tile_swap', { firstTileId: down, secondTileId: other }),
        make('board.flash_pair'),
        make('board.undo_resolve'),
        make('board.gambit_commit', { targetTileId: down }),
        make('board.curio_greet'),
        make('board.final_pair_reveal'),
        make('board.reflow', { columns: 1 + pickRngIndex(rng, Math.max(1, tiles.length)) }),
        make('run.take_relic', { relicId: 'misers_purse' }),
        make('run.take_relic', { relicId: 'misers_purse', replaceRelicId: pick(['deep_pockets', 'gilded_chain', 'long_look', 'tallow_candle'])! }),
        make('run.pause', { pausedAtMs: 1000, timerSnapshot: { memorizeRemainingMs: 420, resolveRemainingMs: null, debugRevealRemainingMs: 7 } }),
        make('run.resume', { resumedAtMs: 2000 }),
        make('debug.reveal_activate', { disableAchievementsOnDebug: rng() < 0.5 }),
        make('debug.reveal_deactivate', { reason: pick(['timer_elapsed', 'resume_expired', 'phase_ended'])! }),
        make('wild_match.consume', { wildTileId: up.find((tile) => tile.pairKey === WILD_PAIR_KEY)?.id ?? up[0]?.id ?? 'no-card', pairedTileId: up.find((tile) => tile.pairKey !== WILD_PAIR_KEY)?.id ?? 'no-card' }),
        make('effects.apply', { definitionId: 'findable.score_glint', definitionVersion: 1, facts: { matchedFindables: rng() < 0.7 ? ['score_glint'] : [] } }),
        make('effects.apply', { definitionId: 'trait.conduit_echo_peek', definitionVersion: 1, facts: { matchedTraits: rng() < 0.8 ? ['conduit'] : [], adjacentTraits: rng() < 0.7 ? ['echo'] : [] } })
    ];
};

/** Commands the schema must read the same way on both sides: refused ones, and ones at the edge of a rule. */
const MALFORMED: Json[] = [
    null, 'board.shuffle', [], {},
    { schemaVersion: 1, commandId: 'x', type: 'board.nothing' },
    { schemaVersion: 2, commandId: 'x', type: 'board.shuffle' },
    { schemaVersion: 1, commandId: '', type: 'board.shuffle' },
    { schemaVersion: 1, commandId: 'c'.repeat(161), type: 'board.shuffle' },
    { schemaVersion: 1, commandId: '😀'.repeat(80), type: 'board.shuffle' },
    { schemaVersion: 1, commandId: '😀'.repeat(81), type: 'board.shuffle' },
    { schemaVersion: 1, commandId: 'x', type: 'board.shuffle', extra: 1 },
    { schemaVersion: 1, commandId: 'x', type: 'board.peek' },
    { schemaVersion: 1, commandId: 'x', type: 'board.peek', targetTileId: 5 },
    { schemaVersion: 1, commandId: 'x', type: 'board.sweep', trait: 'volatile' },
    { schemaVersion: 1, commandId: 'x', type: 'board.reflow', columns: 0 },
    { schemaVersion: 1, commandId: 'x', type: 'board.reflow', columns: 2.5 },
    { schemaVersion: 1, commandId: 'x', type: 'board.region_shuffle', rowIndex: -1 },
    { schemaVersion: 1, commandId: 'x', type: 'board.region_shuffle', rowIndex: 9007199254740992 },
    { schemaVersion: 1, commandId: 'x', type: 'board.region_shuffle', rowIndex: 9007199254740991 },
    { schemaVersion: 1, commandId: 'x', type: 'phase.memorize_complete', skipMomentum: 3 },
    { schemaVersion: 1, commandId: 'x', type: 'board.turn_resolve', encorePairKeys: [''] },
    { schemaVersion: 1, commandId: 'x', type: 'board.turn_resolve', encorePairKeys: Array(81).fill('k') },
    { schemaVersion: 1, commandId: 'x', type: 'run.take_relic', relicId: 'misers_purse', replaceRelicId: null },
    { schemaVersion: 1, commandId: 'x', type: 'run.take_relic', relicId: 'misers_purse', replaceRelicId: 'spyglass' },
    { schemaVersion: 1, commandId: 'x', type: 'run.pause', pausedAtMs: 1, timerSnapshot: { memorizeRemainingMs: null, resolveRemainingMs: null } },
    { schemaVersion: 1, commandId: 'x', type: 'run.pause', pausedAtMs: 1, timerSnapshot: { memorizeRemainingMs: -1, resolveRemainingMs: null, debugRevealRemainingMs: null } },
    { schemaVersion: 1, commandId: 'x', type: 'effects.apply', definitionId: 'findable.score_glint', definitionVersion: 1 },
    { schemaVersion: 1, commandId: 'x', type: 'effects.apply', definitionId: 'findable.score_glint', definitionVersion: 2 },
    { schemaVersion: 1, commandId: 'x', type: 'effects.apply', definitionId: 'findable.nothing', definitionVersion: 1 },
    { schemaVersion: 1, commandId: 'x', type: 'effects.apply', definitionId: 'findable.score_glint', definitionVersion: 1, facts: { surprise: true } },
    { schemaVersion: 1, commandId: 'x', type: 'effects.apply', definitionId: 'findable.score_glint', definitionVersion: 1, facts: { matchedFindables: ['gold'] } }
];

/** Asks the battery of one state, as it is and with charges in hand. */
const ask = (before: RunState, key: string, where: string) => {
    const rng = createMulberry32(hashStringToSeed(`commands:${key}`));
    for (const [kind, run] of [['as is', before], ['stocked', stocked(before)]] as const) {
        tally.states += 1;
        let n = 0;
        const id = (type: string) => `${type}:${key}:${n++}`;
        for (const command of battery(run, rng, id)) {
            const next = play(run, command, `${where} ${kind}`);
            // A flip opens the powers aimed at a card face up; a pause and a reveal, their ends.
            const follow = next !== run && kind === 'stocked' && ['board.tile_flip', 'run.pause', 'debug.reveal_activate'].includes(String(command.type));
            if (follow) for (const second of battery(next, rng, id)) play(next, second, `${where} ${kind} after ${String(command.type)}`);
        }
        // The joker beside any other card, face up and not yet resolved: what its token is spent on.
        const joker = kind === 'stocked' && run.board?.tiles.find((tile) => tile.pairKey === WILD_PAIR_KEY && tile.state === 'hidden');
        const partner = run.board?.tiles.find((tile) => tile.pairKey !== WILD_PAIR_KEY && tile.state === 'hidden');
        if (joker && partner && run.board?.flippedTileIds.length === 0) {
            const flip = (from: RunState, targetTileId: string) =>
                play(from, { schemaVersion: 1, commandId: id('board.tile_flip'), type: 'board.tile_flip', targetTileId }, `${where} joker`);
            const both = flip(flip(run, joker.id), partner.id);
            for (const command of battery(both, rng, id)) play(both, command, `${where} joker up`);
        }
    }
};

const started = Date.now();
const hallOnly = process.argv.includes('--hall-only');
if (hallOnly || process.argv.includes('--hall')) {
    // Every room at its own seed, before each step of its script: the boards a soak rarely deals, on the older rules too.
    testHallWalks().filter(({ runSeed }) => runSeed == null).filter((_, index) => index % shards === shard).forEach(({ room }) => {
        let run = room.build();
        for (const [at, line] of room.script.entries()) {
            ask(run, `${room.id}:${at}`, `hall ${room.id} step ${at}`);
            const next = playTestHallStep(run, line.step);
            if (next === null) break;
            run = next;
        }
        tally.runs += 1;
    });
}
for (const player of hallOnly ? [] : players) {
    for (const seed of seeds) {
        let step = 0;
        soakRun({
            seed, player: SOAK_PLAYERS[player], playerName: player, maxFloors: floors,
            observe: (before, _after, label) => {
                const at = step++;
                // Every stop, before each thing the soak does at it.
                if (before.status === 'levelComplete' && before.storeStock) askStore(before, `${player}-${seed} step ${at} (${label}) store`);
                if (at === 0) MALFORMED.forEach((command) => play(before, command, `${player}-${seed} malformed`));
                // Floors begin and end rarely, so those states are always asked.
                if (at % every === 0 || before.status === 'levelComplete' || before.status === 'memorize') {
                    ask(before, `${player}:${seed}:${at}`, `${player}-${seed} step ${at} (${label})`);
                }
            }
        });
        tally.runs += 1;
    }
}

const never = types.filter((type) => (accepted.get(type) ?? 0) === 0);
console.log(JSON.stringify({
    players, seeds: seeds.length, shard: `${shard}/${shards}`, seconds: Math.round((Date.now() - started) / 1000), ...tally, storeRowsSeen,
    accepted: Object.fromEntries(accepted), rejected: Object.fromEntries(rejected), neverAccepted: never,
    refusals: Object.fromEntries(refusals), tsThrows: Object.fromEntries(throws),
    differences: Object.fromEntries([...differences].sort((a, b) => b[1].count - a[1].count))
}, null, 1));
const covered = never.length === 0 || process.argv.includes('--partial');
// A run that asked nothing proves nothing.
process.exitCode = tally.commands > 0 && tally.differed + tally.refused === 0 && covered ? 0 : 1;
