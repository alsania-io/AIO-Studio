# Makefile Reference — AIO Studio

Run common tasks from the repository root with `make <target>`:

| Command | Action |
| --- | --- |
| `make install` | Install npm dependencies |
| `make dev` | Start development server on `http://localhost:3000` |
| `make build` | Build production Vite bundle and Express server |
| `make start` | Launch production server with PipeWire low-latency hint |
| `make test` | Run automated unit tests (`tests/studio.test.ts`) |
| `make lint` | Type-check TypeScript (`tsc --noEmit`) |
| `make linux-desktop` | Install XDG `.desktop` launcher and icon into `~/.local/share/` |
| `make clean` | Remove build artifacts (`dist/` and `server.js`) |
