# Steam release and rollback recipe

SR-D5 in [`STEAM_RELEASE_PLAN_2026-11-27.md`](STEAM_RELEASE_PLAN_2026-11-27.md). Every candidate goes
to a beta branch first; `default` (what players get) only changes after the smoke test, and the build it
replaces is written down so it can be set live again in a minute.

## Ship a candidate

1. **Stage** on Windows: `yarn steam` (or `yarn steam:demo`). It builds the `dir` target, checks it and
   stages content plus `app_build.vdf` / `depot_build.vdf` under
   `D:\agent-work\memory-dungeon\steam-stage\<full|demo>\` (`scripts/steam-depot.mjs`).
2. **Upload** (the owner's login): set `STEAM_APP_ID`, `STEAM_DEPOT_ID`, `STEAM_USER` and `STEAMCMD`, then
   `yarn steam:upload`. To land it on the beta branch at once, set `STEAM_SET_LIVE=beta`; the script refuses
   `default`. Otherwise set it live on `beta` in Steamworks > SteamPipe > Builds.
3. **Write down two build ids** in the release log (below): the new candidate's, and the one live on
   `default` right now (Steamworks > SteamPipe > Builds, the row marked `default`). The second one is the
   rollback.
4. **Smoke-test from the beta branch**: in the Steam client, the game's Properties > Betas > `beta`, let it
   update, start it from Steam. Run the packaged smoke checklist (SR-D2,
   `docs/qa/steam-package-smoke-checklist.md`): it starts, the overlay opens, a run reaches floor 2, the save
   is written, achievements unlock, the crash log is empty. On a failure, stop here: `default` never saw it.
5. **Promote**: in SteamPipe > Builds, set the candidate live on `default` and publish. Keep the beta
   branch pointing at it until the next candidate.

## Roll back

Something is wrong on `default` after a promote:

1. Steamworks > SteamPipe > Builds, find the previous build id from the release log (the row is kept;
   Steam never deletes old builds), set it live on `default`, publish. Players get it on their next update.
2. Leave the bad build on `beta` (or a `broken-<date>` branch) to reproduce the fault.
3. Saves: players' saves were written by the newer build. Before rolling back, check whether the release
   bumped `SAVE_SCHEMA_VERSION` or `GAME_RULES_VERSION` (`src/shared/contracts.ts`, listed in
   `version-gate.ts`). If it did not, the older build reads them as before. If it did, load a save written
   by the new build in the old one before publishing the rollback, and say in the patch notes what is lost.
4. Fix forward on a new candidate, through the same steps.

## Release log

One row per upload. The previous `default` build id is the rollback for that release.

| Date | Flavour | Version | Candidate build id | Previous `default` build id | Smoke test | Promoted |
|---|---|---|---|---|---|---|
| | | | | | | |
