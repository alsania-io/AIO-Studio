import { MidiNote } from '../types/studio';
import { frequencyToMidi, generateId } from './music';

/**
 * Autocorrelation pitch tracker converting mono PCM samples into editable
 * piano roll MIDI notes (Vocal-to-MIDI workflow).
 */
function detectPitchHz(frame: Float32Array, sampleRate: number): number {
  let rms = 0;
  for (let i = 0; i < frame.length; i++) rms += frame[i] * frame[i];
  rms = Math.sqrt(rms / frame.length);
  if (rms < 0.015) return -1;

  const minLag = Math.floor(sampleRate / 900); // ~A5
  const maxLag = Math.floor(sampleRate / 75);  // ~D2
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= Math.min(maxLag, frame.length - 1); lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < frame.length - lag; i++) {
      corr += frame[i] * frame[i + lag];
      normA += frame[i] * frame[i];
      normB += frame[i + lag] * frame[i + lag];
    }
    const denom = Math.sqrt(normA * normB);
    if (denom > 0) {
      const normalized = corr / denom;
      if (normalized > bestCorr) {
        bestCorr = normalized;
        bestLag = lag;
      }
    }
  }

  if (bestCorr < 0.55 || bestLag <= 0) return -1;
  return sampleRate / bestLag;
}

export function extractNotesFromAudioBuffer(buffer: AudioBuffer, bpm: number): MidiNote[] {
  const data = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const frameSize = 2048;
  const hopSize = 1024;
  const frameDurationSec = hopSize / sampleRate;
  const beatsPerSec = Math.max(20, bpm) / 60;

  interface RawFrame {
    timeSec: number;
    midi: number;
  }
  const frames: RawFrame[] = [];

  for (let start = 0; start + frameSize <= data.length; start += hopSize) {
    const slice = data.subarray(start, start + frameSize);
    const hz = detectPitchHz(slice, sampleRate);
    const midi = hz > 0 ? Math.round(frequencyToMidi(hz)) : -1;
    frames.push({ timeSec: start / sampleRate, midi });
  }

  const notes: MidiNote[] = [];
  let currentPitch = -1;
  let noteStartSec = 0;
  let silenceFrames = 0;

  const commitNote = (endSec: number) => {
    if (currentPitch >= 36 && currentPitch <= 96) {
      const durSec = endSec - noteStartSec;
      if (durSec >= 0.09) {
        const startBeat = Math.round(noteStartSec * beatsPerSec * 4) / 4;
        const durationBeats = Math.max(0.25, Math.round(durSec * beatsPerSec * 4) / 4);
        notes.push({
          id: generateId('v2m'),
          pitch: currentPitch,
          startBeat,
          durationBeats,
          lyric: 'la',
          velocity: 0.78,
          vibratoDepth: 0.2,
        });
      }
    }
    currentPitch = -1;
  };

  for (let i = 0; i < frames.length; i++) {
    const { timeSec, midi } = frames[i];
    if (midi === -1) {
      silenceFrames++;
      if (currentPitch !== -1 && silenceFrames >= 2) {
        commitNote(timeSec);
      }
      continue;
    }
    silenceFrames = 0;
    if (currentPitch === -1) {
      currentPitch = midi;
      noteStartSec = timeSec;
    } else if (Math.abs(midi - currentPitch) >= 1) {
      commitNote(timeSec);
      currentPitch = midi;
      noteStartSec = timeSec;
    }
  }
  if (currentPitch !== -1) {
    commitNote(buffer.duration + frameDurationSec);
  }

  return notes;
}

export function extractWaveformPeaks(buffer: AudioBuffer, buckets = 180): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / buckets));
  const peaks: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const start = i * blockSize;
    let max = 0;
    for (let j = 0; j < blockSize && start + j < data.length; j++) {
      const abs = Math.abs(data[start + j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.min(1, max));
  }
  return peaks;
}
