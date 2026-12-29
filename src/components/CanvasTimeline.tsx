import React, { useRef, useState } from 'react';
import {
  Copy,
  Layers,
  Mic,
  Music,
  Plus,
  Scissors,
  Trash2,
  Upload,
  Waves,
} from 'lucide-react';
import { ChordBlock, StudioClip, StudioProject, StudioTrack, TrackKind } from '../types/studio';
import { getVoiceById } from '../data/voices';

interface CanvasTimelineProps {
  project: StudioProject;
  selectedTrackId: string;
  selectedClipId: string | null;
  currentBeat: number;
  pixelsPerBeat: number;
  trackLevels: Record<string, number>;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (trackId: string, clipId: string) => void;
  onSeek: (beat: number) => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  onToggleUnison: (trackId: string) => void;
  onTrackVolumeChange: (trackId: string, volume: number) => void;
  onAddTrack: (kind: TrackKind, voiceId?: string) => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onMoveClip: (trackId: string, clipId: string, newStartBeat: number) => void;
  onResizeClip: (trackId: string, clipId: string, newDurationBeats: number) => void;
  onAddEmptyClip: (trackId: string, startBeat: number) => void;
  onDeleteClip: (trackId: string, clipId: string) => void;
  onUpdateChord: (chordId: string, symbol: string) => void;
  onAuditionChord: (chord: ChordBlock) => void;
  onImportAudio: (file: File) => void;
  onSeparateStems: (trackId: string) => void;
  onOpenVoiceLibrary: (trackId: string) => void;
  missingAudioIds?: Set<string>;
  onReimportAudioClip?: (trackId: string, clipId: string, audioId: string) => void;
}

// Responsive header width: 138px on phones, 208px on small tablets, 248px on desktop
const TRACK_HEADER_CLASS = 'w-[138px] sm:w-[208px] lg:w-[248px]';

export const CanvasTimeline: React.FC<CanvasTimelineProps> = ({
  project,
  selectedTrackId,
  selectedClipId,
  currentBeat,
  pixelsPerBeat,
  trackLevels,
  onSelectTrack,
  onSelectClip,
  onSeek,
  onToggleMute,
  onToggleSolo,
  onToggleUnison,
  onTrackVolumeChange,
  onAddTrack,
  onDuplicateTrack,
  onDeleteTrack,
  onMoveClip,
  onResizeClip,
  onAddEmptyClip,
  onDeleteClip,
  onUpdateChord,
  onAuditionChord,
  onImportAudio,
  onSeparateStems,
  onOpenVoiceLibrary,
  missingAudioIds,
  onReimportAudioClip,
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editingChordId, setEditingChordId] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    type: 'move' | 'resize';
    trackId: string;
    clipId: string;
    startX: number;
    origBeat: number;
    origDur: number;
  } | null>(null);

  const beatsPerBar = project.timeSignature[0] || 4;
  const totalBeats = project.totalBars * beatsPerBar;
  const timelineWidth = Math.max(960, totalBeats * pixelsPerBeat);

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const beat = Math.max(0, Math.min(totalBeats, Math.round((x / pixelsPerBeat) * 4) / 4));
    onSeek(beat);
  };

  const beginClipDrag = (
    e: React.PointerEvent,
    type: 'move' | 'resize',
    trackId: string,
    clip: StudioClip
  ) => {
    e.stopPropagation();
    const targetEl = e.currentTarget as HTMLElement;
    if (targetEl.setPointerCapture) {
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    }
    onSelectClip(trackId, clip.id);
    dragRef.current = {
      type,
      trackId,
      clipId: clip.id,
      startX: e.clientX,
      origBeat: clip.startBeat,
      origDur: clip.durationBeats,
    };

    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dxBeats = (ev.clientX - dragRef.current.startX) / pixelsPerBeat;
      const snappedDelta = Math.round(dxBeats * 2) / 2;
      if (dragRef.current.type === 'move') {
        const nextStart = Math.max(0, Math.min(totalBeats - 1, dragRef.current.origBeat + snappedDelta));
        onMoveClip(dragRef.current.trackId, dragRef.current.clipId, nextStart);
      } else {
        const nextDur = Math.max(1, Math.min(totalBeats - dragRef.current.origBeat, dragRef.current.origDur + snappedDelta));
        onResizeClip(dragRef.current.trackId, dragRef.current.clipId, nextDur);
      }
    };

    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const renderClipPreview = (clip: StudioClip) => {
    if (clip.waveform && clip.waveform.length > 0) {
      return (
        <svg className="h-full w-full opacity-75" preserveAspectRatio="none" viewBox={`0 0 ${clip.waveform.length} 40`}>
          {clip.waveform.map((peak, i) => {
            const h = Math.max(2, peak * 36);
            return (
              <rect
                key={i}
                x={i}
                y={20 - h / 2}
                width={0.75}
                height={h}
                fill={clip.color}
              />
            );
          })}
        </svg>
      );
    }

    if (clip.notes.length === 0) return null;
    const minP = Math.min(...clip.notes.map((n) => n.pitch)) - 2;
    const maxP = Math.max(...clip.notes.map((n) => n.pitch)) + 2;
    const span = Math.max(12, maxP - minP);

    return (
      <svg className="h-full w-full opacity-90" preserveAspectRatio="none" viewBox={`0 0 ${clip.durationBeats} ${span}`}>
        {clip.notes.map((n) => {
          const y = maxP - n.pitch;
          return (
            <rect
              key={n.id}
              x={n.startBeat}
              y={y}
              width={Math.max(0.15, n.durationBeats - 0.05)}
              height={0.85}
              rx={0.18}
              fill="rgba(255,255,255,0.72)"
            />
          );
        })}
      </svg>
    );
  };

  return (
    <section className="flex flex-col flex-1 min-h-[180px] overflow-hidden border-b border-[#252C3B] bg-[#0B0D11]">
      {/* Scrollable Arrangement Matrix */}
      <div className="flex flex-1 overflow-auto relative">
        {/* Sticky Left Track Header Column */}
        <div
          className={`sticky left-0 z-20 flex flex-col shrink-0 border-r border-[#252C3B] bg-[#10141C] ${TRACK_HEADER_CLASS}`}
        >
          {/* Ruler Header Corner + Add Track */}
          <div className="sticky top-0 z-30 flex h-8 items-center justify-between border-b border-[#252C3B] bg-[#121620] px-3">
            <span className="text-[11px] font-medium text-[#8B95A7]">Tracks</span>
            <div className="relative">
              <button
                onClick={() => setAddMenuOpen((v) => !v)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/15 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
              {addMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAddMenuOpen(false)} />
                  <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-[#2C3546] bg-[#141923] p-1 shadow-2xl">
                    <button
                      onClick={() => {
                        onAddTrack('vocal', 'hana-alto');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Mic className="h-3.5 w-3.5 text-emerald-400" />
                      AI Vocal Track
                    </button>
                    <button
                      onClick={() => {
                        onAddTrack('choir', 'solstice-choir');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Layers className="h-3.5 w-3.5 text-violet-400" />
                      Choir Ensemble
                    </button>
                    <button
                      onClick={() => {
                        onAddTrack('instrument', 'chorus-strings');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Music className="h-3.5 w-3.5 text-sky-400" />
                      AI Strings
                    </button>
                    <button
                      onClick={() => {
                        onAddTrack('instrument', 'noir-sax');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Music className="h-3.5 w-3.5 text-pink-400" />
                      AI Solo Sax
                    </button>
                    <button
                      onClick={() => {
                        onAddTrack('instrument', 'analog-brass');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Music className="h-3.5 w-3.5 text-amber-400" />
                      AI Brass Section
                    </button>
                    <button
                      onClick={() => {
                        onAddTrack('instrument', 'velvet-pad');
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Waves className="h-3.5 w-3.5 text-teal-400" />
                      Synth Pad
                    </button>
                    <div className="my-1 border-t border-[#252C3B]" />
                    <button
                      onClick={() => {
                        audioInputRef.current?.click();
                        setAddMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                    >
                      <Upload className="h-3.5 w-3.5 text-slate-400" />
                      Import Audio (.wav/.mp3)
                    </button>
                  </div>
                </>
              )}
            </div>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportAudio(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Chord Track Label */}
          <div className="flex h-7 items-center justify-between border-b border-[#202735] bg-[#10141C] px-3 text-[11px] text-[#8B95A7]">
            <span>Chord Track</span>
            <span className="text-[10px] text-[#647084]">{project.keySignature}</span>
          </div>

          {/* Individual Track Headers */}
          {project.tracks.map((track) => {
            const voice = getVoiceById(track.voiceId);
            const isSelected = track.id === selectedTrackId;
            const level = trackLevels[track.id] || 0;
            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`group relative flex h-[62px] flex-col justify-center gap-1.5 border-b border-[#1E2431] px-2.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#171E2A]' : 'bg-[#10141C] hover:bg-[#141924]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenVoiceLibrary(track.id);
                    }}
                    title={`Change voice (${voice.name})`}
                    className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md border border-[#2C3546] bg-[#19202E]"
                  >
                    {voice.imageUrl ? (
                      <img
                        src={voice.imageUrl}
                        alt={voice.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-white"
                        style={{ backgroundColor: `${track.color}33` }}
                      >
                        {track.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[2px]"
                      style={{ backgroundColor: track.color }}
                    />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium text-[#E6E9EF]">
                        {track.name}
                      </span>
                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateTrack(track.id);
                          }}
                          title="Duplicate track"
                          className="rounded p-0.5 text-[#8B95A7] hover:bg-[#252E3F] hover:text-white"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        {project.tracks.length > 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTrack(track.id);
                            }}
                            title="Delete track"
                            className="rounded p-0.5 text-[#8B95A7] hover:bg-rose-500/20 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-[#7F8B9F] truncate">
                      <span>{track.kind === 'audio' ? 'Audio' : voice.name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.kind === 'audio' ? 'PCM' : track.language}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMute(track.id);
                      }}
                      title="Mute"
                      className={`h-4 w-5 rounded text-[10px] font-semibold transition-colors ${
                        track.muted
                          ? 'bg-rose-500/80 text-white'
                          : 'bg-[#1D2432] text-[#8B95A7] hover:text-white'
                      }`}
                    >
                      M
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSolo(track.id);
                      }}
                      title="Solo"
                      className={`h-4 w-5 rounded text-[10px] font-semibold transition-colors ${
                        track.solo
                          ? 'bg-amber-500/90 text-[#120F07]'
                          : 'bg-[#1D2432] text-[#8B95A7] hover:text-white'
                      }`}
                    >
                      S
                    </button>
                    {track.kind === 'audio' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeparateStems(track.id);
                        }}
                        title="Separate vocals & accompaniment stems"
                        aria-label={`Separate stems for ${track.name}`}
                        className="flex h-4 items-center gap-0.5 rounded bg-emerald-500/20 px-1 text-[9px] font-semibold text-emerald-300 hover:bg-emerald-500/35 transition-colors"
                      >
                        <Scissors className="h-2.5 w-2.5" />
                        <span>Stems</span>
                      </button>
                    )}
                    {track.kind !== 'audio' && track.kind !== 'drums' && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleUnison(track.id);
                        }}
                        title="Unison / Choir Ensemble Doubling"
                        className={`h-4 w-5 rounded text-[10px] font-semibold transition-colors ${
                          track.unison
                            ? 'bg-emerald-500/80 text-[#07110D]'
                            : 'bg-[#1D2432] text-[#8B95A7] hover:text-white'
                        }`}
                      >
                        U
                      </button>
                    )}
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.01}
                    value={track.volume}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onTrackVolumeChange(track.id, Number(e.target.value))}
                    className="studio-slider flex-1 min-w-0"
                    aria-label={`${track.name} volume`}
                  />

                  {/* Live Level Mini-Bar */}
                  <div className="h-1.5 w-10 shrink-0 overflow-hidden rounded-full bg-[#1C2230]">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.round(level * 100)}%`,
                        backgroundColor: level > 0.88 ? '#F43F5E' : track.color,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Timeline Grid */}
        <div className="relative flex-1 min-w-0" style={{ width: timelineWidth }}>
          {/* Bar Ruler */}
          <div
            onPointerDown={handleRulerPointerDown}
            className="sticky top-0 z-10 h-8 border-b border-[#252C3B] bg-[#121620] cursor-pointer select-none touch-none"
            style={{ width: timelineWidth }}
          >
            {/* Loop Region Highlight */}
            {project.loopEnabled && (
              <div
                className="absolute top-0 h-1.5 bg-emerald-500/60"
                style={{
                  left: project.loopStartBeat * pixelsPerBeat,
                  width: Math.max(0, (project.loopEndBeat - project.loopStartBeat) * pixelsPerBeat),
                }}
              />
            )}

            {Array.from({ length: project.totalBars }).map((_, barIdx) => (
              <div
                key={barIdx}
                className="absolute top-0 bottom-0 border-l border-[#2D3648] pl-1.5 pt-2 font-mono text-[10px] text-[#8B95A7] tabular-nums"
                style={{
                  left: barIdx * beatsPerBar * pixelsPerBeat,
                  width: beatsPerBar * pixelsPerBeat,
                }}
              >
                {barIdx + 1}
              </div>
            ))}
          </div>

          {/* Chord Track Row */}
          <div
            className="relative h-7 border-b border-[#202735] bg-[#0E1219]"
            style={{ width: timelineWidth }}
          >
            {project.chords.map((chord) => (
              <div
                key={chord.id}
                onClick={() => onAuditionChord(chord)}
                onDoubleClick={() => setEditingChordId(chord.id)}
                title="Click to audition chord · Double-click to edit"
                className="absolute top-0.5 bottom-0.5 flex items-center rounded border border-[#2C3649] bg-[#171E2B] px-2 text-[11px] font-medium text-[#D2D8E3] hover:border-emerald-500/50 cursor-pointer transition-colors"
                style={{
                  left: chord.startBeat * pixelsPerBeat + 1,
                  width: Math.max(24, chord.durationBeats * pixelsPerBeat - 2),
                }}
              >
                {editingChordId === chord.id ? (
                  <input
                    autoFocus
                    defaultValue={chord.symbol}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      onUpdateChord(chord.id, e.target.value.trim() || chord.symbol);
                      setEditingChordId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onUpdateChord(chord.id, (e.target as HTMLInputElement).value.trim() || chord.symbol);
                        setEditingChordId(null);
                      } else if (e.key === 'Escape') {
                        setEditingChordId(null);
                      }
                    }}
                    className="w-full bg-transparent text-[11px] text-white outline-none"
                  />
                ) : (
                  <span className="truncate font-mono">{chord.symbol}</span>
                )}
              </div>
            ))}
          </div>

          {/* Track Arrangement Lanes */}
          {project.tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            return (
              <div
                key={track.id}
                onDoubleClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const beat = Math.floor((e.clientX - rect.left) / pixelsPerBeat / 4) * 4;
                  if (track.kind !== 'audio') onAddEmptyClip(track.id, Math.max(0, beat));
                }}
                className={`relative h-[62px] border-b border-[#1A202D] transition-colors ${
                  isSelected ? 'bg-[#121722]' : 'bg-[#0C0F14]'
                }`}
                style={{ width: timelineWidth }}
              >
                {/* Beat Grid Lines */}
                {Array.from({ length: totalBeats }).map((_, beatIdx) => (
                  <div
                    key={beatIdx}
                    className={`pointer-events-none absolute top-0 bottom-0 border-l ${
                      beatIdx % beatsPerBar === 0 ? 'border-[#202735]' : 'border-[#141923]'
                    }`}
                    style={{ left: beatIdx * pixelsPerBeat }}
                  />
                ))}

                {/* Clips */}
                {track.clips.map((clip) => {
                  const active = clip.id === selectedClipId;
                  const isMissingAudio =
                    track.kind === 'audio' &&
                    Boolean(clip.audioId && missingAudioIds && missingAudioIds.has(clip.audioId));
                  return (
                    <div
                      key={clip.id}
                      onPointerDown={(e) => beginClipDrag(e, 'move', track.id, clip)}
                      className={`group absolute top-1 bottom-1 flex flex-col overflow-hidden rounded-md border transition-colors cursor-grab active:cursor-grabbing touch-none ${
                        active ? 'ring-1 ring-white/50' : ''
                      } ${isMissingAudio ? 'border-amber-400/80 bg-amber-500/15' : ''}`}
                      style={
                        isMissingAudio
                          ? {
                              left: clip.startBeat * pixelsPerBeat,
                              width: Math.max(96, clip.durationBeats * pixelsPerBeat),
                            }
                          : {
                              left: clip.startBeat * pixelsPerBeat,
                              width: Math.max(24, clip.durationBeats * pixelsPerBeat),
                              backgroundColor: `${clip.color}28`,
                              borderColor: active ? clip.color : `${clip.color}66`,
                            }
                      }
                    >
                      <div
                        className="flex h-4 shrink-0 items-center justify-between px-1.5 text-[10px] font-medium text-[#F0F4F8]"
                        style={{ backgroundColor: isMissingAudio ? 'rgba(245, 158, 11, 0.55)' : `${clip.color}55` }}
                      >
                        <span className="truncate">{clip.name}</span>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteClip(track.id, clip.id);
                          }}
                          title="Delete clip"
                          aria-label={`Delete clip ${clip.name}`}
                          className={`${
                            active ? 'flex' : 'hidden group-hover:flex'
                          } items-center justify-center rounded px-1 text-white/85 hover:bg-black/30 hover:text-white`}
                        >
                          ×
                        </button>
                      </div>
                      {isMissingAudio ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-0.5 px-1.5 text-center">
                          <span className="text-[10px] font-medium text-amber-200 leading-tight truncate max-w-full">
                            media missing — re-import
                          </span>
                          {onReimportAudioClip && clip.audioId && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onReimportAudioClip(track.id, clip.id, clip.audioId!);
                              }}
                              className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-semibold text-amber-100 hover:bg-amber-500/40"
                            >
                              Re-import Audio
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1 px-0.5 py-0.5 min-h-0">{renderClipPreview(clip)}</div>
                      )}

                      {/* Right Resize Handle (wider on touch devices) */}
                      <div
                        onPointerDown={(e) => beginClipDrag(e, 'resize', track.id, clip)}
                        className="absolute right-0 top-0 bottom-0 w-4 sm:w-2.5 cursor-ew-resize hover:bg-white/25 active:bg-white/35 touch-none"
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Vertical Playhead Line */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-[1.5px] bg-emerald-400"
            style={{ left: currentBeat * pixelsPerBeat }}
          >
            <div className="absolute -left-[5px] top-0 h-3 w-3 rounded-b-sm bg-emerald-400" />
          </div>
        </div>
      </div>
    </section>
  );
};
