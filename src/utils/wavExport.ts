import { StudioProject } from '../types/studio';
import { beatsToSeconds } from './music';
import { scheduleNoteOnContext } from '../audio/engine';

export function encodeWavBuffer(audioBuffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numChannels }, (_, i) => audioBuffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

export async function renderProjectToWav(
  project: StudioProject,
  decodedAudioBuffers: Map<string, AudioBuffer>,
  sampleRate = 44100
): Promise<Blob> {
  const beatsPerBar = project.timeSignature[0] || 4;
  const totalBeats = project.totalBars * beatsPerBar;
  const totalSeconds = Math.max(2, beatsToSeconds(totalBeats, project.bpm) + 1.8);
  const length = Math.ceil(totalSeconds * sampleRate);

  const offline = new OfflineAudioContext(2, length, sampleRate);
  const master = offline.createGain();
  master.gain.value = project.masterVolume * 0.82;

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.1;

  master.connect(limiter);
  limiter.connect(offline.destination);

  // Create shared noise buffer for vocal breath/consonants and drums
  const noiseBuffer = offline.createBuffer(1, sampleRate * 2, sampleRate);
  const nData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < nData.length; i++) nData[i] = Math.random() * 2 - 1;

  const anySolo = project.tracks.some((t) => t.solo);

  for (const track of project.tracks) {
    if (track.muted || (anySolo && !track.solo)) continue;

    const eqLow = offline.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 220;
    eqLow.gain.value = track.fx.eqLow;

    const eqMid = offline.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1200;
    eqMid.Q.value = 1.1;
    eqMid.gain.value = track.fx.eqMid;

    const eqHigh = offline.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 4200;
    eqHigh.gain.value = track.fx.eqHigh;

    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -6 - track.fx.compressor * 24;
    comp.ratio.value = 1 + track.fx.compressor * 6;

    const panner = offline.createStereoPanner();
    panner.pan.value = track.pan;

    const gain = offline.createGain();
    gain.gain.value = track.volume * 0.72;

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(comp);
    comp.connect(panner);
    panner.connect(gain);
    gain.connect(master);

    for (const clip of track.clips) {
      if (track.kind === 'audio' && clip.audioId) {
        const buf = decodedAudioBuffers.get(clip.audioId);
        if (buf) {
          const src = offline.createBufferSource();
          src.buffer = buf;
          src.connect(eqLow);
          src.start(beatsToSeconds(clip.startBeat, project.bpm));
        }
        continue;
      }

      for (const note of clip.notes) {
        const startSec = beatsToSeconds(clip.startBeat + note.startBeat, project.bpm);
        const durSec = Math.max(0.06, beatsToSeconds(note.durationBeats, project.bpm));
        scheduleNoteOnContext(
          offline,
          eqLow,
          noiseBuffer,
          track,
          clip,
          note,
          startSec,
          durSec,
          project.bpm
        );
      }
    }
  }

  const rendered = await offline.startRendering();
  const wavBytes = encodeWavBuffer(rendered);
  return new Blob([wavBytes], { type: 'audio/wav' });
}
