import { pixelTwins, styled, styledList } from '../../ui-pixel/pixelUiArt';
/**
 * The floor residents painted (batch D of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): the lost sock, the nervous torchbearer,
 * the hoarding rat, the gossiping skull, the off-duty guard and the sticky toffee, each on a round stone medallion in the
 * gold-teal style, from the local Z-Image-Turbo batch (`scripts/card-pipeline/residents.zimage.manifest.json`, picks in
 * `residents.zimage.picks.json`, AI-generated and disclosed in `ASSET_SOURCES.md`). A resident without a painting keeps
 * its drawn line portrait (`FloorResident.tsx`).
 */
const files = import.meta.glob<string>('./resident-*.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('residents', files);

const RESIDENT_ART: Readonly<Record<string, string>> = Object.fromEntries(
    Object.entries(files).map(([path, url]) => [path.replace(/^\.\/resident-/u, '').replace(/\.webp$/u, '').replace(/-/gu, '_'), url])
);

export const residentArtUrl = (id: string): string | null => styled(PIXEL, RESIDENT_ART[id] ?? null);

/** Every resident painting, for the run preload: a resident appears on the board mid-run. */
export const getResidentArtUrls = (): string[] => styledList(PIXEL, Object.values(RESIDENT_ART));
