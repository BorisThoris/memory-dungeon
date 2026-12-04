/**
 * Boot milestones as `performance` marks (`md:<name>`), so a slow boot says where it spent its time.
 *
 * The e2e boot helpers read them when a wait times out (`e2e/bootMilestones.ts`), and a person can read
 * them in DevTools' Performance panel. A mark costs a few microseconds and is kept once per name: the
 * first time a milestone is reached is the one that matters.
 */
export type BootMilestone =
    | 'entry'
    | 'locale'
    | 'shell'
    | 'hydrated'
    | 'run-assets-start'
    | `run-asset:${string}`
    | `run-asset-capped:${string}`
    | 'run-assets-done'
    | 'run-load-start'
    | 'run-chunk'
    | 'run-assets-awaited'
    | 'run-board-released'
    | 'run-texture-modules'
    | 'run-textures-drawn';

const PREFIX = 'md:';

export const noteBootMilestone = (name: BootMilestone): void => {
    if (typeof performance === 'undefined' || typeof performance.mark !== 'function') return;
    try {
        if (performance.getEntriesByName(PREFIX + name, 'mark').length > 0) return;
        performance.mark(PREFIX + name);
    } catch {
        // A mark is diagnostics only; a browser without the User Timing API simply has none.
    }
};

/** Every milestone reached so far, in order, with its time in ms since navigation. */
export const readBootMilestones = (): { name: string; at: number }[] => {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return [];
    return performance
        .getEntriesByType('mark')
        .filter((entry) => entry.name.startsWith(PREFIX))
        .map((entry) => ({ name: entry.name.slice(PREFIX.length), at: Math.round(entry.startTime) }));
};
