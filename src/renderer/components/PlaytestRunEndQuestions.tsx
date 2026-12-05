import { useId, useState, type ReactElement } from 'react';
import type { RelicId } from '../../shared/contracts';
import { PLAYTEST_TEXT_MAX } from '../../shared/playtest-answers';
import { relicDefinition } from '../../shared/run-relic-rules';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import OverlayModal from './OverlayModal';
import styles from './PlaytestQuestions.module.css';

/** One relic's R8 ratings. A half the tester left unpicked is null, so a lone fun or power answer is still kept. */
export type PlaytestRunEndRating = { id: RelicId; fun: number | null; power: number | null };
export type PlaytestRunEndAnswers = { ratings: PlaytestRunEndRating[]; builtAround?: { id: RelicId | null; why: string } };

interface PlaytestRunEndQuestionsProps {
    relicIds: readonly RelicId[];
    /** The answers; `builtAround` is absent when the second page is skipped. */
    /** null: skipped with nothing given, which the report counts as a skip rather than an empty answer. */
    onDone: (answers: PlaytestRunEndAnswers | null) => void;
}

const SCALE = [1, 2, 3, 4, 5] as const;

const RatingScale = ({ question, value, onPick, testId }: { question: string; value: number | undefined; onPick: (value: number) => void; testId: string }): ReactElement => {
    const name = useId();
    return (
        <fieldset className={styles.scaleRow}>
            <legend>{question}</legend>
            <div className={styles.scale}>
                {SCALE.map((n) => (
                    <label key={n}>
                        <input
                            aria-label={PLAYTEST_COPY.ratingAria(question, n)}
                            checked={value === n}
                            data-testid={`${testId}-${n}`}
                            name={name}
                            onChange={() => onPick(n)}
                            type="radio"
                            value={n}
                        />
                        <span aria-hidden="true">{n}</span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
};

/**
 * R8 and the ST-8 question of the self-guided playtest (`playtest-answers.ts`), about the run just finished, shown only
 * after the player has already chosen Play again or the menu. Page one: fun and power, 1 to 5, per relic held. Page
 * two: the relic built around and why, the question that matters most. Skip on page one goes on to page two and keeps
 * any rating already picked; Skip on page two keeps the ratings and leaves that question unanswered.
 */
const PlaytestRunEndQuestions = ({ relicIds, onDone }: PlaytestRunEndQuestionsProps): ReactElement => {
    const [page, setPage] = useState<'ratings' | 'built'>('ratings');
    const [ratings, setRatings] = useState<Partial<Record<RelicId, { fun?: number; power?: number }>>>({});
    const [built, setBuilt] = useState<RelicId | ''>('');
    const [why, setWhy] = useState('');
    const selectId = useId();
    const whyId = useId();
    const titleOf = (id: RelicId): string => relicDefinition(id).title;
    const rated = (): PlaytestRunEndRating[] =>
        relicIds.flatMap((id) => {
            const row = ratings[id];
            return row && (row.fun !== undefined || row.power !== undefined) ? [{ id, fun: row.fun ?? null, power: row.power ?? null }] : [];
        });
    const pick = (id: RelicId, key: 'fun' | 'power', value: number): void =>
        setRatings((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));

    if (page === 'ratings') {
        return (
            <OverlayModal
                actions={[
                    { label: PLAYTEST_COPY.next, onClick: () => setPage('built'), variant: 'primary' },
                    { label: PLAYTEST_COPY.skip, onClick: () => setPage('built'), variant: 'secondary' }
                ]}
                subtitle={PLAYTEST_COPY.runEndRatingsLead}
                filledPrimary
                testId="playtest-run-end-ratings"
                title={PLAYTEST_COPY.runEndTitle}
            >
                <div className={styles.form}>
                    <p className={styles.eyebrow}>{PLAYTEST_COPY.questionEyebrow}</p>
                    {relicIds.map((id) => (
                        <section className={styles.rated} data-testid={`playtest-rate-${id}`} key={id}>
                            <h4>{titleOf(id)}</h4>
                            <RatingScale onPick={(value) => pick(id, 'fun', value)} question={PLAYTEST_COPY.funQuestion} testId={`playtest-fun-${id}`} value={ratings[id]?.fun} />
                            <RatingScale onPick={(value) => pick(id, 'power', value)} question={PLAYTEST_COPY.powerQuestion} testId={`playtest-power-${id}`} value={ratings[id]?.power} />
                        </section>
                    ))}
                </div>
            </OverlayModal>
        );
    }
    return (
        <OverlayModal
            actions={[
                { label: PLAYTEST_COPY.save, onClick: () => onDone({ ratings: rated(), builtAround: { id: built === '' ? null : built, why } }), variant: 'primary' },
                { label: PLAYTEST_COPY.skip, onClick: () => onDone(rated().length > 0 ? { ratings: rated() } : null), variant: 'secondary' }
            ]}
            filledPrimary
            testId="playtest-run-end-built"
            title={PLAYTEST_COPY.runEndTitle}
        >
            <div className={styles.form}>
                <p className={styles.eyebrow}>{PLAYTEST_COPY.questionEyebrow}</p>
                <p className={styles.question}>{PLAYTEST_COPY.builtQuestion}</p>
                <label className={styles.label} htmlFor={selectId}>
                    {PLAYTEST_COPY.builtRelicLabel}
                    <select
                        className={styles.select}
                        data-testid="playtest-built-relic"
                        id={selectId}
                        onChange={(event) => setBuilt(event.target.value as RelicId | '')}
                        value={built}
                    >
                        <option value="">{PLAYTEST_COPY.builtNone}</option>
                        {relicIds.map((id) => (
                            <option key={id} value={id}>
                                {titleOf(id)}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={styles.label} htmlFor={whyId}>
                    {PLAYTEST_COPY.builtWhyLabel}
                    <textarea
                        className={styles.text}
                        data-testid="playtest-built-why"
                        id={whyId}
                        maxLength={PLAYTEST_TEXT_MAX}
                        onChange={(event) => setWhy(event.target.value)}
                        rows={3}
                        value={why}
                    />
                </label>
            </div>
        </OverlayModal>
    );
};

export default PlaytestRunEndQuestions;
