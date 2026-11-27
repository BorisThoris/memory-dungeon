import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { RunState } from '../../shared/contracts';
import { lastRelicTriggerSeq } from '../../shared/relic-trigger-log';
import {
    mergeRelicTriggerChips,
    relicTriggerFeedback,
    type RelicTriggerFeedbackItem
} from '../gameplay/relicTriggerFeedbackModel';
import { publishItemEffects, relicTriggerItemEffect, type ItemEffect } from './itemEffects';
import styles from './RelicTriggerChips.module.css';

/**
 * **A relic firing, said where the player looks** (R5-R6, `relicTriggerFeedbackModel.ts`).
 *
 * Each new entry in `run.relicTriggers` shows once: a short chip under the HUD naming the relic and what
 * it did, sized by its beat, and a ring on the cards it acted on through the board's own item-effect
 * channel (`itemEffects.ts`). A run opened from a save shows nothing already in its log. Reduced motion
 * keeps the chip (it fades, nothing moves) and the board draws no ring, so the chip carries the beat.
 * The HUD's polite region already says what a turn did; the chip is visual and hidden from screen readers.
 */
export const RelicTriggerChips = ({
    run,
    reduceMotion
}: {
    run: Pick<RunState, 'relicTriggers' | 'board' | 'runSeed'>;
    reduceMotion: boolean;
}) => {
    const lastSeq = useRef<number | null>(null);
    const runKey = useRef(run.runSeed);
    const [chips, setChips] = useState<RelicTriggerFeedbackItem[]>([]);

    useEffect(() => {
        if (lastSeq.current === null || runKey.current !== run.runSeed) {
            // On mount, and when a different run arrives: what is already in the log was seen.
            lastSeq.current = lastRelicTriggerSeq(run);
            runKey.current = run.runSeed;
            setChips([]);
            return;
        }
        const { items, nextSeq } = relicTriggerFeedback(run, lastSeq.current);
        lastSeq.current = nextSeq;
        if (items.length === 0) return;
        setChips((current) => mergeRelicTriggerChips(current, items));
        const effects = items.map((item) => relicTriggerItemEffect(item, run.runSeed)).filter((effect): effect is ItemEffect => effect != null);
        publishItemEffects(effects);
    }, [run]);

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
        const hud = el.closest('[data-testid="run-shell"]')?.querySelector<HTMLElement>('[data-testid="game-hud"]');
        const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect();
        if (!hud) return;
        el.style.top = `${Math.max(0, Math.round(hud.getBoundingClientRect().bottom - (parent?.top ?? 0) + 6))}px`;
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
