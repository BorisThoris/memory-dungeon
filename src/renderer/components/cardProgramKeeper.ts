import type { BoardState } from '../../shared/contracts';
import { boardDrawsDistantCards } from './tileBoardCardWindow';
import type { TileBoardRow } from './tileBoardRows';
import { getTileTransform } from './tileBoardTransform';

/**
 * The card that keeps a detailed card's shader programs linked on a board drawn mostly as atlas
 * pages (2026-12-16, `docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md`).
 *
 * A board of more than 48 cards draws only the cards in its window in detail (`tileBoardCardWindow.ts`),
 * and at its fitted zoom only the flipped ones. So the board mounted with no detailed card, the warm-up
 * (`TileBoardScene`, `gl.compile`) found none of their materials, and the first flip linked eight
 * programs in the middle of the turn: 0.7 to 4.6 s of blocked main thread on the RTX 3090
 * (`spikes/perf-study/shaderTrace.mjs`). And when the flipped cards went back down their materials were
 * disposed, three freed the programs no material held, and the next flip linked them again.
 *
 * One plain face-down card of the board, drawn by the real `TileBezel` but never shown, is in the scene
 * from the board's first frame to its last: the warm-up compiles its materials with the rest, and its
 * holding them keeps their programs alive while the window's cards come and go. It is not pickable and
 * is in no frame or pick registry, so it costs no draw call and no per-frame work.
 */
export const buildCardProgramKeeperRow = (board: BoardState, compact: boolean, reduceMotion: boolean): TileBoardRow | null => {
    if (!boardDrawsDistantCards(board)) return null;
    let index = board.tiles.findIndex((tile) => tile.state === 'hidden' && tile.suit != null && tile.findableKind == null);
    if (index < 0) index = board.tiles.findIndex((tile) => tile.state === 'hidden');
    if (index < 0) return null;
    const tile = board.tiles[index]!;
    return {
        faceUp: false,
        fieldAmp: 0,
        focusDimmed: false,
        isPinned: false,
        memorizeCurseHighlight: false,
        nonPickableBack: false,
        pairProximityDistance: null,
        powerBackAccent: null,
        presentationNBackAnchor: false,
        presentationSilhouette: false,
        presentationWideRecall: false,
        resolvingSelection: null,
        seenMarkBack: false,
        selectedTraitFollowupBack: false,
        shuffleBoardOrderIndex: index,
        spotlightBountyHighlight: false,
        spotlightBountyOnBack: false,
        spotlightWardHighlight: false,
        spotlightWardOnBack: false,
        stickyFingerSlotMark: false,
        tile,
        traitComboBack: false,
        traitComboSurgeBack: false,
        traitLaneAction: null,
        traitLaneBack: null,
        traitLaneLabel: null,
        traitRouteBeatTier: null,
        traitRouteReadabilityIntensity: 'none',
        traitRouteCadence: 'none',
        traitRouteCadenceAction: null,
        traitRewardHotBack: false,
        traitRouteTargetBack: false,
        traitInteractionPreviewLines: [],
        transform: getTileTransform(tile, index, board.columns, board.rows, compact, false, reduceMotion),
        tutorialPairOrdinal: null
    };
};
