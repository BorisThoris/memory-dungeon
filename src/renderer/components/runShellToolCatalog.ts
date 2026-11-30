import { tr } from '../../shared/i18n';
import type { RunState } from '../../shared/contracts';

/**
 * Every tool the run dock can offer, and which power charge each one spends.
 *
 * The dock is assembled inline in GameScreen from a dozen locals, which is how row shuffle lost its
 * button in the run-shell rebuild and stayed gone: the rules, the command and the store actions all
 * survived, and nothing anywhere said the dock was supposed to have one. This catalog is that
 * statement, and `runShellToolCatalog.test.ts` checks it against the charge fields on RunState —
 * a power a run can hold charges for, with no tool that spends them, is a power a player cannot use.
 *
 * `spends: null` marks a tool with no charge of its own: pin and undo are governed by their
 * own rules rather than a counter.
 * Greeting lives in FloorResident's conversation beside the dock, rather than in this tool list.
 */
export type RunShellToolId =
    | 'shuffle'
    | 'swap'
    | 'row'
    | 'pin'
    | 'peek'
    | 'bomb'
    | 'sweep'
    | 'inscribe'
    | 'meteor'
    | 'crucible'
    | 'storm_glass'
    | 'misers_purse'
    | 'still_bell'
    | 'ignite'
    | 'cash_in'
    | 'hold'
    | 'carve'
    | 'reprise'
    | 'flash'
    | 'undo'
    | 'fit';

/** The charge fields on RunState that a dock tool is expected to spend. */
export type RunPowerChargeField = Extract<
    keyof RunState,
    | 'shuffleCharges'
    | 'regionShuffleCharges'
    | 'peekCharges'
    | 'bombCharges'
    | 'sweepCharges'
    | 'inscribeCharges'
    | 'meteorCharges'
    | 'crucibleCharges'
    | 'stormGlassCharges'
    | 'misersPurseOffers'
    | 'stillBellCharges'
    | 'flashPairCharges'
>;

export interface RunShellToolSpec {
    readonly id: RunShellToolId;
    readonly label: string;
    /** The RunState charge this tool spends, or null when the power is not charge-gated. */
    readonly spends: RunPowerChargeField | null;
    /** True when the tool is only offered in some runs rather than every one. */
    readonly conditional: boolean;
}

export const RUN_SHELL_TOOL_CATALOG: readonly RunShellToolSpec[] = [
    { conditional: false, id: 'shuffle', label: tr.s('Shuffle'), spends: 'shuffleCharges' },
    { conditional: false, id: 'swap', label: tr.s('Swap'), spends: 'regionShuffleCharges' },
    // Swap and Row spend the same currency; the game calls it "row/swap" everywhere for that reason.
    { conditional: false, id: 'row', label: tr.s('Row'), spends: 'regionShuffleCharges' },
    { conditional: false, id: 'pin', label: tr.s('Pin'), spends: null },
    { conditional: false, id: 'peek', label: tr.s('Peek'), spends: 'peekCharges' },
    // Bought at the store stop (2026-09-24). Hidden like every tool with no charges left.
    { conditional: false, id: 'bomb', label: tr.s('Bomb'), spends: 'bombCharges' },
    // The trait charges (`trait-charge-rules.ts`, rules 115), bought at the stop: hidden like every tool with no charges left.
    { conditional: false, id: 'sweep', label: tr.s('Sweep'), spends: 'sweepCharges' },
    { conditional: false, id: 'inscribe', label: tr.s('Inscribe'), spends: 'inscribeCharges' },
    { conditional: false, id:'meteor',label:tr.s('Meteor'),spends:'meteorCharges' },
    // A Curio's item (`curio-rules.ts`): hidden like every tool with no charges left.
    // 'Crucible' ran wider than its button into its neighbours (1024-1366 wide, 2026-10-19): the dock says what it does.
    { conditional: false, id: 'crucible', label: tr.s('Melt'), spends: 'crucibleCharges' },
    // One word, like every label on the dock: two would wrap the button taller than its neighbours.
    { conditional: false, id: 'storm_glass', label: tr.s('Storm'), spends: 'stormGlassCharges' },
    { conditional: false, id: 'still_bell', label: tr.s('Bell'), spends: 'stillBellCharges' },
    // The Miser's Purse on offer: pressed, it is taken up for the rest of the run.
    { conditional: false, id: 'misers_purse', label: tr.s('Purse'), spends: 'misersPurseOffers' },
    // The Zone (`zone-rules.ts`): offered while the combo is at Inferno or better, and while a Zone
    // is open (where it reads Resolve). Not a charge: the combo itself is what it spends.
    { conditional: true, id: 'ignite', label: tr.s('Ignite'), spends: null },
    // Cash in (`combo-cash-in-rules.ts`, `?combo2=1` only): banks the combo's pot and ends the combo.
    { conditional: true, id: 'cash_in', label: tr.s('Bank'), spends: null },
    // The Hold (`hold-rules.ts`): on the dock from floor 13; reads Release while held. Its meter is the chain.
    { conditional: true, id: 'hold', label: tr.s('Hold'), spends: null },
    // Carve (`carve-rules.ts`): on the dock from floor 25; it spends two links of the Hold's meter, not a charge.
    { conditional: true, id: 'carve', label: tr.s('Carve'), spends: null },
    // Reprise (`reprise-rules.ts`): on the dock from floor 41, once a floor.
    { conditional: true, id: 'reprise', label: tr.s('Reprise'), spends: null },
    // Only Practice and Wild runs carry flash charges, so the dock hides it elsewhere.
    { conditional: true, id: 'flash', label: tr.s('Flash'), spends: 'flashPairCharges' },
    { conditional: false, id: 'undo', label: tr.s('Undo'), spends: null },
    // The camera, not a power: brings a zoomed or panned board back to the screen. Always on the
    // dock and disabled while the board already fits, so a finger that pinched too far has a way
    // back that does not go through the pause menu.
    { conditional: false, id: 'fit', label: tr.s('Fit'), spends: null }
];

export const runShellToolIds = (): RunShellToolId[] => RUN_SHELL_TOOL_CATALOG.map((tool) => tool.id);

/** The charge fields some dock tool is responsible for spending. */
export const chargeFieldsWithATool = (): RunPowerChargeField[] => [
    ...new Set(RUN_SHELL_TOOL_CATALOG.flatMap((tool) => (tool.spends === null ? [] : [tool.spends])))
];
