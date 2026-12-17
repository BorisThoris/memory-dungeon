import type { Page } from '@playwright/test';

/**
 * The board walked by its arrow keys, shared by the keyboard-only run (`keyboard-only-run.spec.ts`) and the
 * pad-only Deck walk (`steam-deck-readiness.spec.ts`): a pad's d-pad sends the board the same arrows, and its A the
 * same Enter (`gamepadNavigation.ts`). What the tests read (never write): the run's truth from the store, so the
 * player is a deliberate matcher who knows where every partner lies, and which card the arrows stand on
 * (`data-focused-tile-id`).
 */

export interface TileTruth {
    readonly id: string;
    readonly k: string;
    readonly state: string;
    readonly q?: number;
    readonly stuck: boolean;
}

export interface RunTruth {
    readonly view: string;
    readonly status: string | null;
    readonly level: number;
    readonly rows: number;
    readonly columns: number;
    readonly tiles: TileTruth[];
    readonly flipped: string[];
    readonly pickable: string[];
    readonly blocked: string | null;
    readonly focusedTileId: string | null;
    readonly boardFocused: boolean;
    readonly guided: readonly string[];
}

/** The run as it stands: read only. */
export const readRun = (page: Page): Promise<RunTruth> =>
    page.evaluate(async () => {
        const { useAppStore } = await import('/src/renderer/store/useAppStore.ts');
        const { getPickableTileIds } = await import('/src/renderer/components/tileBoardDomAccessibility.ts');
        const { getPlayableOnboardingStep } = await import('/src/shared/playable-onboarding.ts');
        const { view, run, saveData } = useAppStore.getState();
        const board = run?.board ?? null;
        const app = document.querySelector('[data-testid="tile-board-application"]');
        const pickable =
            board && run && run.status === 'playing'
                ? getPickableTileIds(board, true, Boolean(run.gambitAvailableThisFloor && !run.gambitThirdFlipUsed))
                : [];
        return {
            view,
            status: run?.status ?? null,
            level: board?.level ?? 0,
            rows: board?.rows ?? 0,
            columns: board?.columns ?? 0,
            tiles: (board?.tiles ?? []).map((tile) => ({
                id: tile.id,
                k: tile.pairKey,
                state: tile.state,
                q: tile.seq,
                // A frozen or bound card cannot be turned (`realm-weather-rules.ts`); a player passes it over.
                stuck: (tile.frost ?? 0) > 0 || tile.vined === true || tile.pairKey.startsWith('__')
            })),
            flipped: board?.flippedTileIds ?? [],
            pickable,
            blocked: run?.stickyBlockIndex != null ? board?.tiles[run.stickyBlockIndex]?.id ?? null : null,
            focusedTileId: app?.getAttribute('data-focused-tile-id') ?? null,
            boardFocused: app != null && (document.activeElement === app || app.contains(document.activeElement)),
            // A new player's first floor marks the cards to flip; the keyboard turns only those, as the marks say.
            guided: run ? getPlayableOnboardingStep(run, saveData)?.targetTileIds ?? [] : []
        };
    });

export type Arrow = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
const ARROWS: readonly [Arrow, number, number][] = [
    ['ArrowUp', -1, 0],
    ['ArrowDown', 1, 0],
    ['ArrowLeft', 0, -1],
    ['ArrowRight', 0, 1]
];

/** Where an arrow from `from` lands, as `moveFocusInGrid` decides it. */
export const arrowFrom = (run: RunTruth, pickable: ReadonlySet<string>, from: number, dr: number, dc: number): number => {
    let r = Math.floor(from / run.columns) + dr;
    let c = (from % run.columns) + dc;
    while (r >= 0 && r < run.rows && c >= 0 && c < run.columns) {
        // A board can hold fewer cards than its rows times columns (an odd last row): a missing cell is a gap.
        const tile = run.tiles[r * run.columns + c];
        if (tile && tile.state !== 'removed' && pickable.has(tile.id)) return r * run.columns + c;
        r += dr;
        c += dc;
    }
    // Nothing on the line: the nearest playable card on that side, fewest steps along, then least across.
    const r0 = Math.floor(from / run.columns);
    const c0 = from % run.columns;
    let best = from;
    let bestKey: [number, number] | null = null;
    run.tiles.forEach((tile, index) => {
        if (tile.state === 'removed' || !pickable.has(tile.id)) return;
        const tr = Math.floor(index / run.columns);
        const tc = index % run.columns;
        const along = dr !== 0 ? (tr - r0) * dr : (tc - c0) * dc;
        if (along <= 0) return;
        const across = dr !== 0 ? Math.abs(tc - c0) : Math.abs(tr - r0);
        if (!bestKey || along < bestKey[0] || (along === bestKey[0] && across < bestKey[1])) {
            best = index;
            bestKey = [along, across];
        }
    });
    return best;
};

/** The arrow presses from the focused card to `targetId`, shortest first. */
export const arrowPath = (run: RunTruth, targetId: string): Arrow[] | null => {
    const pickable = new Set(run.pickable);
    const index = (id: string) => run.tiles.findIndex((tile) => tile.id === id);
    // No card under the arrows yet: the board starts them on its first pickable card.
    const startId = run.focusedTileId && pickable.has(run.focusedTileId) ? run.focusedTileId : run.pickable[0];
    if (!startId) return null;
    const start = index(startId);
    const goal = index(targetId);
    const seen = new Map<number, Arrow[]>([[start, []]]);
    const queue = [start];
    while (queue.length > 0) {
        const at = queue.shift()!;
        const path = seen.get(at)!;
        if (at === goal) return path;
        for (const [key, dr, dc] of ARROWS) {
            const next = arrowFrom(run, pickable, at, dr, dc);
            if (!seen.has(next)) {
                seen.set(next, [...path, key]);
                queue.push(next);
            }
        }
    }
    return null;
};

/** Wait for the run to be ready for a turn, or for something else (a floor clear, the end). */
export const settle = async (page: Page): Promise<RunTruth> => {
    let run = await readRun(page);
    for (let i = 0; i < 120 && (run.status === 'resolving' || run.status === 'memorize' || (run.status === 'playing' && run.pickable.length === 0)); i += 1) {
        await page.waitForTimeout(250);
        run = await readRun(page);
    }
    return run;
};

/** One deliberate turn: a card and its partner (or, with `miss`, a card and a stranger). */
export const playTurn = async (page: Page, miss: boolean, turnCard: (page: Page, targetId: string) => Promise<boolean>): Promise<void> => {
    const run = await settle(page);
    if (run.status !== 'playing') return;
    const turnable = run.tiles.filter((tile) => tile.state === 'hidden' && !tile.stuck && run.pickable.includes(tile.id));
    const guided = turnable.filter((tile) => run.guided.includes(tile.id));
    const hidden = guided.length > 0 ? guided : turnable;
    const open = run.flipped.length === 1 ? run.tiles.find((tile) => tile.id === run.flipped[0]) : undefined;
    if (open) {
        const partner = hidden.find((tile) => tile.k === open.k && (open.q == null || tile.q === open.q + 1));
        const stranger = hidden.find((tile) => tile.k !== open.k);
        const second = miss ? stranger ?? partner : partner ?? stranger;
        if (second) await turnCard(page, second.id);
        return;
    }
    const openers = hidden.filter((tile) => tile.id !== run.blocked && (tile.q == null || tile.q === 1));
    // A careful player opens a card whose partner can be turned too, unless it means to miss.
    const first = miss ? openers[0] : openers.find((tile) => hidden.some((other) => other.id !== tile.id && other.k === tile.k)) ?? openers[0];
    if (!first) return;
    if (!(await turnCard(page, first.id))) return;
    const now = await readRun(page);
    if (now.status !== 'playing') return;
    const leftAll = now.tiles.filter((tile) => tile.state === 'hidden' && !tile.stuck && now.pickable.includes(tile.id));
    const leftGuided = leftAll.filter((tile) => now.guided.includes(tile.id));
    const left = leftGuided.length > 0 ? leftGuided : leftAll;
    const partner = left.find((tile) => tile.k === first.k && tile.id !== first.id && (first.q == null || tile.q === first.q + 1));
    const stranger = left.find((tile) => tile.k !== first.k);
    const second = miss ? stranger ?? partner : partner ?? stranger;
    if (second) await turnCard(page, second.id);
};

