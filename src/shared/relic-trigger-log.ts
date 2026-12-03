import type { RelicId, RelicTrigger, RelicTriggerTotal, RunState } from './contracts';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **The board shows a relic firing** (rules 109, R5-R6 of `docs/product/PLAYER_RESEARCH_2026-11-27.md`).
 *
 * Working memory holds about four things (Cowan 2001), and this game's core verb is working memory, so a
 * relic the player has to count for is a relic that costs them the game. Every rules-109 relic that fires
 * records it here, with what it changed and by how much; the renderer reads the log and shows each trigger
 * once, in proportion to `amount`. Rules code writes, the renderer only reads.
 *
 * The log keeps the last `RELIC_TRIGGER_LOG_MAX` triggers: it is a feed, not a history.
 */
export const RELIC_TRIGGER_LOG_MAX = 12;

/**
 * The run's whole count beside the feed (`relicTriggerTotals`), one row per floor and relic, read by the playtest
 * report (`playtest-report.ts`, ST-8). Bounded so an endless run cannot grow it without limit: past the cap the
 * oldest floors' rows fall off, the way the feed drops its oldest triggers.
 */
export const RELIC_TRIGGER_TOTALS_MAX = 600;

type TriggerRun = Partial<Pick<RunState, 'relicTriggers' | 'relicTriggerTotals' | 'board' | 'relicUsesThisFloor'>>;

export type RelicTriggerInput = Omit<RelicTrigger, 'seq' | 'floor'> & { readonly floor?: number };

const countTrigger = (totals: readonly RelicTriggerTotal[], entry: RelicTrigger): RelicTriggerTotal[] => {
    const amount = Number.isFinite(entry.amount) ? Math.max(0, entry.amount) : 0;
    const at = totals.findIndex((row) => row.floor === entry.floor && row.id === entry.id);
    if (at < 0) return [...totals, { floor: entry.floor, id: entry.id, times: 1, amount }].slice(-RELIC_TRIGGER_TOTALS_MAX);
    const row = totals[at]!;
    return totals.map((other, index) => (index === at ? { ...row, times: row.times + 1, amount: row.amount + amount } : other));
};

/** The run with one more trigger at the end of its log, counted in the run's totals. */
export const recordRelicTrigger = <R extends TriggerRun>(run: R, trigger: RelicTriggerInput): R => {
    const log = run.relicTriggers ?? [];
    const seq = (log.length > 0 ? log[log.length - 1]!.seq : 0) + 1;
    const entry: RelicTrigger = { ...trigger, seq, floor: trigger.floor ?? run.board?.level ?? 0 };
    return {
        ...run,
        relicTriggers: [...log, entry].slice(-RELIC_TRIGGER_LOG_MAX),
        relicTriggerTotals: countTrigger(run.relicTriggerTotals ?? [], entry)
    };
};

/** The triggers newer than `seq`: what a reader has not shown yet. */
export const relicTriggersSince = (run: TriggerRun, seq: number): RelicTrigger[] => (run.relicTriggers ?? []).filter((entry) => entry.seq > seq);

/** The newest trigger's number, or 0. */
export const lastRelicTriggerSeq = (run: TriggerRun): number => {
    const log = run.relicTriggers ?? [];
    return log.length > 0 ? log[log.length - 1]!.seq : 0;
};

/** How many times the relic's once-a-floor rule has fired on this floor. */
export const relicUsesThisFloor = (run: TriggerRun, id: RelicId): number => runNonNegativeInteger(run.relicUsesThisFloor?.[id]);

/** The run with the relic's use on this floor counted once more. */
export const countRelicUse = <R extends TriggerRun>(run: R, id: RelicId): R => ({
    ...run,
    relicUsesThisFloor: { ...run.relicUsesThisFloor, [id]: relicUsesThisFloor(run, id) + 1 }
});
