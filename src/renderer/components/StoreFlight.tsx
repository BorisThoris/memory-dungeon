import { useLayoutEffect, useRef, type ReactElement, type RefObject } from 'react';
import type { RelicId } from '../../shared/contracts';
import type { RelicRarity } from '../../shared/stop-choice-rules';
import { useLatestRef } from '../hooks/useLatestRef';
import StoreRelicArt from './StoreRelicArt';
import styles from './StoreLook.module.css';

export interface StoreFlightPlan {
    id: RelicId;
    rarity: RelicRarity | undefined;
    /** The offer's frame, measured before the purchase took the row off the shelf. */
    from: DOMRect;
}

export const STORE_FLIGHT_MS = 650;

/**
 * **The physical purchase** (ST-7): a copy of the bought relic's frame flies from where its offer stood into its slot
 * on the build rail, arcing up and shrinking to the slot's size. Only a look: the purchase is already in the run,
 * the slot already holds the relic, and nothing waits on the flight. `StoreVault` does not mount it under reduced
 * motion; where the Web Animations API is missing it ends at once.
 */
const StoreFlight = ({ plan, rootRef, onDone }: { plan: StoreFlightPlan; rootRef: RefObject<HTMLElement | null>; onDone: () => void }): ReactElement => {
    const flyer = useRef<HTMLDivElement | null>(null);
    const done = useLatestRef(onDone);

    useLayoutEffect(() => {
        const node = flyer.current;
        const target = rootRef.current?.querySelector(`[data-rail-art="${plan.id}"]`)?.getBoundingClientRect();
        if (!node || !target || typeof node.animate !== 'function') {
            done.current();
            return;
        }
        const { from } = plan;
        const scale = from.width > 0 ? target.width / from.width : 1;
        const dx = target.left - from.left;
        const dy = target.top - from.top;
        const lift = Math.min(120, Math.abs(dy) * 0.35 + 40);
        const animation = node.animate(
            [
                { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
                { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(${(1 + scale) / 2 + 0.12}) rotate(-8deg)`, opacity: 1, offset: 0.55 },
                { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(0deg)`, opacity: 0.9 }
            ],
            { duration: STORE_FLIGHT_MS, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'forwards' }
        );
        animation.onfinish = () => done.current();
        animation.oncancel = () => done.current();
        return () => {
            // A second purchase replaces this flight: cancelling it must not end the new one.
            animation.onfinish = null;
            animation.oncancel = null;
            animation.cancel();
        };
    }, [done, plan, rootRef]);

    return (
        <div aria-hidden="true" className={styles.flight} data-testid="store-flight" ref={flyer}
            style={{ left: plan.from.left, top: plan.from.top, width: plan.from.width, height: plan.from.height }}>
            <StoreRelicArt id={plan.id} rarity={plan.rarity} />
        </div>
    );
};

export default StoreFlight;
