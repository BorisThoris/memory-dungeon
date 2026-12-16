import type { MutableRefObject, RefObject, ReactNode } from 'react';
import type { Group, PlaneGeometry, ShaderMaterial } from 'three';
import type { BoardState, GraphicsQualityPreset, RunStatus } from '../../shared/contracts';
import { TileBoardParticles } from './TileBoardParticles';
import { MeteorStrike } from './MeteorStrike';
import { ColossusStone } from './ColossusStone';
import { FoldWall } from './FoldWall';
import { LayerEdges } from './LayerEdges';
import { SpiralSeals } from './SpiralSeals';
import { HoldSeeds } from './HoldSeeds';
import type { ComboHeatThemeId } from '../../shared/combo-heat-rules';
import type { TileBezelFrameBag } from './tileBoardFrameBag';
import type { TiltVector } from '../platformTilt/platformTiltTypes';
import { TileBezel, type TileHoverTiltState } from './TileBezel';
import { noopMeshRaycast } from './tileBoardPick';
import { TileBezelFrameRegistryContext, TilePickMeshRegistryContext } from './tileBoardSceneRegistries';
import type { TileBoardRow } from './tileBoardRows';
import type { TileBoardRuneFieldMetrics } from './tileBoardRuneField';

interface TileBoardSceneBoardGroupProps {
    distantCards?: ReactNode;
    board: BoardState;
    compact: boolean;
    /** The Hold's held pairs' tile ids (`hold-rules.ts`), marked where they left the board. */
    heldSeedIds?: readonly string[];
    runStatus: RunStatus;
    particleFrames: RefObject<Map<string, TileBezelFrameBag>>;
    visualTime: MutableRefObject<number>;
    /** Chain meter fill, 0..1: how hard the card backs burn. */
    cardHeat: number;
    combo?: number;
    comboTheme?: ComboHeatThemeId;
    cardGlowAnimated: boolean;
    boardColumns: number;
    boardEntranceMotionBudgetMs: number;
    boardEntranceMotionDeadlineMs: number;
    boardEntranceStaggerTileCount: number;
    boardGroupRef: RefObject<Group | null>;
    boardRows: number;
    boardRuneFieldGeometry: PlaneGeometry;
    boardRuneFieldMaterial: ShaderMaterial;
    boardRuneFieldMatRef: RefObject<ShaderMaterial | null>;
    boardRuneFieldMetrics: TileBoardRuneFieldMetrics;
    fieldTiltRef: MutableRefObject<TiltVector>;
    flipLocked: boolean;
    focusedTileId: string | null;
    graphicsQuality: GraphicsQualityPreset;
    /** The height this floor's faces are baked at (`cardFaceDetail.ts`). */
    faceHeight?: number;
    hostConsolidatesTileFrames: boolean;
    hoverTiltRef: MutableRefObject<TileHoverTiltState>;
    interactionSuppressed: boolean;
    interactive: boolean;
    onTilePick: (tileId: string) => void;
    onTileHover?: (tileId: string | null) => void;
    reduceMotion: boolean;
    resolvingMatchWaveKey: string | null;
    shuffleMotionBudgetMs: number;
    shuffleMotionDeadlineMs: number;
    shuffleStaggerTileCount: number;
    textureRevision: number;
    tileBezelRows: readonly TileBoardRow[];
    /** A face-down card never shown, holding a detailed card's shader programs on a board of atlas pages (`cardProgramKeeper.ts`). */
    programKeeperRow?: TileBoardRow | null;
    tileFieldParallaxEnabled: boolean;
}

export const TileBoardSceneBoardGroup = ({
    distantCards,
    board,
    compact,
    heldSeedIds,
    runStatus,
    particleFrames,
    visualTime,
    cardGlowAnimated,
    cardHeat,
    combo = 0,
    comboTheme,
    boardColumns,
    boardEntranceMotionBudgetMs,
    boardEntranceMotionDeadlineMs,
    boardEntranceStaggerTileCount,
    boardGroupRef,
    boardRows,
    boardRuneFieldGeometry,
    boardRuneFieldMaterial,
    boardRuneFieldMatRef,
    boardRuneFieldMetrics,
    fieldTiltRef,
    flipLocked,
    focusedTileId,
    graphicsQuality,
    faceHeight,
    hostConsolidatesTileFrames,
    hoverTiltRef,
    interactionSuppressed,
    interactive,
    onTilePick,
    onTileHover,
    reduceMotion,
    resolvingMatchWaveKey,
    shuffleMotionBudgetMs,
    shuffleMotionDeadlineMs,
    shuffleStaggerTileCount,
    textureRevision,
    tileBezelRows,
    programKeeperRow = null,
    tileFieldParallaxEnabled
}: TileBoardSceneBoardGroupProps) => {
    const bezel = (
        {
            faceUp,
            fieldAmp,
            focusDimmed,
            isPinned,
            memorizeCurseHighlight,
            nonPickableBack,
            pairProximityDistance,
            powerBackAccent,
            presentationNBackAnchor,
            presentationSilhouette,
            presentationWideRecall,
            resolvingSelection,
            seenMarkBack,
            selectedTraitFollowupBack,
            shuffleBoardOrderIndex,
            spotlightBountyHighlight,
            spotlightBountyOnBack,
            spotlightWardHighlight,
            spotlightWardOnBack,
            stickyFingerSlotMark,
            tile,
            traitComboBack,
            traitComboSurgeBack,
            traitLaneBack,
            traitRewardHotBack,
            traitRouteReadabilityIntensity,
            traitRouteTargetBack,
            transform,
            tutorialPairOrdinal
        }: TileBoardRow,
        keeper = false
    ) => (
        <TileBezel
            key={keeper ? `program-keeper:${tile.id}` : tile.id}
            faceUp={faceUp}
            fieldAmp={fieldAmp}
            fieldTiltRef={fieldTiltRef}
            tileFieldParallaxEnabled={tileFieldParallaxEnabled}
            flipLocked={flipLocked}
            focusDimmed={focusDimmed}
            selectedTraitFollowupBack={selectedTraitFollowupBack}
            seenMarkBack={seenMarkBack}
            nonPickableBack={nonPickableBack}
            stickyFingerSlotMark={stickyFingerSlotMark}
            traitComboBack={traitComboBack}
            traitComboSurgeBack={traitComboSurgeBack}
            traitLaneBack={traitLaneBack}
            traitRewardHotBack={traitRewardHotBack}
            traitRouteReadabilityIntensity={traitRouteReadabilityIntensity}
            traitRouteTargetBack={traitRouteTargetBack}
            hostConsolidatesTileFrames={keeper || hostConsolidatesTileFrames}
            hoverTiltRef={hoverTiltRef}
            keyboardFocused={!keeper && focusedTileId === tile.id}
            pairProximityDistance={pairProximityDistance}
            powerBackAccent={powerBackAccent}
            tutorialPairOrdinal={tutorialPairOrdinal}
            presentationNBackAnchor={presentationNBackAnchor}
            presentationSilhouette={presentationSilhouette}
            presentationWideRecall={presentationWideRecall}
            spotlightBountyHighlight={spotlightBountyHighlight}
            spotlightBountyOnBack={spotlightBountyOnBack}
            spotlightWardHighlight={spotlightWardHighlight}
            spotlightWardOnBack={spotlightWardOnBack}
            interactionSuppressed={interactionSuppressed}
            interactive={keeper ? false : interactive}
            isPinned={isPinned}
            memorizeCurseHighlight={memorizeCurseHighlight}
            onTilePick={onTilePick}
            onTileHover={onTileHover}
            reduceMotion={reduceMotion}
            resolvingMatchWaveKey={resolvingMatchWaveKey}
            resolvingSelection={resolvingSelection}
            shuffleBoardOrderIndex={shuffleBoardOrderIndex}
            shuffleMotionBudgetMs={shuffleMotionBudgetMs}
            shuffleMotionDeadlineMs={shuffleMotionDeadlineMs}
            shuffleStaggerTileCount={shuffleStaggerTileCount}
            boardEntranceMotionDeadlineMs={boardEntranceMotionDeadlineMs}
            boardEntranceMotionBudgetMs={boardEntranceMotionBudgetMs}
            boardEntranceStaggerTileCount={boardEntranceStaggerTileCount}
            boardRows={boardRows}
            boardColumns={boardColumns}
            board={board}
            cardGlowAnimated={cardGlowAnimated}
            cardHeat={cardHeat}
            textureRevision={textureRevision}
            tile={tile}
            transform={transform}
            graphicsQuality={graphicsQuality}
            faceHeight={faceHeight}
        />
    );
    return (
        <group ref={boardGroupRef} rotation={[0, 0, 0]}>
            {distantCards}
            {board.meteorImpact && <MeteorStrike key={board.meteorImpact.key} board={board} compact={compact} reduceMotion={reduceMotion} time={visualTime} />}
            {/* The rules-63 Colossus, two cells by two at the head of the grid (`ColossusStone.tsx`). */}
            {/* The Fold's wall between its two rooms, open on the doorway (`FoldWall.tsx`). */}
            {board.fold && <FoldWall board={board} compact={compact} />}
            {/* Layers: the edge of the card waiting under each covered cell (`LayerEdges.tsx`). */}
            {board.beneath && <LayerEdges board={board} compact={compact} reduceMotion={reduceMotion} />}
            {/* The Spiral: a slab of stone on every sealed cell (`SpiralSeals.tsx`). */}
            {board.spiralRingsSealed ? <SpiralSeals board={board} compact={compact} reduceMotion={reduceMotion} time={visualTime} /> : null}
            {/* The Hold: a gold seed where each held pair left the board (`HoldSeeds.tsx`). */}
            {heldSeedIds && heldSeedIds.length > 0 ? <HoldSeeds board={board} heldSeedIds={heldSeedIds} compact={compact} reduceMotion={reduceMotion} time={visualTime} /> : null}
            {board.colossus?.form === 'fixed' && <ColossusStone key={board.level} board={board} compact={compact} reduceMotion={reduceMotion} rows={boardRows} time={visualTime} />}
            <TileBoardParticles board={board} compact={compact} graphicsQuality={graphicsQuality}
                reduceMotion={reduceMotion} runStatus={runStatus} frames={particleFrames} cardHeat={cardHeat} combo={combo} comboTheme={comboTheme} time={visualTime}
                sharedFrameClock={hostConsolidatesTileFrames} />
            {graphicsQuality !== 'low' ? (
                <mesh
                    geometry={boardRuneFieldGeometry}
                    position={[boardRuneFieldMetrics.centerX, boardRuneFieldMetrics.centerY, -0.075]}
                    raycast={noopMeshRaycast}
                    renderOrder={-20}
                >
                    <primitive ref={boardRuneFieldMatRef} object={boardRuneFieldMaterial} attach="material" />
                </mesh>
            ) : null}
            {tileBezelRows.map((row) => bezel(row))}
            {programKeeperRow ? (
                <TileBezelFrameRegistryContext.Provider value={null}>
                    <TilePickMeshRegistryContext.Provider value={null}>
                        <group name="card-program-keeper" visible={false}>
                            {bezel(programKeeperRow, true)}
                        </group>
                    </TilePickMeshRegistryContext.Provider>
                </TileBezelFrameRegistryContext.Provider>
            ) : null}
        </group>
    );
};
