import { useEffect, useRef, useState } from 'react';
import { desktopClient } from '../desktop-client';
import { useGamepadConnected } from '../hooks/useGamepadNavigation';
import { fetchGlobalRecord, submitGlobalRecord, type GlobalRecord, type GlobalRecordEvidence } from '../records/globalRecord';
import { reject } from '../records/playerNames.mjs';
import OverlayModal from './OverlayModal';
import styles from './GlobalRecord.module.css';
import { GLOBAL_RECORD_COPY as COPY } from '../copy/screenCopy';

export const GlobalRecordBadge = ({ onChallenge }: { onChallenge: () => void }) => {
    const [record, setRecord] = useState<GlobalRecord | null | undefined>();
    const [offline, setOffline] = useState(false);
    useEffect(() => {
        let alive = true;
        void fetchGlobalRecord().then(({ record: row }) => { if (alive) setRecord(row); }, () => { if (alive) setOffline(true); });
        return () => { alive = false; };
    }, []);
    return <section className={styles.badge} aria-label={COPY.label}>
        <div className={styles.rank}>
            <svg className={styles.crown} viewBox="0 0 40 30" fill="none" aria-hidden="true">
                <path d="m5 9 7 5 8-10 8 10 7-5-4 15H9L5 9Z M10 28h20" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                <path d="m20 13 3 4-3 4-3-4 3-4Z" fill="currentColor" />
            </svg>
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

export const GlobalRecordResult = ({ score, resultKey, eligible = true, evidence }: { score: number; resultKey: string; eligible?: boolean; evidence?: GlobalRecordEvidence }) => {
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
            void fetchGlobalRecord().then(({ record: row }) => {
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
