/**
 * What does the difficulty curve feel like, floor by floor? Run: yarn sim:curve [--check]
 *
 * Nothing measured the floors as a player meets them: `sim:cascade` reports bands over all floors,
 * `sim:occupancy` reports shares, and neither says how long a floor takes or how that changes as
 * the boards grow. Gen 210 measured the opening and Gen 211 the rest of the curve - this file was
 * named for the opening alone for exactly one generation, until the deep floors turned out to have
 * the same defect from the other side, and it was renamed here rather than left saying half of
 * what it does.
 *
 * **Floor 1 is over in 2.3 turns.** Four pairs, and a first match pops half the board, so the first
 * board anyone ever sees ends after two or three flips.
 *
 * **A floor does not get longer as the board grows.** From floor 3 on it is four to five turns
 * whatever its size, because the pop scales with the board: pairs taken by pops go 3.9 to 9.8 while
 * the board goes 7 pairs to 14. At a 35% miss rate the same shape holds - 4.2 turns on floor 3,
 * 7.6 on floor 5, 4.7 on floor 7 - so it is not an artifact of a clean player. The game gets denser
 * rather than longer, which is a design position and not obviously the wrong one; what it is not is
 * what `pair-curve.ts` describes, and until now nobody could see the difference.
 *
 * **The deep floors were worse than the first ones.** A clean player took 11.6 turns against a par
 * of 9 on floor 30, 14.0 against 10 on floor 40 and 15.8 against 11 on floor 100 - so from about
 * floor 20 the under-par bonus and the within-par objective were out of reach of competent play.
 * One cause for both ends: the pop's share of a board is a hill, 0.50 at four pairs, 0.75 at
 * fourteen, 0.48 by twenty-two, and par was a flat rate calibrated to the peak (`floor-par.ts`).
 *
 * **Gen 220 added the reading that found the last one: turns against par, not turns.** In turns the
 * opening is the shortest part of the game and looks generous. Divided by par it was the tightest -
 * floors 1-6 spent a mean 0.797 of their allowance while floors 7-52 spent 0.640, and the two
 * tightest floors in the whole curve were the second and the sixth. That is the reference product's
 * advice inverted (`docs/RESEARCH_NOTES_2.md`, Peggle's "first half-dozen levels"), and no reading
 * here could see it, because every one of them was in turns. `PAR_OPENING_FLOORS` is the fix and
 * the two opening bands below are what keeps it.
 *
 * The bands below are drawn around what was measured, not around what would be nice. They exist so
 * that a change to the pop reach, the pair curve or the par cannot quietly flatten or spike a floor
 * again - the thing this repository has done twice (Gen 191, Gen 148).
 */
import { turnTripleThird } from '../src/shared/match-rule-rules';
import { GAME_RULES_VERSION, type RunState } from '../src/shared/contracts';
import { buildBoard } from '../src/shared/board-generation';
import { countFindablePairs } from '../src/shared/board-tile-generation-rules';
import { filterMutatorsByContentLock } from '../src/shared/content-lock-state';
import { pickFloorScheduleEntry } from '../src/shared/floor-mutator-schedule';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from '../src/shared/game';
import { advanceToNextLevel } from '../src/shared/next-floor-transition-rules';
import { pairsForFloor } from '../src/shared/pair-curve';
import { parTurnsForBoard } from '../src/shared/floor-par';
import { getUnresolvedPlayablePairGroups } from '../src/shared/playthrough-solver-rules';
import { createMulberry32, hashStringToSeed, pickRngIndex } from '../src/shared/rng';
import { SCATTERED_SUIT_CEILING, boardPaletteWidth } from '../src/shared/tile-suit-rules';
import { isSingletonUtilityPairKey } from '../src/shared/tile-identity';
import { CLASSIC_DESCENT_LENGTH, descentLengthFor } from '../src/shared/descent-length-rules';
import { measureSharded, readShardMode } from './gate-shard';

/**
 * The curve's players: the original ten, then ninety more. Ten seeds read the narrow-palette gap
 * at 0.119 on rules 66 and 0.132 on the rules-67 reseed, flapping across the 0.12 band on a deal
 * that had not changed; a hundred read 0.087 and 0.088 (2026-10-18). Sample, not threshold.
 */
const ORIGINAL_CURVE_SEEDS = [11, 202, 3003, 40404, 555, 6006, 77, 8888, 91_919, 1_234] as const;
export const CURVE_SEEDS: readonly number[] = [...ORIGINAL_CURVE_SEEDS, ...Array.from({ length: 90 }, (_, index) => 100_003 + index * 7919)];
/** To the Warden's floor (DGE-032's fourth bar): the Descent's forty from rules 93 (`descent-length-rules.ts`), a clean player under par on every one. */
export const CURVE_FLOORS = descentLengthFor(GAME_RULES_VERSION);
/** How many floors sooner Endless begins than it did on the sixty-floor Descent. */
const ENDLESS_SHIFT = CLASSIC_DESCENT_LENGTH - CURVE_FLOORS;

/**
 * The floors the report prints. Every floor of the opening, then the deep game where the boards
 * stop growing - twenty-four pairs from floor 52 on, so the curve has nothing left to say after it.
 */
export const CURVE_REPORT_FLOORS: readonly number[] = [...new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 20, 25, 30, 40, 52, 60].filter((floor) => floor <= CURVE_FLOORS).concat(CURVE_FLOORS))];

export interface CurveFloorRow {
    floor: number;
    pairs: number;
    suits: number;
    turns: number;
    par: number;
    poppedPairs: number;
}

export interface CurveOptions {
    seeds?: readonly number[];
    floors?: number;
    missRate?: number;
    endless?: boolean;
}

/** What one seed's run measured on each floor it reached, floor 1 first. */
export interface CurveSeedFloor {
    turns: number;
    suits: number;
    par: number;
    popped: number;
}

export const simulateDifficultyCurve = ({ seeds = CURVE_SEEDS, ...options }: CurveOptions = {}): CurveFloorRow[] =>
    foldCurveSeeds(seeds.map((seed) => playCurveSeed(seed, options)));

/**
 * One seed's run up the curve. Seeds are independent, so the gate plays them in shards
 * (`gate-shard.ts`) and folds them back in seed order, which is what `simulateDifficultyCurve` does.
 */
export const playCurveSeed = (
    seed: number,
    { floors = CURVE_FLOORS, missRate = 0.15, endless = false }: Omit<CurveOptions, 'seeds'> = {}
): CurveSeedFloor[] => {
    const reached: CurveSeedFloor[] = [];
    const entry = pickFloorScheduleEntry(seed, GAME_RULES_VERSION, 1, 'endless');
    const mutators = filterMutatorsByContentLock(entry.mutators);
    const board = buildBoard(1, {
        runSeed: seed,
        runRulesVersion: GAME_RULES_VERSION,
        gameMode: 'endless',
        activeMutators: mutators,
        floorTag: entry.floorTag,
        floorArchetypeId: entry.floorArchetypeId,
        featuredObjectiveId: entry.featuredObjectiveId,
        cycleFloor: entry.cycleFloor
    });
    let run: RunState = {
        // No realm: this is the pair curve and the par it is judged against. The realms' weather is
        // a layer on top, paid for in gold at the clear, and the soak plays it (`run-soak.ts`).
        ...finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: seed, realm: null })),
        // The bank is held open, as in every census: this measures the curve, not survival.
        missBank: undefined,
        activeMutators: mutators,
        board,
        status: 'playing',
        findablesTotalThisFloor: countFindablePairs(board.tiles),
        // Endless (DGE-006): the run descends past the Warden instead of taking the win.
        ...(endless ? { endless: true } : {})
    };
    for (let floor = 1; floor <= floors; floor += 1) {
        const rng = createMulberry32(hashStringToSeed(`opening:${seed}:${floor}:${missRate}`));
        const suits = boardPaletteWidth(run.board);
        // Par is read off the board rather than off the floor number, because the palette a
        // floor deals is part of it (`floor-par.ts`) and two seeds can deal the same floor
        // different archetypes.
        const par = parTurnsForBoard(run.board);
        let turns = 0;
        // Past 60 the boards double every 30 floors; the cap follows the par, not a fixed eighty.
        while (run.status === 'playing' && turns < Math.max(80, par * 3)) {
            const groups = getUnresolvedPlayablePairGroups(run.board!).filter((group) =>
                group.every((tile) => tile.state === 'hidden' || tile.state === 'flipped')
            );
            if (groups.length === 0) break;
            const hidden = run.board!.tiles.filter(
                (tile) => tile.state === 'hidden' && !isSingletonUtilityPairKey(tile.pairKey)
            );
            const wantsMiss = rng() < missRate && hidden.length >= 3;
            let first;
            let second;
            if (wantsMiss) {
                first = hidden[pickRngIndex(rng, hidden.length)]!;
                const others = hidden.filter((tile) => tile.pairKey !== first!.pairKey);
                if (others.length === 0) break;
                second = others[pickRngIndex(rng, others.length)]!;
            } else {
                const group = groups[pickRngIndex(rng, groups.length)]!;
                [first, second] = [group[0]!, group[1]!];
            }
            // A stuck card (sticky fingers, a Stasis lock) cannot open a turn but can close
            // one, so the player opens on the other card. Until sticky fingers blocked a card
            // that could still be played, nothing here ever met a lock that mattered.
            const stuck = run.stickyBlockIndex;
            if (stuck != null && run.board!.tiles[stuck]?.id === first.id) {
                [first, second] = [second, first];
            }
            run = resolveBoardTurn(turnTripleThird(flipTile(flipTile(run, first.id), second.id), flipTile));
            turns += 1;
        }
        reached.push({ turns, suits, par, popped: run.chunkPairsBrokenThisFloor ?? 0 });
        if (run.status !== 'playing') {
            const next = advanceToNextLevel({ ...run, status: 'levelComplete' });
            if (!next.board || next.board.level === floor) break;
            run = finishMemorizePhase(next);
        } else break;
    }
    return reached;
};

/** The curve's rows from every seed's floors, gathered floor by floor in seed order. */
export const foldCurveSeeds = (perSeed: readonly (readonly CurveSeedFloor[])[]): CurveFloorRow[] => {
    const gathered = new Map<number, { turns: number[]; suits: number[]; popped: number[]; pars: number[] }>();
    for (const floors of perSeed) {
        for (const [index, measured] of floors.entries()) {
            const floor = index + 1;
            const row = gathered.get(floor) ?? { turns: [], suits: [], popped: [], pars: [] };
            row.turns.push(measured.turns);
            row.suits.push(measured.suits);
            row.pars.push(measured.par);
            row.popped.push(measured.popped);
            gathered.set(floor, row);
        }
    }
    const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
    return [...gathered.entries()]
        .sort(([a], [b]) => a - b)
        .map(([floor, row]) => ({
            floor,
            pairs: pairsForFloor(floor),
            suits: mean(row.suits),
            turns: mean(row.turns),
            par: mean(row.pars),
            poppedPairs: mean(row.popped)
        }));
};

/**
 * How much of its allowance a floor costs a clean player: turns divided by par. Turns alone say a
 * floor is short; this says whether it is generous, and the two disagree - floor 3 is the third
 * shortest floor in the game and one of the roomiest, floor 6 is longer and among the tightest.
 */
export const curveParRatio = (row: Pick<CurveFloorRow, 'turns' | 'par'>): number =>
    row.par <= 0 ? 0 : row.turns / row.par;

/**
 * The bands, drawn around the measurement (Gen 210, widened for the deep game at Gen 211, given the
 * opening's tilt at Gen 220). Every floor has to be beatable under its par, no floor may end
 * instantly or run to a slog, the pop must keep taking a real share of every board, and the opening
 * must be the forgiving end rather than the tight one - the ways this curve has actually gone wrong.
 */
export const CURVE_BANDS = {
    /**
     * No floor may run long. Measured at 14-16 turns on a 48-tile board before the pop was capped;
     * 20.5-21.2 on floors 45-52 after it (2026-09-23), with every seed counted now that the bank
     * is held open here - the turn bank had been ending the long seeds and thinning the mean.
     */
    maxTurns: 24,
    /** Nor may one end instantly. Floor 1 sits at 2.3 and is the reason this floor exists. */
    minTurns: 2,
    /** Every floor stays under its par for a clean player, which is what par is for (Gen 211). */
    parHeadroom: 0,
    /** A pop that stops taking pairs is Gen 148 returning; measured 2.0 on floor 1, 9.8 by floor 12. */
    /** 2026-09-23: the pop is capped and Clean's; a floor at a 15% miss rate pops 1.6-6 pairs. */
    minPoppedPairs: 1,
    /**
     * The span the reference product tilts toward a new player (`docs/RESEARCH_NOTES_2.md`, Peggle's
     * "first half-dozen levels"), and the span `PAR_OPENING_FLOORS` gives a turn to.
     */
    openingFloors: 6,
    /**
     * No opening floor may cost a clean player more of its allowance than this. Measured after the
     * tilt: worst 0.771 on floor 6, mean 0.658. Before it, floors 2 and 6 sat at 0.900 - which is
     * what this band exists to catch, and what it does catch with the tilt taken out.
     */
    maxOpeningParRatio: 0.85,
    /**
     * How much more of its allowance a wide-palette floor may cost than a narrow-palette one.
     *
     * Every band above reads the curve along the floor number. None of them read it across the
     * palette, and that is where it was bent: `SCATTERED_SUIT_CEILING` holds a third of the game's
     * floors to two suits whatever their size, a two-suit board's pop reaches a third further
     * (measured, one board re-dealt: 0.74 of the four-suit cost per pair), and par did not know. So
     * the sixteen narrow floors spent a mean 0.496 of their allowance against the wide floors' 0.707
     * - the efficiency bonus and the within-par objective half a target or most of one depending on
     * which archetype the schedule drew, which is relief landing where the seed puts it rather than
     * where `breather` puts it.
     *
     * Measured after `PAR_NARROW_PALETTE_RATE_FACTOR`: 0.638 against 0.707, a gap of 0.069. The band
     * sits at 0.12 - room for the deal to move, well under the 0.211 it was.
     */
    maxPaletteParGap: 0.12
} as const;

export const judgeDifficultyCurve = (rows: readonly CurveFloorRow[]): string[] => {
    const issues: string[] = [];
    for (const row of rows) {
        if (row.turns > CURVE_BANDS.maxTurns) {
            issues.push(`floor ${row.floor} takes ${row.turns.toFixed(1)} turns, over ${CURVE_BANDS.maxTurns}`);
        }
        if (row.turns < CURVE_BANDS.minTurns) {
            issues.push(`floor ${row.floor} is over in ${row.turns.toFixed(1)} turns, under ${CURVE_BANDS.minTurns}`);
        }
        if (row.turns > row.par + CURVE_BANDS.parHeadroom) {
            issues.push(`floor ${row.floor} takes ${row.turns.toFixed(1)} turns against a par of ${row.par}`);
        }
        if (row.poppedPairs < CURVE_BANDS.minPoppedPairs) {
            issues.push(`floor ${row.floor} pops ${row.poppedPairs.toFixed(1)} pairs, under ${CURVE_BANDS.minPoppedPairs}`);
        }
    }
    const opening = rows.filter((row) => row.floor <= CURVE_BANDS.openingFloors);
    const rest = rows.filter((row) => row.floor > CURVE_BANDS.openingFloors);
    for (const row of opening) {
        const ratio = curveParRatio(row);
        if (ratio > CURVE_BANDS.maxOpeningParRatio) {
            issues.push(
                `floor ${row.floor} spends ${ratio.toFixed(3)} of its par, over the opening's ` +
                    `${CURVE_BANDS.maxOpeningParRatio}`
            );
        }
    }
    const narrow = rows.filter((row) => row.suits <= SCATTERED_SUIT_CEILING);
    const wide = rows.filter((row) => row.suits > SCATTERED_SUIT_CEILING);
    if (narrow.length > 0 && wide.length > 0) {
        const meanRatio = (group: readonly CurveFloorRow[]): number =>
            group.reduce((sum, row) => sum + curveParRatio(row), 0) / group.length;
        const gap = meanRatio(wide) - meanRatio(narrow);
        if (gap > CURVE_BANDS.maxPaletteParGap) {
            issues.push(
                `the narrow-palette floors are the loose end: ${narrow.length} floors of ` +
                    `${SCATTERED_SUIT_CEILING} suits or fewer spend a mean ${meanRatio(narrow).toFixed(3)} of ` +
                    `their par against ${wide.length} wider floors' ${meanRatio(wide).toFixed(3)}, a gap of ` +
                    `${gap.toFixed(3)} over ${CURVE_BANDS.maxPaletteParGap}`
            );
        }
    }
    if (opening.length > 0 && rest.length > 0) {
        const worstOpening = opening.reduce((worst, row) => (curveParRatio(row) > curveParRatio(worst) ? row : worst));
        const worstRest = rest.reduce((worst, row) => (curveParRatio(row) > curveParRatio(worst) ? row : worst));
        if (curveParRatio(worstOpening) > curveParRatio(worstRest)) {
            issues.push(
                `the opening is the tight end: floor ${worstOpening.floor} spends ` +
                    `${curveParRatio(worstOpening).toFixed(3)} of its par against floor ${worstRest.floor}'s ` +
                    `${curveParRatio(worstRest).toFixed(3)} deeper in`
            );
        }
    }
    return issues;
};

/**
 * Endless (bar 4, DGE-032): past the Warden, a clean player stays under par on every floor to 120.
 *
 * "Clean" here is a player missing one turn in twenty. Past about twenty-five pairs par is clamped at
 * the board's own pair count (`floor-par.ts`: a par a perfect memory could not miss measures nothing),
 * so on Endless's big boards par is every pair by hand, and misses are turns over it. Measured
 * (2026-10-23, twenty seeds, floors 61-120): at 5% misses no floor is over par (worst 1.000, floor 88);
 * at 10% one floor of sixty is, by 0.2%; at 15%, the curve's own player for floors 1-60, 27 are, up to
 * 1.06, from floor 83.
 */
export const ENDLESS_CURVE_MISS_RATE = 0.05;
export const ENDLESS_CURVE_FLOORS = 120 - ENDLESS_SHIFT;
export const ENDLESS_CURVE_SEEDS: readonly number[] = CURVE_SEEDS.slice(0, 20);
export const ENDLESS_CURVE_REPORT_FLOORS: readonly number[] = [61, 65, 70, 75, 80, 90, 100, 110, 120].map((floor) => floor - ENDLESS_SHIFT);

export const judgeEndlessCurve = (rows: readonly CurveFloorRow[]): string[] => {
    const deep = rows.filter((row) => row.floor > CURVE_FLOORS);
    if (deep.length < ENDLESS_CURVE_FLOORS - CURVE_FLOORS) return [`Endless reached floor ${CURVE_FLOORS + deep.length}, short of ${ENDLESS_CURVE_FLOORS}`];
    return deep.filter((row) => row.turns > row.par + CURVE_BANDS.parHeadroom).map((row) => `Endless floor ${row.floor} takes ${row.turns.toFixed(1)} turns against a par of ${row.par.toFixed(1)}`);
};

/*
 * The CLI plays its seeds through `measureSharded`: `--shard=i/n` plays every n-th seed and prints it,
 * `--merge` folds every shard's seeds back in order and reports and checks as one process does
 * (`gate-shard.ts`, `gate-shards.mjs`).
 */
const measureCurveCli = async (seeds: readonly number[], options: Omit<CurveOptions, 'seeds'>): Promise<CurveFloorRow[] | null> => {
    const perSeed = await measureSharded(readShardMode(process.argv), seeds.length, (index) => playCurveSeed(seeds[index]!, options));
    return perSeed === null ? null : foldCurveSeeds(perSeed);
};

const mainEndless = async (): Promise<void> => {
    const measured = await measureCurveCli(ENDLESS_CURVE_SEEDS, { floors: ENDLESS_CURVE_FLOORS, endless: true, missRate: ENDLESS_CURVE_MISS_RATE });
    if (measured === null) return;
    process.stdout.write('Endless: floor  pairs  turns   par  of par\n');
    for (const row of measured.filter((entry) => ENDLESS_CURVE_REPORT_FLOORS.includes(entry.floor))) {
        process.stdout.write(`         ${String(row.floor).padStart(3)}   ${String(row.pairs).padStart(4)}  ${row.turns.toFixed(1).padStart(5)} ${row.par.toFixed(1).padStart(5)}   ${curveParRatio(row).toFixed(3)}\n`);
    }
    const issues = judgeEndlessCurve(measured);
    if (issues.length > 0) process.stdout.write(`\nThe Endless curve moved:\n${issues.map((issue) => `- ${issue}`).join('\n')}\n`);
    if (process.argv.includes('--check')) {
        if (issues.length > 0) {
            process.stderr.write('Endless curve check failed\n');
            process.exitCode = 1;
            return;
        }
        process.stdout.write('\nEndless curve check passed\n');
    }
};

const main = async (): Promise<void> => {
    if (process.argv.includes('--endless')) {
        await mainEndless();
        return;
    }
    const measured = await measureCurveCli(CURVE_SEEDS, {});
    if (measured === null) return;
    const rows = measured.filter((row) => CURVE_REPORT_FLOORS.includes(row.floor));
    process.stdout.write('floor  pairs  suits  turns   par  of par  pairs popped\n');
    for (const row of rows) {
        process.stdout.write(
            `  ${String(row.floor).padStart(2)}   ${String(row.pairs).padStart(4)}   ${row.suits.toFixed(1)}  ` +
                `${row.turns.toFixed(1).padStart(5)} ${row.par.toFixed(1).padStart(5)}   ` +
                `${curveParRatio(row).toFixed(3)}  ${row.poppedPairs.toFixed(1).padStart(6)}\n`
        );
    }
    const issues = judgeDifficultyCurve(measured);
    if (issues.length > 0) {
        process.stdout.write(`\nThe curve moved:\n${issues.map((issue) => `- ${issue}`).join('\n')}\n`);
    }
    if (process.argv.includes('--check')) {
        if (issues.length > 0) {
            process.stderr.write('Difficulty curve check failed\n');
            process.exitCode = 1;
            return;
        }
        process.stdout.write('\nDifficulty curve check passed\n');
    }
};

if (process.argv[1]?.includes('sim-difficulty-curve')) {
    void main();
}
