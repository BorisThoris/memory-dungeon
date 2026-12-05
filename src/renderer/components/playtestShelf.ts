import type { RelicId, RunState } from '../../shared/contracts';
import { relicsToPredict, type PlaytestPredictionPersisted } from '../../shared/playtest-answers';
import { isRelicId } from '../../shared/run-relic-rules';
import { storeOffer } from '../../shared/run-store-rules';
import { awakeningDefinition, relicAwakens } from '../../shared/snowball-relic-rules';

export interface ShelfRelic {
    id: RelicId;
    title: string;
    body: string;
    /** What the shelf charges for it as the stop opens (`StoreRelicCard`'s price tag). */
    price: number;
}

/**
 * R4 of the self-guided playtest (`playtest-answers.ts`): the stop's relics to predict, as the shelf shows them (the
 * row's title, its price, and its body with the awakening mark, as `StoreRelicCard` draws it). A relic already held is
 * not asked. Nothing else of the row (rarity, synergy, what-if) goes on the card: R4 tests the body text alone.
 */
export const shelfRelicsToPredict = (run: RunState, predictions: readonly PlaytestPredictionPersisted[]): ShelfRelic[] => {
    const rows = storeOffer(run).filter((row) => row.kind === 'relic' && isRelicId(row.id) && row.blocked !== 'owned');
    return relicsToPredict(
        rows.map((row) => row.id as RelicId),
        predictions
    ).flatMap((id) => {
        const row = rows.find((entry) => entry.id === id);
        return row ? [{ id, title: row.title, price: row.price, body: `${row.body}${relicAwakens(run, id) ? ` ${awakeningDefinition(id).mark}` : ''}` }] : [];
    });
};
