import { useEffect, useState } from 'react';
import type { SteamDailyBoardView } from '../../shared/contracts';
import { isDemoBuild } from '../../shared/content-lock-state';
import { desktopClient } from '../desktop-client';
import { trialCopyFor } from '../copy/trialsCopy';
import { STEAM_LEADERBOARD_COPY as STEAM } from '../copy/screenCopy';
import { dailyBoardDisplay, readDailyBoard, type DailyBoardTab } from '../records/dailyBoard';
import styles from './DailyBoard.module.css';

/**
 * Today's descent's board (`daily-seed.ts`): the day's top five on Steam, the player's friends on it, and
 * the player's own place. `undefined` while main is asked, `null` outside Steam, where one quiet line says
 * the board is on Steam. Entry II of Choose Your Path shows it, and the results screen of a counted day,
 * which reads it again (`refreshKey`) once Steam has taken the upload.
 */
const useDailyBoard = (dateKey: string, rulesVersion: number, refreshKey: string): SteamDailyBoardView | null | undefined => {
    const [view, setView] = useState<SteamDailyBoardView | null | undefined>();
    useEffect(() => {
        let alive = true;
        void readDailyBoard(desktopClient, dateKey, rulesVersion, isDemoBuild()).then((next) => {
            if (alive) setView(next);
        });
        return () => {
            alive = false;
        };
    }, [dateKey, rulesVersion, refreshKey]);
    return view;
};

export const DailyBoard = ({
    className,
    dateKey,
    refreshKey = '',
    rulesVersion,
    testId = 'daily-board'
}: {
    className?: string;
    dateKey: string;
    refreshKey?: string;
    rulesVersion: number;
    testId?: string;
}) => {
    const view = useDailyBoard(dateKey, rulesVersion, refreshKey);
    // The day's board or the week's (`daily-seed.ts`): one board, its words by the key.
    const DAILY_SEED_COPY = trialCopyFor(dateKey);
    const [tab, setTab] = useState<DailyBoardTab>('world');
    // The demo keeps no boards and reads none (`content-lock.ts`).
    if (isDemoBuild()) return null;
    const rootClass = `${styles.board} ${className ?? ''}`.trim();
    if (view === undefined) {
        return <p className={`${rootClass} ${styles.quiet}`} data-state="loading" data-testid={testId}>{DAILY_SEED_COPY.boardLoading()}</p>;
    }
    if (view === null) {
        return <p className={`${rootClass} ${styles.quiet}`} data-state="off-steam" data-testid={testId}>{DAILY_SEED_COPY.boardOffSteam()}</p>;
    }
    const shown = dailyBoardDisplay(view, tab);
    const anyRows = view.world.length > 0 || view.friends.length > 0;
    return (
        <section aria-label={DAILY_SEED_COPY.boardLabel()} className={rootClass} data-state={anyRows ? 'board' : 'empty'} data-testid={testId}>
            <div className={styles.head}>
                <h3 className={styles.title}>{DAILY_SEED_COPY.boardLabel()}</h3>
                <div className={styles.tabs} role="group" aria-label={STEAM.tabs}>
                    {(['world', 'friends'] as const).map((id) => (
                        <button
                            aria-pressed={tab === id}
                            className={styles.tab}
                            data-testid={id === 'world' ? 'daily-board-tab-world' : 'daily-board-tab-friends'}
                            key={id}
                            onClick={() => {
                                setTab(id);
                            }}
                            type="button"
                        >
                            {STEAM[id]}
                        </button>
                    ))}
                </div>
            </div>
            {shown.place ? (
                <p className={styles.place} data-standing={shown.standing ?? undefined} data-testid="daily-board-place">
                    <span>{shown.place}</span>
                    {/* Today's or this week's place still moves until the period closes (UTC); a past one is final. */}
                    {shown.standingLine ? (
                        <span className={styles.standing} data-testid="daily-board-standing">{shown.standingLine}</span>
                    ) : null}
                </p>
            ) : null}
            {shown.empty ? (
                <p className={styles.empty}>{shown.empty}</p>
            ) : (
                <ol className={styles.rows} data-testid="daily-board-rows">
                    {[...shown.lines, ...(shown.own ? [shown.own] : [])].map((line, index) => (
                        <li
                            className={`${line.isPlayer ? styles.self : ''} ${shown.own && index === shown.lines.length ? styles.below : ''}`.trim() || undefined}
                            key={line.key}
                        >
                            <span aria-label={line.rankLabel} className={styles.rank}>{line.rank}</span>
                            <span className={styles.name} translate="no">{line.name}</span>
                            <span className={styles.score}>{line.score}</span>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
};

export default DailyBoard;
