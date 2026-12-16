# Steam Cloud: the save on disk and the running game (SR-B3, 2026-12-16)

The desktop build keeps the player's profile in one file, `memory-dungeon-save.json`, under Electron's
`userData` (`Memory Dungeon/` in each platform's app-data root). Steam Auto-Cloud syncs that file and nothing
else. `yarn steam:cloud-config` prints the rows to enter, from `src/shared/save-location.ts`. This machine's
own settings live in `memory-dungeon-machine-local.json`, which is never synced (SR-A7). The run in progress
(`suspendedRun.ts`) lives in `localStorage` and does not travel either.

Gap 3 of `docs/product/COMPETITOR_REFRESH_2026-12-15.md` names the case. Mega Memory had to fix a save that
reloaded wrongly after a Steam Deck suspend. Our version of that case: the save file changes on disk while the
game runs, because Steam Cloud synced after a resume or a second device wrote it.

## How the game writes

- The renderer holds the profile it loaded at boot. On every change (a run's end, a setting, an achievement)
  it sends main a whole snapshot (`persistBridge.ts`).
- Main writes the file through `electron-store` (`conf` underneath). The write is atomic: a temp file, then a
  rename (`atomically`). On Windows an `EXDEV` error falls back to a plain write. Snap builds always write
  plainly.
- `electron-store` reads the whole file before every write. A file that does not parse makes every write
  fail.

## The four cases, before and after

Before means the build up to 2026-12-15. After means `src/main/save-file-guard.ts` and `PersistenceService`
(`src/main/persistence.ts`) in main, plus `src/renderer/store/saveFileWatch.ts` in the renderer. Each row
is a test on real files in a temp dir (`src/main/save-file-guard.test.ts`).

| Case | Before | After |
|---|---|---|
| (a) A newer save replaces the file while the game runs (Steam Cloud, a second device) | The next write put the stale in-memory profile over it. The newer progress was lost, and no copy was left. **This was the dangerous bug.** | The game checks every 10 s, on focus, when the window is shown again and after every write. If the file is not the one this session last loaded or wrote, the save on disk is loaded, and this session's copy is kept beside it as `memory-dungeon-save.replaced-<time>.json`. One quiet line tells the player. A stale write that arrives before the reload is not written; it is kept as a `.replaced-` copy too. |
| (b) An older save replaces the file | Same as (a): the next write overwrote it. That kept the newer in-memory profile, but only by luck. | Same as (a). The save on disk wins and this session's copy is kept. This is a choose-one rule, not a merge: the player can rename the kept file back. |
| (c) The file is damaged or half written | Every write threw (`SyntaxError` from `electron-store`) until the game was closed, and the session's progress since the damage was never written. The next launch failed in `electron-store`'s constructor (measured: `SyntaxError`), which is the fatal-startup path. | The game first waits for the file to settle: it acts only when the same missing or unparseable text has stood for 5 s (`BROKEN_SAVE_SETTLE_MS`), so a file caught half way through someone else's write is never written over. A write in that window fails with the usual write-failed notice and changes nothing. If the whole save then lands, it is loaded as in (a). Once the file has settled, the check asks the renderer to write its profile again. Main copies the damaged file aside as `memory-dungeon-save.unreadable-<time>.json` (the quarantine name), empties the store and writes the session's profile. A deleted file is written again the same way. |
| (c') The file is replaced by a save this build cannot read (a newer build's) | Every write threw. The file was left alone. | The file is still never overwritten. This session's copy is kept as a `.replaced-` file (one file, updated by each later autosave), and the write-failed notice shows. On the next launch, the existing unreadable-save notice and recovery apply. |
| (d) The game resumes from a long suspend (Deck sleep) | Nothing happened, so (a) applied on the next write. | Timers stop while the machine sleeps and fire when it wakes. The first check runs within one tick of waking. A sync that lands seconds later is caught by the next check. Main's `powerMonitor` is **not** hooked: resume relies on this poll. The safety does not depend on timing, because every write is checked too. |

Details:

- **The baseline.** Main remembers the file's text as it was when it handed the save to the renderer, or
  when it last wrote it. Any other text on disk is an outside change. A content check, not an mtime check:
  Steam can restore old timestamps.
- **Settings and achievements** are written on top of the save as it is on disk now. A changed file is
  built on, not replaced. The baseline does not move when the file was not this session's, so the renderer
  still reloads.
- **Revisions.** Each reload carries a revision number. A `saveGame` that names an older revision was made
  from the replaced profile, so it is kept aside and not written. This covers a write that was already in
  flight when the reload was handed out. A renderer that hydrates afresh (a new window, a reload) starts
  again at revision 0.
- **Kept copies.** One `.replaced-` copy per outside version: a later stale write against the same outside
  file replaces it rather than adding another. Five `.replaced-` copies and five `.unreadable-` copies are kept at most; older ones are
  pruned. Their names never match the Auto-Cloud pattern (the exact file name), so they do not sync and do
  not use cloud quota.
- **The line the player sees:** "Your save changed on disk (Steam Cloud or another device), so it was
  loaded. The copy from this session is kept beside it." It is shown where the save-write notices show
  (menu, game, settings) and can be dismissed.
- **Mid-run.** A reload swaps the profile and its synced settings while a run may be going. The run
  itself is in the renderer (and `localStorage`), not in the save, so it carries on; its result lands
  on the loaded profile. One edge: today's descent marks its attempt in the save when it starts
  (`recordDailyAttemptStart`). If the loaded save was written without that mark, the attempt is
  recorded only in the kept copy, and the player could start today's descent again.
- **Not covered:** a save that is syntactically broken at **launch** throws `SyntaxError` inside
  `electron-store`'s constructor (measured on a temp dir), before this guard runs. That is the
  fatal-startup path, unchanged here. The file is not touched, but the game does not start until the
  player moves it.

## What still needs a real Steam build

None of this proves a round trip through Steam. Keep "Steam Cloud" off the store page until these are
checked (`steam-store-page.md`, "Deliberately left out"):

1. **Auto-Cloud rows** entered on the Partner site (`yarn steam:cloud-config`), and a save round-tripped
   between two machines, one under Proton (SR-B3 in `STEAM_RELEASE_PLAN_2026-11-27.md`).
2. **The paths.** Check that `WinAppDataRoaming/Memory Dungeon/memory-dungeon-save.json` and the macOS and
   Linux rows match what a packaged build writes. Check that the `.replaced-`, `.unreadable-` and
   machine-local files stay local.
3. **Quota.** Set the byte and file quota. One file of tens of kilobytes is expected; measure a long-played
   profile.
4. **Whether Steam writes the file atomically.** If it does not, the 5 s settle rule above is all that
   stands between a partial download and a rewrite; check that a slow sync never trips it.
5. **Deck suspend.** Does Steam rewrite the file on resume while the game is still running, and when? Watch
   for the quiet line, and check that the game never writes over the cloud copy.
6. **Steam's own conflict dialog at launch:** what the player sees when both machines changed the save
   offline.
7. **`VITE_FEATURE_CLOUD_SAVE=1`.** Set it in the packaged build only after the rows are saved.
