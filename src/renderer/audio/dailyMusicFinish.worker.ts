import { finishDailyLoop, type DailyLoopTake } from './dailyMusicFinish';

/**
 * Finishes the day's pieces off the main thread (`dailyMusicRender.ts`, `finishOffThread`): one take in,
 * its WAV out. The same `finishDailyLoop` the main thread runs where there is no worker.
 */
const scope = self as unknown as {
    onmessage: ((event: MessageEvent<DailyLoopTake>) => void) | null;
    postMessage: (message: { wav?: Blob; error?: string }) => void;
};

scope.onmessage = (event) => {
    try {
        scope.postMessage({ wav: finishDailyLoop(event.data) });
    } catch (error) {
        scope.postMessage({ error: String(error) });
    }
};
