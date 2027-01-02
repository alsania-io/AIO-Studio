# 001 — AIO Studio agent MCP + skill pack

## Directives
IndexedDB and Web Audio stay in the browser. MCP edits StudioProject JSON and calls the Express allowlist. Pure engines are vendored with esbuild so the server has zero npm dependencies (low-resource, no lock-in).

## Verify
`make test` covers create → track → clip → notes → lyric map → MIDI round trip → theory A4.

## Do not
Reimplement the formant engine. Store API keys in project files. Claim WAV or stem render is headless.
