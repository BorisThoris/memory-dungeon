import { tr } from './i18n';
import type { BoardState, RunState, SaveData, Tile } from './contracts';
import { runArrayCount } from './run-array-guards';
import { runNonNegativeInteger } from './run-number-guards';
import { normalizeSessionStats } from './session-stats-rules';
import { isSingletonUtilityPairKey } from './tile-identity';

export type OnboardingStepId = 'first_match' | 'recovery' | 'handoff';

export interface OnboardingStepRow {
    id: OnboardingStepId;
    title: string;
    body: string;
    status: 'active' | 'complete' | 'locked';
    targetTileIds: string[];
    mobilePlacement: 'top' | 'bottom';
}

export interface OnboardingScenario {
    replayAvailable: true;
    skipAvailable: true;
    completed: boolean;
    steps: OnboardingStepRow[];
    activeStep: OnboardingStepRow | null;
}

export interface PlayableOnboardingPrompt {
    id: OnboardingStepId;
    title: string;
    prompt: string;
    detail: string;
    targetTileIds: string[];
}

const isSafeOnboardingTile = (board: BoardState, tile: Tile | undefined, pairKey: string): boolean => {
    if (!tile || tile.state === 'matched' || tile.state === 'removed' || isSingletonUtilityPairKey(tile.pairKey)) {
        return false;
    }
    if (board.cursedPairKey === pairKey || board.wardPairKey === pairKey || board.bountyPairKey === pairKey) {
        return false;
    }
    return tile.findableKind == null;
};

/**
 * The first pair, in board order, of exactly two safe cards: the pair the first step marks. One pass
 * over the board (2026-12-16): it looked each card up again by id with a `find` over the whole board,
 * O(n²) on every render, 14% of a 1013-pair board's busy time in the performance study. An id names
 * the first card that carries it, as the `find` did (`playable-onboarding-oracle.test.ts`).
 */
const firstUnmatchedPair = (board: BoardState | null): string[] => {
    if (!board) {
        return [];
    }
    const firstById = new Map<string, Tile>();
    for (const tile of board.tiles) {
        if (!firstById.has(tile.id)) firstById.set(tile.id, tile);
    }
    const byPair = new Map<string, string[]>();
    for (const tile of board.tiles) {
        if (!isSafeOnboardingTile(board, firstById.get(tile.id), tile.pairKey)) {
            continue;
        }
        const ids = byPair.get(tile.pairKey);
        if (ids) ids.push(tile.id);
        else byPair.set(tile.pairKey, [tile.id]);
    }
    for (const ids of byPair.values()) {
        if (ids.length === 2) return ids;
    }
    return [];
};

const getStepCopy = (
    run: RunState,
    step: OnboardingStepRow
): Pick<PlayableOnboardingPrompt, 'title' | 'prompt' | 'detail'> => {
    const stats = normalizeSessionStats(run.stats);
    if (step.id === 'recovery') {
        if (run.turnsThisFloor === 0 && run.board?.tiles.some((tile) => tile.state === 'removed')) {
            return {
                title: tr.s('One pair cleared'),
                prompt: tr.s('Match the next marked pair'),
                detail: tr.s('Bomb used no turn. Match the marked pair next.')
            };
        }
        if (stats.mismatches > 0) {
            return {
                title: tr.s('Recover and continue'),
                prompt: tr.s('Stabilize the next pair'),
                detail: tr.s('Match the marked pair to rebuild your combo.')
            };
        }
        return {
            title: tr.s('First reward banked'),
            prompt: tr.s('Keep the streak clean'),
            detail: tr.s('One more match builds your combo.')
        };
    }

    if (step.id !== 'first_match') {
        return {
            title: step.title,
            prompt: step.title,
            detail: step.body
        };
    }

    const flippedCount = runArrayCount(run.board?.flippedTileIds);
    if (
        (stats.mismatches > 0 || stats.tries > 0) &&
        runNonNegativeInteger(run.board?.matchedPairs) === 0
    ) {
        return {
            title: tr.s('Recover from the miss'),
            prompt: tr.s('Use the marked pair to stabilize'),
            detail: tr.s('Try the marked pair.')
        };
    }
    if (flippedCount === 1) {
        return {
            title: tr.s('Find its twin'),
            prompt: tr.s('Pick the matching tile'),
            detail: tr.s('Its matching card is highlighted.')
        };
    }
    return {
        title: step.title,
        prompt: tr.s('Flip a marked tile'),
        detail: tr.s('Turn both highlighted cards.')
    };
};

export const getPlayableOnboardingScenario = ({
    board,
    onboardingDismissed
}: {
    board: BoardState | null;
    onboardingDismissed: boolean;
    powersFtueSeen?: boolean;
}): OnboardingScenario => {
    const completed = onboardingDismissed;
    const matchedPairs = runNonNegativeInteger(board?.matchedPairs);
    const targetTileIds = firstUnmatchedPair(board);
    const activeId: OnboardingStepId = completed
        ? 'handoff'
        : !board || board.level > 2
          ? 'handoff'
          : matchedPairs <= 0
            ? 'first_match'
            : matchedPairs === 1
              ? 'recovery'
              : 'handoff';
    const order: OnboardingStepId[] = ['first_match', 'recovery', 'handoff'];
    const stepIndex = order.indexOf(activeId);
    const steps: OnboardingStepRow[] = [
        {
            id: 'first_match',
            title: tr.s('Make your first match'),
            body: tr.s('Flip the highlighted pair.'),
            status: activeId === 'first_match' ? 'active' : stepIndex > 0 ? 'complete' : 'locked',
            targetTileIds,
            mobilePlacement: 'bottom'
        },
        {
            id: 'recovery',
            title: tr.s('Use recovery tools'),
            body: tr.s('Peek and shuffle help you recover after the board gets harder.'),
            status: activeId === 'recovery' ? 'active' : stepIndex > 1 ? 'complete' : 'locked',
            targetTileIds,
            mobilePlacement: 'bottom'
        },
        {
            id: 'handoff',
            title: tr.s('You have control'),
            body: tr.s('Practise more in the Tutorial Hall.'),
            status: activeId === 'handoff' ? 'active' : 'locked',
            targetTileIds: [],
            mobilePlacement: 'top'
        }
    ];

    return {
        replayAvailable: true,
        skipAvailable: true,
        completed,
        steps,
        activeStep: steps.find((step) => step.id === activeId) ?? null
    };
};

export const getPlayableOnboardingScenarioForSave = (save: SaveData, board: BoardState | null): OnboardingScenario =>
    getPlayableOnboardingScenario({
        board,
        onboardingDismissed: save.onboardingDismissed,
        powersFtueSeen: save.powersFtueSeen
    });

export const getPlayableOnboardingStep = (
    run: RunState,
    save: Pick<SaveData, 'onboardingDismissed' | 'powersFtueSeen'>
): PlayableOnboardingPrompt | null => {
    // Nothing to show: dismissed, not in play, or past the steps (no board, past floor 2, two pairs
    // matched), the same tests the scenario's handoff makes. Decided before the board is searched,
    // so a run that is not in the tutorial never pays for it.
    const board = run.board;
    if (save.onboardingDismissed || run.status !== 'playing' || !board || board.level > 2 || runNonNegativeInteger(board.matchedPairs) > 1) {
        return null;
    }
    const scenario = getPlayableOnboardingScenario({
        board: run.board,
        onboardingDismissed: save.onboardingDismissed,
        powersFtueSeen: save.powersFtueSeen
    });
    const step = scenario.activeStep;

    if (scenario.completed || !step || step.id === 'handoff' || run.status !== 'playing') {
        return null;
    }

    const copy = getStepCopy(run, step);

    return {
        id: step.id,
        title: copy.title,
        prompt: copy.prompt,
        detail: copy.detail,
        targetTileIds: step.targetTileIds
    };
};

export const getPlayableOnboardingPrompt = getPlayableOnboardingStep;
