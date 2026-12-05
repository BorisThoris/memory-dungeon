# Inviting a playtester (self-guided ST-8)

What the owner sends to each tester, and what to do with what comes back. The method is in
`docs/product/PLAYTEST_KIT_RESEARCH_RULES.md` ("Self-guided remote playtest").

## Who

- Six testers first, then twelve. None has played Memory Dungeon; at least half play roguelites.
- One tester per device and browser profile: the answers are kept in that browser's save.

## The message (copy, fill in the name)

> Hi NAME, thanks for helping test Memory Dungeon, a card-memory roguelike.
>
> 1. Open this link on a computer or phone, in a browser you don't share:
>    https://memory-dungeon-git.pages.dev/?playtest=1
> 2. Play the way you normally would, for about 30-45 minutes, as many runs as you like. Now and then the game asks
>    a short question (after a floor, at a shop, after a run). Answer in your own words; there are no wrong answers,
>    and you can skip any question.
> 3. When you are done, if you can, let the run you are on end first and answer the questions after it (the questions
>    about a whole run come at its end). Then open Settings, then About, then Move progress, and press "Copy playtest
>    report". Paste the whole text into a reply to me; or, easier on a phone, press "Save report as a file" beside it
>    and attach the file it saves.
>
> Nothing is sent anywhere by the game; the report is only what you paste. Please don't look up the game first or
> ask anyone how it works: what you notice on your own is the point.

## What comes back

1. Save each reply as `<player>.report.txt` (P01, P02...) in a folder per round, e.g. `playtest-round-1/` (git
   ignores `playtest-round-*/`). Keep the whole text, including the `json` block at the end. The tally still finds
   the block when a chat app dropped its ``` fence or a mail client wrapped its lines.
2. Run `yarn playtest:tally playtest-round-1 --out=playtest-round-1/result.md`.
3. The tally lists "R4 predictions to score": for each, write `right` (names what triggers it and what it does),
   `half` (one of the two) or `wrong` into `<player>.sheet.json` under `r4` (template:
   `P01.sheet.template.json`), and run the tally again.
4. Paste `result.md` under the ST-8 row of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`.

## Before the first invite

- The live site must carry the build with the playtest questions (`yarn deploy:pages`).
- Try the link once yourself in a private window; then press "End playtest" in Settings > About > Move progress.
- The test deployment and `?pace=fast` do not work for this: test-pace runs record nothing, and the game says so.
