import { plural, tr } from '../../shared/i18n';

/** ST-7, the stop's look (`StoreVault.tsx`): the price tag, the build rail, the synergy and what-if lines, and Escape's question. */
export const STORE_LOOK_COPY = {
    /** The one verb on a shelf relic's button; the price is on its tag. */
    buy: tr.s('Buy'),
    sell: tr.s('Sell'),
    reroll: tr.s('Reroll'),
    setAside: tr.s('Set aside'),
    /** The price tag on an offer. */
    priceTag: (price: number): string => tr`${price} gold`,
    /** The build rail: the relics held, one slot each. */
    railTitle: tr.s('Your build'),
    railEmptySlot: tr.s('Empty slot'),
    railSlots: (held: number, slots: number): string => tr`${held} of ${slots} slots`,
    /** The synergy line on an offer that works with a held relic (`RELIC_WORKS_WITH`, rules 113). */
    synergy: (relic: string): string => tr`With your ${relic}`,
    /** What-if lines (`storeWhatIf.ts`), read from what the floor just cleared recorded. */
    whatIfCrown: (streak: number, factor: string): string =>
        plural(streak, { one: 'Your {0} clean floor in a row: every match would score ×{1} from now.', other: 'Your {0} clean floors in a row: every match would score ×{1} from now.' }, factor),
    whatIfSecondWind: tr.s('Last floor this would have made one miss free.'),
    whatIfMendThread: tr.s('Last floor this would have put a spent miss back in the bank.'),
    /** Escape on a stop with gold unspent and a relic affordable asks first. */
    leaveTitle: tr.s('Leave the camp?'),
    leaveBody: (gold: number, relic: string): string => tr`You still hold ${gold} gold, and ${relic} is within reach.`,
    leaveConfirm: tr.s('Leave anyway'),
    leaveStay: tr.s('Keep shopping')
} as const;
