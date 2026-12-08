import { CircleGeometry, DoubleSide, PlaneGeometry } from 'three';
import { noopMeshRaycast } from './tileBoardPick';
import { DUNGEON_BOARD_STAGE_LAYER_POLICY } from './tileBoardStageLayers';
import {
    SEEN_CARD_MARK_CENTER,
    SEEN_CARD_MARK_COLOR,
    SEEN_CARD_MARK_PLATE_RADIUS,
    seenCardMarkStrokes
} from './seenCardMarkLayout';

const SEEN_MARK_PLATE_GEOMETRY = new CircleGeometry(SEEN_CARD_MARK_PLATE_RADIUS, 32);
const SEEN_MARK_STROKE_GEOMETRY = new PlaneGeometry(1, 1, 1, 1);
const SEEN_MARK_STROKES = seenCardMarkStrokes();

/**
 * The seen-card mark (Mark seen cards, `seenCards.ts`): an ivory tick on a dark disc in the back's corner of a
 * face-down card that was face up this floor. Drawn in the back's own frame, as the hidden readability markers are
 * (`TileBoardReadabilityMarkers`): that frame's half turn undoes the face-down card's own, so the layout reads as
 * the player sees it (checked in `e2e/seen-card-marks.spec.ts`). `userData` lets the fit check find and measure it
 * the way it measures a trait mark (`getTraitMarkClientRectsFromBoard`, kind `seen`).
 */
export const SeenCardMark = ({ faceZ, tileId }: { faceZ: number; tileId: string }) => (
    <group position={[0, 0, -faceZ - 0.056]} rotation={[0, Math.PI, 0]}>
        <group
            position={[SEEN_CARD_MARK_CENTER.x, SEEN_CARD_MARK_CENTER.y, 0.00061]}
            userData={{ traitMarkKind: 'seen', traitMarkSide: 'back', traitMarkTileId: tileId }}
        >
            <mesh
                geometry={SEEN_MARK_PLATE_GEOMETRY}
                raycast={noopMeshRaycast}
                renderOrder={DUNGEON_BOARD_STAGE_LAYER_POLICY.objectiveRing.renderOrder}
            >
                <meshBasicMaterial
                    forceSinglePass
                    color="#07060b"
                    depthTest
                    depthWrite={false}
                    opacity={0.8}
                    side={DoubleSide}
                    toneMapped={false}
                    transparent
                />
            </mesh>
            {SEEN_MARK_STROKES.map((stroke, index) => (
                <mesh
                    geometry={SEEN_MARK_STROKE_GEOMETRY}
                    key={`seen-stroke-${index}`}
                    position={[stroke.x, stroke.y, 0.00004]}
                    raycast={noopMeshRaycast}
                    renderOrder={DUNGEON_BOARD_STAGE_LAYER_POLICY.objectiveGlyph.renderOrder}
                    rotation={[0, 0, stroke.angle]}
                    scale={[stroke.length, stroke.thickness, 1]}
                    userData={{ traitMarkGlyph: 'tick' }}
                >
                    <meshBasicMaterial
                        forceSinglePass
                        color={SEEN_CARD_MARK_COLOR}
                        depthTest
                        depthWrite={false}
                        opacity={0.96}
                        side={DoubleSide}
                        toneMapped={false}
                        transparent
                    />
                </mesh>
            ))}
        </group>
    </group>
);
