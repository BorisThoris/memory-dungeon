import { useEffect, useRef, useState } from 'react';
import { desktopClient } from '../desktop-client';
import { useGamepadConnected } from '../hooks/useGamepadNavigation';
import { fetchGlobalRecord, submitGlobalRecord, type GlobalRecord, type GlobalRecordEvidence } from '../records/globalRecord';
import { reject } from '../records/playerNames.mjs';
import OverlayModal from './OverlayModal';
import styles from './GlobalRecord.module.css';
import { GLOBAL_RECORD_COPY as COPY, STEAM_LEADERBOARD_COPY as STEAM } from '../copy/screenCopy';
import type { SteamLeaderboardId, SteamLeaderboardView } from '../../shared/contracts';
import { isDemoBuild } from '../../shared/content-lock-state';

const Crown = () => <svg className={styles.crown} viewBox="0 0 40 30" fill="none" aria-hidden="true">
    <path d="m5 9 7 5 8-10 8 10 7-5-4 15H9L5 9Z M10 28h20" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="m20 13 3 4-3 4-3-4 3-4Z" fill="currentColor" />
</svg>;

/**
 * The Steam build's board (SR-B5): `undefined` while main is asked, `null` outside Steam (the
 * browser's one global record shows instead), else the board's world and friends rows.
 */
const useSteamBoard = (boardId: SteamLeaderboardId): SteamLeaderboardView | null | undefined => {
    const [view, setView] = useState<SteamLeaderboardView | null | undefined>();
    useEffect(() => {
        let alive = true;
        const settle = (next: SteamLeaderboardView | null): void => { if (alive) setView(next); };
        try {
            const asked = desktopClient.getLeaderboard?.(boardId);
            if (asked) void asked.then(settle, () => settle(null));
            else settle(null);
        } catch { settle(null); }
        return () => { alive = false; };
    }, [boardId]);
    return view;
};

const SteamBoardBadge = ({ view, onChallenge }: { view: SteamLeaderboardView; onChallenge: () => void }) => {
    const [tab, setTab] = useState<'world' | 'friends'>('world');
    const rows = view[tab];
    return <section className={styles.badge} aria-label={STEAM.label} data-testid="steam-leaderboard">
        <div className={styles.rank}><Crown /><h2>{STEAM.rank}</h2></div>
        <div className={styles.tabs} role="group" aria-label={STEAM.tabs}>
            {(['world', 'friends'] as const).map(id => <button key={id} type="button" className={styles.tab} aria-pressed={tab === id}
                onClick={() => { setTab(id); }}>{STEAM[id]}</button>)}
        </div>
        {rows.length === 0
            ? <p className={styles.empty}>{STEAM.empty}</p>
            : <ol className={styles.board}>
                {rows.map(row => <li key={`${row.rank}:${row.name}:${row.isPlayer}`} className={row.isPlayer ? styles.boardSelf : undefined}>
                    <span className={styles.boardRank} aria-label={STEAM.rankOf(row.rank.toLocaleString())}>{row.rank.toLocaleString()}</span>
                    <span className={styles.boardName} translate="no">{row.isPlayer ? STEAM.you : row.name || STEAM.unnamed}</span>
                    <span className={styles.boardScore}>{row.score.toLocaleString()}</span>
                </li>)}
            </ol>}
        <p className={styles.challengeHint}>{rows.length === 0 ? STEAM.emptyHint : STEAM.hint}</p>
        <button className={styles.challenge} type="button" onClick={onChallenge}>{COPY.challenge}<span aria-hidden="true">↗</span></button>
    </section>;
};

/** The records badge on the menu: Steam's boards on the Steam build, the one global record anywhere else. */
export const GlobalRecordBadge = ({ onChallenge }: { onChallenge: () => void }) => {
    const steam = useSteamBoard('bestScore');
    // The demo keeps no records (`content-lock.ts`): its runs are not the game's, on Steam or on the web's one record.
    if (isDemoBuild()) return null;
    if (steam) return <SteamBoardBadge view={steam} onChallenge={onChallenge} />;
    return <WorldRecordBadge onChallenge={onChallenge} waiting={steam === undefined} />;
};

/** The browser's single global record (the Cloudflare worker). `waiting`: still finding out whether this is Steam. */
const WorldRecordBadge = ({ onChallenge, waiting }: { onChallenge: () => void; waiting: boolean }) => {
    const [record, setRecord] = useState<GlobalRecord | null | undefined>();
    const [offline, setOffline] = useState(false);
    useEffect(() => {
        if (waiting) return;
        let alive = true;
        void fetchGlobalRecord().then(({ record: row }) => { if (alive) setRecord(row); }, () => { if (alive) setOffline(true); });
        return () => { alive = false; };
    }, [waiting]);
    return <section className={styles.badge} aria-label={COPY.label}>
        <div className={styles.rank}>
            <Crown />
            <h2>{COPY.rank}</h2>
        </div>
        <div className={styles.champion} aria-live="polite">
            <p className={record ? styles.holder : styles.empty} translate={record ? 'no' : undefined}>{record?.name ?? (offline ? COPY.offline : record === null ? COPY.first : COPY.loading)}</p>
            {record && <p className={styles.recordScore}><strong>{record.score.toLocaleString()}</strong><span>{COPY.points}</span></p>}
        </div>
        <p className={styles.challengeHint}>{record ? COPY.challengeHint : offline ? COPY.offlineHint : record === null ? COPY.firstHint : COPY.loadingHint}</p>
        <button className={styles.challenge} type="button" onClick={onChallenge}>{COPY.challenge}<span aria-hidden="true">↗</span></button>
    </section>;
};

/** A focus and the click that caused it arrive together; one keyboard request covers both. */
const KEYBOARD_REQUEST_DEBOUNCE_MS = 400;

/**
 * Steam's floating keyboard for the name field (SR-C3). A Deck or a pad player has no keyboard to
 * type a name with; Steam can lay one over the game, placed clear of the field. Asked on focus and
 * again on a click, since a keyboard the player dismissed does not come back on focus alone. Main
 * decides whether it is wanted (a Deck, or a pad plugged in); in a browser this resolves false.
 */
const useGamepadKeyboard = (): ((field: HTMLInputElement) => void) => {
    const padConnected = useGamepadConnected();
    const lastRequestAt = useRef(0);
    return (field) => {
        const now = Date.now();
        if (now - lastRequestAt.current < KEYBOARD_REQUEST_DEBOUNCE_MS) return;
        lastRequestAt.current = now;
        const rect = field.getBoundingClientRect();
        const scale = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
        try {
            void desktopClient.showGamepadKeyboard?.({
                x: Math.round(rect.left * scale),
                y: Math.round(rect.top * scale),
                width: Math.round(rect.width * scale),
                height: Math.round(rect.height * scale),
                padConnected
            })?.catch?.(() => {});
        } catch {
            /* No keyboard is no worse than before: the field still takes typing. */
        }
    };
};

const onSteam = async (): Promise<boolean> => {
    try { return (await desktopClient.isSteamConnected?.()) === true; } catch { return false; }
};

export const GlobalRecordResult = ({ score, resultKey, eligible: eligibleRun = true, evidence }: { score: number; resultKey: string; eligible?: boolean; evidence?: GlobalRecordEvidence }) => {
    // A demo run never claims the web's one record (`content-lock.ts`): it played the demo's thinner content.
    const eligible = eligibleRun && !isDemoBuild();
    const [open, setOpen] = useState(false);
    const [record, setRecord] = useState<GlobalRecord | null>(null);
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [outcome, setOutcome] = useState<'saved' | 'beaten' | null>(null);
    const openGamepadKeyboard = useGamepadKeyboard();
    useEffect(() => {
        let alive = true;
        setOpen(false);setOutcome(null);setError('');setName('');
        if (eligible && Number.isSafeInteger(score) && score > 0) {
            // On Steam the run has already gone to the Steam boards (SR-B5): no name to claim, no browser record.
            void onSteam().then(steam => steam ? null : fetchGlobalRecord()).then(response => {
                if (!response) return;
                const row = response.record;
                if (!alive) return;
                setRecord(row);
                if (score > (row?.score ?? 0)) setOpen(true);
            }, () => { /* An offline record check never blocks the results screen. */ });
        }
        return () => { alive = false; };
    }, [score, resultKey, eligible]);
    const dismiss = (): void => { setOpen(false); };
    const submit = async (): Promise<void> => {
        if (busy || outcome) return;
        const why = reject(name);
        if (why) { setError(why);return; }
        setBusy(true);setError('');
        try {
            const response = await submitGlobalRecord(name, score, evidence);
            setRecord(response.record);setOutcome(response.accepted ? 'saved' : 'beaten');
        } catch (cause) { setError(cause instanceof Error ? cause.message : COPY.failed); }
        finally { setBusy(false); }
    };
    if (!open) return null;
    return <OverlayModal title={outcome === 'saved' ? COPY.savedTitle : outcome === 'beaten' ? COPY.beatenTitle : COPY.title}
        subtitle={outcome === 'saved' ? COPY.savedSubtitle : outcome === 'beaten' ? COPY.beatenSubtitle : COPY.subtitle}
        onEscape={dismiss} testId="global-record-dialog" actions={outcome ? [{ label: COPY.continue, onClick: dismiss }] : [
            { label: busy ? COPY.saving : COPY.claim, onClick: () => { void submit(); }, variant: 'primary', disabled: busy },
            { label: COPY.skip, onClick: dismiss }
        ]}>
        <form className={styles.form} onSubmit={event => { event.preventDefault();void submit(); }}>
            <p className={styles.score}>{score.toLocaleString()}</p>
            {record && <p className={`${styles.notice} ${styles.previous}`}>{(outcome ? COPY.current : COPY.previous)(record.name, record.score.toLocaleString())}</p>}
            {!outcome && <><label className={styles.label} htmlFor="global-record-name">{COPY.name}</label>
                <input id="global-record-name" className={styles.input} autoComplete="nickname" maxLength={16} value={name}
                    aria-describedby="global-record-name-help" aria-invalid={Boolean(error)} disabled={busy}
                    onChange={event => { setName(event.target.value);setError(''); }}
                    onFocus={event => { openGamepadKeyboard(event.currentTarget); }}
                    onClick={event => { openGamepadKeyboard(event.currentTarget); }} />
                <p id="global-record-name-help" className={`${styles.notice} ${styles.help}`}>{COPY.help}</p></>}
            {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
    </OverlayModal>;
};
