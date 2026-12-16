import { useFrame, useThree } from '@react-three/fiber';
import { createBoardTextureWarmupQueue, uploadBoardTileTextures } from './tileTextureWarmup';
import { advanceToNextLevel } from '../../shared/next-floor-transition-rules';
import { useAppStore } from '../store/useAppStore';
import { noteRisenCards } from './tileRise';
import { prewarmPairProximityBadges } from './pairProximityBadges';
import { prewarmCardBackShaders, prewarmElementCardTextures } from './ElementCardBack';
import { prewarmCardElementFxShaders } from './cardElementFx';
import { prewarmCardDepartureShaders } from './cardDepartureWorld';
import { prewarmCardFaceOverlayShaders } from './cardDissolveMaterial';
import { finishShaderProgramsOffFrame } from './shaderFirstUse';
import { prewarmCardShardShaders } from './cardShardSystem';
import { prewarmDistantCardPageShaders } from './distantCardPage';
import { buildCardProgramKeeperRow } from './cardProgramKeeper';
import { prewarmRealmTileMarks, realmTileMarkWarmupSteps } from './realmTileMarkTextures';
import {
    forwardRef,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    type MutableRefObject
} from 'react';
import {
    type Group,
    type Mesh,
    type Scene,
    type Texture
} from 'three';
import type { BoardState, GraphicsQualityPreset, RunStatus } from '../../shared/contracts';
import {
    CARD_PLANE_HEIGHT,
    CARD_PLANE_WIDTH,
    TILE_SPACING
} from './tileShatter';
import type { TiltVector } from '../platformTilt/platformTiltTypes';
import { RENDERER_THEME } from '../styles/theme';
import {
    boardWebglPerfSampleAccumulatePhases,
    boardWebglPerfSampleEnabled,
    boardWebglPerfSampleVerboseEnabled
} from '../dev/boardWebglPerfSample';
import { readTileStepLegacy } from '../dev/legacy/tileStepLegacy';
import { shouldApplyTileFieldParallax } from './tileFieldTilt';
import {
    getResolvingMatchWaveKey
} from './tileResolvingSelection';
import { createRafCoalescedViewportNotifier, type TileBoardViewportState } from './tileBoardViewport';
import { gameplayRenderQualityProfile } from './gameplayRenderProfile';
import { TileBoardSceneLights } from './TileBoardSceneLights';
import {
    type TileHoverTiltState
} from './TileBezel';
import {
    TileBezelFrameRegistryContext,
    TilePickMeshRegistryContext
} from './tileBoardSceneRegistries';
import {
    type TileBoardRuneFieldUniformTarget
} from './tileBoardRuneField';
import { buildTileBoardSceneModel } from './tileBoardSceneModel';
import {
    advanceBoardTrauma,
    BOARD_TRAUMA_AT_START,
    type BoardTraumaMemory,
    readBoardTrauma,
    sampleTraumaShake,
    TRAUMA_STAGE_UP
} from './boardTrauma';
import { comboHeatLevels, heatThemeById, type ComboHeatThemeId } from '../../shared/combo-heat-rules';
import { isLegendaryBreak, pushInDamping, pushInTarget } from './legendaryPushIn';
import { setBoardRuneFieldPalette } from './boardRuneFieldMaterial';
import {
    applyInitialTileBoardViewportMotionState,
    computeInitialTileBoardViewportMotionState,
    type TileBoardPanState
} from './tileBoardViewportMotionState';
import {
    useTileBoardItemRegistry
} from './tileBoardRegistry';
import type { TileBezelFrameBag } from './tileBoardFrameBag';
import { advanceTileBezelFrame } from './tileBoardFrameAdvance';
import { useSceneEffectTier } from '../hooks/useSceneEffectTier';
import { getAllCardIllustrationUrls } from '../cardFace/cardIllustrationRegistry';
import { preloadCardIllustrationImages } from '../cardFace/cardIllustrationImages';
import { useTileBoardTextureRevision } from './useTileBoardTextureRevision';
import { runTileBoardSceneFrame } from './tileBoardSceneFrame';
import { TileBoardSceneBoardGroup } from './TileBoardSceneBoardGroup';
import { tapItemImpact } from '../input/touchHaptics';
import { ITEM_EFFECT_TRAUMA, METEOR_IMPACT_DELAY_SECONDS, useItemEffectChannel } from './itemEffects';
import { createHitStopClock, ITEM_HIT_STOP_SECONDS } from './meteorImpactMotion';
import { getTileBoardCardWindow } from './tileBoardCardWindow';
import { DistantCards } from './DistantCards';
import { reserveTileTextureCards, retainTileTextureWorkingSet, setCurrentTileFaceHeight } from './tileTextures';
import { cardFaceHeightFor, currentCardFaceView } from './cardFaceDetail';
import { predictReflowedBoardShape } from './tileBoardResponsiveLayout';
import { isNextFloorWarmupHurried, setBoardWarmupPending, setNextFloorWarmupPending } from './nextFloorWarmupState';
import { useTileBoardSceneResources } from './useTileBoardSceneResources';
import {
    useTileBoardSceneImperativeHandle,
    type TileBoardSceneHandle
} from './useTileBoardSceneImperativeHandle';

export type { TileHoverTiltState } from './TileBezel';

/** FX-006 / HOVER_DOM_WEBGL_TOKENS: border emphasis -> warm tint lerp (~20% toward `#fff0d4` in sRGB mix space). */
const EMPTY_TILE_IDS: ReadonlySet<string> = new Set();
/** Emissive base (theme `goldBright`); intensity scaled by graphics quality when DOM-hover-parity applies. */
/** Matched face tint on `low` only (no ember-rim shader); medium+ relies on the edge effect + neutral card albedo. */
/** CARD-018: warm pin read blended on top of resolving face tints. */
/** `n_back_anchor` presentation mutator - forward-read cyan (matches theme `cyanBright`). */
/** `wide_recall` - cooler, slightly desaturated face during play. */
interface TileBoardSceneProps {
    board: BoardState;
    /** Chain meter fill, 0..1: how hard the card backs burn. */
    cardHeat?: number;
    /** The run's combo, for the effects that scale with it. */
    combo?: number;
    comboTheme?: ComboHeatThemeId;
    boardViewport: TileBoardViewportState;
    compact: boolean;
    debugPeekActive: boolean;
    fieldTiltRef: MutableRefObject<TiltVector>;
    hoverTiltRef: MutableRefObject<TileHoverTiltState>;
    interactionSuppressed: boolean;
    interactive: boolean;
    onTilePick: (tileId: string) => void;
    /** A hidden tile under the pointer, or null when the pointer leaves it; the clump read follows it. */
    onTileHover?: (tileId: string | null) => void;
    onViewportMetricsChange: (viewport: { width: number; height: number }) => void;
    pinnedTileIds: string[];
    previewActive: boolean;
    reduceMotion: boolean;
    /** From `usePlatformTiltField` / `useParallaxMotionSuppressed` - must gate field parallax with `shouldApplyTileFieldParallax`. */
    motionParallaxSuppressed: boolean;
    runStatus: RunStatus;
    peekRevealedTileIds?: string[];
    cursedPairKey?: string | null;
    wardPairKey?: string | null;
    bountyPairKey?: string | null;
    /** Wall-clock ms; while `now < deadline`, tile groups ease XY toward layout targets (shuffle). */
    shuffleMotionDeadlineMs: number;
    /** Motion budget that produced `shuffleMotionDeadlineMs` (FX-013 staggered deal-Z). */
    shuffleMotionBudgetMs: number;
    /** Tile count used for `computeShuffleMotionBudgetMs` when shuffle started (reading-order stagger). */
    shuffleStaggerTileCount: number;
    /** New-board deal-in window (exclusive with shuffle XY motion - shuffle wins). */
    boardEntranceMotionDeadlineMs: number;
    boardEntranceMotionBudgetMs: number;
    boardEntranceStaggerTileCount: number;
    /** Hidden tiles to de-emphasize when focus-assist is on (matches 2D `.tileFocusDim`). */
    dimmedTileIds?: ReadonlySet<string>;
    /** When true with two flips, allow picking a third tile (gambit) instead of locking hidden tiles. */
    allowGambitThirdFlip?: boolean;
    /** Cards a Zone lets stand face up at once (`zone-rules.ts`); 0 outside one. */
    zoneFlipCapacity?: number;
    /** PERF-007: caps texture anisotropy vs device max. */
    graphicsQuality?: GraphicsQualityPreset;
    /** Keyboard focus ring target - only set while the board application region is actually focused (see `TileBoard`; WebGL canvas is `aria-hidden`, SR uses the app region + live region). */
    focusedTileId?: string | null;
    /** Manhattan distance-to-pair badge on flipped tiles (assist). */
    pairProximityHintsEnabled?: boolean;
    /** Mark seen cards (`seenCards.ts`): the face-down cards that wear the seen mark. */
    seenMarkTileIds?: readonly string[];
    /** Active tutorial only: show pair-index badges on the prompted pair's hidden backs. */
    showTutorialPairMarkers?: boolean;
    onboardingTargetTileIds?: readonly string[];
    /** Presentation mutators: match `GameScreen` / `TileBoard` props (forwarded for WebGL parity). */
    wideRecallInPlay?: boolean;
    silhouetteDuringPlay?: boolean;
    nBackAnchorPairKey?: string | null;
    nBackMutatorActive?: boolean;
    shiftingSpotlightActive?: boolean;
    peekPowerVisualActive?: boolean;
    peekEligibleTileIds?: ReadonlySet<string>;
    clumpReadNextTileIds?: ReadonlySet<string>;
    clumpReadTileIds?: ReadonlySet<string>;
    tileSwapPowerVisualActive?: boolean;
    tileSwapEligibleTileIds?: ReadonlySet<string>;
    tileSwapFirstTileId?: string | null;
    pinModeBoardHintActive?: boolean;
    selectedTraitFollowupTileIds?: readonly string[];
    traitRewardHotTileIds?: readonly string[];
    traitRouteTargetTileIds?: readonly string[];
    /** `sticky_fingers`: tile id at `stickyBlockIndex` while the next opening flip is restricted. */
    stickyBlockedTileId?: string | null;
}

export type { TileBoardSceneHandle } from './useTileBoardSceneImperativeHandle';

/** Per frame, for the next floor's textures: a third of a 60 fps frame, so the beat keeps its rate. */
const NEXT_FLOOR_WARMUP_FRAME_BUDGET_MS = 5;
/** Once the beat has played and holds only for the warm-up (`nextFloorWarmupState.ts`). */
const NEXT_FLOOR_WARMUP_HURRIED_BUDGET_MS = 12;
/** Per frame for the board's own textures under the veil, where only the composited deck moves. */
const BOARD_WARMUP_FRAME_BUDGET_MS = 12;
const CARD_WIDTH = CARD_PLANE_WIDTH;
const CARD_HEIGHT = CARD_PLANE_HEIGHT;
const EMPTY_SEEN_MARK_TILE_IDS: readonly string[] = [];
const TileBoardScene = forwardRef<TileBoardSceneHandle, TileBoardSceneProps>(({
    board,
    cardHeat = 0,
    combo = 0,
    comboTheme,
    boardViewport,
    compact,
    debugPeekActive,
    fieldTiltRef,
    hoverTiltRef,
    interactionSuppressed,
    interactive,
    onTilePick,
    onTileHover,
    onViewportMetricsChange,
    pinnedTileIds,
    previewActive,
    reduceMotion,
    motionParallaxSuppressed,
    runStatus,
    peekRevealedTileIds = [],
    cursedPairKey = null,
    wardPairKey = null,
    bountyPairKey = null,
    shuffleMotionDeadlineMs,
    shuffleMotionBudgetMs,
    shuffleStaggerTileCount,
    boardEntranceMotionDeadlineMs = 0,
    boardEntranceMotionBudgetMs = 0,
    boardEntranceStaggerTileCount = 0,
    dimmedTileIds,
    allowGambitThirdFlip = false,
    zoneFlipCapacity = 0,
    graphicsQuality = 'medium',
    focusedTileId = null,
    pairProximityHintsEnabled = true,
    seenMarkTileIds = EMPTY_SEEN_MARK_TILE_IDS,
    wideRecallInPlay = false,
    silhouetteDuringPlay = false,
    nBackAnchorPairKey = null,
    nBackMutatorActive = false,
    showTutorialPairMarkers = false,
    onboardingTargetTileIds,
    shiftingSpotlightActive = false,
    peekPowerVisualActive = false,
    peekEligibleTileIds = EMPTY_TILE_IDS,
    clumpReadNextTileIds = EMPTY_TILE_IDS,
    clumpReadTileIds = EMPTY_TILE_IDS,
    tileSwapPowerVisualActive = false,
    tileSwapEligibleTileIds = EMPTY_TILE_IDS,
    tileSwapFirstTileId = null,
    pinModeBoardHintActive = false,
    selectedTraitFollowupTileIds = [],
    traitRewardHotTileIds = [],
    traitRouteTargetTileIds = [],
    stickyBlockedTileId = null
}: TileBoardSceneProps, ref) => {
    const { camera, gl, scene, viewport, size } = useThree();
    /*
     * Before a floor's first frame: every texture its tiles will use - backs, and faces in all three
     * face-up states - is on the GPU, and the scene's shaders are compiled. The first floor's
     * textures were drawn behind the loading screen; a later floor's are drawn here, in the floor
     * transition, rather than on its first reveal, first match and first miss (`tileTextureWarmup`).
     */
    const warmedFloorRef = useRef<string | null>(null);
    const boardWarmupRef = useRef<((budgetMs: number) => boolean) | null>(null);
    // The floor's face detail, chosen once per floor from how large its cards stand on screen; a
    // pinch, a resize or the reflow a new floor gets as it mounts does not re-bake every face
    // (`cardFaceDetail.ts`). Judged on the shape the board is reflowed to, as the clear's warm-up
    // judged it, so the faces baked then are the ones used.
    const faceHeight = useMemo(
        () => cardFaceHeightFor(predictReflowedBoardShape(board), currentCardFaceView(), graphicsQuality),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [board.level, board.tiles.length, board.colossus?.form, graphicsQuality]
    );
    useLayoutEffect(() => () => {
        warmedFloorRef.current = null;
        boardWarmupRef.current = null;
        setBoardWarmupPending(false);
        prewarmRealmTileMarks([]);
        reserveTileTextureCards(new Set());
    }, []);
    useLayoutEffect(() => {
        const hasLiveCards = board.tiles.some(tile => tile.state !== 'matched' && tile.state !== 'removed');
        const key = `${board.level}:${board.tiles.length}:${graphicsQuality}:${hasLiveCards}`;
        if (warmedFloorRef.current === key) return;
        warmedFloorRef.current = key;
        if (!hasLiveCards) {
            prewarmRealmTileMarks([]);
            return;
        }
        setCurrentTileFaceHeight(faceHeight);
        if (reduceMotionRef.current) {
            // No veil to wait under: the board shows at once, so everything goes up now.
            uploadBoardTileTextures(board, graphicsQuality, (texture) => gl.initTexture(texture), faceHeight);
        } else {
            // What the clear's warm-up left undone goes up under the veil, a slice a frame.
            const step = createBoardTextureWarmupQueue(board, graphicsQuality, (texture) => gl.initTexture(texture), faceHeight);
            const done = step(BOARD_WARMUP_FRAME_BUDGET_MS);
            boardWarmupRef.current = done ? null : step;
            setBoardWarmupPending(!done);
        }
        // This board's cards are the working set now; what was set aside for it is no longer special.
        reserveTileTextureCards(new Set());
        prewarmPairProximityBadges(board.columns + board.rows);
        prewarmElementCardTextures((texture) => gl.initTexture(texture));
        prewarmRealmTileMarks(board.tiles, (texture) => gl.initTexture(texture));
        try {
            const compiled = new Set(gl.compile(scene, camera));
            const warm = (stand: Scene): void => {
                for (const material of gl.compile(stand, camera, scene)) compiled.add(material);
            };
            // Card backs join the scene only once the faces go down: compile theirs now too.
            prewarmCardBackShaders(warm);
            // And the shaders a match's departure draws with, so the first matches do not link them.
            prewarmCardElementFxShaders(warm);
            prewarmCardDepartureShaders(warm);
            // And the pieces a card breaks into, which the first break linked mid-match.
            prewarmCardShardShaders(warm);
            // And the atlas pages' program, which a rebuild of the pages freed and linked again mid-match.
            prewarmDistantCardPageShaders(warm);
            // And the face illustration's, which sits hidden with the faces until the first flip.
            prewarmCardFaceOverlayShaders(warm);
            // Compiled is not linked: read each program once it is, before the first flip or match draws it.
            finishShaderProgramsOffFrame(gl, compiled);
        } catch {
            // Shaders still compile on first use.
        }
    }, [board, camera, faceHeight, gl, graphicsQuality, scene]);
    // Performance study seam (`dev/perfSeam.ts`): the board's renderer and scene, for finding which
    // programs play links. Only in a build made with VITE_PERF_SEAM=1.
    useLayoutEffect(() => {
        if (import.meta.env.VITE_PERF_SEAM === '1') {
            (window as unknown as { __memoryDungeonBoardGl?: unknown }).__memoryDungeonBoardGl = { gl, scene };
        }
    }, [gl, scene]);
    /*
     * The NEXT floor, during this one's clear: the board it will deal is already decided
     * (`advanceToNextLevel` is a pure step from the clear), so its faces are drawn and uploaded a
     * texture at a time under a frame budget while the beat plays, rather than all in the frame that
     * mounts it - an 830ms stall at the top of every floor (`createBoardTextureWarmupQueue`).
     */
    // The Hold's seeds (`HoldSeeds.tsx`): the cells a held pair left, read off the run like the warm-up below.
    const heldSeedIds = useAppStore((state) => state.run?.heldSeedIds);
    // Layers: the cards that rose since the last board climb into their cells (`tileRise.ts`).
    const lastBoardForRise = useRef<BoardState | null>(null);
    useEffect(() => {
        noteRisenCards(lastBoardForRise.current, board);
        lastBoardForRise.current = board;
    }, [board]);
    const nextFloorWarmupRef = useRef<((budgetMs: number) => boolean) | null>(null);
    useEffect(() => {
        if (runStatus !== 'levelComplete') return undefined;
        const run = useAppStore.getState().run;
        if (!run || run.status !== 'levelComplete') return undefined;
        let nextBoard: BoardState | null = null;
        try {
            // In the shape it will be reflowed to as it mounts, so its faces are baked at its own detail.
            const dealt = advanceToNextLevel(run).board;
            nextBoard = dealt ? predictReflowedBoardShape(dealt) : null;
        } catch {
            return undefined;
        }
        if (!nextBoard || nextBoard === run.board) return undefined;
        reserveTileTextureCards(new Set(nextBoard.tiles.map((tile) => tile.id)));
        const upload = (texture: Texture) => gl.initTexture(texture);
        const faces = createBoardTextureWarmupQueue(nextBoard, graphicsQuality, upload, cardFaceHeightFor(nextBoard, currentCardFaceView(), graphicsQuality));
        // Then the marks both floors wear - this one's are still on screen under the beat.
        const marks = realmTileMarkWarmupSteps([...(run.board?.tiles ?? []), ...nextBoard.tiles], upload);
        let facesDone = false;
        setNextFloorWarmupPending(true);
        nextFloorWarmupRef.current = (budgetMs) => {
            const started = performance.now();
            if (!facesDone) facesDone = faces(budgetMs);
            if (!facesDone) return false;
            while (performance.now() - started < budgetMs) {
                if (marks.next().done) return true;
            }
            return false;
        };
        return () => {
            nextFloorWarmupRef.current = null;
            setNextFloorWarmupPending(false);
        };
    }, [gl, graphicsQuality, runStatus]);
    useFrame(() => {
        const boardStep = boardWarmupRef.current;
        if (boardStep?.(BOARD_WARMUP_FRAME_BUDGET_MS)) {
            boardWarmupRef.current = null;
            setBoardWarmupPending(false);
        }
        const step = nextFloorWarmupRef.current;
        if (!step) return;
        if (step(isNextFloorWarmupHurried() ? NEXT_FLOOR_WARMUP_HURRIED_BUDGET_MS : NEXT_FLOOR_WARMUP_FRAME_BUDGET_MS)) {
            nextFloorWarmupRef.current = null;
            setNextFloorWarmupPending(false);
        }
    });
    const { colors } = RENDERER_THEME;
    const sceneRenderQuality = gameplayRenderQualityProfile(graphicsQuality);
    const tileFieldParallaxEnabled = useMemo(
        () => shouldApplyTileFieldParallax({ motionParallaxSuppressed, reduceMotion }),
        [motionParallaxSuppressed, reduceMotion]
    );
    const resolvingMatchWaveKey = useMemo(
        () => getResolvingMatchWaveKey(board, runStatus),
        [board, runStatus]
    );
    /*
     * The shake, on the trauma model (`boardTrauma.ts`). Read off the board the same way the match
     * wave key is, so no event has to be threaded from the store through six components; integrated
     * in the frame below, where the clock this game slows and holds on a Fever break already lives.
     */
    const boardTraumaReading = useMemo(() => readBoardTrauma(board, runStatus), [board, runStatus]);
    // The big shot (`legendaryPushIn.ts`): a break at Legendary pushes the camera in and lets it settle.
    const pushRemovedRef = useRef<number | null>(null);
    const pushStartRef = useRef<number | null>(null);
    const pushCountRef = useRef(0);
    const boardTraumaRef = useRef(0);
    const boardTraumaMemoryRef = useRef<BoardTraumaMemory>(BOARD_TRAUMA_AT_START);
    /*
     * The combo heat (`combo-heat-rules.ts`): breaks shake harder the hotter it is, and a stage
     * reached is a hit of its own. The stage is read off the combo prop's rising edge - a board
     * that mounts already Blazing takes no hit, the turn that gets there does.
     */
    const comboHeatNow = comboHeatLevels(combo);
    const comboStageSeenRef = useRef<number | null>(null);
    const traumaPulseRef = useRef(0);
    // Items land on the board (`itemEffects.ts`): a bomb, a meteor, a shuffle each add their trauma,
    // a meteor's when the rock lands; a bomb and a meteor hold the board's clock at the hit
    // (`meteorImpactMotion.ts`), the meteor twice as long.
    const visualTime = useRef(0);
    const hitStop = useMemo(() => createHitStopClock(), []);
    const delayedTraumaRef = useRef<{ at: number; amount: number }[]>([]);
    const reduceMotionRef = useRef(reduceMotion);
    useLayoutEffect(() => {
        reduceMotionRef.current = reduceMotion;
    }, [reduceMotion]);
    useEffect(
        () =>
            useItemEffectChannel.subscribe((state, before) => {
                if (state.serial === before.serial) return;
                for (const effect of state.latest) {
                    const landsIn = effect.kind === 'meteor' && !reduceMotionRef.current ? METEOR_IMPACT_DELAY_SECONDS : 0;
                    if (landsIn > 0) delayedTraumaRef.current.push({ at: visualTime.current + landsIn, amount: ITEM_EFFECT_TRAUMA[effect.kind] });
                    else {
                        traumaPulseRef.current += ITEM_EFFECT_TRAUMA[effect.kind];
                        tapItemImpact(reduceMotionRef.current, ITEM_EFFECT_TRAUMA[effect.kind]);
                    }
                    const stop = ITEM_HIT_STOP_SECONDS[effect.kind];
                    if (stop && !reduceMotionRef.current) hitStop.hold(visualTime.current + landsIn, stop);
                }
            }),
        [hitStop]
    );
    useEffect(() => {
        const seen = comboStageSeenRef.current;
        comboStageSeenRef.current = comboHeatNow.stageIndex;
        if (seen !== null && comboHeatNow.stageIndex > seen && comboHeatNow.stageIndex >= 2) {
            traumaPulseRef.current += TRAUMA_STAGE_UP;
        }
    }, [comboHeatNow.stageIndex]);
    const boardPanRef = useRef<TileBoardPanState>({ x: boardViewport.panX, y: boardViewport.panY });
    const totalColumns = board.columns;
    const totalRows = board.rows;
    const textureRevision = useTileBoardTextureRevision();
    /*
     * The painted face panels are what the card faces are made of, and the board is the only screen
     * that needs them. The startup preload warms them at the end of a chain of three loads behind
     * the intro, latched by a flag that stays set even if that scheduled warm is cancelled — so a
     * skipped or interrupted intro left the art undownloaded and every face fell back to the
     * procedural shell for the session. The board asks directly instead; the loader dedupes per URL,
     * so arriving second costs nothing.
     */
    useEffect(() => {
        void preloadCardIllustrationImages(getAllCardIllustrationUrls()).catch(() => undefined);
    }, []);
    // The card backs' moving light is the streak's feedback; only a machine on the full scene tier
    // drives it per frame (`getSceneEffectTier`), which is the same call the backdrops make.
    const cardGlowAnimated = useSceneEffectTier(graphicsQuality, reduceMotion) === 'full';

    const tileStepLegacy = useMemo(() => readTileStepLegacy(), []);
    const hostConsolidatesTileFrames = !tileStepLegacy;
    const cardWindow = useMemo(() => getTileBoardCardWindow(board, compact, boardViewport,
        viewport, size.height), [board, compact, boardViewport, viewport, size.height]);
    useEffect(() => {
        retainTileTextureWorkingSet(new Set(cardWindow.detailed.map(index => board.tiles[index]!.id)));
        Object.assign(gl.domElement.dataset, { detailedCards: String(cardWindow.detailed.length), distantCards: String(cardWindow.distant.length),
            visibleCards: String(cardWindow.visible.length), logicalCards: String(board.tiles.length) });
    }, [board, cardWindow, gl]);
    useEffect(() => () => retainTileTextureWorkingSet(new Set()), []);
    // On a board of atlas pages, one face-down card never shown keeps a detailed card's programs
    // compiled with the board and alive while the window's cards come and go (`cardProgramKeeper.ts`).
    const programKeeperRow = useMemo(
        () => buildCardProgramKeeperRow(board, compact, reduceMotion),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one keeper per floor: which card it is does not follow play.
        [board.level, board.tiles.length, compact, reduceMotion]
    );
    const {
        boardRuneFieldMetrics,
        flipLocked,
        overlayPrewarmDemandPairKeys,
        tileBezelRows
    } = useMemo(() => {
        return buildTileBoardSceneModel({
            visibleIndices: cardWindow.detailed,
            allowGambitThirdFlip,
            zoneFlipCapacity,
            board,
            bountyPairKey,
            cardHeight: CARD_HEIGHT,
            cardWidth: CARD_WIDTH,
            compact,
            cursedPairKey,
            debugPeekActive,
            dimmedTileIds,
            interactionSuppressed,
            interactive,
            nBackAnchorPairKey,
            nBackMutatorActive,
            clumpReadNextTileIds,
            clumpReadTileIds,
            pairProximityHintsEnabled,
            seenMarkTileIds: new Set(seenMarkTileIds),
            peekEligibleTileIds,
            peekPowerVisualActive,
            peekRevealedTileIds,
            pinModeBoardHintActive,
            pinnedTileIds,
            previewActive,
            reduceMotion,
            runStatus,
            shiftingSpotlightActive,
            showTutorialPairMarkers,
            onboardingTargetTileIds,
            silhouetteDuringPlay,
            stickyBlockedTileId,
            tileSwapEligibleTileIds,
            tileSwapFirstTileId,
            tileSwapPowerVisualActive,
            selectedTraitFollowupTileIds: new Set(selectedTraitFollowupTileIds),
            traitRewardHotTileIds: new Set(traitRewardHotTileIds),
            traitRouteTargetTileIds: new Set(traitRouteTargetTileIds),
            tileSpacing: TILE_SPACING,
            wardPairKey,
            wideRecallInPlay
        });
    }, [
        cardWindow,
        allowGambitThirdFlip,
        zoneFlipCapacity,
        board,
        bountyPairKey,
        compact,
        cursedPairKey,
        debugPeekActive,
        dimmedTileIds,
        interactionSuppressed,
        interactive,
        nBackAnchorPairKey,
        nBackMutatorActive,
        clumpReadNextTileIds,
        clumpReadTileIds,
        pairProximityHintsEnabled,
        seenMarkTileIds,
        peekEligibleTileIds,
        peekPowerVisualActive,
        peekRevealedTileIds,
        pinModeBoardHintActive,
        pinnedTileIds,
        previewActive,
        reduceMotion,
        runStatus,
        shiftingSpotlightActive,
        showTutorialPairMarkers,
        onboardingTargetTileIds,
        silhouetteDuringPlay,
        stickyBlockedTileId,
        tileSwapEligibleTileIds,
        tileSwapFirstTileId,
        tileSwapPowerVisualActive,
        selectedTraitFollowupTileIds,
        traitRewardHotTileIds,
        traitRouteTargetTileIds,
        wardPairKey,
        wideRecallInPlay
    ]);
    const {
        boardRuneFieldGeometry,
        boardRuneFieldMaterial,
        boardRuneFieldMatRef
    } = useTileBoardSceneResources({
        boardRuneFieldMetrics,
        gl,
        graphicsQuality,
        overlayPrewarmDemandPairKeys,
        tiles: board.tiles,
        textureRevision
    });
    useEffect(() => {
        const palette = heatThemeById(comboTheme);
        setBoardRuneFieldPalette(boardRuneFieldMaterial, palette.colors[comboHeatNow.stageIndex], palette.arcTints[1]);
    }, [boardRuneFieldMaterial, comboTheme, comboHeatNow.stageIndex]);
    const boardGroupRef = useRef<Group | null>(null);
    const tileFrameBagsRef = useRef(new Map<string, TileBezelFrameBag>());
    const tileFrameIdleStreakRef = useRef(new Map<string, number>());
    const tilePickMeshesRef = useRef(new Map<string, Mesh>());
    const tileFrameRegistry = useTileBoardItemRegistry(tileFrameBagsRef, {
        clearOnRegister: tileFrameIdleStreakRef,
        clearOnUnregister: tileFrameIdleStreakRef
    });
    const pickMeshRegistry = useTileBoardItemRegistry(tilePickMeshesRef);

    const viewportNotifier = useMemo(
        () => createRafCoalescedViewportNotifier((w, h) => onViewportMetricsChange({ width: w, height: h })),
        [onViewportMetricsChange]
    );

    useEffect(() => {
        viewportNotifier.schedule(viewport.width, viewport.height);
        return () => {
            viewportNotifier.cancel();
        };
    }, [viewport.height, viewport.width, viewportNotifier]);

    useTileBoardSceneImperativeHandle({
        boardGroupRef,
        camera,
        gl,
        onTilePick,
        ref,
        tilePickMeshesRef
    });

    const viewportAtFit = boardViewport.zoom === 1;
    const fittedPanX = viewportAtFit ? boardViewport.panX : null;
    const fittedPanY = viewportAtFit ? boardViewport.panY : null;
    useLayoutEffect(() => {
        const boardGroup = boardGroupRef.current;

        if (!boardGroup) {
            return;
        }

        applyInitialTileBoardViewportMotionState(
            boardGroup,
            computeInitialTileBoardViewportMotionState({ boardViewport })
        );
        boardPanRef.current = { x: boardViewport.panX, y: boardViewport.panY };
    }, [boardViewport.fitZoom, viewportAtFit, fittedPanX, fittedPanY, board.level, board.columns, board.rows]); // eslint-disable-line react-hooks/exhaustive-deps -- resize must fit immediately, including while paused; gesture pan/zoom remains frame-damped

    useFrame((_, delta) => {
        if (runStatus === 'paused') return;
        visualTime.current = hitStop.advance(visualTime.current, Math.max(0, Math.min(delta, 0.1)));
        const due = delayedTraumaRef.current.filter((pulse) => pulse.at <= visualTime.current);
        if (due.length > 0) {
            delayedTraumaRef.current = delayedTraumaRef.current.filter((pulse) => pulse.at > visualTime.current);
            for (const pulse of due) {
                traumaPulseRef.current += pulse.amount;
                tapItemImpact(reduceMotionRef.current, pulse.amount);
            }
        }
    }, -2);

    /*
     * The draw-call budget (2026-10-08): react-three-fiber's guidance is a few hundred calls a frame
     * at most, the low end on a phone (`BOARD_DRAW_CALL_BUDGET`). The last frame's count is on the
     * canvas, read twice a second (before a frame draws, so it is the last frame's whole count), so the e2e can hold boards to it.
     */
    const drawCallSampleAt = useRef(0);
    useFrame(({ clock }) => {
        if (clock.elapsedTime < drawCallSampleAt.current) return;
        drawCallSampleAt.current = clock.elapsedTime + 0.5;
        gl.domElement.setAttribute('data-webgl-draw-calls', String(gl.info.render.calls));
        gl.domElement.setAttribute('data-webgl-triangles', String(gl.info.render.triangles));
        if (import.meta.env.DEV) {
            // Dev only: which kinds of mesh are drawn, for chasing the budget.
            const census: Record<string, number> = {};
            scene.traverseVisible((object) => {
                const mesh = object as { isMesh?: boolean; material?: { type?: string; name?: string }; renderOrder?: number; geometry?: { type?: string } };
                if (!mesh.isMesh || (mesh.material as { visible?: boolean } | undefined)?.visible === false) return;
                const key = `${mesh.material?.type}|${mesh.geometry?.type}|ro${mesh.renderOrder ?? 0}`;
                census[key] = (census[key] ?? 0) + 1;
            });
            (window as unknown as { __boardDrawCensus?: Record<string, number> }).__boardDrawCensus = census;
            // Dev only: live GPU geometries and textures, for finding what a floor leaves behind.
            (window as unknown as { __boardMemory?: { geometries: number; textures: number } }).__boardMemory = { ...gl.info.memory };
            // Dev only: the compiled shader programs, for finding what compiles mid-play.
            (window as unknown as { __boardPrograms?: string[] }).__boardPrograms = (gl.info.programs ?? []).map((program) => `${program.name}|${program.cacheKey}`);
        }
    });

    useFrame((state, rawDelta) => {
        if (runStatus === 'paused') return;
        const delta = Math.max(0, Math.min(rawDelta, 0.1));
        const perfOn = boardWebglPerfSampleEnabled() || boardWebglPerfSampleVerboseEnabled();
        const pulse = traumaPulseRef.current;
        traumaPulseRef.current = 0;
        const removedNow = boardTraumaReading.removedCount;
        if (pushRemovedRef.current !== null && isLegendaryBreak(pushRemovedRef.current, removedNow, combo) && !reduceMotion) {
            pushStartRef.current = visualTime.current;
            pushCountRef.current += 1;
            gl.domElement.setAttribute('data-board-push-ins', String(pushCountRef.current));
        }
        pushRemovedRef.current = removedNow;
        const pushSeconds = pushStartRef.current === null ? null : visualTime.current - pushStartRef.current;
        const advancedTrauma = advanceBoardTrauma({
            delta,
            heat: comboHeatNow.heat,
            pulse,
            previous: boardTraumaMemoryRef.current,
            reading: boardTraumaReading,
            reduceMotion,
            trauma: boardTraumaRef.current
        });
        boardTraumaMemoryRef.current = advancedTrauma.previous;
        boardTraumaRef.current = advancedTrauma.trauma;
        runTileBoardSceneFrame({
            accumulatePerfPhases: boardWebglPerfSampleAccumulatePhases,
            advanceTileFrame: (bag) => advanceTileBezelFrame(bag, state, delta, tileStepLegacy ? state.clock.elapsedTime : visualTime.current),
            bags: tileFrameBagsRef.current,
            boardGroup: boardGroupRef.current,
            boardRuneFieldMetrics,
            boardViewport,
            clockElapsedTime: tileStepLegacy ? state.clock.elapsedTime : visualTime.current,
            delta,
            idleStreaks: tileFrameIdleStreakRef.current,
            interactionSuppressed,
            now: () => performance.now(),
            pan: boardPanRef.current,
            perfOn,
            push: pushInTarget(pushSeconds, combo, reduceMotion),
            pushDamping: pushInDamping(pushSeconds, reduceMotion),
            reduceMotion,
            shake: sampleTraumaShake({ seconds: state.clock.elapsedTime, trauma: boardTraumaRef.current }),
            runeFieldUniforms: (boardRuneFieldMatRef.current?.uniforms as TileBoardRuneFieldUniformTarget | undefined) ?? null,
            sceneRenderQuality,
            tileStepLegacy
        });
    });

    return (
        <TileBezelFrameRegistryContext.Provider value={tileFrameRegistry}>
        <TilePickMeshRegistryContext.Provider value={pickMeshRegistry}>
        <>
            <TileBoardSceneLights colors={colors} compact={compact} renderQuality={sceneRenderQuality} />

            <TileBoardSceneBoardGroup
                distantCards={<DistantCards board={board} indices={cardWindow.distant} compact={compact}
                    stickyBlockedTileId={stickyBlockedTileId}
                    tileSize={cardWindow.visible.length > 2000 ? 16 : cardWindow.visible.length > 384 ? 32 : 64}
                    reduceMotion={reduceMotion} previewActive={previewActive} debugPeekActive={debugPeekActive}
                    peekRevealedTileIds={peekRevealedTileIds} interactive={interactive && !interactionSuppressed && !flipLocked}
                    textureRevision={textureRevision} />}
                board={board}
                compact={compact}
                heldSeedIds={heldSeedIds}
                runStatus={runStatus}
                particleFrames={tileFrameBagsRef}
                visualTime={visualTime}
                boardColumns={totalColumns}
                boardEntranceMotionBudgetMs={boardEntranceMotionBudgetMs}
                boardEntranceMotionDeadlineMs={boardEntranceMotionDeadlineMs}
                boardEntranceStaggerTileCount={boardEntranceStaggerTileCount}
                boardGroupRef={boardGroupRef}
                boardRows={totalRows}
                boardRuneFieldGeometry={boardRuneFieldGeometry}
                boardRuneFieldMaterial={boardRuneFieldMaterial}
                boardRuneFieldMatRef={boardRuneFieldMatRef}
                boardRuneFieldMetrics={boardRuneFieldMetrics}
                fieldTiltRef={fieldTiltRef}
                flipLocked={flipLocked}
                focusedTileId={focusedTileId}
                graphicsQuality={graphicsQuality}
                faceHeight={faceHeight}
                hostConsolidatesTileFrames={hostConsolidatesTileFrames}
                hoverTiltRef={hoverTiltRef}
                interactionSuppressed={interactionSuppressed}
                interactive={interactive}
                onTilePick={onTilePick}
                onTileHover={onTileHover}
                reduceMotion={reduceMotion}
                resolvingMatchWaveKey={resolvingMatchWaveKey}
                cardGlowAnimated={cardGlowAnimated}
                cardHeat={cardHeat}
                combo={combo}
                comboTheme={comboTheme}
                shuffleMotionBudgetMs={shuffleMotionBudgetMs}
                shuffleMotionDeadlineMs={shuffleMotionDeadlineMs}
                shuffleStaggerTileCount={shuffleStaggerTileCount}
                textureRevision={textureRevision}
                tileBezelRows={tileBezelRows}
                programKeeperRow={programKeeperRow}
                tileFieldParallaxEnabled={tileFieldParallaxEnabled}
            />
        </>
        </TilePickMeshRegistryContext.Provider>
        </TileBezelFrameRegistryContext.Provider>
    );
});

TileBoardScene.displayName = 'TileBoardScene';

export default TileBoardScene;
