# Audio pipeline

**No AI music or sound generation (owner, 2026-12-18).** The ACE-Step batch, its job lists, reference
packs and loop tools were removed. The music and sound the game ships are kept as they are: the last
generated set, now ordinary assets under `src/renderer/assets/audio/`. Change audio by replacing those
files by hand, not by regenerating them.

What is left here:

- `export-runtime-ogg.mjs` (`yarn audio:export-runtime-ogg`): encodes the shipped WAVs to the OGG the
  runtime loads.
- `generate-procedural-sfx-wavs.mjs` (`yarn audio:placeholders`) and `proceduralBeatPrimitives.mjs`:
  procedural (synthesised, not AI) placeholder cues.
- `generate-portfolio-feedback-pack.mjs`: the procedural portfolio feedback pack.
- `EVENT_MAP.md`: which game event plays which cue.
- `RIGHTS.md`: where each shipped file came from.
