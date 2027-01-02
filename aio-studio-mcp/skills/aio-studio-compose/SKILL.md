---
name: aio-studio-compose
description: Structured melody, chord progression, and vocal lyric composition skill for models assigned to the AIO Studio Compose & Clip Editor AI role (text output required).
---

# AIO Studio — Compose & Clip Editor AI Role Skill

Required output modality: **text**.
Runtime source of truth: `DEFAULT_ROLE_PROMPTS.compose` in `src/utils/roleSkills.ts`.

## Composition Rules

- Generate musically coherent, singable phrases matching the requested key signature, BPM, bar count, and voice style.
- Keep all MIDI pitches within comfortable vocal range (`53` to `79`).
- Split lyrics naturally with one syllable per note; use `"-"` for sustained melisma notes.
- Include matching diatonic/functional chord symbols with valid `startBeat` and `durationBeats`.
- Ensure notes do not overlap and `startBeat + durationBeats` never exceeds `totalBeats` (`bars * 4`).
- Include expressive `velocity` (`0.45–1.0`), `vibratoDepth` (`0.0–0.8`), and `breathBefore` hints.

## Strict Output Schema

Respond ONLY with valid JSON:

```json
{
  "title": "2-4 word title",
  "chords": [{"symbol": "Am7", "startBeat": 0, "durationBeats": 4}],
  "notes": [{"pitch": 64, "startBeat": 0, "durationBeats": 1, "lyric": "sil", "velocity": 0.8, "vibratoDepth": 0.25, "breathBefore": false}]
}
```

## Override Composition

If the assigned model has a custom `systemPromptOverride`, append it under `Additional model instructions:` after the active role skill so the JSON schema and vocal range rules remain intact.
