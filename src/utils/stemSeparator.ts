/**
 * Client-side STFT DSP Stem Separation Engine.
 * Isolates vocals and accompaniment offline with zero external APIs.
 *
 * Stereo mixes use Mid/Side Wiener center-focus masking combined with a
 * smooth vocal-presence frequency envelope (keeping sub-bass and stereo
 * instruments in the accompaniment stem). Mono / dual-mono mixes fall back
 * to harmonic-percussive spectral masking shaped to vocal formant bands.
 *
 * Energy conservation: accompaniment = original - vocals, ensuring clean
 * null-sum reconstruction when both stems are played together.
 */

export type StemSeparationMode = 'auto' | 'stereo-mid-side' | 'spectral-band';

export interface StemSeparationOptions {
  mode?: StemSeparationMode;
  /** 0..1 — higher values apply stricter center/vocal isolation */
  isolationStrength?: number;
  /** High-pass boundary in Hz keeping bass/kick in accompaniment (80..450) */
  lowCutHz?: number;
  /** Low-pass boundary in Hz keeping cymbals/air in accompaniment (3000..14000) */
  highCutHz?: number;
  /** Output stereo width preservation for vocals (0 = pure mono center, 1 = keep gentle stereo air) */
  stereoPreservation?: number;
}

export interface StemSeparationPreset {
  id: string;
  label: string;
  description: string;
  options: Required<Omit<StemSeparationOptions, 'mode'>>;
}

export const STEM_PRESETS: StemSeparationPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Clean center lead with natural body and low bleed.',
    options: {
      isolationStrength: 0.72,
      lowCutHz: 145,
      highCutHz: 8500,
      stereoPreservation: 0.12,
    },
  },
  {
    id: 'lead-tight',
    label: 'Lead Vocal',
    description: 'Aggressive suppression of wide instruments, bass, and hats.',
    options: {
      isolationStrength: 0.9,
      lowCutHz: 185,
      highCutHz: 7200,
      stereoPreservation: 0.0,
    },
  },
  {
    id: 'wide-harmony',
    label: 'Wide Harmony',
    description: 'Retains stereo backing vocals and room sheen around center.',
    options: {
      isolationStrength: 0.52,
      lowCutHz: 120,
      highCutHz: 10500,
      stereoPreservation: 0.35,
    },
  },
  {
    id: 'karaoke',
    label: 'Karaoke Split',
    description: 'Carves center vocal aggressively for a clean backing track.',
    options: {
      isolationStrength: 0.94,
      lowCutHz: 160,
      highCutHz: 9500,
      stereoPreservation: 0.05,
    },
  },
];

export const DEFAULT_STEM_OPTIONS: Required<StemSeparationOptions> = {
  mode: 'auto',
  isolationStrength: 0.72,
  lowCutHz: 145,
  highCutHz: 8500,
  stereoPreservation: 0.12,
};

export interface StemMetrics {
  rms: number;
  peak: number;
}

export interface StemArrayResult {
  sampleRate: number;
  vocals: Float32Array[];
  accompaniment: Float32Array[];
  resolvedMode: 'stereo-mid-side' | 'spectral-band';
  detectedStereoWidth: number;
  originalMetrics: StemMetrics;
  vocalMetrics: StemMetrics;
  accompanimentMetrics: StemMetrics;
}

const FFT_SIZE = 2048;
const HOP_SIZE = 512; // 75% overlap for smooth Hann COLA reconstruction
const HALF_FFT = FFT_SIZE / 2;
const NUM_BINS = HALF_FFT + 1;
const EPS = 1e-12;
const STEREO_WIDTH_THRESHOLD = 0.08;

// Precomputed Hann analysis window & bit-reversal lookup for FFT_SIZE
let cachedHann: Float32Array | null = null;
let cachedBitRev: Uint32Array | null = null;
let cachedCos: Float32Array | null = null;
let cachedSin: Float32Array | null = null;

function ensureFftTables(): {
  hann: Float32Array;
  bitRev: Uint32Array;
  cos: Float32Array;
  sin: Float32Array;
} {
  if (cachedHann && cachedBitRev && cachedCos && cachedSin) {
    return { hann: cachedHann, bitRev: cachedBitRev, cos: cachedCos, sin: cachedSin };
  }

  const hann = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / FFT_SIZE));
  }

  const bits = Math.round(Math.log2(FFT_SIZE));
  const bitRev = new Uint32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    let rev = 0;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | ((i >> b) & 1);
    }
    bitRev[i] = rev;
  }

  const cos = new Float32Array(HALF_FFT);
  const sin = new Float32Array(HALF_FFT);
  for (let i = 0; i < HALF_FFT; i++) {
    const angle = (-2 * Math.PI * i) / FFT_SIZE;
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }

  cachedHann = hann;
  cachedBitRev = bitRev;
  cachedCos = cos;
  cachedSin = sin;
  return { hann, bitRev, cos, sin };
}

/** In-place iterative radix-2 Cooley-Tukey FFT/IFFT. */
function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const { bitRev, cos, sin } = ensureFftTables();
  const n = FFT_SIZE;

  for (let i = 0; i < n; i++) {
    const j = bitRev[i];
    if (j > i) {
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
  }

  const sign = inverse ? -1 : 1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const twIdx = k * step;
        const wr = cos[twIdx];
        const wi = sign * sin[twIdx];
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const or = re[oddIdx];
        const oi = im[oddIdx];
        const tr = wr * or - wi * oi;
        const ti = wr * oi + wi * or;
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/** Smooth cosine transition helper (0..1). */
function smoothStep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

/** Computes vocal frequency weight for each FFT bin. */
function buildVocalBandWeights(sampleRate: number, lowCutHz: number, highCutHz: number): Float32Array {
  const weights = new Float32Array(NUM_BINS);
  const lowStop = Math.max(40, lowCutHz * 0.58);
  const lowPass = Math.max(lowStop + 40, lowCutHz * 1.45);
  const highPass = Math.max(lowPass + 600, highCutHz * 0.72);
  const highStop = Math.min(sampleRate * 0.49, Math.max(highPass + 500, highCutHz * 1.25));
  const hzPerBin = sampleRate / FFT_SIZE;

  for (let k = 0; k < NUM_BINS; k++) {
    const hz = k * hzPerBin;
    let w = 1;
    if (hz <= lowStop) {
      w = 0;
    } else if (hz < lowPass) {
      w = smoothStep01((hz - lowStop) / (lowPass - lowStop));
    } else if (hz >= highStop) {
      w = 0;
    } else if (hz > highPass) {
      w = 1 - smoothStep01((hz - highPass) / (highStop - highPass));
    }
    weights[k] = w;
  }
  return weights;
}

export function measureStereoWidth(channels: Float32Array[]): number {
  if (channels.length < 2) return 0;
  const left = channels[0];
  const right = channels[1];
  const len = Math.min(left.length, right.length);
  if (len === 0) return 0;

  // Stride sampling keeps detection fast on long songs
  const stride = Math.max(1, Math.floor(len / 80000));
  let midEnergy = 0;
  let sideEnergy = 0;
  for (let i = 0; i < len; i += stride) {
    const mid = 0.5 * (left[i] + right[i]);
    const side = 0.5 * (left[i] - right[i]);
    midEnergy += mid * mid;
    sideEnergy += side * side;
  }
  if (midEnergy + sideEnergy < EPS) return 0;
  return Math.min(1, Math.sqrt(sideEnergy / (midEnergy + sideEnergy)));
}

export function computeChannelMetrics(channels: Float32Array[]): StemMetrics {
  let sumSq = 0;
  let peak = 0;
  let count = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const s = ch[i];
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
      sumSq += s * s;
    }
    count += ch.length;
  }
  return {
    rms: count > 0 ? Math.sqrt(sumSq / count) : 0,
    peak,
  };
}

function clampSample(v: number): number {
  if (v > 1) return 1;
  if (v < -1) return -1;
  return v;
}

/** Extracts waveform peaks across mixed channels for UI timeline preview. */
export function extractPeaksFromChannels(channels: Float32Array[], buckets = 180): number[] {
  if (channels.length === 0 || channels[0].length === 0) return [];
  const length = channels[0].length;
  const blockSize = Math.max(1, Math.floor(length / buckets));
  const peaks: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const start = i * blockSize;
    let max = 0;
    for (let j = 0; j < blockSize && start + j < length; j++) {
      let sampleMax = 0;
      for (let c = 0; c < channels.length; c++) {
        const a = Math.abs(channels[c][start + j]);
        if (a > sampleMax) sampleMax = a;
      }
      if (sampleMax > max) max = sampleMax;
    }
    peaks.push(Math.min(1, max));
  }
  return peaks;
}

interface SeparationContext {
  sampleRate: number;
  length: number;
  isStereo: boolean;
  resolvedMode: 'stereo-mid-side' | 'spectral-band';
  detectedStereoWidth: number;
  strength: number;
  stereoPreservation: number;
  bandWeights: Float32Array;
  leftIn: Float32Array;
  rightIn: Float32Array;
  vocL: Float32Array;
  vocR: Float32Array;
  normWin: Float32Array;
  numFrames: number;
  reL: Float32Array;
  imL: Float32Array;
  reR: Float32Array;
  imR: Float32Array;
  prevMask: Float32Array;
  smoothMagTime: Float32Array;
  magBuf: Float32Array;
  freqSmoothBuf: Float32Array;
  hann: Float32Array;
  alpha: number;
  maskGamma: number;
}

function initSeparationContext(
  channels: Float32Array[],
  sampleRate: number,
  options?: StemSeparationOptions
): SeparationContext {
  const opts: Required<StemSeparationOptions> = {
    ...DEFAULT_STEM_OPTIONS,
    ...options,
  };
  const strength = Math.max(0.05, Math.min(1, opts.isolationStrength));
  const stereoPreservation = Math.max(0, Math.min(1, opts.stereoPreservation));
  const lowCutHz = Math.max(60, Math.min(600, opts.lowCutHz));
  const highCutHz = Math.max(lowCutHz + 600, Math.min(sampleRate * 0.48, opts.highCutHz));

  const isStereo = channels.length >= 2;
  const leftIn = channels[0];
  const rightIn = isStereo ? channels[1] : channels[0];
  const length = Math.min(leftIn.length, rightIn.length);
  const detectedStereoWidth = measureStereoWidth(channels);

  const resolvedMode: 'stereo-mid-side' | 'spectral-band' =
    opts.mode === 'stereo-mid-side' && isStereo
      ? 'stereo-mid-side'
      : opts.mode === 'spectral-band'
        ? 'spectral-band'
        : isStereo && detectedStereoWidth >= STEREO_WIDTH_THRESHOLD
          ? 'stereo-mid-side'
          : 'spectral-band';

  const { hann } = ensureFftTables();
  const bandWeights = buildVocalBandWeights(sampleRate, lowCutHz, highCutHz);
  const numFrames = length === 0 ? 0 : Math.ceil(Math.max(0, length - FFT_SIZE) / HOP_SIZE) + 1;

  // Higher strength penalizes side energy (and percussive energy in mono mode) more strongly
  const alpha = 0.8 + strength * 5.2;
  const maskGamma = 1.0 + strength * 1.3;

  return {
    sampleRate,
    length,
    isStereo,
    resolvedMode,
    detectedStereoWidth,
    strength,
    stereoPreservation,
    bandWeights,
    leftIn,
    rightIn,
    vocL: new Float32Array(length),
    vocR: new Float32Array(length),
    normWin: new Float32Array(length),
    numFrames,
    reL: new Float32Array(FFT_SIZE),
    imL: new Float32Array(FFT_SIZE),
    reR: new Float32Array(FFT_SIZE),
    imR: new Float32Array(FFT_SIZE),
    prevMask: new Float32Array(NUM_BINS),
    smoothMagTime: new Float32Array(NUM_BINS),
    magBuf: new Float32Array(NUM_BINS),
    freqSmoothBuf: new Float32Array(NUM_BINS),
    hann,
    alpha,
    maskGamma,
  };
}

function processFrame(ctx: SeparationContext, frameIdx: number): void {
  const {
    length,
    resolvedMode,
    stereoPreservation,
    bandWeights,
    leftIn,
    rightIn,
    vocL,
    vocR,
    normWin,
    reL,
    imL,
    reR,
    imR,
    prevMask,
    smoothMagTime,
    magBuf,
    freqSmoothBuf,
    hann,
    alpha,
    maskGamma,
    strength,
  } = ctx;

  const start = frameIdx * HOP_SIZE;
  for (let i = 0; i < FFT_SIZE; i++) {
    const idx = start + i;
    const w = hann[i];
    if (idx < length) {
      reL[i] = leftIn[idx] * w;
      reR[i] = rightIn[idx] * w;
    } else {
      reL[i] = 0;
      reR[i] = 0;
    }
    imL[i] = 0;
    imR[i] = 0;
  }

  fftInPlace(reL, imL, false);
  if (resolvedMode === 'stereo-mid-side') {
    fftInPlace(reR, imR, false);
  }

  if (resolvedMode === 'stereo-mid-side') {
    // Stereo Mid/Side soft Wiener masking tuned to vocal frequency envelope
    const sideLeak = stereoPreservation * 0.65;
    for (let k = 0; k < NUM_BINS; k++) {
      const lr = reL[k];
      const li = imL[k];
      const rr = reR[k];
      const ri = imR[k];

      const mr = 0.5 * (lr + rr);
      const mi = 0.5 * (li + ri);
      const sr = 0.5 * (lr - rr);
      const si = 0.5 * (li - ri);

      const midPow = mr * mr + mi * mi;
      const sidePow = sr * sr + si * si;

      const rawCenterMask = midPow / (midPow + alpha * sidePow + EPS);
      const shapedCenter = Math.pow(rawCenterMask, maskGamma);
      const targetMask = shapedCenter * bandWeights[k];

      // Temporal smoothing reduces musical-noise warble
      const mask = 0.55 * targetMask + 0.45 * prevMask[k];
      prevMask[k] = mask;

      // Reconstruct masked vocal spectrum (mostly center Mid, optional gentle Side air)
      const sideWeight = sideLeak * mask;
      const outLr = mr * mask + sr * sideWeight;
      const outLi = mi * mask + si * sideWeight;
      const outRr = mr * mask - sr * sideWeight;
      const outRi = mi * mask - si * sideWeight;

      reL[k] = outLr;
      imL[k] = outLi;
      reR[k] = outRr;
      imR[k] = outRi;

      if (k > 0 && k < HALF_FFT) {
        const mirror = FFT_SIZE - k;
        reL[mirror] = outLr;
        imL[mirror] = -outLi;
        reR[mirror] = outRr;
        imR[mirror] = -outRi;
      }
    }
  } else {
    // Mono / Dual-mono Harmonic-Percussive + Vocal Presence Mask
    for (let k = 0; k < NUM_BINS; k++) {
      const mag = Math.hypot(reL[k], imL[k]);
      magBuf[k] = mag;
      // Exponential time smoothing tracks sustained harmonic content (vocals)
      smoothMagTime[k] = frameIdx === 0 ? mag : 0.78 * smoothMagTime[k] + 0.22 * mag;
    }

    // Frequency smoothing approximates broadband percussive energy
    const freqRadius = 6;
    for (let k = 0; k < NUM_BINS; k++) {
      const lo = Math.max(0, k - freqRadius);
      const hi = Math.min(NUM_BINS - 1, k + freqRadius);
      let sum = 0;
      for (let j = lo; j <= hi; j++) sum += magBuf[j];
      freqSmoothBuf[k] = sum / (hi - lo + 1);
    }

    for (let k = 0; k < NUM_BINS; k++) {
      const hPow = smoothMagTime[k] * smoothMagTime[k];
      const pPow = freqSmoothBuf[k] * freqSmoothBuf[k];
      // Harmonicity ratio highlights sustained vocal tones vs drum hits
      const hRatio = hPow / (hPow + (0.65 + strength * 1.4) * pPow + EPS);
      const shaped = Math.pow(hRatio, 0.8 + strength * 0.8);
      const targetMask = shaped * bandWeights[k];
      const mask = 0.6 * targetMask + 0.4 * prevMask[k];
      prevMask[k] = mask;

      reL[k] *= mask;
      imL[k] *= mask;
      if (k > 0 && k < HALF_FFT) {
        const mirror = FFT_SIZE - k;
        reL[mirror] = reL[k];
        imL[mirror] = -imL[k];
      }
    }
  }

  fftInPlace(reL, imL, true);
  if (resolvedMode === 'stereo-mid-side') {
    fftInPlace(reR, imR, true);
  }

  const end = Math.min(length, start + FFT_SIZE);
  for (let idx = start; idx < end; idx++) {
    const i = idx - start;
    const w = hann[i];
    const w2 = w * w;
    const vl = reL[i] * w;
    vocL[idx] += vl;
    vocR[idx] += resolvedMode === 'stereo-mid-side' ? reR[i] * w : vl;
    normWin[idx] += w2;
  }
}

function finalizeStems(ctx: SeparationContext, originalChannels: Float32Array[]): StemArrayResult {
  const { length, isStereo, resolvedMode, detectedStereoWidth, vocL, vocR, normWin, leftIn, rightIn } = ctx;
  const outVocL = new Float32Array(length);
  const outAccL = new Float32Array(length);
  const outVocR = isStereo ? new Float32Array(length) : null;
  const outAccR = isStereo ? new Float32Array(length) : null;

  for (let i = 0; i < length; i++) {
    const invW = normWin[i] > 1e-6 ? 1 / normWin[i] : 1;
    const vl = clampSample(vocL[i] * invW);
    outVocL[i] = vl;
    outAccL[i] = clampSample(leftIn[i] - vl);

    if (outVocR && outAccR) {
      const vr = clampSample(vocR[i] * invW);
      outVocR[i] = vr;
      outAccR[i] = clampSample(rightIn[i] - vr);
    }
  }

  const vocals = outVocR ? [outVocL, outVocR] : [outVocL];
  const accompaniment = outAccR ? [outAccL, outAccR] : [outAccL];

  return {
    sampleRate: ctx.sampleRate,
    vocals,
    accompaniment,
    resolvedMode,
    detectedStereoWidth,
    originalMetrics: computeChannelMetrics(originalChannels),
    vocalMetrics: computeChannelMetrics(vocals),
    accompanimentMetrics: computeChannelMetrics(accompaniment),
  };
}

/**
 * Synchronous stem separation for unit tests and short buffers.
 */
export function separateStemArrays(
  channels: Float32Array[],
  sampleRate: number,
  options?: StemSeparationOptions
): StemArrayResult {
  if (channels.length === 0) {
    return {
      sampleRate,
      vocals: [],
      accompaniment: [],
      resolvedMode: 'spectral-band',
      detectedStereoWidth: 0,
      originalMetrics: { rms: 0, peak: 0 },
      vocalMetrics: { rms: 0, peak: 0 },
      accompanimentMetrics: { rms: 0, peak: 0 },
    };
  }
  const ctx = initSeparationContext(channels, sampleRate, options);
  for (let f = 0; f < ctx.numFrames; f++) {
    processFrame(ctx, f);
  }
  return finalizeStems(ctx, channels);
}

/**
 * Chunked async stem separation so the browser UI remains responsive
 * on long audio tracks and low-end Linux hardware.
 */
export async function separateStemArraysAsync(
  channels: Float32Array[],
  sampleRate: number,
  options?: StemSeparationOptions,
  onProgress?: (progress: number) => void
): Promise<StemArrayResult> {
  if (channels.length === 0) {
    onProgress?.(1);
    return separateStemArrays(channels, sampleRate, options);
  }
  const ctx = initSeparationContext(channels, sampleRate, options);
  const chunkSize = 48; // ~0.55s of audio per micro-slice at 44.1 kHz
  for (let f = 0; f < ctx.numFrames; f++) {
    processFrame(ctx, f);
    if ((f + 1) % chunkSize === 0 || f === ctx.numFrames - 1) {
      onProgress?.((f + 1) / Math.max(1, ctx.numFrames));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  return finalizeStems(ctx, channels);
}

export interface SeparatedAudioBufferResult {
  vocalsBuffer: AudioBuffer;
  accompanimentBuffer: AudioBuffer;
  vocalsPeaks: number[];
  accompanimentPeaks: number[];
  resolvedMode: 'stereo-mid-side' | 'spectral-band';
  detectedStereoWidth: number;
  originalMetrics: StemMetrics;
  vocalMetrics: StemMetrics;
  accompanimentMetrics: StemMetrics;
}

/** Convenience wrapper operating directly on Web Audio `AudioBuffer` objects. */
export async function separateAudioBuffer(
  audioCtx: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  options?: StemSeparationOptions,
  onProgress?: (progress: number) => void
): Promise<SeparatedAudioBufferResult> {
  const numCh = Math.min(2, sourceBuffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) {
    channels.push(new Float32Array(sourceBuffer.getChannelData(c)));
  }

  const res = await separateStemArraysAsync(channels, sourceBuffer.sampleRate, options, onProgress);

  const vocalsBuffer = audioCtx.createBuffer(res.vocals.length, sourceBuffer.length, sourceBuffer.sampleRate);
  const accompanimentBuffer = audioCtx.createBuffer(
    res.accompaniment.length,
    sourceBuffer.length,
    sourceBuffer.sampleRate
  );

  for (let c = 0; c < res.vocals.length; c++) {
    vocalsBuffer.getChannelData(c).set(res.vocals[c]);
    accompanimentBuffer.getChannelData(c).set(res.accompaniment[c]);
  }

  return {
    vocalsBuffer,
    accompanimentBuffer,
    vocalsPeaks: extractPeaksFromChannels(res.vocals, 180),
    accompanimentPeaks: extractPeaksFromChannels(res.accompaniment, 180),
    resolvedMode: res.resolvedMode,
    detectedStereoWidth: res.detectedStereoWidth,
    originalMetrics: res.originalMetrics,
    vocalMetrics: res.vocalMetrics,
    accompanimentMetrics: res.accompanimentMetrics,
  };
}
