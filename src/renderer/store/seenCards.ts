import { create } from 'zustand/react';
import type { RunState } from '../../shared/contracts';
import { chalkMarkedTileIds } from '../../shared/relic-pool-board';
import { lastRelicTriggerSeq, relicTriggersSince } from '../../shared/relic-trigger-log';
import { sightedTileIds } from '../../shared/trait-sighting';

/*
 * Mark seen cards (an opt-in assist, 2026-12-08): every face-down card that has been face up at least
 * once this floor wears a small "seen" mark on its back (`SeenCardMark`). The set says only that a card
 * was seen, never what it showed, and it belongs to the card, not its cell: a shuffle, a drift, a
 * flinch or a swap moves the card and the mark goes with it, since every one of them keeps the tile id.
 *
 * Kept beside the store, as `runAssist.ts` is, not on the run: the rules never read it, so it is no
 * rules change, and the soak's informed player keeps its own memory (`run-soak.ts`, `observeMemory`).
 * It is tracked whether or not the setting is on, so turning it on mid-floor marks what was already
 * seen. A reload keeps only what the run itself remembers: the cards turned this floor
 * (`sightedTileIds`, rules 115) and those face up now; peeks and lights before the reload are lost.
 */

/**
 * Not counted: the study window. Every floor opens with it (`run-creation-rules.ts`, `next-floor-run-state-rules.ts`)
 * and it shows every card at once, so counting it would mark every card from the first turn and the assist would say
 * nothing (the Inscription's sightings leave it out for the same reason, `trait-sighting.ts`). A card seen only in the
 * study wears no mark. One switch here if that changes.
 */
export const SEEN_CARDS_COUNT_STUDY = false;

export interface SeenCards {
    /** The run and floor the set belongs to; a new run or another floor starts it empty. */
    readonly floorKey: string | null;
    readonly ids: readonly string[];
}

export const EMPTY_SEEN_CARDS: SeenCards = { floorKey: null, ids: [] };

const floorKeyOf = (run: RunState): string | null =>
    run.board ? `${run.runSeed ?? 'none'}:${run.runRulesVersion ?? 0}:${run.board.level}` : null;

/**
 * A run begins when there was none, or the last one was over (as `runAssist.ts`). A floor's study opening straight
 * from play (a restart, a retry of the same seed) begins one too: the floor key alone would not tell it apart.
 */
const isRunStart = (previous: RunState | null, next: RunState): boolean =>
    next.status !== 'gameOver' &&
    (previous === null ||
        previous.status === 'gameOver' ||
        (next.status === 'memorize' && previous.status !== 'memorize' && previous.status !== 'paused'));

/** The cards this state shows face up: turned, peeked, flashed, lit, chalked or relic-revealed (the study: see above). */
export const cardsShownFaceUp = (previous: RunState | null, run: RunState): string[] => {
    const board = run.board;
    if (!board) return [];
    const shown: string[] = [];
    if ((SEEN_CARDS_COUNT_STUDY && run.status === 'memorize') || run.debugPeekActive) {
        shown.push(...board.tiles.map((tile) => tile.id));
    }
    shown.push(...board.tiles.filter((tile) => tile.state !== 'hidden').map((tile) => tile.id));
    shown.push(...board.flippedTileIds);
    shown.push(...(run.peekRevealedTileIds ?? []));
    shown.push(...(run.flashPairRevealedTileIds ?? []));
    shown.push(...(run.lanternLitTileIds ?? []));
    shown.push(...(run.realmLitTileIds ?? []));
    shown.push(...chalkMarkedTileIds(run));
    shown.push(...sightedTileIds(run));
    // A relic that reveals or lights cards (rules 109 feed): its cards were shown even if no field above holds them.
    const since = previous ? lastRelicTriggerSeq(previous) : 0;
    for (const trigger of relicTriggersSince(run, since)) {
        if ((trigger.effect === 'reveal' || trigger.effect === 'light') && trigger.floor === board.level && trigger.tileIds) {
            shown.push(...trigger.tileIds);
        }
    }
    return shown;
};

/** The seen set after the run moved from `previous` to `next`. Returns `seen` itself when nothing changed. */
export const nextSeenCards = (seen: SeenCards, previous: RunState | null, next: RunState | null): SeenCards => {
    if (!next) return seen;
    const floorKey = floorKeyOf(next);
    const fresh = isRunStart(previous, next) || floorKey !== seen.floorKey;
    const base = fresh ? [] : seen.ids;
    const known = new Set(base);
    const added: string[] = [];
    // Relic triggers are read only on the same floor of the same run, so an older feed is not replayed.
    for (const id of cardsShownFaceUp(fresh ? null : previous, next)) {
        if (!known.has(id)) {
            known.add(id);
            added.push(id);
        }
    }
    if (!fresh && added.length === 0) return seen;
    return { floorKey, ids: [...base, ...added] };
};

/** The live set, for the board to draw (`GameScreen`). */
export const useSeenCardsStore = create<SeenCards>(() => EMPTY_SEEN_CARDS);

export const trackSeenCards = (previous: RunState | null, next: RunState | null): void => {
    const current = useSeenCardsStore.getState();
    const updated = nextSeenCards(current, previous, next);
    if (updated !== current) useSeenCardsStore.setState(updated, true);
};
