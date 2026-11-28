import { tr } from './i18n';
import type { RelicId, RunState, TileSuit } from './contracts';
import { relicsDecide } from './relic-design-rules';
import { countRelicUse, recordRelicTrigger, relicUsesThisFloor } from './relic-trigger-log';
import { runNonNegativeInteger } from './run-number-guards';
import { DIAL_GRABS_PER_LIFE_FROM_110, DIAL_MAX_LIVES_FROM_110, relicRework } from './relic-rework-rules';
import { DIAL_MAX_LIVES_FROM_112, relicStreak, TIDE_HEART_FREE_MISSES_112 } from './relic-streak-rules';

/**
 * **Relics that decide the run: the numbers, the words, and the miss they forgive** (rules 109, 2026-11-27).
 *
 * `relic-design-rules.ts` says why: a run ends on the one floor whose misses run past the bank's cap, so
 * from rules 109 the four Hearts and the Frenzy Dial stop multiplying score and act on that floor instead,
 * each through its element's own way on the board, and the shelf sells one more relic, Second Wind:
 *
 * - **Cinder Heart** (knowledge): an Ember match lights the face-down cards beside it until the next flip,
 *   the lantern's light (`lantern-light-rules.ts`).
 * - **Tide Heart** (mistakes): the first `TIDE_HEART_FREE_MISSES` misses each floor that turn a Tide card cost no life.
 * - **Moss Heart** (lives): a Moss match gives back a lost life, `MOSS_HEART_LIVES` times a floor, never past the cap.
 * - **Bone Heart** (knowledge): a Bone match shows one face-down card until the next flip.
 * - **Frenzy Dial** (lives): every `DIAL_GRABS_PER_LIFE` pairs grabbed in a Flurry hold a life above the cap
 *   for the floor, up to `DIAL_MAX_LIVES` - the bank is full when a floor opens, so the life has to sit above it.
 * - **Second Wind** (mistakes): one miss on every floor costs no life.
 *
 * Rules 110 reworks the Moss Heart, the Frenzy Dial and four other relics (`relic-rework-rules.ts`); the numbers
 * here are the rules-109 ones, and the functions below read the rules-110 ones where they changed.
 *
 * Every effect is fixed (R3) and every one records a trigger (`relic-trigger-log.ts`) the board shows. This
 * module imports nothing that reads the miss bank, so `miss-bank.ts` can ask it which miss is forgiven.
 */
export const CINDER_HEART_MAX_LIT = 3;
export const TIDE_HEART_FREE_MISSES = 2;
export const MOSS_HEART_LIVES = 2;
export const BONE_HEART_SHOWN = 1;
export const DIAL_GRABS_PER_LIFE = 2;
export const DIAL_MAX_LIVES = 2;
export const SECOND_WIND_FREE_MISSES = 1;

/** Second Wind: sold from rules 109 only, so the shelves of older rules never see it. */
export const SECOND_WIND_RELIC = {
    id: 'second_wind' as const,
    title: tr.s('Second Wind'),
    body: tr.s('One miss on every floor costs no life.'),
    price: 10
};

/** What the relics recast at rules 109 say, one clause each (R4). */
export const RELIC_BODIES_FROM_109: Readonly<Partial<Record<RelicId, string>>> = {
    cinder_heart: tr.s('An Ember match lights the face-down cards beside it until your next flip.'),
    tide_heart: tr`The first ${TIDE_HEART_FREE_MISSES} misses each floor that turn a Tide card cost no life.`,
    moss_heart: tr`A Moss match gives back a lost life, ${MOSS_HEART_LIVES} times a floor.`,
    bone_heart: tr.s('A Bone match shows one face-down card until your next flip.'),
    frenzy_dial: tr`Every ${DIAL_GRABS_PER_LIFE} pairs you grab in a Flurry hold a life above your cap for the floor, up to ${DIAL_MAX_LIVES}.`,
    second_wind: SECOND_WIND_RELIC.body
};

/** The relics whose rules 100-108 score rule (and its fusions and awakening) rules 109 retires. */
export const RECAST_AT_109: readonly RelicId[] = ['cinder_heart', 'tide_heart', 'moss_heart', 'bone_heart', 'frenzy_dial'];

export const isRecastRelic = (run: Partial<Pick<RunState, 'runRulesVersion'>>, id: RelicId): boolean => relicsDecide(run) && RECAST_AT_109.includes(id);

type DecideRun = Partial<Pick<RunState, 'relics' | 'runRulesVersion' | 'relicUsesThisFloor' | 'relicTriggers' | 'board' | 'flurryGrabsThisFloor' | 'relicLivesHeldThisFloor'>>;

const holds = (run: DecideRun, id: RelicId): boolean => (run.relics ?? []).includes(id);

/** Flurry grabs per life the Dial holds: two, and from rules 110 (`relic-rework-rules.ts`) every grab. */
const dialGrabsPerLife = (run: DecideRun): number => (relicRework(run) ? DIAL_GRABS_PER_LIFE_FROM_110 : DIAL_GRABS_PER_LIFE);
/** The most lives the Dial holds on a floor, on the run's rules. */
export const dialMaxLives = (run: Partial<Pick<RunState, 'runRulesVersion'>>): number => (relicStreak(run) ? DIAL_MAX_LIVES_FROM_112 : relicRework(run) ? DIAL_MAX_LIVES_FROM_110 : DIAL_MAX_LIVES);

/** Lives a relic holds above the cap on this floor (rules 110: the Moss Heart's, given on a full bank), not yet spent. */
export const relicLivesHeld = (run: DecideRun, id: RelicId): number => runNonNegativeInteger(run.relicLivesHeldThisFloor?.[id]);

/**
 * The Frenzy Dial's lives held above the cap on this floor: banked by grabs, less the ones spent; from rules 112
 * (`relic-streak-rules.ts`) banked by the combo and held like the Moss Heart's.
 */
export const frenzyDialLivesLeft = (run: DecideRun): number =>
    !relicsDecide(run) || !holds(run, 'frenzy_dial')
        ? 0
        : relicStreak(run)
          ? relicLivesHeld(run, 'frenzy_dial')
          : Math.max(0, Math.min(dialMaxLives(run), Math.floor(runNonNegativeInteger(run.flurryGrabsThisFloor) / dialGrabsPerLife(run))) - relicUsesThisFloor(run, 'frenzy_dial'));

/** A Flurry grab that banked one of the Dial's lives says so (`flurry-rules.ts`). */
export const recordFrenzyDialGrab = <R extends DecideRun>(before: DecideRun, after: R): R => {
    // From rules 112 the Dial answers the combo, not the Flurry (`relic-streak-rules.ts`).
    if (!relicsDecide(after) || !holds(after, 'frenzy_dial') || relicStreak(after)) return after;
    const banked = (run: DecideRun): number => Math.min(dialMaxLives(run), Math.floor(runNonNegativeInteger(run.flurryGrabsThisFloor) / dialGrabsPerLife(run)));
    return banked(after) > banked(before) ? recordRelicTrigger(after, { id: 'frenzy_dial', effect: 'life', amount: banked(after) - banked(before) }) : after;
};

/** The Tide misses the Heart forgives a floor, on the run's rules (`relic-streak-rules.ts` from rules 112). */
export const tideHeartFreeMisses = (run: Partial<Pick<RunState, 'runRulesVersion'>>): number => (relicStreak(run) ? TIDE_HEART_FREE_MISSES_112 : TIDE_HEART_FREE_MISSES);

const turnedSuits = (run: DecideRun): (TileSuit | undefined)[] => {
    const board = run.board;
    if (!board) return [];
    const flipped = new Set(board.flippedTileIds ?? []);
    return board.tiles.filter((tile) => flipped.has(tile.id)).map((tile) => tile.suit);
};

/**
 * The relic that forgives this miss, if one does: the run after the turn with the miss free, its use counted
 * and its trigger recorded - or `null`, and the bank charges it as ever. `before` is the run as the turn was
 * resolved (its flipped cards are the ones the miss turned). One miss spends one relic's waiver, the narrowest
 * first: the Tide Heart (a Tide card was turned), then a life the Moss Heart holds above the cap
 * (rules 110), then a life the Dial holds, then (rules 112) a life the Gambler's Purse holds, then Second Wind. A forgiven miss
 * is forgiven whole, a Heavy card's second try with it, and still breaks the chain and counts a try.
 */
export const relicMissWaiver = <R extends DecideRun>(before: DecideRun, after: R): R | null => {
    if (!relicsDecide(after)) return null;
    const waive = (id: RelicId): R => countRelicUse(recordRelicTrigger(after, { id, effect: 'free_miss', amount: 1, tileIds: [...(before.board?.flippedTileIds ?? [])] }), id);
    if (holds(after, 'tide_heart') && relicUsesThisFloor(after, 'tide_heart') < tideHeartFreeMisses(after) && turnedSuits(before).includes('tide')) return waive('tide_heart');
    const spendHeld = (id: RelicId): R => {
        const spent = { ...after, relicLivesHeldThisFloor: { ...after.relicLivesHeldThisFloor, [id]: relicLivesHeld(after, id) - 1 } };
        return recordRelicTrigger(spent, { id, effect: 'free_miss', amount: 1, tileIds: [...(before.board?.flippedTileIds ?? [])] });
    };
    if (holds(after, 'moss_heart') && relicLivesHeld(after, 'moss_heart') > 0) return spendHeld('moss_heart');
    if (relicStreak(after) && holds(after, 'frenzy_dial') && relicLivesHeld(after, 'frenzy_dial') > 0) return spendHeld('frenzy_dial');
    if (frenzyDialLivesLeft(after) > 0) return waive('frenzy_dial');
    if (relicStreak(after) && holds(after, 'gamblers_purse') && relicLivesHeld(after, 'gamblers_purse') > 0) return spendHeld('gamblers_purse');
    if (holds(after, 'second_wind') && relicUsesThisFloor(after, 'second_wind') < SECOND_WIND_FREE_MISSES) return waive('second_wind');
    return null;
};
