import { SAVE_SCHEMA_VERSION, type SaveData } from '../shared/contracts';
import { tr } from '../shared/i18n';
import { DEFAULT_SETTINGS, normalizeUnknownSaveDataOrThrow } from '../shared/save-data';

/**
 * Carrying a profile from one device to another (2026-11-13). There is no cloud sync in this
 * build, so a player who moves from the browser to the phone, or to a new PC, had no way to take
 * their progress along; About only said to copy the file yourself, which a browser or phone player
 * cannot. Export writes the save as a JSON file; import reads one back through the same validation
 * the game applies to its own save on boot, so a hand-edited or foreign file is refused, not loaded.
 */
export const SAVE_EXPORT_KIND = 'memory-dungeon-save';

export const saveExportFileName = (now: Date): string => `memory-dungeon-save-${now.toISOString().slice(0, 10)}.json`;

export const serializeSaveExport = (saveData: SaveData, now: Date): string =>
    JSON.stringify({ kind: SAVE_EXPORT_KIND, exportedAt: now.toISOString(), save: saveData }, null, 2);

export type ImportedSave = { ok: true; save: SaveData } | { ok: false; reason: string };

export interface ParseSaveExportOptions {
    /**
     * Keep the file's `settings.debugFlags` (board reveal, debug tools). Only a dev build does
     * (SR-D4, 2026-12-06): in a release build a hand-edited save must not switch on a board reveal,
     * so the imported flags are replaced by the defaults. The other dev switches, `?combo2=1` and
     * `?pace=fast`, are URL parameters that reach only the web build: the packaged game loads
     * `app://game/` with no query (`src/main/app-protocol.ts`), so a release build never sees them.
     */
    readonly keepDebugFlags?: boolean;
}

/** The save in an exported file, or why it cannot be used. */
export const parseSaveExport = (text: string, { keepDebugFlags = import.meta.env.DEV }: ParseSaveExportOptions = {}): ImportedSave => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return { ok: false, reason: tr.s('That file is not a Memory Dungeon save.') };
    }
    const wrapped = typeof parsed === 'object' && parsed !== null && (parsed as { kind?: unknown }).kind === SAVE_EXPORT_KIND;
    if (!wrapped) return { ok: false, reason: tr.s('That file is not a Memory Dungeon save.') };
    // The save's own normaliser repairs what it can, which on boot is right; here it would turn a
    // broken file into an empty profile that silently replaces real progress. The core of a save
    // must be there before it is trusted.
    const save = (parsed as { save?: unknown }).save as Record<string, unknown> | null | undefined;
    if (
        typeof save !== 'object' ||
        save === null ||
        typeof save.schemaVersion !== 'number' ||
        save.schemaVersion > SAVE_SCHEMA_VERSION ||
        typeof save.bestScore !== 'number' ||
        typeof save.settings !== 'object' ||
        save.settings === null
    ) {
        return { ok: false, reason: tr.s('That save is damaged or from a newer version of the game.') };
    }
    try {
        const imported = normalizeUnknownSaveDataOrThrow((parsed as { save?: unknown }).save);
        const result = keepDebugFlags
            ? imported
            : { ...imported, settings: { ...imported.settings, debugFlags: { ...DEFAULT_SETTINGS.debugFlags } } };
        return { ok: true, save: result };
    } catch {
        return { ok: false, reason: tr.s('That save is damaged or from a newer version of the game.') };
    }
};

/** Hands a text to the browser (or Electron's save dialog) as a downloaded file. */
export const downloadTextFile = (text: string, fileName: string, type: string): void => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
};

/** Hands the export to the browser (or Electron's save dialog) as a download. */
export const downloadSaveExport = (saveData: SaveData, now = new Date()): void =>
    downloadTextFile(serializeSaveExport(saveData, now), saveExportFileName(now), 'application/json');

/**
 * The playtest report as a file (ST-8): a tester on a phone attaches it to a reply rather than
 * pasting a long text. Named by the tester's own day, not UTC's.
 */
export const playtestReportFileName = (now: Date): string => {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `memory-dungeon-playtest-report-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.txt`;
};

export const downloadPlaytestReport = (text: string, now = new Date()): void =>
    downloadTextFile(text, playtestReportFileName(now), 'text/plain;charset=utf-8');
