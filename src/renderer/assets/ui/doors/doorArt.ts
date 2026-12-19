import { pixelTwins, styled, styledList } from '../../ui-pixel/pixelUiArt';
import type { RealmId } from '../../../../shared/contracts';

/**
 * The realms' travel doors painted (batch B of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): one round-topped archway per realm,
 * open onto that realm in its room's own palette, from the local Z-Image-Turbo batch
 * (`scripts/card-pipeline/realm-doors.zimage.manifest.json`, picks in `realm-doors.zimage.picks.json`, AI-generated and
 * disclosed in `ASSET_SOURCES.md`). Each door is cut like a realm room (`segment_realm.py`): a dark **base** and the
 * realm's light as an additive **glow**, which `RealmTravel` breathes and brightens on hover. A realm without a painting
 * keeps the drawn arch and its sigil.
 */
const files = import.meta.glob<string>('./door-*-{base,glow}.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('doors', files);

export interface RealmDoorArt {
    readonly base: string;
    readonly glow: string;
}

const layer = (realm: RealmId, name: 'base' | 'glow'): string | undefined => styled(PIXEL, files[`./door-${realm}-${name}.webp`]);

export const realmDoorArt = (realm: RealmId): RealmDoorArt | null => {
    const base = layer(realm, 'base');
    const glow = layer(realm, 'glow');
    return base && glow ? { base, glow } : null;
};

/** Every door layer, for the run preload (the scene step): the doors open after a floor clear, mid-run. */
export const getRealmDoorArtUrls = (): string[] => styledList(PIXEL, Object.values(files));
