import { useId, useState, type ReactElement } from 'react';
import type { RelicId } from '../../shared/contracts';
import { PLAYTEST_TEXT_MAX, type PlaytestFloorAnswer } from '../../shared/playtest-answers';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import OverlayModal from './OverlayModal';
import styles from './PlaytestQuestions.module.css';

interface PlaytestFloorQuestionProps {
    floor: number;
    /** The relics held, in the order the run holds them, with the names the run shows. */
    relics: readonly { id: RelicId; title: string }[];
    onContinue: (answer: PlaytestFloorAnswer) => void;
}

/**
 * R6 of the self-guided playtest (`playtest-answers.ts`): after a floor clear, before the stop, the doors or the next
 * floor. Every held relic is a plain choice, whether or not it fired, so nothing here tells the player which one did.
 */
const PlaytestFloorQuestion = ({ floor, relics, onContinue }: PlaytestFloorQuestionProps): ReactElement => {
    const [named, setNamed] = useState<RelicId[]>([]);
    const [none, setNone] = useState(false);
    const [said, setSaid] = useState('');
    const fieldId = useId();
    const toggle = (id: RelicId): void => {
        setNone(false);
        setNamed((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
    };
    return (
        <OverlayModal
            actions={[
                {
                    label: PLAYTEST_COPY.continue,
                    onClick: () => onContinue({ floor, named: none ? [] : relics.map((relic) => relic.id).filter((id) => named.includes(id)), none, said }),
                    variant: 'primary'
                },
                // "No answer" on purpose: nothing named, not "None", nothing said.
                { label: PLAYTEST_COPY.skip, onClick: () => onContinue({ floor, named: [], none: false, said: '' }), variant: 'secondary' }
            ]}
            filledPrimary
            testId="playtest-floor-question"
            title={PLAYTEST_COPY.floorTitle(floor)}
        >
            <div className={styles.form}>
                <p className={styles.eyebrow}>{PLAYTEST_COPY.questionEyebrow}</p>
                <p className={styles.question}>{PLAYTEST_COPY.floorQuestion}</p>
                <fieldset className={styles.choices}>
                    <legend>{PLAYTEST_COPY.floorRelicsLabel}</legend>
                    {relics.map((relic) => (
                        <label className={styles.choice} key={relic.id}>
                            <input
                                checked={!none && named.includes(relic.id)}
                                data-testid={`playtest-floor-relic-${relic.id}`}
                                onChange={() => toggle(relic.id)}
                                type="checkbox"
                            />
                            {relic.title}
                        </label>
                    ))}
                    <label className={styles.choice}>
                        <input
                            checked={none}
                            data-testid="playtest-floor-none"
                            onChange={() => {
                                setNone((value) => !value);
                                setNamed([]);
                            }}
                            type="checkbox"
                        />
                        {PLAYTEST_COPY.floorNone}
                    </label>
                </fieldset>
                <label className={styles.label} htmlFor={fieldId}>
                    {PLAYTEST_COPY.floorWhatLabel}
                    <input
                        className={styles.text}
                        data-testid="playtest-floor-text"
                        id={fieldId}
                        maxLength={PLAYTEST_TEXT_MAX}
                        onChange={(event) => setSaid(event.target.value)}
                        type="text"
                        value={said}
                    />
                </label>
            </div>
        </OverlayModal>
    );
};

export default PlaytestFloorQuestion;
