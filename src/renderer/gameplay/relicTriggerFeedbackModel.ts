import type { RelicId, RelicTrigger, RunState } from '../../shared/contracts';
import { lastRelicTriggerSeq, relicTriggersSince } from '../../shared/relic-trigger-log';
import { relicDefinition } from '../../shared/run-relic-rules';
import { tr } from '../../shared/i18n';

/**
 * **Every relic shows when it fires, in proportion** (R5-R6 of `docs/product/PLAYER_RESEARCH_2026-11-27.md`).
 *
 * Working memory holds about four things (Cowan 2001) and flipping cards is working memory, so the player
 * should never have to count for a relic: when one fires, the board says which, what it did and to which
 * cards. Feedback lands best at medium "juice" scaled to what happened (Kao 2020, 2024), so each trigger
 * gets a beat: a life given back or a miss forgiven is big, cards shown or lit is medium, a little gold is
 * small. Rules write the log (`relic-trigger-log.ts`); this reads it and says what is new since `lastSeq`.
 */

export type RelicTriggerBeat = 'big' | 'medium' | 'small';

export interface RelicTriggerFeedbackItem {
    /** The trigger's seq: unique within a run, so each shows once. */
    readonly seq: number;
    readonly relicId: RelicId;
    /** The relic's name, or a plain "Relic" for an id this build does not know. */
    readonly relicTitle: string;
    readonly effect: RelicTrigger['effect'];
    /** What it did, in two or three words. */
    readonly label: string;
    /** How much, when the amount says something ("+1", "3"); null when it does not. */
    readonly badge: string | null;
    readonly beat: RelicTriggerBeat;
    /** The cards it acted on that are still on the board. */
    readonly tileIds: readonly string[];
    /** How long the chip stays up. */
    readonly holdMs: number;
}

/** The most chips up at once: medium juice, and the newest wins. */
export const RELIC_TRIGGER_FEEDBACK_MAX = 3;

export const RELIC_TRIGGER_HOLD_MS: Readonly<Record<RelicTriggerBeat, number>> = {
    big: 2600,
    medium: 2000,
    small: 1400
};

/** The words for each effect (chosen so none needs a plural: the number goes on the badge). */
const effectLabel = (effect: RelicTrigger['effect']): string => {
    switch (effect) {
        case 'life':
            return tr.s('Life back');
        case 'free_miss':
            return tr.s('Miss forgiven');
        case 'reveal':
            return tr.s('Cards shown');
        case 'light':
            return tr.s('Cards lit');
        case 'cap':
            return tr.s('Extra life spent');
        case 'time':
            return tr.s('Longer look');
        case 'gold':
            return tr.s('Gold');
        case 'score':
            return tr.s('Score');
        case 'loss':
            return tr.s('Life lost');
        case 'links':
            return tr.s('Combo links');
        case 'combo':
            return tr.s('Combo kept');
        // Rules 119 (`relic-pool-kindling.ts`): pairs a relic's pop took.
        case 'pop':
            return tr.s('Pairs popped');
    }
};

const wholeAmount = (amount: number): number => (Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0);

/**
 * How big a beat the trigger is. What keeps a run alive (a life, a forgiven miss) is always big; what the
 * player learns (cards shown or lit, a longer look, a bigger bank) is medium, small for a single card; gold
 * and score are small unless the amount is large.
 */
export const relicTriggerBeat = (effect: RelicTrigger['effect'], amount: number): RelicTriggerBeat => {
    const n = wholeAmount(amount);
    switch (effect) {
        case 'life':
        case 'free_miss':
        case 'loss':
            return 'big';
        case 'cap':
            return n >= 2 ? 'big' : 'medium';
        case 'reveal':
        case 'light':
            return n >= 4 ? 'big' : n <= 1 ? 'small' : 'medium';
        case 'time':
            return 'medium';
        case 'gold':
            return n >= 25 ? 'big' : n >= 10 ? 'medium' : 'small';
        case 'score':
            return n >= 1000 ? 'big' : n >= 250 ? 'medium' : 'small';
        // Rules 114: a link more is a little; a combo kept through a miss is what the run rides on.
        case 'links':
            return 'small';
        case 'combo':
            return 'big';
        case 'pop':
            return n >= 2 ? 'medium' : 'small';
    }
};

const effectBadge = (effect: RelicTrigger['effect'], amount: number): string | null => {
    const n = wholeAmount(amount);
    if (n <= 0) return null;
    switch (effect) {
        case 'reveal':
        case 'light':
            return String(n);
        case 'free_miss':
            return n > 1 ? `×${n}` : null;
        // A gamble's loss (rules 112): what it cost, as a minus.
        case 'loss':
            return `−${n}`;
        // A combo kept (rules 114): the links it still stands at.
        case 'combo':
            return String(n);
        default:
            return `+${n.toLocaleString()}`;
    }
};

/** The relic's title; an id this build does not know (a newer save, a relic another branch adds) reads "Relic". */
export const relicTriggerTitle = (id: RelicId): string => {
    try {
        return relicDefinition(id)?.title ?? tr.s('Relic');
    } catch {
        return tr.s('Relic');
    }
};

export const relicTriggerFeedbackItem = (trigger: RelicTrigger, board: RunState['board'] | null | undefined): RelicTriggerFeedbackItem => {
    const beat = relicTriggerBeat(trigger.effect, trigger.amount);
    const onBoard = board ? new Set(board.tiles.filter((tile) => tile.state !== 'removed').map((tile) => tile.id)) : null;
    const tileIds = (trigger.tileIds ?? []).filter((id) => (onBoard ? onBoard.has(id) : true));
    return {
        seq: trigger.seq,
        relicId: trigger.id,
        relicTitle: relicTriggerTitle(trigger.id),
        effect: trigger.effect,
        // The Gambler's Purse (rules 112) wins lives for the next floor rather than giving one back.
        // Hot Streak (rules 114) stakes gold, not a life: its loss says so.
        label: trigger.id === 'gamblers_purse' && trigger.effect === 'life' ? tr.s('Lives won') : trigger.id === 'hot_streak' && trigger.effect === 'loss' ? tr.s('Gold lost') : (effectLabel(trigger.effect) ?? tr.s('Relic')),
        badge: effectBadge(trigger.effect, trigger.amount),
        beat,
        tileIds,
        holdMs: RELIC_TRIGGER_HOLD_MS[beat] ?? RELIC_TRIGGER_HOLD_MS.small
    };
};

export interface RelicTriggerFeedback {
    /** The triggers to show now, oldest first, at most `RELIC_TRIGGER_FEEDBACK_MAX` (the newest). */
    readonly items: readonly RelicTriggerFeedbackItem[];
    /** What the reader has now seen: pass it back as `lastSeq` next time. */
    readonly nextSeq: number;
}

/**
 * What is new in the run's trigger log since `lastSeq`. A log whose newest seq is below `lastSeq` was
 * replaced (a new run, a restore): nothing in it replays, and the reader picks up from its newest entry.
 */
export const relicTriggerFeedback = (
    run: Partial<Pick<RunState, 'relicTriggers' | 'board'>>,
    lastSeq: number
): RelicTriggerFeedback => {
    const newest = lastRelicTriggerSeq(run);
    if (newest <= lastSeq) return { items: [], nextSeq: newest };
    const fresh = relicTriggersSince(run, lastSeq).slice(-RELIC_TRIGGER_FEEDBACK_MAX);
    return { items: fresh.map((trigger) => relicTriggerFeedbackItem(trigger, run.board)), nextSeq: newest };
};

/** The chips to keep up: the current ones plus the new, newest last, at most `max`. */
export const mergeRelicTriggerChips = <T extends { readonly seq: number }>(current: readonly T[], fresh: readonly T[], max = RELIC_TRIGGER_FEEDBACK_MAX): T[] =>
    [...current, ...fresh].slice(-max);
