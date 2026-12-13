import { tr } from '../../shared/i18n';
/**
 * The menu's one-time note on the helps for a weaker memory (`MemoryHelpNote.tsx`, 2026-12-13).
 *
 * It names what is already in the game and where it is; it promises nothing about the run, which
 * stays as hard as it is (misses come from a small bank). No cognitive claim (SR-E4).
 */
export const MEMORY_HELP_NOTE_COPY = {
    title: tr.s('If memory is not your strong suit'),
    body: tr.s(
        'No turn has a clock. Calm pacing (Set up your run) gives a longer look at the board. Pair distance hints are on; Mark seen cards is in Settings › Gameplay › Assist, and keeps a run off the global record. Pin a card from the dock, or practise in the Tutorial Hall.'
    ),
    settings: tr.s('Open Settings'),
    dismiss: tr.s('Got it')
} as const;
