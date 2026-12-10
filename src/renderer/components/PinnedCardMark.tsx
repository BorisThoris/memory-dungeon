import { CircleGeometry, DoubleSide } from 'three';
import { BOARD_MARK_PLATE, BOARD_MARKS } from './boardMarkPalette';
import { SEEN_CARD_MARK_CENTER, SEEN_CARD_MARK_PLATE_RADIUS } from './seenCardMarkLayout';
import { noopMeshRaycast } from './tileBoardPick';
import { DUNGEON_BOARD_STAGE_LAYER_POLICY } from './tileBoardStageLayers';

/**
 * Where the pin mark sits on a face-down card's back, as the player sees it: the seen mark's
 * mirror in the upper-right corner, clear of the trait mark below the seal and the element's rune.
 */
const PINNED_CARD_MARK_CENTER = { x: -SEEN_CARD_MARK_CENTER.x, y: SEEN_CARD_MARK_CENTER.y } as const;

const PLATE_GEOMETRY = new CircleGeometry(SEEN_CARD_MARK_PLATE_RADIUS, 32);
/** The pin's head. */
const HEAD_GEOMETRY = new CircleGeometry(0.052, 24);
/** The pin's point: a triangle whose tip points down (its first vertex at -90 degrees). */
const POINT_GEOMETRY = new CircleGeometry(0.06, 3, -Math.PI / 2);

const PINNED_CARD_MARK_PARTS = [
    { geometry: HEAD_GEOMETRY, y: 0.034, glyph: 'pin-head' },
    { geometry: POINT_GEOMETRY, y: -0.034, glyph: 'pin-point' }
] as const;

/**
 * A pinned face-down card (the Pin tool, `pinnedTileIds`). It used to say so only by a warm tint
 * over the whole back, which on the ember back was dE00 2.9 from an unpinned card: a colour-only
 * cue under the noticeable step. Colour clarity (2026-12-10) gave it a shape: a map pin, light on a
 * dark disc, which no trait mark (pips and bars), element rune or the seen tick looks like.
 * Drawn in the back's own frame, as the seen mark is (`SeenCardMark`).
 */
export const PinnedCardMark = ({ faceZ, tileId }: { faceZ: number; tileId: string }) => (
    <group position={[0, 0, -faceZ - 0.056]} rotation={[0, Math.PI, 0]}>
        <group
            position={[PINNED_CARD_MARK_CENTER.x, PINNED_CARD_MARK_CENTER.y, 0.00062]}
            userData={{ pinnedMarkTileId: tileId }}
        >
            <mesh
                geometry={PLATE_GEOMETRY}
                raycast={noopMeshRaycast}
                renderOrder={DUNGEON_BOARD_STAGE_LAYER_POLICY.objectiveRing.renderOrder}
            >
                <meshBasicMaterial
                    forceSinglePass
                    color={BOARD_MARK_PLATE.color}
                    depthTest
                    depthWrite={false}
                    opacity={BOARD_MARK_PLATE.opacity}
                    side={DoubleSide}
                    toneMapped={false}
                    transparent
                />
            </mesh>
            {PINNED_CARD_MARK_PARTS.map((part) => (
                <mesh
                    geometry={part.geometry}
                    key={part.glyph}
                    position={[0, part.y, 0.00004]}
                    raycast={noopMeshRaycast}
                    renderOrder={DUNGEON_BOARD_STAGE_LAYER_POLICY.objectiveGlyph.renderOrder}
                    userData={{ pinnedMarkGlyph: part.glyph }}
                >
                    <meshBasicMaterial
                        forceSinglePass
                        color={BOARD_MARKS.pinned.color}
                        depthTest
                        depthWrite={false}
                        opacity={BOARD_MARKS.pinned.opacity}
                        side={DoubleSide}
                        toneMapped={false}
                        transparent
                    />
                </mesh>
            ))}
        </group>
    </group>
);
