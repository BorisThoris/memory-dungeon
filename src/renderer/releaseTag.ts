/**
 * The release stage a web build wears on its title page. `VITE_RELEASE_TAG=beta` (the itch.io
 * browser build) stamps "Beta" beside the title; unset, as in the Steam and Cloudflare builds,
 * nothing is shown. Only `beta` is recognised, so a typo shows nothing rather than a stray word.
 */
export type ReleaseTag = 'beta';

export const getReleaseTag = (raw: string | undefined = import.meta.env.VITE_RELEASE_TAG): ReleaseTag | null =>
    raw?.trim().toLowerCase() === 'beta' ? 'beta' : null;
