import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { RunState } from '../../shared/contracts';
import { lastRelicTriggerSeq } from '../../shared/relic-trigger-log';
import {
    mergeRelicTriggerChips,
    relicTriggerFeedback,
    type RelicTriggerFeedbackItem
} from '../gameplay/relicTriggerFeedbackModel';
import { playRelicFireSfx } from '../audio/gameSfx';
import { publishItemEffects, relicTriggerItemEffect, type ItemEffect } from './itemEffects';
import styles from './RelicTriggerChips.module.css';

/**
 * **A relic firing, said where the player looks** (R5-R6, `relicTriggerFeedbackModel.ts`).
 *
 * Each new entry in `run.relicTriggers` shows once: a short chip under the HUD naming the relic and what
 * it did, sized by its beat, and a ring on the cards it acted on through the board's own item-effect
 * channel (`itemEffects.ts`). A run opened from a save shows nothing already in its log. Reduced motion
 * keeps the chip (it fades, nothing moves) and the board draws no ring, so the chip carries the beat.
 * The chip is visual and hidden from screen readers for now: saying a relic firing through the HUD's one
 * polite region (a second region doubled every announcement) is still to do.
 */
/** Matches the rail's narrow rule in `RelicTriggerChips.module.css`. */
const RELIC_CHIPS_NARROW_QUERY = '(max-width: 599px)';

export const RelicTriggerChips = ({
    run,
    reduceMotion,
    sfxGain = 0
}: {
    run: Pick<RunState, 'relicTriggers' | 'board' | 'runSeed'>;
    reduceMotion: boolean;
    /** The settings' effects gain: a batch of new triggers rings one chime (`playRelicFireSfx`). */
    sfxGain?: number;
}) => {
    // What has been read from the log, adjusted while rendering when the run changes (React's
    // "adjusting state when a prop changes"): on mount and for a different run, what is already in the
    // log counts as seen, so a restore replays nothing.
    const [read, setRead] = useState(() => ({ run, runSeed: run.runSeed, lastSeq: lastRelicTriggerSeq(run), fresh: [] as readonly RelicTriggerFeedbackItem[] }));
    const [chips, setChips] = useState<RelicTriggerFeedbackItem[]>([]);
    if (read.run !== run) {
        if (read.runSeed !== run.runSeed) {
            setRead({ run, runSeed: run.runSeed, lastSeq: lastRelicTriggerSeq(run), fresh: [] });
            setChips([]);
        } else {
            const { items, nextSeq } = relicTriggerFeedback(run, read.lastSeq);
            setRead({ run, runSeed: run.runSeed, lastSeq: nextSeq, fresh: items.length > 0 ? items : read.fresh });
            if (items.length > 0) setChips((current) => mergeRelicTriggerChips(current, items));
        }
    }

    // The ring on the cards: published once per batch of new triggers.
    const fresh = read.fresh;
    const freshRunSeed = read.runSeed;
    // The chime reads the gain through a ref, so a volume change does not ring the last batch again.
    const sfxGainRef = useRef(sfxGain);
    useLayoutEffect(() => {
        sfxGainRef.current = sfxGain;
    }, [sfxGain]);
    useEffect(() => {
        const effects = fresh.map((item) => relicTriggerItemEffect(item, freshRunSeed)).filter((effect): effect is ItemEffect => effect != null);
        publishItemEffects(effects);
        if (fresh.length === 0) return;
        const beat = fresh.some((item) => item.beat === 'big') ? 'big' : fresh.some((item) => item.beat === 'medium') ? 'medium' : 'small';
        playRelicFireSfx(sfxGainRef.current, beat);
    }, [fresh, freshRunSeed]);

    // Each chip leaves on its own clock.
    const timers = useRef(new Map<number, number>());
    useEffect(() => {
        const live = new Set(chips.map((chip) => chip.seq));
        for (const [seq, timer] of timers.current) {
            if (!live.has(seq)) {
                window.clearTimeout(timer);
                timers.current.delete(seq);
            }
        }
        for (const chip of chips) {
            if (timers.current.has(chip.seq)) continue;
            timers.current.set(
                chip.seq,
                window.setTimeout(() => {
                    timers.current.delete(chip.seq);
                    setChips((current) => current.filter((entry) => entry.seq !== chip.seq));
                }, chip.holdMs)
            );
        }
    }, [chips]);
    useEffect(() => {
        const pending = timers.current;
        return () => {
            for (const timer of pending.values()) window.clearTimeout(timer);
            pending.clear();
        };
    }, []);

    // Hang from the HUD's lower edge, wherever its layout put it (as the board crown does).
    const rail = useRef<HTMLDivElement | null>(null);
    useLayoutEffect(() => {
        const el = rail.current;
        if (!el || chips.length === 0) return;
        const hud =
            el.closest('[data-testid="run-shell"]')?.querySelector<HTMLElement>('[data-testid="game-hud"]') ??
            el.ownerDocument.querySelector<HTMLElement>('[data-testid="game-hud"]');
        const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect();
        if (!hud) return;
        // Under the HUD's left end, where the board leaves a margin; on a phone, one chip centred under it.
        const box = hud.getBoundingClientRect();
        const narrow = typeof window.matchMedia === 'function' && window.matchMedia(RELIC_CHIPS_NARROW_QUERY).matches;
        el.style.top = `${Math.max(0, Math.round(box.bottom - (parent?.top ?? 0) + 6))}px`;
        el.style.left = `${Math.round((narrow ? box.left + box.width / 2 : box.left + 12) - (parent?.left ?? 0))}px`;
    }, [chips.length]);

    if (chips.length === 0) return null;
    return (
        <div ref={rail} aria-hidden="true" className={styles.rail} data-testid="relic-trigger-chips" data-reduce-motion={reduceMotion ? 'true' : undefined}>
            {chips.map((chip) => (
                <div
                    key={chip.seq}
                    className={styles.chip}
                    data-beat={chip.beat}
                    data-effect={chip.effect}
                    data-relic-id={chip.relicId}
                    data-testid="relic-trigger-chip"
                    style={{ '--relic-chip-ms': `${chip.holdMs}ms` } as CSSProperties}
                >
                    <span className={styles.title}>{chip.relicTitle}</span>
                    <span className={styles.label}>{chip.label}</span>
                    {chip.badge ? <span className={styles.badge}>{chip.badge}</span> : null}
                </div>
            ))}
        </div>
    );
};
