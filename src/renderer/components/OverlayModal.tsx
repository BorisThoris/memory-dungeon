import { useEffect, useId, useRef, type ReactNode } from 'react';
import { acquireToolbarRovingPause } from '../a11y/toolbarRoving';
import { acquireOverlayModalBodyState } from '../a11y/overlayModalBodyState';
import { getOverlayDecisionPolicyRow } from '../../shared/overlay-decision-policy';
import { targetAllowsEscapeToLeave } from '../hooks/useEscapeLeaves';
import { useFocusableScrollRegion } from '../hooks/useFocusableScrollRegion';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { MetaFrame, OverlayActionDock, ScreenTitle } from '../ui';
import type { OverlayActionPlacement } from '../ui';
import styles from './OverlayModal.module.css';

export interface ModalAction {
    label: string;
    onClick: () => void;
    variant?: 'primary' | 'secondary' | 'danger';
    disabled?: boolean;
}

type OverlayModalActionPlacement = OverlayActionPlacement | 'auto';

/** META-009: pause=blue-neutral, floor=gold+success well — only when `ornamentalHeaderPlate`. */
type OverlayModalHeaderPlateTone = 'neutral' | 'success' | 'pause' | 'danger';

/** How long a dialog held by `Presence` takes to leave; matches `ovr-scrim-exit` / `ovr-plate-exit`. */
export const OVERLAY_MODAL_EXIT_MS = 160;

interface OverlayModalProps {
    title: string;
    /** A line under the title; a node so a prompt can carry controller glyphs (SR-C2). */
    subtitle?: ReactNode;
    children?: ReactNode;
    actions: ModalAction[];
    /** Optional stable hook for e2e (applied to the dialog surface). */
    testId?: string;
    /** The body has its own controls (a store's buy buttons), but the dialog should still open on its primary action. */
    focusPrimaryActionFirst?: boolean;
    /**
     * OVR-002: forged-gold header band using {@link MetaFrame} (META-003). Static only — pairs with global
     * `data-reduce-motion` (drops cornice glow, no motion hooks here). OVR-003: dialog surface enter animation is
     * CSS-only under `[data-reduce-motion='false']` (see MOTION_AND_STATE_SPEC).
     */
    ornamentalHeaderPlate?: boolean;
    /**
     * DS-010: with `ornamentalHeaderPlate`, use a flat title band (no MetaFrame cornice) for routine summaries
     * (e.g. floor cleared). Pause keeps the forged header unless this is set.
     */
    quietHeaderPlate?: boolean;
    /** When `ornamentalHeaderPlate` is set: chrome wash + MetaFrame glow (see {@link OverlayModalHeaderPlateTone}). */
    headerPlateTone?: OverlayModalHeaderPlateTone;
    /** Hybrid parity: compact decisions use a rail; body-heavy overlays use a bottom dock. */
    actionPlacement?: OverlayModalActionPlacement;
    /** Optional keyboard back path for overlays with an existing safe cancel/resume action. */
    onEscape?: () => void;
    /**
     * `margin` (the default): the surface of "The Margin" — ink, one hairline of gold, the title
     * in display type and the actions as outlined words — so a dialog reads as a page of the
     * same book as the shell it opens over. `default` is the older plated surface, kept for
     * anything not yet redrawn.
     */
    surface?: 'default' | 'margin';
    /**
     * `clear`: the room behind the dialog stays readable - a light blur and a thin scrim - for a
     * dialog that is a place as much as a sheet (the store, whose room is the merchant's vault).
     */
    scrim?: 'default' | 'clear';
    /**
     * A wider page for dialogs that carry a table or a form (the run setup sheet, the shortcut
     * list) rather than a sentence and a choice. Margin surface only.
     */
    wide?: boolean;
    /**
     * Margin surface: the primary action, while enabled, is a filled gold button rather than an outlined word, so a
     * dialog whose secondary is a plain "Skip" never reads as if Skip were the way on. Disabled, it stays faint.
     */
    filledPrimary?: boolean;
}

const modalKindFor = (actions: readonly ModalAction[], hasChildren: boolean): 'alert' | 'decision' | 'sheet' => {
    if (actions.length === 0) {
        return 'sheet';
    }
    if (actions.length <= 1 && !hasChildren) {
        return 'alert';
    }
    return 'decision';
};

const headerPlateToneClass = (tone: OverlayModalHeaderPlateTone): string => {
    if (tone === 'success') {
        return styles.headerPlateFrameSuccess;
    }

    if (tone === 'pause') {
        return styles.headerPlateFramePause;
    }

    if (tone === 'danger') {
        return styles.headerPlateFrameDanger;
    }

    return '';
};

const quietHeaderToneClass = (tone: OverlayModalHeaderPlateTone): string => {
    if (tone === 'success') {
        return styles.headerQuietToneSuccess;
    }
    if (tone === 'pause') {
        return styles.headerQuietTonePause;
    }
    if (tone === 'danger') {
        return styles.headerQuietToneDanger;
    }
    return styles.headerQuietToneNeutral;
};

const overlayToneClass = (tone: OverlayModalHeaderPlateTone): string => {
    if (tone === 'success') {
        return styles.modalToneSuccess;
    }

    if (tone === 'pause') {
        return styles.modalTonePause;
    }

    if (tone === 'danger') {
        return styles.modalToneDanger;
    }

    return styles.modalToneNeutral;
};

const resolveActionPlacement = (
    requested: OverlayModalActionPlacement,
    actions: readonly ModalAction[],
    hasChildren: boolean
): OverlayActionPlacement => {
    if (requested !== 'auto') {
        return requested;
    }
    if (actions.length === 0) {
        return 'dock';
    }
    return hasChildren ? 'dock' : 'rail';
};

const OverlayModal = ({
    title,
    subtitle,
    children,
    actions,
    testId,
    ornamentalHeaderPlate = false,
    quietHeaderPlate = false,
    headerPlateTone = 'neutral',
    actionPlacement = 'auto',
    onEscape,
    surface = 'margin',
    scrim = 'default',
    wide = false,
    focusPrimaryActionFirst = false,
    filledPrimary = false
}: OverlayModalProps) => {
    const modalRef = useRef<HTMLElement | null>(null);
    const titleId = useId();
    const subtitleId = useId();
    const bodyId = useId();
    const bodyScrollRegionRef = useFocusableScrollRegion(titleId);
    const describedBy = [subtitle ? subtitleId : null, children ? bodyId : null].filter(Boolean).join(' ') || undefined;
    const modalKind = modalKindFor(actions, Boolean(children));
    const decisionPolicy = getOverlayDecisionPolicyRow(modalKind);
    const resolvedActionPlacement = resolveActionPlacement(actionPlacement, actions, Boolean(children));

    useModalFocusTrap({
        containerRef: modalRef,
        onActivate: acquireToolbarRovingPause,
        onDocumentKeyDown: (event) => {
            if (
                onEscape &&
                event.key === 'Escape' &&
                !event.defaultPrevented &&
                !event.repeat &&
                !event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                targetAllowsEscapeToLeave(event.target)
            ) {
                event.preventDefault();
                onEscape();
                return true;
            }

            return false;
        }
    });

    useEffect(() => {
        return acquireOverlayModalBodyState();
    }, []);

    return (
        <div
            className={`${styles.backdrop} ${overlayToneClass(headerPlateTone)} ${surface === 'margin' ? styles.backdropMargin : ''}`.trim()}
            data-scrim={scrim}
            onWheel={(event) => {
                if (event.target === event.currentTarget) {
                    event.preventDefault();
                }
            }}
        >
            <section
                aria-describedby={describedBy}
                aria-labelledby={titleId}
                aria-modal="true"
                className={`${styles.modal} ${overlayToneClass(headerPlateTone)} ${
                    actions.length === 0 ? styles.modalNoActions : ''
                } ${surface === 'margin' ? styles.modalMargin : ''} ${
                    surface === 'margin' && wide ? styles.modalMarginWide : ''
                }`.trim()}
                data-surface={surface}
                data-filled-primary={filledPrimary ? 'true' : undefined}
                data-tone={headerPlateTone}
                data-action-placement={resolvedActionPlacement}
                data-modal-kind={modalKind}
                data-overlay-size={modalKind}
                data-keyboard-contract={decisionPolicy.keyboardPath}
                data-stack-contract={decisionPolicy.backBehavior}
                data-one-hand-placement={decisionPolicy.oneHandPlacement}
                data-testid={testId}
                ref={modalRef}
                role="dialog"
                tabIndex={-1}
            >
                <div className={styles.mainColumn}>
                    {/* The Margin has no plates: the title is display type over one hairline,
                        whatever tone the caller asked for. The quiet-header hook stays so the
                        floor-clear checks still find their heading. */}
                    {surface === 'margin' ? (
                        <div
                            className={styles.marginHead}
                            data-testid={ornamentalHeaderPlate && quietHeaderPlate ? 'overlay-modal-quiet-header' : undefined}
                        >
                            <ScreenTitle as="h3" className={styles.title} id={titleId} role="modal">
                                {title}
                            </ScreenTitle>
                        </div>
                    ) : ornamentalHeaderPlate && quietHeaderPlate ? (
                        <div
                            className={`${styles.headerQuietBand} ${quietHeaderToneClass(headerPlateTone)}`.trim()}
                            data-testid="overlay-modal-quiet-header"
                        >
                            <ScreenTitle as="h3" className={styles.title} id={titleId} role="modal">
                                {title}
                            </ScreenTitle>
                        </div>
                    ) : ornamentalHeaderPlate ? (
                        <MetaFrame
                            className={`${styles.headerPlateFrame} ${headerPlateToneClass(headerPlateTone)}`.trim()}
                        >
                            <div className={styles.headerPlateWell}>
                                <ScreenTitle as="h3" className={styles.title} id={titleId} role="modal">
                                    {title}
                                </ScreenTitle>
                            </div>
                        </MetaFrame>
                    ) : (
                        <ScreenTitle as="h3" className={styles.title} id={titleId} role="modal">
                            {title}
                        </ScreenTitle>
                    )}
                    {subtitle && (
                        <p className={styles.subtitle} id={subtitleId}>
                            {subtitle}
                        </p>
                    )}
                    {children && (
                        <div className={styles.body} data-testid="overlay-modal-body" id={bodyId} ref={bodyScrollRegionRef}>
                            {children}
                        </div>
                    )}
                </div>

                {actions.length > 0 ? (
                    <OverlayActionDock
                        actionClassName={styles.modalAction}
                        actions={actions}
                        className={styles.actions}
                        placement={resolvedActionPlacement}
                        focusPrimaryFirst={focusPrimaryActionFirst}
                        testId="overlay-modal-actions"
                    />
                ) : null}
            </section>
        </div>
    );
};

export default OverlayModal;
