# AIO Studio

A Linux-compatible AI singing and music workstation modeled after [ACE Studio](https://acestudio.ai/), built to run offline as a standalone desktop or mobile PWA or full-stack Node.js application on Ubuntu, Fedora, Arch, Debian, NixOS, and Android (Termux).

## Key Capabilities

- **Arrangement Canvas** — Multi-track timeline with Chord Track, bar ruler, loop region, drag/resize clips, waveform/MIDI previews, Mute/Solo/Unison toggles, and audio file import (`.wav`, `.mp3`, `.ogg`, `.flac`).
- **Piano Roll & Lyrics Editor** — Interactive note editor with syllable display, melisma (`-`) sustain, breath (`BR.`) markers, inline editing, bulk lyric mapping, freehand pitch curves, vibrato sculpting, and vocal parameter automation lanes (Dynamics, Breathiness, Tension, Vibrato, Air).
- **Real-Time Formant Vocal & Instrument Engine** — Web Audio synthesis with vowel/consonant formant filters, VoiceMix dual-voice seed blending, Unison choir spreading, strings, brass, saxophone, electric piano, bass, pad, and drums.
- **25 Official BYOK Providers & Auto-Routing** — Server-verified session vault covering 25 official HTTPS providers (OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral AI, DeepSeek, Together AI, xAI, Cohere, Fireworks AI, Cerebras, SambaNova, DeepInfra, Novita AI, Nebius Token Factory, NVIDIA NIM, Hugging Face, Moonshot AI, Z.ai, Alibaba Cloud Qwen, SiliconFlow, Venice AI, Hyperbolic, and MiniMax) with provider search, All/Connected filters, connected-first sorting, output-modality role compatibility filtering, and capability-based Auto-Routing via `@alsania-io/ai-router`.
- **Role Skills (Runtime + MCP)** — Editable, resettable role skills in **Settings → Role Skills** for all 4 roles (**Lyrics & Toolkit** including clip syllables and all 6 toolkit modes, **Style Prompt**, **Music Generator** conditioning defaults, and **Compose & Clip AI**). Per-model custom prompt overrides append cleanly after the active role skill.
- **Local Studio Sync & Encrypted Secret Store** — Connect local Ollama, LM Studio / OpenAI-compatible servers, and ACE-Step audio servers, plus store API keys encrypted client-side with AES-256-GCM and export/import SHA-256 verified settings backups.
- **Google Drive & Picker Sync** — Optional client-side Google Sign-In, Drive backup/sync, and Google Picker audio/project selection.
- **Linux Hardware & Interop** — Web MIDI API hardware controller support (ALSA / PipeWire), Vocal-to-MIDI microphone pitch tracking, 16-bit stereo WAV bounce, and Standard MIDI File (`.mid`) round-tripping with Ardour, Bitwig, Reaper, and LMMS.
- **Model Context Protocol (`aio-studio-mcp`)** — Zero-dependency stdio JSON-RPC MCP server exposing 21 headless tools plus 5 skill packs (`aio-studio` + 4 role skills) for agent workflows.
- **Offline Desktop & Mobile Packaging (Zero-Terminal)** — One-click double-clickable Start/Stop launchers (`launchers/` for Linux, macOS, Windows), a tray-friendly Electron desktop app (`electron/`), a native Capacitor Android/iOS wrapper (`mobile/`), installable PWA, XDG `.desktop` launcher (`make linux-desktop`), and lightweight Termux mobile bundle (`make termux-build`).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Configure optional server-side `GEMINI_API_KEY` in `.env`, or connect any of the 25 official providers or local endpoints inside **Settings**.

## Tests, Lint & Build

```bash
npm test          # 55 studio unit tests
npm run mcp:test  # 3 MCP handler & validation tests
npm run lint      # TypeScript check (tsc --noEmit)
npm run build     # Production Vite bundle + Express server.js
npm start         # Run production server
```

## Documentation

- [`MAKEFILE_README.md`](MAKEFILE_README.md) — `make` command shortcuts
- [`electron/README.md`](electron/README.md) — Tray-friendly Electron desktop app & installers
- [`mobile/README.md`](mobile/README.md) — Capacitor native Android & iOS wrapper
- [`DEPLOY.md`](DEPLOY.md) — Firebase Hosting & full-stack Node/Cloud Run deployment
- [`GITHUB_PAGES.md`](GITHUB_PAGES.md) — Static GitHub Pages deployment
- [`TERMUX.md`](TERMUX.md) — Android Termux & `proot-distro` mobile guide
- [`aio-studio-mcp/README.md`](aio-studio-mcp/README.md) — MCP server setup, tools, and role skill packs
