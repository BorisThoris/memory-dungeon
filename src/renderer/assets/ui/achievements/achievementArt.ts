import { onPixelArtChange } from '../../../pixel/pixelArtMode';
import { pixelTwins, styled } from '../../ui-pixel/pixelUiArt';
import type { AchievementId } from '../../../../shared/contracts';

/**
 * The achievements' medallions (authored-assets batch C2, 2026-12-16): the painted Steam achievement icons
 * (`project-media/steam/achievements/<API name>_ACHIEVED.jpg`, AI-generated, disclosed in `ASSET_SOURCES.md`)
 * re-exported as 128px WebP by `scripts/card-pipeline/achievement-art-export.py`, `ach-<name>.webp` for
 * `ACH_<NAME>`. A locked achievement shows the same file grey and faded by CSS (Steam's convention; lighter
 * than the Steam script's `_UNACHIEVED`, which went near-black at this size). An achievement without a file shows no medallion.
 * Shown only off the board (Collection, the results screen): nothing here joins the run preload.
 */
const files = import.meta.glob<string>('./ach-*.webp', { eager: true, query: '?url', import: 'default' });
const PIXEL = pixelTwins('achievements', files);

const ACHIEVEMENT_ART: Readonly<Partial<Record<AchievementId, string>>> = Object.fromEntries(
    Object.entries(files).map(([path, url]) => [`ACH_${path.replace(/^\.\/ach-/u, '').replace(/\.webp$/u, '').replace(/-/gu, '_').toUpperCase()}`, url])
);

export const achievementArtUrl = (id: string): string | null => styled(PIXEL, ACHIEVEMENT_ART[id as AchievementId] ?? null);

let warmed = false;
// The other style's medallions are new pictures: warm them again on the next screen that lists them.
onPixelArtChange(() => {
    warmed = false;
});

/** Decode every medallion once when a screen that lists them opens, so paging the list never waits on one. */
export const warmAchievementArt = (): void => {
    if (warmed || typeof Image === 'undefined') {
        return;
    }
    warmed = true;
    for (const url of Object.values(ACHIEVEMENT_ART)) {
        if (typeof url === 'string') {
            const image = new Image();
            image.decoding = 'async';
            image.src = styled(PIXEL, url);
        }
    }
};
