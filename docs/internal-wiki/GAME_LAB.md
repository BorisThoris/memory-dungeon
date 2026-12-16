# The game lab

## What it is

The game lab probes the pure rules in `src/shared` from the command line or over MCP. It does the job of the throwaway `tsx`
scripts agents used to write before a test-hall room (see `CLAUDE.md`, "Testing and bug avoidance"). It holds no rules of
its own: commands go through `reduceGameplayCommand` (`gameplay-core.ts`), hall steps through `playTestHallStep`
(`test-hall-rooms.ts`) and autoplay through `soakRun` (`run-soak.ts`). It is deterministic and never draws a random
seed. The core is `scripts/game-lab-core.ts`, the CLI `scripts/game-lab.ts` and the MCP server `scripts/game-lab-mcp.ts`.
The tests are in `src/shared/game-lab-core.test.ts`.

## Run it

- `yarn -s lab script.json`, or `echo '{...}' | yarn -s lab`. The `-s` keeps yarn's banner out of the JSON.
- `--pretty` indents the output.
- Exit code 0: every action was accepted. 1: an action was refused or failed. 2: the input could not be read.
- An error is a JSON object (`{"ok": false, "error": {"kind", "message", "detail"}}`), never a stack.
- `{"list": "rooms"}` lists the test-hall rooms, and `{"list": "players"}` lists the soak players.

## The script

`{"start": {...}, "actions": [...], "inspect": [...], "stopOnError": true}`

| Start option   | Meaning                                                                          |
|----------------|----------------------------------------------------------------------------------|
| `seed`         | Run seed (1 by default). With `hallRoom`, it overrides the room's seed, as a reseeded hall walk does. |
| `rulesVersion` | 1 to `GAME_RULES_VERSION`; the current version by default.                       |
| `mode`         | `classic` (the default), `wild`, or `pass_and_play` (with `seats`).             |
| `pace`         | `fast` is the test pace (`?pace=fast`, `descent-pace-rules.ts`).                 |
| `depth`, `runsFinished`, `comboCashIn` | As in `CreateRunOptions` and the renderer's run start.   |
| `waitOnMiss`   | Wait for me on a miss (the setting, or a Calm run): a miss with a Gambit or Undo in hand waits for the player. |
| `hallRoom`     | Start in a test-hall room by id.                                                 |
| `events`       | How much of each command's events to print: `brief` (the default), `full` or `none`. |

Each action is an object with exactly one key. A tile can be named by its index in `board.tiles` or by its id.

- `{"study": true}` ends the study window. `{"descend": true}` goes down from a cleared floor.
- `{"flip": 3}`, then `{"resolve": true}`, flip cards and resolve the turn one command at a time.
- `{"turn": [a, b]}` flips two cards and resolves the turn. `{"match": "pairKey"}` turns both halves of a pair.
  Both run as three commands that stand or fall together: if one is refused (a frozen card, say), the run is left as it
  was and the error names the command.
- `{"buy": "miss"}` buys at a store stop. A refusal names the row's `blocked` reason.
- `{"bomb": true}` bombs the face-up card, and `{"bomb": tile}` bombs a named card.
- `{"peek": tile}` peeks at a card, and `{"shuffle": true}` shuffles the board.
- `{"step": {...}}` plays any `TestHallStep`: sweep, inscribe, reroll, sell, set-aside, hold, carve, travel, meteor and more.
  A turn step (`turn`, `miss`, `gambit`, `match`, `wild`) is played whole or not at all: when the rules refuse one of its
  cards (frozen, vined, already gone), the hall's step fails (`playTestHallStep` returns `null`) and the lab reports
  `half-turn`, naming the card and why (`testHallStepRefusal`). The run is left as it was. A card a `flip` step already
  turned this turn is the turn's first card: the step goes on from it, and fails only if it turns nothing new.
- `{"command": {"type": ...}}` sends any gameplay command (`gameplay-core-contracts.ts`). `schemaVersion` and `commandId` are filled in.
- `{"walk": true}` plays the hall room's scripted walkthrough from where the session stands. It checks each line's `expect`, as `walkTestHallRoom` does.
- `{"autoplay": {"floors": 3, "player": "average"}}` plays whole floors with a soak player. The soak's invariants are checked after every action.
- `{"inspect": ["board"]}` inspects the session in the middle of the script.

`inspect` can name `run`, `board`, `visible`, `tiles` and `store`:

- `run`: floor, misses left, the miss bank and its cap, gold, relics, mutators and every `*Charges` count. While a turn
  is face up it adds `resolveMs` (how long until it resolves by itself; null when no clock runs) and `missHeld`
  (`isMissHeldForPlayer`: the miss waits for the player).
- `board`: the truth grid. `visible`: the `playerVisibleBoard` grid.
- `tiles`: every tile, with its index, id and flags.
- `store`: the stop's offer, or `null` when no stop is open.

A refused action stops the list unless `stopOnError` is false. A hall step that changed nothing says `unchanged`.

## The board grid

A cell is `pairKey` + state + suit + trait. The states are `.` face down, `^` face up, `=` matched and `x` removed. The
suits are `e` ember, `t` tide, `m` moss, `b` bone and `-` none. A trait appears as `+ec`, `+he`, `+co` or `+st`. A `!` marks a
face-down card that is frozen or vined and cannot be turned. The number
at the start of each row is the index of its first tile. The visible board prints `?` for a face-down card's pair and
shows a trait only where the player can see it (face up, or inscribed).

## Example

```json
{"start": {"hallRoom": "bomb"}, "actions": [{"walk": true}], "inspect": ["board"]}
```

The output is abridged below. The bomb took pair `b` with no turn and no miss:

```json
{"ok": true, "results": [{"ok": true, "played": {"walk": "bomb"}, "report": {"room": "bomb", "failures": 0, "lines": [...]}}],
 "final": {"board": {"grid": ["0| a.e bxt", "2| c.m a.e", "4| bxt c.m"], ...}}}
```

## MCP server

The repo's `.mcp.json` registers the server as `game-lab`, launched as `node --import tsx scripts/game-lab-mcp.ts`. On stdio,
stdout carries only the protocol; logs go to stderr. It offers four tools:

- `lab_start` returns a session id.
- `lab_act` takes a session and a list of actions in the format above.
- `lab_inspect` reads a session. With `list` it lists `rooms`, `players` or `sessions` instead.
- `lab_autoplay` takes a session or start options.

Sessions live in memory while the server runs, 64 at most; the oldest is dropped first.

## Limits

- Autoplay plays the session's seed from the run's start, so it needs a fresh session. It cannot play a hall room, the
  fast pace, pass and play or cash in. The soak builds its own run (with `runsFinished` = seed % 12), and the session
  continues from the run the soak ended with.
- The CLI does not save a session between runs. Put the whole probe in one script, or use the MCP server.
- The lab is a tool, not a gate. Nothing in `fullcheck` runs it; its unit test runs with `yarn vitest run`.
