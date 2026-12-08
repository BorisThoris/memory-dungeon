import type { RunImageSaveResult, RunState } from '../../shared/contracts';
import { desktopClient, hasDesktopBridge } from '../desktop-client';
import { renderRunShareCardPng } from './runShareCardCanvas';
import { buildRunShareCard, runShareCardFileName } from './runShareCardModel';

/**
 * The results screen's "Save image": draw the run card and hand it to the platform.
 *
 * In Electron the main process opens a save dialog (`saveRunImage` over IPC). In a browser the
 * card downloads, and where `ClipboardItem` exists it is also put on the clipboard, ready to paste.
 * The download is the success; a refused clipboard (no permission, no user activation left, a
 * headless run) is not a failure of the save.
 */
export interface RunShareImageOutcome {
    readonly result: RunImageSaveResult;
    /** True when the image is also on the clipboard. */
    readonly copied: boolean;
}

const CLIPBOARD_WAIT_MS = 1500;

const copyImageToClipboard =async (blob: Blob): Promise<boolean> => {
    if (typeof ClipboardItem === 'undefined' || typeof navigator === 'undefined' || typeof navigator.clipboard?.write !== 'function') {
        return false;
    }
    try {
        // A host that asks the player for permission must not hold the download hostage.
        const timeout = new Promise<false>((resolve) => window.setTimeout(() => resolve(false), CLIPBOARD_WAIT_MS));
        return await Promise.race([navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => true), timeout]);
    } catch {
        return false;
    }
};

export const saveRunShareImage = async (run: RunState): Promise<RunShareImageOutcome> => {
    try {
        const card = buildRunShareCard(run);
        const blob = await renderRunShareCardPng(card);
        const png = new Uint8Array(await blob.arrayBuffer());
        const fileName = runShareCardFileName(card, run.lastRunSummary?.runSeed ?? run.runSeed);
        if (hasDesktopBridge()) {
            return { result: await desktopClient.saveRunImage(fileName, png), copied: false };
        }
        // Clipboard first, while the click's activation is freshest; the download follows either way.
        const copied = await copyImageToClipboard(blob);
        return { result: await desktopClient.saveRunImage(fileName, png), copied };
    } catch (error) {
        console.warn('[share] run image failed', error);
        return { result: 'failed', copied: false };
    }
};
