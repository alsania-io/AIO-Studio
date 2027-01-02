---
name: aio-studio
description: Operate AIO Studio (alsania-io/AIO-Studio) through the aio-studio MCP. Use for songs, tracks, clips, notes, lyrics, rhyme, voices, MIDI, or the studio HTTP API (compose, lyrics, studio-sync, BYOK, AI router). Do not use for pixel UI work or Web Audio rendering.
---

# AIO Studio agent

Server: `node src/server.js` in `aio-studio-mcp` (Content-Length framed JSON-RPC, no npm install).

Env:

- `AIO_STUDIO_MCP_DATA` — project JSON + `.mid` files (default `./data`)
- `AIO_STUDIO_URL` — running Studio Express, default `http://127.0.0.1:3000`
- `AIO_STUDIO_ROOT` — only for `make vendor`

## Order

1. `studio_capabilities`
2. `project_list` or `project_create` (`mode: demo` loads Midnight Meridian with a new id)
3. `voices_list` before `voiceId`
4. `track_add` → `clip_add` → `notes_upsert` → `lyrics_map`
5. Offline first: `lyrics_analyze`, `lyrics_rhyme`, `lyrics_wordplay`, `theory`
6. `midi_export` / `midi_import_notes` for DAW interchange
7. `studio_api` only when the user has the server running. Never invent `GEMINI_API_KEY` or BYOK tokens. `bearer` is a session id the user gave you, not an API key you guessed.

## studio_api

| Method | Path |
|---|---|
| GET | `/api/health`, `/api/ai-router/status` |
| POST | `/api/compose` body `{prompt, keySignature, bpm, bars, voiceStyle}` |
| POST | `/api/lyrics` body `{theme, syllableCount, language}` |
| POST | `/api/studio-sync/text` mode `lyrics` \| `style` \| `toolkit` |
| * | `/api/byok/*` (`status`, `connect`, `refresh`, `disconnect`) |

Compose returns notes in MIDI 53–79. Write them with `notes_upsert`.

## Do not pretend

IndexedDB, formant playback, WAV bounce, stem buffers, and the canvas are browser-only. Move songs with `project_json` / `project_import`. Audio blob bytes are not in this workspace.

## Role Skills

When acting as (or prompting) a model assigned to a studio role, apply the matching role skill:

- **Lyrics & Toolkit** (text out): [`../aio-studio-lyrics/SKILL.md`](../aio-studio-lyrics/SKILL.md)
- **Style Prompt Writer** (text out): [`../aio-studio-style/SKILL.md`](../aio-studio-style/SKILL.md)
- **Music Generator** (audio out): [`../aio-studio-music/SKILL.md`](../aio-studio-music/SKILL.md)
- **Compose & Clip Editor AI** (text out): [`../aio-studio-compose/SKILL.md`](../aio-studio-compose/SKILL.md)

Details: [references/tool-map.md](references/tool-map.md).
