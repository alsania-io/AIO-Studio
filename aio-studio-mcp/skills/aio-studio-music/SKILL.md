---
name: aio-studio-music
description: Audio generation conditioning and synthesis defaults skill for models assigned to the AIO Studio Music Generator role (audio output required).
---

# AIO Studio — Music Generator Role Skill

Required output modality: **audio**.
Runtime source of truth: `DEFAULT_MUSIC_SKILL_CONFIG` and `buildMusicConditioning` in `src/utils/roleSkills.ts`.

## Conditioning Rules

- Collapse excess whitespace and strip surrounding quotes from the caption/prompt before dispatch.
- Append optional user caption guidance when not already present.
- Append project BPM and key hints (e.g. `(104 BPM, A minor)`) when `includeTempoKeyHints` is enabled and not already stated in the caption.
- Trim captions at word boundaries to `maxCaptionChars` (default `360`, clamped `120–1200`).
- Force `lyrics` to `[Instrumental]` whenever instrumental mode is enabled.
- Pass normalized 2-letter lowercase `vocal_language` code and integer clamped `bpm` (`40–240`) and `audio_duration` (`15–240` seconds).

## Synthesis Parameter Precedence

1. Per-model settings (`targetModel.settings`)
2. Role skill defaults (`roleSkills.music`)
3. Built-in defaults: `inferenceSteps: 8`, `guidanceScale: 1.0`, `shift: 3.0`, `seed: -1`
