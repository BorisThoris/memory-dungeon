/**
 * The store ablation (ST-0 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`). Run:
 *
 *   yarn soak --ablate-store [--seeds=200] [--floors=60] [--arms=none,normal | --arms=all] [--legacy] [--jobs=8] [--json=out.json]
 *
 * The rules-113 split: `--arms=none,normal,no-held-ranks,no-choices,no-ranks-no-choices` (`SoakStoreArm`) adds the
 * paired differences against `normal`, the overlap of the held relic's ranks row and the stop's choices, and per arm
 * the ranks bought, Deep Pockets bought, the choices made and the gold left at the end. `--seed-base=N` moves the seeds.
 *
 * Plays the same seeds with the store on and off, per informed player (`INFORMED_SOAK_PLAYERS`, who remember
 * what they see and shop by a fixed plan), and prints the **paired per-seed difference** in floors cleared with a
 * 95% interval. Bare medians at 60 seeds swing about two floors, so a gate on them reads noise; the paired
 * difference does not. Arms: `none` (the player buys nothing at a stop), `consumables`, `relics`, `normal`.
 * `--legacy` adds the fixed-miss-rate `average` and `careful` players, which is what the informed players are
 * calibrated against (store off).
 *
 * Then the store's own counts, from the `normal` arm: per relic (R14) how often it was on a shelf, affordable,
 * bought, what it was bought over, floors from purchase to its first trigger (`relic-trigger-log.ts`; empty
 * before rules 109) and the depth of the runs that held it; per stop index (ST-1) the gold held against the
 * shelf's median price; stranded runs (R11); the bank each floor opened with against its cap and the misses
 * paid on the floor a run died on; pairs that left the board unremembered (G8, bypass); and evolutions.
 *
 * `--jobs=N` splits the runs over N child processes (`--shard=k/N`), each writing its share to a JSON file.
 *
 * `--ready=a,b` (measurement only) readies the named held-back pool relics (`heldBackRelics`) on the shelf for this run
 * alone, through `withRelicsReady` (the mechanism of `yarn soak --relic-value --include-held`): every shard readies them
 * too, and the ready set is put back afterwards. It asks the question a store-off gift cannot: does a held relic that pays
 * in gold, on the shelf, keep the store's gain? With `--ready` (or `--pick-shares`) the report adds each relic's share
 * of first purchases in the `normal` arm, against ST-4's bars (under 1/(2N) or over 25%; a relic judged under the value
 * buyer, `PICK_SHARE_JUDGED_BY_VALUE`, reads `LOW, exempt` under 1/(2N)). Without either, the output is unchanged.
 *
 * `--unready=a,b` (measurement only) is the counterpart: it takes the named shipped pool relics off the shelf for this run
 * (`withRelicsUnready`), so a smaller pool can be measured on the current rules (the shelf dilution study, rules 120:
 * the 21-relic shelf of rules 116 is `--unready=compass_needle,masons_square,lodestone,bellows,jewelers_loupe,gravediggers_spade`).
 *
 * The ban list (`relic-ban-rules.ts`): `--arms=none,normal,banned` plays a third arm, the normal store on a run started with
 * a ban list, and adds its paired difference against `normal`. `--bans=N` (default 10) draws a random legal list per seed
 * (`soakRelicBans`, clamped to the cap: nine at rules 120); `--ban-list=a,b` bans the named relics on every seed instead
 * (held to the rules the same way), for a chosen list such as the weakest relics.
 *
 * `--buyer=value` (measurement only, 2026-12-10) plays the informed players' planned buyer with its relics ranked by measured
 * value (`ABLATION_BUYER_VALUES`, set as the player's `plannedValues`) instead of by what they act on: the question whether
 * ST-4's pick-share bar measures the relics or the buyer's category order. Only the ranking changes; it is not the one-relic
 * `value` buyer of `yarn soak --relic-value`'s phase B. `--buyer=category` (the default) is the shipped plan.
 *
 * Shelf growth past 30 (measurement only, 2026-12-15; `STOP_SHELF_EXPERIMENT` in `stop-choice-rules.ts`):
 * `--shelf-draw=unseen-first` draws, within each rolled rarity, relics not yet shown this run before ones already shown;
 * `--shelf-places=N` fills N shelf places instead of three. `--shelf-draw=today` and no `--shelf-places` are the shipped draw.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { GAME_RULES_VERSION, type RelicId } from '../src/shared/contracts';
import { isActBossLevel } from '../src/shared/floor-mutator-schedule';
import { createMulberry32, hashStringToSeed, pickRngIndex } from '../src/shared/rng';
import { RELIC_IDS } from '../src/shared/run-relic-rules';
import { RELIC_POOL_FAMILY, RELIC_POOL_READY } from '../src/shared/relic-pool-rules';
import { formatSoakEconomy, formatStopChoices } from './soak-economy-report';
import { heldBackRelics, PICK_SHARE_HIGH, pickShareBar, pickShareLow, withRelicsReady, withRelicsUnready } from './soak-relic-value';
import { legalRelicBans } from '../src/shared/relic-ban-rules';
import { STOP_SHELF_RELICS, withStopShelfExperiment } from '../src/shared/stop-choice-rules';
import {
    soakRelicBans,
    INFORMED_SOAK_PLAYERS,
    SOAK_PLAYERS,
    SOAK_STORE_ARMS,
    evolvingSoakPlayer,
    soakRun,
    storeRelicPool,
    type SoakPlayer,
    type SoakRunReport,
    type SoakStoreArm
} from '../src/shared/run-soak';

/** What one run sends back from a shard: the report without its per-mechanic counters. */
type AblationRun = Pick<
    SoakRunReport,
    | 'floorsCleared' | 'ended' | 'purchases' | 'relicsBought' | 'evolutions' | 'firstEvolutionFloor' | 'fusions' | 'stops' | 'fourthRelicStop'
    | 'relicLedger' | 'evolutionsOffered' | 'floorStarts' | 'deathFloor' | 'memory' | 'goldEarned' | 'goldBySource' | 'goldAtEnd' | 'stopChoice'
    | 'sweepsBought' | 'sweepsUsed' | 'inscriptionsBought' | 'inscriptionsUsed' | 'blueprints' | 'rankedOffersShown' | 'rankedOffersAffordable' | 'rankedOffersBought'
> & { player: string; arm: SoakStoreArm; seedIndex: number; violations: number; relicBans?: number };

const SEED_BASE = 31_337;
/** The first act boss's floor on the current rules: the first floor a blueprint can drop (ST-6's evolution report). */
const FIRST_BOSS_LEVEL = Array.from({ length: 200 }, (_unused, index) => index + 1).find((level) => isActBossLevel(level, GAME_RULES_VERSION)) ?? 0;
const SEED_STEP = 7_919;
const SPLIT_ARMS: readonly SoakStoreArm[] = ['no-held-ranks', 'no-choices', 'no-ranks-no-choices'];

/**
 * `--buyer=value` (measurement only): floors each relic is worth, per informed player, for the planned buyer's ranking.
 *
 * Source (2026-12-10, rules 121, the 27-relic shelf; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Pick share and the
 * buyer"): `yarn soak --relic-value --include-held --choice=off --seeds=200 --seed-base=777001` (a base apart from the
 * ablation's 31337 and 1000003), per player, every shelvable relic and the five candidates (Pendulum, Cornerstone, Stasis Seal,
 * Heavy Mallet, Clean Sweep). A floors relic is worth its mean paired floors gained when gifted at the first stop with the
 * store off (the careful player's intervals are about +-1.5 floors, so the middle of its order is partly noise). A gold relic
 * is worth the gold it earned when gifted, times the store's average floors per gold spent (the category buyer on the
 * 27-relic shelf, both ablation bases: 4.63 floors for 944 gold, average; 10.02 for 1,978, careful). A score relic gains 0.
 * The Surveyor’s Chain (rules 125) was measured the same way on its own (200 seeds, base 777001, 2026-12-12).
 */
export const ABLATION_BUYER_VALUES: Readonly<Record<keyof typeof INFORMED_SOAK_PLAYERS, Readonly<Partial<Record<RelicId, number>>>>> = {
    'informed-average': {
        pendulum: 2.64, compass_needle: 2.20, surveyors_chain: 1.76, frenzy_dial: 1.50, moss_heart: 1.49, second_wind: 1.43,
        masons_square: 1.28, mend_thread: 1.22, tallow_candle: 1.19, long_look: 1.18, deep_pockets: 1.08,
        gravediggers_spade: 1.00, gamblers_purse: 0.87, jewelers_loupe: 0.83, lead_apron: 0.80, bellows: 0.62,
        cartographers_pin: 0.60, lodestone: 0.43, tide_heart: 0.41, conduit_coil: 0.36, cinder_heart: 0.35,
        bone_heart: 0.34, interest_coin: 0.31, cornerstone: 0.27, hot_streak: 0.14, gilded_chain: 0.12,
        stasis_seal: 0.12, blood_price: 0.07, heavy_mallet: 0.07, clean_sweep: 0.07, minted_halo: 0.00,
        glass_crown: 0.00, stasis_anchor: 0.00
    },
    'informed-careful': {
        pendulum: 7.57, jewelers_loupe: 4.72, masons_square: 4.47, tide_heart: 3.89, compass_needle: 3.53,
        bone_heart: 3.21, long_look: 3.14, frenzy_dial: 2.93, cinder_heart: 2.82, gamblers_purse: 2.76,
        moss_heart: 2.40, cartographers_pin: 2.34, conduit_coil: 2.19, gravediggers_spade: 2.15,
        tallow_candle: 1.98, second_wind: 1.90, lodestone: 1.83, bellows: 1.66, stasis_anchor: 1.64,
        surveyors_chain: 1.51, deep_pockets: 1.50, mend_thread: 1.45, lead_apron: 0.64, interest_coin: 0.55, cornerstone: 0.45,
        hot_streak: 0.29, gilded_chain: 0.23, stasis_seal: 0.22, clean_sweep: 0.14, heavy_mallet: 0.13,
        blood_price: 0.10, minted_halo: 0.00, glass_crown: 0.00
    }
};

/**
 * `--buyer=category|value`: the category buyer leaves the players as they are (the shipped plan); the value buyer gives each
 * informed player its `ABLATION_BUYER_VALUES` table as `plannedValues`. Returns the buyer's name; throws on an unknown one.
 */
export const applyAblationBuyer = (players: Record<string, SoakPlayer>, raw: string | undefined): 'category' | 'value' => {
    const buyer = raw ?? 'category';
    if (buyer !== 'category' && buyer !== 'value') throw new Error(`--buyer=${buyer}: the buyers are category, value`);
    if (buyer === 'value') {
        for (const [name, player] of Object.entries(players)) {
            const values = ABLATION_BUYER_VALUES[name as keyof typeof ABLATION_BUYER_VALUES];
            if (!values) throw new Error(`--buyer=value: no value table for ${name}`);
            players[name] = { ...player, plannedValues: values };
        }
    }
    return buyer;
};

const parseArgs = (argv: readonly string[]) => {
    const value = (name: string): string | undefined => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
    const count = (name: string, fallback: number): number => {
        const parsed = Number.parseInt(value(name) ?? '', 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    const armsRaw = value('arms') ?? 'none,normal';
    const arms = (armsRaw === 'all' ? [...SOAK_STORE_ARMS] : armsRaw.split(',')) as SoakStoreArm[];
    for (const arm of arms) if (!SOAK_STORE_ARMS.includes(arm)) throw new Error(`unknown arm ${arm}; arms are ${SOAK_STORE_ARMS.join(', ')}`);
    if (!arms.includes('none')) arms.unshift('none');
    const players: Record<string, SoakPlayer> = { ...INFORMED_SOAK_PLAYERS, ...(argv.includes('--legacy') ? { average: SOAK_PLAYERS.average, careful: SOAK_PLAYERS.careful } : {}) };
    const only = value('players')?.split(',');
    // ST-6: `--evolve` plays each player as the evolution chaser (`evolvingSoakPlayer`), under its own name.
    // `--evolve=soft` plays the soft chaser: ingredients first, then the plan, its gold not saved for them.
    if (argv.some((arg) => arg === '--evolve' || arg === '--evolve=soft')) for (const [name, player] of Object.entries(players)) players[name] = evolvingSoakPlayer(player, argv.includes('--evolve=soft') ? 'soft' : true);
    if (only) for (const name of Object.keys(players)) if (!only.includes(name)) delete players[name];
    const buyer = applyAblationBuyer(players, value('buyer'));
    const shard = value('shard')?.split('/').map((part) => Number.parseInt(part, 10));
    return {
        buyer,
        // `--seed-base=N` plays another set of seeds, for a second look at a randomised result.
        seedBase: count('seed-base', SEED_BASE),
        seeds: count('seeds', 200),
        floors: count('floors', 60),
        jobs: count('jobs', 1),
        arms,
        players,
        shard: shard && shard.length === 2 ? { index: shard[0]!, of: shard[1]! } : null,
        out: value('out'),
        json: value('json'),
        ready: parseReady(value('ready')),
        unready: parseUnready(value('unready')),
        bans: count('bans', 10),
        banList: value('ban-list') ? legalRelicBans(value('ban-list')!.split(',').map((id) => id.trim()) as RelicId[], GAME_RULES_VERSION) : null,
        pickShares: argv.includes('--pick-shares') || value('ready') !== undefined || value('unready') !== undefined,
        shelf: parseShelfExperiment(value('shelf-draw'), value('shelf-places'))
    };
};

/**
 * `--shelf-draw=today|unseen-first` and `--shelf-places=N` (measurement only): the shelf experiment, defaulting to the shipped
 * draw (three places, no preference). Throws on an unknown draw or a place count outside 1 to 6.
 */
export const parseShelfExperiment = (draw: string | undefined, places: string | undefined): { places: number; unseenFirst: boolean } => {
    const mode = draw ?? 'today';
    if (mode !== 'today' && mode !== 'unseen-first') throw new Error(`--shelf-draw=${mode}: the draws are today, unseen-first`);
    const count = places === undefined ? STOP_SHELF_RELICS : Number(places);
    if (!Number.isInteger(count) || count < 1 || count > 6) throw new Error(`--shelf-places=${places}: a whole number from 1 to 6`);
    return { places: count, unseenFirst: mode === 'unseen-first' };
};

/** `--ready=a,b`: held-back pool relics only (a shipped relic is ready already; anything else is a typo). */
export const parseReady = (raw: string | undefined): RelicId[] => {
    if (raw === undefined || raw === '') return [];
    const held = heldBackRelics();
    const ids = raw.split(',').map((id) => id.trim()).filter((id) => id.length > 0) as RelicId[];
    for (const id of ids) if (!held.includes(id)) throw new Error(`--ready=${id}: not a held-back pool relic; those are ${held.join(', ')}`);
    return [...new Set(ids)];
};

/**
 * `--unready=a,b`: shipped pool relics only (a relic the rules-114 roster added and a family readied; not a reworked Heart,
 * whose readiness switches its rule rather than its place on the shelf, and not a held-back relic, which no shelf offers).
 */
export const parseUnready = (raw: string | undefined): RelicId[] => {
    if (raw === undefined || raw === '') return [];
    const shipped = [...RELIC_POOL_READY].filter((id) => id in RELIC_POOL_FAMILY);
    const ids = raw.split(',').map((id) => id.trim()).filter((id) => id.length > 0) as RelicId[];
    for (const id of ids) if (!shipped.includes(id)) throw new Error(`--unready=${id}: not a shipped pool relic; those are ${shipped.join(', ')}`);
    return [...new Set(ids)];
};

type Options = ReturnType<typeof parseArgs>;

const tasksOf = (options: Options) =>
    Object.keys(options.players).flatMap((player) => options.arms.flatMap((arm) => Array.from({ length: options.seeds }, (_unused, seedIndex) => ({ player, arm, seedIndex }))));

const playTask = (options: Options, task: { player: string; arm: SoakStoreArm; seedIndex: number }): AblationRun => {
    const seed = options.seedBase + task.seedIndex * SEED_STEP;
    const report = soakRun({
        seed,
        // The ban list's arm (`relic-ban-rules.ts`): a chosen list, or a random legal one on the seed's own die.
        ...(task.arm === 'banned' ? { relicBans: options.banList ?? soakRelicBans(seed, options.bans) } : {}),
        player: options.players[task.player]!,
        // The same name in every arm: it seeds the dice, so the arms are paired seed by seed.
        playerName: task.player,
        maxFloors: options.floors,
        maxActions: options.floors * 400,
        storeArm: task.arm
    });
    return {
        ...task,
        floorsCleared: report.floorsCleared,
        ended: report.ended,
        purchases: report.purchases,
        relicsBought: report.relicsBought,
        evolutions: report.evolutions,
        firstEvolutionFloor: report.firstEvolutionFloor,
        fusions: report.fusions,
        stops: report.stops,
        fourthRelicStop: report.fourthRelicStop,
        relicLedger: report.relicLedger,
        evolutionsOffered: report.evolutionsOffered,
        floorStarts: report.floorStarts,
        deathFloor: report.deathFloor,
        memory: report.memory,
        goldEarned: report.goldEarned,
        goldBySource: report.goldBySource,
        goldAtEnd: report.goldAtEnd,
        sweepsBought: report.sweepsBought,
        sweepsUsed: report.sweepsUsed,
        inscriptionsBought: report.inscriptionsBought,
        inscriptionsUsed: report.inscriptionsUsed,
        blueprints: report.blueprints,
        rankedOffersShown: report.rankedOffersShown,
        rankedOffersAffordable: report.rankedOffersAffordable,
        rankedOffersBought: report.rankedOffersBought,
        ...(report.stopChoice ? { stopChoice: report.stopChoice } : {}),
        relicBans: report.relicBans.length,
        violations: report.violations.length
    };
};

const runShards = async (options: Options, argv: readonly string[]): Promise<AblationRun[]> => {
    const dir = mkdtempSync(join(tmpdir(), 'soak-ablation-'));
    const passOn = argv.filter((arg) => !arg.startsWith('--jobs=') && !arg.startsWith('--json='));
    try {
        const files = await Promise.all(
            Array.from({ length: options.jobs }, (_unused, index) => {
                const out = join(dir, `shard-${index}.json`);
                return new Promise<string>((resolvePromise, reject) => {
                    const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, ...passOn, `--shard=${index}/${options.jobs}`, `--out=${out}`], { stdio: ['ignore', 'ignore', 'inherit'] });
                    child.on('exit', (code) => (code === 0 ? resolvePromise(out) : reject(new Error(`shard ${index} exited ${code}`))));
                });
            })
        );
        return files.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')) as AblationRun[]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};

// ---- statistics ----

export const mean = (values: readonly number[]): number => (values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length);
export const quantile = (values: readonly number[], q: number): number => {
    if (values.length === 0) return Number.NaN;
    const sorted = [...values].sort((a, b) => a - b);
    const at = (sorted.length - 1) * q;
    const low = Math.floor(at);
    return sorted[low]! + (sorted[Math.min(sorted.length - 1, low + 1)]! - sorted[low]!) * (at - low);
};
export const median = (values: readonly number[]): number => quantile(values, 0.5);
const sd = (values: readonly number[]): number => {
    const m = mean(values);
    return Math.sqrt(values.reduce((sum, value) => sum + (value - m) ** 2, 0) / Math.max(1, values.length - 1));
};
/** A seeded percentile bootstrap of the mean: the same numbers every time it is run on the same runs. */
export const bootstrapMean = (values: readonly number[], resamples = 4000): [number, number] => {
    const rng = createMulberry32(hashStringToSeed(`soak-ablation-bootstrap:${values.length}`));
    const means = Array.from({ length: resamples }, () => {
        let sum = 0;
        for (let index = 0; index < values.length; index += 1) sum += values[pickRngIndex(rng, values.length)]!;
        return sum / values.length;
    });
    return [quantile(means, 0.025), quantile(means, 0.975)];
};
export const fixed = (value: number, digits = 1): string => (Number.isFinite(value) ? value.toFixed(digits) : '-');
export const pct = (part: number, whole: number): string => (whole > 0 ? `${((100 * part) / whole).toFixed(0)}%` : '-');

export const table = (header: readonly string[], rows: ReadonlyArray<readonly string[]>): string => {
    const widths = header.map((cell, column) => Math.max(cell.length, ...rows.map((row) => (row[column] ?? '').length)));
    const line = (row: readonly string[]) => row.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]!) : cell.padStart(widths[column]!))).join('  ');
    return [line(header), widths.map((width) => '-'.repeat(width)).join('  '), ...rows.map(line)].join('\n');
};

// ---- the report ----

const reportDepth = (options: Options, runs: readonly AblationRun[]): string[] => {
    const out: string[] = [];
    for (const player of Object.keys(options.players)) {
        const byArm = new Map(options.arms.map((arm) => [arm, runs.filter((run) => run.player === player && run.arm === arm).sort((a, b) => a.seedIndex - b.seedIndex)]));
        out.push(`\n## ${player}: floors cleared (${options.seeds} seeds, cap ${options.floors})`);
        out.push(
            table(
                ['arm', 'mean', 'median', 'p90', 'reach12', 'reach24', 'reach40', 'buys/run', 'relics/run', 'not ended', 'violations'],
                options.arms.map((arm) => {
                    const at = byArm.get(arm)!;
                    const floors = at.map((run) => run.floorsCleared);
                    return [
                        arm,
                        fixed(mean(floors), 2),
                        fixed(median(floors)),
                        fixed(quantile(floors, 0.9)),
                        pct(floors.filter((f) => f >= 12).length, floors.length),
                        pct(floors.filter((f) => f >= 24).length, floors.length),
                        pct(floors.filter((f) => f >= 40).length, floors.length),
                        fixed(mean(at.map((run) => run.purchases))),
                        fixed(mean(at.map((run) => run.relicsBought))),
                        // Runs the cap or the action budget stopped, rather than the dungeon.
                        String(at.filter((run) => !run.deathFloor).length),
                        String(at.reduce((sum, run) => sum + run.violations, 0))
                    ];
                })
            )
        );
        const none = byArm.get('none')!;
        const paired = options.arms.filter((arm) => arm !== 'none').map((arm) => {
            const at = byArm.get(arm)!;
            const diffs = at.map((run, index) => run.floorsCleared - none[index]!.floorsCleared);
            const [low, high] = bootstrapMean(diffs);
            const se = sd(diffs) / Math.sqrt(diffs.length);
            return [
                `${arm} - none`,
                fixed(mean(diffs), 2),
                `[${fixed(low, 2)}, ${fixed(high, 2)}]`,
                `[${fixed(mean(diffs) - 1.96 * se, 2)}, ${fixed(mean(diffs) + 1.96 * se, 2)}]`,
                fixed(median(diffs)),
                `${diffs.filter((d) => d > 0).length}/${diffs.filter((d) => d === 0).length}/${diffs.filter((d) => d < 0).length}`
            ];
        });
        if (paired.length > 0) {
            out.push(`\nPaired per-seed difference in floors cleared (${player}):`);
            out.push(table(['arms', 'mean diff', '95% bootstrap', '95% normal', 'median diff', 'better/same/worse'], paired));
        }
        out.push(...reportSplit(options, player, byArm));
        // The ban list (`relic-ban-rules.ts`): what a run with a list keeps of the store's gain, paired by seed.
        const banned = byArm.get('banned');
        const normal = byArm.get('normal');
        if (banned && normal) {
            const listed = banned.map((run) => run.relicBans ?? 0);
            out.push(`\nThe ban list (${player}): banned minus normal, floors cleared, paired by seed; ${options.banList ? `list ${options.banList.join(', ')}` : `random legal lists of up to ${options.bans}`} (mean ${fixed(mean(listed), 1)} relics banned).`);
            out.push(table(['arms', 'mean diff', '95% bootstrap', '95% normal', 'better/same/worse'], [pairedCells('banned - normal', banned.map((run, index) => run.floorsCleared - normal[index]!.floorsCleared))]));
        }
    }
    return out;
};

/** A per-seed series' mean with its bootstrap and normal 95% intervals, as table cells. */
const pairedCells = (label: string, diffs: readonly number[]): string[] => {
    const [low, high] = bootstrapMean(diffs);
    const se = sd(diffs) / Math.sqrt(diffs.length);
    return [label, fixed(mean(diffs), 2), `[${fixed(low, 2)}, ${fixed(high, 2)}]`, `[${fixed(mean(diffs) - 1.96 * se, 2)}, ${fixed(mean(diffs) + 1.96 * se, 2)}]`, `${diffs.filter((d) => d > 0).length}/${diffs.filter((d) => d === 0).length}/${diffs.filter((d) => d < 0).length}`];
};

/** The rules-113 split: what the held relic's ranks row and the stop's choices each add, against `normal`, and their overlap. */
const reportSplit = (options: Options, player: string, byArm: ReadonlyMap<SoakStoreArm, AblationRun[]>): string[] => {
    const split = options.arms.filter((arm) => SPLIT_ARMS.includes(arm));
    const normal = byArm.get('normal');
    if (split.length === 0 || !normal) return [];
    const floors = (arm: SoakStoreArm): number[] => byArm.get(arm)!.map((run) => run.floorsCleared);
    const minus = (a: readonly number[], b: readonly number[]): number[] => a.map((value, index) => value - b[index]!);
    const out: string[] = [];
    const rows = split.map((arm) => pairedCells(`normal - ${arm}`, minus(floors('normal'), floors(arm))));
    if (split.includes('no-held-ranks') && split.includes('no-choices') && split.includes('no-ranks-no-choices')) {
        // Overlap (interaction): normal - ranks - choices + both. Positive: the two parts add more together than apart.
        const both = floors('no-ranks-no-choices');
        rows.push(pairedCells('interaction (N - R - C + both)', floors('normal').map((value, index) => value - floors('no-held-ranks')[index]! - floors('no-choices')[index]! + both[index]!)));
    }
    out.push(`\nThe rules-113 split (${player}): what normal gains over each arm, paired by seed.`);
    out.push(table(['arms', 'mean diff', '95% bootstrap', '95% normal', 'better/same/worse'], rows));
    const per = (at: readonly AblationRun[], read: (run: AblationRun) => number): string => fixed(mean(at.map(read)), 2);
    out.push(
        table(
            ['arm', 'ranks row buys/run', 'of them DP', 'ranks gold/run', 'DP bought/run', 'relics/run', 'rerolls/run', 'sells/run', 'set-asides/run', 'evolutions/run', 'gold at end'],
            options.arms.map((arm) => {
                const at = byArm.get(arm)!;
                return [
                    arm,
                    per(at, (run) => run.stopChoice?.heldRankBuys ?? 0),
                    per(at, (run) => run.stopChoice?.heldRankDeepPockets ?? 0),
                    per(at, (run) => run.stopChoice?.heldRankGold ?? 0),
                    per(at, (run) => run.relicLedger.deep_pockets?.bought ?? 0),
                    per(at, (run) => run.relicsBought),
                    per(at, (run) => run.stopChoice?.rerolls ?? 0),
                    per(at, (run) => run.stopChoice?.sells ?? 0),
                    per(at, (run) => run.stopChoice?.setAsides ?? 0),
                    per(at, (run) => run.evolutions),
                    per(at, (run) => run.goldAtEnd)
                ];
            })
        )
    );
    return out;
};

/**
 * ST-5 (rules 115): what the trait charges add, `normal` against `no-charges` paired by seed, and the bypass guard (market review G8):
 * the share of pairs matched with a half the player never saw, with the charges and without them.
 */
const reportCharges = (options: Options, runs: readonly AblationRun[]): string[] => {
    if (!options.arms.includes('no-charges') || !options.arms.includes('normal')) return [];
    const rows = Object.keys(options.players).map((player) => {
        const of = (arm: SoakStoreArm) => runs.filter((run) => run.player === player && run.arm === arm).sort((a, b) => a.seedIndex - b.seedIndex);
        const normal = of('normal');
        const without = of('no-charges');
        const unseen = (at: readonly AblationRun[]): string => {
            const memories = at.flatMap((run) => (run.memory ? [run.memory] : []));
            const matched = memories.reduce((sum, memory) => sum + (memory.pairsMatched ?? 0), 0);
            return memories.length === 0 ? '-' : pct(memories.reduce((sum, memory) => sum + (memory.unseenMatched ?? 0), 0), matched);
        };
        const perRun = (read: (run: AblationRun) => number): string => fixed(mean(normal.map(read)), 2);
        return [...pairedCells(player, normal.map((run, index) => run.floorsCleared - without[index]!.floorsCleared)), unseen(normal), unseen(without), perRun((run) => run.sweepsUsed), perRun((run) => run.inscriptionsUsed)];
    });
    return ['\nThe trait charges (rules 115): normal minus no-charges, floors cleared, paired by seed; G8 bypass = pairs matched with a half never seen.', table(['player', 'mean diff', '95% bootstrap', '95% normal', 'better/same/worse', 'unseen matched (charges)', 'unseen matched (none)', 'sweeps/run', 'inscriptions/run'], rows)];
};

const reportStore = (options: Options, runs: readonly AblationRun[]): string[] => {
    const out: string[] = [];
    const arm: SoakStoreArm = options.arms.includes('normal') ? 'normal' : options.arms[options.arms.length - 1]!;
    for (const player of Object.keys(options.players)) {
        const at = runs.filter((run) => run.player === player && run.arm === arm);
        if (at.length === 0) continue;
        out.push(`\n## ${player}, store ${arm}: the store's counts`);

        // R14: per relic.
        const ids = [...new Set([...RELIC_IDS, ...at.flatMap((run) => Object.keys(run.relicLedger) as RelicId[])])];
        const relicRows = ids.map((id) => {
            const records = at.map((run) => run.relicLedger[id]).filter((record) => record != null);
            const sum = (read: (record: (typeof records)[number]) => number) => records.reduce((total, record) => total + read(record), 0);
            const over: Record<string, number> = {};
            for (const record of records) for (const [other, n] of Object.entries(record.over)) over[other] = (over[other] ?? 0) + (n ?? 0);
            const topOver = Object.entries(over).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([other, n]) => `${other} ${n}`).join(', ');
            const lags = records.filter((record) => record.boughtFloor != null && record.firstTriggerFloor != null).map((record) => record.firstTriggerFloor! - record.boughtFloor!);
            const held = at.filter((run) => run.relicLedger[id]?.heldAtEnd).map((run) => run.floorsCleared);
            const notHeld = at.filter((run) => !run.relicLedger[id]?.heldAtEnd).map((run) => run.floorsCleared);
            return [
                id,
                String(sum((r) => r.offered)),
                String(sum((r) => r.affordable)),
                String(sum((r) => r.bought)),
                pct(sum((r) => r.boughtAtStops), sum((r) => r.affordable)),
                topOver || '-',
                String(sum((r) => r.triggers)),
                lags.length > 0 ? `${fixed(median(lags))} (n${lags.length})` : '-',
                held.length > 0 ? `${fixed(mean(held))} (n${held.length})` : '-',
                fixed(mean(notHeld))
            ];
        });
        out.push('\nPer relic (R14): offered = stops it was on the shelf, not owned or maxed; bought = purchases (ranks included); pick = stops bought at / stops affordable; lag = floors from purchase to first trigger.');
        out.push(table(['relic', 'offered', 'afford', 'bought', 'pick', 'bought over (top 2)', 'triggers', 'lag med', 'depth held', 'depth not'], relicRows));

        // ST-1: per stop index.
        const maxStops = Math.max(0, ...at.map((run) => run.stops.length));
        const stopRows = Array.from({ length: Math.min(maxStops, 14) }, (_unused, index) => {
            const stops = at.map((run) => run.stops[index]).filter((stop) => stop != null);
            const ratios = stops.filter((stop) => stop.medianRelicPrice > 0).map((stop) => stop.gold / stop.medianRelicPrice);
            return [
                String(index),
                String(stops.length),
                fixed(median(stops.map((stop) => stop.floor)), 0),
                fixed(median(stops.map((stop) => stop.gold)), 0),
                fixed(median(stops.map((stop) => stop.medianRelicPrice)), 0),
                fixed(median(ratios), 2),
                fixed(median(stops.map((stop) => stop.helpfulAffordable)), 0),
                pct(stops.filter((stop) => stop.bank != null && stop.bank >= stop.cap).length, stops.length)
            ];
        });
        out.push('\nPer stop index (ST-1): gold held on arrival against the median price of the relics on the shelf.');
        out.push(table(['stop', 'runs', 'floor', 'gold', 'relic price', 'gold/price', 'helpful', 'bank full'], stopRows));
        const fourth = at.map((run) => run.fourthRelicStop).filter((stop): stop is number => stop != null);
        out.push(...formatSoakEconomy(`${player}, store ${arm}`, at));
        const tallies = at.flatMap((run) => (run.stopChoice ? [run.stopChoice] : []));
        if (tallies.length > 0) out.push(formatStopChoices(`${player}, store ${arm}`, tallies, at.flatMap((run) => run.stops)));
        out.push(`Fourth relic held by stop index: median ${fixed(median(fourth), 0)} (${fourth.length}/${at.length} runs got there).`);

        // R11: stranded.
        const died = at.filter((run) => run.deathFloor != null);
        const afterStop = died.filter((run) => run.stops.some((stop) => stop.clearsAtStop === run.floorsCleared));
        const stranded = afterStop.filter((run) => run.stops.some((stop) => stop.clearsAtStop === run.floorsCleared && stop.helpfulAffordable === 0));
        out.push(`R11: ${afterStop.length}/${at.length} runs died on the floor right after a stop; ${stranded.length} of them (${pct(stranded.length, at.length)} of runs) with nothing affordable that would help.`);

        // The bank and the death floor.
        const starts = at.flatMap((run) => run.floorStarts.filter((start) => start.bank != null));
        const full = starts.filter((start) => start.bank! >= start.cap).length;
        out.push(
            `Bank at floor start: ${pct(full, starts.length)} of ${starts.length} floors opened at the cap; mean bank/cap ${fixed(mean(starts.map((start) => start.bank! / Math.max(1, start.cap))), 2)}.`
        );
        const deaths = died.map((run) => run.deathFloor!);
        out.push(
            `Death floor: median floor ${fixed(median(deaths.map((d) => d.floor)), 0)}, pairs ${fixed(median(deaths.map((d) => d.pairs)), 0)}, cap ${fixed(median(deaths.map((d) => d.cap)), 0)}, ` +
                `misses paid ${fixed(median(deaths.map((d) => d.missesPaid)), 0)} (p90 ${fixed(quantile(deaths.map((d) => d.missesPaid), 0.9), 0)}); ${pct(deaths.filter((d) => d.bankAtStart != null && d.bankAtStart >= d.cap).length, deaths.length)} opened that floor at the cap.`
        );

        // G8: bypass.
        const memories = at.map((run) => run.memory).filter((memory) => memory != null);
        if (memories.length > 0) {
            const sum = (read: (memory: (typeof memories)[number]) => number) => memories.reduce((total, memory) => total + read(memory), 0);
            out.push(
                `G8: ${pct(sum((m) => m.unrememberedPairs), sum((m) => m.pairsGone))} of ${sum((m) => m.pairsGone)} pairs left the board with no half remembered at the turn's start; ` +
                    `${pct(sum((m) => m.unseenPairs), sum((m) => m.pairsGone))} with a half never seen. Guesses ${sum((m) => m.guessTurns)} (${pct(sum((m) => m.guessMatches), sum((m) => m.guessTurns))} matched), ` +
                    `matched: ${pct(sum((m) => m.unseenMatched ?? 0), sum((m) => m.pairsMatched ?? 0))} of ${sum((m) => m.pairsMatched ?? 0)} pairs matched with a half never seen (bypass with the trait charges, rules 115: compare the no-charges arm). ` +
                    `remembered turns ${sum((m) => m.rememberedTurns)}, slips ${sum((m) => m.slips)}, peeks ${fixed(sum((m) => m.peeks) / memories.length)}/run, cards fixed per study ${fixed(sum((m) => m.studyFixed) / Math.max(1, sum((m) => m.studies)))}.`
            );
        }

        // ST-5 (rules 115): the trait charges bought and spent.
        const charges = (read: (run: AblationRun) => number) => at.reduce((total, run) => total + (read(run) ?? 0), 0);
        out.push(`Trait charges: sweeps bought ${charges((r) => r.sweepsBought)}, spent ${charges((r) => r.sweepsUsed)}; inscriptions bought ${charges((r) => r.inscriptionsBought)}, spent ${charges((r) => r.inscriptionsUsed)} (${at.length} runs).`);

        // ST-6 (rules 116): ranked offers by rank (common, uncommon, rare): on a shelf, affordable as the stop opened, bought.
        const byRank = (read: (run: AblationRun) => readonly number[] | undefined) => [0, 1, 2].map((rank) => at.reduce((total, run) => total + (read(run)?.[rank] ?? 0), 0)).join('/');
        out.push(`Ranked offers (common/uncommon/rare): shown ${byRank((r) => r.rankedOffersShown)}, affordable ${byRank((r) => r.rankedOffersAffordable)}, bought ${byRank((r) => r.rankedOffersBought)}.`);

        // ST-1: evolutions and fusions.
        const evolved = at.filter((run) => run.evolutions > 0);
        out.push(
            `Evolutions: ${at.filter((run) => run.floorsCleared >= FIRST_BOSS_LEVEL).length}/${at.length} runs cleared the first act boss (floor ${FIRST_BOSS_LEVEL}), ${at.filter((run) => (run.blueprints ?? 0) > 0).length} held a blueprint (${evolved.length}/${at.filter((run) => (run.blueprints ?? 0) > 0).length} of them evolved); offered ${at.reduce((sum, run) => sum + run.evolutionsOffered, 0)} times, ${evolved.length}/${at.length} runs evolved (first at floor ${fixed(median(evolved.map((run) => run.firstEvolutionFloor ?? 0)), 0)}); fusions ${at.reduce((sum, run) => sum + run.fusions, 0)}.`
        );
    }
    return out;
};


/**
 * ST-4's pick-share bar (R14) in the `normal` arm: each shelvable relic's share of the planned buyer's first purchases
 * (a relic counted once a run; ranks bought later are not), per player. LOW under 1/(2N), N the relics the shelf can
 * offer with `--ready` in force; HIGH over 25%.
 */
export const ablationPickShares = (runs: readonly Pick<AblationRun, 'player' | 'arm' | 'relicLedger'>[], player: string, pool: readonly RelicId[], categoryBuyer = true) => {
    const firsts = runs
        .filter((run) => run.player === player && run.arm === 'normal')
        .flatMap((run) => (Object.entries(run.relicLedger) as Array<[RelicId, NonNullable<AblationRun['relicLedger'][RelicId]>]>).filter(([, record]) => record.boughtFloor != null && !record.gifted).map(([id]) => id));
    const low = pickShareLow(pool.length);
    return {
        total: firsts.length,
        low,
        shares: pool.map((id) => {
            const picks = firsts.filter((other) => other === id).length;
            const share = firsts.length > 0 ? picks / firsts.length : 0;
            return { id, picks, share, bar: pickShareBar(id, share, firsts.length, low, categoryBuyer) };
        })
    };
};

const reportPickShares = (options: Options, runs: readonly AblationRun[], pool: readonly RelicId[]): string[] => {
    if (!options.pickShares || !options.arms.includes('normal')) return [];
    const players = Object.keys(options.players);
    const byPlayer = players.map((player) => ablationPickShares(runs, player, pool, options.buyer === 'category'));
    return [
        `\n## Pick share (R14), store normal: each relic's share of first purchases (bar: LOW under 1/(2N), N = ${pool.length} shelvable = ${fixed(pickShareLow(pool.length) * 100, 2)}%; HIGH over ${PICK_SHARE_HIGH * 100}%)${options.ready.length > 0 ? `; readied: ${options.ready.join(', ')}` : ''}${options.unready.length > 0 ? `; unreadied: ${options.unready.join(', ')}` : ''}`,
        `(${players.map((player, index) => `${player} ${byPlayer[index]!.total} first purchases`).join(', ')})`,
        table(
            ['relic', ...players.flatMap((player) => [`${player} share`, 'bar'])],
            pool.map((id, row) => [id, ...byPlayer.flatMap((shares) => [pct(shares.shares[row]!.picks, shares.total), shares.shares[row]!.bar])])
        )
    ];
};

export const runStoreAblation = async (argv: readonly string[]): Promise<void> => {
    const options = parseArgs(argv);
    // `--ready`: the named held relics on the shelf for this process alone (each shard readies its own).
    // `--unready`: the named shipped relics off the shelf, the same way (a smaller pool on the current rules).
    // `--shelf-draw` / `--shelf-places`: the shelf experiment, the same way (each shard sets its own).
    await withStopShelfExperiment(options.shelf, () => withRelicsUnready(options.unready, () => withRelicsReady(options.ready, () => playStoreAblation(options, argv))));
};

const playStoreAblation = async (options: Options, argv: readonly string[]): Promise<void> => {
    const tasks = tasksOf(options);
    if (options.shard) {
        const mine = tasks.filter((_task, index) => index % options.shard!.of === options.shard!.index);
        writeFileSync(options.out!, JSON.stringify(mine.map((task) => playTask(options, task))));
        return;
    }
    const started = Date.now();
    const runs = options.jobs > 1 ? await runShards(options, argv) : tasks.map((task) => playTask(options, task));
    if (options.json) writeFileSync(options.json, JSON.stringify(runs));
    const lines = [
        `# Store ablation: ${options.seeds} seeds from ${options.seedBase} x ${Object.keys(options.players).length} players x arms ${options.arms.join('/')}, cap ${options.floors} floors (${((Date.now() - started) / 1000).toFixed(0)} s)${options.buyer === 'value' ? ', buyer: value (relics ranked by ABLATION_BUYER_VALUES)' : ''}${options.ready.length > 0 ? `, readied: ${options.ready.join(', ')}` : ''}${options.unready.length > 0 ? `, unreadied: ${options.unready.join(', ')}` : ''}${options.shelf.unseenFirst || options.shelf.places !== STOP_SHELF_RELICS ? `, shelf: ${options.shelf.places} places${options.shelf.unseenFirst ? ', unseen first' : ''}` : ''}`,
        ...reportDepth(options, runs),
        ...reportStore(options, runs),
        ...reportCharges(options, runs),
        ...reportPickShares(options, runs, options.pickShares ? storeRelicPool() : [])
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
    const violations = runs.reduce((sum, run) => sum + run.violations, 0);
    if (violations > 0) {
        process.stderr.write(`Store ablation: ${violations} invariant violations (replay with yarn soak)\n`);
        process.exitCode = 1;
    }
};

if (/soak-store-ablation\.ts$/u.test(process.argv[1] ?? '')) void runStoreAblation(process.argv.slice(2));
