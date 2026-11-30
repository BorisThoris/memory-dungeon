import { InstancedMesh, Matrix4, Mesh, type Camera, type Object3D, type Raycaster, type Vector2 } from 'three';
import {
    clientPointToNormalizedDeviceCoordinates,
    firstTileIdFromPickIntersections,
    isUsableClientRect,
    type ClientRectLike,
    type TilePickIntersectionLike
} from './tileBoardPointerPick';
import { objectClientRectFromCameraProjection, type ClientBoxRect } from './tileBoardScreenRect';

export interface TileBoardDomElementLike {
    getBoundingClientRect(): ClientRectLike;
}

export interface TileBoardRaycasterLike {
    intersectObjects(objects: Object3D[], recursive?: boolean): TilePickIntersectionLike[];
    setFromCamera(pointer: Vector2, camera: Camera): void;
}

export const getTileClientRectByIdFromBoard = ({
    boardGroup,
    camera,
    domElement,
    tileId,
    tileObjects
}: {
    boardGroup: Object3D | null;
    camera: Camera;
    domElement: TileBoardDomElementLike;
    tileId: string;
    tileObjects: ReadonlyMap<string, Object3D>;
}): ClientBoxRect | null => {
    if (!boardGroup) {
        return null;
    }

    const rect = domElement.getBoundingClientRect();
    if (!isUsableClientRect(rect)) {
        return null;
    }

    const tileObject = tileObjects.get(tileId) ?? null;

    if (!tileObject) {
        return null;
    }

    if (tileObject instanceof InstancedMesh) {
        const instance = (tileObject.userData.tileIds as string[]).indexOf(tileId);
        if (instance < 0) return null;
        tileObject.updateWorldMatrix(true, false);
        const local = new Matrix4(); tileObject.getMatrixAt(instance, local);
        const proxy = new Mesh(tileObject.geometry, tileObject.material);
        proxy.matrixAutoUpdate = false;
        proxy.matrix.copy(tileObject.matrixWorld).multiply(local);
        return objectClientRectFromCameraProjection({ camera, object: proxy, rect });
    }
    return objectClientRectFromCameraProjection({ camera, object: tileObject, rect });
};

export const pickTileAtClientPointFromBoard = ({
    boardGroup,
    camera,
    clientX,
    clientY,
    domElement,
    onTilePick,
    pickPointer,
    raycaster,
    tileObjects
}: {
    boardGroup: Object3D | null;
    camera: Camera;
    clientX: number;
    clientY: number;
    domElement: TileBoardDomElementLike;
    onTilePick: (tileId: string) => void;
    pickPointer: Vector2;
    raycaster: Raycaster | TileBoardRaycasterLike;
    tileObjects: ReadonlyMap<string, Object3D>;
}): boolean => {
    if (!boardGroup) {
        return false;
    }

    const rect = domElement.getBoundingClientRect();
    const pointer = clientPointToNormalizedDeviceCoordinates(clientX, clientY, rect);

    if (!pointer) {
        return false;
    }

    pickPointer.set(pointer.x, pointer.y);
    raycaster.setFromCamera(pickPointer, camera);

    const tileId = firstTileIdFromPickIntersections(raycaster.intersectObjects([...new Set(tileObjects.values())], false));

    if (!tileId) {
        return false;
    }

    onTilePick(tileId);
    return true;
};

/** One trait mark as the camera draws it: the card it sits on, its trait, and each glyph's client box. */
export interface TraitMarkClientRects {
    glyphs: ClientBoxRect[];
    kind: string;
    /** The face (where a trait shows today) or the back. */
    side: 'face' | 'back';
    tileId: string;
}

/**
 * Every trait mark on the board, projected to client pixels (ST-5: the marks have to read on a
 * 7-inch Deck screen, so the fit contract measures what is drawn rather than the geometry's
 * numbers). Marks are found by the `userData` `TileBoardReadabilityMarkers` puts on them; a mark
 * on a card the camera does not draw (an instanced distant card) or a side turned away is not listed.
 */
export const getTraitMarkClientRectsFromBoard = ({
    boardGroup,
    camera,
    domElement
}: {
    boardGroup: Object3D | null;
    camera: Camera;
    domElement: TileBoardDomElementLike;
}): TraitMarkClientRects[] => {
    const rect = domElement.getBoundingClientRect();
    if (!boardGroup || !isUsableClientRect(rect)) {
        return [];
    }
    boardGroup.updateWorldMatrix(true, true);
    const marks: TraitMarkClientRects[] = [];
    boardGroup.traverseVisible((object) => {
        const tileId = object.userData?.traitMarkTileId as string | undefined;
        if (!tileId) {
            return;
        }
        const glyphs = object.children
            .filter((child) => child.userData?.traitMarkGlyph && child.visible)
            .map((child) => objectClientRectFromCameraProjection({ camera, object: child, rect }))
            .filter((box): box is ClientBoxRect => box != null);
        marks.push({ glyphs, kind: String(object.userData.traitMarkKind ?? ''), side: object.userData.traitMarkSide === 'back' ? 'back' : 'face', tileId });
    });
    return marks;
};
