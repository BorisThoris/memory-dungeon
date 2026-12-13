# Store page translations (drafts)

`source-en.txt` is the English store text (short description + About), word for word as in `../steam-store-page.md`.
The six language files (Valve's file names: schinese, japanese, koreana, german, spanish, brazilian) were drafted
on 2026-11-28 by the local model (Qwen3.8 27B) with `translate.mjs` beside the art kit in `project-media/steam-art/`:
BBCode tags were checked to match, product and in-app names stay in English. **Have a native speaker read each
file before it goes into Steamworks.** Regenerate one by deleting it and running
`node ../../../project-media/steam-art/translate.mjs .` from this folder.

Corrected 2026-11-28 by a Claude review pass against `source-en.txt` (meaning errors, dropped claims, in-app names restored, short descriptions under 290 characters). Still needs a native read; zh, ja and ko most.

2026-12-14: the "If your memory isn't your strong suit" section was appended to the six files (not regenerated, so
the earlier corrections stay): drafted by the local model (Qwen3.8 27B) and corrected by a Claude review pass against
`source-en.txt`, the glossary (`scripts/i18n/glossary.json`) and SR-E4 (no claim that the game improves memory).
Unlike the older lines, its feature names follow the in-game catalog (`src/locales`) where the game ships that
language (de, es, pt-BR, zh-Hans), so a player finds them in the menus; ja and ko keep them in English. Machine
draft: still needs a native read, zh, ja and ko most.
