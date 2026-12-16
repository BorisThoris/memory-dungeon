import { memo, type MutableRefObject } from 'react';
import {
    DoubleSide,
    MultiplyBlending,
    type CanvasTexture,
    type MeshStandardMaterial,
    type PlaneGeometry,
    type Texture
} from 'three';

import { AnimatedCardGlow, type CardBackSpinPlacement } from './AnimatedCardGlow';
import type { GameplayRenderQualityProfile } from './gameplayRenderProfile';
import { noopMeshRaycast } from './tileBoardPick';
import { CARD_WEAR_Z_SLIVER, type CardWearAssetSet } from './tileBoardCardBend';
import { TutorialPairMarkerPlane } from './TutorialPairMarkerPlane';

interface TileBoardCardSurfaceProps {
    backCardMatRef: MutableRefObject<MeshStandardMaterial | null>;
    backGeometry: PlaneGeometry;
    backNormalMap: Texture | null;
    backRoughnessMap: CanvasTexture | null;
    cardBackArtTexture: CanvasTexture | null;
    /** The back's rune light and its turning medallion, and how hard the chain drives them. */
    cardBackGlowTexture: Texture | null;
    cardBackSpinGeometry: PlaneGeometry;
    cardBackSpinTexture: Texture | null;
    cardBackSpinPlacement: CardBackSpinPlacement | null;
    cardHeat: number;
    /** False on a device that cannot afford the cards' moving light. */
    cardGlowAnimated: boolean;
    /** The gems around the face's frame, lit by the same chain as the back. */
    cardFaceGlowTexture: Texture | null;
    /** True once this card's pair has landed: the back throws a flare. */
    cardMatched: boolean;
    /** False while the card is face up, when its back cannot be seen. */
    cardBackVisible: boolean;
    cardFrontArtTexture: CanvasTexture | null;
    cardPanelDisplacementMap: CanvasTexture | null;
    cardTint: string;
    faceZ: number;
    frontCardMatRef: MutableRefObject<MeshStandardMaterial | null>;
    frontGeometry: PlaneGeometry;
    frontNormalMap: Texture | null;
    frontRoughnessMap: CanvasTexture | null;
    reduceMotion: boolean;
    renderQuality: GameplayRenderQualityProfile;
    seed: number;
    tutorialPairOrdinal: number | null;
    wearAssets: CardWearAssetSet | null;
}

export const TileBoardCardSurface = memo(
    ({
        backCardMatRef,
        backGeometry,
        backNormalMap,
        backRoughnessMap,
        cardBackArtTexture,
        cardBackGlowTexture,
        cardBackSpinGeometry,
        cardBackSpinTexture,
        cardBackSpinPlacement,
        cardBackVisible,
        cardFaceGlowTexture,
        cardGlowAnimated,
        cardHeat,
        cardMatched,
        cardFrontArtTexture,
        cardPanelDisplacementMap,
        cardTint,
        faceZ,
        frontCardMatRef,
        frontGeometry,
        frontNormalMap,
        frontRoughnessMap,
        reduceMotion,
        renderQuality,
        seed,
        tutorialPairOrdinal,
        wearAssets
    }: TileBoardCardSurfaceProps) => (
        <>
            {/*
             * The face is the painted plate with the per-tile illustration drawn over it
             * (`getTileFaceOverlayTexture`). It used to be this plus six SVG frame meshes, which
             * put a third frame on a card that already had two painted ones.
             * Each surface is a single sheet: forceSinglePass keeps both viewing directions
             * during flips without Three's redundant back/front transparency passes.
             */}
            <mesh geometry={frontGeometry} position={[0, 0, faceZ]} raycast={noopMeshRaycast}>
                <meshStandardMaterial
                    ref={frontCardMatRef}
                    alphaTest={0.06}
                    color={cardTint}
                    depthWrite
                    displacementBias={-renderQuality.cardDisplacementScale * 0.5}
                    displacementMap={cardPanelDisplacementMap ?? undefined}
                    displacementScale={renderQuality.cardDisplacementScale}
                    map={cardFrontArtTexture ?? undefined}
                    metalness={renderQuality.cardMetalness}
                    normalMap={frontNormalMap ?? undefined}
                    normalScale={renderQuality.cardNormalScale}
                    roughness={renderQuality.cardRoughness}
                    roughnessMap={frontRoughnessMap ?? undefined}
                    forceSinglePass
                    side={DoubleSide}
                    toneMapped={false}
                    transparent
                />
            </mesh>
            {/* The face answers the run too: the gems around its frame take the same chain. */}
            <group position={[0, 0, faceZ]}>
                <AnimatedCardGlow
                    animated={cardGlowAnimated}
                    geometry={frontGeometry}
                    glowTexture={cardFaceGlowTexture}
                    heat={cardHeat}
                    matched={cardMatched}
                    reduceMotion={reduceMotion}
                    seed={seed}
                    visible={!cardBackVisible}
                    z={CARD_WEAR_Z_SLIVER * 0.5}
                />
            </group>
            {wearAssets ? (
                <mesh
                    geometry={frontGeometry}
                    position={[0, 0, faceZ + CARD_WEAR_Z_SLIVER]}
                    raycast={noopMeshRaycast}
                    renderOrder={6}
                    visible={!cardBackVisible}
                >
                    <meshBasicMaterial
                        blending={MultiplyBlending}
                        depthWrite={false}
                        map={wearAssets.front.texture}
                        polygonOffset
                        polygonOffsetFactor={-1}
                        polygonOffsetUnits={-1}
                        premultipliedAlpha
                        toneMapped={false}
                        transparent
                    />
                </mesh>
            ) : null}
            <mesh geometry={backGeometry} position={[0, 0, -faceZ]} rotation={[0, Math.PI, 0]} raycast={noopMeshRaycast}>
                <meshStandardMaterial
                    ref={backCardMatRef}
                    alphaTest={0.06}
                    color={cardTint}
                    depthWrite
                    displacementBias={-renderQuality.cardDisplacementScale * 0.5}
                    displacementMap={cardPanelDisplacementMap ?? undefined}
                    displacementScale={renderQuality.cardDisplacementScale}
                    map={cardBackArtTexture ?? undefined}
                    metalness={renderQuality.cardMetalness}
                    normalMap={backNormalMap ?? undefined}
                    normalScale={renderQuality.cardNormalScale}
                    roughness={renderQuality.cardRoughness}
                    roughnessMap={backRoughnessMap ?? undefined}
                    forceSinglePass
                    side={DoubleSide}
                    toneMapped={false}
                    transparent
                />
            </mesh>
            {/* The back answers the run: its own light rises with the chain and the labyrinth turns. */}
            <group position={[0, 0, -faceZ]} rotation={[0, Math.PI, 0]}>
                <AnimatedCardGlow
                    animated={cardGlowAnimated}
                    geometry={backGeometry}
                    glowTexture={cardBackGlowTexture}
                    heat={cardHeat}
                    matched={cardMatched}
                    visible={cardBackVisible}
                    reduceMotion={reduceMotion}
                    seed={seed}
                    spinGeometry={cardBackSpinGeometry}
                    spinTexture={cardBackSpinTexture}
                    spinPlacement={cardBackSpinPlacement}
                    z={-CARD_WEAR_Z_SLIVER * 0.5}
                />
            </group>
            {wearAssets ? (
                <mesh
                    geometry={backGeometry}
                    position={[0, 0, -faceZ - CARD_WEAR_Z_SLIVER]}
                    raycast={noopMeshRaycast}
                    renderOrder={6}
                    rotation={[0, Math.PI, 0]}
                    visible={cardBackVisible}
                >
                    <meshBasicMaterial
                        blending={MultiplyBlending}
                        depthWrite={false}
                        map={wearAssets.back.texture}
                        polygonOffset
                        polygonOffsetFactor={-1}
                        polygonOffsetUnits={-1}
                        premultipliedAlpha
                        toneMapped={false}
                        transparent
                    />
                </mesh>
            ) : null}
            {tutorialPairOrdinal != null ? (
                <TutorialPairMarkerPlane faceZ={faceZ} ordinal={tutorialPairOrdinal} />
            ) : null}
        </>
    )
);
TileBoardCardSurface.displayName = 'TileBoardCardSurface';
