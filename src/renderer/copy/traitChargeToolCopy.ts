import { tr } from '../../shared/i18n';
import type { TileTraitKind } from '../../shared/contracts';
import { TILE_TRAIT_COPY } from '../../shared/tile-trait-rules';
import type { InscribeBlock, SweepBlock } from '../../shared/trait-charge-rules';

/** The trait charges on the dock (`trait-charge-rules.ts`, rules 115): what each says, ready, armed and greyed. */
export const SWEEP_TOOL_COPY = {
    /** Ready: the traits it can name now. */
    ready: (traits: readonly TileTraitKind[]): string => tr`Sweep: name a trait (${traits.map((trait) => TILE_TRAIT_COPY[trait].label).join(', ')}); one face-down pair of it leaves`,
    blocked: (block: SweepBlock): string =>
        block === 'status' ? tr.s('Sweep: wait for the floor to begin')
            : block === 'flipped' ? tr.s('Sweep: finish the current turn first')
            : block === 'last_pair' ? tr.s('Sweep: the last pair must be matched')
            : tr.s('Sweep: no face-down pair carries a trait'),
    pickerTitle: tr.s('Sweep a trait'),
    pickerBody: tr.s('Name a trait: one face-down pair carrying it leaves the board, one you have not turned a card of when there is one. No flip, no miss, no turn.'),
    /** A trait's button in the picker, with the reason when it cannot be named. */
    trait: (trait: TileTraitKind, block: SweepBlock | null): string =>
        block === null ? TILE_TRAIT_COPY[trait].label : tr`${TILE_TRAIT_COPY[trait].label}: no face-down pair`,
    cancel: tr.s('Keep the sweep')
} as const;

export const INSCRIBE_TOOL_COPY = {
    ready: tr.s('Inscribe: write a trait onto a pair whose two cards you have turned'),
    armed: (trait: TileTraitKind): string => tr`Choose a card of a pair you have seen both cards of: it carries ${TILE_TRAIT_COPY[trait].label} from now on. Press Inscribe again or Escape to cancel.`,
    /** The same line while a pad is in hand: its B is the Escape. */
    armedPad: (trait: TileTraitKind): string => tr`Choose a card of a pair you have seen both cards of: it carries ${TILE_TRAIT_COPY[trait].label} from now on. Press Inscribe again or B to cancel.`,
    blocked: (block: InscribeBlock | 'none'): string =>
        block === 'status' ? tr.s('Inscribe: wait for the floor to begin')
            : block === 'flipped' ? tr.s('Inscribe: finish the current turn first')
            : tr.s('Inscribe: turn both cards of a plain pair first'),
    pickerTitle: tr.s('Inscribe a trait'),
    pickerBody: tr.s('Pick the trait, then a face-down pair whose two cards you have turned this floor. Heavy is never written: it only adds a life at risk.'),
    trait: {
        echo: tr.s('Echo: its match gives a peek'),
        heavy: tr.s('Heavy'),
        conduit: tr.s('Conduit: its match scores the traits beside it'),
        stasis: tr.s('Stasis: its match locks a trait card beside it')
    } as Record<TileTraitKind, string>,
    cancel: tr.s('Keep the inscription')
} as const;
