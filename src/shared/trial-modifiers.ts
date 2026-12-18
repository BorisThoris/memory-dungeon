import { tr } from './i18n';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { DEPTH_RUNGS } from './depth-rules';
import { encodeStartingKit, startingKit, type StartingKitId } from './starting-kit-rules';
import type { RunShareKey } from './run-share-key';

/**
 * The seeded trials' modifiers (`docs/product/SEEDED_TRIALS_2026-12-18.md`): the weekly trial's fixed set and the
 * daily's one modifier of the day. Each is a piece the game already has and a share key already carries - a
 * starting kit, a vow (Scholar or Pin Vow), the Wild setup, a Depth - so a trial is a share key and nothing else:
 * pasted, it replays the same run, and no rule changes for any other run.
 *
 * Not in the pool, on purpose: the mutators to study on the setup sheet. A share key does not carry them, and the
 * floor schedule replaces a preset set from the second floor on, so "this week's mutator" would hold for one floor.
 * The Wild setup is the pool's mutator piece: its chaotic set (`CHAOS_MUTATORS`) holds on every floor.
 *
 * The draws are fixed lists, **never** read off a live catalog (a new kit would reshuffle every past week), and
 * every set the draws can make was measured at the owner's bar (`yarn sim:trials`, `scripts/sim-trials.ts`).
 */
export type TrialVowModifier = 'scholar' | 'pin_vow';

export type TrialModifier =
    | { readonly kind: 'kit'; readonly kit: StartingKitId }
    | { readonly kind: 'vow'; readonly vow: TrialVowModifier }
    | { readonly kind: 'wild' }
    | { readonly kind: 'depth'; readonly depth: number };

/** The kits a trial draws from, in a fixed order: the shipped kits as of 2026-12-18. Append only. */
export const TRIAL_KITS: readonly StartingKitId[] = ['seer', 'sapper', 'purse', 'gilded', 'spare'];

/** The setup's rule piece: one of these, never two (a share key carries one variant). Append only. */
export const TRIAL_RULES: readonly TrialModifier[] = [{ kind: 'wild' }, { kind: 'vow', vow: 'scholar' }, { kind: 'vow', vow: 'pin_vow' }];

/** The Depths a weekly trial may add (0: none). Depth 3 is the deepest measured inside the bar. Append only. */
export const WEEKLY_TRIAL_DEPTHS: readonly number[] = [0, 1, 2, 3];

/** The daily's one modifier: a kit, a rule piece, or Depth 1. Append only. */
export const DAILY_MODIFIER_POOL: readonly TrialModifier[] = [
    ...TRIAL_KITS.map((kit): TrialModifier => ({ kind: 'kit', kit })),
    ...TRIAL_RULES,
    { kind: 'depth', depth: 1 }
];

const roll = (salt: string) => createMulberry32(hashStringToSeed(salt));

/** The week's set: a kit, a rule piece, and from one week in four on a Depth. Two or three modifiers, fixed by the week. */
export const weeklyTrialModifiers = (weekKey: string): TrialModifier[] => {
    const rng = roll(`memory-dungeon:weekly:v1:modifiers:${weekKey}`);
    const kit = TRIAL_KITS[pickRngIndex(rng, TRIAL_KITS.length)]!;
    const rule = TRIAL_RULES[pickRngIndex(rng, TRIAL_RULES.length)]!;
    const depth = WEEKLY_TRIAL_DEPTHS[pickRngIndex(rng, WEEKLY_TRIAL_DEPTHS.length)]!;
    return [{ kind: 'kit', kit }, rule, ...(depth > 0 ? [{ kind: 'depth', depth } as const] : [])];
};

/** The day's one modifier, drawn by the day. Whether the day has one at all is the daily's call (`dailyModifiers`). */
export const dailyModifierForDateKey = (dateKey: string): TrialModifier =>
    DAILY_MODIFIER_POOL[pickRngIndex(roll(`memory-dungeon:daily:v1:modifier:${dateKey}`), DAILY_MODIFIER_POOL.length)]!;

/** A set of modifiers laid on a plain Classic key: the kit, the one variant, the Depth. */
export const withTrialModifiers = (key: RunShareKey, modifiers: readonly TrialModifier[]): RunShareKey => {
    let next: RunShareKey = key;
    for (const modifier of modifiers) {
        switch (modifier.kind) {
            case 'kit':
                next = { ...next, startingKit: modifier.kit };
                break;
            case 'vow':
                next = { ...next, variant: modifier.vow };
                break;
            case 'wild':
                next = { ...next, variant: 'wild' };
                break;
            case 'depth':
                next = modifier.depth > 0 ? { ...next, depth: modifier.depth } : next;
                break;
        }
    }
    return next;
};

/**
 * The set as a short code for a board's name: `K<kit code>`, `W` (Wild), `S` (Scholar), `P` (Pin Vow), `D<n>`, in
 * that order. Empty for no modifiers. Two builds that disagree on a day's or a week's set post to different boards.
 */
export const trialModifierCode = (modifiers: readonly TrialModifier[]): string => {
    const kit = modifiers.find((modifier) => modifier.kind === 'kit');
    const rule = modifiers.find((modifier) => modifier.kind === 'wild' || modifier.kind === 'vow');
    const depth = modifiers.find((modifier) => modifier.kind === 'depth');
    return [
        kit?.kind === 'kit' ? `K${encodeStartingKit(kit.kit)}` : '',
        rule?.kind === 'wild' ? 'W' : rule?.kind === 'vow' ? (rule.vow === 'scholar' ? 'S' : 'P') : '',
        depth?.kind === 'depth' && depth.depth > 0 ? `D${depth.depth}` : ''
    ].join('');
};

/** A modifier's name, as the entry and the run details say it. */
export const trialModifierName = (modifier: TrialModifier): string => {
    switch (modifier.kind) {
        case 'kit':
            return startingKit(modifier.kit)?.title ?? modifier.kit;
        case 'vow':
            return modifier.vow === 'scholar' ? tr.s('Scholar vow') : tr.s('Pin vow');
        case 'wild':
            return tr.s('Wild');
        case 'depth': {
            const rung = DEPTH_RUNGS[modifier.depth - 1];
            return rung ? tr`Depth ${modifier.depth}: ${rung.name}` : tr`Depth ${modifier.depth}`;
        }
    }
};

/** A modifier's rule in one line, for the entry's detail. */
export const trialModifierLine = (modifier: TrialModifier): string => {
    switch (modifier.kind) {
        case 'kit':
            return startingKit(modifier.kit)?.body ?? '';
        case 'vow':
            return modifier.vow === 'scholar' ? tr.s('No shuffle all run.') : tr.s('Ten pins for the whole run.');
        case 'wild':
            return tr.s('A joker card, and the chaotic mutators on every floor.');
        case 'depth':
            return tr.s('Every Depth rung up to this one is in play.');
    }
};

/** The set in one line: "Seer's Satchel · Wild · Depth 2: No misses sold". */
export const trialModifiersLine = (modifiers: readonly TrialModifier[]): string => modifiers.map(trialModifierName).join(' · ');
