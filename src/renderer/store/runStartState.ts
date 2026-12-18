import { GAME_RULES_VERSION, type RelicId, type RunState, type SaveData, type Settings } from '../../shared/contracts';
import { createNewRun, createWildRun } from '../../shared/game-core';
import { createRunFromShareKey } from '../../shared/run-from-share-key';
import {
    buildClassicRunOptions,
    DEFAULT_CLASSIC_RUN_SETUP,
    describeClassicRunSetup,
    classicRunSetupFromRun,
    isDefaultClassicRunSetup,
    type ClassicRunSetup
} from '../../shared/classic-run-setup';
import type { RunShareKey } from '../../shared/run-share-key';
import { trialShareKey } from '../../shared/daily-seed';
import { normalizeDescentRecord } from '../../shared/descent-record';
import { authoredChallenge, challengeRunOptions } from '../../shared/authored-challenges';
import { getActiveContentLock } from '../../shared/content-lock-state';
import { applyRunSettings } from '../../shared/run-settings-rules';
import { withFastDescent } from '../../shared/descent-pace-rules';
import { comboCashInRequested, fastDescentRequested } from '../testPace';
import { createRunSurfaceReset, type RunSurfaceState } from './runSurfaceState';

export type RunStartTelemetryExtra = Record<string, boolean | number | string | undefined>;

export interface RunStartStatePatch extends RunSurfaceState {
    newlyUnlockedAchievements: [];
    run: RunState;
    runStartSaveData: SaveData;
    view: 'playing';
}

export const createRunStartStatePatch = (run: RunState, saveData: SaveData): RunStartStatePatch => ({
    view: 'playing',
    newlyUnlockedAchievements: [],
    ...createRunSurfaceReset(),
    run,
    runStartSaveData: saveData
});

export const createRunStartTelemetryPayload = (
    run: RunState,
    extra: RunStartTelemetryExtra = {}
): RunStartTelemetryExtra => {
    return {
        mode: run.gameMode,
        practice: run.practiceMode,
        ...extra
    };
};

/*
 * The one meta option a save used to carry into a run was the relic shrine's extra pick; the
 * draft went in Gen 175, so a save carries nothing into run creation now.
 */
/**
 * What a solo run takes from the profile: the runs it has finished, which decide the omens its Gate can draw
 * (`run-signature-rules.ts`, rules 92). A shared seed and a table play the first omens, the same for everyone.
 */
const metaRelicOptionsForSave = (saveData: SaveData): { runsFinished: number; relicBans?: RelicId[] } => ({
    runsFinished: Math.max(0, Math.floor(saveData.playerStats?.runsFinished ?? 0)),
    // The Collection's ban list (`relic-ban-rules.ts`): every solo start and retry takes it, and `createNewRun` holds it to the run's rules.
    ...(saveData.relicBans && saveData.relicBans.length > 0 ? { relicBans: [...saveData.relicBans] } : {})
});

export type RunStartRequest =
    | { kind: 'endless'; setup?: ClassicRunSetup }
    | { kind: 'passAndPlay'; seats: number }
    | { key: RunShareKey; kind: 'shared' }
    /**
     * A seeded trial (`daily-seed.ts`): today's descent (a day key) or the weekly trial (a week key), and whether this
     * start is the trial's counted attempt.
     */
    | { dateKey: string; counted: boolean; kind: 'dailySeed' }
    /** An authored challenge (`authored-challenges.ts`): its setup on a fresh seed. */
    | { challengeId: string; kind: 'challenge' };

interface RunStartPlan {
    patch: RunStartStatePatch;
    run: RunState;
    telemetry: RunStartTelemetryExtra;
}

export const createRunStartPlan = ({
    request,
    saveData,
    settings
}: {
    request: RunStartRequest;
    saveData: SaveData;
    settings: Settings;
}): RunStartPlan | null => {
    // The demo has no Today's descent (`content-lock.ts`): its seed and its Steam board are the full game's.
    // The seeded trials and the challenges are the full game's, as the daily is.
    if ((request.kind === 'dailySeed' || request.kind === 'challenge') && !getActiveContentLock().dailySeedOpen) {
        return null;
    }
    const challenge = request.kind === 'challenge' ? authoredChallenge(request.challengeId) : null;
    if (request.kind === 'challenge' && !challenge) {
        return null;
    }
    const bestScore = saveData.bestScore;
    const meta = metaRelicOptionsForSave(saveData);
    let run: RunState;
    let telemetryExtra: RunStartTelemetryExtra = {};

    switch (request.kind) {
        case 'endless': {
            /*
             * The one mode, and the only place the old preset cards now live. Wild's joker,
             * Scholar's and Pin Vow's contracts, Practice's unrecorded flag and the calm
             * pacing that replaced Meditation's are all `createNewRun` options, so they arrive here as a setup the player
             * chose rather than as separate menu entries that started the same run. The old
             * timed card's clock is not among them: the game has no timer.
             */
            const setup = request.setup ?? DEFAULT_CLASSIC_RUN_SETUP;
            run = createNewRun(bestScore, {
                ...meta,
                ...buildClassicRunOptions(setup),
                // The safe first floor is for someone's first run, not for someone who has just
                // asked for a chaos descent under a vow.
                onboardingSafeFirstFloor: !saveData.onboardingDismissed && isDefaultClassicRunSetup(setup)
            });
            telemetryExtra = {
                setup: describeClassicRunSetup(setup).join(',') || undefined
            };
            break;
        }
        case 'passAndPlay':
            /*
             * The same endless ruleset every solo run uses; only the credit is split. It skips the
             * onboarding-safe first floor because a table sitting down together is not a first run.
             */
            run = createNewRun(bestScore, { passAndPlaySeats: request.seats });
            telemetryExtra = { passAndPlaySeats: request.seats };
            break;
        case 'shared': {
            run = createRunFromShareKey(request.key, bestScore);
            break;
        }
        case 'dailySeed': {
            /*
             * The day's share key, built the way a pasted key is: the profile's runs, bans and first-run
             * floor stay out, so everyone on one rules version is dealt the same game.
             */
            run = {
                ...createRunFromShareKey(trialShareKey(request.dateKey, GAME_RULES_VERSION), bestScore),
                dailySeed: { dateKey: request.dateKey, counted: request.counted }
            };
            telemetryExtra = { dailySeed: true, dailyCounted: request.counted };
            break;
        }
        case 'challenge': {
            run = createChallengeRun(challenge!, saveData);
            telemetryExtra = { challenge: challenge!.id };
            break;
        }
    }

    // The test pace (`testPace.ts`): a solo run jumps down the Descent; a shared table never does.
    const fastRun = request.kind !== 'passAndPlay' && fastDescentRequested() ? withFastDescent(run) : run;
    // Cash in (`combo-cash-in-rules.ts`): a solo run started from `?combo2=1` holds its combo's pay in a pot.
    const pacedRun = request.kind !== 'passAndPlay' && comboCashInRequested() ? { ...fastRun, comboCashIn: true } : fastRun;
    const settledRun = applyRunSettings(pacedRun, settings);
    /*
     * The daily keeps the two shuffle settings that change the board or the score at their defaults, so
     * every daily plays the same rules. Pacing (resolve delay, Echo) stays the player's, as on the global record.
     * A test-pace or cash-in daily plays the board and counts nothing (`daily-seed.ts`).
     */
    const patchedRun: RunState =
        request.kind === 'dailySeed'
            ? {
                  ...settledRun,
                  weakerShuffleMode: 'full',
                  shuffleScoreTaxActive: false,
                  dailySeed: {
                      dateKey: request.dateKey,
                      counted: request.counted && settledRun.descentPace !== 'fast' && settledRun.comboCashIn !== true
                  }
              }
            : settledRun;
    return {
        patch: createRunStartStatePatch(patchedRun, saveData),
        run: patchedRun,
        telemetry: createRunStartTelemetryPayload(patchedRun, telemetryExtra)
    };
};

/** Play again: the same kind of run, at the same pace. */
export const createRestartRun = (previousRun: RunState | null, saveData: SaveData): RunState => {
    const run = restartRunFor(previousRun, saveData);
    const paced = previousRun?.descentPace === 'fast' ? withFastDescent(run) : run;
    return previousRun?.comboCashIn ? { ...paced, comboCashIn: true } : paced;
};

/**
 * An authored challenge's run: its setup on a fresh seed, with the profile's runs (for the omens) and never its ban
 * list or first-run floor, since the challenge is the same for everyone.
 */
const createChallengeRun = (challenge: NonNullable<ReturnType<typeof authoredChallenge>>, saveData: SaveData): RunState => ({
    ...createNewRun(saveData.bestScore, { ...challengeRunOptions(challenge), runsFinished: Math.max(0, Math.floor(saveData.playerStats?.runsFinished ?? 0)) }),
    challengeId: challenge.id
});

/** A setup at another Depth (0: none). */
const withDepth = ({ depth: _dropped, ...rest }: ClassicRunSetup, depth: number): ClassicRunSetup => (depth > 0 ? { ...rest, depth } : rest);

const restartRunFor = (previousRun: RunState | null, saveData: SaveData): RunState => {
    const bestScore = saveData.bestScore;
    // A challenge restarts as the same challenge, on a fresh seed.
    const challenge = authoredChallenge(previousRun?.challengeId);
    if (challenge) {
        return createChallengeRun(challenge, saveData);
    }
    const meta = metaRelicOptionsForSave(saveData);

    /*
     * A table that just finished wants another game, not a solo run. Restart is a separate path
     * from the start plan, so a mode that forgets itself here quietly hands the device to one
     * player mid-evening.
     */
    if (previousRun?.passAndPlay) {
        return createNewRun(bestScore, { passAndPlaySeats: previousRun.passAndPlay.seats.length });
    }

    /*
     * A Classic run started from the setup sheet is several choices at once — a pace,
     * vows, the joker, the record toggle — and the one-flag branches below each restart one of
     * them and forget the rest. Read the whole setup back off the run and restart all of it.
     */
    const setupRead = previousRun ? classicRunSetupFromRun(previousRun) : null;
    /*
     * A seeded trial sets its own Depth (`trial-modifiers.ts`), past the profile's ladder perhaps; its restart is a plain
     * run on a fresh seed, which the ladder's cap for trials (`depthOpenedByWin`) no longer sees. So the restart plays
     * the deepest Depth the profile has open, never the trial's beyond it, as the setup sheet would.
     */
    const openDepth = normalizeDescentRecord(saveData.playerStats?.descent).bestDepth;
    const setup = setupRead && previousRun?.dailySeed && (setupRead.depth ?? 0) > openDepth ? withDepth(setupRead, openDepth) : setupRead;
    if (setup && !isDefaultClassicRunSetup(setup)) {
        return createNewRun(bestScore, {
            ...meta,
            ...buildClassicRunOptions(setup),
            // The contract object itself carries on: a mismatch cap the sheet does not offer survives.
            ...(previousRun?.activeContract ? { activeContract: previousRun.activeContract } : {})
        });
    }

    if (previousRun?.activeContract?.maxPinsTotalRun != null) {
        return createNewRun(bestScore, { ...meta, activeContract: previousRun.activeContract });
    }

    if (previousRun?.wildMenuRun) {
        return createWildRun(bestScore, meta);
    }

    if (previousRun?.practiceMode) {
        return createNewRun(bestScore, { practiceMode: true, ...meta });
    }

    if (previousRun?.activeContract?.noShuffle) {
        return createNewRun(bestScore, {
            ...meta,
            activeContract: previousRun.activeContract
        });
    }

    return createNewRun(bestScore, {
        ...meta,
        onboardingSafeFirstFloor: !saveData.onboardingDismissed
    });
};
