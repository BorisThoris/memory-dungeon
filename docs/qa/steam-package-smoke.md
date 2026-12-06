# Packaged build smoke test (SR-D2)

The automated smoke test of the build that ships: the electron-builder `dir` target, started as
`Memory Dungeon.exe`, played from the main menu to floor 2. It is the release gate that
[`STEAM_ROLLBACK.md`](../product/STEAM_ROLLBACK.md) asks for before a candidate goes to `default`, and
row SR-D2 of [`STEAM_RELEASE_PLAN_2026-11-27.md`](../product/STEAM_RELEASE_PLAN_2026-11-27.md). The
older manual checklist ([`steam-package-smoke-checklist.md`](steam-package-smoke-checklist.md), REG-060)
still covers what this does not: installer, audio, fullscreen and a running Steam client.

## How to run it

On Windows, after `yarn steam` (or `yarn package:dir`):

```powershell
yarn qa:steam-smoke
```

- `scripts/qa-steam-smoke.ps1` starts `scripts/qa-steam-smoke.mjs` in a private window station through
  `D:\gha-runners\headless-tools\Start-IsolatedProcess.ps1`, from a hidden PowerShell, and prints the
  result. The game never opens on the interactive desktop. The script itself refuses to run unless
  `Assert-NoninteractiveStation.ps1` answers `NONINTERACTIVE_VERIFIED`, and refuses while `STEAM_APP_ID`
  is set: a build with a baked app id asks Steam to relaunch it, and Steam would start that copy on
  the desktop.
- Which exe: `MEMORY_DUNGEON_SMOKE_EXE`, else `release\win-unpacked`, else the staged
  `steam-stage\full\content`. Output: `D:\agent-work\memory-dungeon\<date>-steam-smoke\` (`-OutDir`
  to change it): `result.json`, `smoke.log`, the app's own logs and six screenshots.
- The exe runs on a throwaway profile (`--user-data-dir` in the output folder), so the owner's save in
  `%APPDATA%\Memory Dungeon` is never read or written; the test checks that file's timestamp did not move.
- It connects over CDP (`--remote-debugging-port=0`, port read from `DevToolsActivePort`). The board's
  grid hooks exist only in dev builds, so the test sets `MEMORY_DUNGEON_AUTOMATION=1` and the preload
  opens the same hooks in the release build (`src/shared/automation-seam.ts`). Nothing else changes.
  Cards are turned by real mouse clicks where the scene draws them; the board's pick handler is the
  fallback when a click is not taken, and the result counts both.

## What a pass means

| Check | How |
| --- | --- |
| The build starts | A DevTools port and an `app://game` window, a cold profile to the main menu |
| A run reaches floor 2 | Play, Start run, every pair and leftover card of floor 1, the floor-clear UI; the HUD reads floor 2 |
| The save is written | `memory-dungeon-save.json` in the profile parses and was written during the run |
| The crash log is empty | No files in the profile's `crash-logs`, no uncaught page errors |
| The run survives a restart | Quit through `desktop.quitApp()` (clean exit 0), start again on the same profile: the menu offers Continue |
| The owner's save is untouched | `%APPDATA%\Memory Dungeon\memory-dungeon-save.json` timestamp unchanged |

Timings recorded: first paint, cold boot to the menu, Start run to the loading screen gone ("Dealing the
board", `RunLoadingScreen`, which waits on every run asset), to the board, to play, floor 1, and warm
boot to the menu. They are wall-clock numbers through CDP: on a loaded machine they measure the machine
as much as the game, so read them with the load noted beside them.

## Passes

| Date | Build | Exe | Result | Cold boot to menu | Start run to play | Floor 1 | Warm boot | Picks (mouse/fallback) | WebGL | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-06 | main `2e6ded66` + SR-D2, built 14:01 UTC, no `STEAM_APP_ID` (non-Steam: steamworks falls back to its mock adapter, as logged) | `release\win-unpacked` | **PASS**, all 9 checks | 63.4 s (first paint 20.6 s) | 34.9 s (loading screen gone at 33.8 s) | 110 s | 56.2 s | 9 / 1 | ANGLE D3D11 on the RTX 3090 | The PC's CPU sat at 100% from other agents' jobs; these numbers are an upper bound, not a Deck-class figure. |

Earlier runs the same day while the script was being written:

- Run 1 (same build, lighter load): cold boot to the menu 52.6 s, **loading screen 3.4 s**, play at 5.5 s,
  floor 1 in 13.9 s, 6 mouse picks and no fallback, save written. The second launch then ended the
  test process without a log line; the logging that would show why was added after it and the cause
  did not recur.
- Runs 2 and 3, the byte-identical copy staged on the D: hard drive (`steam-stage\full\content`): the exe
  ran for 180 s without creating its profile or a DevTools port. The same files from `release\` on the
  NVMe started normally. Not chased further; the first launch of 506 MB of fresh files on that disk
  (Defender scanning) is the likely cause. Run the test against `release\win-unpacked`.
- Run 4: Chromium still held `DevToolsActivePort` open (EBUSY); the script now retries the read.

## Findings

- **The cold-start loading screen did not hang** in the packaged build: gone after 3.4 s on a lighter
  load, and after 33.8 s with the CPU at 100%, which is past the 30 s the dev-server playtest allowed on
  2026-11-27. A Deck-class machine is still untimed.
- **Relaunch menu:** on the second launch the screenshot (`06-relaunch-menu.png`) shows "New run" and
  "Continue" drawn on top of each other in row I. It may be a crossfade caught mid-way (the screenshot is
  taken the moment Continue is visible); look at it in the game before calling it a bug.
