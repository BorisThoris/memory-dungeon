import { useCallback, useRef, type ReactElement } from 'react';
import { isPixelArtActive, onPixelArtChange } from '../pixel/pixelArtMode';
import { paintPixelCardBack } from '../pixel/pixelCards';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, NearestFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SRGBColorSpace } from 'three';
import type { TileSuit } from '../../shared/contracts';
import { getTileSuit, TILE_SUITS } from '../../shared/tile-suit-rules';
import { noopMeshRaycast } from './tileBoardPick';
import { CARD_PLANE_HEIGHT, CARD_PLANE_WIDTH } from './tileShatter';
import { installCardBackInk } from './cardBackInk';
import { ELEMENT_CARD_BACK_BASE, ELEMENT_CARD_BACK_RUNE_INK } from './elementCardBackPalette';
import { carveInkGlyph } from '../ui/inkGlyphCanvas';
import { ELEMENT_RUNE_PATHS } from '../ui/inkGlyphPaths';
import { getElementBackPlateImage, subscribeTextureImageUpdates } from './tileTextures';

/** Clean card bodies and a persistent rune. Fire, water, ice and growth move
 * through the shared particle pool, never as painted-on effects. The body is a quiet painted plate of the element's
 * material (`card-back-element-*.webp`), its mean held on the body colour, under the rune and the ink. */
const W = 320;
const H = Math.round(W * (CARD_PLANE_HEIGHT / CARD_PLANE_WIDTH));
const INSET = 10;
const RADIUS = 22;

const clipCard = (ctx: CanvasRenderingContext2D): void => {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(INSET, INSET, W - INSET * 2, H - INSET * 2, RADIUS);
    else ctx.rect(INSET, INSET, W - INSET * 2, H - INSET * 2);
    ctx.clip();
};
const BASE = ELEMENT_CARD_BACK_BASE;

/** The rune, carved low on the material (`elementCardBackPalette.ts`). */
const RUNE_INK = ELEMENT_CARD_BACK_RUNE_INK;

const paintElement = (canvas: HTMLCanvasElement, suit: TileSuit): void => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    clipCard(ctx);
    ctx.fillStyle = BASE[suit];
    ctx.fillRect(0, 0, W, H);
    // The element's painted material (batch I of the authored-assets plan): a quiet plate whose mean stays on the
    // body colour, so the rune and the ink on top read as before. Until it has decoded, the flat body stands in.
    const plate = getElementBackPlateImage(suit);
    if (plate) ctx.drawImage(plate, 0, 0, W, H);
    // Darken the edge a little so the card keeps its shape on the board.
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
    v.addColorStop(0, 'rgba(0, 0, 0, 0)');
    v.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    // The rune, carved.
    const ink = RUNE_INK[suit];
    const { rune } = getTileSuit(suit);
    if (carveInkGlyph(ctx, ELEMENT_RUNE_PATHS[suit], W / 2, H * 0.52, 120, ink, 1.25)) {
        ctx.restore();
        return;
    }
    ctx.font = 'bold 96px system-ui, "Segoe UI Symbol", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = ink.edge;
    ctx.strokeText(rune, W / 2, H * 0.52);
    ctx.fillStyle = ink.cut;
    ctx.fillText(rune, W / 2, H * 0.52);
    ctx.restore();
};

/** A quiet charge outline; the shared pool supplies the moving motes. */
const EMPOWERED_LIGHT: Readonly<Record<TileSuit, string>> = {
    ember: '255, 170, 60',
    tide: '120, 220, 255',
    bone: '90, 200, 255',
    moss: '170, 255, 110'
};

const paintEmpowered = (canvas: HTMLCanvasElement, suit: TileSuit): void => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const light = EMPOWERED_LIGHT[suit];
    ctx.clearRect(0, 0, W, H);
    // The plane is drawn larger than the card, so the light spills past its edge (`GLOW_SPILL`).
    const m = (W * (GLOW_SPILL - 1)) / (2 * GLOW_SPILL) + INSET / GLOW_SPILL;
    const mh = (H * (GLOW_SPILL - 1)) / (2 * GLOW_SPILL) + INSET / GLOW_SPILL;
    for (const [width, alpha] of [[40, 0.22], [24, 0.45], [12, 0.8], [5, 1]] as const) {
        ctx.strokeStyle = `rgba(${light}, ${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(m, mh, W - m * 2, H - mh * 2, RADIUS);
        else ctx.rect(m, mh, W - m * 2, H - mh * 2);
        ctx.stroke();
    }

};

/** How much larger than the card the empowered glow is drawn. */
const GLOW_SPILL = 1.12;

const textureCache = new Map<string, CanvasTexture>();
/** The backs painted before their plate had decoded: repainted once it lands, in place, so every card keeps its texture. */
const flatBacks = new Map<TileSuit, CanvasTexture>();
let plateWatch: (() => void) | null = null;

const repaintFlatBacks = (): void => {
    for (const [suit, texture] of flatBacks) {
        if (!getElementBackPlateImage(suit)) continue;
        paintElement(texture.image as HTMLCanvasElement, suit);
        texture.needsUpdate = true;
        flatBacks.delete(suit);
    }
    if (flatBacks.size === 0 && plateWatch) {
        plateWatch();
        plateWatch = null;
    }
};

// eslint-disable-next-line react-refresh/only-export-components -- Atlas LOD reuses the original card back.
export const elementTexture = (suit: TileSuit, empowered: boolean): CanvasTexture => {
    const key = `${suit}:${empowered ? 'e' : 'b'}`;
    const cached = textureCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const pixel = isPixelArtActive();
    const pixelContext = pixel ? canvas.getContext('2d') : null;
    if (pixelContext) paintPixelCardBack(pixelContext, canvas, suit, empowered);
    else if (empowered) paintEmpowered(canvas, suit);
    else paintElement(canvas, suit);
    const texture = new CanvasTexture(canvas);
    if (!pixel && !empowered && !getElementBackPlateImage(suit)) {
        flatBacks.set(suit, texture);
        plateWatch ??= subscribeTextureImageUpdates(repaintFlatBacks);
    }
    texture.colorSpace = SRGBColorSpace;
    // Mipmapped: a tilted or distant card shrinks this, and without mips it shimmers.
    texture.minFilter = pixel ? NearestFilter : LinearMipmapLinearFilter;
    texture.magFilter = pixel ? NearestFilter : LinearFilter;
    texture.generateMipmaps = !pixel;
    textureCache.set(key, texture);
    return texture;
};

/** Paint every element's back and glow before play (the board's floor warmup calls it). */
// eslint-disable-next-line react-refresh/only-export-components -- GPU warmup must upload the same cached textures used below.
export const prewarmElementCardTextures = (upload?: (texture: CanvasTexture) => void): void => {
    for (const suit of TILE_SUITS) {
        upload?.(elementTexture(suit, false));
        upload?.(elementTexture(suit, true));
    }
};

/**
 * The inked card back is one shader program (`installCardBackInk` keys them all alike), and a back
 * only joins the scene when cards go face down - after the floor's warm-up compile, which runs while
 * the faces are up. So the first flip of a floor compiled it mid-frame (part of a ~300ms frame on a
 * deep floor, profiled). This compiles a stand-in back with the same settings during the warm-up.
 * The stand-in is kept: disposing it would release the very program it compiled.
 */
let warmBack: Scene | null = null;
// eslint-disable-next-line react-refresh/only-export-components -- the floor's warm-up compiles the very program the backs below use.
export const prewarmCardBackShaders = (compile: (scene: Scene) => void): void => {
    if (!warmBack) {
        const material = new MeshBasicMaterial({
            map: elementTexture('ember', false),
            depthTest: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
            side: DoubleSide,
            toneMapped: false
        });
        installCardBackInk(material, 'ember', 0);
        warmBack = new Scene();
        warmBack.add(new Mesh(new PlaneGeometry(CARD_PLANE_WIDTH, CARD_PLANE_HEIGHT), material));
    }
    compile(warmBack);
};

const EmpoweredGlow = ({ suit, reduceMotion }: { suit: TileSuit; reduceMotion: boolean }): ReactElement => {
    const material = useRef<MeshBasicMaterial | null>(null);
    useFrame(({ clock }) => {
        if (!material.current) return;
        material.current.opacity = reduceMotion ? 0.95 : 0.7 + 0.3 * Math.sin(clock.elapsedTime * 3.2);
    });
    return (
        <mesh position={[0, 0, 0.0505]} raycast={noopMeshRaycast} renderOrder={7}>
            <planeGeometry args={[CARD_PLANE_WIDTH * GLOW_SPILL, CARD_PLANE_HEIGHT * GLOW_SPILL]} />
            <meshBasicMaterial
                forceSinglePass
                blending={AdditiveBlending}
                depthTest
                depthWrite={false}
                map={elementTexture(suit, true)}
                opacity={0.85}
                ref={material}
                side={DoubleSide}
                toneMapped={false}
                transparent
            />
        </mesh>
    );
};

/** The card's back, made of its element and inked its own way (`cardBackInk.ts`); brighter while it is empowered. */
export const ElementCardBack = ({
    faceZ,
    suit,
    empowered,
    reduceMotion,
    seed = 0
}: {
    faceZ: number;
    suit: TileSuit;
    empowered: boolean;
    reduceMotion: boolean;
    /** The card's layout seed: its rosette, its corners. */
    seed?: number;
}): ReactElement => {
    const ink = useCallback((material: MeshBasicMaterial | null) => {
        if (material) installCardBackInk(material, suit, seed);
    }, [seed, suit]);
    return <group position={[0, 0, -faceZ]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0, 0.05]} raycast={noopMeshRaycast} renderOrder={7}>
            <planeGeometry args={[CARD_PLANE_WIDTH, CARD_PLANE_HEIGHT]} />
            <meshBasicMaterial
                forceSinglePass
                ref={ink}
                depthTest
                depthWrite={false}
                map={elementTexture(suit, false)}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                side={DoubleSide}
                toneMapped={false}
                transparent
            />
        </mesh>
        {empowered ? <EmpoweredGlow reduceMotion={reduceMotion} suit={suit} /> : null}
    </group>;
};

// The element backs are drawn again in the other style when Pixel art is switched.
onPixelArtChange(() => {
    for (const texture of textureCache.values()) texture.dispose();
    textureCache.clear();
    flatBacks.clear();
});
