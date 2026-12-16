import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pruneQuarantinedSaves, QUARANTINE_KEEP_COUNT, sidecarFileName } from './save-recovery';

/**
 * Knowing when the save changed underneath the running game (SR-B3, 2026-12-16).
 *
 * Steam Auto-Cloud, a second device or a Deck waking from a long suspend can put a different
 * `memory-dungeon-save.json` on disk while the game runs. The renderer holds the profile it was
 * handed at boot and writes a whole snapshot of it on every change, so before this guard the next
 * write put that stale profile over whatever had arrived (Mega Memory shipped a fix for the same
 * bug after a Deck suspend, 2026-12-10).
 *
 * The guard remembers the file's text as it was when the game last handed it to the renderer or
 * wrote it itself (the baseline). Anything else on disk is an outside change. It decides nothing
 * itself: `PersistenceService` does, and keeps whichever copy it would otherwise lose under a
 * timestamped `.replaced-` name beside the save (see `docs/steam/steam-cloud.md`).
 */

/** Sidecar marker for a session's copy the game set aside because the file on disk replaced it. */
export const REPLACED_MARKER = '.replaced-';

export type SaveFileState =
    /** The file is what this session last handed out or wrote (or the guard has no baseline yet). */
    | { readonly kind: 'unchanged' }
    /** The file is gone; this session's copy is the only one left. */
    | { readonly kind: 'missing' }
    /** Something else is on disk: its text, unparsed. */
    | { readonly kind: 'changed'; readonly text: string };

/** The file operations the guard needs, as a seam so it can run on a temp dir in tests. */
export interface SaveFileGuardFileSystem {
    /** The file's text, or null when there is no file. */
    readText: (path: string) => string | null;
    /** Writes through a temp file and a rename, so a crash never leaves half a sidecar. */
    writeTextAtomic: (path: string, text: string) => void;
    exists: (path: string) => boolean;
    listDirectory: (path: string) => string[];
    remove: (path: string) => void;
    join: (...segments: string[]) => string;
    dirname: (path: string) => string;
    basename: (path: string) => string;
}

export const nodeSaveFileGuardFileSystem: SaveFileGuardFileSystem = {
    basename,
    dirname,
    exists: (path) => existsSync(path),
    join,
    listDirectory: (path) => readdirSync(path),
    readText: (path) => {
        try {
            return readFileSync(path, 'utf8');
        } catch (error) {
            if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
            throw error;
        }
    },
    remove: (path) => rmSync(path, { force: true }),
    writeTextAtomic: (path, text) => {
        const temp = `${path}.${process.pid}.tmp`;
        writeFileSync(temp, text, 'utf8');
        renameSync(temp, path);
    }
};

export class SaveFileGuard {
    /** Undefined until the first hand-out or write: nothing to compare against yet. */
    private baseline: { readonly text: string | null } | undefined;
    /** The outside text whose arrival has already had this session's copy set aside. */
    private keptAsideFor: string | null = null;
    /** The sidecar kept for {@link keptAsideFor}, replaced by a later copy of the same session. */
    private keptAsideName: string | null = null;

    constructor(
        private readonly savePath: () => string,
        private readonly fs: SaveFileGuardFileSystem = nodeSaveFileGuardFileSystem
    ) {}

    /** What is on disk now becomes the baseline: the renderer was just handed it, or the game wrote it. */
    accept(): void {
        this.baseline = { text: this.fs.readText(this.savePath()) };
        this.keptAsideFor = null;
        this.keptAsideName = null;
    }

    inspect(): SaveFileState {
        if (this.baseline === undefined) return { kind: 'unchanged' };
        const text = this.fs.readText(this.savePath());
        if (text === this.baseline.text) return { kind: 'unchanged' };
        return text === null ? { kind: 'missing' } : { kind: 'changed', text };
    }

    /**
     * Keeps this session's last copy of the save (the baseline) beside it, once per outside
     * version: the file that replaced it is live now, and this is the one that would be lost.
     */
    keepSessionCopy(outsideText: string | null, nowIso: string): string | null {
        if (this.baseline?.text == null || this.keptAsideFor === outsideText) return null;
        return this.keepText(this.baseline.text, nowIso, outsideText);
    }

    /**
     * Keeps the given save text beside the save under a `.replaced-` name, pruning old ones. A
     * later copy against the same outside file replaces the one already kept for it, so a run of
     * failing autosaves cannot push out the copies kept from earlier changes.
     */
    keepText(text: string, nowIso: string, outsideText: string | null = null): string {
        const savePath = this.savePath();
        const directory = this.fs.dirname(savePath);
        const saveFileName = this.fs.basename(savePath);
        if (this.keptAsideName !== null && this.keptAsideFor === outsideText) {
            this.fs.writeTextAtomic(this.fs.join(directory, this.keptAsideName), text);
            return this.keptAsideName;
        }
        let name = sidecarFileName(saveFileName, REPLACED_MARKER, nowIso);
        for (let n = 2; this.fs.exists(this.fs.join(directory, name)); n += 1) {
            name = sidecarFileName(saveFileName, REPLACED_MARKER, `${nowIso}-${n}`);
        }
        this.fs.writeTextAtomic(this.fs.join(directory, name), text);
        this.keptAsideFor = outsideText;
        this.keptAsideName = name;
        for (const old of pruneQuarantinedSaves(this.fs.listDirectory(directory), saveFileName, QUARANTINE_KEEP_COUNT, REPLACED_MARKER)) {
            this.fs.remove(this.fs.join(directory, old));
        }
        return name;
    }
}
