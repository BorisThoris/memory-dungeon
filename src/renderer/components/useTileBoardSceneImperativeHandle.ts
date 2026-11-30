import {
    useImperativeHandle,
    useRef,
    type RefObject,
    type Ref
} from 'react';
import {
    Raycaster,
    Vector2,
    type Camera,
    type Group,
    type Mesh,
    type WebGLRenderer
} from 'three';
import {
    getTileClientRectByIdFromBoard,
    getTraitMarkClientRectsFromBoard,
    type TraitMarkClientRects,
    pickTileAtClientPointFromBoard
} from './tileBoardImperativeHandle';

export interface TileBoardSceneHandle {
    getTileClientRectById: (
        tileId: string
    ) => { bottom: number; height: number; left: number; right: number; top: number; width: number } | null;
    /** Every trait mark the camera draws, in client pixels (the fit contract's 7-inch check). */
    getTraitMarkClientRects: () => TraitMarkClientRects[];
    pickTileAtClientPoint: (clientX: number, clientY: number) => boolean;
}

interface UseTileBoardSceneImperativeHandleInput {
    boardGroupRef: RefObject<Group | null>;
    camera: Camera;
    gl: WebGLRenderer;
    onTilePick: (tileId: string) => void;
    ref: Ref<TileBoardSceneHandle>;
    tilePickMeshesRef: RefObject<Map<string, Mesh>>;
}

export const useTileBoardSceneImperativeHandle = ({
    boardGroupRef,
    camera,
    gl,
    onTilePick,
    ref,
    tilePickMeshesRef
}: UseTileBoardSceneImperativeHandleInput): void => {
    const pickRaycasterRef = useRef<Raycaster>(new Raycaster());
    const pickPointerRef = useRef<Vector2>(new Vector2());

    useImperativeHandle(
        ref,
        () => ({
            getTileClientRectById: (tileId: string) => {
                return getTileClientRectByIdFromBoard({
                    boardGroup: boardGroupRef.current,
                    camera,
                    domElement: gl.domElement,
                    tileId,
                    tileObjects: tilePickMeshesRef.current
                });
            },
            getTraitMarkClientRects: () =>
                getTraitMarkClientRectsFromBoard({ boardGroup: boardGroupRef.current, camera, domElement: gl.domElement }),
            pickTileAtClientPoint: (clientX: number, clientY: number): boolean => {
                return pickTileAtClientPointFromBoard({
                    boardGroup: boardGroupRef.current,
                    camera,
                    clientX,
                    clientY,
                    domElement: gl.domElement,
                    onTilePick,
                    pickPointer: pickPointerRef.current,
                    raycaster: pickRaycasterRef.current,
                    tileObjects: tilePickMeshesRef.current
                });
            }
        }),
        [boardGroupRef, camera, gl, onTilePick, tilePickMeshesRef]
    );
};
