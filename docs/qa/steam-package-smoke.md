# Packaged build smoke test (SR-D2)

The automated smoke test of a packaged build: the electron-builder `dir` target, started as the packaged
app, played from the main menu to floor 2. It is the gate that
[`STEAM_ROLLBACK.md`](../product/STEAM_ROLLBACK.md) asks for before a candidate goes to `default`, and
row SR-D2 of [`STEAM_RELEASE_PLAN_2026-11-27.md`](../product/STEAM_RELEASE_PLAN_2026-11-27.md).

**It runs in the WSL VM only, on the Linux `dir` build.** The owner's rule (2026-12-06): tests run on
the VM, never on the Windows desktop, and play no sound. A window station hides the window and the
input but not the audio, so the Windows exe is not tested this way. **The Windows exe's smoke test
stays manual** ([`steam-package-smoke-checklist.md`](steam-package-smoke-checklist.md), REG-060, which
also covers the installer, audio, fullscreen and a running Steam client), until a Windows runner with
its own display and audio device (a VM) can take it.

## How to run it

In the VM (`wsl.exe -d Ubuntu-24.04 -u gha`), in a checkout on the ext4 disk (`agent-wt`):

```bash
yarn qa:steam-smoke            # or: bash scripts/qa-steam-smoke.sh <out dir>
```

- `scripts/qa-steam-smoke.sh` unsets `DISPLAY`, `WAYLAND_DISPLAY`, `PULSE_SERVER` and `STEAM_APP_ID`,
  runs `yarn build` and `electron-builder --dir --linux --x64`, and starts `scripts/qa-steam-smoke.mjs`
  under `gpuq xvfb-run`. `SMOKE_NO_BUILD=1` tests the last build again. It refuses to start outside Linux.
- The script refuses to run outside Linux, without an Xvfb server behind `DISPLAY`, or with
  `WAYLAND_DISPLAY`/`PULSE_SERVER` set, and starts the app with `--mute-audio`. It also refuses while
  `STEAM_APP_ID` is set (a build with a baked app id asks Steam to relaunch it).
- GPU: ANGLE on EGL with `GALLIUM_DRIVER=d3d12` reaches the RTX 3090 (`gpu-chromium-flags` without its
  headless ozone, since the window is on Xvfb); `MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS` overrides it. The
  WebGL renderer string is recorded: a SwiftShader or llvmpipe string means the timings are software.
- Output: `/mnt/d/agent-work/memory-dungeon/<date>-steam-smoke/` (`result.json`, `smoke.log`, the app's
  own logs, six screenshots).
- The app runs on a throwaway profile (`--user-data-dir` in the output folder); the test checks that
  the VM user's default save (`~/.config/Memory Dungeon`) did not move.
- It connects over CDP (`--remote-debugging-port=0`, port read from `DevToolsActivePort`). The board's
  grid hooks exist only in dev builds, so the test sets `MEMORY_DUNGEON_AUTOMATION=1` and the preload
  opens the same hooks in the packaged build (`src/shared/automation-seam.ts`). Nothing else changes.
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
| The default save is untouched | `~/.config/Memory Dungeon/memory-dungeon-save.json` timestamp unchanged |

Timings recorded: first paint, cold boot to the menu, Start run to the loading screen gone ("Dealing the
board", `RunLoadingScreen`, which waits on every run asset), to the board, to play, floor 1, and warm
boot to the menu. They are wall-clock numbers through CDP: on a loaded machine they measure the machine
as much as the game, so read them with the load noted beside them.

## Passes

| Date | Build | Result | Cold boot to menu | Start run to play | Floor 1 | Warm boot | Picks (mouse/fallback) | WebGL | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-06 | `77bbbd13` (main `2e6ded66` + SR-D2), Linux x64 `dir`, no `STEAM_APP_ID` (steamworks falls back to its mock adapter) | **PASS**, all 9 checks | 41.5 s (first paint 33.9 s) | 74.5 s (loading screen gone at 62.2 s) | 39.9 s | 60.4 s | 6 / 0 | ANGLE, D3D12 (RTX 3090), GLES 3.1 | VM load average about 50 from other agents' jobs and a gate run beside it. |

Before the VM rule, the same day, the script was first run on the Windows exe in a private window
station; it passed there too (loading screen 3.4 s on a light load, 33.8 s at 100% CPU), but the game
played its sound on the owner's PC. Those runs are not passes of record, and the Windows mode was removed.

## Findings

- **The loading screen did not hang** in a packaged build, but on the loaded VM it took 62 s, twice the
  30 s the dev-server playtest allowed on 2026-11-27. On a lightly loaded Windows run it took 3.4 s. A
  Deck-class machine is still untimed; rerun this on a quiet VM before reading the 62 s as the game's.
- **Relaunch menu, probably a bug:** with a run waiting, the menu's row I draws "New run" and "Continue"
  on top of each other (`06-relaunch-menu.png`, the same in the Windows and the Linux pass). The
  screenshot is taken the moment Continue is visible, so a crossfade caught mid-way is not ruled out;
  look at it in the game.
