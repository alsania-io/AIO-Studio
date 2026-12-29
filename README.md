# AIO Studio

A Linux-compatible AI singing and music workstation modeled after [ACE Studio](https://acestudio.ai/), built to run offline as a standalone desktop PWA or local Node.js application on Ubuntu, Fedora, Arch, Debian, and NixOS.

## Key Capabilities

- **Arrangement Canvas** — Multi-track timeline with Chord Track, bar ruler, loop region, drag/resize clips, waveform/MIDI previews, Mute/Solo/Unison toggles, and audio file import (`.wav`, `.mp3`, `.ogg`, `.flac`).
- **Piano Roll & Lyrics Editor** — Interactive note editor with syllable display, melisma (`-`) sustain, breath (`BR.`) markers, inline editing, bulk lyric mapping, freehand pitch curves, vibrato sculpting, and vocal parameter automation lanes (Dynamics, Breathiness, Tension, Vibrato, Air).
- **Real-Time Formant Vocal & Instrument Engine** — Web Audio synthesis with vowel/consonant formant filters, VoiceMix dual-voice seed blending, Unison choir spreading, strings, brass, saxophone, electric piano, bass, pad, and drums.
- **Linux Hardware & Interop** — Web MIDI API hardware controller support (ALSA / PipeWire), Vocal-to-MIDI microphone pitch tracking, 16-bit stereo WAV bounce, and Standard MIDI File (`.mid`) round-tripping with Ardour, Bitwig, Reaper, and LMMS.
- **AI Melody & Lyric Composer** — Optional server-side Gemini composer route (`/api/compose` and `/api/lyrics`) when `GEMINI_API_KEY` is configured.
- **Offline Desktop Install** — Installable PWA + included XDG `.desktop` launcher installer (`make linux-desktop`).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Click **Linux Desktop** in the top bar to install the standalone desktop app or download a `.desktop` launcher.

## Tests & Production Build

```bash
npm test
npm run lint
npm run build
npm start
```

See `MAKEFILE_README.md` for `make` command shortcuts.
