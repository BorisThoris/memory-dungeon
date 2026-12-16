import type { RunState, Settings } from './contracts';

export const applyRunSettings = (run: RunState, settings: Settings): RunState => ({
    ...run,
    weakerShuffleMode: settings.weakerShuffleMode,
    shuffleScoreTaxActive: settings.shuffleScoreTaxEnabled,
    // A calm solo setup (including its restart) owns its pace. Global settings are the fallback.
    resolveDelayMultiplier: run.resolveDelayMultiplier > 1 ? run.resolveDelayMultiplier : settings.resolveDelayMultiplier,
    echoFeedbackEnabled: settings.echoFeedbackEnabled,
    // A Calm run waits on a miss whatever the setting says (`buildClassicRunOptions`); otherwise the setting decides.
    waitOnMiss: run.waitOnMiss === true || settings.waitOnMiss === true
});
