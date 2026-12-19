import { pixelTwins, styled, styledList } from '../../ui-pixel/pixelUiArt';
import type { DescentActId } from '../../../../shared/floor-mutator-schedule';

/**
 * The act bosses' emblems (batch E of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): the Keeper of Halls, the Cartographer and
 * the Warden, each an object on a round stone medallion in its boss room's light, from the local Z-Image-Turbo batch
 * (`scripts/card-pipeline/boss-emblems.zimage.manifest.json`, picks in `boss-emblems.zimage.picks.json`, AI-generated
 * and disclosed in `ASSET_SOURCES.md`). Shown at each act's end on the Descent map and over the doors before a boss.
 */
const files = import.meta.glob<string>('./emblem-*.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('emblems', files);

export type ActBossId = 'keeper' | 'cartographer' | 'warden';

/** Which boss stands at the end of each act (`milestone-rules.ts` names them); the Gate has none. */
export const ACT_BOSS: Readonly<Record<DescentActId, ActBossId | null>> = {
    gate: null,
    living_dungeon: 'keeper',
    deep: 'cartographer',
    abyss: 'warden'
};

export const bossEmblemUrl = (boss: ActBossId | null): string | null => styled(PIXEL, boss ? files[`./emblem-${boss}.webp`] ?? null : null);

export const actBossEmblemUrl = (act: DescentActId): string | null => bossEmblemUrl(ACT_BOSS[act]);

/** Every emblem, for the run preload: the pause sheet's map and the boss doors open mid-run. */
export const getBossEmblemUrls = (): string[] => styledList(PIXEL, Object.values(files));
