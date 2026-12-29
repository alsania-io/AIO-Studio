import { MidiNote, StudioClip, StudioProject, StudioTrack } from '../types/studio';
import { blendVoiceProfiles, getVoiceById } from '../data/voices';
import {
  beatsToSeconds,
  midiToFrequency,
  parseSyllableToPhoneme,
  sampleAutomation,
  samplePitchCurve,
} from '../utils/music';

function createImpulseResponse(ctx: BaseAudioContext, duration = 2.0, decay = 2.4): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

/**
 * Shared real-time + offline note scheduler.
 * Renders expressive formant singing voices (vowels, consonants, breath noise,
 * tension harmonic tilt, vibrato, pitch curve, unison doubling) and studio instruments.
 */
export function scheduleNoteOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  track: StudioTrack,
  clip: StudioClip,
  note: MidiNote,
  startSec: number,
  durSec: number,
  bpm: number
): void {
  const primary = getVoiceById(track.voiceId);
  const voice = blendVoiceProfiles(primary, track.voiceMix.secondaryVoiceId, track.voiceMix.blend);

  const midBeat = note.startBeat + note.durationBeats * 0.5;
  const dyn = Math.max(0.15, Math.min(1, sampleAutomation(clip.parameters?.dynamics, midBeat, 0.72) * (0.55 + note.velocity * 0.55)));
  const breathAmt = Math.max(0, Math.min(1, sampleAutomation(clip.parameters?.breathiness, midBeat, voice.breathiness) + track.breathOffset));
  const tensionAmt = Math.max(0.05, Math.min(1, sampleAutomation(clip.parameters?.tension, midBeat, voice.tension) + track.tensionOffset));
  const vibParam = Math.max(0, Math.min(1, sampleAutomation(clip.parameters?.vibrato, midBeat, 0.4)));
  const airAmt = Math.max(0, Math.min(1, sampleAutomation(clip.parameters?.air, midBeat, 0.5)));

  const baseFreq = midiToFrequency(note.pitch);

  // Drums engine
  if (voice.engine === 'drums') {
    scheduleDrumHit(ctx, destination, noiseBuffer, note.pitch, startSec, dyn);
    return;
  }

  // Expressive Vocal / Choir Formant Synthesizer
  if (voice.engine === 'vocal') {
    const phoneme = parseSyllableToPhoneme(note.lyric, voice.formantShift);
    const voiceCopies = track.unison || track.kind === 'choir' ? [-11, 0, 11] : [0];
    const perVoiceGain = (0.36 * dyn) / voiceCopies.length;

    // Breath inhale marker right before note onset
    if (note.breathBefore && startSec > 0.04) {
      const brSrc = ctx.createBufferSource();
      brSrc.buffer = noiseBuffer;
      const brFilter = ctx.createBiquadFilter();
      brFilter.type = 'bandpass';
      brFilter.frequency.value = 1850 * voice.formantShift;
      brFilter.Q.value = 1.6;
      const brGain = ctx.createGain();
      const brStart = Math.max(0, startSec - 0.14);
      brGain.gain.setValueAtTime(0.0001, brStart);
      brGain.gain.linearRampToValueAtTime(0.065 * (0.4 + breathAmt), brStart + 0.06);
      brGain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.01);
      brSrc.connect(brFilter);
      brFilter.connect(brGain);
      brGain.connect(destination);
      brSrc.start(brStart);
      brSrc.stop(startSec + 0.03);
    }

    // Consonant onset transient (fricative or plosive)
    if (!phoneme.isMelisma && (phoneme.hasFricativeOnset || phoneme.hasPlosiveOnset)) {
      const cSrc = ctx.createBufferSource();
      cSrc.buffer = noiseBuffer;
      const cFilter = ctx.createBiquadFilter();
      cFilter.type = phoneme.hasFricativeOnset ? 'highpass' : 'bandpass';
      cFilter.frequency.value = phoneme.hasFricativeOnset ? 3800 : 1200;
      cFilter.Q.value = 1.4;
      const cGain = ctx.createGain();
      const cDur = phoneme.hasFricativeOnset ? 0.07 : 0.035;
      cGain.gain.setValueAtTime(0.0001, startSec);
      cGain.gain.linearRampToValueAtTime(perVoiceGain * 0.45, startSec + 0.008);
      cGain.gain.exponentialRampToValueAtTime(0.0001, startSec + cDur);
      cSrc.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(destination);
      cSrc.start(startSec);
      cSrc.stop(startSec + cDur + 0.02);
    }

    voiceCopies.forEach((detuneCents, idx) => {
      const offsetSec = idx === 0 ? 0 : (idx - 1) * 0.009;
      const t0 = startSec + offsetSec;
      const tEnd = t0 + durSec;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';

      // Base pitch with expressive curve points
      const pitchSteps = Math.max(2, Math.min(12, Math.ceil(note.durationBeats * 4)));
      osc1.frequency.setValueAtTime(baseFreq, t0);
      osc2.frequency.setValueAtTime(baseFreq * 1.001, t0);

      for (let s = 0; s <= pitchSteps; s++) {
        const frac = s / pitchSteps;
        const sampleBeat = note.startBeat + frac * note.durationBeats;
        const semiOffset = samplePitchCurve(clip.pitchCurve, sampleBeat) + samplePitchCurve(note.pitchOffset, sampleBeat);
        const f = midiToFrequency(note.pitch + semiOffset);
        const when = t0 + frac * durSec;
        if (s === 0 && !phoneme.isMelisma) {
          // Subtle human scoop-in
          osc1.frequency.setValueAtTime(f * 0.985, t0);
          osc1.frequency.exponentialRampToValueAtTime(f, t0 + Math.min(0.06, durSec * 0.25));
          osc2.frequency.setValueAtTime(f * 0.985, t0);
          osc2.frequency.exponentialRampToValueAtTime(f, t0 + Math.min(0.06, durSec * 0.25));
        } else {
          osc1.frequency.linearRampToValueAtTime(f, when);
          osc2.frequency.linearRampToValueAtTime(f, when);
        }
      }

      osc1.detune.value = detuneCents;
      osc2.detune.value = detuneCents * 0.8 + 2;

      // Vibrato LFO
      const vibDepthSemis = Math.max(note.vibratoDepth, vibParam * voice.vibratoDepth * 1.8);
      if (vibDepthSemis > 0.04 && durSec > 0.25) {
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = voice.vibratoRate + idx * 0.18;
        const lfoGain = ctx.createGain();
        const hzDepth = baseFreq * (Math.pow(2, vibDepthSemis / 12) - 1) * 0.45;
        lfoGain.gain.setValueAtTime(0, t0);
        lfoGain.gain.linearRampToValueAtTime(hzDepth, t0 + Math.min(durSec * 0.65, 0.35));
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.frequency);
        lfoGain.connect(osc2.frequency);
        lfo.start(t0);
        lfo.stop(tEnd + 0.14);
      }

      // Glottal mix (sawtooth brightness driven by tension)
      const osc1Mix = ctx.createGain();
      osc1Mix.gain.value = 0.35 + tensionAmt * 0.55;
      const osc2Mix = ctx.createGain();
      osc2Mix.gain.value = 0.45 + (1 - tensionAmt) * 0.35;

      const glottalSum = ctx.createGain();
      glottalSum.gain.value = 0.85;

      osc1.connect(osc1Mix);
      osc2.connect(osc2Mix);
      osc1Mix.connect(glottalSum);
      osc2Mix.connect(glottalSum);

      // Aspirated breathiness noise blended into formants
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffer;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.04 + breathAmt * 0.24;
      noiseSrc.connect(noiseGain);
      noiseGain.connect(glottalSum);

      // 3-Band Vocal Formant Filter Bank (F1, F2, F3)
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = phoneme.vowel.f1;
      f1.Q.value = phoneme.vowel.q1 * (0.85 + tensionAmt * 0.35);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = phoneme.vowel.f2;
      f2.Q.value = phoneme.vowel.q2 * (0.85 + tensionAmt * 0.35);

      const f3 = ctx.createBiquadFilter();
      f3.type = 'bandpass';
      f3.frequency.value = phoneme.vowel.f3;
      f3.Q.value = phoneme.vowel.q3;

      const f1G = ctx.createGain(); f1G.gain.value = 1.05;
      const f2G = ctx.createGain(); f2G.gain.value = 0.72 + tensionAmt * 0.28;
      const f3G = ctx.createGain(); f3G.gain.value = 0.34 + airAmt * 0.36;

      // Air shelf
      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = voice.brightness;
      airShelf.gain.value = -2 + airAmt * 6;

      const amp = ctx.createGain();
      const attack = phoneme.isMelisma ? 0.025 : track.kind === 'choir' ? 0.14 : 0.04;
      const release = track.kind === 'choir' ? 0.24 : 0.085;
      amp.gain.setValueAtTime(0.0001, t0);
      amp.gain.linearRampToValueAtTime(perVoiceGain * 2.1, t0 + Math.min(attack, durSec * 0.35));
      amp.gain.setValueAtTime(perVoiceGain * 1.9, Math.max(t0 + attack, tEnd - release * 0.4));
      amp.gain.exponentialRampToValueAtTime(0.0001, tEnd + release);

      glottalSum.connect(f1);
      glottalSum.connect(f2);
      glottalSum.connect(f3);
      f1.connect(f1G);
      f2.connect(f2G);
      f3.connect(f3G);
      f1G.connect(airShelf);
      f2G.connect(airShelf);
      f3G.connect(airShelf);
      airShelf.connect(amp);
      amp.connect(destination);

      osc1.start(t0);
      osc2.start(t0);
      noiseSrc.start(t0);
      osc1.stop(tEnd + release + 0.05);
      osc2.stop(tEnd + release + 0.05);
      noiseSrc.stop(tEnd + release + 0.05);
    });
    return;
  }

  // Bowed Strings
  if (voice.engine === 'strings' || voice.engine === 'pad') {
    const detunes = track.unison ? [-10, 0, 10] : [-4, 4];
    const gainScale = (voice.engine === 'pad' ? 0.12 : 0.16) * dyn / detunes.length;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(voice.brightness * 0.6, startSec);
    filter.frequency.linearRampToValueAtTime(voice.brightness * (0.9 + dyn * 0.5), startSec + Math.min(0.45, durSec * 0.5));
    filter.Q.value = 0.8;

    const amp = ctx.createGain();
    const atk = voice.engine === 'pad' ? 0.28 : 0.16;
    const rel = voice.engine === 'pad' ? 0.42 : 0.26;
    amp.gain.setValueAtTime(0.0001, startSec);
    amp.gain.linearRampToValueAtTime(gainScale * detunes.length, startSec + Math.min(atk, durSec * 0.4));
    amp.gain.setValueAtTime(gainScale * detunes.length * 0.9, Math.max(startSec + atk, startSec + durSec - 0.08));
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + rel);

    detunes.forEach((d) => {
      const osc = ctx.createOscillator();
      osc.type = voice.engine === 'pad' ? 'triangle' : 'sawtooth';
      osc.frequency.value = baseFreq;
      osc.detune.value = d;
      osc.connect(filter);
      osc.start(startSec);
      osc.stop(startSec + durSec + rel + 0.05);
    });

    filter.connect(amp);
    amp.connect(destination);
    return;
  }

  // Brass / Sax
  if (voice.engine === 'brass' || voice.engine === 'sax') {
    const osc = ctx.createOscillator();
    osc.type = voice.engine === 'brass' ? 'sawtooth' : 'square';
    osc.frequency.value = baseFreq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, startSec);
    filter.frequency.exponentialRampToValueAtTime(voice.brightness * (0.75 + dyn * 0.65), startSec + 0.09);
    filter.frequency.exponentialRampToValueAtTime(voice.brightness * 0.65, startSec + durSec);
    filter.Q.value = voice.engine === 'sax' ? 2.4 : 1.2;

    const amp = ctx.createGain();
    const peak = 0.22 * dyn;
    amp.gain.setValueAtTime(0.0001, startSec);
    amp.gain.linearRampToValueAtTime(peak, startSec + 0.055);
    amp.gain.setValueAtTime(peak * 0.85, Math.max(startSec + 0.06, startSec + durSec - 0.05));
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + 0.14);

    osc.connect(filter);
    filter.connect(amp);
    amp.connect(destination);
    osc.start(startSec);
    osc.stop(startSec + durSec + 0.18);
    return;
  }

  // Electric Piano / Keys
  if (voice.engine === 'keys') {
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.value = baseFreq;

    const tine = ctx.createOscillator();
    tine.type = 'triangle';
    tine.frequency.value = baseFreq * 2;
    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.09 * dyn, startSec);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.28);

    const amp = ctx.createGain();
    const peak = 0.2 * dyn;
    amp.gain.setValueAtTime(0.0001, startSec);
    amp.gain.linearRampToValueAtTime(peak, startSec + 0.01);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.25), startSec + durSec);
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + 0.22);

    body.connect(amp);
    tine.connect(tineGain);
    tineGain.connect(amp);
    amp.connect(destination);
    body.start(startSec);
    tine.start(startSec);
    body.stop(startSec + durSec + 0.25);
    tine.stop(startSec + durSec + 0.25);
    return;
  }

  // Deep Bass
  if (voice.engine === 'bass') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = baseFreq;
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = baseFreq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, startSec);
    filter.frequency.exponentialRampToValueAtTime(280, startSec + 0.18);
    filter.Q.value = 1.4;

    const amp = ctx.createGain();
    const peak = 0.34 * dyn;
    amp.gain.setValueAtTime(0.0001, startSec);
    amp.gain.linearRampToValueAtTime(peak, startSec + 0.012);
    amp.gain.setValueAtTime(peak * 0.78, Math.max(startSec + 0.02, startSec + durSec - 0.03));
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + 0.06);

    const oscG = ctx.createGain(); oscG.gain.value = 0.45;
    const subG = ctx.createGain(); subG.gain.value = 0.7;

    osc.connect(oscG);
    sub.connect(subG);
    oscG.connect(filter);
    subG.connect(filter);
    filter.connect(amp);
    amp.connect(destination);

    osc.start(startSec);
    sub.start(startSec);
    osc.stop(startSec + durSec + 0.09);
    sub.stop(startSec + durSec + 0.09);
    return;
  }

  // Silence unused bpm lint notice by noting bpm is available for future tempo-synced FX
  void bpm;
}

function scheduleDrumHit(
  ctx: BaseAudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  pitch: number,
  startSec: number,
  dyn: number
): void {
  if (pitch === 36 || pitch === 35) {
    // Kick
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, startSec);
    osc.frequency.exponentialRampToValueAtTime(42, startSec + 0.13);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, startSec);
    amp.gain.linearRampToValueAtTime(0.72 * dyn, startSec + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.28);
    osc.connect(amp);
    amp.connect(destination);
    osc.start(startSec);
    osc.stop(startSec + 0.3);
  } else if (pitch === 38 || pitch === 40 || pitch === 39) {
    // Snare / Clap
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = pitch === 39 ? 1600 : 2100;
    filter.Q.value = 1.1;
    const nAmp = ctx.createGain();
    nAmp.gain.setValueAtTime(0.45 * dyn, startSec);
    nAmp.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.18);
    nSrc.connect(filter);
    filter.connect(nAmp);
    nAmp.connect(destination);
    nSrc.start(startSec);
    nSrc.stop(startSec + 0.2);

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, startSec);
    body.frequency.exponentialRampToValueAtTime(110, startSec + 0.08);
    const bAmp = ctx.createGain();
    bAmp.gain.setValueAtTime(0.28 * dyn, startSec);
    bAmp.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.11);
    body.connect(bAmp);
    bAmp.connect(destination);
    body.start(startSec);
    body.stop(startSec + 0.13);
  } else {
    // Closed / Open Hi-Hat
    const isOpen = pitch === 46 || pitch === 49;
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.2 * dyn, startSec);
    amp.gain.exponentialRampToValueAtTime(0.0001, startSec + (isOpen ? 0.24 : 0.06));
    nSrc.connect(hp);
    hp.connect(amp);
    amp.connect(destination);
    nSrc.start(startSec);
    nSrc.stop(startSec + (isOpen ? 0.27 : 0.08));
  }
}

interface TrackAudioBus {
  input: BiquadFilterNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  panner: StereoPannerNode;
  gain: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  analyser: AnalyserNode;
  meterBuffer: Uint8Array<ArrayBuffer>;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterMeterBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private reverbNode: ConvolverNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private trackBuses = new Map<string, TrackAudioBus>();
  public decodedAudioBuffers = new Map<string, AudioBuffer>();

  private timerId: number | null = null;
  private rafId: number | null = null;
  private isPlaying = false;
  private playStartCtxTime = 0;
  private playStartBeat = 0;
  private scheduledUntilBeat = 0;
  private lastMetronomeBeat = -1;
  private activeAudioSources: AudioBufferSourceNode[] = [];
  private projectRef: StudioProject | null = null;
  private metronomeEnabled = false;
  private onBeatUpdate: ((beat: number) => void) | null = null;
  private unlocked = false;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.1;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.masterMeterBuffer = new Uint8Array(new ArrayBuffer(this.masterAnalyser.frequencyBinCount));

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = createImpulseResponse(this.ctx, 2.2, 2.5);
      const reverbReturn = this.ctx.createGain();
      reverbReturn.gain.value = 0.42;
      this.reverbNode.connect(reverbReturn);
      reverbReturn.connect(this.masterGain);

      this.delayNode = this.ctx.createDelay(1.5);
      this.delayNode.delayTime.value = 0.28;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.34;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 3400;
      const delayReturn = this.ctx.createGain();
      delayReturn.gain.value = 0.38;
      this.delayNode.connect(delayFilter);
      delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      delayFilter.connect(delayReturn);
      delayReturn.connect(this.masterGain);

      this.masterGain.connect(limiter);
      limiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);

      this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }

    if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Unlocks Web Audio hardware playback inside a user gesture handler.
   * Required on iOS Safari and mobile browsers where AudioContext starts suspended
   * or transitions to 'interrupted' after app switching or incoming calls.
   */
  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => {});
      }
      if (!this.unlocked) {
        const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        this.unlocked = true;
      }
    } catch {
      // ignore if audio hardware is unavailable
    }
  }

  private getOrCreateBus(track: StudioTrack): TrackAudioBus {
    const ctx = this.ensureContext();
    let bus = this.trackBuses.get(track.id);
    if (!bus) {
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 220;

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 1200;
      eqMid.Q.value = 1.1;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 4200;

      const comp = ctx.createDynamicsCompressor();
      const panner = ctx.createStereoPanner();
      const gain = ctx.createGain();
      const reverbSend = ctx.createGain();
      const delaySend = ctx.createGain();

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const meterBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(comp);
      comp.connect(panner);
      panner.connect(gain);
      gain.connect(analyser);
      analyser.connect(this.masterGain!);
      gain.connect(reverbSend);
      gain.connect(delaySend);
      reverbSend.connect(this.reverbNode!);
      delaySend.connect(this.delayNode!);

      bus = { input: eqLow, eqLow, eqMid, eqHigh, comp, panner, gain, reverbSend, delaySend, analyser, meterBuffer };
      this.trackBuses.set(track.id, bus);
    }
    return bus;
  }

  public syncProject(project: StudioProject): void {
    this.projectRef = project;
    if (!this.ctx || !this.masterGain) return;
    const anySolo = project.tracks.some((t) => t.solo);
    this.masterGain.gain.setTargetAtTime(project.masterVolume * 0.85, this.ctx.currentTime, 0.02);

    if (this.delayNode) {
      const eighthNoteSec = beatsToSeconds(0.75, project.bpm);
      this.delayNode.delayTime.setTargetAtTime(Math.min(1.2, eighthNoteSec), this.ctx.currentTime, 0.05);
    }

    for (const track of project.tracks) {
      const bus = this.getOrCreateBus(track);
      const audible = !track.muted && (!anySolo || track.solo);
      bus.eqLow.gain.setTargetAtTime(track.fx.eqLow, this.ctx.currentTime, 0.02);
      bus.eqMid.gain.setTargetAtTime(track.fx.eqMid, this.ctx.currentTime, 0.02);
      bus.eqHigh.gain.setTargetAtTime(track.fx.eqHigh, this.ctx.currentTime, 0.02);
      bus.comp.threshold.setTargetAtTime(-6 - track.fx.compressor * 24, this.ctx.currentTime, 0.02);
      bus.comp.ratio.setTargetAtTime(1 + track.fx.compressor * 6, this.ctx.currentTime, 0.02);
      bus.panner.pan.setTargetAtTime(track.pan, this.ctx.currentTime, 0.02);
      bus.gain.gain.setTargetAtTime(audible ? track.volume * 0.72 : 0, this.ctx.currentTime, 0.015);
      bus.reverbSend.gain.setTargetAtTime(track.fx.reverb, this.ctx.currentTime, 0.02);
      bus.delaySend.gain.setTargetAtTime(track.fx.delay, this.ctx.currentTime, 0.02);
    }
  }

  public setMetronome(enabled: boolean): void {
    this.metronomeEnabled = enabled;
  }

  public async decodeAudioFile(audioId: string, file: File): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    this.decodedAudioBuffers.set(audioId, decoded);
    return decoded;
  }

  public registerAudioBuffer(audioId: string, buffer: AudioBuffer): void {
    this.decodedAudioBuffers.set(audioId, buffer);
  }

  public getAudioBuffer(audioId: string): AudioBuffer | undefined {
    return this.decodedAudioBuffers.get(audioId);
  }

  public previewNote(track: StudioTrack, clip: StudioClip, note: MidiNote, bpm: number): void {
    this.unlock();
    const ctx = this.ensureContext();
    const bus = this.getOrCreateBus(track);
    this.syncProject(this.projectRef || {
      id: 'tmp', name: 'tmp', bpm, timeSignature: [4, 4], keySignature: 'C major',
      totalBars: 8, loopEnabled: false, loopStartBeat: 0, loopEndBeat: 32, masterVolume: 0.85,
      chords: [], tracks: [track], updatedAt: '',
    });
    const durSec = Math.max(0.18, Math.min(0.65, beatsToSeconds(note.durationBeats, bpm)));
    scheduleNoteOnContext(ctx, bus.input, this.noiseBuffer!, track, clip, note, ctx.currentTime + 0.01, durSec, bpm);
  }

  public start(project: StudioProject, fromBeat: number, onBeatUpdate: (beat: number) => void): void {
    this.stop();
    this.unlock();
    const ctx = this.ensureContext();
    this.projectRef = project;
    this.syncProject(project);
    this.onBeatUpdate = onBeatUpdate;

    this.isPlaying = true;
    this.playStartBeat = fromBeat;
    this.playStartCtxTime = ctx.currentTime + 0.03;
    this.scheduledUntilBeat = fromBeat;
    this.lastMetronomeBeat = Math.floor(fromBeat) - 1;

    // Trigger any audio clips starting at/overlapping fromBeat
    this.scheduleAudioClipsFrom(fromBeat);

    const lookaheadBeats = 0.75;
    const schedulerTick = () => {
      if (!this.isPlaying || !this.projectRef || !this.ctx) return;
      const proj = this.projectRef;
      const totalBeats = proj.totalBars * (proj.timeSignature[0] || 4);
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.playStartCtxTime);
      let currentBeat = this.playStartBeat + (elapsedSec * proj.bpm) / 60;

      const loopEnd = proj.loopEnabled ? Math.min(totalBeats, proj.loopEndBeat) : totalBeats;
      const loopStart = proj.loopEnabled ? Math.max(0, Math.min(proj.loopStartBeat, loopEnd - 1)) : 0;

      if (currentBeat >= loopEnd) {
        if (proj.loopEnabled) {
          this.stopActiveAudioClips();
          this.playStartBeat = loopStart;
          this.playStartCtxTime = this.ctx.currentTime;
          this.scheduledUntilBeat = loopStart;
          this.lastMetronomeBeat = Math.floor(loopStart) - 1;
          currentBeat = loopStart;
          this.scheduleAudioClipsFrom(loopStart);
        } else {
          this.stop();
          this.onBeatUpdate?.(0);
          return;
        }
      }

      const scheduleTo = Math.min(loopEnd, currentBeat + lookaheadBeats);
      this.scheduleWindow(proj, this.scheduledUntilBeat, scheduleTo);
      this.scheduledUntilBeat = scheduleTo;
    };

    schedulerTick();
    this.timerId = window.setInterval(schedulerTick, 40);

    const updatePlayhead = () => {
      if (!this.isPlaying || !this.projectRef || !this.ctx) return;
      const proj = this.projectRef;
      const elapsedSec = Math.max(0, this.ctx.currentTime - this.playStartCtxTime);
      const beat = this.playStartBeat + (elapsedSec * proj.bpm) / 60;
      this.onBeatUpdate?.(beat);
      this.rafId = requestAnimationFrame(updatePlayhead);
    };
    this.rafId = requestAnimationFrame(updatePlayhead);
  }

  private scheduleAudioClipsFrom(fromBeat: number): void {
    if (!this.ctx || !this.projectRef) return;
    const proj = this.projectRef;
    for (const track of proj.tracks) {
      if (track.kind !== 'audio') continue;
      const bus = this.getOrCreateBus(track);
      for (const clip of track.clips) {
        if (!clip.audioId) continue;
        const buf = this.decodedAudioBuffers.get(clip.audioId);
        if (!buf) continue;
        const clipEnd = clip.startBeat + clip.durationBeats;
        if (clipEnd <= fromBeat) continue;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(bus.input);
        const startDeltaBeats = Math.max(0, clip.startBeat - fromBeat);
        const offsetBeats = Math.max(0, fromBeat - clip.startBeat);
        const when = this.playStartCtxTime + beatsToSeconds(startDeltaBeats, proj.bpm);
        const offsetSec = beatsToSeconds(offsetBeats, proj.bpm);
        if (offsetSec < buf.duration) {
          src.start(when, offsetSec);
          this.activeAudioSources.push(src);
        }
      }
    }
  }

  private stopActiveAudioClips(): void {
    this.activeAudioSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore stopped sources
      }
    });
    this.activeAudioSources = [];
  }

  private scheduleWindow(project: StudioProject, fromBeat: number, toBeat: number): void {
    if (!this.ctx || !this.noiseBuffer) return;

    // Metronome click
    if (this.metronomeEnabled) {
      const startInt = Math.floor(fromBeat);
      const endInt = Math.floor(toBeat);
      for (let b = startInt; b <= endInt; b++) {
        if (b > this.lastMetronomeBeat && b >= fromBeat && b < toBeat) {
          const when = this.playStartCtxTime + beatsToSeconds(b - this.playStartBeat, project.bpm);
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          const isDownbeat = b % (project.timeSignature[0] || 4) === 0;
          osc.frequency.value = isDownbeat ? 1180 : 820;
          g.gain.setValueAtTime(0.0001, when);
          g.gain.linearRampToValueAtTime(isDownbeat ? 0.14 : 0.08, when + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
          osc.connect(g);
          g.connect(this.masterGain!);
          osc.start(when);
          osc.stop(when + 0.05);
          this.lastMetronomeBeat = b;
        }
      }
    }

    for (const track of project.tracks) {
      if (track.kind === 'audio') continue;
      const bus = this.getOrCreateBus(track);

      for (const clip of track.clips) {
        for (const note of clip.notes) {
          const absBeat = clip.startBeat + note.startBeat;
          if (absBeat >= fromBeat && absBeat < toBeat) {
            const when = this.playStartCtxTime + beatsToSeconds(absBeat - this.playStartBeat, project.bpm);
            const durSec = Math.max(0.06, beatsToSeconds(note.durationBeats, project.bpm));
            scheduleNoteOnContext(
              this.ctx,
              bus.input,
              this.noiseBuffer,
              track,
              clip,
              note,
              Math.max(this.ctx.currentTime, when),
              durSec,
              project.bpm
            );
          }
        }
      }
    }
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopActiveAudioClips();
  }

  public getTrackLevel(trackId: string): number {
    const bus = this.trackBuses.get(trackId);
    if (!bus) return 0;
    bus.analyser.getByteTimeDomainData(bus.meterBuffer);
    let max = 0;
    for (let i = 0; i < bus.meterBuffer.length; i++) {
      const v = Math.abs(bus.meterBuffer[i] - 128) / 128;
      if (v > max) max = v;
    }
    return Math.min(1, max * 2.1);
  }

  public getMasterLevel(): number {
    if (!this.masterAnalyser) return 0;
    this.masterAnalyser.getByteTimeDomainData(this.masterMeterBuffer);
    let max = 0;
    for (let i = 0; i < this.masterMeterBuffer.length; i++) {
      const v = Math.abs(this.masterMeterBuffer[i] - 128) / 128;
      if (v > max) max = v;
    }
    return Math.min(1, max * 2.0);
  }
}

export const studioAudio = new StudioAudioEngine();
