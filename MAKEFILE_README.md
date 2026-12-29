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
| `make termux-setup` | Check/install Node.js 18+ for Termux or `proot-distro` |
| `make termux-build` | Build standalone `dist-termux/` bundle (no `node_modules` needed) |
| `make termux-start` | Start lightweight local server on `http://127.0.0.1:3000` |
| `make termux-stop` | Stop background Termux server and release wake-lock |
| `make termux-widget` | Install Android Termux:Widget home-screen shortcuts |
| `make clean` | Remove build artifacts (`dist/`, `dist-termux/`, and `server.js`) |

