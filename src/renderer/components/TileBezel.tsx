import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
    memo,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type MutableRefObject,
    type RefObject
} from 'react';
import {
    DoubleSide,
    PlaneGeometry,
    Vector3,
    type Group,
    type Mesh,
    type MeshBasicMaterial,
    type MeshStandardMaterial,
    type ShaderMaterial
} from 'three';
import type { BoardState, GraphicsQualityPreset, Tile } from '../../shared/contracts';
import { tileCharge } from '../../shared/element-alchemy-rules';
import type { TraitInteractionLaneId } from '../copy/traitInteractionLaneMap';
import type { TiltVector } from '../platformTilt/platformTiltTypes';
import type { TileTraitRouteReadabilityIntensity } from './tileBoardReadability';
import { createCardArcaneGlowMaterial } from './cardArcaneGlowMaterial';
import { createMatchedCardRimFireMaterial } from './matchedCardRimFireMaterial';
import { gameplayRenderQualityProfile } from './gameplayRenderProfile';
import { TileBoardCardSurface } from './TileBoardCardSurface';
import type { CardBackSpinPlacement } from './AnimatedCardGlow';
import { RealmTileMarks } from './RealmTileMarks';
import { cardStatusBlocksTurning, cardStatusMark } from './realmTileMarkKey';
import { ElementCardBack } from './ElementCardBack';
import { ElementCardMaterial } from './ElementCardMaterial';
import { getBreakWaveDelaySec } from './tileBoardBreakWave';
import { TileBoardEffectOverlays } from './TileBoardEffectOverlays';
import { TileBoardHoverChrome } from './TileBoardHoverChrome';
import { TileBoardReadabilityMarkers } from './TileBoardReadabilityMarkers';
import { SeenCardMark } from './SeenCardMark';
import { PinnedCardMark } from './PinnedCardMark';
import {
    cardBendSegmentsFor,
    applyCardWearTextureAnisotropy,
    commitPersistentCardBend,
    computeCardBendSyncState,
    computeCardClickState,
    computeCardPointerDownState,
    computeCardPointerMoveState,
    computeCardPointerOutState,
    computeCardPointerUpState,
    createCardWearAssetSet,
    disposeCardWearAssetSet,
    prepareCardBendBaseGeometryState,
    resolveCardBendFaceFromHit,
    type CardBendFace
} from './tileBoardCardBend';
import {
    getArcaneGlowRoundedRectRingGeometry,
    getFocusRoundedRectRingGeometry,
    getMatchedRoundedRectRingGeometry,
    getResolvingRoundedRectRingGeometry,
    getSharedCurseRingGeometry,
    getSharedFindableCornerRingGeometry,
    getSharedFindableShardDiamondGeometry,
    getSharedFocusRingGeometry,
    getSharedResolvingCrispRingGeometry
} from './tileBoardRimGeometry';
import {
    createOrUpdateTileBezelFrameBag,
    type TileBezelFrameBag
} from './tileBoardFrameBag';
import type { TileBezelFramePropsSnapshot } from './tileBoardFramePropsSnapshot';
import { advanceTileBezelFrame } from './tileBoardFrameAdvance';
import { isTilePickable, noopMeshRaycast, pickableMeshRaycast } from './tileBoardPick';
import {
    TileBezelFrameRegistryContext,
    TilePickMeshRegistryContext
} from './tileBoardSceneRegistries';
import type { ResolvingSelectionState } from './tileResolvingSelection';
import type { TileBezelActivityGate } from './tileFrameActivity';
import { getTileBoardSurfaceVariant } from './tileBoardSurfaceVariant';
import { frontRoughnessVariantForSurface, overlayVariantForSurface } from './tileBoardTextureVariant';
import { initialTileBoardCardTint } from './tileBoardInitialCardTint';
import type { TileTransform } from './tileBoardTransform';
import {
    getCardBackGlowTexture,
    getCardBackRasterNormalMapTexture,
    getCardBackSpinDisc,
    getCardBackSpinTexture,
    getCardFaceGlowTexture,
    getCardFaceRasterNormalMapTexture,
    getCardFaceStaticTexture,
    getCardPanelDisplacementTexture,
    getCardPanelNormalTexture,
    getTileFaceOverlayTexture,
    getTileFaceRoughnessTexture,
    getTileFaceTexture
} from './tileTextures';
import { disposeTileBoardResources } from './tileBoardDisposables';
import { createCardDissolveUniforms, installCardDissolve } from './cardDissolveMaterial';
import { meteorThrowDirection } from './meteorImpactMotion';
import {
    CARD_PLANE_HEIGHT,
    CARD_PLANE_WIDTH,
    TILE_DEPTH
} from './tileShatter';
import { FINDABLE_MARKER_COLOR, findableWearsRing } from './findableMarkerColor';

interface TileBezelProps {
    faceUp: boolean;
    fieldAmp: number;
    tileFieldParallaxEnabled: boolean;
    fieldTiltRef: MutableRefObject<TiltVector>;
    flipLocked: boolean;
    hoverTiltRef: MutableRefObject<TileHoverTiltState>;
    interactionSuppressed: boolean;
    interactive: boolean;
    isPinned: boolean;
    onTilePick: (tileId: string) => void;
    onTileHover?: (tileId: string | null) => void;
    reduceMotion: boolean;
    resolvingSelection: ResolvingSelectionState;
    shuffleMotionDeadlineMs: number;
    shuffleMotionBudgetMs: number;
    shuffleStaggerTileCount: number;
    shuffleBoardOrderIndex: number;
    boardEntranceMotionDeadlineMs: number;
    boardEntranceMotionBudgetMs: number;
    boardEntranceStaggerTileCount: number;
    boardRows: number;
    boardColumns: number;
    board: BoardState;
    /** Chain meter fill, 0..1: how hard this card's back burns. */
    cardHeat: number;
    /** False on a device that cannot afford the card backs' moving light (`getSceneEffectTier`). */
    cardGlowAnimated: boolean;
    textureRevision: number;
    tile: Tile;
    transform: TileTransform;
    graphicsQuality: GraphicsQualityPreset;
    /** The height this floor's faces are baked at (`cardFaceDetail.ts`). */
    faceHeight?: number;
    memorizeCurseHighlight?: boolean;
    spotlightWardHighlight?: boolean;
    spotlightBountyHighlight?: boolean;
    focusDimmed?: boolean;
    stickyFingerSlotMark?: boolean;
    traitComboBack?: boolean;
    traitLaneBack?: TraitInteractionLaneId | null;
    traitRewardHotBack?: boolean;
    traitRouteTargetBack?: boolean;
    hostConsolidatesTileFrames?: boolean;
    keyboardFocused?: boolean;
    pairProximityDistance?: number | null;
    tutorialPairOrdinal?: number | null;
    presentationWideRecall?: boolean;
    presentationSilhouette?: boolean;
    presentationNBackAnchor?: boolean;
    resolvingMatchWaveKey: string | null;
    spotlightWardOnBack?: boolean;
    spotlightBountyOnBack?: boolean;
    powerBackAccent?: 'peek' | 'pin' | 'swap' | 'swapOrigin' | 'clump' | 'clumpNext' | null;
    traitRouteReadabilityIntensity?: TileTraitRouteReadabilityIntensity;
    selectedTraitFollowupBack?: boolean;
    /** Mark seen cards (`seenCards.ts`): this face-down card was face up this floor. */
    seenMarkBack?: boolean;
    nonPickableBack?: boolean;
    traitComboSurgeBack?: boolean;
}

export interface TileHoverTiltState {
    tileId: string | null;
    x: number;
    y: number;
}

const CARD_WIDTH = CARD_PLANE_WIDTH;
const CARD_HEIGHT = CARD_PLANE_HEIGHT;
const CARD_FACE_INSET = 0.016;
/**
 * The medallion's plane, sized from the same number the cutter used.
 *
 * `scripts/card-pipeline/cut_card_back_glow.py --disc 0.5 0.487 0.315` crops the disc at a radius
 * of 0.315 of the plate's shorter side, so the texture is exactly that diameter across. Drift
 * between the two and the turning light slides off the painted labyrinth underneath it, which is
 * the kind of thing that looks like a rendering bug and is really a number typed twice.
 */
const CARD_BACK_SPIN_DISC_RADIUS_FRACTION = 0.315;
const CARD_BACK_SPIN_SIZE = CARD_HEIGHT * CARD_BACK_SPIN_DISC_RADIUS_FRACTION * 2;

const CARD_FACE_WIDTH = CARD_WIDTH - CARD_FACE_INSET * 2;
const CARD_FACE_HEIGHT = CARD_HEIGHT - CARD_FACE_INSET * 2;
type BendSourceEvent = ThreeEvent<PointerEvent | MouseEvent>;

const scratchHitLocal = new Vector3();

const TileBezelLegacyFrameDriver = ({ bagRef }: { bagRef: RefObject<TileBezelFrameBag | null> }) => {
    useFrame((state, delta) => {
        const bag = bagRef.current;

        if (bag) {
            advanceTileBezelFrame(bag, state, delta);
        }
    });

    return null;
};

const TileBezelInner = ({
    faceUp,
    fieldAmp,
    tileFieldParallaxEnabled,
    fieldTiltRef,
    flipLocked,
    graphicsQuality,
    faceHeight,
    hoverTiltRef,
    interactionSuppressed,
    interactive,
    isPinned,
    onTilePick,
    onTileHover,
    reduceMotion,
    resolvingSelection,
    shuffleMotionDeadlineMs,
    shuffleMotionBudgetMs,
    shuffleStaggerTileCount,
    shuffleBoardOrderIndex,
    boardEntranceMotionDeadlineMs,
    boardEntranceMotionBudgetMs,
    boardEntranceStaggerTileCount,
    boardRows,
    boardColumns,
    board,
    cardGlowAnimated,
    cardHeat,
    textureRevision,
    tile,
    transform,
    memorizeCurseHighlight = false,
    spotlightWardHighlight = false,
    spotlightBountyHighlight = false,
    spotlightWardOnBack = false,
    spotlightBountyOnBack = false,
    powerBackAccent = null,
    traitRouteReadabilityIntensity = 'none',
    selectedTraitFollowupBack = false,
    seenMarkBack = false,
    nonPickableBack = false,
    focusDimmed = false,
    stickyFingerSlotMark = false,
    traitComboBack = false,
    traitComboSurgeBack = false,
    traitLaneBack = null,
    traitRewardHotBack = false,
    traitRouteTargetBack = false,
    hostConsolidatesTileFrames = true,
    keyboardFocused = false,
    pairProximityDistance = null,
    tutorialPairOrdinal = null,
    presentationWideRecall = false,
    presentationSilhouette = false,
    presentationNBackAnchor = false,
    resolvingMatchWaveKey
}: TileBezelProps) => {
    const { gl } = useThree();
    const frameRegistry = useContext(TileBezelFrameRegistryContext);
    const pickMeshRegistry = useContext(TilePickMeshRegistryContext);
    const pickSlabRef = useRef<Mesh | null>(null);
    const groupRef = useRef<Group | null>(null);
    const propsRef = useRef<TileBezelFramePropsSnapshot>({} as TileBezelFramePropsSnapshot);
    const bagRef = useRef<TileBezelFrameBag | null>(null);
    const pickable = !interactionSuppressed && isTilePickable(tile, interactive, flipLocked);

    const segments = cardBendSegmentsFor(board.tiles.length, graphicsQuality);
    const frontGeometry = useMemo(
        () => new PlaneGeometry(CARD_WIDTH, CARD_HEIGHT, segments, segments),
        [segments]
    );
    const backGeometry = useMemo(
        () => new PlaneGeometry(CARD_WIDTH, CARD_HEIGHT, segments, segments),
        [segments]
    );
    const overlayGeometry = useMemo(
        () =>
            new PlaneGeometry(
                CARD_FACE_WIDTH,
                CARD_FACE_HEIGHT,
                segments,
                segments
            ),
        [segments]
    );
    const curseRingGeometry = useMemo(() => getSharedCurseRingGeometry(), []);
    const findableCornerRingGeometry = useMemo(() => getSharedFindableCornerRingGeometry(), []);
    const findableShardDiamondGeometry = useMemo(() => getSharedFindableShardDiamondGeometry(), []);
    const matchedEdgeGeometry = useMemo(() => getMatchedRoundedRectRingGeometry(), []);
    const arcaneGlowGeometry = useMemo(() => getArcaneGlowRoundedRectRingGeometry(), []);
    const resolvingInnerGeometry = useMemo(
        () =>
            graphicsQuality === 'low'
                ? getSharedResolvingCrispRingGeometry(graphicsQuality)
                : getResolvingRoundedRectRingGeometry(),
        [graphicsQuality]
    );
    const focusRingGeometry = useMemo(
        () =>
            graphicsQuality === 'low'
                ? getSharedFocusRingGeometry(graphicsQuality)
                : getFocusRoundedRectRingGeometry(),
        [graphicsQuality]
    );

    // Where this tile sits in the chunk-break wave, from the board alone: no event plumbing.
    const breakWaveDelaySec = useMemo(() => getBreakWaveDelaySec(board, tile), [board, tile]);
    const departureThrow = useMemo(() => meteorThrowDirection(board, tile), [board, tile]);
    const propsSnapshot: TileBezelFramePropsSnapshot = {
        boardColumns,
        boardEntranceMotionBudgetMs,
        boardEntranceMotionDeadlineMs,
        boardEntranceStaggerTileCount,
        boardRows,
        breakWaveDelaySec,
        departureThrow,
        faceUp,
        fieldAmp,
        fieldTiltRef,
        flipLocked,
        focusDimmed,
        graphicsQuality,
        hoverTiltRef,
        interactionSuppressed,
        interactive,
        isPinned,
        keyboardFocused,
        nonPickableBack,
        pickable,
        presentationNBackAnchor,
        presentationSilhouette,
        presentationWideRecall,
        reduceMotion,
        resolvingMatchWaveKey,
        resolvingSelection,
        traitRouteReadabilityIntensity,
        shuffleBoardOrderIndex,
        shuffleMotionBudgetMs,
        shuffleMotionDeadlineMs,
        shuffleStaggerTileCount,
        textureRevision,
        tile,
        tileFieldParallaxEnabled,
        transform,
    };
    useLayoutEffect(() => {
        propsRef.current = propsSnapshot;
    });

    /*
     * The back's own light and its turning medallion, shared by every card on the board (one upload
     * each). The medallion's plane is square and centred on the card, sized so the disc lands on
     * the painted labyrinth; it is rotated about its own centre, which is the medallion's.
     */
    const cardBackGlowTexture = useMemo(() => {
        void textureRevision;
        return getCardBackGlowTexture();
    }, [textureRevision]);
    const cardFaceGlowTexture = useMemo(() => {
        void textureRevision;
        return getCardFaceGlowTexture();
    }, [textureRevision]);
    const cardBackSpinTexture = useMemo(() => {
        void textureRevision;
        return getCardBackSpinTexture();
    }, [textureRevision]);
    // An earned back's disc sits where its own painting put it (`cardBackArt.ts`); the classic's stays centred.
    const cardBackSpinPlacement = useMemo((): CardBackSpinPlacement | null => {
        void textureRevision;
        const disc = getCardBackSpinDisc();
        return disc
            ? { x: (disc.cx - 0.5) * CARD_WIDTH, y: (0.5 - disc.cy) * CARD_HEIGHT, scale: (2 * disc.r * CARD_WIDTH) / CARD_BACK_SPIN_SIZE }
            : null;
    }, [textureRevision]);
    const cardBackSpinGeometry = useMemo(
        () => new PlaneGeometry(CARD_BACK_SPIN_SIZE, CARD_BACK_SPIN_SIZE, 1, 1),
        []
    );
    // Geometry passed as a mesh prop is not a Fiber child: its owner must release it.
    // These four belong to this card; the shared rim geometries belong to the board cache.
    useEffect(() => () => disposeTileBoardResources([
        frontGeometry, backGeometry, overlayGeometry, cardBackSpinGeometry
    ]), [frontGeometry, backGeometry, overlayGeometry, cardBackSpinGeometry]);
    const isMatched = tile.state === 'matched';

    const cardPanelNormalMap = useMemo(() => getCardPanelNormalTexture(), []);
    const cardPanelDisplacementMap = useMemo(() => getCardPanelDisplacementTexture(), []);
    const frontNormalMapEffective = useMemo(() => {
        void textureRevision;
        return getCardFaceRasterNormalMapTexture() ?? cardPanelNormalMap;
    }, [cardPanelNormalMap, textureRevision]);
    const backNormalMapEffective = useMemo(() => {
        void textureRevision;
        return getCardBackRasterNormalMapTexture() ?? cardPanelNormalMap;
    }, [cardPanelNormalMap, textureRevision]);

    const frontBaseRef = useRef<Float32Array | null>(null);
    const backBaseRef = useRef<Float32Array | null>(null);
    const overlayBaseRef = useRef<Float32Array | null>(null);

    const vertexCount = (segments + 1) * (segments + 1);
    const frontPersistentRef = useRef<Float32Array>(new Float32Array(vertexCount));
    const backPersistentRef = useRef<Float32Array>(new Float32Array(vertexCount));
    const overlayPersistentRef = useRef<Float32Array>(new Float32Array(vertexCount));

    const prevFaceUpRef = useRef(faceUp);
    const flipPopT0Ref = useRef<number | null>(null);
    const faceUpStructBlendRef = useRef(faceUp ? 1 : 0);
    const faceUpStructT0Ref = useRef<number | null>(null);
    const prevResolvingRef = useRef<ResolvingSelectionState | null>(null);
    const lastResolvingWaveKeyRef = useRef<string | null>(null);
    const matchPulseRef = useRef(0);
    const traumaRef = useRef(0);
    const liftSmoothRef = useRef(0);
    const frontCardMatRef = useRef<MeshStandardMaterial | null>(null);
    const backCardMatRef = useRef<MeshStandardMaterial | null>(null);
    // The burn-away as the card leaves the board (`cardDissolveMaterial.ts`), broken up its element's
    // way and offset by the card's own seed. One set of uniforms: both surfaces and the element rim.
    const dissolveUniforms = useMemo(() => createCardDissolveUniforms(), []);
    useLayoutEffect(() => {
        for (const material of [frontCardMatRef.current, backCardMatRef.current]) {
            if (material) installCardDissolve(material, tile.suit, { uniforms: dissolveUniforms, seed: transform.seed });
        }
    }, [dissolveUniforms, tile.suit, transform.seed]);
    const overlayDissolveRef = useCallback((material: MeshBasicMaterial | null) => {
        if (material) installCardDissolve(material, tile.suit, { uniforms: dissolveUniforms, seed: transform.seed,
            uvScale: { x: CARD_FACE_WIDTH / CARD_WIDTH, y: CARD_FACE_HEIGHT / CARD_HEIGHT } });
    }, [dissolveUniforms, tile.suit, transform.seed]);
    const focusDimBlendRef = useRef(0);

    const bendURef = useRef(0.5);
    const bendVRef = useRef(0.5);
    const bendBuildupRef = useRef(0);
    const lastBumpURef = useRef<number | null>(null);
    const lastBumpVRef = useRef<number | null>(null);
    const pressingOnCardRef = useRef(false);
    const hoverRimTopMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverRimBottomMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverRimRightMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverRimLeftMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverFrontRimTopMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverFrontRimBottomMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverFrontRimRightMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverFrontRimLeftMatRef = useRef<MeshBasicMaterial | null>(null);
    const resolvingRimMatRef = useRef<MeshBasicMaterial | null>(null);
    const focusRimMatRef = useRef<MeshBasicMaterial | null>(null);
    const hoverBackGlowMatRef = useRef<ShaderMaterial | null>(null);
    const hoverBackGlowMeshRef = useRef<Mesh | null>(null);
    const hoverFrontGlowMatRef = useRef<ShaderMaterial | null>(null);
    const hoverFrontGlowMeshRef = useRef<Mesh | null>(null);
    const resolvingGlowMatRef = useRef<ShaderMaterial | null>(null);
    const resolvingGlowMeshRef = useRef<Mesh | null>(null);
    const focusGlowMatRef = useRef<ShaderMaterial | null>(null);
    const focusGlowMeshRef = useRef<Mesh | null>(null);
    const matchedVictoryFlameMatRef = useRef<ShaderMaterial | null>(null);
    const matchedVictoryFlameMeshRef = useRef<Mesh | null>(null);
    const matchedVictoryBurstT0Ref = useRef<number | null>(null);
    const hoverBackGlowMaterial = useMemo(
        () => createCardArcaneGlowMaterial(transform.seed + 11),
        [transform.seed]
    );
    const hoverFrontGlowMaterial = useMemo(
        () => createCardArcaneGlowMaterial(transform.seed + 23),
        [transform.seed]
    );
    const resolvingGlowMaterial = useMemo(
        () => createCardArcaneGlowMaterial(transform.seed + 37),
        [transform.seed]
    );
    const focusGlowMaterial = useMemo(
        () => createCardArcaneGlowMaterial(transform.seed + 53),
        [transform.seed]
    );
    const matchedRimFireMaterial = useMemo(
        () => createMatchedCardRimFireMaterial(transform.seed),
        [transform.seed]
    );
    useEffect(() => {
        return () => {
            disposeTileBoardResources([
                hoverBackGlowMaterial,
                hoverFrontGlowMaterial,
                resolvingGlowMaterial,
                focusGlowMaterial,
                matchedRimFireMaterial
            ]);
        };
    }, [focusGlowMaterial, hoverBackGlowMaterial, hoverFrontGlowMaterial, matchedRimFireMaterial, resolvingGlowMaterial]);
    const prevTileMatchedRef = useRef(false);
    const lastActivityVisualGateRef = useRef<TileBezelActivityGate | null>(null);

    useLayoutEffect(() => {
        bagRef.current = createOrUpdateTileBezelFrameBag(bagRef.current, {
            groupRef,
            propsRef,
            planeGeometries: { front: frontGeometry, back: backGeometry, overlay: overlayGeometry },
            frontBaseRef,
            backBaseRef,
            overlayBaseRef,
            frontPersistentRef,
            backPersistentRef,
            overlayPersistentRef,
            prevFaceUpRef,
            flipPopT0Ref,
            faceUpStructBlendRef,
            faceUpStructT0Ref,
            prevResolvingRef,
            lastResolvingWaveKeyRef,
            matchPulseRef,
            traumaRef,
            liftSmoothRef,
            frontCardMatRef,
            backCardMatRef,
            focusDimBlendRef,
            bendURef,
            bendVRef,
            bendBuildupRef,
            lastBumpURef,
            lastBumpVRef,
            pressingOnCardRef,
            hoverRimTopMatRef,
            hoverRimBottomMatRef,
            hoverRimRightMatRef,
            hoverRimLeftMatRef,
            hoverFrontRimTopMatRef,
            hoverFrontRimBottomMatRef,
            hoverFrontRimRightMatRef,
            hoverFrontRimLeftMatRef,
            resolvingRimMatRef,
            focusRimMatRef,
            hoverBackGlowMatRef,
            hoverBackGlowMeshRef,
            hoverFrontGlowMatRef,
            hoverFrontGlowMeshRef,
            resolvingGlowMatRef,
            resolvingGlowMeshRef,
            focusGlowMatRef,
            focusGlowMeshRef,
            matchedVictoryFlameMatRef,
            matchedVictoryFlameMeshRef,
            matchedVictoryBurstT0Ref,
            prevTileMatchedRef,
            lastActivityVisualGateRef
        });

        if (!frameRegistry || !hostConsolidatesTileFrames) {
            return undefined;
        }

        frameRegistry.register(tile.id, bagRef.current);

        return () => {
            frameRegistry.unregister(tile.id);
        };
    }, [backGeometry, frameRegistry, frontGeometry, hostConsolidatesTileFrames, overlayGeometry, tile.id]);

    const [wearAssets] = useState(() => createCardWearAssetSet());

    useLayoutEffect(() => {
        const bendBaseState = prepareCardBendBaseGeometryState({
            backGeometry,
            frontGeometry,
            overlayGeometry
        });
        frontBaseRef.current = bendBaseState.frontBase;
        backBaseRef.current = bendBaseState.backBase;
        overlayBaseRef.current = bendBaseState.overlayBase;
        // A new segment count is a new vertex grid: the press marks start again on it.
        if (frontPersistentRef.current.length !== vertexCount) {
            frontPersistentRef.current = new Float32Array(vertexCount);
            backPersistentRef.current = new Float32Array(vertexCount);
            overlayPersistentRef.current = new Float32Array(vertexCount);
        }
    }, [backGeometry, frontGeometry, overlayGeometry, vertexCount]);

    useLayoutEffect(() => {
        const cap = Math.min(8, gl.capabilities.getMaxAnisotropy());
        applyCardWearTextureAnisotropy(wearAssets, cap);
    }, [gl, wearAssets]);

    useEffect(() => {
        return () => {
            disposeCardWearAssetSet(wearAssets);
        };
    }, [wearAssets]);

    const commitPersistentBend = (): void => {
        if (reduceMotion) {
            return;
        }

        const frontBase = frontBaseRef.current;
        const backBase = backBaseRef.current;
        const overlayBase = overlayBaseRef.current;

        if (!frontBase || !backBase || !overlayBase) {
            return;
        }

        const bu = bendURef.current;
        const bv = bendVRef.current;
        const depthScale = 1 + bendBuildupRef.current * 0.52;
        const bendOverlay = getTileBoardSurfaceVariant(tile, faceUp, resolvingSelection) !== 'hidden';

        commitPersistentCardBend({
            back: {
                base: backBase,
                persistent: backPersistentRef.current
            },
            bendOverlay,
            bendU: bu,
            bendV: bv,
            cardHeight: CARD_HEIGHT,
            cardWidth: CARD_WIDTH,
            depthScale,
            front: {
                base: frontBase,
                persistent: frontPersistentRef.current
            },
            overlay: {
                base: overlayBase,
                persistent: overlayPersistentRef.current
            },
            wear: wearAssets
        });
    };

    const resolveBendFaceFromHit = (event: BendSourceEvent): CardBendFace | null => {
        scratchHitLocal.copy(event.point);
        event.object.worldToLocal(scratchHitLocal);
        return resolveCardBendFaceFromHit({
            faceNormalZ: event.face?.normal.z,
            halfDepth: TILE_DEPTH * 0.5,
            localZ: scratchHitLocal.z
        });
    };

    const syncBendFromPointerEvent = (event: BendSourceEvent, bumpRepeat: boolean): void => {
        const native = event.nativeEvent;
        const face = resolveBendFaceFromHit(event);
        const syncState = computeCardBendSyncState({
            bumpRepeat,
            currentBuildup: bendBuildupRef.current,
            eventType: event.type,
            face,
            lastBumpU: lastBumpURef.current,
            lastBumpV: lastBumpVRef.current,
            pickable,
            pointerButtons: native instanceof PointerEvent ? native.buttons : null,
            pointerType: native instanceof PointerEvent ? native.pointerType : null,
            reduceMotion,
            uv: event.uv
        });

        if (!syncState) {
            return;
        }

        bendURef.current = syncState.bendU;
        bendVRef.current = syncState.bendV;
        bendBuildupRef.current = syncState.buildup;
        lastBumpURef.current = syncState.lastBumpU;
        lastBumpVRef.current = syncState.lastBumpV;
    };

    const handleCardPointerUp = (event: ThreeEvent<PointerEvent>): void => {
        const pointerUpState = computeCardPointerUpState({
            button: event.button,
            pickable,
            pointerType: event.pointerType,
            pressingOnCard: pressingOnCardRef.current,
            reduceMotion
        });

        if (pointerUpState.syncBend) {
            syncBendFromPointerEvent(event, false);
        }

        if (pointerUpState.commitBend) {
            commitPersistentBend();
        }

        pressingOnCardRef.current = pointerUpState.pressingOnCard;
        event.stopPropagation();

        if (!pointerUpState.pickTile) {
            return;
        }

        onTilePick(tile.id);
    };

    const handleCardPointerDown = (event: ThreeEvent<PointerEvent>): void => {
        const pointerDownState = computeCardPointerDownState();

        event.stopPropagation();
        pressingOnCardRef.current = pointerDownState.pressingOnCard;

        if (pointerDownState.syncBend) {
            syncBendFromPointerEvent(event, true);
        }
    };

    const handleCardClick = (event: ThreeEvent<MouseEvent>): void => {
        const clickState = computeCardClickState({ pickable, reduceMotion });

        event.stopPropagation();

        if (!clickState.syncBend) {
            return;
        }

        syncBendFromPointerEvent(event, false);
    };

    const handleCardPointerMove = (event: ThreeEvent<PointerEvent>): void => {
        const pointerMoveState = computeCardPointerMoveState({
            current: hoverTiltRef.current,
            pointerType: event.nativeEvent.pointerType,
            reduceMotion,
            tileId: tile.id,
            uv: event.uv
        });

        if (pointerMoveState.syncBend) {
            syncBendFromPointerEvent(event, false);
        }

        hoverTiltRef.current = pointerMoveState.hoverTilt;
        onTileHover?.(pointerMoveState.hoverTilt.tileId);
    };

    const handleCardPointerOut = (): void => {
        const pointerOutState = computeCardPointerOutState({
            hoverTilt: hoverTiltRef.current,
            pickable,
            pressingOnCard: pressingOnCardRef.current,
            reduceMotion,
            tileId: tile.id
        });

        if (pointerOutState.commitBend) {
            commitPersistentBend();
        }

        pressingOnCardRef.current = pointerOutState.pressingOnCard;
        hoverTiltRef.current = pointerOutState.hoverTilt;
        onTileHover?.(null);
    };

    const surfaceVariant = getTileBoardSurfaceVariant(tile, faceUp, resolvingSelection);
    const frontRoughnessMap = useMemo(() => {
        void textureRevision;
        return getTileFaceRoughnessTexture(tile, 'front', frontRoughnessVariantForSurface(surfaceVariant), 'panel');
    }, [surfaceVariant, textureRevision, tile]);
    const backRoughnessMap = useMemo(() => {
        void textureRevision;
        return getTileFaceRoughnessTexture(tile, 'back', 'hidden', 'panel');
    }, [textureRevision, tile]);
        const cardTint = initialTileBoardCardTint({ faceUp, isPinned, resolvingSelection, tile });
    const cardBackArtTexture = getTileFaceTexture(tile, 'back', 'hidden', 'panel');
    /*
     * The face art is needed either way. With the SVG frame layers on, the panel and the frame are
     * meshes but the art between them is still this raster: nulling it there left the face as bare
     * stone, which is what shipped when the layers first landed.
     */
    const cardFrontArtTexture = getCardFaceStaticTexture();
    const overlayVariant = overlayVariantForSurface(surfaceVariant);
    const overlayTexture =
        overlayVariant === null ? null : getTileFaceOverlayTexture(tile, overlayVariant, graphicsQuality, faceHeight);
    const forceTextureRefreshKey = textureRevision;

    useLayoutEffect(() => {
        if (!pickMeshRegistry) {
            return;
        }

        const mesh = pickSlabRef.current;

        if (mesh) {
            pickMeshRegistry.register(tile.id, mesh);
        }

        return () => {
            pickMeshRegistry.unregister(tile.id);
        };
    }, [forceTextureRefreshKey, pickMeshRegistry, tile.id]);

    const halfDepth = TILE_DEPTH * 0.5;
    const faceZ = halfDepth + 0.0004;
    const overlayZ = halfDepth + 0.004;
    const renderQuality = gameplayRenderQualityProfile(graphicsQuality);
    const statusBlocksTurning = cardStatusBlocksTurning(cardStatusMark(tile, stickyFingerSlotMark));

    return (
        <>
            {!hostConsolidatesTileFrames ? <TileBezelLegacyFrameDriver bagRef={bagRef} /> : null}
            <group ref={groupRef}>
                <group scale={[transform.bezelScale, transform.bezelScale, transform.bezelScale]}>
                    {findableWearsRing(tile.findableKind) && tile.state !== 'matched' && tile.state !== 'removed' && <>
                        {[1,-1].map(side => <mesh key={side} geometry={tile.findableKind === 'meteor_shard' ? findableShardDiamondGeometry : findableCornerRingGeometry}
                            position={[CARD_WIDTH*.34,CARD_HEIGHT*.39,side*(faceZ+.02)]} raycast={noopMeshRaycast} renderOrder={10}>
                            <meshBasicMaterial forceSinglePass color={FINDABLE_MARKER_COLOR[tile.findableKind ?? 'meteor_shard']} side={DoubleSide} transparent opacity={.95} depthWrite={false} toneMapped={false} />
                        </mesh>)}
                    </>}
                    <mesh
                        ref={pickSlabRef}
                        key={`card-pick-${tile.id}-${forceTextureRefreshKey}`}
                        onClick={handleCardClick}
                        onPointerDown={handleCardPointerDown}
                        onPointerMove={handleCardPointerMove}
                        onPointerOut={handleCardPointerOut}
                        onPointerUp={handleCardPointerUp}
                        raycast={pickable ? pickableMeshRaycast : noopMeshRaycast}
                        userData={{ tileId: tile.id }}
                    >
                        <boxGeometry args={[CARD_WIDTH, CARD_HEIGHT, TILE_DEPTH]} />
                        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent />
                    </mesh>
                    <TileBoardCardSurface
                        backCardMatRef={backCardMatRef}
                        backGeometry={backGeometry}
                        cardBackGlowTexture={cardBackGlowTexture}
                        cardBackSpinGeometry={cardBackSpinGeometry}
                        cardBackSpinTexture={cardBackSpinTexture}
                        cardBackSpinPlacement={cardBackSpinPlacement}
                        cardBackVisible={!faceUp}
                        cardFaceGlowTexture={cardFaceGlowTexture}
                        cardGlowAnimated={cardGlowAnimated && !statusBlocksTurning}
                        cardHeat={statusBlocksTurning ? 0 : cardHeat}
                        cardMatched={isMatched}
                        backNormalMap={backNormalMapEffective}
                        backRoughnessMap={backRoughnessMap}
                        cardBackArtTexture={cardBackArtTexture}
                        cardFrontArtTexture={cardFrontArtTexture}
                        cardPanelDisplacementMap={cardPanelDisplacementMap}
                        cardTint={cardTint}
                        faceZ={faceZ}
                        frontCardMatRef={frontCardMatRef}
                        frontGeometry={frontGeometry}
                        frontNormalMap={frontNormalMapEffective}
                        frontRoughnessMap={frontRoughnessMap}
                        reduceMotion={reduceMotion}
                        renderQuality={renderQuality}
                        seed={transform.seed}
                        tutorialPairOrdinal={tutorialPairOrdinal}
                        wearAssets={wearAssets}
                    />
                    {/* The card is made of its element (`ElementCardBack`); a blizzard's snow buries it until the card is turned. */}
                    {tile.suit && !(tile.snowed && tile.state === 'hidden') ? (
                        <>
                            {/* Each side is drawn only while it faces out: the hidden side's layers are draw calls for nothing. */}
                            <group visible={!faceUp}>
                                <ElementCardBack empowered={!statusBlocksTurning && tileCharge(tile) > 0 && tile.state === 'hidden'} faceZ={faceZ} reduceMotion={reduceMotion} seed={transform.seed} suit={tile.suit} />
                                <ElementCardMaterial suit={tile.suit} faceZ={faceZ} front={false} charge={tileCharge(tile)} dissolve={dissolveUniforms} />
                            </group>
                            <group visible={faceUp}>
                                <ElementCardMaterial suit={tile.suit} faceZ={faceZ} front charge={tileCharge(tile)} dissolve={dissolveUniforms} />
                            </group>
                        </>
                    ) : null}
                    <RealmTileMarks faceUp={faceUp} faceZ={faceZ} tile={tile} openingLocked={stickyFingerSlotMark} />
                    <TileBoardHoverChrome
                        arcaneGlowGeometry={arcaneGlowGeometry}
                        face="back"
                        faceZ={faceZ}
                        glowMaterial={hoverBackGlowMaterial}
                        glowMaterialRef={hoverBackGlowMatRef}
                        glowMeshRef={hoverBackGlowMeshRef}
                        rimBottomMatRef={hoverRimBottomMatRef}
                        rimLeftMatRef={hoverRimLeftMatRef}
                        rimRightMatRef={hoverRimRightMatRef}
                        rimTopMatRef={hoverRimTopMatRef}
                    />
                    <TileBoardReadabilityMarkers
                        faceUp={faceUp}
                        faceZ={faceZ}
                        findableCornerRingGeometry={findableCornerRingGeometry}
                        matchedEdgeGeometry={matchedEdgeGeometry}
                        nonPickableBack={nonPickableBack}
                        powerBackAccent={powerBackAccent}
                        selectedTraitFollowupBack={selectedTraitFollowupBack}
                        spotlightBountyOnBack={spotlightBountyOnBack}
                        spotlightWardOnBack={spotlightWardOnBack}
                        stickyFingerSlotMark={stickyFingerSlotMark}
                        anchorMarkBack={presentationNBackAnchor}
                        board={board}
                        tile={tile}
                        traitComboBack={traitComboBack}
                        traitComboSurgeBack={traitComboSurgeBack}
                        traitLaneBack={traitLaneBack}
                        traitRewardHotBack={traitRewardHotBack}
                        traitRouteTargetBack={traitRouteTargetBack}
                    />
                    {seenMarkBack && !faceUp ? <SeenCardMark faceZ={faceZ} tileId={tile.id} /> : null}
                    {isPinned && !faceUp && tile.state === 'hidden' ? <PinnedCardMark faceZ={faceZ} tileId={tile.id} /> : null}
                    <TileBoardHoverChrome
                        arcaneGlowGeometry={arcaneGlowGeometry}
                        face="front"
                        faceZ={faceZ}
                        glowMaterial={hoverFrontGlowMaterial}
                        glowMaterialRef={hoverFrontGlowMatRef}
                        glowMeshRef={hoverFrontGlowMeshRef}
                        rimBottomMatRef={hoverFrontRimBottomMatRef}
                        rimLeftMatRef={hoverFrontRimLeftMatRef}
                        rimRightMatRef={hoverFrontRimRightMatRef}
                        rimTopMatRef={hoverFrontRimTopMatRef}
                    />
                    <TileBoardEffectOverlays
                        arcaneGlowGeometry={arcaneGlowGeometry}
                        curseRingGeometry={curseRingGeometry}
                        faceZ={faceZ}
                        findableCornerRingGeometry={findableCornerRingGeometry}
                        focusGlowMatRef={focusGlowMatRef}
                        focusGlowMaterial={focusGlowMaterial}
                        focusGlowMeshRef={focusGlowMeshRef}
                        focusRimMatRef={focusRimMatRef}
                        focusRingGeometry={focusRingGeometry}
                        graphicsQuality={graphicsQuality}
                        matchedRimFireMaterial={matchedRimFireMaterial}
                        matchedVictoryFlameMatRef={matchedVictoryFlameMatRef}
                        matchedVictoryFlameMeshRef={matchedVictoryFlameMeshRef}
                        memorizeCurseHighlight={memorizeCurseHighlight}
                        overlayGeometry={overlayGeometry}
                        overlayMaterialRef={overlayDissolveRef}
                        overlayTexture={overlayTexture}
                        overlayZ={overlayZ}
                        pairProximityDistance={pairProximityDistance}
                        resolvingGlowMatRef={resolvingGlowMatRef}
                        resolvingGlowMaterial={resolvingGlowMaterial}
                        resolvingGlowMeshRef={resolvingGlowMeshRef}
                        resolvingInnerGeometry={resolvingInnerGeometry}
                        resolvingRimMatRef={resolvingRimMatRef}
                        spotlightBountyHighlight={spotlightBountyHighlight}
                        spotlightWardHighlight={spotlightWardHighlight}
                        stickyFingerSlotMark={stickyFingerSlotMark}
                        surfaceVariant={surfaceVariant}
                        tile={tile}
                    />
                </group>
            </group>
        </>
    );
};

TileBezelInner.displayName = 'TileBezel';

export const TileBezel = memo(TileBezelInner);
