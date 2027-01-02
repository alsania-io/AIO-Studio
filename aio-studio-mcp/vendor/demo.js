// src/data/demoProject.ts
var DEFAULT_FX = {
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  compressor: 0.25,
  reverb: 0.24,
  delay: 0.1,
  chorus: 0.15
};
function createFlatParameters(durationBeats, overrides) {
  const defaults = {
    dynamics: overrides?.dynamics ?? 0.72,
    breathiness: overrides?.breathiness ?? 0.26,
    tension: overrides?.tension ?? 0.45,
    vibrato: overrides?.vibrato ?? 0.36,
    air: overrides?.air ?? 0.48
  };
  return {
    dynamics: [
      { beat: 0, value: defaults.dynamics },
      { beat: durationBeats, value: defaults.dynamics }
    ],
    breathiness: [
      { beat: 0, value: defaults.breathiness },
      { beat: durationBeats, value: defaults.breathiness }
    ],
    tension: [
      { beat: 0, value: defaults.tension },
      { beat: durationBeats, value: defaults.tension }
    ],
    vibrato: [
      { beat: 0, value: defaults.vibrato },
      { beat: durationBeats, value: defaults.vibrato }
    ],
    air: [
      { beat: 0, value: defaults.air },
      { beat: durationBeats, value: defaults.air }
    ]
  };
}
function createDemoProject() {
  return {
    id: "midnight-meridian",
    name: "Midnight Meridian",
    bpm: 104,
    timeSignature: [4, 4],
    keySignature: "A minor",
    totalBars: 8,
    loopEnabled: true,
    loopStartBeat: 0,
    loopEndBeat: 32,
    masterVolume: 0.85,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    chords: [
      { id: "ch-1", symbol: "Am9", startBeat: 0, durationBeats: 4 },
      { id: "ch-2", symbol: "Fmaj7", startBeat: 4, durationBeats: 4 },
      { id: "ch-3", symbol: "C", startBeat: 8, durationBeats: 4 },
      { id: "ch-4", symbol: "G", startBeat: 12, durationBeats: 4 },
      { id: "ch-5", symbol: "Am9", startBeat: 16, durationBeats: 4 },
      { id: "ch-6", symbol: "Fmaj7", startBeat: 20, durationBeats: 4 },
      { id: "ch-7", symbol: "Dm7", startBeat: 24, durationBeats: 4 },
      { id: "ch-8", symbol: "Em7", startBeat: 28, durationBeats: 4 }
    ],
    tracks: [
      {
        id: "trk-lead",
        name: "Lead Vocal",
        kind: "vocal",
        voiceId: "elena-soprano",
        voiceMix: { secondaryVoiceId: "mei-velvet", blend: 0.18 },
        language: "English",
        color: "#10B981",
        volume: 0.92,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0.05,
        tensionOffset: 0,
        fx: {
          eqLow: -1.5,
          eqMid: 1.5,
          eqHigh: 2.5,
          compressor: 0.45,
          reverb: 0.34,
          delay: 0.22,
          chorus: 0.12
        },
        clips: [
          {
            id: "clip-lead-1",
            trackId: "trk-lead",
            name: "Verse Phrase",
            startBeat: 0,
            durationBeats: 32,
            color: "#10B981",
            pitchCurve: [
              { beat: 0.5, offsetSemitones: -0.35 },
              { beat: 0.9, offsetSemitones: 0 },
              { beat: 4.5, offsetSemitones: -0.25 },
              { beat: 5, offsetSemitones: 0 },
              { beat: 12.2, offsetSemitones: 0.18 },
              { beat: 12.8, offsetSemitones: 0 },
              { beat: 20.5, offsetSemitones: -0.3 },
              { beat: 21.1, offsetSemitones: 0 },
              { beat: 29, offsetSemitones: 0.2 },
              { beat: 30.2, offsetSemitones: 0 }
            ],
            parameters: {
              dynamics: [
                { beat: 0, value: 0.58 },
                { beat: 4, value: 0.72 },
                { beat: 8, value: 0.8 },
                { beat: 12, value: 0.7 },
                { beat: 16, value: 0.68 },
                { beat: 20, value: 0.86 },
                { beat: 24, value: 0.9 },
                { beat: 28, value: 0.74 },
                { beat: 32, value: 0.52 }
              ],
              breathiness: [
                { beat: 0, value: 0.42 },
                { beat: 6, value: 0.28 },
                { beat: 12, value: 0.32 },
                { beat: 20, value: 0.2 },
                { beat: 28, value: 0.38 },
                { beat: 32, value: 0.52 }
              ],
              tension: [
                { beat: 0, value: 0.36 },
                { beat: 8, value: 0.52 },
                { beat: 16, value: 0.46 },
                { beat: 24, value: 0.68 },
                { beat: 32, value: 0.32 }
              ],
              vibrato: [
                { beat: 0, value: 0.2 },
                { beat: 6, value: 0.45 },
                { beat: 14, value: 0.6 },
                { beat: 22, value: 0.55 },
                { beat: 30, value: 0.72 },
                { beat: 32, value: 0.4 }
              ],
              air: [
                { beat: 0, value: 0.54 },
                { beat: 16, value: 0.62 },
                { beat: 24, value: 0.7 },
                { beat: 32, value: 0.5 }
              ]
            },
            notes: [
              // Bar 1-2: "Sil-ver lights a-cross the wire"
              { id: "n-1", pitch: 69, startBeat: 0.5, durationBeats: 0.75, lyric: "Sil", velocity: 0.72, vibratoDepth: 0.15, breathBefore: true },
              { id: "n-2", pitch: 72, startBeat: 1.25, durationBeats: 0.75, lyric: "ver", velocity: 0.68, vibratoDepth: 0.12 },
              { id: "n-3", pitch: 71, startBeat: 2, durationBeats: 1, lyric: "lights", velocity: 0.82, vibratoDepth: 0.35 },
              { id: "n-4", pitch: 69, startBeat: 3, durationBeats: 0.5, lyric: "a", velocity: 0.62, vibratoDepth: 0.1 },
              { id: "n-5", pitch: 67, startBeat: 3.5, durationBeats: 0.5, lyric: "cross", velocity: 0.7, vibratoDepth: 0.15 },
              { id: "n-6", pitch: 64, startBeat: 4.5, durationBeats: 0.5, lyric: "the", velocity: 0.64, vibratoDepth: 0.1, breathBefore: true },
              { id: "n-7", pitch: 69, startBeat: 5, durationBeats: 1.5, lyric: "sky", velocity: 0.84, vibratoDepth: 0.55 },
              { id: "n-8", pitch: 67, startBeat: 6.5, durationBeats: 1, lyric: "-", velocity: 0.66, vibratoDepth: 0.4 },
              // Bar 3-4: "Hold the qui-et in our hands"
              { id: "n-9", pitch: 67, startBeat: 8.5, durationBeats: 0.75, lyric: "Hold", velocity: 0.8, vibratoDepth: 0.2, breathBefore: true },
              { id: "n-10", pitch: 72, startBeat: 9.25, durationBeats: 0.5, lyric: "the", velocity: 0.68, vibratoDepth: 0.1 },
              { id: "n-11", pitch: 74, startBeat: 9.75, durationBeats: 0.75, lyric: "qui", velocity: 0.88, vibratoDepth: 0.28 },
              { id: "n-12", pitch: 72, startBeat: 10.5, durationBeats: 0.75, lyric: "et", velocity: 0.74, vibratoDepth: 0.22 },
              { id: "n-13", pitch: 71, startBeat: 12.25, durationBeats: 0.75, lyric: "in", velocity: 0.7, vibratoDepth: 0.15, breathBefore: true },
              { id: "n-14", pitch: 67, startBeat: 13, durationBeats: 0.75, lyric: "our", velocity: 0.76, vibratoDepth: 0.2 },
              { id: "n-15", pitch: 69, startBeat: 13.75, durationBeats: 1.75, lyric: "hands", velocity: 0.82, vibratoDepth: 0.58 },
              // Bar 5-6: "Echoes drift through mid-night air"
              { id: "n-16", pitch: 69, startBeat: 16.5, durationBeats: 0.5, lyric: "E", velocity: 0.76, vibratoDepth: 0.12, breathBefore: true },
              { id: "n-17", pitch: 72, startBeat: 17, durationBeats: 0.75, lyric: "choes", velocity: 0.8, vibratoDepth: 0.2 },
              { id: "n-18", pitch: 76, startBeat: 17.75, durationBeats: 1.25, lyric: "drift", velocity: 0.9, vibratoDepth: 0.42 },
              { id: "n-19", pitch: 74, startBeat: 19, durationBeats: 0.75, lyric: "through", velocity: 0.72, vibratoDepth: 0.2 },
              { id: "n-20", pitch: 72, startBeat: 20.5, durationBeats: 0.75, lyric: "mid", velocity: 0.84, vibratoDepth: 0.22, breathBefore: true },
              { id: "n-21", pitch: 71, startBeat: 21.25, durationBeats: 0.75, lyric: "night", velocity: 0.82, vibratoDepth: 0.28 },
              { id: "n-22", pitch: 69, startBeat: 22, durationBeats: 1.5, lyric: "air", velocity: 0.86, vibratoDepth: 0.52 },
              // Bar 7-8: "Stay un-til the morn-ing glows"
              { id: "n-23", pitch: 74, startBeat: 24.5, durationBeats: 1, lyric: "Stay", velocity: 0.92, vibratoDepth: 0.35, breathBefore: true },
              { id: "n-24", pitch: 72, startBeat: 25.5, durationBeats: 0.5, lyric: "un", velocity: 0.72, vibratoDepth: 0.12 },
              { id: "n-25", pitch: 71, startBeat: 26, durationBeats: 0.75, lyric: "til", velocity: 0.78, vibratoDepth: 0.2 },
              { id: "n-26", pitch: 69, startBeat: 26.75, durationBeats: 1, lyric: "the", velocity: 0.7, vibratoDepth: 0.15 },
              { id: "n-27", pitch: 71, startBeat: 28.25, durationBeats: 0.75, lyric: "morn", velocity: 0.82, vibratoDepth: 0.24, breathBefore: true },
              { id: "n-28", pitch: 67, startBeat: 29, durationBeats: 0.75, lyric: "ing", velocity: 0.74, vibratoDepth: 0.2 },
              { id: "n-29", pitch: 64, startBeat: 29.75, durationBeats: 1.75, lyric: "glows", velocity: 0.76, vibratoDepth: 0.62 }
            ].map((n) => ({
              id: n.id,
              pitch: n.pitch,
              startBeat: n.startBeat,
              durationBeats: n.durationBeats,
              lyric: n.lyric,
              velocity: n.velocity,
              vibratoDepth: n.vibratoDepth,
              breathBefore: n.breathBefore
            }))
          }
        ]
      },
      {
        id: "trk-choir",
        name: "Solstice Choir",
        kind: "choir",
        voiceId: "solstice-choir",
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: "English",
        color: "#8B5CF6",
        volume: 0.54,
        pan: -0.1,
        muted: false,
        solo: false,
        unison: true,
        breathOffset: 0.1,
        tensionOffset: -0.1,
        fx: {
          eqLow: -2,
          eqMid: 0,
          eqHigh: 1.5,
          compressor: 0.3,
          reverb: 0.58,
          delay: 0.16,
          chorus: 0.45
        },
        clips: [
          {
            id: "clip-choir-1",
            trackId: "trk-choir",
            name: "Harmony Oohs",
            startBeat: 0,
            durationBeats: 32,
            color: "#8B5CF6",
            pitchCurve: [],
            parameters: createFlatParameters(32, { dynamics: 0.58, breathiness: 0.45, vibrato: 0.3 }),
            notes: [
              { id: "cn-1", pitch: 60, startBeat: 0, durationBeats: 4, lyric: "ah", velocity: 0.58, vibratoDepth: 0.25 },
              { id: "cn-2", pitch: 64, startBeat: 0, durationBeats: 4, lyric: "ah", velocity: 0.54, vibratoDepth: 0.2 },
              { id: "cn-3", pitch: 60, startBeat: 4, durationBeats: 4, lyric: "oh", velocity: 0.62, vibratoDepth: 0.25 },
              { id: "cn-4", pitch: 65, startBeat: 4, durationBeats: 4, lyric: "oh", velocity: 0.56, vibratoDepth: 0.22 },
              { id: "cn-5", pitch: 60, startBeat: 8, durationBeats: 4, lyric: "oo", velocity: 0.64, vibratoDepth: 0.28 },
              { id: "cn-6", pitch: 64, startBeat: 8, durationBeats: 4, lyric: "oo", velocity: 0.58, vibratoDepth: 0.22 },
              { id: "cn-7", pitch: 59, startBeat: 12, durationBeats: 4, lyric: "ah", velocity: 0.6, vibratoDepth: 0.26 },
              { id: "cn-8", pitch: 62, startBeat: 12, durationBeats: 4, lyric: "ah", velocity: 0.56, vibratoDepth: 0.22 },
              { id: "cn-9", pitch: 60, startBeat: 16, durationBeats: 4, lyric: "ah", velocity: 0.66, vibratoDepth: 0.28 },
              { id: "cn-10", pitch: 64, startBeat: 16, durationBeats: 4, lyric: "ah", velocity: 0.6, vibratoDepth: 0.25 },
              { id: "cn-11", pitch: 60, startBeat: 20, durationBeats: 4, lyric: "oh", velocity: 0.7, vibratoDepth: 0.3 },
              { id: "cn-12", pitch: 65, startBeat: 20, durationBeats: 4, lyric: "oh", velocity: 0.64, vibratoDepth: 0.26 },
              { id: "cn-13", pitch: 62, startBeat: 24, durationBeats: 4, lyric: "oo", velocity: 0.72, vibratoDepth: 0.32 },
              { id: "cn-14", pitch: 65, startBeat: 24, durationBeats: 4, lyric: "oo", velocity: 0.64, vibratoDepth: 0.26 },
              { id: "cn-15", pitch: 59, startBeat: 28, durationBeats: 4, lyric: "ah", velocity: 0.6, vibratoDepth: 0.3 },
              { id: "cn-16", pitch: 64, startBeat: 28, durationBeats: 4, lyric: "ah", velocity: 0.56, vibratoDepth: 0.25 }
            ]
          }
        ]
      },
      {
        id: "trk-strings",
        name: "Chorus Strings",
        kind: "instrument",
        voiceId: "chorus-strings",
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: "MIDI",
        color: "#38BDF8",
        volume: 0.44,
        pan: 0.22,
        muted: false,
        solo: false,
        unison: true,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.48, chorus: 0.28 },
        clips: [
          {
            id: "clip-str-1",
            trackId: "trk-strings",
            name: "String Swells",
            startBeat: 0,
            durationBeats: 32,
            color: "#38BDF8",
            pitchCurve: [],
            parameters: createFlatParameters(32, { dynamics: 0.65 }),
            notes: [
              { id: "sn-1", pitch: 57, startBeat: 0, durationBeats: 4, lyric: "", velocity: 0.62, vibratoDepth: 0.15 },
              { id: "sn-2", pitch: 64, startBeat: 0, durationBeats: 4, lyric: "", velocity: 0.56, vibratoDepth: 0.15 },
              { id: "sn-3", pitch: 53, startBeat: 4, durationBeats: 4, lyric: "", velocity: 0.64, vibratoDepth: 0.15 },
              { id: "sn-4", pitch: 60, startBeat: 4, durationBeats: 4, lyric: "", velocity: 0.58, vibratoDepth: 0.15 },
              { id: "sn-5", pitch: 55, startBeat: 8, durationBeats: 4, lyric: "", velocity: 0.66, vibratoDepth: 0.15 },
              { id: "sn-6", pitch: 64, startBeat: 8, durationBeats: 4, lyric: "", velocity: 0.58, vibratoDepth: 0.15 },
              { id: "sn-7", pitch: 55, startBeat: 12, durationBeats: 4, lyric: "", velocity: 0.64, vibratoDepth: 0.15 },
              { id: "sn-8", pitch: 62, startBeat: 12, durationBeats: 4, lyric: "", velocity: 0.58, vibratoDepth: 0.15 },
              { id: "sn-9", pitch: 57, startBeat: 16, durationBeats: 4, lyric: "", velocity: 0.68, vibratoDepth: 0.18 },
              { id: "sn-10", pitch: 67, startBeat: 16, durationBeats: 4, lyric: "", velocity: 0.58, vibratoDepth: 0.18 },
              { id: "sn-11", pitch: 53, startBeat: 20, durationBeats: 4, lyric: "", velocity: 0.7, vibratoDepth: 0.18 },
              { id: "sn-12", pitch: 64, startBeat: 20, durationBeats: 4, lyric: "", velocity: 0.6, vibratoDepth: 0.18 },
              { id: "sn-13", pitch: 50, startBeat: 24, durationBeats: 4, lyric: "", velocity: 0.7, vibratoDepth: 0.2 },
              { id: "sn-14", pitch: 65, startBeat: 24, durationBeats: 4, lyric: "", velocity: 0.62, vibratoDepth: 0.2 },
              { id: "sn-15", pitch: 52, startBeat: 28, durationBeats: 4, lyric: "", velocity: 0.62, vibratoDepth: 0.18 },
              { id: "sn-16", pitch: 62, startBeat: 28, durationBeats: 4, lyric: "", velocity: 0.56, vibratoDepth: 0.18 }
            ]
          }
        ]
      },
      {
        id: "trk-keys",
        name: "Electric Piano",
        kind: "instrument",
        voiceId: "warm-keys",
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: "MIDI",
        color: "#F59E0B",
        volume: 0.56,
        pan: -0.22,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.26, delay: 0.18, chorus: 0.22 },
        clips: [
          {
            id: "clip-keys-1",
            trackId: "trk-keys",
            name: "Chord Voicings",
            startBeat: 0,
            durationBeats: 32,
            color: "#F59E0B",
            pitchCurve: [],
            parameters: createFlatParameters(32, { dynamics: 0.66 }),
            notes: [
              [57, 60, 64, 67, 71],
              // Am9-ish
              [53, 57, 60, 64],
              // Fmaj7
              [55, 60, 64, 67],
              // C
              [55, 59, 62, 67],
              // G
              [57, 60, 64, 67, 71],
              // Am9
              [53, 57, 60, 64],
              // Fmaj7
              [50, 57, 60, 65],
              // Dm7
              [52, 55, 59, 62]
              // Em7
            ].flatMap((chord, barIdx) => {
              const base = barIdx * 4;
              return [0, 1.5, 2.5].flatMap(
                (offset, hitIdx) => chord.map((pitch, noteIdx) => ({
                  id: `kn-${barIdx}-${hitIdx}-${noteIdx}`,
                  pitch,
                  startBeat: base + offset,
                  durationBeats: hitIdx === 2 ? 1.2 : 1,
                  lyric: "",
                  velocity: hitIdx === 0 ? 0.68 : 0.46,
                  vibratoDepth: 0
                }))
              );
            })
          }
        ]
      },
      {
        id: "trk-bass",
        name: "Deep Bass",
        kind: "instrument",
        voiceId: "sub-bass",
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: "MIDI",
        color: "#6366F1",
        volume: 0.68,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, eqLow: 2, reverb: 0.04, delay: 0, chorus: 0, compressor: 0.5 },
        clips: [
          {
            id: "clip-bass-1",
            trackId: "trk-bass",
            name: "Bassline",
            startBeat: 0,
            durationBeats: 32,
            color: "#6366F1",
            pitchCurve: [],
            parameters: createFlatParameters(32, { dynamics: 0.78 }),
            notes: [45, 41, 48, 43, 45, 41, 38, 40].flatMap((root, barIdx) => {
              const b = barIdx * 4;
              return [
                { id: `bn-${barIdx}-1`, pitch: root, startBeat: b, durationBeats: 1.5, lyric: "", velocity: 0.85, vibratoDepth: 0 },
                { id: `bn-${barIdx}-2`, pitch: root, startBeat: b + 1.5, durationBeats: 0.75, lyric: "", velocity: 0.62, vibratoDepth: 0 },
                { id: `bn-${barIdx}-3`, pitch: root + 7, startBeat: b + 2.5, durationBeats: 0.5, lyric: "", velocity: 0.66, vibratoDepth: 0 },
                { id: `bn-${barIdx}-4`, pitch: root, startBeat: b + 3, durationBeats: 0.75, lyric: "", velocity: 0.72, vibratoDepth: 0 }
              ];
            })
          }
        ]
      },
      {
        id: "trk-drums",
        name: "Studio Drums",
        kind: "drums",
        voiceId: "studio-drums",
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: "MIDI",
        color: "#94A3B8",
        volume: 0.62,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.14, delay: 0, chorus: 0, compressor: 0.4 },
        clips: [
          {
            id: "clip-drm-1",
            trackId: "trk-drums",
            name: "Groove Pattern",
            startBeat: 0,
            durationBeats: 32,
            color: "#94A3B8",
            pitchCurve: [],
            parameters: createFlatParameters(32, { dynamics: 0.75 }),
            notes: Array.from({ length: 8 }).flatMap((_, barIdx) => {
              const b = barIdx * 4;
              return [
                // Kick = 36, Snare = 38, Closed Hat = 42, Open Hat = 46
                { id: `dk-${barIdx}-0`, pitch: 36, startBeat: b, durationBeats: 0.25, lyric: "K", velocity: 0.9, vibratoDepth: 0 },
                { id: `dk-${barIdx}-1`, pitch: 36, startBeat: b + 2, durationBeats: 0.25, lyric: "K", velocity: 0.8, vibratoDepth: 0 },
                { id: `dk-${barIdx}-2`, pitch: 36, startBeat: b + 2.75, durationBeats: 0.25, lyric: "K", velocity: 0.62, vibratoDepth: 0 },
                { id: `ds-${barIdx}-0`, pitch: 38, startBeat: b + 1, durationBeats: 0.25, lyric: "S", velocity: 0.78, vibratoDepth: 0 },
                { id: `ds-${barIdx}-1`, pitch: 38, startBeat: b + 3, durationBeats: 0.25, lyric: "S", velocity: 0.84, vibratoDepth: 0 },
                ...Array.from({ length: 8 }).map((__, eighth) => ({
                  id: `dh-${barIdx}-${eighth}`,
                  pitch: eighth === 7 ? 46 : 42,
                  startBeat: b + eighth * 0.5,
                  durationBeats: 0.25,
                  lyric: "H",
                  velocity: eighth % 2 === 0 ? 0.48 : 0.28,
                  vibratoDepth: 0
                }))
              ];
            })
          }
        ]
      }
    ]
  };
}
export {
  DEFAULT_FX,
  createDemoProject,
  createFlatParameters
};
