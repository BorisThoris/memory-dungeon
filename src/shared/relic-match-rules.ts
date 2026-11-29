import type { BoardState, RelicId, RunState, TileSuit } from './contracts';
import { isBoardComplete } from './board-inspection';
import { resolveLanternLight } from './lantern-light-rules';
import { grantMisses, missBankCap, missesLeft } from './miss-bank';
import { BONE_HEART_SHOWN, CINDER_HEART_MAX_LIT, MOSS_HEART_LIVES, relicLivesHeld } from './relic-decide-rules';
import { relicRework } from './relic-rework-rules';
import { relicsDecide } from './relic-design-rules';
import { applyTideHeartMatch } from './relic-streak-rules';
import { relicPoolReworks } from './relic-pool-rules';
import { countRelicUse, recordRelicTrigger, relicUsesThisFloor } from './relic-trigger-log';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **Relics that decide the run, on a match** (rules 109, `relic-decide-rules.ts`): the Hearts that answer
 * their element's match, read on the board the turn produced, after the lantern has lit what it lights.
 *
 * - **Cinder Heart**: an Ember match lights up to `CINDER_HEART_MAX_LIT` face-down cards beside it, the ones the
 *   lantern and the Candle have not lit already, until the next flip.
 * - **Bone Heart**: a Bone match shows `BONE_HEART_SHOWN` face-down card, drawn from the run's seed, until the
 *   next flip. It goes in the lantern's field, not the peek's, so no objective that forbids peeking is tripped.
 * - **Moss Heart**: a Moss match gives a lost life back, `MOSS_HEART_LIVES` times a floor; from rules 110 a full
 *   bank holds it above the cap for the floor (`relic-rework-rules.ts`); through rules 109 at the cap it does
 *   nothing and spends nothing.
 * - **Tallow Candle**: records the light it already gives, so the board can show it firing.
 * - **Tide Heart** (rules 112, `relic-streak-rules.ts`): a floor's first Tide matches each show a face-down Tide pair.
 *
 * A match that clears the floor fires none of them: the clear opens a fresh bank and darkens every light.
 */
export interface RelicMatchInput {
    /** The element of the pair matched. */
    suit: TileSuit | null | undefined;
    /** The cards of the match, by id. */
    matchedTileIds: readonly string[];
    /** The face-down cards the Tallow Candle lit on this match, if it lit any. */
    candleLitTileIds: readonly string[];
}

const holds = (run: Pick<RunState, 'relics'>, id: RelicId): boolean => (run.relics ?? []).includes(id);

/** The board with the cards already lit turned up, so a light drawn on it lights only cards still dark. */
const withLitTurned = (board: BoardState, lit: ReadonlySet<string>): BoardState => ({
    ...board,
    tiles: board.tiles.map((tile) => (lit.has(tile.id) && tile.state === 'hidden' ? { ...tile, state: 'flipped' as const } : tile))
});

/** The run after the match with the rules-109 relics that answer it: `before` is the run the turn began on. */
export const applyRelicMatch = (before: RunState, next: RunState, { suit, matchedTileIds, candleLitTileIds }: RelicMatchInput): RunState => {
    if (!relicsDecide(before) || !next.board || isBoardComplete(next.board)) return next;
    let run = next;
    if (candleLitTileIds.length > 0) run = recordRelicTrigger(run, { id: 'tallow_candle', effect: 'light', amount: candleLitTileIds.length, tileIds: [...candleLitTileIds] });
    const board = run.board!;
    const turns = runNonNegativeInteger(run.turnsThisFloor);
    // Rules 114 (`relic-pool-rules.ts`): a Heart whose rework is ready acts through its pool hook instead.
    if (suit === 'ember' && holds(run, 'cinder_heart') && !relicPoolReworks(run, 'cinder_heart')) {
        const lit = new Set(run.lanternLitTileIds ?? []);
        const fresh = resolveLanternLight({ board: withLitTurned(board, lit), matchedTileIds, turnsThisFloor: turns, runSeed: run.runSeed, rulesVersion: run.runRulesVersion, maxLit: CINDER_HEART_MAX_LIT });
        if (fresh.length > 0) {
            run = recordRelicTrigger({ ...run, lanternLitTileIds: [...lit, ...fresh] }, { id: 'cinder_heart', effect: 'light', amount: fresh.length, tileIds: fresh });
        }
    }
    if (suit === 'bone' && holds(run, 'bone_heart') && !relicPoolReworks(run, 'bone_heart')) {
        const lit = new Set(run.lanternLitTileIds ?? []);
        const dark = board.tiles.filter((tile) => tile.state === 'hidden' && !lit.has(tile.id)).map((tile) => tile.id);
        const rng = createMulberry32(hashStringToSeed(`bone-heart:${run.runSeed}:${run.runRulesVersion}:${board.level}:${turns}`));
        const shown: string[] = [];
        while (shown.length < BONE_HEART_SHOWN && dark.length > 0) shown.push(dark.splice(pickRngIndex(rng, dark.length), 1)[0]!);
        if (shown.length > 0) {
            run = recordRelicTrigger({ ...run, lanternLitTileIds: [...lit, ...shown] }, { id: 'bone_heart', effect: 'reveal', amount: shown.length, tileIds: shown });
        }
    }
    run = applyTideHeartMatch(run, suit);
    if (suit === 'moss' && holds(run, 'moss_heart') && run.missBank != null && relicUsesThisFloor(run, 'moss_heart') < MOSS_HEART_LIVES) {
        const cap = missBankCap(run);
        if ((missesLeft(run) ?? 0) < cap) {
            run = countRelicUse(recordRelicTrigger({ ...run, missBank: grantMisses(run.missBank!, Math.max(1, board.level), 1, cap) }, { id: 'moss_heart', effect: 'life', amount: 1 }), 'moss_heart');
        } else if (relicRework(run)) {
            // Rules 110 (`relic-rework-rules.ts`): on a full bank the life is held above the cap for the floor.
            const held = { ...run.relicLivesHeldThisFloor, moss_heart: relicLivesHeld(run, 'moss_heart') + 1 };
            run = countRelicUse(recordRelicTrigger({ ...run, relicLivesHeldThisFloor: held }, { id: 'moss_heart', effect: 'life', amount: 1 }), 'moss_heart');
        }
    }
    return run;
};
