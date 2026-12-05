import { useEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { playtestRequestedInSearch } from '../../shared/playtest-answers';
import { FLASHING_NOTICE_COPY } from '../copy/flashingLightsCopy';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import { useAppStore } from '../store/useAppStore';
import { playtestModeOn } from '../store/playtestState';
import { fastDescentRequested } from '../testPace';
import { flashingNoticeDue, rememberFlashingNotice } from './FlashingLightsNotice';
import OverlayModal from './OverlayModal';
import PlaytestRunEndQuestions from './PlaytestRunEndQuestions';
import styles from './PlaytestQuestions.module.css';

interface PlaytestLayerProps {
    /** The save is loaded and the startup intro has gone: a dialog now is seen, not hidden under the intro. */
    ready: boolean;
}

/**
 * The self-guided playtest's app-wide part (ST-8, `playtest-answers.ts`): `?playtest=1` turns the mode on at boot and
 * says what will happen, once; a tag on the menu and in Settings shows while it is on; and the finished run's R8 and ST-8 questions show
 * here, over the menu or before the next run's board (App does not mount the board while they are up, so its memorize
 * clock has not started and nothing on it can be pressed).
 */
const PlaytestLayer = ({ ready }: PlaytestLayerProps): ReactElement | null => {
    const { tagView, modeOn, runEndAsk, welcomeDue, startPlaytest, dismissPlaytestWelcome, answerPlaytestRunEnd, newPlayer, settings, updateSettings } = useAppStore(
        useShallow((state) => ({
            // The tag shows on the menu and in Settings, where the playtest is started and its report copied. In a run it
            // sits beside the floor on the run bar (`RunShell`). The other screens keep a control or a heading in every
            // corner and along the top (the run setup's Back and Settings, the profile's title and Back), so the tag left
            // them rather than cover one (`playtest-self-guided.spec.ts`).
            tagView: state.view === 'menu' || state.view === 'settings',
            modeOn: playtestModeOn(state.saveData),
            runEndAsk: state.playtestRunEndAsk,
            welcomeDue: state.playtestWelcomeDue,
            startPlaytest: state.startPlaytest,
            dismissPlaytestWelcome: state.dismissPlaytestWelcome,
            answerPlaytestRunEnd: state.answerPlaytestRunEnd,
            newPlayer: !state.saveData.onboardingDismissed,
            settings: state.settings,
            updateSettings: state.updateSettings
        }))
    );
    // Read once per boot: the address the tester was sent.
    const [entry] = useState<'playtest' | 'normalBuild' | null>(() =>
        playtestRequestedInSearch(window.location.search) ? (fastDescentRequested() ? 'normalBuild' : 'playtest') : null
    );
    const [normalBuildSeen, setNormalBuildSeen] = useState(false);
    const entered = useRef(false);
    useEffect(() => {
        if (!ready || entered.current || entry !== 'playtest') return;
        entered.current = true;
        startPlaytest();
    }, [ready, entry, startPlaytest]);
    const notice = welcomeDue ? 'welcome' : entry === 'normalBuild' && !normalBuildSeen ? 'normalBuild' : null;

    // The menu's flashing-light note (`FlashingLightsNotice`) would follow the welcome as a second thing to close on
    // a first boot; the welcome says it instead, with the same switch, and closing it puts the note away.
    const flashingInWelcome = notice === 'welcome' && flashingNoticeDue(newPlayer, settings.reduceMotion);
    const closeWelcome = (): void => {
        if (flashingInWelcome) rememberFlashingNotice();
        dismissPlaytestWelcome();
    };

    if (!ready) return null;
    return createPortal(
        <>
            {modeOn && tagView ? (
                <span aria-label={PLAYTEST_COPY.tagAria} className={styles.tag} data-testid="playtest-tag" role="img" title={PLAYTEST_COPY.tagAria}>
                    {PLAYTEST_COPY.tag}
                </span>
            ) : null}
            {notice === 'welcome' ? (
                <OverlayModal
                    actions={[
                        { label: PLAYTEST_COPY.welcomeStart, onClick: closeWelcome, variant: 'primary' as const },
                        ...(flashingInWelcome
                            ? [
                                  {
                                      label: FLASHING_NOTICE_COPY.reduce,
                                      onClick: () => {
                                          void updateSettings({ ...settings, reduceMotion: true });
                                          closeWelcome();
                                      },
                                      variant: 'secondary' as const
                                  }
                              ]
                            : [])
                    ]}
                    // Start playing first, and focused: a tester mashing keys through the intro must not flip Reduce Motion.
                    focusPrimaryActionFirst
                    // Escape is swallowed, not obeyed: testers mash it through the startup intro, and one press closed
                    // this unread. Taking it here also keeps it from reaching the screen behind.
                    onEscape={() => undefined}
                    testId="playtest-welcome"
                    title={PLAYTEST_COPY.welcomeTitle}
                >
                    <div className={styles.lines}>
                        {/* A health word goes first, where the smallest phone shows it without a scroll. */}
                        {flashingInWelcome ? (
                            <p data-testid="playtest-welcome-flashing">
                                <strong>{FLASHING_NOTICE_COPY.title}</strong>
                                <br />
                                {FLASHING_NOTICE_COPY.body}
                            </p>
                        ) : null}
                        <p>{PLAYTEST_COPY.welcomeLead}</p>
                        <p>{PLAYTEST_COPY.welcomeAnswer}</p>
                        <p>{PLAYTEST_COPY.welcomePrivate}</p>
                        <p>{PLAYTEST_COPY.welcomeReport}</p>
                    </div>
                </OverlayModal>
            ) : null}
            {notice === 'normalBuild' ? (
                <OverlayModal
                    actions={[{ label: PLAYTEST_COPY.normalBuildOk, onClick: () => setNormalBuildSeen(true), variant: 'primary' }]}
                    onEscape={() => setNormalBuildSeen(true)}
                    subtitle={PLAYTEST_COPY.normalBuildBody}
                    testId="playtest-needs-normal-build"
                    title={PLAYTEST_COPY.normalBuildTitle}
                />
            ) : null}
            {runEndAsk && notice === null ? (
                <PlaytestRunEndQuestions
                    key={runEndAsk.endedAtMs}
                    // The store takes a half-rated relic as `{ fun | power: null }`; until its type says so, the cast narrows here.
                    onDone={answerPlaytestRunEnd}
                    relicIds={runEndAsk.relicIds}
                />
            ) : null}
        </>,
        document.body
    );
};

export default PlaytestLayer;
