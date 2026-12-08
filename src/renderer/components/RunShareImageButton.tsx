import { useCallback, useEffect, useRef, useState } from 'react';
import type { RunState } from '../../shared/contracts';
import { runShareImageCopy } from '../copy/runShareImageCopy';
import { saveRunShareImage } from '../share/saveRunShareImage';
import { UiButton } from '../ui';

/**
 * "Save image" on the results screen, beside "Copy result": the run as a 1200x630 card
 * (`share/runShareCardModel.ts`, drawn by `share/runShareCardCanvas.ts`), saved through a dialog in
 * the desktop build and downloaded (and copied, where the browser can) on the web.
 *
 * Unlike the share line it is offered for every run: a test-pace run's card wears its TEST tag and
 * says it has no seed, rather than the button going grey.
 */

type ButtonState = 'idle' | 'working' | 'saved' | 'copied' | 'failed';

/** How long the outcome stands before the button offers the action again (as `useCopyToClipboard`). */
const CONFIRMATION_MS = 2400;

const labelFor = (state: ButtonState): string =>
    state === 'working'
        ? runShareImageCopy.working
        : state === 'saved'
          ? runShareImageCopy.saved
          : state === 'copied'
            ? runShareImageCopy.savedAndCopied
            : state === 'failed'
              ? runShareImageCopy.failed
              : runShareImageCopy.label;

export const RunShareImageButton = ({ run, onPress }: { run: RunState; onPress?: () => void }) => {
    const [state, setState] = useState<ButtonState>('idle');
    const timerRef = useRef<number | null>(null);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        };
    }, []);

    const save = useCallback(async (): Promise<void> => {
        onPress?.();
        setState('working');
        const outcome = await saveRunShareImage(run);
        if (!mounted.current) return;
        // A dismissed dialog is the player changing their mind, not a failure to report.
        const next: ButtonState =
            outcome.result === 'cancelled' ? 'idle' : outcome.result === 'failed' ? 'failed' : outcome.copied ? 'copied' : 'saved';
        setState(next);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        if (next !== 'idle') timerRef.current = window.setTimeout(() => setState('idle'), CONFIRMATION_MS);
    }, [onPress, run]);

    return (
        <UiButton
            fullWidth
            aria-label={runShareImageCopy.ariaLabel}
            data-share-image-state={state}
            data-testid="game-over-save-image"
            disabled={state === 'working'}
            onClick={() => void save()}
            size="lg"
            variant="secondary"
        >
            {labelFor(state)}
        </UiButton>
    );
};
