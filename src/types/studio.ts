export type TrackKind = 'vocal' | 'choir' | 'instrument' | 'drums' | 'audio';

export type InstrumentEngine =
  | 'vocal'
  | 'strings'
  | 'brass'
  | 'sax'
  | 'keys'
  | 'bass'
  | 'pad'
  | 'drums';

export type VoiceGender = 'Soprano' | 'Alto' | 'Tenor' | 'Baritone' | 'Ensemble' | 'Instrument';

export type EditorTool = 'select' | 'pencil' | 'pitch' | 'vibrato' | 'erase';

export type ParameterLane = 'dynamics' | 'breathiness' | 'tension' | 'vibrato' | 'air';

export type SnapDivision = 0 | 0.25 | 0.5 | 1;

export interface FormantSet {
  f1: number;
  f2: number;
  f3: number;
  q1: number;
  q2: number;
  q3: number;
}

export interface VoiceProfile {
  id: string;
  name: string;
  category: 'Vocal' | 'Choir' | 'Instrument';
  engine: InstrumentEngine;
  range: VoiceGender;
  genre: string;
  languages: string[];
  accentColor: string;
  imageUrl?: string;
  description: string;
  /** Formant multiplier relative to neutral adult vocal tract (1.0) */
  formantShift: number;
  /** Base brightness / tilt frequency in Hz */
  brightness: number;
  /** Default vibrato frequency (Hz) */
  vibratoRate: number;
  /** Default vibrato depth (semitones) */
  vibratoDepth: number;
  /** Default breathiness (0..1) */
  breathiness: number;
  /** Default vocal tension (0..1) */
  tension: number;
}

export interface PitchPoint {
  /** Offset in beats relative to clip start */
  beat: number;
  /** Deviation in semitones relative to note pitch (-4..+4) */
  offsetSemitones: number;
}

export interface AutomationPoint {
  /** Offset in beats relative to clip start */
  beat: number;
  /** Normalized 0..1 */
  value: number;
}

export interface MidiNote {
  id: string;
  /** MIDI pitch number (e.g. 60 = C4) */
  pitch: number;
  /** Start beat relative to clip start */
  startBeat: number;
  /** Duration in beats */
  durationBeats: number;
  /** Singable syllable or "-" for melisma sustain */
  lyric: string;
  /** 0..1 velocity / dynamic intensity */
  velocity: number;
  /** 0..1 note-level vibrato intensity */
  vibratoDepth: number;
  /** Breath inhale burst right before note onset */
  breathBefore?: boolean;
  /** Optional freehand pitch deviation curve for this note */
  pitchOffset?: PitchPoint[];
}

export interface ChordBlock {
  id: string;
  symbol: string;
  startBeat: number;
  durationBeats: number;
}

export interface StudioClip {
  id: string;
  trackId: string;
  name: string;
  startBeat: number;
  durationBeats: number;
  color: string;
  notes: MidiNote[];
  parameters: Record<ParameterLane, AutomationPoint[]>;
  /** Freehand pitch curve points relative to clip startBeat */
  pitchCurve: PitchPoint[];
  /** Optional decoded audio buffer id for audio tracks */
  audioId?: string;
  /** Waveform peak summary (0..1) for audio clips */
  waveform?: number[];
  /** Original audio filename */
  audioFileName?: string;
  /** Duration of imported audio in seconds */
  audioDurationSec?: number;
}

export interface TrackFX {
  eqLow: number;       // -12..+12 dB
  eqMid: number;       // -12..+12 dB
  eqHigh: number;      // -12..+12 dB
  compressor: number;  // 0..1
  reverb: number;      // 0..1
  delay: number;       // 0..1
  chorus: number;      // 0..1
}

export interface VoiceMixConfig {
  secondaryVoiceId: string | null;
  /** 0 = 100% primary voice, 1 = 100% secondary voice */
  blend: number;
}

export interface StudioTrack {
  id: string;
  name: string;
  kind: TrackKind;
  voiceId: string;
  voiceMix: VoiceMixConfig;
  language: string;
  color: string;
  volume: number;     // 0..1.2 (1.0 = 0 dB)
  pan: number;        // -1..+1
  muted: boolean;
  solo: boolean;
  /** Choir / Unison multi-voice doubling */
  unison: boolean;
  /** Default expression bias (-0.5..+0.5) */
  breathOffset: number;
  tensionOffset: number;
  fx: TrackFX;
  clips: StudioClip[];
}

export interface StudioProject {
  id: string;
  name: string;
  bpm: number;
  timeSignature: [number, number];
  keySignature: string;
  totalBars: number;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  masterVolume: number;
  chords: ChordBlock[];
  tracks: StudioTrack[];
  updatedAt: string;
}

export interface MidiDeviceSummary {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}
