# Online leaderboards: what ships, what is deferred (E4)

## What ships: one global record

The main menu and the results screen show one record, the best score submitted, with a nickname. The
web, Android and desktop builds all use it (`src/renderer/records/globalRecord.ts`,
`src/renderer/components/GlobalRecord.tsx`, service in `leaderboard/worker.mjs`; its URL is in the
Content-Security-Policy). A run that beats it may claim it; nothing is submitted without the player
choosing to. It is not a ranked table.

- **Scores are client-reported and can be forged.** The service filters names, refuses scores above
  10,000,000,000, allows 30 submissions per IP per hour, logs the last 500 claims with floor, share key
  and rules version, and has admin routes to read the log and clear the record
  (`leaderboard/README.md`).
- What it receives and keeps is stated for players in `public/privacy.html`; change both together.

## Deferred: ranked leaderboards

Neither a ranked online table nor Steam leaderboards exist: `src/main/steam.ts` does achievements and
rich presence only. Replacing the custom record with Steam leaderboards on Steam is open work (SR-B5 and
owner input O5 in `product/STEAM_RELEASE_PLAN_2026-11-27.md`).

## Why a ranked table is harder

- **Trust:** a client-reported score is forgeable without server authority or run replay verification.
- **Scope:** anti-cheat (replay hashing, attestation, moderation) is a product and infrastructure commitment.
- **Comparability:** only runs on the same seed and rules version are directly comparable.
