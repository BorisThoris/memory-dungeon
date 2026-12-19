import { pixelTwins, styled, styledList } from '../../ui-pixel/pixelUiArt';
/**
 * The store stop's tools painted as objects (batch A of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): Another life, A peek,
 * A shuffle, A bomb, A sweep and Inscribe, in the relics' gold-teal style so the "Need help now?" row and the starting
 * kits sit beside the relic paintings. Cut to small WebPs from the local Z-Image-Turbo batch
 * (`scripts/card-pipeline/store-wares.zimage.manifest.json`, picks in `store-wares.zimage.picks.json`, AI-generated
 * and disclosed in `ASSET_SOURCES.md`). A ware without a painting falls back to its drawn glyph (`storeWareGlyphs.tsx`).
 */
const files = import.meta.glob<string>('./ware-*.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('wares', files);

const WARE_ART: Readonly<Record<string, string>> = Object.fromEntries(
    Object.entries(files).map(([path, url]) => [path.replace(/^\.\/ware-/u, '').replace(/\.webp$/u, '').replace(/-/gu, '_'), url])
);

export const wareArtUrl = (id: string): string | null => styled(PIXEL, WARE_ART[id] ?? null);

/** Every ware painting, for the run preload (`preloadRelicArtImages`): nothing streams in play. */
export const getWareArtUrls = (): string[] => styledList(PIXEL, Object.values(WARE_ART));
