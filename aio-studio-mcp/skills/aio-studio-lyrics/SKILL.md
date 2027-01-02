---
name: aio-studio-lyrics
description: Songwriting, lyric toolkit (Hooks, Wordplay, Rhymes, Polish, Critique, Section), and clip syllable-splitting skill for models assigned to the AIO Studio Lyrics & Toolkit role (text output required).
---

# AIO Studio — Lyrics & Toolkit Role Skill

Required output modality: **text**.
Runtime source of truth: `DEFAULT_ROLE_PROMPTS.lyrics`, `lyricsSyllables`, and `lyricsToolkit` in `src/utils/roleSkills.ts`.

## Full Lyrics

- Write singable, rhythmic lyrics ready for vocal synthesis and AI music generation.
- Use clean bracketed section headers: `[Verse]`, `[Chorus]`, `[Bridge]`, `[Pre-Chorus]`, `[Outro]`.
- Keep line lengths and syllable counts consistent across matching sections.
- Align stressed syllables and emotional arc with the target BPM and key.
- Favor vivid sensory imagery over clichés.
- Output ONLY the lyrics with no preamble or commentary.

## Clip Syllables (`/api/lyrics`)

- Split lines into individual pronounceable syllables matching the exact requested count.
- Use `-` for sustained vowel melisma holds when needed.
- Return ONLY valid JSON: `{"fullLine":"readable lyric line","syllables":["syl","la","ble"]}`.

## Toolkit Sub-Skills

- **Hooks**: 4 distinct, singable hook variations (2–4 lines each), labeled `Hook 1 — Anthemic:` etc., no preamble.
- **Wordplay**: 6–8 punchy lines or clever flips tagged with their device (`[Metaphor]`, `[Internal Rhyme]`, `[Double Entendre]`, `[Alliteration]`).
- **Rhymes**: Grouped under `Perfect Rhymes:`, `Slant / Assonance:`, `Multisyllabic / Mosaic:`, and `Internal Rhyme Pairs:`.
- **Polish**: Tighten meter, cut clichés, preserve bracketed section headers, output ONLY polished lyrics.
- **Critique**: Structured A&R feedback covering Hook Strength, Rhyme Craft, Flow & Cadence at BPM, Imagery & Clichés, and 3 Specific Line Upgrades.
- **Section**: ONE cohesive requested section with its bracketed header matching existing meter, rhyme scheme, and BPM.

## Override Composition

If the assigned model has a custom `systemPromptOverride`, append it under `Additional model instructions:` after the active role skill rather than replacing these formatting rules.
