import { COMPONENT_PROSE } from '../copy/componentProse';
import { pixelBoardDpr } from '../pixel/pixelArtMode';
import { PixelPalettePass } from '../pixel/PixelPalettePass';
import { PixelPowderLayer } from '../pixel/PixelPowderLayer';
import { useAppStore } from '../store/useAppStore';
import { startsWithCopyPrefix, tr } from '../../shared/i18n';
import { boardDealKey } from '../../shared/board-layers-rules';
import { boardFitFrame, boardGridWorldSize } from './tileBoardResponsiveLayout';
import { colossusFitLift, colossusReservedRows } from './colossusStoneLayout';
import { Canvas } from '@react-three/fiber';
import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FocusEvent
} from 'react';
import { flushSync } from 'react-dom';
import type { ComboHeatThemeId } from '../../shared/combo-heat-rules';
import type { BoardScreenSpaceAA, BoardState, GraphicsQualityPreset, RunStatus } from '../../shared/contracts';
import { getChainTargetFeedback } from '../../shared/chain-targets';
import { getChainTier } from '../../shared/chain-tier-rules';
import { getClumpRead } from '../../shared/clump-read-rules';
import type { ElementRunFields } from '../../shared/element-resonance-rules';

/** The pointer has to rest on a tile this long before the clump read follows it. */
const HOVER_CLUMP_READ_DELAY_MS = 160;
const EMPTY_CLUMP_READ: ReadonlySet<string> = new Set();
import { getRenderPixelRatio, resolveAdaptiveBoardRenderQuality } from '../../shared/graphicsQuality';
import { getFindableRewardText } from '../../shared/findables';
import { getTileTraitInteractionPreviewLines } from '../../shared/tile-trait-rules';
import { BOARD_ROUTE_COACHING } from '../copy/boardRouteCoaching';
import { PASS_AND_PLAY_COPY } from '../copy/passAndPlay';
import {
    getSelectedTraitFollowupTileIds,
    getTraitOpportunitySummary,
    getTraitOpportunityTileIds
} from '../../shared/trait-opportunities';
import { getChainMilestonePreview } from '../copy/chainMomentum';
import {
    getChainOpportunityBeatSignal,
    type ChainOpportunityBeatSignal
} from '../copy/chainOpportunityBeat';
import {
    buildTraitInteractionLaneMap,
    getTraitInteractionLaneAction,
    TRAIT_INTERACTION_LANE_LABELS,
    traitInteractionLaneActionMapAttr,
    traitInteractionLaneMapAttr,
    type TraitInteractionLaneId
} from '../copy/traitInteractionLaneMap';
import { isNarrowShortLandscapeForMenuStack, VIEWPORT_MOBILE_MAX } from '../breakpoints';
import { useCoarsePointer } from '../hooks/useCoarsePointer';
import { useViewportSize } from '../hooks/useViewportSize';
import { usePlatformTiltField } from '../platformTilt/usePlatformTiltField';
import styles from './TileBoard.module.css';
import { playChainOpportunityBeatSfx, playShuffleSfx, resumeAudioContext } from '../audio/gameSfx';
import TileBoardScene, { type TileBoardSceneHandle, type TileHoverTiltState } from './TileBoardScene';
import { applyShaderErrorChecks } from './shaderErrorChecks';
import { getResolvingSelectionState } from './tileResolvingSelection';
import { DUNGEON_BOARD_STAGE_LAYER_POLICY, DUNGEON_BOARD_STAGE_PERFORMANCE_BUDGET } from './tileBoardStageLayers';
import {
    isBoardViewportAtRest,
    getCameraFitMargin,
    carryBoardViewportForward,
    clampBoardViewport,
    createPinchBoardGestureSnapshot,
    createFittedBoardViewport,
    getGestureCentroid,
    getBoardFitZoom,
    resolveDraggedBoardViewport,
    resolvePinchBoardViewport,
    resolveWheelBoardViewport,
    safelyReleasePointerCapture,
    safelySetPointerCapture,
    screenPointToWorld,
    type TileBoardGesturePoint,
    type TileBoardPinchGestureSnapshot,
    type TileBoardViewportMetrics,
    type TileBoardViewportState
} from './tileBoardViewport';
import {
    mousePressWasATap,
    twoFingerContactIsACameraGesture,
    type TileBoardGesturePointPair
} from './tileBoardGestureCommit';
import { getTileColumnSpacing, TILE_SPACING } from './tileShatter';
import { computeBoardEntranceMotionBudgetMs, computeShuffleMotionBudgetMs } from './shuffleFlipAnimation';
import { boardWebglPerfSampleRecordReactCommit, boardWebglPerfSampleVerboseEnabled } from '../dev/boardWebglPerfSample';
import { preloadTileTextureImages } from './tileTextures';
import {
    DNG065_BOARD_APPLICATION_LABEL,
    DNG065_DUNGEON_COMFORT_FOCUS_ORDER,
    DNG065_MOBILE_BOARD_PRIORITY,
    REG103_BOARD_TOUCH_ACTION,
    REG105_DATA_DAIS,
    REG105_DATA_STAGEVIEW
} from '../gameplay/regPhase4PlayContract';
import {
    getBoardChainAccessibilitySummary,
    getFocusedTileLiveLabel,
    getPickableTileIds,
    moveFocusInGrid
} from './tileBoardDomAccessibility';
import {
    CARD_FEEDBACK_BEAT_TIER_CONTRACT,
    CARD_FEEDBACK_CADENCE_CONTRACT,
    CARD_FEEDBACK_ROUTE_GLYPH_CONTRACT,
    getDevE2ePairPositionsJson,
    getTraitLaneFeedbackBeatCount
} from './tileBoardDomTelemetry';
import { buildTileBoardDomSurfaceModel } from './tileBoardDomSurfaceModel';
import { getTraitRouteReadabilityBeatCount } from './tileBoardReadability';
import { TileBoardErrorBoundary } from './tileBoardWebglBoundary';
import { canUseWebGL } from './tileBoardWebglSupport';
import { PRESTAGE_VEIL_EXIT_MS, TileBoardPrestageOverlay } from './TileBoardPrestageOverlay';
import { getTileBoardCanvasContextConfig } from './tileBoardCanvasContext';
import { waitForBoardWarmup } from './nextFloorWarmupState';
import { useTileBoardWebglContextRecovery } from './useTileBoardWebglContextRecovery';
import { isAutomationSeamOpen } from '../../shared/automation-seam';

/** Minimum time the pre-board “gather / release” motif stays visible while GPU warm-up runs in parallel. */
const BOARD_PRESTAGE_DWELL_MS = 360;
/**
 * How far ahead of the reveal the deal-in is armed. The veil came off in the same commit that armed
 * it, and the WebGL scene took the new deadline a few frames later: the board showed at rest for
 * about 160ms, then every card jumped out and dealt in (recorded 2026-10-16). Armed this far ahead,
 * the scene is holding the deal's first pose under the veil when it lifts. It is taken out of
 * BOARD_PRESTAGE_DWELL_MS, not added to it: the floor change is no longer than it was.
 */
const BOARD_ENTRANCE_REVEAL_LEAD_MS = 150;

/** Decorative deck cards in the prestaging overlay (must match `--prestage-cards` in CSS math). */
const PRESTAGE_CARD_COUNT = 8;

type BoardOpportunityHeat = 'cashout' | 'normal' | 'prime' | 'surge';
type BoardOpportunityCompassRow = {
    action: string;
    detail: string;
    id: 'chain' | 'pickup' | 'recovery' | 'tool' | 'trait';
    impactCue: string;
    label: string;
    tone: string;
    value: string;
};
type BoardOpportunityLaneId = 'cash' | 'build' | 'pickup' | 'recover' | 'tool' | 'trait';
type BoardOpportunityLaneMapEntry = {
    action: 'Cash now' | 'Prime build' | 'Claim pickup' | 'Recover' | 'Study traits' | 'Use tool';
    id: BoardOpportunityLaneId;
    label: 'Cash' | 'Build' | 'Pickup' | 'Perk' | 'Recover' | 'Tool' | 'Trait';
    count: number;
    cue: string;
};
type BoardFeedbackScreenCue = 'burst' | 'guard' | 'pulse' | 'snap' | 'tick';

const getBoardOpportunityHeat = (impactCue: string): BoardOpportunityHeat => {
    const normalizedCue = impactCue.toLowerCase();
    if (normalizedCue.includes('cashout') || normalizedCue.includes('super stack')) {
        return 'cashout';
    }
    if (normalizedCue.includes('surge')) {
        return 'surge';
    }
    if (
        normalizedCue.includes('prime') ||
        normalizedCue.includes('follow-up')
    ) {
        return 'prime';
    }
    return 'normal';
};

const getBoardOpportunityBeatCount = (row: BoardOpportunityCompassRow): 2 | 3 | 4 | 5 => {
    const heat = getBoardOpportunityHeat(row.impactCue);
    if (heat === 'cashout') {
        return 5;
    }
    if (heat === 'surge') {
        return 4;
    }
    if (heat === 'prime') {
        return 3;
    }
    return 2;
};

const BOARD_OPPORTUNITY_LANE_ORDER: BoardOpportunityLaneId[] = ['cash', 'build', 'trait', 'pickup', 'recover', 'tool'];

const BOARD_OPPORTUNITY_LANE_LABELS: Record<BoardOpportunityLaneId, BoardOpportunityLaneMapEntry['label']> = {
    build: 'Build',
    cash: 'Cash',
    pickup: 'Pickup',
    recover: 'Recover',
    trait: 'Trait',
    tool: 'Tool'
};

const BOARD_OPPORTUNITY_LANE_ACTIONS: Record<BoardOpportunityLaneId, BoardOpportunityLaneMapEntry['action']> = {
    build: 'Prime build',
    cash: 'Cash now',
    pickup: 'Claim pickup',
    recover: 'Recover',
    trait: 'Study traits',
    tool: 'Use tool'
};

const boardOpportunityLaneId = (row: BoardOpportunityCompassRow): BoardOpportunityLaneId => {
    if (row.id === 'recovery') {
        return 'recover';
    }
    if (row.id === 'pickup') {
        return 'pickup';
    }
    if (row.id === 'tool') {
        return 'tool';
    }
    if (row.id === 'trait') {
        return 'trait';
    }
    const cue = row.impactCue.toLowerCase();
    if (cue.includes('prime') || cue.includes('follow-up')) {
        return 'build';
    }
    return cue.includes('cashout') || cue.includes('super stack') ? 'cash' : 'build';
};

const boardOpportunityLaneMap = (rows: readonly BoardOpportunityCompassRow[]): BoardOpportunityLaneMapEntry[] => {
    const laneState = new Map<BoardOpportunityLaneId, { count: number; cue: string }>();
    rows.forEach((row) => {
        const laneId = boardOpportunityLaneId(row);
        const state = laneState.get(laneId);
        if (state) {
            state.count += 1;
            return;
        }
        laneState.set(laneId, { count: 1, cue: row.impactCue });
    });

    return BOARD_OPPORTUNITY_LANE_ORDER.flatMap((id) => {
        const state = laneState.get(id);
        return state
            ? [
                  {
                      action: BOARD_OPPORTUNITY_LANE_ACTIONS[id],
                      id,
                      label: BOARD_OPPORTUNITY_LANE_LABELS[id],
                      count: state.count,
                      cue: state.cue
                  }
              ]
            : [];
    });
};

const boardOpportunityLaneMapAttr = (laneMap: readonly BoardOpportunityLaneMapEntry[]): string =>
    laneMap.length > 0 ? laneMap.map((lane) => `${lane.id}:${lane.count}`).join('>') : 'none';

const boardOpportunityLaneActionMapAttr = (laneMap: readonly BoardOpportunityLaneMapEntry[]): string =>
    laneMap.length > 0 ? laneMap.map((lane) => `${lane.id}:${lane.action}:${lane.count}`).join('>') : 'none';











const boardOpportunityAudioCue = (
    row: BoardOpportunityCompassRow
): 'opportunity-cashout' | 'opportunity-prime' | 'opportunity-recover' | 'opportunity-tool' => {
    if (row.id === 'recovery') {
        return 'opportunity-recover';
    }
    if (row.id === 'tool') {
        return 'opportunity-tool';
    }
    return getBoardOpportunityHeat(row.impactCue) === 'cashout' ? 'opportunity-cashout' : 'opportunity-prime';
};

const boardOpportunityScreenCue = (row: BoardOpportunityCompassRow): BoardFeedbackScreenCue => {
    if (row.id === 'recovery') {
        return 'guard';
    }
    const heat = getBoardOpportunityHeat(row.impactCue);
    if (heat === 'cashout') {
        return 'burst';
    }
    if (heat === 'surge' || heat === 'prime') {
        return 'pulse';
    }
    return 'tick';
};

const boardPayoffStackCrescendoAudioCue = (tier: string): 'cashout-pop' | 'prime-pop' | 'stack-burst' => {
    if (tier === 'stack') {
        return 'stack-burst';
    }
    if (tier === 'cashout') {
        return 'cashout-pop';
    }
    return 'prime-pop';
};

/** Fired on the board crown when the game screen moves it, so the fit measures it again. */
export const BOARD_CROWN_PLACED_EVENT = 'board-crown-placed';

export type TileBoardClientRect = {
    bottom: number;
    height: number;
    left: number;
    right: number;
    top: number;
    width: number;
};

export type TileBoardHandle = {
    getTileClientRectAtGrid: (row: number, col: number) => TileBoardClientRect | null;
    getTileClientRectById: (tileId: string) => TileBoardClientRect | null;
    runShuffleAnimation: (applyShuffle: () => void) => void;
};

interface TileBoardProps {
    board: BoardState;
    /**
     * Whether the game screen hangs its crown over the board (a verb arriving, a match rule, an
     * omen, the Colossus...). The fit measures the crown again whenever this changes.
     */
    crownShown?: boolean;
    /**
     * The seat the device has just passed to, or null when it has not. Drawn over the board because
     * the person it is addressed to is not the person who was looking at the HUD.
     */
    handoffSeatLabel?: string | null;
    debugPeekActive: boolean;
    interactive: boolean;
    mobileCameraMode: boolean;
    pinnedTileIds?: string[];
    previewActive: boolean;
    reduceMotion: boolean;
    /** When `auto`, follows the legacy motion preference; `smaa` currently falls back to native AA. */
    boardScreenSpaceAA?: BoardScreenSpaceAA;
    graphicsQuality?: GraphicsQualityPreset;
    boardBloomEnabled?: boolean;
    viewportResetToken: number;
    frameStyle?: CSSProperties;
    /** Hidden tiles to dim when focus-assist is on (2D fallback and WebGL scene). */
    dimmedTileIds?: ReadonlySet<string>;
    /** REG-026: optional guided first-run target ids; keyboard focus/picking starts with these tiles. */
    guidedTargetTileIds?: readonly string[];
    /** Trait-route setup ids from the HUD model; marks swap-created route cards before the swap tool is armed. */
    traitRouteTargetTileIds?: readonly string[];
    /** Exact setup action for the currently highlighted trait route, if one exists. */
    traitRouteHintText?: string | null;
    /**
     * The chain meter's fill, 0 at rest to 1 at Fever. The card backs burn with it
     * (`tileBoardCardHeat`), so a streak is felt on the thing the player is looking at.
     */
    cardHeat?: number;
    /** The run's combo (it carries across floors until a miss); the board's effects scale with it. */
    combo?: number;
    /** The run's temper (`comboHeatThemeForSeed`). */
    comboTheme?: ComboHeatThemeId;
    /** Current run chain state, used to preview the payoff of a highlighted chain move. */
    chainContext?: {
        currentStreak: number;
        /** Streak plus the pairs this chain's breaks took: what the ladder actually reads. */
        momentum: number;
        /** Sticky toffee sticks the clump diagonally, so the aim guide has to know the resident. */
        floorCurioId: string | null;
        /** On a realm floor the pop is the reaction's: the streak in hand and the stacks decide it. */
        elements?: Partial<ElementRunFields>;
    };
    recoveryContext?: {
        action: string;
        detail: string;
        impactCue: string;
        value: string;
        tone: 'recover' | 'risk';
    } | null;
    peekRevealedTileIds?: string[];
    allowGambitThirdFlip?: boolean;
    /** Cards a Zone lets stand face up at once (`zone-rules.ts`); 0 outside one. */
    zoneFlipCapacity?: number;
    wideRecallInPlay?: boolean;
    silhouetteDuringPlay?: boolean;
    nBackAnchorPairKey?: string | null;
    nBackMutatorActive?: boolean;
    /** Memorize-phase marker for the cursed pair objective (non-color-only ring). */
    cursedPairKey?: string | null;
    /** `shifting_spotlight`: current ward pair (lower match score if matched now). */
    wardPairKey?: string | null;
    /** `shifting_spotlight`: current bounty pair (bonus if matched now). */
    bountyPairKey?: string | null;
    runStatus?: RunStatus;
    /**
     * When false, hides early-tutorial **pair marker** chrome (face-down tiles: DOM inset ring + WebGL back-face badge).
     */
    showTutorialPairMarkers?: boolean;
    /** Guided first-run target tiles that should remain visually emphasized while prompts teach by doing. */
    onboardingTargetTileIds?: readonly string[];
    /** Distance-to-pair badge on flipped tiles (Manhattan grid steps). */
    pairProximityHintsEnabled?: boolean;
    /** Mark seen cards (`seenCards.ts`): face-down cards that wear the seen mark; empty while the assist is off. */
    seenMarkTileIds?: readonly string[];
    onTileSelect: (tileId: string) => void;
    /** `shifting_spotlight` — show ward/bounty corner markers on face-down tiles. */
    shiftingSpotlightActive?: boolean;
    /** Board power affordances: destroy pair armed and valid run + board state. */
    peekPowerVisualActive?: boolean;
    peekEligibleTileIds?: ReadonlySet<string>;
    tileSwapPowerVisualActive?: boolean;
    tileSwapEligibleTileIds?: ReadonlySet<string>;
    tileSwapFirstTileId?: string | null;
    pinModeBoardHintActive?: boolean;
    /** Effective SFX gain (0–1) for shuffle whoosh; from settings in GameScreen. */
    shuffleSfxGain?: number;
    /** Sticky fingers: board slot that cannot start the next pair (from `RunState.stickyBlockIndex`). */
    stickyBlockedTileId?: string | null;
    /** Fired once the board has finished prestage/deal-in and is stable enough to begin memorize timing. */
    onMemorizeBoardReady?: (boardKey: string) => void;
    /** Whether the board sits in its fitted frame (no zoom, no pan); the dock's Fit tool listens. */
    onViewportRestChange?: (atRest: boolean) => void;
}

interface StageWorldViewport {
    height: number;
    width: number;
}

interface MouseDragSnapshot {
    dragActive: boolean;
    /** When the button went down, so a fast click that slid a little still reads as a click. */
    pressedAtMs: number;
    pickOnRelease: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    startWorldX: number;
    startWorldY: number;
}

const MOUSE_PAN_DRAG_THRESHOLD_PX = 8;
const EMPTY_TILE_IDS: ReadonlySet<string> = new Set();
const EMPTY_SEEN_MARK_TILE_IDS: readonly string[] = [];
const BOARD_MARKER_READABILITY_CONTRACT =
    tr.s('hidden selected matched disabled findable trait chain-ready chain-surge chain-reward-hot chain-setup trait-combo trait-combo-surge trait-payoff-stack trait-route-target selected-followup');
const BOARD_MARKER_SHAPE_CONTRACT = tr.s('linked-route combo-surge payoff-bar payoff-stack swap-target-crossbar followup-target');
const BOARD_MARKER_ACTION_CUE_CONTRACT = tr.s('bank-lane build-lane cash-now follow-up route-setup');
const BOARD_MARKER_ACTION_PRIORITY_CONTRACT = tr.s('cash-now follow-up build-lane route-setup bank-lane');
/*
 * Gen 213: this read 'shard guard tool risk block recall score' and was cast to the lane id type
 * to make it compile. Gen 202 cut the shard, guard and risk lanes; `TraitInteractionLaneId` and
 * `CARD_FEEDBACK_TRAIT_LANE_ORDER` have carried the four survivors ever since, and the board went
 * on publishing a seven-lane taxonomy in a contract attribute and admitting all seven to the set
 * that decides whether a lane gets a label. The set is the reason this matters rather than only
 * being untidy: membership was the test for "this is a real lane", so it answered yes for three
 * ids whose label lookup returns undefined. The order is the lane order, not a second list.
 */
const CARD_TRAIT_LANE_ORDER: readonly TraitInteractionLaneId[] = ['tool', 'block', 'recall', 'score'];
const BOARD_MARKER_TRAIT_LANE_CONTRACT = CARD_TRAIT_LANE_ORDER.join(' ');
const CARD_TRAIT_LANE_ORDER_SET = new Set<TraitInteractionLaneId>(CARD_TRAIT_LANE_ORDER);
const BOARD_MARKER_BEAT_TIER_CONTRACT = CARD_FEEDBACK_BEAT_TIER_CONTRACT;
const BOARD_MARKER_CADENCE_CONTRACT = CARD_FEEDBACK_CADENCE_CONTRACT;
const BOARD_MARKER_ROUTE_GLYPH_CONTRACT = CARD_FEEDBACK_ROUTE_GLYPH_CONTRACT;

const PRELOAD_READY_TIMEOUT_MS = 320;

const CARD_ACTION_PRIORITY_LABELS: Record<string, string> = {
    'bank-lane': tr.s('Bank lane'),
    'build-lane': tr.s('Route prime'),
    'cash-now': tr.s('Cash now'),
    'follow-up': tr.s('Follow-up'),
    'route-setup': tr.s('Route prime')
};
const CARD_ACTION_SHOT_LABELS: Record<string, string> = {
    'bank-lane': tr.s('Bank'),
    'build-lane': tr.s('Build'),
    'cash-now': tr.s('Cash'),
    'follow-up': tr.s('Tap'),
    'route-setup': tr.s('Set')
};
const CARD_ACTION_SHOT_DETAILS: Record<string, string> = {
    'bank-lane': tr.s('Reward lane'),
    'build-lane': tr.s('Route lane'),
    'cash-now': tr.s('Cashout lane'),
    'follow-up': tr.s('Next tap'),
    'route-setup': tr.s('Setup lane')
};
const CARD_FEEDBACK_BEAT_PRIORITY = ['cashout', 'surge', 'follow-up', 'route', 'setup'] as const;
const CARD_FEEDBACK_BEAT_LABELS: Record<(typeof CARD_FEEDBACK_BEAT_PRIORITY)[number], string> = {
    cashout: tr.s('Cashout'),
    'follow-up': tr.s('Follow-up'),
    route: tr.s('Route'),
    setup: tr.s('Prime'),
    surge: tr.s('Surge')
};
const CARD_FEEDBACK_BEAT_ACTIONS: Record<(typeof CARD_FEEDBACK_BEAT_PRIORITY)[number], string> = {
    cashout: tr.s('hit now'),
    'follow-up': tr.s('tap next'),
    route: tr.s('build chain'),
    setup: tr.s('set route'),
    surge: tr.s('chain routes')
};
const CARD_FEEDBACK_CADENCE_PRIORITY = ['cashout', 'surge', 'follow-up', 'route', 'prime'] as const;
const CARD_FEEDBACK_CADENCE_LABELS: Record<(typeof CARD_FEEDBACK_CADENCE_PRIORITY)[number], string> = {
    cashout: tr.s('Cashout'),
    'follow-up': tr.s('Follow-up'),
    prime: tr.s('Prime'),
    route: tr.s('Route'),
    surge: tr.s('Surge')
};
const CARD_FEEDBACK_CADENCE_BEATS: Record<(typeof CARD_FEEDBACK_CADENCE_PRIORITY)[number], 2 | 3 | 4 | 5> = {
    cashout: 5,
    surge: 4,
    'follow-up': 3,
    route: 3,
    prime: 2
};

type CardFeedbackBeatId = (typeof CARD_FEEDBACK_BEAT_PRIORITY)[number];
type CardFeedbackCadenceId = (typeof CARD_FEEDBACK_CADENCE_PRIORITY)[number];

const cardPrimaryShotAudioCue = (
    beatId: CardFeedbackBeatId | string | 'none',
    cadenceId: CardFeedbackCadenceId | string | 'none'
):
    | 'card-shot-cashout'
    | 'card-shot-follow-up'
    | 'card-shot-prime'
    | 'card-shot-route'
    | 'card-shot-surge' => {
    if (beatId === 'cashout' || cadenceId === 'cashout') {
        return 'card-shot-cashout';
    }
    if (beatId === 'surge' || cadenceId === 'surge') {
        return 'card-shot-surge';
    }
    if (beatId === 'route' || cadenceId === 'route') {
        return 'card-shot-route';
    }
    if (beatId === 'follow-up' || cadenceId === 'follow-up') {
        return 'card-shot-follow-up';
    }
    return 'card-shot-prime';
};

const cardPrimaryShotScreenCue = (
    beatId: CardFeedbackBeatId | string | 'none',
    cadenceId: CardFeedbackCadenceId | string | 'none'
): 'burst' | 'guard' | 'pulse' => {
    if (beatId === 'cashout' || beatId === 'surge' || cadenceId === 'cashout' || cadenceId === 'surge') {
        return 'burst';
    }
    if (beatId === 'route' || cadenceId === 'route') {
        return 'guard';
    }
    return 'pulse';
};

const cardPrimaryShotFocus = (
    beatId: CardFeedbackBeatId | string | 'none',
    cadenceId: CardFeedbackCadenceId | string | 'none'
): 'cashout' | 'surge' | 'follow-up' | 'route' | 'setup' => {
    if (beatId === 'cashout' || cadenceId === 'cashout') {
        return 'cashout';
    }
    if (beatId === 'surge' || cadenceId === 'surge') {
        return 'surge';
    }
    if (beatId === 'follow-up' || cadenceId === 'follow-up') {
        return 'follow-up';
    }
    if (beatId === 'route' || cadenceId === 'route') {
        return 'route';
    }
    return 'setup';
};

/*
 * Gen 213: these branched on the three cut lanes and fell through to 'trait-lane-shard' - so the
 * one lane that reached the default, `score`, was announced under the name of a currency removed
 * in Gen 184, and the guard and risk arms could never be taken. A cue per lane, no default.
 */
const CARD_TRAIT_LANE_AUDIO_CUES: Record<TraitInteractionLaneId, string> = {
    block: 'trait-lane-block',
    recall: 'trait-lane-recall',
    score: 'trait-lane-score',
    tool: 'trait-lane-tool'
};

const CARD_TRAIT_LANE_SCREEN_CUES: Record<TraitInteractionLaneId, 'burst' | 'guard' | 'pulse' | 'risk'> = {
    block: 'risk',
    recall: 'pulse',
    score: 'burst',
    tool: 'guard'
};

const cardTraitLaneAudioCue = (laneId: TraitInteractionLaneId | string): string =>
    CARD_TRAIT_LANE_AUDIO_CUES[laneId as TraitInteractionLaneId] ?? 'none';

const cardTraitLaneScreenCue = (laneId: TraitInteractionLaneId | string): 'burst' | 'guard' | 'none' | 'pulse' | 'risk' =>
    CARD_TRAIT_LANE_SCREEN_CUES[laneId as TraitInteractionLaneId] ?? 'none';



const parseCountAttribute = (value: string): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const entry of value.split(/[;>]/u)) {
        if (!entry) {
            continue;
        }
        const [key, countText] = entry.split(':');
        const count = Number(countText);
        if (!key || !Number.isFinite(count)) {
            continue;
        }
        counts.set(key, count);
    }
    return counts;
};

// FX-016 matrix: docs/new_design/FX_REDUCE_MOTION_MATRIX.md
const TileBoard = forwardRef<TileBoardHandle, TileBoardProps>(function TileBoard(
    {
        board,
        crownShown = false,
        handoffSeatLabel = null,
        debugPeekActive,
        interactive,
        mobileCameraMode,
        pinnedTileIds = [],
        previewActive,
        reduceMotion,
        boardScreenSpaceAA = 'auto',
        graphicsQuality = 'medium',
        viewportResetToken,
        frameStyle,
        dimmedTileIds,
        guidedTargetTileIds = [],
    traitRouteTargetTileIds = [],
    traitRouteHintText = null,
    cardHeat = 0,
    combo = 0,
    comboTheme,
    chainContext,
    recoveryContext = null,
    peekRevealedTileIds = [],
        allowGambitThirdFlip = false,
        zoneFlipCapacity = 0,
        wideRecallInPlay = false,
        silhouetteDuringPlay = false,
        nBackAnchorPairKey = null,
        nBackMutatorActive = false,
        cursedPairKey = null,
        wardPairKey = null,
        bountyPairKey = null,
        runStatus = 'playing',
        showTutorialPairMarkers = false,
        onboardingTargetTileIds,
        pairProximityHintsEnabled = true,
        seenMarkTileIds = EMPTY_SEEN_MARK_TILE_IDS,
        onTileSelect,
        shiftingSpotlightActive = false,
        peekPowerVisualActive = false,
        peekEligibleTileIds = EMPTY_TILE_IDS,
        tileSwapPowerVisualActive = false,
        tileSwapEligibleTileIds = EMPTY_TILE_IDS,
        tileSwapFirstTileId = null,
        pinModeBoardHintActive = false,
        shuffleSfxGain = 1,
        stickyBlockedTileId = null,
        onMemorizeBoardReady,
        onViewportRestChange
    },
    ref
) {
    const { height, width } = useViewportSize();
    const peekSet = useMemo(() => new Set(peekRevealedTileIds), [peekRevealedTileIds]);
    const compact =
        width <= VIEWPORT_MOBILE_MAX || isNarrowShortLandscapeForMenuStack(width, height);
    const touchPrimary = useCoarsePointer();
    const baselineWebGl = useMemo(() => canUseWebGL(), []);
    const [boardLiveMessage, setBoardLiveMessage] = useState('');
    const announceBoardLiveMessage = useCallback((message: string): void => {
        setBoardLiveMessage(message);
    }, []);
    const {
        gpuSurfaceLost,
        handleCanvasCreated,
        webglCanvasRemountKey
    } = useTileBoardWebglContextRecovery({ announce: announceBoardLiveMessage });
    const boardGraphicsOk = baselineWebGl && !gpuSurfaceLost;
    const cameraViewportMode = mobileCameraMode && boardGraphicsOk;
    const touchGestureMode = cameraViewportMode && touchPrimary;
    /** Mouse wheel / drag pan remains available with WebGL, including hybrid touch + pointer devices. */
    const desktopCameraMode = boardGraphicsOk;
    const frameRef = useRef<HTMLDivElement>(null);
    const boardAppRef = useRef<HTMLDivElement>(null);
    const shuffleClearTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const entranceClearTimeoutRef = useRef<number | null>(null);
    const entranceRevealTimeoutRef = useRef<number | null>(null);
    const entranceMotionKeyRef = useRef<string | null>(null);
    const entranceReadyFrameRef = useRef<number | null>(null);
    const [shuffleAnimating, setShuffleAnimating] = useState(false);
    const [shuffleMotionDeadlineMs, setShuffleMotionDeadlineMs] = useState(0);
    /** Mirrors FLIP motion budget for WebGL FX-013 staggered deal-Z (0 = inactive). */
    const [shuffleMotionBudgetMs, setShuffleMotionBudgetMs] = useState(0);
    const [shuffleStaggerTileCount, setShuffleStaggerTileCount] = useState(0);
    const [boardEntranceMotionDeadlineMs, setBoardEntranceMotionDeadlineMs] = useState(0);
    const [boardEntranceMotionBudgetMs, setBoardEntranceMotionBudgetMs] = useState(0);
    const [boardEntranceStaggerTileCount, setBoardEntranceStaggerTileCount] = useState(0);
    const [boardEntranceAnimating, setBoardEntranceAnimating] = useState(false);
    const [boardPreStage, setBoardPreStage] = useState<'dealIn' | 'idle' | 'loading'>('idle');
    /** The board whose deal has finished (or that was shown without one); any other board is still to deal. */
    const [settledEntranceKey, setSettledEntranceKey] = useState<string | null>(null);
    const prestageRunIdRef = useRef(0);
    const cancelBoardEntranceWork = useCallback((): void => {
        prestageRunIdRef.current += 1;
        if (entranceClearTimeoutRef.current !== null) {
            window.clearTimeout(entranceClearTimeoutRef.current);
            entranceClearTimeoutRef.current = null;
        }
        if (entranceReadyFrameRef.current !== null) {
            window.cancelAnimationFrame(entranceReadyFrameRef.current);
            entranceReadyFrameRef.current = null;
        }
        if (entranceRevealTimeoutRef.current !== null) {
            window.clearTimeout(entranceRevealTimeoutRef.current);
            entranceRevealTimeoutRef.current = null;
        }
        entranceMotionKeyRef.current = null;
    }, []);
    const resetBoardEntranceMotionState = useCallback((): void => {
        setBoardEntranceMotionDeadlineMs(0);
        setBoardEntranceMotionBudgetMs(0);
        setBoardEntranceStaggerTileCount(0);
        setBoardEntranceAnimating(false);
        setBoardPreStage('idle');
    }, []);
    const sceneHandleRef = useRef<TileBoardSceneHandle | null>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const hoverTiltRef = useRef<TileHoverTiltState>({ tileId: null, x: 0, y: 0 });
    const activeTouchPointsRef = useRef<Map<number, TileBoardGesturePoint>>(new Map());
    const gestureSnapshotRef = useRef<TileBoardPinchGestureSnapshot | null>(null);
    /** Where the two fingers were when the contact armed, so a gesture can be told from two taps. */
    const gestureStartTouchesRef = useRef<TileBoardGesturePointPair | null>(null);
    const gestureCommittedRef = useRef(false);
    const mouseDragSnapshotRef = useRef<MouseDragSnapshot | null>(null);
    const chainOpportunityBeatSfxSignatureRef = useRef<string | null>(null);
    const gestureActiveRef = useRef(false);
    const selectionSuppressedRef = useRef(false);
    const [gestureActive, setGestureActive] = useState(false);
    const [selectionSuppressed, setSelectionSuppressed] = useState(false);
    const [stageWorldViewport, setStageWorldViewport] = useState<StageWorldViewport>({ height: 0, width: 0 });
    const [fitFrame, setFitFrame] = useState({ heightFraction: 1, centerYFraction: 0, widthFraction: 1, centerXFraction: 0 });
    // Whether anything hangs over the board, so the fit is measured again when it comes and goes.
    // The game screen's word counts too: a crown of notices alone sat over the top row (2026-11-03).
    const boardCrowned = crownShown || board.colossus != null || board.tiles.some((tile) => (tile.turncoat != null || tile.hourglass != null) && tile.state !== 'matched' && tile.state !== 'removed');
    useEffect(() => {
        const stage = stageRef.current;
        const shell = stage?.closest('[data-testid="game-shell"]');
        const hud = shell?.querySelector('[data-testid="game-hud"]');
        const dock = shell?.querySelector('[data-testid="game-action-dock"]');
        const rail = shell?.querySelector('[data-testid="hud-chain"]');
        if (!stage || !shell || !hud || !dock || typeof ResizeObserver === 'undefined') return;
        // The Colossus and the odd cards' key hang under the HUD: the cards fit below them too. The
        // crown is looked up on every measure: the game screen can mount a new one while this stays
        // set up, and the old one measured nothing (2026-11-03, the playtest's floors 8, 9, 16, 17).
        let crown: Element | null = null;
        // Fit keeps cards clear of the chrome. The canvas and zoom/pan bounds still fill the screen.
        const measure = (): void => {
            const shown = shell.querySelector('[data-board-crown]');
            if (shown !== crown) {
                if (crown) observer.unobserve(crown);
                crown = shown;
                if (crown) observer.observe(crown);
            }
            const rect = stage.getBoundingClientRect();
            if (rect.height <= 0) return;
            const next = boardFitFrame(rect, Math.max(hud.getBoundingClientRect().bottom, crown?.getBoundingClientRect().bottom ?? 0), dock.getBoundingClientRect().top, rail?.getBoundingClientRect());
            setFitFrame(current => Object.keys(next).every(key => Math.abs(current[key as keyof typeof current] - next[key as keyof typeof next]) < 0.001) ? current : next);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(stage);
        observer.observe(hud);
        observer.observe(dock);
        if (rail) observer.observe(rail);
        measure();
        shell.addEventListener(BOARD_CROWN_PLACED_EVENT, measure);
        return () => {
            observer.disconnect();
            shell.removeEventListener(BOARD_CROWN_PLACED_EVENT, measure);
        };
    }, [boardGraphicsOk, boardCrowned]);
    const [viewportState, setViewportState] = useState<TileBoardViewportState>(() => createFittedBoardViewport(1));
    const viewportStateRef = useRef<TileBoardViewportState>(viewportState);
    const viewportMetricsRef = useRef<TileBoardViewportMetrics | null>(null);
    const viewportResetTokenRef = useRef(viewportResetToken);
    const fittedGeometryRef = useRef<string | null>(null);
    const [focusedTileId, setFocusedTileId] = useState<string | null>(null);
    /** When false, no tile should show the keyboard focus ring (avoids a permanent “hover” on first pickable tile). */
    const [boardApplicationFocused, setBoardApplicationFocused] = useState(false);
    const [lastResolutionFeedback, setLastResolutionFeedback] = useState('');

    const { tiltRef: fieldTiltRef, motionParallaxSuppressed } = usePlatformTiltField({
        enabled: true,
        reduceMotion,
        surfaceRef: frameRef,
        strength: 1,
        suspended: gestureActive
    });
    const mergedFrameStyle = useMemo(() => ({ ...frameStyle }), [frameStyle]);

    const boardMotionAnimating =
        shuffleAnimating || boardEntranceAnimating || boardPreStage === 'loading';

    const boardRenderDigest = useMemo(
        () =>
            `${board.level}|${board.tiles.map((t) => `${t.id}:${t.state}`).join(',')}|${board.flippedTileIds.join(',')}`,
        [board.flippedTileIds, board.level, board.tiles]
    );

    useLayoutEffect(() => {
        if (!import.meta.env.DEV || !boardWebglPerfSampleVerboseEnabled()) {
            return;
        }

        const t0 = performance.now();
        queueMicrotask(() => {
            boardWebglPerfSampleRecordReactCommit(performance.now() - t0);
        });
    }, [boardRenderDigest]);

    const includeDevAttributes = import.meta.env.DEV;
    const selectedTraitFollowupTileIds = useMemo(() => {
        if (runStatus !== 'playing') {
            return [];
        }
        return [...getSelectedTraitFollowupTileIds(board)];
    }, [board, runStatus]);
    const {
        cardFeedbackActionCuesAttr,
        cardFeedbackActionPriorityAttr,
        cardFeedbackBeatCountsAttr,
        cardFeedbackBeatTiersAttr,
        cardFeedbackCadencesAttr,
        cardFeedbackStatesAttr,
        cardFeedbackMarkerShapesAttr,
        cardFeedbackPrimaryActionAttr,
        cardFeedbackPrimaryCardCueAttr,
        cardFeedbackRouteGlyphsAttr,
        cardFeedbackTraitLaneActionsAttr,
        cardFeedbackTraitLaneBeatsAttr,
        cardFeedbackTraitLaneCuesAttr,
        cardFeedbackTraitLanePrimaryActionAttr,
        cardFeedbackTraitRouteIntensitiesAttr,
        cardFeedbackTraitRouteTiersAttr,
        cardFeedbackVisibleTraitPreviewCount,
        hiddenSlotsAttr,
        hiddenTileCount,
        pickableHiddenSlotsAttr
    } = useMemo(() => {
        return buildTileBoardDomSurfaceModel({
            allowGambitThirdFlip,
            zoneFlipCapacity,
            board,
            boardApplicationFocused,
            debugPeekActive,
            focusedTileId,
            includeDevAttributes,
            interactive,
            peekRevealedTileIds: peekSet,
            previewActive,
            runStatus,
            selectedTraitFollowupTileIds,
            traitRouteTargetTileIds
        });
    }, [
        allowGambitThirdFlip,
        zoneFlipCapacity,
        board,
        boardApplicationFocused,
        debugPeekActive,
        focusedTileId,
        includeDevAttributes,
        interactive,
        peekSet,
        previewActive,
        runStatus,
        selectedTraitFollowupTileIds,
        traitRouteTargetTileIds
    ]);
    const cardFeedbackStatesValue = cardFeedbackStatesAttr ?? '';
    const cardFeedbackTraitPayoffStackActive = /\btrait-payoff-stack:\d+/.test(cardFeedbackStatesValue);
    const cardFeedbackTraitComboSurgeActive = /\btrait-combo-surge:\d+/.test(cardFeedbackStatesValue);
    useEffect(() => {
        const counts = new Map<string, number>();
        for (const tile of board.tiles) {
            const resolvingSelection = getResolvingSelectionState(board, runStatus, tile.id);
            if (resolvingSelection === 'match' || resolvingSelection === 'mismatch') {
                counts.set(resolvingSelection, (counts.get(resolvingSelection) ?? 0) + 1);
            }
        }
        const next = [...counts.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, count]) => `${key}:${count}`)
            .join(';');
        if (next) {
            // Keep the reduced-motion feedback test hook in lockstep with resolution state.
             
            setLastResolutionFeedback(next);
        }
    }, [board, runStatus]);

    const boardEntranceKey = useMemo(
        () =>
            // A two-deck floor keys on every id it was dealt (`board-layers-rules.ts`): a card rising into a cleared cell is not a new deal.
            // Only the fields it reads, so a new board object with the same deal keeps its key.
            boardDealKey({ columns: board.columns, layerKey: board.layerKey, level: board.level, rows: board.rows, tiles: board.tiles }),
        [board.columns, board.layerKey, board.level, board.rows, board.tiles]
    );
    const prevBoardEntranceKeyRef = useRef<string | null>(null);
    const notifiedBoardReadyKeyRef = useRef<string | null>(null);
    /*
     * A new board is "loading" from the render that brings it, not from the microtask after: the
     * stage used to read idle for that first commit, and the WebGL scene drew the new floor at rest,
     * unveiled, for a few frames before the veil and the deal (recorded 2026-10-16).
     */
    const effectivePreStage: 'dealIn' | 'idle' | 'loading' =
        !reduceMotion && boardPreStage === 'idle' && settledEntranceKey !== boardEntranceKey ? 'loading' : boardPreStage;
    // The veil stays a moment after loading ends, fading over the board as it deals in. Decided in
    // the render that ends the loading (React's adjust-state-while-rendering), so no frame goes by
    // with the veil gone before its fade begins.
    const veilLoading = effectivePreStage === 'loading';
    const [veilWasLoading, setVeilWasLoading] = useState(veilLoading);
    const [veilLeaving, setVeilLeaving] = useState(false);
    if (veilLoading !== veilWasLoading) {
        setVeilWasLoading(veilLoading);
        setVeilLeaving(!veilLoading);
    }
    useEffect(() => {
        if (!veilLeaving) return undefined;
        const end = window.setTimeout(() => setVeilLeaving(false), PRESTAGE_VEIL_EXIT_MS);
        return () => window.clearTimeout(end);
    }, [veilLeaving]);

    const notifyMemorizeBoardReady = useCallback(
        (key: string): void => {
            if (notifiedBoardReadyKeyRef.current === key) {
                return;
            }
            notifiedBoardReadyKeyRef.current = key;
            onMemorizeBoardReady?.(key);
        },
        [onMemorizeBoardReady]
    );

    useEffect(() => {
        if (reduceMotion) {
            cancelBoardEntranceWork();
            const runId = prestageRunIdRef.current;
            prevBoardEntranceKeyRef.current = boardEntranceKey;
            queueMicrotask(() => {
                if (runId !== prestageRunIdRef.current) {
                    return;
                }
                resetBoardEntranceMotionState();
                setSettledEntranceKey(boardEntranceKey);
                entranceReadyFrameRef.current = window.requestAnimationFrame(() => {
                    entranceReadyFrameRef.current = null;
                    if (
                        runId === prestageRunIdRef.current &&
                        prevBoardEntranceKeyRef.current === boardEntranceKey
                    ) {
                        notifyMemorizeBoardReady(boardEntranceKey);
                    }
                });
            });
            return () => {
                if (runId === prestageRunIdRef.current) {
                    cancelBoardEntranceWork();
                }
            };
        }
        if (prevBoardEntranceKeyRef.current === boardEntranceKey) {
            notifyMemorizeBoardReady(boardEntranceKey);
            return;
        }

        if (entranceMotionKeyRef.current === boardEntranceKey) {
            return;
        }

        cancelBoardEntranceWork();
        const runId = prestageRunIdRef.current;
        queueMicrotask(() => {
            if (runId !== prestageRunIdRef.current) {
                return;
            }
            resetBoardEntranceMotionState();
            setBoardPreStage('loading');
        });

        const armEntrance = (): void => {
            const tileCountForBudget = board.tiles.filter((t) => t.state !== 'removed').length;
            const motionBudgetMs = computeBoardEntranceMotionBudgetMs(tileCountForBudget);
            const deadline = performance.now() + BOARD_ENTRANCE_REVEAL_LEAD_MS + motionBudgetMs;

            setBoardEntranceMotionDeadlineMs(deadline);
            setBoardEntranceMotionBudgetMs(motionBudgetMs);
            setBoardEntranceStaggerTileCount(tileCountForBudget);
            setBoardEntranceAnimating(true);
            const revealId = window.setTimeout(() => {
                if (entranceMotionKeyRef.current === boardEntranceKey) setBoardPreStage('dealIn');
            }, BOARD_ENTRANCE_REVEAL_LEAD_MS);
            entranceRevealTimeoutRef.current = revealId;

            entranceMotionKeyRef.current = boardEntranceKey;
            const timeoutId = window.setTimeout(() => {
                if (
                    entranceClearTimeoutRef.current !== timeoutId ||
                    entranceMotionKeyRef.current !== boardEntranceKey
                ) {
                    return;
                }
                entranceClearTimeoutRef.current = null;
                entranceMotionKeyRef.current = null;
                prevBoardEntranceKeyRef.current = boardEntranceKey;
                resetBoardEntranceMotionState();
                setSettledEntranceKey(boardEntranceKey);
                entranceReadyFrameRef.current = window.requestAnimationFrame(() => {
                    entranceReadyFrameRef.current = null;
                    if (prevBoardEntranceKeyRef.current === boardEntranceKey) {
                        notifyMemorizeBoardReady(boardEntranceKey);
                    }
                });
            }, BOARD_ENTRANCE_REVEAL_LEAD_MS + motionBudgetMs + 100);
            entranceClearTimeoutRef.current = timeoutId;
        };

        void (async () => {
            const preloadReady = preloadTileTextureImages().catch(() => {
                /* resilient */
            });
            const preloadTimeout = new Promise<void>((resolve) => {
                window.setTimeout(resolve, PRELOAD_READY_TIMEOUT_MS);
            });

            await Promise.all([
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
                }),
                new Promise<void>((resolve) => {
                    // The lead is spent inside the dwell, so the veil lifts when it always did.
                    window.setTimeout(resolve, BOARD_PRESTAGE_DWELL_MS - BOARD_ENTRANCE_REVEAL_LEAD_MS);
                }),
                Promise.race([preloadReady, preloadTimeout]),
                // The board's textures, uploaded under the veil rather than in one frame (`nextFloorWarmupState.ts`).
                waitForBoardWarmup()
            ]);

            if (runId !== prestageRunIdRef.current) {
                return;
            }

            armEntrance();
        })();

        return () => {
            if (runId === prestageRunIdRef.current) {
                prestageRunIdRef.current += 1;
            }
        };
    }, [
        board.tiles,
        boardEntranceKey,
        cancelBoardEntranceWork,
        notifyMemorizeBoardReady,
        reduceMotion,
        resetBoardEntranceMotionState
    ]);

    useEffect(
        () => () => cancelBoardEntranceWork(),
        [cancelBoardEntranceWork]
    );

    /**
     * DEV-only: pairKey → two grid positions for Playwright (WebGL has no memorize-phase button aria-labels).
     * Omitted in production builds — see `e2e/memorizeSnapshot.ts` `readDevPairPositionsFromFrame`.
     */
    const devE2ePairPositionsJson = useMemo(() => {
        return getDevE2ePairPositionsJson(board, includeDevAttributes);
    }, [board, includeDevAttributes]);

    useEffect(() => {
        const pickable = getPickableTileIds(board, interactive, allowGambitThirdFlip, zoneFlipCapacity);
        let active = true;
        queueMicrotask(() => {
            if (!active) {
                return;
            }
            setFocusedTileId((cur) => {
                if (pickable.length === 0) {
                    return null;
                }
                if (cur && pickable.includes(cur)) {
                    return cur;
                }
                return null;
            });
        });
        return () => {
            active = false;
        };
    }, [board, interactive, allowGambitThirdFlip, zoneFlipCapacity]);

    const focusedTileLabel = useMemo(() => {
        return getFocusedTileLiveLabel({
            board,
            debugPeekActive,
            focusedTileId,
            pairProximityHintsEnabled,
            peekEligibleTileIds,
            peekPowerVisualActive,
            peekRevealedTileIds: peekSet,
            previewActive,
            runStatus,
            tileSwapEligibleTileIds,
            tileSwapFirstTileId,
            tileSwapPowerVisualActive,
            traitRouteHintText,
            traitRouteTargetTileIds
        });
    }, [
        board,
        debugPeekActive,
        focusedTileId,
        pairProximityHintsEnabled,
        peekEligibleTileIds,
        peekPowerVisualActive,
        peekSet,
        previewActive,
        runStatus,
        tileSwapEligibleTileIds,
        tileSwapFirstTileId,
        tileSwapPowerVisualActive,
        traitRouteHintText,
        traitRouteTargetTileIds
    ]);
    const cardFeedbackActionPriorityRows = useMemo(
        () =>
            cardFeedbackActionPriorityAttr
                .split('>')
                .map((entry) => {
                    const [id, countText] = entry.split(':');
                    const count = Number(countText);
                    if (!id || !Number.isFinite(count)) {
                        return null;
                    }
                    return {
                        count,
                        id,
                        label: CARD_ACTION_PRIORITY_LABELS[id] ?? id
                    };
                })
                .filter((row): row is { count: number; id: string; label: string } => row != null),
        [cardFeedbackActionPriorityAttr]
    );
    const cardFeedbackShotMapRows = useMemo(
        () =>
            cardFeedbackActionPriorityRows.map((row) => ({
                ...row,
                detail: CARD_ACTION_SHOT_DETAILS[row.id] ?? tr.s('Action lane'),
                shotLabel: CARD_ACTION_SHOT_LABELS[row.id] ?? row.label
            })),
        [cardFeedbackActionPriorityRows]
    );
    const cardFeedbackShotMapAttr = useMemo(
        () => cardFeedbackShotMapRows.map((row) => `${row.id}:${row.count}`).join('>') || 'none',
        [cardFeedbackShotMapRows]
    );
    const primaryCardFeedbackShotRow = cardFeedbackShotMapRows[0] ?? null;
    const cardFeedbackBeatRows = useMemo(() => {
        const counts = parseCountAttribute(cardFeedbackBeatTiersAttr);
        return CARD_FEEDBACK_BEAT_PRIORITY
            .filter((id) => counts.has(id))
            .map((id) => ({
                action: CARD_FEEDBACK_BEAT_ACTIONS[id],
                beatCount: getTraitRouteReadabilityBeatCount(id),
                count: counts.get(id) ?? 0,
                id,
                label: CARD_FEEDBACK_BEAT_LABELS[id]
            }));
    }, [cardFeedbackBeatTiersAttr]);
    const primaryCardFeedbackBeatRow = cardFeedbackBeatRows[0] ?? null;
    const cardFeedbackCadenceRows = useMemo(() => {
        const rowsById = new Map(
            cardFeedbackCadencesAttr
                .split('>')
                .map((entry) => {
                    const [id, action, countText] = entry.split(':');
                    const count = Number(countText);
                    if (!id || !action || !Number.isFinite(count)) {
                        return null;
                    }
                    return [id, { action, count, id }] as const;
                })
                .filter((entry): entry is readonly [string, { action: string; count: number; id: string }] => entry != null)
        );
        return CARD_FEEDBACK_CADENCE_PRIORITY
            .filter((id) => rowsById.has(id))
            .map((id) => {
                const row = rowsById.get(id)!;
                return {
                    ...row,
                    beatCount: CARD_FEEDBACK_CADENCE_BEATS[id],
                    label: CARD_FEEDBACK_CADENCE_LABELS[id]
                };
            });
    }, [cardFeedbackCadencesAttr]);
    const primaryCardFeedbackCadenceRow = cardFeedbackCadenceRows[0] ?? null;
    const primaryCardFeedbackShotAudioCue = primaryCardFeedbackShotRow
        ? cardPrimaryShotAudioCue(
              primaryCardFeedbackBeatRow?.id ?? 'none',
              primaryCardFeedbackCadenceRow?.id ?? 'none'
          )
        : 'none';
    const primaryCardFeedbackShotScreenCue = primaryCardFeedbackShotRow
        ? cardPrimaryShotScreenCue(
              primaryCardFeedbackBeatRow?.id ?? 'none',
              primaryCardFeedbackCadenceRow?.id ?? 'none'
          )
        : 'none';
    const primaryCardFeedbackShotFocus = primaryCardFeedbackShotRow
        ? cardPrimaryShotFocus(
              primaryCardFeedbackBeatRow?.id ?? 'none',
              primaryCardFeedbackCadenceRow?.id ?? 'none'
          )
        : 'none';
    const cardFeedbackTraitLaneBeatRows = useMemo(() => {
        const counts = parseCountAttribute(cardFeedbackTraitLaneCuesAttr);
        const beatCounts = parseCountAttribute(cardFeedbackTraitLaneBeatsAttr);
        const actionByLane = new Map(
            cardFeedbackTraitLaneActionsAttr
                .split('>')
                .map((entry) => {
                    const [id, action] = entry.split(':') as [TraitInteractionLaneId | undefined, string | undefined, string | undefined];
                    return id && action ? [id, action] as const : null;
                })
                .filter((entry): entry is readonly [TraitInteractionLaneId, string] => entry != null)
        );
        return [...counts.entries()].map(([id, count]) => ({
            action:
                actionByLane.get(id as TraitInteractionLaneId) ??
                (CARD_TRAIT_LANE_ORDER_SET.has(id as TraitInteractionLaneId)
                    ? getTraitInteractionLaneAction(id as TraitInteractionLaneId)
                    : tr.s('trait route')),
            beatCount: beatCounts.get(id) ?? getTraitLaneFeedbackBeatCount(id as Parameters<typeof getTraitLaneFeedbackBeatCount>[0]),
            count,
            id,
            label: CARD_TRAIT_LANE_ORDER_SET.has(id as TraitInteractionLaneId)
                ? TRAIT_INTERACTION_LANE_LABELS[id as TraitInteractionLaneId]
                : id
        }));
    }, [cardFeedbackTraitLaneActionsAttr, cardFeedbackTraitLaneBeatsAttr, cardFeedbackTraitLaneCuesAttr]);
    const primaryTraitLaneBeatRow = cardFeedbackTraitLaneBeatRows[0] ?? null;
    const primaryTraitLaneAudioCue = primaryTraitLaneBeatRow
        ? cardTraitLaneAudioCue(primaryTraitLaneBeatRow.id)
        : 'none';
    const primaryTraitLaneScreenCue = primaryTraitLaneBeatRow
        ? cardTraitLaneScreenCue(primaryTraitLaneBeatRow.id)
        : 'none';

    const boardChainAccessibilitySummary = useMemo(
        () =>
            getBoardChainAccessibilitySummary(board, {
                hintText: traitRouteHintText,
                selectedFollowupTileIds: new Set(selectedTraitFollowupTileIds),
                targetTileIds: tileSwapPowerVisualActive ? undefined : new Set(traitRouteTargetTileIds)
            }),
        [
            board,
            selectedTraitFollowupTileIds,
            tileSwapPowerVisualActive,
            traitRouteHintText,
            traitRouteTargetTileIds
        ]
    );

    /*
     * The clump read under the pointer. Focus and the first flipped tile already carry it; a
     * mouse player hovering a hidden tile had nothing, and that is how most players at a desk
     * consider a tile. A short delay keeps the chip from flickering as the pointer crosses the
     * board; leaving a tile clears it at once.
     */
    const [hoveredTileId, setHoveredTileId] = useState<string | null>(null);
    const hoverReadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const handleTileHover = useCallback((tileId: string | null): void => {
        if (hoverReadTimerRef.current !== null) {
            clearTimeout(hoverReadTimerRef.current);
            hoverReadTimerRef.current = null;
        }
        if (tileId === null) {
            setHoveredTileId(null);
            return;
        }
        hoverReadTimerRef.current = setTimeout(() => {
            hoverReadTimerRef.current = null;
            setHoveredTileId(tileId);
        }, HOVER_CLUMP_READ_DELAY_MS);
    }, []);
    useEffect(
        () => () => {
            if (hoverReadTimerRef.current !== null) {
                clearTimeout(hoverReadTimerRef.current);
            }
        },
        []
    );
    const selectedTileId = useMemo(() => {
        if (boardApplicationFocused || board.flippedTileIds.length !== 1) {
            return null;
        }
        const [tileId] = board.flippedTileIds;
        const tile = board.tiles.find((candidate) => candidate.id === tileId);
        return tile && tile.state === 'flipped' ? tile.id : null;
    }, [board.flippedTileIds, board.tiles, boardApplicationFocused]);
    /*
     * Hover is a mouse's idea. On a touch screen every tap leaves a "hover" behind, so the chip used to
     * appear after any tap and stay over the bottom of the board and the caption until the next one -
     * reported as blocking play on a phone. Touch reads the card actually turned (or focused), not hover.
     */
    const consideredTileId = boardApplicationFocused
        ? focusedTileId
        : (selectedTileId ?? (touchPrimary ? null : hoveredTileId));
    /*
     * The clump the considered tile stands in: outlined on the board and named in the chip. Read
     * from the live board through the same region rule the break uses, so what is promised is
     * what a Sharp break there would take.
     */
    /*
     * The chain the considered match would land on: the run's momentum plus that match, which is
     * the expression the live break resolves with. Without a run context - a bare board in a test
     * - the honest default is the chain-one pop.
     */
    const clumpReadContext = useMemo(
        () => ({
            chain: (chainContext?.momentum ?? 0) + 1,
            run: { floorCurioId: chainContext?.floorCurioId ?? null, ...(chainContext?.elements ?? {}) }
        }),
        [chainContext]
    );
    const clumpRead = useMemo(
        () =>
            consideredTileId && runStatus === 'playing'
                ? getClumpRead(board, consideredTileId, clumpReadContext)
                : null,
        [board, clumpReadContext, consideredTileId, runStatus]
    );
    /** Solid: what this match takes now. */
    const clumpReadTileIds = useMemo(
        () => (clumpRead && clumpRead.now.tileIds.length > 0 ? new Set(clumpRead.now.tileIds) : EMPTY_CLUMP_READ),
        [clumpRead]
    );
    /** Ghosted: what the next rung would add on top of it - the hold decision, on the board. */
    const clumpReadNextTileIds = useMemo(
        () =>
            clumpRead && clumpRead.next && clumpRead.next.addedTileIds.length > 0
                ? new Set(clumpRead.next.addedTileIds)
                : EMPTY_CLUMP_READ,
        [clumpRead]
    );
    const boardPickupOpportunity = useMemo((): {
        count: number;
        examples: string[];
        sequenceCue: { first: string; keep: string; then: string; tone: 'reward' } | null;
        target: string;
        tileCount: number;
        valueLabel: string;
    } => {
        if (runStatus !== 'playing') {
            return { count: 0, examples: [], sequenceCue: null, target: '', tileCount: 0, valueLabel: '' };
        }
        const examples = new Set<string>();
        const pickupPairs = new Set<string>();
        let tileCount = 0;
        for (const tile of board.tiles) {
            if (tile.state !== 'hidden' || tile.findableKind == null) {
                continue;
            }
            tileCount += 1;
            pickupPairs.add(`${tile.pairKey}:${tile.findableKind}`);
            examples.add(getFindableRewardText(tile.findableKind).replace(/\.$/, ''));
        }
        const count = pickupPairs.size;
        const valueLabel = count === 1 ? tr.s('1 reward') : tr`${count} rewards`;
        const target = count > 0 ? tr.s('Claim before exit') : '';
        const visibleExamples = [...examples].slice(0, 2);
        const sequenceCue =
            count > 0
                ? {
                      first: target,
                      keep: visibleExamples[0] ?? valueLabel,
                      then: tr.s('Bank pickup reward'),
                      tone: 'reward' as const
                  }
                : null;
        return { count, examples: visibleExamples, sequenceCue, target, tileCount, valueLabel };
    }, [board, runStatus]);

    const boardChainOpportunity = useMemo((): {
        chainReadyCount: number;
        chainReadyTileCount: number;
        beatSignal: ChainOpportunityBeatSignal | null;
        cue: string;
        examples: string[];
        nextActionDetail: string | null;
        nextActionId: 'follow-up' | 'match-route' | 'prime-route' | 'idle';
        nextActionLabel: string | null;
        nextActionTone: 'ready' | 'setup' | 'idle';
        nextTarget: string | null;
        priorityLabel: string | null;
        momentumLabel: string | null;
        targetPlanLabel: string | null;
        selectedFollowupCount: number;
        selectedFollowupLabel: string | null;
        arcadeCallout: { label: string; tone: 'surge' | 'ready' | 'setup'; value: string } | null;
        comboSurgeLabel: string | null;
        setupAction: string | null;
        setupCount: number;
        setupHint: string | null;
        tone: 'ready' | 'setup';
        lines: string[];
        milestoneActionLabel: string | null;
        milestoneTargetLabel: string | null;
        milestoneTone: string | null;
    } => {
        if (runStatus !== 'playing') {
            return {
                chainReadyCount: 0,
                chainReadyTileCount: 0,
                beatSignal: null,
                cue: '',
                examples: [],
                nextActionDetail: null,
                nextActionId: 'idle',
                nextActionLabel: null,
                nextActionTone: 'idle',
                nextTarget: null,
                priorityLabel: null,
                momentumLabel: null,
                targetPlanLabel: null,
                selectedFollowupCount: 0,
                selectedFollowupLabel: null,
                arcadeCallout: null,
                comboSurgeLabel: null,
                setupAction: null,
                setupCount: 0,
                setupHint: null,
                tone: 'setup',
                lines: [],
                milestoneActionLabel: null,
                milestoneTargetLabel: null,
                milestoneTone: null
            };
        }

        const routeTargetIds = new Set(traitRouteTargetTileIds);
        let setupCount = 0;
        const readyExamples = new Set<string>();
        const traitOpportunityTileIds = getTraitOpportunityTileIds(board);

        for (const tile of board.tiles) {
            if (tile.state !== 'hidden') {
                continue;
            }
            const traitInteractionLines = getTileTraitInteractionPreviewLines(board, [tile.id]);
            if (traitInteractionLines.length > 0) {
                traitInteractionLines.forEach((line) => readyExamples.add(line));
            }
            if (routeTargetIds.has(tile.id)) {
                setupCount += 1;
            }
        }

        const setupAction = setupCount > 0 && startsWithCopyPrefix(traitRouteHintText, 'Swap {0} with {1}: {2}') ? tr.s('Use swap') : null;
        const chainReadyCount = readyExamples.size;
        const chainReadyTileCount = traitOpportunityTileIds.size;
        const milestonePreview = chainContext ? getChainMilestonePreview(chainContext.currentStreak) : null;
        const milestoneTargetLabel = milestonePreview
            ? milestonePreview.distance <= 0
                ? milestonePreview.distanceLabel
                : tr`${milestonePreview.distanceLabel} to ${milestonePreview.target}`
            : null;
        const readyRouteLabel =
            chainReadyCount === 1 ? tr.s('1 route ready') : chainReadyCount > 1 ? tr`${chainReadyCount} routes ready` : null;
        const readyCardLabel =
            chainReadyTileCount > 0
                ? chainReadyTileCount === 1
                    ? tr.s('1 card lit')
                    : tr`${chainReadyTileCount} cards lit`
                : null;
        const selectedFollowupCount = selectedTraitFollowupTileIds.length;
        const selectedFollowupLabel =
            selectedFollowupCount > 0
                ? selectedFollowupCount === 1
                    ? tr.s('1 follow-up marked')
                    : tr`${selectedFollowupCount} follow-ups marked`
                : null;
        const followupReady = selectedFollowupCount > 0;
        const activeRouteReady = chainReadyCount > 0 || followupReady;
        const comboSurgeLabel = chainReadyCount > 1 ? tr.s('Combo surge') : null;
        const priorityLabel = followupReady
            ? tr.s('Follow-up ready')
            : chainReadyCount > 0
              ? tr.s('Chain play')
              : setupCount > 0
                ? tr.s('Prime route')
                : null;
        const nextTarget = followupReady
            ? tr.s('Tap marked follow-up')
            : chainReadyCount > 0
              ? tr.s('Keep streak alive')
              : setupAction
                ? tr`${setupAction} to connect route`
                : setupCount > 0
                  ? tr.s('Move traits together')
                  : null;
        const lines = [
            readyRouteLabel,
            readyCardLabel,
            selectedFollowupLabel,
            comboSurgeLabel,
            setupAction,
            setupCount > 0 ? tr`${setupCount} primed` : null
        ].filter((line): line is string => line != null);
        const cue = followupReady
            ? tr.s('Follow up')
            : chainReadyCount > 0
              ? tr.s('Match now')
              : setupCount > 0
                ? tr.s('Prime move')
                : '';
        const tone = activeRouteReady ? 'ready' : 'setup';
        const setupHint = setupCount > 0 ? traitRouteHintText : null;
        const examples = chainReadyCount > 0
            ? [...readyExamples].slice(0, 2)
            : followupReady
              ? [BOARD_ROUTE_COACHING.followUp]
              : setupHint
                ? [setupHint]
                : [];
        const nextActionId = followupReady
            ? 'follow-up' as const
            : chainReadyCount > 0
              ? 'match-route' as const
              : setupCount > 0
                ? 'prime-route' as const
                : 'idle' as const;
        const nextActionLabel =
            nextActionId === 'follow-up'
                ? tr.s('Do next: follow-up')
                : nextActionId === 'match-route'
                  ? tr.s('Do next: match route')
                  : nextActionId === 'prime-route'
                    ? tr.s('Do next: prime route')
                    : null;
        const nextActionDetail =
            nextActionId === 'follow-up'
                ? selectedFollowupLabel ?? nextTarget ?? tr.s('Tap marked follow-up')
                : nextActionId === 'match-route'
                  ? examples[0] ?? nextTarget ?? tr.s('Match lit route')
                  : nextActionId === 'prime-route'
                    ? setupHint ?? nextTarget ?? tr.s('Move traits together')
                    : null;
        const nextActionTone =
            nextActionId === 'prime-route'
                ? 'setup' as const
                : nextActionId === 'idle'
                  ? 'idle' as const
                  : 'ready' as const;
        const momentumLabel = chainContext && chainContext.currentStreak > 0 ? tr`${chainContext.currentStreak} in a row` : null;
        const targetPlanLabel =
            activeRouteReady && chainContext
                ? getChainTargetFeedback(chainContext.currentStreak, getChainTier(chainContext.momentum, board.pairCount)).value
                : null;
        const arcadeCallout = comboSurgeLabel
            ? {
                  label: tr.s('Surge chain'),
                  tone: 'surge' as const,
                  value: readyCardLabel ?? readyRouteLabel ?? tr.s('Multiple routes')
              }
            : followupReady
              ? {
                    label: tr.s('Follow-up'),
                    tone: 'ready' as const,
                    value: selectedFollowupLabel ?? tr.s('Marked card')
                }
              : chainReadyCount > 0
                ? {
                      label: tr.s('Chain shot'),
                      tone: 'ready' as const,
                      value: readyCardLabel ?? readyRouteLabel ?? tr.s('Match lit route')
                  }
                : setupCount > 0
                  ? {
                        label: tr.s('Prime shot'),
                        tone: 'setup' as const,
                        value: setupAction ?? tr.s('Move traits together')
                    }
                  : null;
        const beatSignal = getChainOpportunityBeatSignal({
            chainReadyCount,
            comboSurgeLabel,
            followupReady,
            readyCardLabel,
            readyRouteLabel,
            selectedFollowupLabel,
            setupAction,
            setupCount
        });

        return {
            chainReadyCount,
            chainReadyTileCount,
            beatSignal,
            cue,
            examples,
            nextActionDetail,
            nextActionId,
            nextActionLabel,
            nextActionTone,
            nextTarget,
            priorityLabel,
            momentumLabel,
            targetPlanLabel,
            selectedFollowupCount,
            selectedFollowupLabel,
            arcadeCallout,
            comboSurgeLabel,
            setupAction,
            setupCount,
            setupHint,
            tone,
            lines,
            milestoneActionLabel: milestonePreview?.actionLabel ?? null,
            milestoneTargetLabel,
            milestoneTone: milestonePreview?.tone ?? null
        };
    }, [board, chainContext, runStatus, selectedTraitFollowupTileIds, traitRouteHintText, traitRouteTargetTileIds]);

    useEffect(() => {
        const beatSignal = boardChainOpportunity.beatSignal;
        if (!beatSignal || runStatus !== 'playing') {
            chainOpportunityBeatSfxSignatureRef.current = null;
            return;
        }
        const signature = [
            beatSignal.tier,
            beatSignal.beatCount,
            boardChainOpportunity.nextActionId,
            boardChainOpportunity.nextTarget ?? 'none'
        ].join(':');
        if (chainOpportunityBeatSfxSignatureRef.current === signature) {
            return;
        }
        chainOpportunityBeatSfxSignatureRef.current = signature;
        void resumeAudioContext();
        playChainOpportunityBeatSfx(shuffleSfxGain, beatSignal.tier, beatSignal.beatCount);
    }, [
        boardChainOpportunity.beatSignal,
        boardChainOpportunity.nextActionId,
        boardChainOpportunity.nextTarget,
        runStatus,
        shuffleSfxGain
    ]);

    const boardTraitModeCue = useMemo((): {
        detail: string;
        nextReward: string | null;
        label: 'Trait mode';
        tone: 'surge' | 'ready' | 'setup';
        value: string;
    } | null => {
        if (runStatus !== 'playing') {
            return null;
        }
        if (boardChainOpportunity.comboSurgeLabel) {
            return {
                detail:
                    boardChainOpportunity.chainReadyCount === 1
                        ? tr.s('1 route ready')
                        : tr`${boardChainOpportunity.chainReadyCount} routes ready`,
                nextReward: boardChainOpportunity.nextTarget ?? tr.s('Match highlighted traits'),
                label: 'Trait mode',
                tone: 'surge',
                value: tr.s('Surge live')
            };
        }
        if (boardChainOpportunity.chainReadyCount > 0 || boardChainOpportunity.selectedFollowupCount > 0) {
            return {
                detail:
                    boardChainOpportunity.selectedFollowupLabel ??
                    boardChainOpportunity.examples[0] ??
                    boardChainOpportunity.nextTarget ??
                    tr.s('Match highlighted traits'),
                nextReward: boardChainOpportunity.nextTarget ?? tr.s('Keep the chain alive'),
                label: 'Trait mode',
                tone: 'ready',
                value: boardChainOpportunity.selectedFollowupCount > 0 ? tr.s('Follow-up live') : tr.s('Route live')
            };
        }
        if (boardChainOpportunity.setupCount > 0) {
            return {
                detail: boardChainOpportunity.setupHint ?? boardChainOpportunity.nextTarget ?? tr.s('Move traits together'),
                nextReward: boardChainOpportunity.nextTarget ?? tr.s('Move traits together'),
                label: 'Trait mode',
                tone: 'setup',
                value: tr.s('Prime route')
            };
        }
        return null;
    }, [boardChainOpportunity, runStatus]);
    const boardChainSequenceCue = useMemo((): {
        first: string;
        keep: string;
        then: string;
        tone: 'followup' | 'setup';
    } | null => {
        if (runStatus !== 'playing') {
            return null;
        }
        if (boardChainOpportunity.selectedFollowupCount > 0) {
            return {
                first: boardChainOpportunity.nextTarget ?? tr.s('Tap marked follow-up'),
                keep: boardChainOpportunity.targetPlanLabel ?? tr.s('Keep chain target live'),
                then: boardChainOpportunity.examples[0] ?? tr.s('Resolve trait route'),
                tone: 'followup'
            };
        }
        if (boardChainOpportunity.setupCount > 0) {
            return {
                first: boardChainOpportunity.nextActionDetail ?? boardChainOpportunity.nextTarget ?? tr.s('Prime route'),
                keep: tr.s('Keep reward stack primed'),
                then: tr.s('Match lit route'),
                tone: 'setup'
            };
        }
        return null;
    }, [boardChainOpportunity, runStatus]);

    const activePowerBoardChip = useMemo((): {
        detail: string;
        first: string;
        label: string;
        then: string;
        beats: 2 | 3 | 4;
        tone: 'setup' | 'control' | 'recall';
    } | null => {
        if (runStatus !== 'playing') {
            return null;
        }
        if (tileSwapPowerVisualActive) {
            return tileSwapFirstTileId
                ? {
                      beats: 2,
                      label: tr.s('Swap armed'),
                      detail: tr.s('Place target'),
                      first: tr.s('Pick target'),
                      then: tr.s('Preview route payoff'),
                      tone: 'setup'
                  }
                : {
                      beats: 2,
                      label: tr.s('Swap armed'),
                      detail: tr.s('Pick first tile'),
                      first: tr.s('Pick source'),
                      then: tr.s('Move into combo route'),
                      tone: 'setup'
                  };
        }
        if (peekPowerVisualActive) {
            return {
                beats: 3,
                label: tr.s('Peek armed'),
                detail: tr.s('Tap hidden tile'),
                first: tr.s('Reveal one'),
                then: tr.s('Lock memory route'),
                tone: 'recall'
            };
        }
        if (pinModeBoardHintActive) {
            return {
                beats: 3,
                label: tr.s('Pin mode'),
                detail: tr.s('Mark memory'),
                first: tr.s('Pin clue'),
                then: tr.s('Return for pair'),
                tone: 'recall'
            };
        }
        return null;
    }, [
        peekPowerVisualActive,
        pinModeBoardHintActive,
        runStatus,
        tileSwapFirstTileId,
        tileSwapPowerVisualActive
    ]);
    const traitOpportunitySummary = useMemo(() => getTraitOpportunitySummary(board), [board]);

    const boardOpportunityCompassRows = useMemo(
        (): BoardOpportunityCompassRow[] => {
            if (runStatus !== 'playing') {
                return [];
            }

            const rows: BoardOpportunityCompassRow[] = [];

            if (recoveryContext) {
                rows.push({
                    action: recoveryContext.action,
                    detail: recoveryContext.detail,
                    id: 'recovery',
                    impactCue: recoveryContext.impactCue,
                    label: tr.s('Recovery'),
                    tone: recoveryContext.tone,
                    value: recoveryContext.value
                });
            }

            if (boardChainOpportunity.chainReadyTileCount > 0 || boardChainOpportunity.selectedFollowupCount > 0) {
                rows.push({
                    action: boardChainOpportunity.selectedFollowupCount > 0 ? tr.s('Follow up') : tr.s('Match'),
                    detail: [
                        boardChainOpportunity.selectedFollowupLabel,
                        boardChainOpportunity.nextTarget,
                        boardChainOpportunity.examples[0] ?? BOARD_ROUTE_COACHING.traitCard,
                        boardChainOpportunity.targetPlanLabel,
                        boardChainOpportunity.momentumLabel
                    ].filter(Boolean).join(' / '),
                    id: 'chain',
                    impactCue: boardChainOpportunity.selectedFollowupCount > 0
                        ? tr.s('Follow-up route')
                        : boardChainOpportunity.comboSurgeLabel
                          ? tr.s('Combo surge')
                          : tr.s('Keep streak'),
                    label: tr.s('Combo route'),
                    tone: 'chain',
                    value:
                        boardChainOpportunity.selectedFollowupLabel ??
                        (boardChainOpportunity.chainReadyCount === 1
                            ? tr.s('1 route ready')
                            : tr`${boardChainOpportunity.chainReadyCount} routes ready`)
                });
            } else if (boardChainOpportunity.setupCount > 0) {
                rows.push({
                    action: boardChainOpportunity.setupAction ?? tr.s('Route'),
                    detail: [
                        boardChainOpportunity.nextTarget,
                        boardChainOpportunity.setupHint ?? BOARD_ROUTE_COACHING.routeTools
                    ].filter(Boolean).join(' / '),
                    id: 'chain',
                    impactCue: tr.s('Route prime'),
                    label: tr.s('Route prime'),
                    tone: 'setup',
                    value: tr`${boardChainOpportunity.setupCount} primed`
                });
            }

            if (traitOpportunitySummary.tiles.length > 0) {
                const traitComboRewardCue = boardChainOpportunity.nextTarget;
                const traitOpportunityLabel = cardFeedbackTraitPayoffStackActive ? tr.s('Trait stack') : tr.s('Trait combo');
                rows.push({
                    action: tr.s('Study'),
                    detail: [
                        traitOpportunitySummary.tiles
                            .slice(0, 4)
                            .map((tile) => `${tile.label} (${tile.traitKind})`)
                            .join(' / '),
                        traitOpportunitySummary.interactionLines[0] ?? tr.s('Trait combo ready'),
                        traitComboRewardCue ? tr`Next reward ${traitComboRewardCue}` : null,
                        traitOpportunitySummary.reason
                    ]
                        .filter(Boolean)
                        .join(' / '),
                    id: 'trait',
                    impactCue:
                        cardFeedbackTraitPayoffStackActive
                            ? traitOpportunitySummary.tiles.length > 1
                                ? tr.s('Trait stack surge')
                                : tr.s('Trait stack route')
                            : traitOpportunitySummary.tiles.length > 1
                              ? tr.s('Trait combo surge')
                              : tr.s('Trait combo route'),
                    label: traitOpportunityLabel,
                    tone: 'trait',
                    value:
                        traitOpportunitySummary.tiles.length === 1
                            ? tr.s('1 combo card lit')
                            : tr`${traitOpportunitySummary.tiles.length} combo cards lit`
                });
            }

            if (boardPickupOpportunity.count > 0) {
                rows.push({
                    action: tr.s('Claim'),
                    detail: [
                        boardPickupOpportunity.target,
                        boardPickupOpportunity.examples[0] ?? BOARD_ROUTE_COACHING.pickups
                    ].filter(Boolean).join(' / '),
                    id: 'pickup',
                    impactCue: 'Pickup cashout',
                    label: tr.s('Rewards'),
                    tone: 'pickup',
                    value: boardPickupOpportunity.valueLabel
                });
            }

            if (activePowerBoardChip) {
                rows.push({
                    action: tr.s('Use'),
                    detail: activePowerBoardChip.detail,
                    id: 'tool',
                    impactCue:
                        activePowerBoardChip.tone === 'recall'
                            ? tr.s('Recall tool')
                            : activePowerBoardChip.tone === 'control'
                              ? tr.s('Control tool')
                              : tr.s('Tool route'),
                    label: tr.s('Tool'),
                    tone: activePowerBoardChip.tone,
                    value: activePowerBoardChip.label
                });
            }

            return rows.slice(0, 4);
        },
        [
            activePowerBoardChip,
            boardChainOpportunity,
            boardPickupOpportunity,
            recoveryContext,
            runStatus,
            cardFeedbackTraitPayoffStackActive,
            traitOpportunitySummary.interactionLines,
            traitOpportunitySummary.reason,
            traitOpportunitySummary.tiles
        ]
    );
    const boardPayoffStackRows = boardOpportunityCompassRows.filter((row) =>
        row.id === 'chain' || row.id === 'pickup' || row.id === 'recovery' || row.id === 'tool'
    );
    const boardPayoffStackLabelForRow = (row: BoardOpportunityCompassRow): string =>
        row.id === 'chain' ? tr.s('Stack route') : row.label;
    const boardOpportunityLaneMapRows = boardOpportunityLaneMap(boardOpportunityCompassRows);
    const boardOpportunityLaneMapAttrValue = boardOpportunityLaneMapAttr(boardOpportunityLaneMapRows);
    const boardOpportunityLaneActionMapAttrValue = boardOpportunityLaneActionMapAttr(boardOpportunityLaneMapRows);
    const boardOpportunityLaneMapLiveText =
        boardOpportunityLaneMapRows.length > 1
            ? tr` Decision lanes: ${boardOpportunityLaneMapRows.map((lane) => `${lane.label} ${lane.count}, ${lane.action}`).join(', ')}.`
            : '';
    const boardPayoffStack =
        boardPayoffStackRows.length >= 2
            ? (() => {
                  const impactCues = new Set(boardPayoffStackRows.map((row) => row.impactCue));
                  const tone = impactCues.has('Stack prime')
                      ? 'setup'
                      : impactCues.has('Follow-up route')
                        ? 'followup'
                        : 'build';
                  const cue = tone === 'followup' ? tr.s('Follow-up stack') : tr.s('Stack prime');
                  const action = tone === 'followup' ? tr.s('Next tap') : tr.s('Prime');
                  const firstRow = boardPayoffStackRows[0] ?? null;
                  const secondRow = boardPayoffStackRows[1] ?? null;
                  const thirdRow = boardPayoffStackRows[2] ?? null;
                  const first = firstRow ? `${firstRow.action} ${boardPayoffStackLabelForRow(firstRow).toLowerCase()}` : tr.s('Act');
                  const then = secondRow ? `${secondRow.action} ${boardPayoffStackLabelForRow(secondRow).toLowerCase()}` : tr.s('Lock payoff route');
                  const keep = thirdRow
                      ? `${thirdRow.action} ${boardPayoffStackLabelForRow(thirdRow).toLowerCase()}`
                      : tone === 'followup'
                        ? tr.s('Keep route moving')
                        : tr.s('Keep reward stack primed');
                  const crescendo =
                      boardPayoffStackRows.length >= 3
                            ? {
                                  beatCount: 4,
                                  detail: BOARD_ROUTE_COACHING.stacked,
                                  label: tr.s('Stack burst'),
                                  screenCue: 'burst',
                                  tier: 'stack'
                              }
                            : {
                                  beatCount: 2,
                                  detail: BOARD_ROUTE_COACHING.payoff,
                                  label: tr.s('Prime beat'),
                                  screenCue: 'pulse',
                                  tier: 'prime'
                              };
                  return {
                      action,
                      crescendo,
                      cue,
                      detail: boardPayoffStackRows
                          .slice(0, 3)
                          .map((row) => boardPayoffStackLabelForRow(row))
                          .join(' + '),
                      heat: 'prime',
                      nextCue: tr`First: ${first}`,
                      sequence: { first, keep, then },
                      sequenceCue: tr`Then: ${then}`,
                      tone,
                      value: tr`${boardPayoffStackRows.length} payoffs live`
                  };
              })()
            : null;
    const boardBestOpportunity = boardOpportunityCompassRows[0] ?? null;
    const boardBestOpportunityHeat = boardBestOpportunity ? getBoardOpportunityHeat(boardBestOpportunity.impactCue) : 'none';
    const boardBestOpportunityBeatCount = boardBestOpportunity ? getBoardOpportunityBeatCount(boardBestOpportunity) : 0;
    const boardChainRecipeChips = useMemo(
        () =>
            [
                ...new Set(
                    [...boardChainOpportunity.examples, ...traitOpportunitySummary.interactionLines]
                        .map((line) => line.split(':')[0]?.trim() ?? '')
                        .filter((line) => line.includes(' + '))
                )
            ].slice(0, 3),
        [boardChainOpportunity.examples, traitOpportunitySummary.interactionLines]
    );
    const boardTraitInteractionLines = useMemo(
        () =>
            [
                ...new Set([
                    ...boardChainOpportunity.examples,
                    ...traitOpportunitySummary.interactionLines
                ])
            ],
        [boardChainOpportunity.examples, traitOpportunitySummary.interactionLines]
    );
    const boardTraitInteractionLaneMap = useMemo(
        () => buildTraitInteractionLaneMap(boardTraitInteractionLines),
        [boardTraitInteractionLines]
    );
    const boardTraitInteractionLaneMapAttrValue = traitInteractionLaneMapAttr(boardTraitInteractionLaneMap);
    const boardTraitInteractionLaneActionMapAttrValue = traitInteractionLaneActionMapAttr(boardTraitInteractionLaneMap);
    const boardPickupOpportunityFocus = boardPickupOpportunity.sequenceCue?.tone ?? 'none';
    useEffect(() => {
        let active = true;
        queueMicrotask(() => {
            if (!active) {
                return;
            }
            if (!focusedTileLabel) {
                setBoardLiveMessage('');
                return;
            }
            const stackLiveText = boardPayoffStack
                ? tr` Board stack: ${boardPayoffStack.cue}. ${boardPayoffStack.action}. ${boardPayoffStack.value}. ${boardPayoffStack.detail}. ${boardPayoffStack.crescendo.label}. ${boardPayoffStack.crescendo.detail}. ${boardPayoffStack.nextCue}.${
                      boardPayoffStack.sequenceCue ? ` ${boardPayoffStack.sequenceCue}.` : ''
                  } Keep: ${boardPayoffStack.sequence.keep}.`
                : '';
            const bestOpportunity = boardOpportunityCompassRows[0];
            const bestOpportunityLiveText = bestOpportunity
                ? tr` Best play: ${bestOpportunity.impactCue}. ${bestOpportunity.label}: ${bestOpportunity.value}. ${bestOpportunity.action}: ${bestOpportunity.detail}.`
                : '';
            const traitModeLiveText = boardTraitModeCue
                ? tr` Trait mode: ${boardTraitModeCue.value}.${boardTraitModeCue.nextReward ? ` ${boardTraitModeCue.nextReward}.` : ''} ${boardTraitModeCue.detail}.`
                : '';
            const chainLiveText =
                boardChainAccessibilitySummary.tone === 'idle' ? '' : ` ${boardChainAccessibilitySummary.label}`;
            setBoardLiveMessage(
                tr`Focus: ${focusedTileLabel}${bestOpportunityLiveText}${traitModeLiveText}${boardOpportunityLaneMapLiveText}${stackLiveText}${chainLiveText}`
            );
        });
        return () => {
            active = false;
        };
    }, [
        boardChainAccessibilitySummary,
        boardOpportunityCompassRows,
        boardOpportunityLaneMapLiveText,
        boardPayoffStack,
        boardTraitModeCue,
        focusedTileLabel
    ]);

    useImperativeHandle(ref, () => ({
        getTileClientRectAtGrid: (row: number, col: number) => {
            const r = row - 1;
            const c = col - 1;
            if (r < 0 || c < 0 || r >= board.rows || c >= board.columns) {
                return null;
            }
            const tile = board.tiles[r * board.columns + c];
            if (!tile) {
                return null;
            }
            return sceneHandleRef.current?.getTileClientRectById(tile.id) ?? null;
        },
        getTileClientRectById: (tileId: string) =>
            sceneHandleRef.current?.getTileClientRectById(tileId) ?? null,
        runShuffleAnimation: (applyShuffle: () => void) => {
            const g = shuffleSfxGain;
            cancelBoardEntranceWork();
            resetBoardEntranceMotionState();

            if (reduceMotion) {
                if (shuffleClearTimeoutRef.current) {
                    clearTimeout(shuffleClearTimeoutRef.current);
                    shuffleClearTimeoutRef.current = null;
                }
                setShuffleMotionDeadlineMs(0);
                setShuffleMotionBudgetMs(0);
                setShuffleStaggerTileCount(0);
                void resumeAudioContext();
                playShuffleSfx(g, true);
                applyShuffle();
                return;
            }

            void resumeAudioContext();
            playShuffleSfx(g, false);

            const tileCountForBudget = board.tiles.filter((t) => t.state !== 'removed').length;
            const motionBudgetMs = computeShuffleMotionBudgetMs(tileCountForBudget);

            if (shuffleClearTimeoutRef.current) {
                clearTimeout(shuffleClearTimeoutRef.current);
                shuffleClearTimeoutRef.current = null;
            }

            const deadline = performance.now() + motionBudgetMs;
            setShuffleMotionDeadlineMs(deadline);
            shuffleClearTimeoutRef.current = setTimeout(() => {
                setShuffleMotionDeadlineMs(0);
                setShuffleMotionBudgetMs(0);
                setShuffleStaggerTileCount(0);
                setShuffleAnimating(false);
                shuffleClearTimeoutRef.current = null;
            }, motionBudgetMs + 100);

            setShuffleMotionBudgetMs(motionBudgetMs);
            setShuffleStaggerTileCount(tileCountForBudget);
            setShuffleAnimating(true);

            flushSync(() => {
                applyShuffle();
            });
        }
    }), [
        board.columns,
        board.rows,
        board.tiles,
        cancelBoardEntranceWork,
        reduceMotion,
        resetBoardEntranceMotionState,
        shuffleSfxGain
    ]);

    useEffect(
        () => () => {
            if (shuffleClearTimeoutRef.current) {
                clearTimeout(shuffleClearTimeoutRef.current);
            }
        },
        []
    );
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const adaptive = resolveAdaptiveBoardRenderQuality({
        activeTileCount: board.tiles.length,
        boardScreenSpaceAA: boardScreenSpaceAA ?? 'auto',
        compact,
        reduceMotion,
        savedGraphicsQuality: graphicsQuality ?? 'medium'
    });
    /** Cap DPR for GPU cost (PERF-001 + internal adaptive motion tier). */
    const paintedDpr = getRenderPixelRatio(width, height, deviceDpr, adaptive.dprCap,
        graphicsQuality === 'high' ? 3840 * 2160 : graphicsQuality === 'low' ? 1920 * 1080 : 2560 * 1440);
    // Pixel art draws the board at about 420 pixels across and lets the browser scale it up nearest-neighbour
    // (`html.pixel-art` in global.css), so the cards, their flips and every effect on them come out as pixels.
    const pixelArt = useAppStore((state) => state.settings.pixelArt === true);
    const dpr = pixelArt ? pixelBoardDpr(width) : paintedDpr;
    const resolvedBoardAa = adaptive.resolvedAa;
    const canvasContext = getTileBoardCanvasContextConfig(resolvedBoardAa, webglCanvasRemountKey);
    /** Avoid forcing discrete/high-power GPU contexts unless the player explicitly chose high quality. */
    const glPowerPreference: WebGLPowerPreference = graphicsQuality === 'high' ? 'high-performance' : 'default';
    // A rules-63 Colossus stands in two rows the fit keeps free above the grid (`colossusStoneLayout.ts`).
    const { width: boardWorldWidth, height: boardWorldHeight } = boardGridWorldSize(board.columns, board.rows + colossusReservedRows(board), compact);
    const fitPanX = stageWorldViewport.width * fitFrame.centerXFraction;
    const fitMargin = getCameraFitMargin({ viewportHeight: stageWorldViewport.height * fitFrame.heightFraction, viewportWidth: stageWorldViewport.width });
    const fitZoom = useMemo(
        () =>
            getBoardFitZoom({
                boardHeight: boardWorldHeight,
                boardWidth: boardWorldWidth,
                margin: fitMargin,
                viewportHeight: stageWorldViewport.height * fitFrame.heightFraction,
                viewportWidth: stageWorldViewport.width * fitFrame.widthFraction
            }),
        [boardWorldHeight, boardWorldWidth, fitMargin, fitFrame.heightFraction, fitFrame.widthFraction, stageWorldViewport.height, stageWorldViewport.width]
    );
    // Lowered by half the Colossus's rows, so they sit above the grid rather than split around it.
    const fitPanY = stageWorldViewport.height * fitFrame.centerYFraction - colossusFitLift(board) * fitZoom;
    const renderedViewportState = useMemo(() => {
        if (!cameraViewportMode && !desktopCameraMode) {
            return createFittedBoardViewport(fitZoom, fitPanY, fitPanX);
        }

        return clampBoardViewport({
            boardHeight: boardWorldHeight,
            boardWidth: boardWorldWidth,
            fitZoom,
            panX: viewportState.panX,
            panY: viewportState.panY,
            viewportHeight: stageWorldViewport.height,
            viewportWidth: stageWorldViewport.width,
            zoom: viewportState.zoom
        });
    }, [
        boardWorldHeight,
        boardWorldWidth,
        fitZoom,
        fitPanY,
        fitPanX,
        cameraViewportMode,
        desktopCameraMode,
        stageWorldViewport.height,
        stageWorldViewport.width,
        viewportState.panX,
        viewportState.panY,
        viewportState.zoom
    ]);

    useEffect(() => {
        if (!boardApplicationFocused || !focusedTileId || board.tiles.length <= 48) return;
        const metrics = viewportMetricsRef.current;
        if (!metrics) return;
        const index = board.tiles.findIndex(tile => tile.id === focusedTileId);
        if (index < 0) return;
        const current = viewportStateRef.current;
        const scale = current.fitZoom * current.zoom;
        const x = (index % board.columns - (board.columns - 1) / 2) * getTileColumnSpacing(compact);
        const y = ((board.rows - 1) / 2 - Math.floor(index / board.columns)) * TILE_SPACING;
        if (Math.abs(x * scale + current.panX) + scale < metrics.viewportWidth / 2 &&
            Math.abs(y * scale + current.panY) + scale < metrics.viewportHeight / 2) return;
        const next = clampBoardViewport({ ...metrics, ...current, panX: -x * scale, panY: -y * scale });
        viewportStateRef.current = next;
        setViewportState(next);
    }, [board, boardApplicationFocused, compact, focusedTileId]);

    const syncGestureActive = useCallback((active: boolean): void => {
        gestureActiveRef.current = active;
        setGestureActive((current) => (current === active ? current : active));
    }, [setGestureActive]);

    const syncSelectionSuppressed = useCallback((suppressed: boolean): void => {
        selectionSuppressedRef.current = suppressed;
        setSelectionSuppressed((current) => (current === suppressed ? current : suppressed));
    }, [setSelectionSuppressed]);

    const clearTouchGestureState = useCallback(
        (clearSuppression: boolean): void => {
            activeTouchPointsRef.current.clear();
            gestureSnapshotRef.current = null;
            gestureStartTouchesRef.current = null;
            gestureCommittedRef.current = false;
            syncGestureActive(false);
            if (clearSuppression) {
                syncSelectionSuppressed(false);
            }
        },
        [syncGestureActive, syncSelectionSuppressed]
    );

    const handleTileSelect = useCallback(
        (tileId: string): void => {
            if (selectionSuppressedRef.current) {
                return;
            }

            onTileSelect(tileId);
        },
        [onTileSelect]
    );

    const handleBoardApplicationFocus = useCallback((): void => {
        setBoardApplicationFocused(true);
        setFocusedTileId((cur) => {
            const pickable = getPickableTileIds(board, interactive, allowGambitThirdFlip, zoneFlipCapacity);
            if (pickable.length === 0) {
                return null;
            }
            if (cur && pickable.includes(cur)) {
                return cur;
            }
            return pickable[0];
        });
    }, [board, interactive, allowGambitThirdFlip, zoneFlipCapacity, setBoardApplicationFocused, setFocusedTileId]);

    const handleBoardApplicationBlur = useCallback((event: FocusEvent<HTMLDivElement>): void => {
        const related = event.relatedTarget;
        if (related instanceof Node && boardAppRef.current?.contains(related)) {
            return;
        }
        setBoardApplicationFocused(false);
        setFocusedTileId(null);
    }, [setBoardApplicationFocused, setFocusedTileId]);

    const handleBoardApplicationKeyDown = useCallback(
        (event: React.KeyboardEvent<HTMLDivElement>): void => {
            if (!boardGraphicsOk || !interactive) {
                return;
            }
            const rawPickable = getPickableTileIds(board, interactive, allowGambitThirdFlip, zoneFlipCapacity);
            /*
             * The guided floor's marks say which cards to flip, not where a tool may aim. With Peek,
             * Swap or Pin armed, Enter takes any card, as a click does: before this, Peek aimed by the
             * keyboard on a new player's first floor answered "Flip a marked tile" and did nothing
             * (found by `e2e/keyboard-only-run.spec.ts`, 2026-12-16).
             */
            const toolAimed = peekPowerVisualActive || tileSwapPowerVisualActive || pinModeBoardHintActive;
            const guidedPickable =
                guidedTargetTileIds.length > 0 && !toolAimed
                    ? rawPickable.filter((tileId) => guidedTargetTileIds.includes(tileId))
                    : rawPickable;
            const pickable = guidedPickable.length > 0 ? guidedPickable : rawPickable;
            if (pickable.length === 0) {
                return;
            }
            let dir: 'up' | 'down' | 'left' | 'right' | null = null;
            if (event.key === 'ArrowUp') dir = 'up';
            else if (event.key === 'ArrowDown') dir = 'down';
            else if (event.key === 'ArrowLeft') dir = 'left';
            else if (event.key === 'ArrowRight') dir = 'right';
            else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                // The guided floor lets only its marked cards flip. Say so, once per press, when the
                // focused card is playable but not one the guide allows; a held key stays quiet.
                if (
                    guidedPickable.length > 0 &&
                    guidedPickable.length < rawPickable.length &&
                    focusedTileId &&
                    rawPickable.includes(focusedTileId) &&
                    !guidedPickable.includes(focusedTileId)
                ) {
                    if (!event.repeat) {
                        setBoardLiveMessage(tr.s('Flip a marked tile'));
                    }
                    return;
                }
                // A resumed or replaced board can have focus before its focus-id effect commits.
                // Confirm should still select its first legal card, as arrow navigation does.
                handleTileSelect(focusedTileId && pickable.includes(focusedTileId) ? focusedTileId : pickable[0]!);
                return;
            }
            if (dir) {
                const next = moveFocusInGrid(board, focusedTileId, dir, interactive, allowGambitThirdFlip, zoneFlipCapacity);
                if (next && next !== focusedTileId) {
                    // Consumed only when the grid actually moved. At the edge of the board the key
                    // is left unhandled on purpose, so a controller's directional focus driver can
                    // see that the board is done with it and walk out to the surrounding HUD.
                    event.preventDefault();
                    setFocusedTileId(next);
                }
            }
        },
        [
            allowGambitThirdFlip,
            zoneFlipCapacity,
            board,
            boardGraphicsOk,
            focusedTileId,
            guidedTargetTileIds,
            handleTileSelect,
            interactive,
            peekPowerVisualActive,
            pinModeBoardHintActive,
            setFocusedTileId,
            tileSwapPowerVisualActive
        ]
    );

    /**
     * DEV-only: absolute 1-based grid picks for Playwright. Keyboard nav skips non-pickable cells, so row/col offsets
     * from “first pickable” do not match memorize coordinates after the first match — see `e2e/tileBoardGameFlow.ts`.
     * The packaged smoke test opens the same hooks in a release build (`shared/automation-seam.ts`).
     */
    useEffect(() => {
        if (!import.meta.env.DEV && !isAutomationSeamOpen(window)) {
            return undefined;
        }
        const w = window as Window & {
            __e2eGetTileClientRectAtGrid1?: (
                row: number,
                col: number
            ) => { bottom: number; height: number; left: number; right: number; top: number; width: number } | null;
            __e2eGetTileIdAtGrid1?: (row: number, col: number) => string | null;
            __e2eGetTraitMarkClientRects?: () => ReturnType<TileBoardSceneHandle['getTraitMarkClientRects']>;
            __e2eGetTileStateAtGrid1?: (row: number, col: number) => string | null;
            __e2ePanBoardBy?: (panX: number, panY: number) => void;
            __e2ePickTileAtGrid1?: (row: number, col: number) => void;
        };
        w.__e2eGetTileIdAtGrid1 = (row: number, col: number): string | null => {
            const r = row - 1;
            const c = col - 1;
            if (r < 0 || c < 0 || r >= board.rows || c >= board.columns) {
                return null;
            }
            return board.tiles[r * board.columns + c]?.id ?? null;
        };
        /*
         * The id alone does not say whether a tile is still in play. A matched tile keeps its id,
         * so a harness that picks by id re-picks tiles that are already gone and reports flips that
         * do nothing — which is exactly what a floor-clearing helper did until it was measured.
         */
        w.__e2eGetTileStateAtGrid1 = (row: number, col: number): string | null => {
            const r = row - 1;
            const c = col - 1;
            if (r < 0 || c < 0 || r >= board.rows || c >= board.columns) {
                return null;
            }
            return board.tiles[r * board.columns + c]?.state ?? null;
        };
        w.__e2eGetTraitMarkClientRects = () => sceneHandleRef.current?.getTraitMarkClientRects() ?? [];
        w.__e2eGetTileClientRectAtGrid1 = (row: number, col: number) => {
            const r = row - 1;
            const c = col - 1;
            if (r < 0 || c < 0 || r >= board.rows || c >= board.columns) {
                return null;
            }
            const tile = board.tiles[r * board.columns + c];
            if (!tile) {
                return null;
            }
            return sceneHandleRef.current?.getTileClientRectById(tile.id) ?? null;
        };
        w.__e2ePickTileAtGrid1 = (row: number, col: number): void => {
            const r = row - 1;
            const c = col - 1;
            if (r < 0 || c < 0 || r >= board.rows || c >= board.columns) {
                return;
            }
            const tile = board.tiles[r * board.columns + c];
            if (tile) {
                handleTileSelect(tile.id);
            }
        };
        w.__e2ePanBoardBy = (panX: number, panY: number): void => {
            setViewportState((current) => {
                const nextViewport = clampBoardViewport({
                    boardHeight: boardWorldHeight,
                    boardWidth: boardWorldWidth,
                    fitZoom,
                    panX: current.panX + panX,
                    panY: current.panY + panY,
                    viewportHeight: stageWorldViewport.height,
                    viewportWidth: stageWorldViewport.width,
                    zoom: current.zoom
                });

                viewportStateRef.current = nextViewport;
                return nextViewport;
            });
        };
        return () => {
            delete w.__e2eGetTileClientRectAtGrid1;
            delete w.__e2eGetTileIdAtGrid1;
            delete w.__e2eGetTraitMarkClientRects;
            delete w.__e2eGetTileStateAtGrid1;
            delete w.__e2ePanBoardBy;
            delete w.__e2ePickTileAtGrid1;
        };
    }, [
        board.columns,
        board.rows,
        board.tiles,
        boardWorldHeight,
        boardWorldWidth,
        fitZoom,
        handleTileSelect,
        stageWorldViewport.height,
        stageWorldViewport.width
    ]);

    const handleStageViewportChange = useCallback((nextViewport: StageWorldViewport): void => {
        setStageWorldViewport((current) =>
            Math.abs(current.width - nextViewport.width) < 0.0001 && Math.abs(current.height - nextViewport.height) < 0.0001
                ? current
                : nextViewport
        );
    }, [setStageWorldViewport]);

    useEffect(() => {
        onViewportRestChange?.(isBoardViewportAtRest(renderedViewportState, fitPanY, fitPanX));
    }, [onViewportRestChange, renderedViewportState, fitPanY, fitPanX]);

    useEffect(() => {
        viewportStateRef.current = renderedViewportState;
    }, [renderedViewportState]);

    useEffect(() => {
        hoverTiltRef.current = { tileId: null, x: 0, y: 0 };
    }, [board.level, board.tiles.length, reduceMotion, selectionSuppressed]);

     
    useLayoutEffect(() => {
        const geometry = `${board.level}:${board.columns}:${board.rows}:${stageWorldViewport.width}:${stageWorldViewport.height}`;
        const resetRequested = viewportResetToken !== viewportResetTokenRef.current || geometry !== fittedGeometryRef.current;
        fittedGeometryRef.current = geometry;
        const previousMetrics = viewportMetricsRef.current;
        const nextMetrics: TileBoardViewportMetrics = {
            fitPanY,
            fitPanX,
            boardHeight: boardWorldHeight,
            boardWidth: boardWorldWidth,
            fitZoom,
            viewportHeight: stageWorldViewport.height,
            viewportWidth: stageWorldViewport.width
        };

        viewportResetTokenRef.current = viewportResetToken;

        if (
            (!cameraViewportMode && !desktopCameraMode) ||
            stageWorldViewport.width <= 0 ||
            stageWorldViewport.height <= 0
        ) {
            const nextViewport = createFittedBoardViewport(fitZoom, fitPanY, fitPanX);
            viewportStateRef.current = nextViewport;
            viewportMetricsRef.current = nextMetrics;
            setViewportState(nextViewport);
            clearTouchGestureState(true);
            return;
        }

        /*
         * The carry starts from the state React holds, not from viewportStateRef: the ref is written
         * back from the last render's viewport after this runs, so a fit that changed twice in a row
         * (a new floor, then its crown growing) carried a stale pan, the board was never "at rest"
         * again and sat under the crown for the whole floor (2026-11-04, the playtest's floors 33, 40).
         */
        viewportMetricsRef.current = nextMetrics;
        setViewportState((current) => {
            const nextViewport =
                resetRequested || !previousMetrics
                    ? createFittedBoardViewport(fitZoom, fitPanY, fitPanX)
                    : carryBoardViewportForward({
                          nextMetrics,
                          previousMetrics,
                          previousViewport: current
                      });
            viewportStateRef.current = nextViewport;
            return nextViewport;
        });
        clearTouchGestureState(true);
    }, [
        board.columns,
        board.level,
        board.rows,
        boardWorldHeight,
        boardWorldWidth,
        fitZoom,
        fitPanY,
        fitPanX,
        cameraViewportMode,
        desktopCameraMode,
        stageWorldViewport.height,
        stageWorldViewport.width,
        viewportResetToken,
        clearTouchGestureState
    ]);
     

    useEffect(() => {
        if (!touchGestureMode) {
            clearTouchGestureState(true);  
            return;
        }

        const stageNode = stageRef.current;

        if (!stageNode) {
            return;
        }

        const stopGestureEvent = (event: globalThis.PointerEvent): void => {
            event.preventDefault();
            event.stopPropagation();
        };
        const stopTouchGestureEvent = (event: globalThis.TouchEvent): void => {
            event.preventDefault();
            event.stopPropagation();
        };

        const getTrackedGestureTouches = (): [TileBoardGesturePoint, TileBoardGesturePoint] | null => {
            const snapshot = gestureSnapshotRef.current;

            if (snapshot) {
                const first = activeTouchPointsRef.current.get(snapshot.pointerIds[0]);
                const second = activeTouchPointsRef.current.get(snapshot.pointerIds[1]);

                if (first && second) {
                    return [first, second];
                }
            }

            const touches = Array.from(activeTouchPointsRef.current.values()).slice(0, 2);

            return touches.length === 2 ? [touches[0], touches[1]] : null;
        };

        const beginGestureSession = (): void => {
            const touches = Array.from(activeTouchPointsRef.current.entries()).slice(0, 2);

            if (touches.length < 2 || stageWorldViewport.width <= 0 || stageWorldViewport.height <= 0) {
                return;
            }

            const [[firstPointerId, firstTouch], [secondPointerId, secondTouch]] = touches;
            const stageRect = stageNode.getBoundingClientRect();
            const centroid = getGestureCentroid(firstTouch, secondTouch);
            const centroidWorld = screenPointToWorld(centroid, stageRect, stageWorldViewport.width, stageWorldViewport.height);
            const activeViewport = viewportStateRef.current;

            gestureSnapshotRef.current = createPinchBoardGestureSnapshot({
                centroidWorld,
                firstPointerId,
                firstTouch,
                secondPointerId,
                secondTouch,
                viewport: activeViewport
            });
            /*
             * Armed, not committed. Two fingers on the board is where a pinch starts and also
             * where a fast pair of taps happens to be; suppressing selection here is what used to
             * eat the second tap. The gesture takes the board over only once it moves.
             */
            gestureStartTouchesRef.current = { first: firstTouch, second: secondTouch };
            gestureCommittedRef.current = false;
        };

        /** Hands the board to the camera. Only called once the contact has actually moved. */
        const commitGestureSession = (): void => {
            if (gestureCommittedRef.current) {
                return;
            }
            gestureCommittedRef.current = true;
            syncGestureActive(true);
            syncSelectionSuppressed(true);
        };

        /**
         * True when the contact has become a camera gesture. Until it has, the fingers are still
         * candidates for a tap and nothing about the viewport or the selection may change.
         */
        const gestureHasCommitted = (): boolean => {
            if (gestureCommittedRef.current) {
                return true;
            }
            const start = gestureStartTouchesRef.current;
            const trackedTouches = getTrackedGestureTouches();
            if (!start || !trackedTouches) {
                return false;
            }
            if (!twoFingerContactIsACameraGesture(start, { first: trackedTouches[0], second: trackedTouches[1] })) {
                return false;
            }
            commitGestureSession();
            return true;
        };

        const updateGestureViewport = (): void => {
            const snapshot = gestureSnapshotRef.current;
            const trackedTouches = getTrackedGestureTouches();

            if (!snapshot || !trackedTouches || !gestureHasCommitted()) {
                return;
            }

            const [firstTouch, secondTouch] = trackedTouches;
            const stageRect = stageNode.getBoundingClientRect();
            const centroid = getGestureCentroid(firstTouch, secondTouch);
            const centroidWorld = screenPointToWorld(centroid, stageRect, stageWorldViewport.width, stageWorldViewport.height);

            setViewportState((current) => {
                const nextViewport = resolvePinchBoardViewport({
                    boardHeight: boardWorldHeight,
                    boardWidth: boardWorldWidth,
                    centroidWorld,
                    firstTouch,
                    fitZoom,
                    secondTouch,
                    snapshot,
                    viewportHeight: stageWorldViewport.height,
                    viewportWidth: stageWorldViewport.width,
                });

                viewportStateRef.current = nextViewport;
                return current.panX === nextViewport.panX &&
                    current.panY === nextViewport.panY &&
                    current.zoom === nextViewport.zoom &&
                    current.fitZoom === nextViewport.fitZoom
                    ? current
                    : nextViewport;
            });
        };

        const handlePointerDown = (event: globalThis.PointerEvent): void => {
            if (event.pointerType !== 'touch') {
                return;
            }

            activeTouchPointsRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });

            if (activeTouchPointsRef.current.size >= 2) {
                // Arming only. The press is still a candidate for a tap, so it is left alone.
                beginGestureSession();
            }
        };

        const handlePointerMove = (event: globalThis.PointerEvent): void => {
            if (!activeTouchPointsRef.current.has(event.pointerId)) {
                return;
            }

            activeTouchPointsRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });

            if (activeTouchPointsRef.current.size >= 2 && gestureSnapshotRef.current) {
                updateGestureViewport();
                if (gestureCommittedRef.current) {
                    stopGestureEvent(event);
                }
                return;
            }

            if (selectionSuppressedRef.current) {
                stopGestureEvent(event);
            }
        };

        const handlePointerEnd = (event: globalThis.PointerEvent): void => {
            const wasTracked = activeTouchPointsRef.current.delete(event.pointerId);

            if (!wasTracked && !selectionSuppressedRef.current) {
                return;
            }

            if (selectionSuppressedRef.current) {
                stopGestureEvent(event);
            }

            if (activeTouchPointsRef.current.size >= 2) {
                beginGestureSession();
                return;
            }

            gestureSnapshotRef.current = null;
            gestureStartTouchesRef.current = null;
            gestureCommittedRef.current = false;
            syncGestureActive(false);

            if (activeTouchPointsRef.current.size === 0) {
                syncSelectionSuppressed(false);
            }
        };

        const syncTouchList = (touches: TouchList): void => {
            activeTouchPointsRef.current.clear();
            for (const touch of Array.from(touches).slice(0, 2)) {
                activeTouchPointsRef.current.set(touch.identifier, {
                    clientX: touch.clientX,
                    clientY: touch.clientY
                });
            }
        };

        const handleTouchStart = (event: globalThis.TouchEvent): void => {
            if (event.touches.length < 2) {
                return;
            }

            syncTouchList(event.touches);
            // As with pointerdown: two fingers arriving is not yet a gesture, so the event stands.
            beginGestureSession();
        };

        const handleTouchMove = (event: globalThis.TouchEvent): void => {
            if (event.touches.length < 2) {
                return;
            }

            syncTouchList(event.touches);
            if (!gestureSnapshotRef.current) {
                beginGestureSession();
            }
            updateGestureViewport();
            if (gestureCommittedRef.current) {
                stopTouchGestureEvent(event);
            }
        };

        const handleTouchEnd = (event: globalThis.TouchEvent): void => {
            if (!gestureSnapshotRef.current && !selectionSuppressedRef.current) {
                return;
            }

            if (event.touches.length >= 2) {
                syncTouchList(event.touches);
                beginGestureSession();
                if (gestureCommittedRef.current) {
                    stopTouchGestureEvent(event);
                }
                return;
            }

            /*
             * Only a committed gesture gets to swallow the lift. Cancelling it unconditionally is
             * what turned the last tap of a fast burst into nothing at all: the fingers had armed
             * a pinch that never happened, and the tap died with it.
             */
            const wasCommitted = gestureCommittedRef.current;
            activeTouchPointsRef.current.clear();
            gestureSnapshotRef.current = null;
            gestureStartTouchesRef.current = null;
            gestureCommittedRef.current = false;
            syncGestureActive(false);
            syncSelectionSuppressed(false);
            if (wasCommitted) {
                stopTouchGestureEvent(event);
            }
        };

        stageNode.addEventListener('pointerdown', handlePointerDown, true);
        stageNode.addEventListener('pointermove', handlePointerMove, true);
        stageNode.addEventListener('pointerup', handlePointerEnd, true);
        stageNode.addEventListener('pointercancel', handlePointerEnd, true);
        stageNode.addEventListener('touchstart', handleTouchStart, { capture: true, passive: false });
        stageNode.addEventListener('touchmove', handleTouchMove, { capture: true, passive: false });
        stageNode.addEventListener('touchend', handleTouchEnd, { capture: true, passive: false });
        stageNode.addEventListener('touchcancel', handleTouchEnd, { capture: true, passive: false });

        return () => {
            stageNode.removeEventListener('pointerdown', handlePointerDown, true);
            stageNode.removeEventListener('pointermove', handlePointerMove, true);
            stageNode.removeEventListener('pointerup', handlePointerEnd, true);
            stageNode.removeEventListener('pointercancel', handlePointerEnd, true);
            stageNode.removeEventListener('touchstart', handleTouchStart, true);
            stageNode.removeEventListener('touchmove', handleTouchMove, true);
            stageNode.removeEventListener('touchend', handleTouchEnd, true);
            stageNode.removeEventListener('touchcancel', handleTouchEnd, true);
            clearTouchGestureState(true);
        };
    }, [
        boardWorldHeight,
        boardWorldWidth,
        fitZoom,
        touchGestureMode,
        stageWorldViewport.height,
        stageWorldViewport.width,
        clearTouchGestureState,
        syncGestureActive,
        syncSelectionSuppressed
    ]);

    useEffect(() => {
        if (!desktopCameraMode) {
            mouseDragSnapshotRef.current = null;
            return;
        }

        const stageNode = stageRef.current;

        if (!stageNode) {
            return;
        }

        const stopMouseEvent = (event: globalThis.MouseEvent | globalThis.WheelEvent | globalThis.PointerEvent): void => {
            event.preventDefault();
            event.stopPropagation();
        };

        const handleWheel = (event: WheelEvent): void => {
            if (stageWorldViewport.width <= 0 || stageWorldViewport.height <= 0) {
                return;
            }

            stopMouseEvent(event);

            const stageRect = stageNode.getBoundingClientRect();
            const pointerWorld = screenPointToWorld(
                { clientX: event.clientX, clientY: event.clientY },
                stageRect,
                stageWorldViewport.width,
                stageWorldViewport.height
            );

            setViewportState((current) => {
                const nextViewport = resolveWheelBoardViewport({
                    boardHeight: boardWorldHeight,
                    boardWidth: boardWorldWidth,
                    currentViewport: current,
                    deltaY: event.deltaY,
                    pointerWorld,
                    viewportHeight: stageWorldViewport.height,
                    viewportWidth: stageWorldViewport.width
                });

                viewportStateRef.current = nextViewport;
                return current.panX === nextViewport.panX &&
                    current.panY === nextViewport.panY &&
                    current.zoom === nextViewport.zoom &&
                    current.fitZoom === nextViewport.fitZoom
                    ? current
                    : nextViewport;
            });
        };

        const handlePointerDown = (event: globalThis.PointerEvent): void => {
            const dragButton = event.button === 0 || event.button === 1 || event.button === 2;

            if (event.pointerType !== 'mouse' || !dragButton || stageWorldViewport.width <= 0 || stageWorldViewport.height <= 0) {
                return;
            }

            const stageRect = stageNode.getBoundingClientRect();
            const startWorld = screenPointToWorld(
                { clientX: event.clientX, clientY: event.clientY },
                stageRect,
                stageWorldViewport.width,
                stageWorldViewport.height
            );
            const currentViewport = viewportStateRef.current;

            mouseDragSnapshotRef.current = {
                dragActive: event.button !== 0,
                pressedAtMs: Date.now(),
                pickOnRelease: event.button === 0,
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startPanX: currentViewport.panX,
                startPanY: currentViewport.panY,
                startWorldX: startWorld.panX,
                startWorldY: startWorld.panY
            };

            safelySetPointerCapture(stageNode, event.pointerId);

            if (event.button !== 0) {
                syncGestureActive(true);
                syncSelectionSuppressed(true);
            }

            stopMouseEvent(event);
        };

        const handlePointerMove = (event: globalThis.PointerEvent): void => {
            const snapshot = mouseDragSnapshotRef.current;

            if (!snapshot || event.pointerId !== snapshot.pointerId) {
                return;
            }

            if (!snapshot.dragActive) {
                const dragDistance = Math.hypot(event.clientX - snapshot.startClientX, event.clientY - snapshot.startClientY);

                if (dragDistance < MOUSE_PAN_DRAG_THRESHOLD_PX) {
                    return;
                }

                snapshot.dragActive = true;
                syncGestureActive(true);
                syncSelectionSuppressed(true);
            }

            const stageRect = stageNode.getBoundingClientRect();
            const currentWorld = screenPointToWorld(
                { clientX: event.clientX, clientY: event.clientY },
                stageRect,
                stageWorldViewport.width,
                stageWorldViewport.height
            );

            setViewportState((current) => {
                const nextViewport = resolveDraggedBoardViewport({
                    boardHeight: boardWorldHeight,
                    boardWidth: boardWorldWidth,
                    currentWorld,
                    currentZoom: current.zoom,
                    fitZoom,
                    snapshot,
                    viewportHeight: stageWorldViewport.height,
                    viewportWidth: stageWorldViewport.width
                });

                viewportStateRef.current = nextViewport;
                return current.panX === nextViewport.panX &&
                    current.panY === nextViewport.panY &&
                    current.zoom === nextViewport.zoom &&
                    current.fitZoom === nextViewport.fitZoom
                    ? current
                    : nextViewport;
            });

            stopMouseEvent(event);
        };

        const handlePointerEnd = (event: globalThis.PointerEvent): void => {
            const snapshot = mouseDragSnapshotRef.current;

            if (!snapshot || event.pointerId !== snapshot.pointerId) {
                return;
            }

            /*
             * A quick click that slid a few pixels is still a click. Judging it on the pan
             * threshold alone dropped picks during fast play, where the hand is already moving to
             * the next card as the button comes up.
             */
            const shouldPick =
                event.type === 'pointerup' &&
                snapshot.pickOnRelease &&
                mousePressWasATap({
                    dragActive: snapshot.dragActive,
                    durationMs: Date.now() - snapshot.pressedAtMs,
                    travelPx: Math.hypot(event.clientX - snapshot.startClientX, event.clientY - snapshot.startClientY)
                });
            mouseDragSnapshotRef.current = null;
            syncGestureActive(false);
            syncSelectionSuppressed(false);
            safelyReleasePointerCapture(stageNode, event.pointerId);
            stopMouseEvent(event);

            if (shouldPick) {
                sceneHandleRef.current?.pickTileAtClientPoint(event.clientX, event.clientY);
            }
        };

        const handleContextMenu = (event: globalThis.MouseEvent): void => {
            stopMouseEvent(event);
        };

        stageNode.addEventListener('wheel', handleWheel, { passive: false });
        stageNode.addEventListener('pointerdown', handlePointerDown, true);
        stageNode.addEventListener('pointermove', handlePointerMove, true);
        stageNode.addEventListener('pointerup', handlePointerEnd, true);
        stageNode.addEventListener('pointercancel', handlePointerEnd, true);
        stageNode.addEventListener('contextmenu', handleContextMenu);

        return () => {
            stageNode.removeEventListener('wheel', handleWheel);
            stageNode.removeEventListener('pointerdown', handlePointerDown, true);
            stageNode.removeEventListener('pointermove', handlePointerMove, true);
            stageNode.removeEventListener('pointerup', handlePointerEnd, true);
            stageNode.removeEventListener('pointercancel', handlePointerEnd, true);
            stageNode.removeEventListener('contextmenu', handleContextMenu);
            mouseDragSnapshotRef.current = null;
            syncGestureActive(false);
            syncSelectionSuppressed(false);
        };
    }, [
        boardWorldHeight,
        boardWorldWidth,
        desktopCameraMode,
        fitZoom,
        stageWorldViewport.height,
        stageWorldViewport.width,
        syncGestureActive,
        syncSelectionSuppressed
    ]);

    const sceneErrorFallback = (
        <div className={styles.webglSceneError} data-testid="tile-board-scene-error" role="alert">
            {COMPONENT_PROSE.tileBoardBoardGraphicsEncounteredAn}
        </div>
    );

    const gambitPickWindowOpen =
        allowGambitThirdFlip && runStatus === 'resolving' && board.flippedTileIds.length === 2;

    return (
        <div
            aria-busy={effectivePreStage === 'loading'}
            className={`${styles.frame} ${cameraViewportMode ? styles.frameMobileCamera : ''} ${
                boardMotionAnimating ? styles.frameShuffleAnimating : ''
            } ${gambitPickWindowOpen && !reduceMotion ? styles.frameGambitWindow : ''}`}
            data-board-gambit-window={gambitPickWindowOpen ? 'true' : 'false'}
            data-board-prestage={effectivePreStage}
            data-board-columns={board.columns}
            data-board-rows={board.rows}
            data-board-run-status={runStatus}
            data-dungeon-stage-layer-policy={DUNGEON_BOARD_STAGE_LAYER_POLICY.version}
            data-dungeon-stage-perf-budget={DUNGEON_BOARD_STAGE_PERFORMANCE_BUDGET.version}
            data-dungeon-comfort-focus-order={DNG065_DUNGEON_COMFORT_FOCUS_ORDER.join('>')}
            data-dungeon-mobile-board-primary={DNG065_MOBILE_BOARD_PRIORITY.boardPrimary ? 'true' : 'false'}
            data-dungeon-touch-target-min={DNG065_MOBILE_BOARD_PRIORITY.minTouchTargetPx}
            data-card-feedback-states={cardFeedbackStatesAttr}
            data-card-feedback-trait-combo-surge={cardFeedbackTraitComboSurgeActive ? 'true' : 'false'}
            data-card-feedback-action-cues={cardFeedbackActionCuesAttr}
            data-card-feedback-action-cue-contract={BOARD_MARKER_ACTION_CUE_CONTRACT}
            data-card-feedback-action-priority={cardFeedbackActionPriorityAttr || 'none'}
            data-card-feedback-action-priority-contract={BOARD_MARKER_ACTION_PRIORITY_CONTRACT}
            data-card-feedback-beat-tiers={cardFeedbackBeatTiersAttr || 'none'}
            data-card-feedback-beat-counts={cardFeedbackBeatCountsAttr || 'none'}
            data-card-feedback-cadences={cardFeedbackCadencesAttr || 'none'}
            data-card-feedback-cadence-contract={BOARD_MARKER_CADENCE_CONTRACT}
            data-card-feedback-beat-tier-contract={BOARD_MARKER_BEAT_TIER_CONTRACT}
            data-card-feedback-shot-map={cardFeedbackShotMapAttr}
            data-card-feedback-primary-shot={primaryCardFeedbackShotRow?.id ?? 'none'}
            data-card-feedback-primary-shot-audio={primaryCardFeedbackShotAudioCue}
            data-card-feedback-primary-shot-detail={primaryCardFeedbackShotRow?.detail ?? 'none'}
            data-card-feedback-primary-shot-focus={primaryCardFeedbackShotFocus}
            data-card-feedback-primary-shot-label={primaryCardFeedbackShotRow?.shotLabel ?? 'none'}
            data-card-feedback-primary-shot-screen-cue={primaryCardFeedbackShotScreenCue}
            data-card-feedback-primary-beat={primaryCardFeedbackBeatRow?.id ?? 'none'}
            data-card-feedback-primary-beat-action={primaryCardFeedbackBeatRow?.action ?? 'none'}
            data-card-feedback-primary-beat-count={primaryCardFeedbackBeatRow?.beatCount ?? 0}
            data-card-feedback-primary-cadence={primaryCardFeedbackCadenceRow?.id ?? 'none'}
            data-card-feedback-primary-cadence-action={primaryCardFeedbackCadenceRow?.action ?? 'none'}
            data-card-feedback-marker-shapes={cardFeedbackMarkerShapesAttr}
            data-card-feedback-trait-lane-beats={cardFeedbackTraitLaneBeatsAttr || 'none'}
            data-card-feedback-trait-lane-actions={cardFeedbackTraitLaneActionsAttr || 'none'}
            data-card-feedback-trait-lanes={cardFeedbackTraitLaneCuesAttr || 'none'}
            data-card-feedback-trait-lane-primary-audio={primaryTraitLaneAudioCue}
            data-card-feedback-trait-lane-primary-action={cardFeedbackTraitLanePrimaryActionAttr}
            data-card-feedback-trait-lane-primary-screen-cue={primaryTraitLaneScreenCue}
            data-card-feedback-trait-lane-contract={BOARD_MARKER_TRAIT_LANE_CONTRACT}
            data-card-feedback-route-glyphs={cardFeedbackRouteGlyphsAttr || 'none'}
            data-card-feedback-route-glyph-contract={BOARD_MARKER_ROUTE_GLYPH_CONTRACT}
            data-card-feedback-trait-route-intensities={cardFeedbackTraitRouteIntensitiesAttr}
            data-card-feedback-trait-route-tiers={cardFeedbackTraitRouteTiersAttr}
            data-card-feedback-primary-action={cardFeedbackPrimaryActionAttr}
            data-card-feedback-primary-card-cue={cardFeedbackPrimaryCardCueAttr}
            data-card-feedback-trait-payoff-stack={cardFeedbackTraitPayoffStackActive ? 'true' : 'false'}
            data-card-feedback-marker-shape-contract={BOARD_MARKER_SHAPE_CONTRACT}
            data-card-feedback-marker-contract={BOARD_MARKER_READABILITY_CONTRACT}
            data-card-feedback-last-resolution={lastResolutionFeedback}
            data-card-feedback-reduced-motion={reduceMotion ? 'static-state-cues' : 'animated-state-cues'}
            data-chain-opportunity-ready-count={boardChainOpportunity.chainReadyCount}
            data-chain-opportunity-ready-tile-count={boardChainOpportunity.chainReadyTileCount}
            data-chain-opportunity-setup-count={boardChainOpportunity.setupCount}
            data-chain-opportunity-priority={boardChainOpportunity.priorityLabel ?? 'none'}
            data-chain-opportunity-momentum={boardChainOpportunity.momentumLabel ?? 'none'}
            data-chain-opportunity-next-action={boardChainOpportunity.nextActionId}
            data-chain-opportunity-next-action-detail={boardChainOpportunity.nextActionDetail ?? 'none'}
            data-chain-opportunity-next-action-label={boardChainOpportunity.nextActionLabel ?? 'none'}
            data-chain-opportunity-next-action-tone={boardChainOpportunity.nextActionTone}
            data-chain-opportunity-recipes={boardChainRecipeChips.join('|') || 'none'}
            data-trait-interaction-lane-actions={boardTraitInteractionLaneActionMapAttrValue || 'none'}
            data-trait-interaction-lane-map={boardTraitInteractionLaneMapAttrValue || 'none'}
            data-trait-interaction-lane-count={boardTraitInteractionLaneMap.length}
            data-chain-opportunity-target-plan={boardChainOpportunity.targetPlanLabel ?? 'none'}
            data-chain-opportunity-beat-action={boardChainOpportunity.beatSignal?.action ?? 'none'}
            data-chain-opportunity-beat-audio={boardChainOpportunity.beatSignal?.audioCue ?? 'none'}
            data-chain-opportunity-beat-count={boardChainOpportunity.beatSignal?.beatCount ?? 0}
            data-chain-opportunity-beat-cue={boardChainOpportunity.beatSignal?.cue ?? 'none'}
            data-chain-opportunity-beat-screen-cue={boardChainOpportunity.beatSignal?.screenCue ?? 'none'}
            data-chain-opportunity-beat-tier={boardChainOpportunity.beatSignal?.tier ?? 'none'}
            data-chain-opportunity-beat-label={boardChainOpportunity.beatSignal?.label ?? 'none'}
            data-chain-opportunity-callout={boardChainOpportunity.arcadeCallout?.label ?? 'none'}
            data-chain-opportunity-callout-value={boardChainOpportunity.arcadeCallout?.value ?? 'none'}
            data-chain-opportunity-callout-tone={boardChainOpportunity.arcadeCallout?.tone ?? 'none'}
            data-chain-opportunity-milestone-action={boardChainOpportunity.milestoneActionLabel ?? 'none'}
            data-chain-opportunity-milestone-target={boardChainOpportunity.milestoneTargetLabel ?? 'none'}
            data-chain-opportunity-milestone-tone={boardChainOpportunity.milestoneTone ?? 'none'}
            data-chain-opportunity-combo-surge={boardChainOpportunity.comboSurgeLabel ? 'true' : 'false'}
            data-chain-opportunity-selected-followups={boardChainOpportunity.selectedFollowupCount}
            data-chain-opportunity-selected-followup-label={boardChainOpportunity.selectedFollowupLabel ?? 'none'}
            data-chain-sequence-first={boardChainSequenceCue?.first ?? 'none'}
            data-chain-sequence-keep={boardChainSequenceCue?.keep ?? 'none'}
            data-chain-sequence-then={boardChainSequenceCue?.then ?? 'none'}
            data-chain-sequence-tone={boardChainSequenceCue?.tone ?? 'none'}
            data-chain-opportunity-cue={boardChainOpportunity.cue || 'none'}
            data-chain-opportunity-screen-cue={boardChainOpportunity.beatSignal?.screenCue ?? 'none'}
            data-chain-opportunity-target={boardChainOpportunity.nextTarget ?? 'none'}
            data-chain-accessibility-tone={boardChainAccessibilitySummary.tone}
            data-chain-accessibility-ready-count={boardChainAccessibilitySummary.readyCount}
            data-chain-accessibility-followup-count={boardChainAccessibilitySummary.followupCount}
            data-chain-accessibility-surge-count={boardChainAccessibilitySummary.surgeCount}
            data-chain-accessibility-reward-hot-count={boardChainAccessibilitySummary.rewardHotCount}
            data-chain-accessibility-setup-count={boardChainAccessibilitySummary.setupCount}
            data-chain-accessibility-primary-line={boardChainAccessibilitySummary.primaryLine}
            data-chain-accessibility-secondary-line={boardChainAccessibilitySummary.secondaryLine ?? 'none'}
            data-trait-mode-tone={boardTraitModeCue?.tone ?? 'none'}
            data-trait-mode-value={boardTraitModeCue?.value ?? 'none'}
            data-trait-mode-detail={boardTraitModeCue?.detail ?? 'none'}
            data-pickup-opportunity-count={boardPickupOpportunity.count}
            data-pickup-opportunity-focus={boardPickupOpportunityFocus}
            data-pickup-sequence-first={boardPickupOpportunity.sequenceCue?.first ?? 'none'}
            data-pickup-sequence-keep={boardPickupOpportunity.sequenceCue?.keep ?? 'none'}
            data-pickup-sequence-then={boardPickupOpportunity.sequenceCue?.then ?? 'none'}
            data-pickup-sequence-tone={boardPickupOpportunity.sequenceCue?.tone ?? 'none'}
            data-pickup-opportunity-tile-count={boardPickupOpportunity.tileCount}
            data-opportunity-best-id={boardBestOpportunity?.id ?? 'none'}
            data-opportunity-best-action={boardBestOpportunity?.action ?? 'none'}
            data-opportunity-best-label={boardBestOpportunity?.label ?? 'none'}
            data-opportunity-best-value={boardBestOpportunity?.value ?? 'none'}
            data-opportunity-best-detail={boardBestOpportunity?.detail ?? 'none'}
            data-opportunity-best-tone={boardBestOpportunity?.tone ?? 'none'}
            data-opportunity-best-impact-cue={boardBestOpportunity?.impactCue ?? 'none'}
            data-opportunity-best-heat={boardBestOpportunityHeat}
            data-opportunity-best-beats={boardBestOpportunityBeatCount}
            data-opportunity-best-audio={boardBestOpportunity ? boardOpportunityAudioCue(boardBestOpportunity) : 'none'}
            data-opportunity-best-screen-cue={boardBestOpportunity ? boardOpportunityScreenCue(boardBestOpportunity) : 'none'}
            data-opportunity-payoff-stack={boardPayoffStack?.value ?? 'none'}
            data-opportunity-payoff-stack-action={boardPayoffStack?.action ?? 'none'}
            data-opportunity-payoff-crescendo-audio={
                boardPayoffStack ? boardPayoffStackCrescendoAudioCue(boardPayoffStack.crescendo.tier) : 'none'
            }
            data-opportunity-payoff-crescendo-beats={boardPayoffStack?.crescendo.beatCount ?? 0}
            data-opportunity-payoff-crescendo-cue={boardPayoffStack?.crescendo.screenCue ?? 'none'}
            data-opportunity-payoff-crescendo-screen-cue={boardPayoffStack?.crescendo.screenCue ?? 'none'}
            data-opportunity-payoff-crescendo-tier={boardPayoffStack?.crescendo.tier ?? 'none'}
            data-opportunity-payoff-stack-cue={boardPayoffStack?.cue ?? 'none'}
            data-opportunity-payoff-first-cue={boardPayoffStack?.nextCue ?? 'none'}
            data-opportunity-payoff-keep-cue={boardPayoffStack?.sequence.keep ?? 'none'}
            data-opportunity-payoff-sequence-cue={boardPayoffStack?.sequenceCue ?? 'none'}
            data-opportunity-payoff-sequence-first={boardPayoffStack?.sequence.first ?? 'none'}
            data-opportunity-payoff-sequence-keep={boardPayoffStack?.sequence.keep ?? 'none'}
            data-opportunity-payoff-sequence-then={boardPayoffStack?.sequence.then ?? 'none'}
            data-opportunity-payoff-stack-tone={boardPayoffStack?.tone ?? 'none'}
            data-opportunity-compass-count={boardOpportunityCompassRows.length}
            data-opportunity-lane-actions={boardOpportunityLaneActionMapAttrValue}
            data-opportunity-lane-map={boardOpportunityLaneMapAttrValue}
            data-opportunity-lane-count={boardOpportunityLaneMapRows.length}
            data-opportunity-lane-label={boardOpportunityLaneMapRows[0]?.label ?? 'none'}
            data-card-feedback-visible-trait-preview-count={cardFeedbackVisibleTraitPreviewCount}
            data-selected-tile-count={board.flippedTileIds.length}
            {...(pickableHiddenSlotsAttr != null ? { 'data-e2e-pickable-hidden-slots': pickableHiddenSlotsAttr } : {})}
            data-hidden-tile-count={hiddenTileCount}
            data-hidden-slots={hiddenSlotsAttr}
            {...(devE2ePairPositionsJson ? { 'data-e2e-pair-positions': devE2ePairPositionsJson } : {})}
            data-shuffle-animating={boardMotionAnimating ? 'true' : 'false'}
            data-board-pan-x={renderedViewportState.panX.toFixed(4)}
            data-board-pan-y={renderedViewportState.panY.toFixed(4)}
            data-board-zoom={renderedViewportState.zoom.toFixed(4)}
            data-gesture-active={gestureActive ? 'true' : 'false'}
            {...{ [REG105_DATA_DAIS]: 'v1' }}
            data-mobile-camera-mode={cameraViewportMode ? 'true' : 'false'}
            data-selection-suppressed={selectionSuppressed ? 'true' : 'false'}
            data-testid="tile-board-frame"
            ref={frameRef}
            style={mergedFrameStyle}
        >
            <div className={styles.srBoardLive} aria-live="polite" data-testid="tile-board-live-region">
                {boardLiveMessage}
            </div>
            {/* The pass. It does not block: the board is face down after a miss, so there is
                nothing to hide and nothing to click through — it clears when the next player
                flips. A modal here would put an extra press between every single turn. */}
            {handoffSeatLabel ? (
                <div
                    aria-live="polite"
                    className={styles.passHandoff}
                    data-testid="board-pass-handoff"
                    role="status"
                >
                    <span className={styles.passHandoffTitle}>{PASS_AND_PLAY_COPY.handoffTitle(handoffSeatLabel)}</span>
                    <span className={styles.passHandoffBody}>{PASS_AND_PLAY_COPY.handoffBody}</span>
                </div>
            ) : null}
            {!baselineWebGl ? (
                <div className={styles.webglRequired} data-testid="tile-board-webgl-required">
                    {COMPONENT_PROSE.tileBoardThisGameRequiresWebgl}
                </div>
            ) : (
                <div
                    aria-label={DNG065_BOARD_APPLICATION_LABEL}
                    className={styles.boardCanvasApplication}
                    data-testid="tile-board-application"
                    // The card the arrow keys stand on (the ring the scene draws), for a keyboard test to steer by.
                    data-focused-tile-id={boardApplicationFocused && focusedTileId ? focusedTileId : undefined}
                    onBlur={handleBoardApplicationBlur}
                    onFocus={handleBoardApplicationFocus}
                    onKeyDown={handleBoardApplicationKeyDown}
                    ref={boardAppRef}
                    role="application"
                    // A cleared floor has nothing to press, and its beat and route choice sit over
                    // the board: Tab goes to those, not to a board under them.
                    tabIndex={runStatus === 'levelComplete' ? -1 : 0}
                >
                    <div
                        className={styles.stage}
                        data-testid="tile-board-stage-shell"
                        {...{ [REG105_DATA_STAGEVIEW]: 'v1' }}
                        ref={stageRef}
                        style={{ touchAction: REG103_BOARD_TOUCH_ACTION }}
                    >
                        {gpuSurfaceLost ? (
                            <div className={styles.webglSceneError} data-testid="tile-board-gpu-lost" role="alert">
                                {COMPONENT_PROSE.tileBoardWebglContextWasLost}
                            </div>
                        ) : null}
                        {/*
                          * Not on the run's first board: the run's loading screen has just done this
                          * job, and a second loading motif after it read as loading twice (recorded
                          * 2026-10-16). The scene still waits hidden and comes in dealing.
                          */}
                        {(effectivePreStage === 'loading' || veilLeaving) && settledEntranceKey !== null && baselineWebGl && !gpuSurfaceLost ? (
                            <TileBoardPrestageOverlay cardCount={PRESTAGE_CARD_COUNT} leaving={effectivePreStage !== 'loading'} />
                        ) : null}
                        <TileBoardErrorBoundary fallback={sceneErrorFallback}>
                            <div className={styles.scene} data-testid="tile-board-stage"
                                data-element-ground={(board.elementalGround ?? []).map((cell) => cell ?? '-').join(',')}
                                data-element-ground-cells={(board.elementalGround ?? []).filter(Boolean).length}
                                data-element-cast-power={board.elementCast?.power ?? 0}
                                data-element-cast-contacts={board.elementCast?.contacts.length ?? 0}>
                                <Canvas
                                    aria-hidden
                                    className={styles.canvas}
                                    dpr={dpr}
                                    key={`${canvasContext.key}${pixelArt ? ':pixel' : ''}`}
                                    gl={{
                                        alpha: true,
                                        antialias: pixelArt ? false : canvasContext.antialias,
                                        powerPreference: glPowerPreference,
                                        premultipliedAlpha: false
                                    }}
                                    onCreated={({ gl }) => {
                                        applyShaderErrorChecks(gl);
                                        handleCanvasCreated(gl.domElement as HTMLCanvasElement);
                                    }}
                                    shadows={false}
                                    camera={{ fov: 42, near: 0.1, far: 100, position: [0, 0, 10.5] }}
                                >
                                    {pixelArt ? <PixelPalettePass /> : null}
                                    <TileBoardScene
                                        allowGambitThirdFlip={allowGambitThirdFlip}
                                        zoneFlipCapacity={zoneFlipCapacity}
                                        board={board}
                                        cardHeat={cardHeat}
                                        combo={combo}
                                        comboTheme={comboTheme}
                                        boardViewport={renderedViewportState}
                                        compact={compact}
                                        cursedPairKey={cursedPairKey}
                                        dimmedTileIds={dimmedTileIds}
                                        stickyBlockedTileId={stickyBlockedTileId}
                                        focusedTileId={boardApplicationFocused ? focusedTileId : null}
                                        graphicsQuality={graphicsQuality}
                                        wardPairKey={wardPairKey}
                                        bountyPairKey={bountyPairKey}
                                        debugPeekActive={debugPeekActive}
                                        fieldTiltRef={fieldTiltRef}
                                        hoverTiltRef={hoverTiltRef}
                                        interactionSuppressed={selectionSuppressed}
                                        interactive={interactive}
                                        nBackAnchorPairKey={nBackAnchorPairKey}
                                        nBackMutatorActive={nBackMutatorActive}
                                        onTilePick={handleTileSelect}
                                        onTileHover={handleTileHover}
                                        onViewportMetricsChange={handleStageViewportChange}
                                        pairProximityHintsEnabled={pairProximityHintsEnabled}
                                        seenMarkTileIds={seenMarkTileIds}
                                        peekRevealedTileIds={peekRevealedTileIds}
                                        pinnedTileIds={pinnedTileIds}
                                        previewActive={previewActive}
                                        ref={sceneHandleRef}
                                        reduceMotion={reduceMotion}
                                        motionParallaxSuppressed={motionParallaxSuppressed}
                                        runStatus={runStatus}
                                        boardEntranceMotionBudgetMs={boardEntranceMotionBudgetMs}
                                        boardEntranceMotionDeadlineMs={boardEntranceMotionDeadlineMs}
                                        boardEntranceStaggerTileCount={boardEntranceStaggerTileCount}
                                        shuffleMotionBudgetMs={shuffleMotionBudgetMs}
                                        shuffleMotionDeadlineMs={shuffleMotionDeadlineMs}
                                        shuffleStaggerTileCount={shuffleStaggerTileCount}
                                        showTutorialPairMarkers={showTutorialPairMarkers}
                                        onboardingTargetTileIds={onboardingTargetTileIds}
                                        silhouetteDuringPlay={silhouetteDuringPlay}
                                        wideRecallInPlay={wideRecallInPlay}
                                        shiftingSpotlightActive={shiftingSpotlightActive}
                                        peekPowerVisualActive={peekPowerVisualActive}
                                        clumpReadNextTileIds={clumpReadNextTileIds}
                                        clumpReadTileIds={clumpReadTileIds}
                                        peekEligibleTileIds={peekEligibleTileIds}
                                        tileSwapPowerVisualActive={tileSwapPowerVisualActive}
                                        tileSwapEligibleTileIds={tileSwapEligibleTileIds}
                                        tileSwapFirstTileId={tileSwapFirstTileId}
                                        selectedTraitFollowupTileIds={selectedTraitFollowupTileIds}
                                        traitRouteTargetTileIds={traitRouteTargetTileIds}
                                        pinModeBoardHintActive={pinModeBoardHintActive}
                                    />
                                </Canvas>
                                {pixelArt ? <PixelPowderLayer /> : null}
                            </div>
                        </TileBoardErrorBoundary>

                    </div>
                </div>
            )}
        </div>
    );
});

TileBoard.displayName = 'TileBoard';

export default TileBoard;
