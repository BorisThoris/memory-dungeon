import { tr } from '../../shared/i18n';
import type { FullGameLedgerId } from '../../shared/content-lock-state';

/**
 * The demo's "the full game adds" lines, one per ledger id in `content-lock.ts`. The lock is a leaf
 * module and holds ids only; the words are here so they go through the catalogs like every other
 * line a player reads. A mode's line opens with its catalog title (`content-lock.test.ts`).
 */
export const FULL_GAME_LEDGER_COPY: Record<FullGameLedgerId, string> = {
    'mode.pass_and_play': tr.s('Pass and Play: two to four players taking turns on one device'),
    mutator_cycle: tr.s('Every mutator past Act I: the full twelve-floor cycle'),
    starting_kits: tr.s('Every starting kit: more ways to open a run, each trading one tool for another'),
    relic_pool: tr.s('The whole relic shelf, with the relics the demo holds back'),
    relic_bans: tr.s('The ban list: keep the relics you never want off the shelf'),
    daily_seed: tr.s("Today's descent: one seed a day for everyone, ranked on its own Steam board"),
    steam_achievements: tr.s('Steam achievements, leaderboards and the complete collection')
};

export const fullGameLedgerLine = (id: FullGameLedgerId): string => FULL_GAME_LEDGER_COPY[id];

/** The demo's locked entries say what they are and where they open (`content-lock.ts`). */
export const DEMO_LOCK_COPY = {
    /** The note on a locked entry: a mode, a kit, Today's descent. */
    inFullGame: (): string => tr.s('In the full game'),
    /** The setup sheet's kit hint in the demo. */
    kitHint: (): string => tr.s('The demo opens one kit. The others come with the full game.'),
    /** The setup sheet's line about the shelf in the demo. */
    heldBackRelics: (count: number): string => tr`The demo holds back ${count} relics from the shelf; the full game has them all.`,
    /** The Collection's Relics section in the demo. */
    relicsSummary: (count: number): string =>
        tr`The demo holds back ${count} relics from the shelf. The ban list opens in the full game.`,
    relicsBadge: (shelved: number, pool: number): string => tr`${shelved}/${pool} in the demo`,
    /** Today's descent, locked: what it is in the full game. */
    dailyTeaser: (): string => tr.s('One seed a day for everyone, ranked on its own Steam board. It opens with the full game.')
} as const;
