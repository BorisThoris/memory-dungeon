import { pixelTwins, styled, styledList } from '../../ui-pixel/pixelUiArt';
import type { RelicId } from '../../../../shared/contracts';

/**
 * The relics' art on the store stop (ST-7): one painted object per relic the rules-116 shelf can offer, cut to a
 * small WebP from the local Z-Image-Turbo batch (`scripts/card-pipeline/relics.zimage.manifest.json`, the picks in
 * `relics.zimage.picks.json`, AI-generated and disclosed in `ASSET_SOURCES.md`). Rarity is not in the painting: a
 * ranked relic is offered at every rarity, so the frame around it says that (`StoreRelicArt`). A relic without a
 * painting (a legacy or held-back one a run can still hold) falls back to its drawn glyph.
 */
const files = import.meta.glob<string>('./relic-*.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('relics', files);

const RELIC_ART: Readonly<Partial<Record<RelicId, string>>> = Object.fromEntries(
    Object.entries(files).map(([path, url]) => [path.replace(/^\.\/relic-/u, '').replace(/\.webp$/u, '').replace(/-/gu, '_'), url])
);

export const relicArtUrl = (id: string): string | null => styled(PIXEL, RELIC_ART[id as RelicId] ?? null);

/** Every relic painting, for the run preload (`preloadRelicArtImages`): nothing streams in play. */
export const getRelicArtUrls = (): string[] => styledList(PIXEL, Object.values(RELIC_ART).filter((url): url is string => typeof url === 'string'));
