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
    steam_achievements: tr.s('Steam achievements and the complete collection')
};

export const fullGameLedgerLine = (id: FullGameLedgerId): string => FULL_GAME_LEDGER_COPY[id];
