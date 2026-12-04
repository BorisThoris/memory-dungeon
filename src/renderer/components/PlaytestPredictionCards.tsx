import { useEffect, useId, useState, type ReactElement } from 'react';
import type { RelicId, RunState } from '../../shared/contracts';
import { PLAYTEST_TEXT_MAX, relicsToPredict, type PlaytestPredictionPersisted } from '../../shared/playtest-answers';
import { isRelicId } from '../../shared/run-relic-rules';
import { storeOffer } from '../../shared/run-store-rules';
import { awakeningDefinition, relicAwakens } from '../../shared/snowball-relic-rules';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import OverlayModal from './OverlayModal';
import styles from './PlaytestQuestions.module.css';

interface ShelfRelic {
    id: RelicId;
    title: string;
    body: string;
}

/** The shelf's relics as the stop shows them: the row's title, and its body with the awakening mark (`StoreRelicCard`). */
export const shelfRelicsToPredict = (run: RunState, predictions: readonly PlaytestPredictionPersisted[]): ShelfRelic[] => {
    const rows = storeOffer(run).filter((row) => row.kind === 'relic' && isRelicId(row.id) && row.blocked !== 'owned');
    const ask = relicsToPredict(rows.map((row) => row.id as RelicId), predictions);
    return ask.flatMap((id) => {
        const row = rows.find((entry) => entry.id === id);
        if (!row) return [];
        return [{ id, title: row.title, body: `${row.body}${relicAwakens(run, id) ? ` ${awakeningDefinition(id).mark}` : ''}` }];
    });
};

interface PlaytestPredictionCardsProps {
    run: RunState;
    floor: number;
    predictions: readonly PlaytestPredictionPersisted[];
    onSave: (prediction: PlaytestPredictionPersisted) => void;
    /** Every card answered or skipped: the shelf opens. */
    onDone: () => void;
}

/**
 * R4 of the self-guided playtest (`playtest-answers.ts`): at a stop, before the shelf can be bought from, one card per
 * relic on it this profile has not predicted yet. The list is taken as the stop opens, so a reroll asks nothing more.
 */
const PlaytestPredictionCards = ({ run, floor, predictions, onSave, onDone }: PlaytestPredictionCardsProps): ReactElement | null => {
    const [relics] = useState(() => shelfRelicsToPredict(run, predictions));
    const [index, setIndex] = useState(0);
    const [said, setSaid] = useState('');
    const fieldId = useId();
    const relic = relics[index];
    useEffect(() => {
        if (!relic) onDone();
    }, [relic, onDone]);
    if (!relic) return null;
    const answer = (skipped: boolean): void => {
        onSave({ id: relic.id, said: skipped ? '' : said, floor, atMs: Date.now(), ...(skipped ? { skipped: true } : {}) });
        setSaid('');
        setIndex((value) => value + 1);
    };
    return (
        <OverlayModal
            actions={[
                { label: PLAYTEST_COPY.save, onClick: () => answer(false), variant: 'primary', disabled: said.trim() === '' },
                { label: PLAYTEST_COPY.skip, onClick: () => answer(true), variant: 'secondary' }
            ]}
            key={relic.id}
            testId="playtest-prediction"
            title={PLAYTEST_COPY.predictTitle}
        >
            <div className={styles.form}>
                <p className={styles.eyebrow}>
                    {PLAYTEST_COPY.questionEyebrow} · {PLAYTEST_COPY.predictCount(index + 1, relics.length)}
                </p>
                <article className={styles.relic} data-testid={`playtest-prediction-relic-${relic.id}`}>
                    <h4>{relic.title}</h4>
                    <p>{relic.body}</p>
                </article>
                <p className={styles.question}>{PLAYTEST_COPY.predictQuestion}</p>
                <label className={styles.label} htmlFor={fieldId}>
                    {PLAYTEST_COPY.predictLabel}
                    <textarea
                        className={styles.text}
                        data-testid="playtest-prediction-text"
                        id={fieldId}
                        maxLength={PLAYTEST_TEXT_MAX}
                        onChange={(event) => setSaid(event.target.value)}
                        rows={3}
                        value={said}
                    />
                </label>
            </div>
        </OverlayModal>
    );
};

export default PlaytestPredictionCards;
