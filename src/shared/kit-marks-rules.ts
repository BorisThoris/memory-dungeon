import { tr } from './i18n';
import type { RunState, SaveData } from './contracts';
import { MAX_DEPTH, runDepth } from './depth-rules';
import { runFelledWarden } from './descent-record';
import { runNonNegativeInteger } from './run-number-guards';
import { STARTING_KITS, isStartingKitId, runStartingKit, startingKit, type StartingKitId } from './starting-kit-rules';

/**
 * Kit marks (2026-12-17, `docs/product/ENDGAME_HOOKS_2026-12-17.md`): Balatro's stake stickers on its decks, for the starts.
 *
 * For each start - the plain one and every shipped kit - the profile keeps the deepest Depth at which the Warden fell
 * with it. A run that went on into Endless felled it too (`runFelledWarden`). The setup sheet shows each start's mark,
 * and the results screen's chase list names the starts not yet marked at the Depth just won. A mark unlocks nothing
 * and changes no run: it is a record and a goal, variety only, which is what the owner's meta rule asks.
 *
 * Kept as `playerStats.kitMarks` (`save-field-policy.ts`): the run history is capped at twenty, so it could not be
 * derived from it. The marks only ever rise. A shared table and a test-pace run write none, as the Descent's record.
 */
export const KIT_MARK_PLAIN = 'plain' as const;
export type KitMarkStart = StartingKitId | typeof KIT_MARK_PLAIN;
/** The deepest Depth the Warden fell at, per start; a start with no entry has not felled it. */
export type KitMarks = Partial<Record<KitMarkStart, number>>;

/** Every start a mark is kept for: the plain start, then each shipped kit in the sheet's order. */
export const KIT_MARK_STARTS: readonly KitMarkStart[] = [KIT_MARK_PLAIN, ...STARTING_KITS.map((kit) => kit.id)];

const isKitMarkStart = (value: unknown): value is KitMarkStart =>
    value === KIT_MARK_PLAIN || (isStartingKitId(value) && STARTING_KITS.some((kit) => kit.id === value));

/** The start a run made: its kit, or the plain start. */
export const kitMarkStart = (run: Partial<Pick<RunState, 'startingKit'>>): KitMarkStart => runStartingKit(run) ?? KIT_MARK_PLAIN;

/** The start's name, as the sheet says it. */
export const kitMarkStartTitle = (start: KitMarkStart): string =>
    start === KIT_MARK_PLAIN ? tr.s('No kit') : (startingKit(start)?.title ?? start);

/**
 * The mark a run has earned: its start and its Depth, once the Warden has fallen (the clear itself, the win, or Endless
 * gone on from it). Null otherwise, and for a run that keeps no record: a shared table or the test pace.
 */
export const kitMarkFromRun = (
    run: Partial<Pick<RunState, 'runEndReason' | 'endless' | 'wardenOutcome' | 'depth' | 'startingKit' | 'passAndPlay' | 'descentPace'>>
): { start: KitMarkStart; depth: number } | null => {
    if (run.passAndPlay || run.descentPace === 'fast' || !runFelledWarden(run)) return null;
    return { start: kitMarkStart(run), depth: runDepth(run) };
};

/** A stored set of marks read back: an unknown start, a Depth that is not a whole number or past the ladder, dropped. */
export const normalizeKitMarks = (input: unknown): KitMarks => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return {};
    const marks: KitMarks = {};
    for (const start of KIT_MARK_STARTS) {
        const value = (input as Record<string, unknown>)[start];
        if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_DEPTH) marks[start] = value;
    }
    return marks;
};

/** The deepest Depth this start has felled the Warden at, or null for none. */
export const kitMarkDepth = (marks: KitMarks, start: KitMarkStart): number | null => marks[start] ?? null;

/** A finished run folded into the profile's marks: a deeper mark replaces the start's, a shallower one changes nothing. */
export const recordKitMark = (save: SaveData, run: RunState): SaveData => {
    const mark = kitMarkFromRun(run);
    if (!mark) return save;
    const before = normalizeKitMarks(save.playerStats?.kitMarks);
    const held = before[mark.start];
    if (held !== undefined && held >= mark.depth) return save;
    const kitMarks: KitMarks = { ...before, [mark.start]: mark.depth };
    return {
        ...save,
        playerStats: { ...(save.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] }), kitMarks }
    };
};

/** The starts not yet marked at this Depth or deeper, in the sheet's order. */
export const startsUnmarkedAt = (marks: KitMarks, depth: number): KitMarkStart[] =>
    KIT_MARK_STARTS.filter((start) => (marks[start] ?? -1) < runNonNegativeInteger(depth));

/** The mark in words for the setup sheet: where the Warden fell with this start, or that it has not. */
export const kitMarkLine = (marks: KitMarks, start: KitMarkStart): string => {
    const depth = kitMarkDepth(marks, start);
    if (depth === null) return tr.s('The Warden has not fallen to this start.');
    return depth === 0 ? tr.s('Marked: the Warden fell to this start.') : tr`Marked: the Warden fell to this start at Depth ${depth}.`;
};
