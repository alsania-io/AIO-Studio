# @alsania-io/aio-studio-mcp

Zero-dependency stdio MCP server for [AIO Studio](https://github.com/alsania-io/AIO-Studio), exposing 21 headless tools over Content-Length framed JSON-RPC.

`vendor/*.js` is esbuild output of the pure studio modules that do not require a browser: music theory, lyric toolkit, MIDI import/export, demo project, and voice profiles.

Not bundled (browser only): IndexedDB `aio-studio-db`, Web Audio rendering, WAV bounce, stem `AudioBuffer` separation, canvas timeline, Web MIDI, and Google Drive.

## Safeguards

- Strict `/api/*` route allowlist (`httpBridge.js`) blocking unknown routes, traversal, control characters, non-HTTP(S) base URLs, and hanging requests (15s timeout).
- Project ID validation with directory confinement inside `AIO_STUDIO_MCP_DATA` and allowlisted mutable fields on `track_update`.
- MIDI import validates `.mid`/`.midi` extension, regular file status, and 5 MB max size; stdio frame buffer is capped at 16 MB.

## Usage

Once published to npm:

```bash
AIO_STUDIO_MCP_DATA=./data AIO_STUDIO_URL=http://127.0.0.1:3000 npx @alsania-io/aio-studio-mcp
```

Or run locally from this package directory:

```bash
make test
AIO_STUDIO_MCP_DATA=./data AIO_STUDIO_URL=http://127.0.0.1:3000 node src/server.js
```

From the parent AIO Studio repository root:

```bash
npm run mcp:test
npm run mcp:vendor
npm run mcp
```

## Publishing to npm

```bash
cd aio-studio-mcp
npm run pack:dry          # verify included files (src/, vendor/, skills/, README.md, LICENSE)
npm publish --access public
```

Regenerate vendor bundles after editing AIO Studio modules: `make vendor` (defaults to the parent repo when `src/utils/music.ts` is present, or override with `AIO_STUDIO_ROOT=/path/to/AIO-Studio make vendor`).

## Skill Packs

- Main MCP skill: [`skills/aio-studio/SKILL.md`](skills/aio-studio/SKILL.md)
- Lyrics & Toolkit role skill: [`skills/aio-studio-lyrics/SKILL.md`](skills/aio-studio-lyrics/SKILL.md)
- Style Prompt role skill: [`skills/aio-studio-style/SKILL.md`](skills/aio-studio-style/SKILL.md)
- Music Generator conditioning skill: [`skills/aio-studio-music/SKILL.md`](skills/aio-studio-music/SKILL.md)
- Compose & Clip AI role skill: [`skills/aio-studio-compose/SKILL.md`](skills/aio-studio-compose/SKILL.md)
