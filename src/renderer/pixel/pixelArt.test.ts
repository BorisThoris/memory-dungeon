import { describe, expect, it, vi } from 'vitest';
import { isPixelArtActive, onPixelArtChange, pixelBoardDpr, setPixelArtActive } from './pixelArtMode';
import { PIXEL_FACE_COUNT, pixelFaceIndexForUrl, pixelFaceSpec, registerPixelFaceUrls } from './pixelCards';
import { PIXEL_ICON_ORDER, PIXEL_ICONS } from './pixelIcons';
import { PIXEL_PALETTE } from './pixelPalette';

describe('pixel art', () => {
    it('draws every icon on a 15x15 grid in ramp digits', () => {
        for (const name of PIXEL_ICON_ORDER) {
            const rows = PIXEL_ICONS[name]!;
            expect(rows, name).toHaveLength(15);
            for (const row of rows) expect(row, name).toMatch(/^[.1-4]{15}$/);
        }
    });

    it('tells all 80 faces apart by icon and colour', () => {
        const seen = new Set<string>();
        for (let n = 0; n < PIXEL_FACE_COUNT; n++) {
            const { icon, ramp } = pixelFaceSpec(n);
            seen.add(`${icon}/${ramp}`);
        }
        expect(seen.size).toBe(PIXEL_FACE_COUNT);
    });

    it('keeps a face to its illustration, and an unknown one to a stable face', () => {
        registerPixelFaceUrls(['/a.webp', '/b.webp'], 'http://x/');
        expect(pixelFaceIndexForUrl('/b.webp')).toBe(1);
        const unknown = pixelFaceIndexForUrl('/never-registered.webp');
        expect(unknown).toBe(pixelFaceIndexForUrl('/never-registered.webp'));
        expect(unknown).toBeGreaterThanOrEqual(0);
        expect(unknown).toBeLessThan(PIXEL_FACE_COUNT);
    });

    it('holds the palette to 32 colours', () => {
        expect(Object.keys(PIXEL_PALETTE)).toHaveLength(32);
    });

    it('renders the board at about 420 pixels across, never above the CSS size', () => {
        expect(pixelBoardDpr(1680)).toBeCloseTo(0.25);
        expect(pixelBoardDpr(300)).toBe(1);
        expect(pixelBoardDpr(100_000)).toBeGreaterThan(0);
    });

    it('marks the document and tells listeners once per change', () => {
        const html = { classList: { toggle: vi.fn() } } as unknown as HTMLElement;
        const heard = vi.fn();
        const stop = onPixelArtChange(heard);
        setPixelArtActive(true, html);
        setPixelArtActive(true, html);
        expect(isPixelArtActive()).toBe(true);
        expect(heard).toHaveBeenCalledTimes(1);
        setPixelArtActive(false, html);
        expect(heard).toHaveBeenCalledTimes(2);
        expect(html.classList.toggle).toHaveBeenLastCalledWith('pixel-art', false);
        stop();
    });
});
