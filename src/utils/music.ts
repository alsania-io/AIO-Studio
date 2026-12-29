import { AutomationPoint, FormantSet, MidiNote, PitchPoint } from '../types/studio';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const KEY_SIGNATURES = [
  'C major', 'A minor', 'G major', 'E minor', 'D major', 'B minor',
  'F major', 'D minor', 'Bb major', 'G minor', 'Eb major', 'C minor',
  'A major', 'F# minor', 'E major', 'C# minor',
];

export function midiToFrequency(midiPitch: number): number {
  return 440 * Math.pow(2, (midiPitch - 69) / 12);
}

export function frequencyToMidi(hz: number): number {
  if (hz <= 0) return 60;
  return 69 + 12 * Math.log2(hz / 440);
}

export function midiToNoteName(midiPitch: number): string {
  const rounded = Math.round(midiPitch);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${name}${octave}`;
}

export function isBlackKey(midiPitch: number): boolean {
  const semitone = ((midiPitch % 12) + 12) % 12;
  return semitone === 1 || semitone === 3 || semitone === 6 || semitone === 8 || semitone === 10;
}

export function formatBarBeat(beat: number, beatsPerBar = 4): string {
  const safe = Math.max(0, beat);
  const bar = Math.floor(safe / beatsPerBar) + 1;
  const beatInBar = Math.floor(safe % beatsPerBar) + 1;
  const sub = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(bar).padStart(2, '0')}:${String(beatInBar).padStart(2, '0')}.${String(sub).padStart(2, '0')}`;
}

export function beatsToSeconds(beats: number, bpm: number): number {
  return (beats * 60) / Math.max(20, bpm);
}

export function secondsToBeats(seconds: number, bpm: number): number {
  return (seconds * Math.max(20, bpm)) / 60;
}

export function snapBeat(beat: number, division: number): number {
  if (division <= 0) return Math.max(0, Math.round(beat * 100) / 100);
  return Math.max(0, Math.round(beat / division) * division);
}

export function sampleAutomation(points: AutomationPoint[] | undefined, beat: number, fallback = 0.5): number {
  if (!points || points.length === 0) return fallback;
  const sorted = [...points].sort((a, b) => a.beat - b.beat);
  if (beat <= sorted[0].beat) return sorted[0].value;
  if (beat >= sorted[sorted.length - 1].beat) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (beat >= a.beat && beat <= b.beat) {
      const span = b.beat - a.beat || 1;
      const t = (beat - a.beat) / span;
      return a.value + (b.value - a.value) * t;
    }
  }
  return fallback;
}

export function samplePitchCurve(points: PitchPoint[] | undefined, beat: number): number {
  if (!points || points.length === 0) return 0;
  const sorted = [...points].sort((a, b) => a.beat - b.beat);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  // Fade pitch curve outside its drawn range so distant notes remain centered
  if (beat < first.beat - 0.15 || beat > last.beat + 0.15) return 0;
  if (beat <= first.beat) return first.offsetSemitones * Math.max(0, 1 - (first.beat - beat) / 0.15);
  if (beat >= last.beat) return last.offsetSemitones * Math.max(0, 1 - (beat - last.beat) / 0.15);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (beat >= a.beat && beat <= b.beat) {
      if (b.beat - a.beat > 0.75) return 0;
      const t = (beat - a.beat) / Math.max(0.0001, b.beat - a.beat);
      return a.offsetSemitones + (b.offsetSemitones - a.offsetSemitones) * t;
    }
  }
  return 0;
}

/**
 * Formant tables (Hz & Q) approximated from classical acoustic phonetics
 * for real-time vocal singing synthesis.
 */
const VOWEL_FORMANTS: Record<string, FormantSet> = {
  a: { f1: 730, f2: 1180, f3: 2540, q1: 7, q2: 9, q3: 11 },
  ah: { f1: 750, f2: 1150, f3: 2550, q1: 6.5, q2: 8.5, q3: 11 },
  e: { f1: 520, f2: 1840, f3: 2580, q1: 7, q2: 10, q3: 12 },
  eh: { f1: 590, f2: 1720, f3: 2520, q1: 7, q2: 9.5, q3: 11.5 },
  i: { f1: 310, f2: 2290, f3: 3010, q1: 8, q2: 12, q3: 13 },
  o: { f1: 480, f2: 880, f3: 2450, q1: 7.5, q2: 9, q3: 11 },
  oh: { f1: 500, f2: 920, f3: 2480, q1: 7.5, q2: 9, q3: 11 },
  u: { f1: 320, f2: 740, f3: 2300, q1: 8, q2: 9, q3: 11 },
  oo: { f1: 330, f2: 760, f3: 2320, q1: 8, q2: 9, q3: 11 },
  er: { f1: 490, f2: 1350, f3: 1690, q1: 7, q2: 9, q3: 10 },
};

export interface SyllablePhoneme {
  vowel: FormantSet;
  hasFricativeOnset: boolean;
  hasPlosiveOnset: boolean;
  isNasal: boolean;
  isMelisma: boolean;
  vowelKey: string;
}

export function parseSyllableToPhoneme(raw: string, formantShift = 1.0): SyllablePhoneme {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean || clean === '-' || clean === '~') {
    const base = VOWEL_FORMANTS.ah;
    return {
      vowel: shiftFormants(base, formantShift),
      hasFricativeOnset: false,
      hasPlosiveOnset: false,
      isNasal: false,
      isMelisma: clean === '-' || clean === '~',
      vowelKey: 'ah',
    };
  }

  let vowelKey = 'ah';
  if (/(oo|ou|u|ew|oe|moon|through|glow)/.test(clean)) {
    vowelKey = clean.includes('ow') || clean.includes('glow') ? 'oh' : 'oo';
  } else if (/(ee|ea|y$|i|sky|light|night|sil|air)/.test(clean)) {
    if (/(sky|light|night|i|my|wire|time)/.test(clean)) vowelKey = 'ah';
    else if (/(air|ear)/.test(clean)) vowelKey = 'eh';
    else if (/(sil|drift|til|in|it|is)/.test(clean)) vowelKey = 'i';
    else vowelKey = 'i';
  } else if (/(oh|oa|o|hold|morn|cross|echo|cho)/.test(clean)) {
    vowelKey = 'oh';
  } else if (/(ay|ai|ey|a$|stay|eigh)/.test(clean)) {
    vowelKey = 'e';
  } else if (/(eh|et|end|e|mid|ver)/.test(clean)) {
    vowelKey = clean.includes('ver') ? 'er' : 'eh';
  } else if (/(a|ah|ha|la|hand|star)/.test(clean)) {
    vowelKey = 'ah';
  }

  const onset = clean[0] || '';
  const hasFricativeOnset = ['s', 'f', 'h', 'c', 'z', 'w'].includes(onset) || clean.startsWith('th') || clean.startsWith('sh');
  const hasPlosiveOnset = ['t', 'k', 'p', 'd', 'b', 'g'].includes(onset);
  const isNasal = ['m', 'n'].includes(onset);

  return {
    vowel: shiftFormants(VOWEL_FORMANTS[vowelKey] || VOWEL_FORMANTS.ah, formantShift),
    hasFricativeOnset,
    hasPlosiveOnset,
    isNasal,
    isMelisma: false,
    vowelKey,
  };
}

function shiftFormants(set: FormantSet, shift: number): FormantSet {
  const s = Math.min(1.45, Math.max(0.7, shift));
  return {
    f1: set.f1 * s,
    f2: set.f2 * s,
    f3: set.f3 * s,
    q1: set.q1,
    q2: set.q2,
    q3: set.q3,
  };
}

export function splitLyricsToSyllables(text: string): string[] {
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/[,.;:!?"]/g, '')
    .split(/\s+/)
    .flatMap((token) => (token === '-' || token === '~' ? ['-'] : token.split('-')))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function mapLyricsOntoNotes(notes: MidiNote[], lyricText: string): MidiNote[] {
  const syllables = splitLyricsToSyllables(lyricText);
  if (syllables.length === 0) return notes;
  const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  const map = new Map<string, string>();
  sorted.forEach((n, idx) => {
    if (idx < syllables.length) {
      map.set(n.id, syllables[idx]);
    }
  });
  return notes.map((n) => (map.has(n.id) ? { ...n, lyric: map.get(n.id)! } : n));
}

const ROOT_OFFSETS: Record<string, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

export function chordSymbolToMidi(symbol: string, baseOctave = 3): number[] {
  const match = symbol.trim().match(/^([A-Ga-g])([#b]?)(.*)$/);
  if (!match) return [60, 64, 67];
  const rootLetter = match[1].toUpperCase();
  const accidental = match[2];
  const quality = match[3].toLowerCase();

  let root = ROOT_OFFSETS[rootLetter] ?? 0;
  if (accidental === '#') root += 1;
  if (accidental === 'b') root -= 1;
  root = (root + 12) % 12;

  const base = (baseOctave + 1) * 12 + root;
  const intervals = [0];

  if (quality.includes('dim')) {
    intervals.push(3, 6);
  } else if (quality.includes('aug')) {
    intervals.push(4, 8);
  } else if (quality.includes('sus2')) {
    intervals.push(2, 7);
  } else if (quality.includes('sus4')) {
    intervals.push(5, 7);
  } else if (quality.startsWith('m') && !quality.startsWith('maj')) {
    intervals.push(3, 7);
  } else {
    intervals.push(4, 7);
  }

  if (quality.includes('maj7')) intervals.push(11);
  else if (quality.includes('maj9')) intervals.push(11, 14);
  else if (quality.includes('m9')) intervals.push(10, 14);
  else if (quality.includes('9')) intervals.push(10, 14);
  else if (quality.includes('7')) intervals.push(10);

  return intervals.map((semi) => base + semi);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
}
