import type { StoreOfferRow } from '../../shared/run-store-rules';

/**
 * ST-7: Escape asks before leaving a stop while gold is unspent and a shelf relic is affordable. The relic it names is
 * the first such offer on the shelf; null when nothing on the relic shelf can be bought, and Escape leaves at once.
 * The Descend button never asks: it is the player's plain choice to go on.
 */
export const leaveNeedsAsking = (offer: readonly StoreOfferRow[]): StoreOfferRow | null =>
    offer.find((row) => row.kind === 'relic' && row.blocked === null) ?? null;
