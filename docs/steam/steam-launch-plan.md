# Memory Dungeon Steam launch plan

Written 2026-11-28, at the same bar as VoiceDrift's (`E:\Repos\voxshift\docs\steam-launch-plan.md`). It builds
on `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md` (the code and Steamworks work, SR-A to SR-G) and
`docs/product/MARKET_REVIEW_2026-11-27.md` (player gripes, shop lessons); it does not repeat them. Nothing
here has been done in Steamworks or posted anywhere. Each step that pays, changes Steam or posts publicly needs
the owner's OK.

## The comparable games on Steam (checked live 2026-11-28)

Prices and short descriptions from Steam's `appdetails` API (`cc=us`); demos, languages, screenshot and
trailer counts from the same; tags from the store pages. **Review figures come from the store pages' review
tooltip**, because the `appreviews` endpoint returned nothing from this PC (also noted in the market review).
Balatro's and Peglin's figures are "in your language" (English) counts; the five small titles show one
all-language figure. Raw responses: `D:\agent-work\memory-dungeon\2026-11-28-steam\api\`.

| Game (app id) | Released | Price | Reviews | Short description opens with | Demo | Languages | Shots / trailers | Controller |
|---|---|---|---|---|---|---|---|---|
| **Replicat** (3509430) | 18 Nov 2025 | $9.99 | 99% of 222 | "A roguelike memory deckbuilder where you bend the rules of card matching..." | **yes** | 15 | 9 / 3 | full |
| **Pairs & Perils** (3179860) | 20 Jan 2025 | $9.99 | 75% of 138 | "...a memory-game roguelike and dungeon crawler. Match cards to attack enemies..." | no | 14 | 10 / 1 | full |
| Memoria Arcana (4134700) | 1 May 2026 | $4.99 | 100% of 28 | "...a mystical memory roguelike where hidden pairs become powerful poker hands." | **yes** | 7 | 7 / 1 | none listed |
| Neuroflip (5372430) | 4 Nov 2026 | $5.99 | 100% of 12 | "A card-based memory roguelike. Flip cards, remember where each face appeared..." | no | 19 | 7 / 2 | full |
| Lost Mastery (3021720) | 27 Aug 2024 | $7.99 | 84% of 13 | "Roguelike deckbuilding meets memory gameplay." | no | 6 | 7 / 1 | none listed |
| Balatro (2379780), the genre's model | 20 Feb 2024 | $14.99 | 98% of 106,125 EN | "The poker roguelike." | no | 12 | | full |
| Peglin (1296610), adjacent | 27 Aug 2024 | $19.99 | 88% of 10,400 EN | "Peglin is a Pachinko Roguelike..." | no | 13 | | full |

What the table says:
- **The niche is small and $5-10.** Five memory roguelikes are out; the biggest has a couple of hundred reviews.
  Nobody has broken out, so there is no leader to copy, only Balatro's pattern one genre over.
- **Replicat is the bar**: $9.99, 99%, a demo, 15 languages, three trailers, and a short description that says
  what is new (bending the matching rules) in its first sentence. Its tags lead with Cats and Cozy: it sells a
  mood as much as a mechanic.
- **Pairs & Perils is the warning**: the closest fiction to Memory Dungeon (a memory dungeon crawler with relics
  and a merchant) at the same price, and 75%. The market review's reading: its shop items change nothing and
  its runs feel the same (G2), and its negatives come in the first 0.4-3 hours.
- **Every one of them is a "deckbuilder" or a "card battler"** in its tags. Memory Dungeon is neither; its
  difference is the board itself (reactions, chains, realms, bosses that are cards). The store page leads with
  that.
- **Languages are table stakes**: 6-19 in the niche. Memory Dungeon has six locales besides English drafted, none reviewed.
- **Two of five have a demo**, the two best-reviewed per review count (Replicat) and per score (Memoria Arcana).

## What the leaders do, applied

1. **Short description, leader pattern** (drafted, `steam-store-page.md`): "The memory roguelite where matches
   set off chain reactions." then the rule in one sentence, then the run, then offline and controller.
2. **Tags**: Roguelite first, not Deckbuilding (there is no deck). Puzzle and Card Game for the memory half.
3. **A free demo as its own Steam app**, for Next Fest. The content lock exists (`src/shared/content-lock.ts`);
   SR-A1 (the demo unlocks achievements because the flavour is read at run time) and SR-A6 (the demo ledger
   advertises removed modes) must land first. A demo gets its own one-time wishlist email within two weeks of
   its release.
4. **A gameplay trailer first** (none exists in Steam format): lead with a reaction bursting pairs at Fever, not
   the menu. Replicat has three trailers.
5. **Store page in more languages** once the native review is done: Simplified Chinese, Russian, Spanish,
   Brazilian Portuguese, German and French are already drafted in the game (`src/shared/i18n.ts`). The
   English source for the store text is `steam-store-i18n/source-en.txt`; translate it in the same pass.
6. **A Steam Deck badge**: neither Replicat's nor Pairs & Perils' page shows a Deck rating (market review);
   the 1280x800 fit contract and controller navigation are done, the hardware check is not (SR-C4, O8).

## Price (owner decides)

**Decided (owner, 2026-12-18): paid Early Access at $7.99, rising to $9.99 at 1.0, with a 10% launch-week
discount ($7.19).** Checked on the US store 2026-12-18: Replicat $9.99 (99% of 223 reviews), Pairs & Perils $9.99
(74% of 139, on sale at $3.99), Lost Mastery $7.99, Neuroflip $5.99 (Nov 2026), Memoria Arcana $4.99. None of the
five is in Early Access. Early Access sits under the two $9.99 leaders while the game is unfinished, and the
stated rise to 1.0 is the reason to buy early. The question list and drafted answers are in
`steam-store-page.md` ("Early Access questions").

The earlier recommendation, kept for the record: $9.99, with a 20% launch discount ($7.99) for the first week.
$9.99 sits exactly with the two titles players will compare it to (Replicat, Pairs & Perils) and above the
$4.99-$7.99 hobby releases. What Memory Dungeon brings to that comparison: forty floors in four acts, three
named bosses, Endless and twenty Depths after the Warden, five realms, Pass and Play, 49 achievements, full
controller support. (Nobody here has played the competitors to compare their length; pricing under the two
$9.99 titles would still signal "smaller".)
The 20% launch discount puts it under $8 on the day the wishlist emails go out. (The October and 27 November
plans assumed $9.99 with 10-15%; VoiceDrift's plan uses 20% on the reading that 20% is what triggers Steam's
discount email to wishlisters. Check that rule on the live Steamworks discounting page before choosing between
15% and 20%; Valve caps a launch discount at 40%.)

Things that weigh on the price, for the owner:
- **The free browser beta on itch** (`boristhoris.itch.io/memory-dungeon`, free with optional donations, and the
  public Cloudflare build the portfolio embeds). Steam has no rule that prices must match elsewhere, but a free
  full web version next to a $9.99 Steam one invites "it's free in the browser" reviews. Options: cap the web
  build at the demo's content (the content lock already exists), or keep it free and accept that.
- **Reviews decide this niche**: one 75% title at $9.99 shows what a weak first session costs. Price is not the
  lever; the first 90 seconds are (Workstream G of the release plan).
- Regional prices: Steamworks' Propose Pricing tool. After launch, no other discount for 30 days; seasonal sales
  are exempt.

## Demo advice

Not at launch (owner, 2026-12-18: release as soon as possible; the February Next Fest is cancelled). A separate free demo app can follow the release; what it should hold stays below.
- Scope (a suggestion; the existing lock decides what it actually cuts): the Gate (floors 1-8), Classic Run only, achievements off (SR-A1), a clear
  "the Descent goes on for forty floors" end screen with the wishlist button (`VITE_STEAM_STORE_URL` exists).
  `docs/STEAM_DEMO_CYCLE.md` has the earlier demo/full matrix; re-cut it against the current single mode.
- The demo must show a reaction and a chain within its first floors: that is the hook nobody else has, and the
  playtests show runs ending around floor 9-21 (`descent-length-rules.ts` comment), so most demo players will
  never reach Act II anyway.
- Benchmarks (from the release plan, sourced there): the median February 2026 Next Fest demo gained about 200
  wishlists, the top 5% about 7,000; the median demo-player-to-wishlist rate was 19.3%.

## Launch timeline

**Owner decision 2026-12-18: release as soon as possible, without Next Fest.** Valve cancelled the February 2027
Next Fest (`docs/product/COMPETITOR_REFRESH_2026-12-18.md`), and the June Fest (14-21 June) would push the release
past 21 June. The plan below replaces the February one. Nothing in it has been done in Steamworks yet.

What sets the earliest date (Steam's rules, as the earlier plans read them; check each on the Partner site when
paying):

| Rule | Effect |
|---|---|
| Waiting period after the $100 app fee: 30 days (the 27 November plan read 21; this plan assumes the longer), counted from payment | Paid: app 5862720 exists. If the fee was paid before about 28 Dec, the wait is not what sets the date; the store review and the 14 days of Coming Soon are. |
| Store page review, 3-5 business days, slower now (Valve's own reason for cancelling the Fest) and over Valve's holiday | Submit the page the day the fee is paid; the capsules (`project-media/steam-art/`), 10 screenshots and the drafted copy exist. |
| Coming Soon public at least 14 days before release | Page approved by about 8 Jan leaves room for a late-January release. |
| Build review, a few business days | Submit the release build by about Mon 11 Jan. It needs the re-rendered audio (below) and the real app id baked in (`yarn steam`, `yarn steam:upload`). |
| Don't launch inside a big sale; a game must be out 30 days before a sale to discount in it | Released by mid-February, it can join the Spring Sale (18-25 Mar). |

| When | Who | What |
|---|---|---|
| Now (by Mon 21 Dec) | Owner | In app 5862720: set the name and the $7.99 price; tick Early Access and paste the Early Access answers (`steam-store-page.md`); submit the store page with the existing art and the drafted copy; sign the content survey. |
| 21 Dec - 8 Jan | Agents | Re-render the Ballance-steered audio from text only (the one code-side blocker for a paid release). Trailer v1 from real play. |
| 21 Dec - 8 Jan | Owner | Partner-site rows: 49 achievements and icons, three stats, the leaderboards (best score, deepest floor, the daily and weekly patterns), rich presence file, Auto-Cloud. |
| ~8 Jan | Valve | Store page approved; Coming Soon goes live. |
| By Mon 4 Jan | Owner + agents | First playable build uploaded (`STEAM_APP_ID=5862720 STEAM_DEPOT_ID=5862721 yarn steam`, then `yarn steam:upload` with the owner's login), played through Steam for 5 minutes, submitted for review (up to 14 business days). The re-rendered audio follows as a build update before release. |
| **Thu 28 Jan 2027** (target) | Owner | Release. With the fee already paid, the earliest is about 14 days after the page is approved (about 22 Jan if approved 8 Jan); 28 Jan leaves a few days for a slow build review. |

**What Steamworks shows for app 5862720 (read 2026-12-18; filled in 2026-12-19 with the owner's go-ahead, below).**
Release state Unavailable, no launch discount; package `Memory Dungeon` (2014974) hidden, priced at the $7.99 tier on 2026-12-19; one depot,
**5862721** "Memory Dungeon Content" (`STEAM_DEPOT_ID=5862721`), no build uploaded yet. Steam's release rules on the
page: both reviews approved, Coming Soon for two weeks, and 21 days since the first app credit was bought (long past).
**Build reviews are "currently taking up to 14 business days"**, so the build review, not the fee or the page, now
sets the date: to release on 28 Jan the build must be submitted by about Mon 4 Jan. Steam lets a build be updated
during and after review, so submit the first playable build as early as possible and upload the re-rendered audio as
an update before release.

| Checklist (store presence) | State |
|---|---|
| Descriptions, capsule images, library assets, developer and publisher names | done |
| Basic info, supported players, Early Access questions, content survey, planned release date, controller support description, support info, descriptive tags | done 2026-12-19 (details below) |
| 5+ gameplay screenshots | to do (the owner's upload; the browser upload needs their approval at the PC). Six are staged in `D:\agent-work\memory-dungeon\2026-12-18-steam\upload-shots\`: three 1920x1080 stills from trailer v1 with no caption on screen, plus `frozen-cards`, `triples-floor` and `camp-store`. Five other files in `project-media/steam-art/shots/` show the test pace's TEST tag in the run bar (forest-chain, forest-match, storm-colossus, storm-inferno-combo, water-realm-board): recapture them on the normal pace before using them |
| App icon, shortcut icon (Community) | to do (`project-media/steam-art/community_icon.jpg`, `shortcut_icon.png`) |
| Cloud saves, achievements | recommended, to do (`yarn steam:partner-config`, `steam-cloud.md`) |
| Accessibility features | done 2026-12-19 |

| Checklist (game build) | State |
|---|---|
| System requirements, app configuration, depot, install directory, depot languages, packages match, Windows depot, depots attached | done |
| Platform support matches (Windows, 64-bit only), pricing and published pricing ($7.99 tier, every currency), user agreement settings (no EULA), launch options (`Memory Dungeon.exe`, Windows, 64-bit), common redistributables (VC++ 2026, for the steamworks native module) | done 2026-12-19, Steamworks settings published |
| **Gameplay trailer visible on the store (required)**, a build uploaded, played through Steam for 5 minutes | to do (the owner: the 44 MB trailer is over the browser tool's upload size, and the build upload needs the owner's steamcmd login) |

What was entered on 2026-12-19 (store page edits are a draft until the page is submitted for review):
- Players: single-player, and local (shared or split screen) PvP for Pass and Play; Remote Play Together left on.
  Genres Casual (primary), Indie, Strategy; 20 tags (Casual, Strategy, Card Game, Roguelike, Roguelite, ...).
- Controller: partial support, Xbox controllers (no controller glyphs, so not full support; no PlayStation, no
  Steam Input).
- Accessibility: adjustable difficulty, save anytime, custom volume controls, colour alternatives, contrast
  controls, camera comfort, keyboard-only, mouse-only and touch-only play; timed input without quick-time events.
  Not claimed: adjustable text size (interface scaling only), narrated menus, captions, subtitles.
- Package price: the $7.99 tier with Steam's multi-variable conversion (GBP 6.49, EUR 7.79, ...), set to publish after Valve's review.
- Release date Thu 28 Jan 2027, 10:00 PST; customers see "January 2027", so a slipped build review does not break
  a shown date.
- Support website: the itch page. No support e-mail is set (the owner's choice of address).
- Early Access ticked, the six answers from `steam-store-page.md` (the "full version" answer reworded to Valve's
  "We plan to" form; "full controller support" softened to "controller support on every screen"; the price answer names no
  currency, as the form asks: "We plan to raise the price when the game leaves Early Access").
- About This Game: "31 achievements" corrected to 49, and the "If your memory isn't your strong suit" section added.
- Content survey **published**: no mature content; general topics Fear (bleak, not realistic) and Online
  interactivity (the global record shows typed names); no violence (republished the same day without the
  "bones/skeletons" line, at the owner's word). Brazil 10 (Medo); Germany still 12, now for "Ängstigende Inhalte"
  (the Fear topic), no longer "Gewalt". Generative AI: yes, pre-generated only, with the statement from
  `STEAM_CONTENT_SURVEY_2026-12-07.md` widened to "the music and many of the sound effects (ACE-Step 1.5)", since the
  authored cues of 16 Dec (boss stings, store-open, dread, relic-fire, study tick) are ACE-Step takes too.

Defaults this timeline takes so nothing waits (each still the owner's to change): no demo at launch (one can follow
as its own app); the store lists English only until a native review (the game still ships its six drafted
locales, O6); Early Access at $7.99 with a 10% launch discount; the Steam Deck hardware check after launch, since it is not a
release requirement.

The earlier February plan, for the record: Next Fest 22 Feb - 1 Mar, release about 15 April 2027.

## The desktop build: already there, missing the Steam pipe

There is no need for a new wrapper: Memory Dungeon **is** an Electron app.
- Electron 42.11.16, main and preload in `src/main/` and `src/preload/`, built with tsup; electron-builder
  26.18.1 with an NSIS x64 target (`yarn package:win`, `yarn package:dir`, `yarn package:win:demo`).
- steamworks.js 0.4.0 behind a main-process adapter with a mock fallback (`src/main/steam.ts`): achievements,
  rich presence. `scripts/write-steam-appid.mjs` refuses the test app 480 in packaged builds.
- Saves in a single versioned file with export/import; Auto-Cloud rows are derived (`yarn steam:cloud-config`).

What is missing before Steam takes a build (release plan Workstream A):
- **SR-A5, SteamPipe**: no `app_build.vdf`, no depots, no steamcmd upload. Copy VoiceDrift's `npm run steam` /
  `steam:upload` (live on Steam) or Ringer 3D's `E:\Repos\ringer3d\steam\`; build the `dir` target, not the
  NSIS installer (Steam installs it).
- **SR-A2**, the overlay switches are appended after `app.whenReady()`, so the Steam overlay likely does not
  render. **SR-A3**, `restartAppIfNecessary` is never called.
- **SR-A1**, the demo flavour is read from an environment variable at run time; bake it in at build time.
- **SR-A4**, no pause when the window loses focus or the overlay opens.
- **SR-A7, A8**, machine-specific settings in the synced save; dev assets shipped in every build.
- steamworks.js 0.4.0 has no leaderboards (last release 2024); if the owner wants Steam leaderboards
  (SR-B5), use the `@pipelab/steamworks.js` fork or the koffi flat API as Ringer 3D did.

Shortest route to a reviewable build: SR-A1, A2, A3, A5 (the release plan schedules them in its weeks 0-1), then the packaged smoke test in the isolated window station (SR-D2).

## Owner decisions

1. ~~The Steam Direct fee~~ Paid: the app exists, **app id 5862720** (owner, 2026-12-18). `yarn steam` takes it as `STEAM_APP_ID=5862720`; the depot id comes from the app's SteamPipe page.
2. ~~**Price**~~ Decided 2026-12-18: Early Access at $7.99, $9.99 at 1.0, 10% launch-week discount.
3. **Desktop wrapper**: keep Electron (already built and Steam-wired; recommended) and fund the SR-A list, or
   anything else. No reason found to switch.
4. **AI content disclosure**: approve or edit the survey text in `steam-store-page.md` (SDXL card art, Z-Image
   achievement icons, AI-made backgrounds, ACE-Step music and sound effects, AI-drafted translations,
   AI-assisted code; nothing generated live). Confirm where the background paintings and card plates came
   from.
5. **Audio rights (blocks a paid release)**: every shipped cue and the run music were steered by a rip of
   Ballance (2004) as reference audio (`scripts/audio-pipeline/RIGHTS.md`). Get clearance, or re-render the
   cues with text-only or licensed references before release.
6. **The free browser version**: the full game stays free on itch for now, tagged Beta (owner, 2026-12-18: "free for
   now, I'll change it later"). Capping it at the demo's content stays the alternative.
   `yarn build:itch <dir>` builds the upload (relative base, the Beta stamp on the title page, itch's embed bridge
   in the CSP, no offline worker on itch's shared host).
7. **Name**: "Memory Dungeon" alone (recommended), or with a genre subtitle ("Memory Dungeon: A Memory
   Roguelite"); keep "Seeker of Shards" in the logo either way.
8. **Languages at launch**: English only (recommended until a native review), or the drafted locales after a
   paid review.
9. ~~Demo for Next Fest, February or June 2027~~ Decided 2026-12-18: release as soon as possible, no Next Fest; a demo can follow.
10. **The global record on the title screen**: keep it on Steam, replace it with Steam leaderboards, or hide it.
11. **Who checks a Steam Deck** (none on the LAN; the Kinhank and RT7 can't stand in).
