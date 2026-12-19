import { isPixelArtActive } from '../../pixel/pixelArtMode';

/**
 * The pixel twins of the painted UI art (`scripts/pixel-art/pixelate-ui.py`): each painting in `assets/ui/<set>/`
 * has a PNG of the same name here, shrunk onto the kit's 32 colours. A set's art module builds its twins once
 * (`pixelTwins`) and hands out the twin while Pixel art is on (`styled`), so every consumer of the
 * module follows the setting without knowing about it.
 */
const twins = import.meta.glob<string>('./*/*.png', { eager: true, query: '?url', import: 'default' });

/** Painted URL -> pixel URL, for one set's glob (`{ './relic-x.webp': url }`). */
export const pixelTwins = (set: string, files: Readonly<Record<string, string>>): ReadonlyMap<string, string> => {
    const map = new Map<string, string>();
    for (const [path, url] of Object.entries(files)) {
        const name = path.replace(/^.*\//u, '').replace(/\.webp$/u, '.png');
        const twin = twins[`./${set}/${name}`];
        if (twin) map.set(url, twin);
    }
    return map;
};

/** The URL to show: the pixel twin while Pixel art is on, else the painting. */
export const styled = <T extends string | null | undefined>(map: ReadonlyMap<string, string>, url: T): T =>
    (isPixelArtActive() && url ? (map.get(url) as T | undefined) ?? url : url);

/**
 * Every pixel twin of the named sets, for the run preload: it holds the paintings and their twins both, so
 * whichever style is on when a run starts (the settings may hydrate after the boot preload begins, and the player
 * can switch mid-run) nothing streams in play. The twins add about half a megabyte.
 */
export const pixelTwinUrls = (...sets: readonly string[]): string[] =>
    Object.entries(twins)
        .filter(([path]) => sets.some((set) => path.startsWith(`./${set}/`)))
        .map(([, url]) => url);
