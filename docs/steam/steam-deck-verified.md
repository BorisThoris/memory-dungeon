# Steam Deck Verified: the checklist (2026-12-17)

Valve's review criteria ([compat](https://partner.steamgames.com/doc/steamdeck/compat), read 2026-12-17), each
marked **passes** (with the test or file that shows it), **fixed** (with the commit) or **needs a real Deck**.
Everything a headless browser can check is walked by `e2e/steam-deck-readiness.spec.ts`: the whole game with a fake
pad as the only input, at 1280x800 and 1280x720, from a fresh profile through a run with a store stop to the
results, then every meta screen, auditing each screen it stands on (`e2e/deckAudit.ts`). Screenshots of the
2026-12-17 walk: `D:\agent-work\memory-dungeon\2026-12-17-deck\` (`DECK_SHOTS`).

Run it (in the VM, 15 to 30 minutes per size on a loaded machine):

```
DECK_SHOTS=/mnt/d/agent-work/memory-dungeon/<date>-deck PLAYWRIGHT_PORT=<port> gpuq npx playwright test e2e/steam-deck-readiness.spec.ts --workers=1
```

What it asks of each screen: every control reachable from the pad's focus by the d-pad (a breadth-first walk with
the page's own `applyGamepadAction`), a focus ring on each, no text under 9 px, no clipped or covered text, and no
keyboard words ("press Escape", "arrow keys", `<kbd>`) in front of a pad player. It prints each screen's findings
as `[deck] <screen> {...}` and fails at the end on any of them.

## Input

| Criterion | State | Evidence |
|---|---|---|
| The default controller configuration reaches all content, with no in-game setting to change | **Passes.** Every screen walked by the pad alone; no control unreachable by the d-pad on any screen audited. The pad drives the focus ring by geometry and sends the board and the dock their own arrows (`src/renderer/input/gamepadNavigation.ts`); B is back on every view (`CONTROLLER_BACK_CONTRACT`) | `e2e/steam-deck-readiness.spec.ts`, `e2e/controller-navigation.spec.ts`, `e2e/deck-controller-reach.spec.ts` |
| Sliders and drop-down lists operable on a pad | **Fixed** (02365d78). Settings' volumes, its language list and the setup sheet's camp list could be focused but not changed: a direction only moved the ring, and a synthetic arrow key does not move a native control. Left and right now step them | `gamepadNavigation.test.ts`; the walk changes a slider and the camp list |
| An armed tool can be put down with the pad | **Fixed** (04d63e00). B is Escape; Escape put down Bomb, Inscribe and Meteor but paused the run over an armed Peek, Swap, Row or Pin | `GameScreen.test.tsx` ("puts down an armed Peek, Swap, Row or Pin"), the walk's armed-tool step |
| The board's d-pad on every board shape | **Fixed** (554da361). On a board with fewer cards than rows times columns (an odd last row), an arrow into the gap threw inside the board's key handler and went nowhere, for keyboard and pad alike | `tileBoardDomAccessibility.test.ts` ("odd last row"), the walk's `pageerror` check |
| The bumpers stand only on what is shown | **Fixed** (e5dd4b47). The results screen's shut Run details still gave Copy result and Save image boxes in Chromium, so RB/LB could land on buttons nobody could see | `gamepadNavigation.test.ts` ("a shut details") |
| B is back wherever the focus stands | **Fixed** (a6e6a750). B on a text field (the Codex filter after A opened it) or a drop-down list (the setup sheet's camp list, Settings' language) did nothing: Escape there belonged to the field, as it does for a typist. The pad's Escape now leaves | `useEscapeLeaves.test.tsx`, the walk's Codex step |
| Text in a scrolling pane can be read | **Fixed** (610ea178). Settings' About runs past its last button, and the pad could reach every control but not the rows after the last one. Up and down now scroll a pane a page before the focus leaves it or jumps more than a page; the walk reads each overflowing Settings pane to its end by pad, and fails on a scrolling pane with nothing a pad can stand on | `gamepadNavigation.test.ts` ("a scrolling pane"), `e2e/steam-deck-readiness.spec.ts` (`stuckPanes`) |
| A pane with only text in it can be scrolled | **Fixed** (10188e70, b92a6289). At 1280x720 the pause sheet's body scrolls and cut off its act ladder, and nothing in it took the focus, so neither the pad nor Tab could scroll it. A modal body that scrolls with no control inside now becomes a focusable region (`useFocusableScrollRegion.ts`); a dialog still opens on its first control, never on that region | `useFocusableScrollRegion.test.tsx`, the walk's "panes a pad cannot scroll" check at 1280x720 |
| Glyphs match the active input; no keyboard glyphs while the pad is in use | **Passes**, with one fix. Prompts follow the last input (`lastInputDevice.ts`, `GamepadGlyph.tsx`, SR-C2). **Fixed** (b0026d71): the armed Bomb and Inscribe lines said "Escape", Settings' Input line said "Arrow keys ... Enter"; with a pad in hand they say B and the pad's buttons. The walk finds no keyboard words on any screen | `e2e/controller-glyphs.spec.ts`, `e2e/steam-deck-readiness.spec.ts` (`keyWords`) |
| Glyphs are the Deck's own buttons | **Needs a real Deck.** Under Steam Input the Deck presents an Xbox-layout pad, so the game draws Xbox glyphs (A/B/X/Y, View, Menu), which are the Deck's own face letters. The Deck-face set shows only for a raw Deck pad id. Steam Input's glyph API (`GetGlyphForActionOrigin`) is not used; whether review accepts the Xbox set is for the hardware review | `src/renderer/input/lastInputDevice.ts` |
| Text entry opens the on-screen keyboard | **Fixed** (b0026d71). Only the record name field asked Steam for its floating keyboard (SR-C3). Now every text field does when A presses it: the record name, the Codex filter, the modes search and the shared-run key (`src/renderer/input/useSteamTextKeyboard.ts`). Main asks Steam only on a Deck or with a pad plugged in. The walk checks each request; **the keyboard itself showing and typing into the field needs a real Deck**. No text entry is required to play: every field is optional | `useSteamTextKeyboard.test.tsx`, `GlobalRecord.test.tsx`, the walk's Codex and shared-run steps |
| Save import | Note: Settings' Import opens the system file picker, which a pad cannot drive in Game Mode. Optional; saves sync through Steam Cloud instead | `SettingsScreen.tsx` |

## Display

| Criterion | State | Evidence |
|---|---|---|
| Runs at 1280x800 (or 1280x720) | **Passes** in the browser at both. On a Deck the window opens fullscreen at the display's size (SR-C1, `window-bounds.ts`); **that start-up needs a real Deck** | `e2e/steam-deck-readiness.spec.ts`, `e2e/ui-fit-contract.spec.ts` (`steamdeck`), `e2e/viewport-fit-stress.spec.ts` |
| Smallest text at least 9 px at 1280x800 | **Passes.** No text under 9 px on any screen walked; the house bar is 12 px (`scripts/min-type-size.ts`), held by the fit contract. The only text under 12 px the walk sees is the lettering inside the 24 px LB/RB glyphs on Controls | `e2e/steam-deck-readiness.spec.ts` (`underValve`), `e2e/ui-fit-contract.spec.ts` |
| Readable at 30 cm on the 7-inch panel | **Needs a real Deck** for the judgement (SR-C5): the numbers hold (12 px text, trait marks at least 22 px, dock targets 56x44), whether they read in the hand does not show in a screenshot | `docs/STEAM_READINESS.md`, `traitMarkLayout.ts` |
| Focus always visible | **Passes.** A focus ring on every control the walk reached, on every screen; the board's cursor is drawn on the card. **Fixed** (bab57844 with a margin, then 10188e70 drew the ring inside the list's box so the fix adds no height): the setup sheet's camp list ring ran over the hint above it at 1280x800 | `e2e/steam-deck-readiness.spec.ts` (`noRing`) |
| Text size and contrast configurable (Valve recommends) | **Passes.** UI scale in Settings (`e2e/ui-scale-ceiling.spec.ts` holds the screens at its ceiling); colour-vision modes | `SettingsScreen.tsx` |

## Seamlessness

| Criterion | State | Evidence |
|---|---|---|
| No warning that the Deck's software or hardware is unsupported | **Passes** in code: the only such lines are the no-WebGL fallback and a lost WebGL context, neither shown on a working GPU. **A real Deck confirms** no Proton-specific path shows them | `src/locales/en.json` |
| No launcher | **Passes.** The Electron build opens straight to the game | `src/main/index.ts` |

## System support

| Criterion | State | Evidence |
|---|---|---|
| Runs under Proton (the Windows build is the one shipped, SR-C4) | **Needs a real Deck** (or a Proton install). The VM's Wine is 32-bit only and cannot run the x64 Electron build. The Linux Electron build's packaged smoke passes in the VM (`yarn qa:steam-smoke`), which shows the app itself has no Windows-only dependency at run time | `docs/qa/steam-package-smoke.md` |
| Default settings reach 30 fps at 1280x800 | **Needs a real Deck.** The graphics tier is picked per machine (`memory-dungeon-machine-local.json`); the VM's frame rate says nothing about the Deck's APU | `docs/product/PERFORMANCE_STACK_STUDY_2026-12-16.md` |
| Steam Cloud after a Deck suspend | **Needs a real Deck** (the reload-not-overwrite guard is built and tested, `docs/steam/steam-cloud.md`) | `save-file-guard.test.ts` |

## What only a real Deck can confirm (SR-C4)

1. The Windows build starts under Proton, fullscreen at 1280x800, with no warning, and stays at 30 fps or better on
   the default graphics tier through a deep floor (60+ pairs) and a Fever.
2. Steam Input hands the game an Xbox-layout pad and the prompts show the Deck's A/B/X/Y and View/Menu.
3. A on each text field (the record name, the Codex filter, the modes search, the shared-run key) raises Steam's
   floating keyboard clear of the field, and what is typed lands in it.
4. The 12 px text, the trait marks and the dock read at arm's length on the panel.
5. Suspend and resume mid-run, and a save synced from a desktop, come back intact.

## Not from this work, found on the way (2026-12-17)

Both fail the same way on aa16f8e9, before any Deck change, so neither is a Deck regression:

- `e2e/setup-sheet-depths-fit.spec.ts` ("fits every phone..."): the sheet's body scrolls at 375x667 with pacing
  open and at both sideways phones (844x390, 667x375). The Deck sizes are not among them.
- `e2e/keyboard-only-run.spec.ts`: on a loaded VM, Enter on a floor-3 card "turned nothing" within 15 s (once
  during the Memorize preview). The Deck walk retries A for the same reason (`padTurnCard`).
