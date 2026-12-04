import { useEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { playtestRequestedInSearch } from '../../shared/playtest-answers';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import { useAppStore } from '../store/useAppStore';
import { playtestModeOn } from '../store/playtestState';
import { fastDescentRequested } from '../testPace';
import OverlayModal from './OverlayModal';
import PlaytestRunEndQuestions from './PlaytestRunEndQuestions';
import styles from './PlaytestQuestions.module.css';

interface PlaytestLayerProps {
    /** The save is loaded and the startup intro has gone: a dialog now is seen, not hidden under the intro. */
    ready: boolean;
}

/**
 * The self-guided playtest's app-wide part (ST-8, `playtest-answers.ts`): `?playtest=1` turns the mode on at boot and
 * says what will happen, once; a corner tag shows while it is on; and the finished run's R8 and ST-8 questions show
 * here, over the menu or before the next run's board (App does not mount the board while they are up, so its memorize
 * clock has not started and nothing on it can be pressed).
 */
const PlaytestLayer = ({ ready }: PlaytestLayerProps): ReactElement | null => {
    const { modeOn, runEndAsk, startPlaytest, answerPlaytestRunEnd } = useAppStore(
        useShallow((state) => ({
            modeOn: playtestModeOn(state.saveData),
            runEndAsk: state.playtestRunEndAsk,
            startPlaytest: state.startPlaytest,
            answerPlaytestRunEnd: state.answerPlaytestRunEnd
        }))
    );
    const [notice, setNotice] = useState<'welcome' | 'normalBuild' | null>(null);
    const entered = useRef(false);
    useEffect(() => {
        if (!ready || entered.current) return;
        entered.current = true;
        if (!playtestRequestedInSearch(window.location.search)) return;
        if (fastDescentRequested()) {
            setNotice('normalBuild');
            return;
        }
        if (startPlaytest()) setNotice('welcome');
    }, [ready, startPlaytest]);

    if (!ready) return null;
    return createPortal(
        <>
            {modeOn ? (
                <span aria-label={PLAYTEST_COPY.tagAria} className={styles.tag} data-testid="playtest-tag" role="img" title={PLAYTEST_COPY.tagAria}>
                    {PLAYTEST_COPY.tag}
                </span>
            ) : null}
            {notice === 'welcome' ? (
                <OverlayModal
                    actions={[{ label: PLAYTEST_COPY.welcomeStart, onClick: () => setNotice(null), variant: 'primary' }]}
                    onEscape={() => setNotice(null)}
                    testId="playtest-welcome"
                    title={PLAYTEST_COPY.welcomeTitle}
                >
                    <div className={styles.lines}>
                        <p>{PLAYTEST_COPY.welcomeLead}</p>
                        <p>{PLAYTEST_COPY.welcomeAnswer}</p>
                        <p>{PLAYTEST_COPY.welcomePrivate}</p>
                        <p>{PLAYTEST_COPY.welcomeReport}</p>
                    </div>
                </OverlayModal>
            ) : null}
            {notice === 'normalBuild' ? (
                <OverlayModal
                    actions={[{ label: PLAYTEST_COPY.normalBuildOk, onClick: () => setNotice(null), variant: 'primary' }]}
                    onEscape={() => setNotice(null)}
                    subtitle={PLAYTEST_COPY.normalBuildBody}
                    testId="playtest-needs-normal-build"
                    title={PLAYTEST_COPY.normalBuildTitle}
                />
            ) : null}
            {runEndAsk && notice === null ? (
                <PlaytestRunEndQuestions key={runEndAsk.endedAtMs} onDone={answerPlaytestRunEnd} relicIds={runEndAsk.relicIds} />
            ) : null}
        </>,
        document.body
    );
};

export default PlaytestLayer;
