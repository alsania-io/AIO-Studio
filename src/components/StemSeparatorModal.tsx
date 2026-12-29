import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Download,
  Loader2,
  Mic,
  Music,
  Play,
  RotateCcw,
  Scissors,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { StudioClip, StudioTrack } from '../types/studio';
import { studioAudio } from '../audio/engine';
import { encodeWavBuffer } from '../utils/wavExport';
import {
  DEFAULT_STEM_OPTIONS,
  STEM_PRESETS,
  SeparatedAudioBufferResult,
  StemSeparationMode,
  StemSeparationOptions,
  extractPeaksFromChannels,
  measureStereoWidth,
  separateAudioBuffer,
} from '../utils/stemSeparator';

export interface StemCommitPayload {
  sourceTrackId: string | null;
  sourceClipId: string | null;
  baseName: string;
  startBeat: number;
  durationBeats: number;
  audioDurationSec: number;
  vocalsBuffer: AudioBuffer;
  accompanimentBuffer: AudioBuffer;
  vocalsPeaks: number[];
  accompanimentPeaks: number[];
  muteOriginal: boolean;
  alsoTranscribeMidi: boolean;
}

interface AudioSourceOption {
  key: string;
  track: StudioTrack;
  clip: StudioClip;
  hasBuffer: boolean;
}

interface StemSeparatorModalProps {
  open: boolean;
  tracks: StudioTrack[];
  initialTrackId: string | null;
  projectBpm: number;
  onClose: () => void;
  onCommitStems: (payload: StemCommitPayload) => void;
}

function formatSec(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function toDb(lin: number): string {
  if (lin <= 1e-5) return '-∞ dB';
  return `${(20 * Math.log10(lin)).toFixed(1)} dB`;
}

function WaveformStrip({ peaks, color }: { peaks: number[]; color: string }) {
  if (peaks.length === 0) return null;
  return (
    <svg className="h-9 w-full rounded bg-[#0A0D12] px-1 py-0.5" preserveAspectRatio="none" viewBox={`0 0 ${peaks.length} 36`}>
      {peaks.map((p, i) => {
        const h = Math.max(1.5, p * 32);
        return <rect key={i} x={i} y={18 - h / 2} width={0.78} height={h} fill={color} opacity={0.85} />;
      })}
    </svg>
  );
}

export const StemSeparatorModal: React.FC<StemSeparatorModalProps> = ({
  open,
  tracks,
  initialTrackId,
  projectBpm,
  onClose,
  onCommitStems,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const audioOptions = useMemo<AudioSourceOption[]>(() => {
    const items: AudioSourceOption[] = [];
    for (const track of tracks) {
      if (track.kind !== 'audio') continue;
      for (const clip of track.clips) {
        if (!clip.audioId) continue;
        items.push({
          key: `${track.id}:${clip.id}`,
          track,
          clip,
          hasBuffer: Boolean(studioAudio.getAudioBuffer(clip.audioId)),
        });
      }
    }
    return items;
  }, [tracks, open]);

  const [selectedKey, setSelectedKey] = useState<string>('upload');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedBuffer, setUploadedBuffer] = useState<AudioBuffer | null>(null);
  const [uploadedPeaks, setUploadedPeaks] = useState<number[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activePresetId, setActivePresetId] = useState<string>('balanced');
  const [options, setOptions] = useState<Required<StemSeparationOptions>>({ ...DEFAULT_STEM_OPTIONS });
  const [muteOriginal, setMuteOriginal] = useState(true);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<SeparatedAudioBufferResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playingWhich, setPlayingWhich] = useState<'original' | 'vocals' | 'accompaniment' | null>(null);

  const stopPreview = () => {
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
      } catch {
        // already stopped
      }
      previewSourceRef.current.disconnect();
      previewSourceRef.current = null;
    }
    setPlayingWhich(null);
  };

  // Preselect matching audio track whenever modal opens
  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    setError(null);
    setUploadError(null);
    setResult(null);
    setProgress(0);
    if (initialTrackId) {
      const hit = audioOptions.find((o) => o.track.id === initialTrackId && o.hasBuffer);
      if (hit) {
        setSelectedKey(hit.key);
        return;
      }
    }
    const firstValid = audioOptions.find((o) => o.hasBuffer);
    if (firstValid) {
      setSelectedKey(firstValid.key);
    } else {
      setSelectedKey('upload');
    }
  }, [open, initialTrackId, audioOptions]);

  // Clean up preview audio on unmount
  useEffect(() => {
    return () => stopPreview();
  }, []);

  const selectedProjectOption =
    selectedKey !== 'upload' ? audioOptions.find((o) => o.key === selectedKey) || null : null;

  const activeBuffer: AudioBuffer | null =
    selectedKey === 'upload'
      ? uploadedBuffer
      : selectedProjectOption?.clip.audioId
        ? studioAudio.getAudioBuffer(selectedProjectOption.clip.audioId) || null
        : null;

  const activePeaks: number[] =
    selectedKey === 'upload'
      ? uploadedPeaks
      : selectedProjectOption?.clip.waveform || [];

  const activeBaseName =
    selectedKey === 'upload'
      ? (uploadedFile?.name || 'Imported Audio').replace(/\.[^.]+$/, '')
      : (selectedProjectOption?.clip.name || selectedProjectOption?.track.name || 'Audio').replace(/\.[^.]+$/, '');

  const sourceStereoWidth = useMemo(() => {
    if (!activeBuffer) return 0;
    const ch: Float32Array[] = [];
    for (let i = 0; i < Math.min(2, activeBuffer.numberOfChannels); i++) {
      ch.push(activeBuffer.getChannelData(i));
    }
    return measureStereoWidth(ch);
  }, [activeBuffer]);

  if (!open) return null;

  const handleUploadFile = async (file: File) => {
    stopPreview();
    setUploadError(null);
    setResult(null);
    setError(null);
    try {
      const ctx = studioAudio.ensureContext();
      const arr = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const ch: Float32Array[] = [];
      for (let i = 0; i < Math.min(2, decoded.numberOfChannels); i++) {
        ch.push(decoded.getChannelData(i));
      }
      setUploadedFile(file);
      setUploadedBuffer(decoded);
      setUploadedPeaks(extractPeaksFromChannels(ch, 180));
      setSelectedKey('upload');
    } catch {
      setUploadError('Could not decode audio file. Try WAV, MP3, OGG, or FLAC.');
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = STEM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setOptions((prev) => ({
      ...prev,
      ...preset.options,
    }));
  };

  const handleRunSeparation = async () => {
    if (!activeBuffer) {
      setError('Select an imported audio track or load an audio file first.');
      return;
    }
    stopPreview();
    setIsProcessing(true);
    setError(null);
    setProgress(0);
    setResult(null);
    try {
      const ctx = studioAudio.ensureContext();
      const separated = await separateAudioBuffer(ctx, activeBuffer, options, (pct) => {
        setProgress(Math.round(pct * 100));
      });
      setResult(separated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Stem separation failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const togglePreview = (which: 'original' | 'vocals' | 'accompaniment') => {
    if (playingWhich === which) {
      stopPreview();
      return;
    }
    const buf =
      which === 'original'
        ? activeBuffer
        : which === 'vocals'
          ? result?.vocalsBuffer || null
          : result?.accompanimentBuffer || null;
    if (!buf) return;

    stopPreview();
    const ctx = studioAudio.ensureContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => {
      if (previewSourceRef.current === src) {
        previewSourceRef.current = null;
        setPlayingWhich(null);
      }
    };
    src.start(0);
    previewSourceRef.current = src;
    setPlayingWhich(which);
  };

  const downloadStemWav = (which: 'vocals' | 'accompaniment') => {
    if (!result) return;
    const buf = which === 'vocals' ? result.vocalsBuffer : result.accompanimentBuffer;
    const bytes = encodeWavBuffer(buf);
    const blob = new Blob([bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = activeBaseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'stem';
    a.download = `${slug}-${which}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCommit = (alsoTranscribeMidi: boolean) => {
    if (!result || !activeBuffer) return;
    stopPreview();
    const startBeat = selectedProjectOption ? selectedProjectOption.clip.startBeat : 0;
    const durationBeats = selectedProjectOption
      ? selectedProjectOption.clip.durationBeats
      : Math.max(2, Math.round((activeBuffer.duration * projectBpm) / 60 * 2) / 2);

    onCommitStems({
      sourceTrackId: selectedProjectOption?.track.id || null,
      sourceClipId: selectedProjectOption?.clip.id || null,
      baseName: activeBaseName,
      startBeat,
      durationBeats,
      audioDurationSec: activeBuffer.duration,
      vocalsBuffer: result.vocalsBuffer,
      accompanimentBuffer: result.accompanimentBuffer,
      vocalsPeaks: result.vocalsPeaks,
      accompanimentPeaks: result.accompanimentPeaks,
      muteOriginal: Boolean(selectedProjectOption && muteOriginal),
      alsoTranscribeMidi,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#2C3546] bg-[#11151E] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252C3B] bg-[#141923] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Scissors className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">
                Stem Separator
              </h2>
              <p className="text-[11px] text-[#8B95A7]">
                Isolate vocals and accompaniment locally via STFT DSP — zero cloud upload required.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label="Close stem separator"
            className="rounded-md p-1.5 text-[#8B95A7] hover:bg-[#1E2534] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Source Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#D5DAE3]">Source Audio</label>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#171D28] px-2.5 py-1 text-[11px] font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white transition-colors"
              >
                <Upload className="h-3 w-3 text-emerald-400" />
                Load Audio File
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            {audioOptions.length > 0 && (
              <select
                value={selectedKey}
                onChange={(e) => {
                  stopPreview();
                  setResult(null);
                  setError(null);
                  setSelectedKey(e.target.value);
                }}
                aria-label="Select project audio track"
                className="w-full rounded-lg border border-[#283142] bg-[#0B0E14] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60"
              >
                {audioOptions.map((opt) => (
                  <option key={opt.key} value={opt.key} disabled={!opt.hasBuffer}>
                    {opt.track.name} — {opt.clip.name}
                    {opt.hasBuffer ? '' : ' (buffer unavailable after reload)'}
                  </option>
                ))}
                <option value="upload">
                  {uploadedFile ? `Loaded file: ${uploadedFile.name}` : 'Load external audio file…'}
                </option>
              </select>
            )}

            {selectedKey === 'upload' && !uploadedBuffer && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#323C50] bg-[#0C1017] px-4 py-6 text-xs text-[#8B95A7] hover:border-emerald-500/60 hover:text-[#E6E9EF] transition-colors"
              >
                <AudioLines className="h-5 w-5 text-emerald-400" />
                <span>Select a WAV, MP3, OGG, or FLAC track to isolate stems</span>
              </button>
            )}

            {uploadError && (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {uploadError}
              </div>
            )}

            {activeBuffer && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#232A39] bg-[#0D1118] px-3 py-2 text-[11px] text-[#9AA4B6]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate font-medium text-[#E6E9EF]">{activeBaseName}</span>
                  <span className="font-mono tabular-nums text-[#7F8B9F]">
                    {formatSec(activeBuffer.duration)}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] text-[#8B95A7] tabular-nums">
                  <span>{(activeBuffer.sampleRate / 1000).toFixed(1)} kHz</span>
                  <span>·</span>
                  <span>
                    {activeBuffer.numberOfChannels >= 2 ? 'Stereo' : 'Mono'}
                    {activeBuffer.numberOfChannels >= 2
                      ? ` (width ${Math.round(sourceStereoWidth * 100)}%)`
                      : ''}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Separation Presets & Parameters */}
          <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E6E9EF]">Separation Profile</span>
              <div className="flex items-center gap-1 rounded-md border border-[#252C3B] bg-[#0B0D11] p-0.5">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'stereo-mid-side', label: 'Mid/Side' },
                    { id: 'spectral-band', label: 'Spectral' },
                  ] as { id: StemSeparationMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setOptions((prev) => ({ ...prev, mode: m.id }))}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      options.mode === m.id
                        ? 'bg-[#222B3B] text-emerald-300'
                        : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {STEM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => applyPreset(preset.id)}
                  title={preset.description}
                  className={`rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                    activePresetId === preset.id
                      ? 'border-emerald-500/60 bg-emerald-500/12 text-emerald-200'
                      : 'border-[#252C3B] bg-[#0E121A] text-[#C5CCD8] hover:border-[#39455D]'
                  }`}
                >
                  <div className="text-[11px] font-medium">{preset.label}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 pt-1">
              <label className="block text-[11px] text-[#9AA4B6]">
                <div className="flex justify-between mb-1">
                  <span>Isolation Strength</span>
                  <span className="font-mono text-[#E6E9EF] tabular-nums">
                    {Math.round(options.isolationStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.01}
                  value={options.isolationStrength}
                  onChange={(e) => {
                    setActivePresetId('');
                    setOptions((prev) => ({ ...prev, isolationStrength: Number(e.target.value) }));
                  }}
                  className="studio-slider w-full"
                />
              </label>

              <label className="block text-[11px] text-[#9AA4B6]">
                <div className="flex justify-between mb-1">
                  <span>Stereo Air Preserve</span>
                  <span className="font-mono text-[#E6E9EF] tabular-nums">
                    {Math.round(options.stereoPreservation * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.01}
                  value={options.stereoPreservation}
                  onChange={(e) => {
                    setActivePresetId('');
                    setOptions((prev) => ({ ...prev, stereoPreservation: Number(e.target.value) }));
                  }}
                  className="studio-slider w-full"
                />
              </label>

              <label className="block text-[11px] text-[#9AA4B6]">
                <div className="flex justify-between mb-1">
                  <span>Bass Guard (Low Cut)</span>
                  <span className="font-mono text-[#E6E9EF] tabular-nums">{options.lowCutHz} Hz</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={420}
                  step={5}
                  value={options.lowCutHz}
                  onChange={(e) => {
                    setActivePresetId('');
                    setOptions((prev) => ({ ...prev, lowCutHz: Number(e.target.value) }));
                  }}
                  className="studio-slider w-full"
                />
              </label>

              <label className="block text-[11px] text-[#9AA4B6]">
                <div className="flex justify-between mb-1">
                  <span>Upper Cut (Hats / Air)</span>
                  <span className="font-mono text-[#E6E9EF] tabular-nums">
                    {(options.highCutHz / 1000).toFixed(1)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  min={3500}
                  max={13000}
                  step={100}
                  value={options.highCutHz}
                  onChange={(e) => {
                    setActivePresetId('');
                    setOptions((prev) => ({ ...prev, highCutHz: Number(e.target.value) }));
                  }}
                  className="studio-slider w-full"
                />
              </label>
            </div>

            {selectedProjectOption && (
              <label className="flex items-center gap-2 pt-1 text-[11px] text-[#C5CCD8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={muteOriginal}
                  onChange={(e) => setMuteOriginal(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500 rounded"
                />
                <span>Mute original track after adding separated stems to timeline</span>
              </label>
            )}
          </div>

          {error && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Processing Bar */}
          {isProcessing && (
            <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-[#0E1815] px-4 py-3">
              <div className="flex items-center justify-between text-xs text-emerald-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Separating stems with STFT masking…
                </span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#152520]">
                <div
                  className="h-full bg-emerald-400 transition-[width] duration-100"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Results & A/B Audition */}
          {result && activeBuffer && (
            <div className="space-y-2.5 rounded-lg border border-[#252C3B] bg-[#141923] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#E6E9EF]">
                  Preview & Compare Stems
                </span>
                <span className="font-mono text-[10px] text-[#8B95A7]">
                  Engine: {result.resolvedMode === 'stereo-mid-side' ? 'Stereo Mid/Side' : 'Spectral HPSS'}
                </span>
              </div>

              {(
                [
                  {
                    id: 'original' as const,
                    label: 'Original Mix',
                    color: '#94A3B8',
                    peaks: activePeaks,
                    metrics: result.originalMetrics,
                    icon: AudioLines,
                    downloadable: false,
                  },
                  {
                    id: 'vocals' as const,
                    label: 'Vocals Stem',
                    color: '#10B981',
                    peaks: result.vocalsPeaks,
                    metrics: result.vocalMetrics,
                    icon: Mic,
                    downloadable: true,
                  },
                  {
                    id: 'accompaniment' as const,
                    label: 'Accompaniment Stem',
                    color: '#38BDF8',
                    peaks: result.accompanimentPeaks,
                    metrics: result.accompanimentMetrics,
                    icon: Music,
                    downloadable: true,
                  },
                ]
              ).map(({ id, label, color, peaks, metrics, icon: Icon, downloadable }) => {
                const isPlaying = playingWhich === id;
                return (
                  <div
                    key={id}
                    className="rounded-md border border-[#232B3B] bg-[#0F131B] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          onClick={() => togglePreview(id)}
                          aria-label={isPlaying ? `Stop ${label}` : `Play ${label}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#2C3546] bg-[#18202E] text-white hover:border-emerald-500/60"
                        >
                          {isPlaying ? (
                            <Square className="h-2.5 w-2.5 fill-current" />
                          ) : (
                            <Play className="h-2.5 w-2.5 fill-current ml-0.5" style={{ color }} />
                          )}
                        </button>
                        <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} />
                        <span className="truncate text-xs font-medium text-[#E6E9EF]">{label}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline font-mono text-[10px] text-[#7F8B9F] tabular-nums">
                          RMS {toDb(metrics.rms)} · Peak {toDb(metrics.peak)}
                        </span>
                        {downloadable && id !== 'original' && (
                          <button
                            onClick={() => downloadStemWav(id)}
                            title={`Download ${label} (.wav)`}
                            className="flex items-center gap-1 rounded border border-[#2C3546] bg-[#161C27] px-2 py-0.5 text-[10px] text-[#C5CCD8] hover:border-emerald-500/50 hover:text-white transition-colors"
                          >
                            <Download className="h-2.5 w-2.5" />
                            WAV
                          </button>
                        )}
                      </div>
                    </div>
                    <WaveformStrip peaks={peaks} color={color} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#252C3B] bg-[#141923] px-5 py-3">
          <button
            onClick={() => {
              applyPreset('balanced');
              setOptions({ ...DEFAULT_STEM_OPTIONS });
              setResult(null);
            }}
            className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#171D28] px-3 py-1.5 text-xs text-[#C5CCD8] hover:bg-[#1E2534] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            {!result ? (
              <button
                onClick={handleRunSeparation}
                disabled={isProcessing || !activeBuffer}
                className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Separating…
                  </>
                ) : (
                  <>
                    <Scissors className="h-3.5 w-3.5" />
                    Separate Stems
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  onClick={handleRunSeparation}
                  disabled={isProcessing}
                  className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#171D28] px-3 py-1.5 text-xs font-medium text-[#E6E9EF] hover:bg-[#212939] transition-colors"
                >
                  Re-run
                </button>
                <button
                  onClick={() => handleCommit(true)}
                  className="flex items-center gap-1.5 rounded-md border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 transition-colors"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Add + Vocal to MIDI
                </button>
                <button
                  onClick={() => handleCommit(false)}
                  className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
                >
                  Add Stems to Timeline
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
