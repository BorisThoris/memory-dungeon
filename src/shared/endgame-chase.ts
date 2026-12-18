import { plural, tr } from './i18n';
import type { RunState, SaveData } from './contracts';
import { DEPTH_RUNGS, MAX_DEPTH, runDepth } from './depth-rules';
import { normalizeDescentRecord, runFelledWarden } from './descent-record';
import { descentLengthFor } from './descent-length-rules';
import { FEATS, hasFeat } from './feat-unlocks';
import { KIT_MARK_STARTS, kitMarkStartTitle, normalizeKitMarks, startsUnmarkedAt } from './kit-marks-rules';

/**
 * What waits below (2026-12-17, `docs/product/ENDGAME_HOOKS_2026-12-17.md`): the results screen's answer to "what now?"
 * after the Warden falls, the way Hades keeps its Fated List and its prophecies in sight. A pure read of the profile as
 * the run left it: the next Depth and its rule, the starts not yet marked at this Depth (`kit-marks-rules.ts`), Endless's
 * best floor, and the feats still open with their conditions. Nothing here is a reward of its own; every row points at
 * something the game already has.
 *
 * And the Warden's epilogue: one line for each Depth the Warden falls at, so each rung of the ladder ends on words of its
 * own rather than the same "The Descent is won.", the way Hades' endings keep coming with more clears.
 */
export interface EndgameChaseRow {
    readonly id: 'next_depth' | 'kit_marks' | 'endless' | 'feats';
    readonly title: string;
    readonly value: string;
    readonly detail: string;
}

/** How many open feats the row names; the Collection lists the rest. */
export const CHASE_FEATS_NAMED = 2;

/** Whether the results screen shows the chase list: the run felled the Warden (the win, or Endless gone on from it). */
export const showsEndgameChase = (run: Partial<Pick<RunState, 'runEndReason' | 'endless' | 'wardenOutcome' | 'passAndPlay' | 'descentPace'>>): boolean =>
    !run.passAndPlay && run.descentPace !== 'fast' && runFelledWarden(run);

/** The chase list for a run that felled the Warden, read off the profile as the run left it. */
export const endgameChaseRows = (run: Pick<RunState, 'depth' | 'runRulesVersion'> & Partial<Pick<RunState, 'dailySeed' | 'challengeId'>>, save: Pick<SaveData, 'playerStats' | 'unlocks'>): EndgameChaseRow[] => {
    const record = normalizeDescentRecord(save.playerStats?.descent);
    const depth = runDepth(run);
    const rows: EndgameChaseRow[] = [];

    // The deepest Depth open: a felled Warden opened the one below it (`recordDescent`), or the ladder ends here.
    // A trial or a challenge set its own Depth and opened one rung past the ladder at most: the record says which.
    const reach = run.dailySeed || run.challengeId ? Math.max(1, record.bestDepth) : Math.max(record.bestDepth, depth + 1);
    const opened = depth < MAX_DEPTH ? DEPTH_RUNGS[Math.min(MAX_DEPTH, reach) - 1] ?? null : null;
    rows.push(
        opened
            ? { id: 'next_depth', title: tr.s('Next Depth'), value: tr`Depth ${opened.depth}: ${opened.name}`, detail: opened.line }
            : { id: 'next_depth', title: tr.s('Next Depth'), value: tr.s('Every Depth is open'), detail: tr`Fell the Warden at Depth ${MAX_DEPTH} with every start to mark them all.` }
    );

    // The starts still unmarked at this Depth.
    const marks = normalizeKitMarks(save.playerStats?.kitMarks);
    const unmarked = startsUnmarkedAt(marks, depth);
    const marked = KIT_MARK_STARTS.length - unmarked.length;
    rows.push({
        id: 'kit_marks',
        title: tr.s('Kit marks'),
        value: tr`${marked} of ${KIT_MARK_STARTS.length} starts marked at Depth ${depth}`,
        detail: unmarked.length > 0
            ? tr`Still to fell the Warden with: ${unmarked.map(kitMarkStartTitle).join(', ')}.`
            : depth < MAX_DEPTH ? tr.s('Every start is marked here. Take them one Depth deeper.') : tr.s('Every start is marked at the bottom of the ladder.')
    });

    // Endless: the deepest floor past the Warden, or the way in.
    const wardenFloor = descentLengthFor(run.runRulesVersion);
    const past = record.deepestFloor - wardenFloor;
    rows.push(
        past > 0
            ? { id: 'endless', title: tr.s('Endless'), value: tr`Deepest: floor ${record.deepestFloor}`, detail: tr`${plural(past, { one: '{0} floor', other: '{0} floors' })} past the Warden. Each floor owes its rent, and the rent climbs a quarter every cycle.` }
            : { id: 'endless', title: tr.s('Endless'), value: tr.s('Not yet walked'), detail: tr.s('At the next Warden, choose to go on: every floor past it owes a score, and the rent climbs every cycle.') }
    );

    // The feats still open, with what each asks.
    const open = FEATS.filter((feat) => !hasFeat(save, feat.id));
    if (open.length > 0) {
        rows.push({
            id: 'feats',
            title: tr.s('Feats open'),
            value: tr`${open.length} of ${FEATS.length}`,
            detail: open.slice(0, CHASE_FEATS_NAMED).map((feat) => `${feat.name}: ${feat.condition}`).join(' ')
        });
    }
    return rows;
};

/** The Warden's epilogue: one line per Depth, the first Warden's at 0 and the ladder's last at 20. */
export const WARDEN_EPILOGUES: readonly string[] = [
    tr.s('The Warden kneels, and the stair below it opens.'),
    tr.s('It fell faster than you could study it. Somewhere further down, something took note.'),
    tr.s('No misses were for sale, and none were needed. The keys on its belt are warm.'),
    tr.s('You opened with two and closed with the Warden. The dungeon is learning your name.'),
    tr.s('No calm door, and still you came through. The Warden’s lamp goes out.'),
    tr.s('A smaller bank, the same ending. The coins it guarded roll down the stair.'),
    tr.s('The camp cost more; the Warden cost it all. The halls behind you fall quiet.'),
    tr.s('The Wanderers walked early and did not find you. The Warden did, and lost.'),
    tr.s('The Keeper swapped its rooms in a hurry. It was not enough.'),
    tr.s('The Cartographer turned its deck twice as often. You kept the map anyway.'),
    tr.s('The Warden dealt faster and fell faster. Half the ladder is behind you.'),
    tr.s('Masks from floor thirteen, and you saw through every one.'),
    tr.s('The Sleepers woke early and found you awake.'),
    tr.s('A deeper Hold, held. The Warden’s chain is yours now.'),
    tr.s('Every carve cost three, and you paid them all.'),
    tr.s('No shuffle to start, no luck to lean on. Only memory, and it held.'),
    tr.s('Three Sleepers a floor, and none of them caught you dreaming.'),
    tr.s('Three masks a floor, and none of them fooled you.'),
    tr.s('It learned you sooner. You learned it better.'),
    tr.s('Three Wanderers on every floor, and you still found the way down.'),
    tr.s('The Warden complete, behind every door, and felled. There is no Depth below this one: only Endless, and your own record.')
];

/** The epilogue for a felled Warden at this Depth; Endless gone on from it adds the line for the way down. */
export const wardenEpilogue = (run: Pick<RunState, 'depth'> & Partial<Pick<RunState, 'endless' | 'runEndReason'>>): string => {
    const line = WARDEN_EPILOGUES[runDepth(run)] ?? WARDEN_EPILOGUES[0]!;
    if (run.endless !== true) return line;
    return run.runEndReason === 'rent_unpaid' ? tr`${line} Then you went on, until the depths collected.` : tr`${line} Then you went on, into Endless.`;
};
