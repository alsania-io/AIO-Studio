import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlignLeft,
  Eraser,
  Mic,
  MousePointer2,
  Pencil,
  Sparkles,
  Square,
  Trash2,
  Waves,
  Wind,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EditorTool,
  MidiNote,
  ParameterLane,
  SnapDivision,
  StudioClip,
  StudioTrack,
} from '../types/studio';
import {
  ActiveAiModelSelection,
  ByokVaultState,
  getAvailableModelSelections,
} from '../types/byok';
import {
  generateId,
  isBlackKey,
  mapLyricsOntoNotes,
  midiToNoteName,
  samplePitchCurve,
  snapBeat,
} from '../utils/music';
import { formatModalityIoText } from '../utils/modelModalities';
import { type RoleSkillsOverrides } from '../utils/roleSkills';

interface ClipEditorProps {
  track: StudioTrack | null;
  clip: StudioClip | null;
  currentBeat: number;
  bpm: number;
  isRecordingMic: boolean;
  onUpdateClip: (trackId: string, clipId: string, updater: (clip: StudioClip) => StudioClip) => void;
  onPreviewNote: (track: StudioTrack, clip: StudioClip, note: MidiNote) => void;
  onOpenComposeModal: () => void;
  onToggleMicRecord: () => void;
  byokSessionId: string | null;
  byokVault: ByokVaultState;
  activeModel: ActiveAiModelSelection;
  roleSkills?: RoleSkillsOverrides;
  onSelectActiveModel: (sel: ActiveAiModelSelection) => void;
  onOpenSettings: () => void;
}

const KEY_MIN = 36; // C2
const KEY_MAX = 84; // C6
const KEY_HEIGHT = 20;
const KEYBOARD_WIDTH_CLASS = 'w-[44px] sm:w-[56px]';

const LANE_META: { id: ParameterLane; label: string; color: string }[] = [
  { id: 'dynamics', label: 'Dynamics', color: '#10B981' },
  { id: 'breathiness', label: 'Breathiness', color: '#38BDF8' },
  { id: 'tension', label: 'Tension', color: '#F59E0B' },
  { id: 'vibrato', label: 'Vibrato', color: '#8B5CF6' },
  { id: 'air', label: 'Air', color: '#14B8A6' },
];

export const ClipEditor: React.FC<ClipEditorProps> = ({
  track,
  clip,
  currentBeat,
  isRecordingMic,
  onUpdateClip,
  onPreviewNote,
  onOpenComposeModal,
  onToggleMicRecord,
  byokSessionId,
  byokVault,
  activeModel,
  roleSkills,
  onSelectActiveModel,
  onOpenSettings,
}) => {
  const [tool, setTool] = useState<EditorTool>('select');
  const [snap, setSnap] = useState<SnapDivision>(0.25);
  const [ppb, setPpb] = useState(72); // pixels per beat in piano roll
  const [activeLane, setActiveLane] = useState<ParameterLane>('dynamics');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [lyricLoading, setLyricLoading] = useState(false);
  const [lyricError, setLyricError] = useState<string | null>(null);
  const pitchSvgRef = useRef<SVGSVGElement>(null);

  const pitches = useMemo(() => {
    const arr: number[] = [];
    for (let p = KEY_MAX; p >= KEY_MIN; p--) arr.push(p);
    return arr;
  }, []);

  const lyricModelOptions = useMemo(
    () => getAvailableModelSelections(byokVault, 'lyrics'),
    [byokVault]
  );

  if (!track || !clip) {
    return (
      <div className="flex h-[320px] shrink-0 items-center justify-center bg-[#0D1016] text-xs text-[#7F8B9F]">
        Select a vocal or instrument clip on the Canvas above to edit notes, lyrics, and pitch curves.
      </div>
    );
  }

  const totalWidth = Math.max(820, clip.durationBeats * ppb);
  const totalHeight = pitches.length * KEY_HEIGHT;
  const playheadRelBeat = currentBeat - clip.startBeat;
  const selectedNote = clip.notes.find((n) => n.id === selectedNoteId) || null;
  const isVocalTrack = track.kind === 'vocal' || track.kind === 'choir';

  const commitNotes = (updater: (notes: MidiNote[]) => MidiNote[]) => {
    onUpdateClip(track.id, clip.id, (prev) => ({
      ...prev,
      notes: updater(prev.notes),
    }));
  };

  const handleOpenLyrics = () => {
    if (!lyricsOpen) {
      const sorted = [...clip.notes].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
      setLyricsDraft(sorted.map((n) => n.lyric || '').filter(Boolean).join(' '));
      setLyricError(null);
    }
    setLyricsOpen((v) => !v);
  };

  const handleApplyLyrics = () => {
    onUpdateClip(track.id, clip.id, (prev) => ({
      ...prev,
      notes: mapLyricsOntoNotes(prev.notes, lyricsDraft),
    }));
  };

  const handleGenerateLyrics = async () => {
    if (clip.notes.length === 0) return;
    setLyricLoading(true);
    setLyricError(null);
    try {
      const res = await fetch('/api/lyrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(byokSessionId ? { Authorization: `Bearer ${byokSessionId}` } : {}),
        },
        body: JSON.stringify({
          theme: lyricsDraft.trim() || 'midnight sky, city lights, calm hope',
          syllableCount: clip.notes.length,
          language: track.language === 'MIDI' ? 'English' : track.language,
          providerId: activeModel.providerId,
          modelId: activeModel.modelId,
          customSkill: roleSkills?.lyricsSyllables,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLyricError(data.error || 'Could not generate lyrics.');
        return;
      }
      if (Array.isArray(data.syllables) && data.syllables.length > 0) {
        const joined = data.syllables.join(' ');
        setLyricsDraft(joined);
        onUpdateClip(track.id, clip.id, (prev) => ({
          ...prev,
          notes: mapLyricsOntoNotes(prev.notes, joined),
        }));
      }
    } catch {
      setLyricError('Network error reaching AI lyrics endpoint.');
    } finally {
      setLyricLoading(false);
    }
  };

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && tool !== 'pitch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const beat = snapBeat(x / ppb, snap);
    const pitch = KEY_MAX - Math.floor(y / KEY_HEIGHT);

    if (tool === 'pencil') {
      const newNote: MidiNote = {
        id: generateId('n'),
        pitch: Math.max(KEY_MIN, Math.min(KEY_MAX, pitch)),
        startBeat: Math.max(0, Math.min(clip.durationBeats - 0.25, beat)),
        durationBeats: snap > 0 ? Math.max(0.5, snap) : 0.5,
        lyric: isVocalTrack ? 'la' : '',
        velocity: 0.78,
        vibratoDepth: isVocalTrack ? 0.22 : 0,
      };
      commitNotes((notes) => [...notes, newNote]);
      setSelectedNoteId(newNote.id);
      onPreviewNote(track, clip, newNote);
      return;
    }

    if (tool === 'pitch') {
      // Freehand pitch offset drawing relative to closest note under cursor
      const recordPoint = (clientX: number, clientY: number) => {
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const b = Math.max(0, Math.min(clip.durationBeats, Math.round((px / ppb) * 20) / 20));
        const cursorPitch = KEY_MAX - py / KEY_HEIGHT + 0.5;
        const host = clip.notes.find((n) => b >= n.startBeat && b <= n.startBeat + n.durationBeats);
        if (!host) return;
        const offset = Math.max(-3.5, Math.min(3.5, cursorPitch - host.pitch));
        onUpdateClip(track.id, clip.id, (prev) => {
          const filtered = prev.pitchCurve.filter((pt) => Math.abs(pt.beat - b) > 0.08);
          return {
            ...prev,
            pitchCurve: [...filtered, { beat: b, offsetSemitones: offset }].sort((a, z) => a.beat - z.beat),
          };
        });
      };

      recordPoint(e.clientX, e.clientY);
      const onMove = (ev: PointerEvent) => recordPoint(ev.clientX, ev.clientY);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      return;
    }

    setSelectedNoteId(null);
  };

  const handleGridDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const beat = snapBeat((e.clientX - rect.left) / ppb, snap || 0.25);
    const pitch = KEY_MAX - Math.floor((e.clientY - rect.top) / KEY_HEIGHT);
    const newNote: MidiNote = {
      id: generateId('n'),
      pitch: Math.max(KEY_MIN, Math.min(KEY_MAX, pitch)),
      startBeat: Math.max(0, Math.min(clip.durationBeats - 0.5, beat)),
      durationBeats: 0.75,
      lyric: isVocalTrack ? 'ah' : '',
      velocity: 0.78,
      vibratoDepth: isVocalTrack ? 0.25 : 0,
    };
    commitNotes((notes) => [...notes, newNote]);
    setSelectedNoteId(newNote.id);
    onPreviewNote(track, clip, newNote);
  };

  const startNoteDrag = (
    e: React.PointerEvent,
    note: MidiNote,
    mode: 'move' | 'resize' | 'vibrato'
  ) => {
    e.stopPropagation();
    if (tool === 'erase') {
      commitNotes((notes) => notes.filter((n) => n.id !== note.id));
      return;
    }
    const targetEl = e.currentTarget as HTMLElement;
    if (targetEl.setPointerCapture) {
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    }
    setSelectedNoteId(note.id);
    if (mode === 'move') onPreviewNote(track, clip, note);

    const startX = e.clientX;
    const startY = e.clientY;
    const origBeat = note.startBeat;
    const origPitch = note.pitch;
    const origDur = note.durationBeats;
    const origVib = note.vibratoDepth;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (mode === 'move') {
        const nextBeat = snapBeat(origBeat + dx / ppb, snap);
        const nextPitch = Math.max(KEY_MIN, Math.min(KEY_MAX, origPitch - Math.round(dy / KEY_HEIGHT)));
        commitNotes((notes) =>
          notes.map((n) =>
            n.id === note.id
              ? { ...n, startBeat: Math.max(0, Math.min(clip.durationBeats - n.durationBeats, nextBeat)), pitch: nextPitch }
              : n
          )
        );
      } else if (mode === 'resize') {
        const rawDur = origDur + dx / ppb;
        const nextDur = Math.max(0.25, snap > 0 ? Math.round(rawDur / snap) * snap : rawDur);
        commitNotes((notes) =>
          notes.map((n) => (n.id === note.id ? { ...n, durationBeats: Math.min(clip.durationBeats - n.startBeat, nextDur) } : n))
        );
      } else {
        const nextVib = Math.max(0, Math.min(1, origVib - dy / 90));
        commitNotes((notes) =>
          notes.map((n) => (n.id === note.id ? { ...n, vibratoDepth: nextVib } : n))
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleLaneDraw = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const apply = (clientX: number, clientY: number) => {
      const b = Math.max(0, Math.min(clip.durationBeats, Math.round(((clientX - rect.left) / rect.width) * clip.durationBeats * 8) / 8));
      const v = Math.max(0.02, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      onUpdateClip(track.id, clip.id, (prev) => {
        const curr = prev.parameters[activeLane] || [];
        const filtered = curr.filter((pt) => Math.abs(pt.beat - b) > 0.2);
        return {
          ...prev,
          parameters: {
            ...prev.parameters,
            [activeLane]: [...filtered, { beat: b, value: v }].sort((a, z) => a.beat - z.beat),
          },
        };
      });
    };
    apply(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => apply(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Build expressive pitch curve polyline across notes
  const pitchPathD = useMemo(() => {
    if (clip.notes.length === 0) return '';
    const sorted = [...clip.notes].sort((a, b) => a.startBeat - b.startBeat);
    const segments: string[] = [];
    for (const n of sorted) {
      const steps = Math.max(6, Math.ceil(n.durationBeats * 8));
      let d = '';
      for (let i = 0; i <= steps; i++) {
        const frac = i / steps;
        const b = n.startBeat + frac * n.durationBeats;
        const userOffset = samplePitchCurve(clip.pitchCurve, b);
        const vibPhase = Math.sin(frac * n.durationBeats * Math.PI * 5) * (n.vibratoDepth * 0.22 * Math.min(1, frac * 2.2));
        const scoop = i === 0 ? -0.18 : 0;
        const pitchVal = n.pitch + userOffset + vibPhase + scoop;
        const x = b * ppb;
        const y = (KEY_MAX - pitchVal + 0.5) * KEY_HEIGHT;
        d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
      }
      segments.push(d);
    }
    return segments.join(' ');
  }, [clip.notes, clip.pitchCurve, ppb]);

  const laneMeta = LANE_META.find((l) => l.id === activeLane) || LANE_META[0];
  const lanePoints = [...(clip.parameters[activeLane] || [])].sort((a, b) => a.beat - b.beat);
  const lanePath = lanePoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.beat * ppb} ${(1 - pt.value) * 68}`)
    .join(' ');
  const laneArea = lanePoints.length
    ? `${lanePath} L ${lanePoints[lanePoints.length - 1].beat * ppb} 70 L ${lanePoints[0].beat * ppb} 70 Z`
    : '';

  return (
    <section className="flex h-[54%] min-h-[290px] shrink-0 flex-col bg-[#0D1016]">
      {/* Clip Editor Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-[#252C3B] bg-[#11151E] px-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 pr-2 border-r border-[#252C3B]">
            <span
              className="h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: track.color }}
            />
            <span className="text-xs font-medium text-[#E6E9EF] whitespace-nowrap">
              {clip.name}
            </span>
          </div>

          {/* Tool Segmented Controls */}
          <div className="flex items-center gap-0.5 rounded-md border border-[#252C3B] bg-[#0B0D11] p-0.5">
            {(
              [
                { id: 'select', icon: MousePointer2, label: 'Select' },
                { id: 'pencil', icon: Pencil, label: 'Draw Note' },
                { id: 'pitch', icon: Activity, label: 'Pitch Curve' },
                { id: 'vibrato', icon: Waves, label: 'Vibrato' },
                { id: 'erase', icon: Eraser, label: 'Erase' },
              ] as const
            ).map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => setTool(id)}
                title={label}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  tool === id
                    ? 'bg-[#222B3B] text-emerald-300'
                    : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden xl:inline">{label}</span>
              </button>
            ))}
          </div>

          {selectedNote && isVocalTrack && (
            <button
              onClick={() =>
                commitNotes((notes) =>
                  notes.map((n) => (n.id === selectedNote.id ? { ...n, breathBefore: !n.breathBefore } : n))
                )
              }
              title="Toggle breath inhale before selected note"
              className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                selectedNote.breathBefore
                  ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                  : 'border-[#252C3B] bg-[#161B26] text-[#9AA4B6] hover:text-white'
              }`}
            >
              <Wind className="h-3 w-3" />
              BR.
            </button>
          )}

          {selectedNote && (
            <button
              onClick={() => {
                commitNotes((notes) => notes.filter((n) => n.id !== selectedNote.id));
                setSelectedNoteId(null);
              }}
              title="Delete selected note"
              className="flex items-center gap-1 rounded-md border border-[#252C3B] bg-[#161B26] px-2 py-1 text-[11px] text-[#9AA4B6] hover:border-rose-500/50 hover:text-rose-300 transition-colors"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isVocalTrack && (
            <>
              <button
                onClick={handleOpenLyrics}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  lyricsOpen
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-[#2A3344] bg-[#161B26] text-[#C5CCD8] hover:text-white'
                }`}
              >
                <AlignLeft className="h-3 w-3" />
                Lyrics
              </button>

              <button
                onClick={onToggleMicRecord}
                title="Record microphone and transcribe vocal pitch to MIDI notes"
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isRecordingMic
                    ? 'border-rose-500 bg-rose-500/25 text-rose-200'
                    : 'border-[#2A3344] bg-[#161B26] text-[#C5CCD8] hover:text-white'
                }`}
              >
                {isRecordingMic ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3 w-3" />}
                {isRecordingMic ? 'Stop Mic' : 'Vocal to MIDI'}
              </button>
            </>
          )}

          <button
            onClick={onOpenComposeModal}
            className="flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" />
            AI Compose
          </button>

          <select
            aria-label="Snap grid"
            value={snap}
            onChange={(e) => setSnap(Number(e.target.value) as SnapDivision)}
            className="rounded border border-[#252C3B] bg-[#0B0D11] px-1.5 py-1 text-[11px] text-[#C5CCD8] outline-none"
          >
            <option value={0}>Free</option>
            <option value={0.25}>1/16</option>
            <option value={0.5}>1/8</option>
            <option value={1}>1/4</option>
          </select>

          <div className="flex items-center gap-0.5 border-l border-[#252C3B] pl-2">
            <button
              onClick={() => setPpb((v) => Math.max(40, v - 16))}
              aria-label="Zoom out"
              className="rounded p-1 text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setPpb((v) => Math.min(160, v + 16))}
              aria-label="Zoom in"
              className="rounded p-1 text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Lyrics Batch Editor Drawer */}
      {lyricsOpen && (
        <div className="flex flex-col gap-2 border-b border-[#252C3B] bg-[#131823] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#A2AEC2]">
              Enter syllables separated by spaces or hyphens (<span className="font-mono">-</span> holds vowel melisma). Mapped across {clip.notes.length} notes.
            </span>
            <div className="flex items-center gap-2">
              {lyricModelOptions.length > 0 ? (
                <select
                  aria-label="Lyrics AI model"
                  value={
                    lyricModelOptions.some(
                      (o) => `${o.providerId}::${o.modelId}` === `${activeModel.providerId}::${activeModel.modelId}`
                    )
                      ? `${activeModel.providerId}::${activeModel.modelId}`
                      : `${lyricModelOptions[0].providerId}::${lyricModelOptions[0].modelId}`
                  }
                  onChange={(e) => {
                    const found = lyricModelOptions.find(
                      (o) => `${o.providerId}::${o.modelId}` === e.target.value
                    );
                    if (found) onSelectActiveModel(found);
                  }}
                  className="max-w-[170px] rounded border border-[#2C3546] bg-[#0B0D11] px-2 py-1 text-[10px] text-[#C5CCD8] outline-none"
                >
                  {lyricModelOptions.map((opt) => (
                    <option key={`${opt.providerId}::${opt.modelId}`} value={`${opt.providerId}::${opt.modelId}`}>
                      {opt.providerId === 'auto'
                        ? `${opt.label} · Task Failover`
                        : `${opt.label} · ${formatModalityIoText(opt.inputModalities, opt.outputModalities, opt.modelId, {
                            providerId: opt.providerId === 'server-gemini' ? 'gemini' : opt.providerId,
                          })}`}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  onClick={onOpenSettings}
                  className="rounded border border-[#2C3546] bg-[#161B26] px-2 py-1 text-[10px] text-emerald-400 hover:text-emerald-300"
                >
                  Add Key
                </button>
              )}
              <button
                onClick={handleGenerateLyrics}
                disabled={lyricLoading}
                className="flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {lyricLoading ? 'Writing…' : 'Generate Syllables'}
              </button>
              <button
                onClick={handleApplyLyrics}
                className="rounded bg-emerald-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                Apply to Notes
              </button>
            </div>
          </div>
          <input
            type="text"
            value={lyricsDraft}
            onChange={(e) => setLyricsDraft(e.target.value)}
            placeholder="e.g. Sil-ver lights a-cross the sky - hold the qui-et"
            className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
          />
          {lyricError && <p className="text-[11px] text-rose-400">{lyricError}</p>}
        </div>
      )}

      {/* Main Piano Roll Viewport */}
      <div className="relative flex-1 min-h-0 overflow-auto" ref={(el) => {
        // Auto-center scroll vertically near C4 on first render
        if (el && !el.dataset.centered) {
          el.dataset.centered = '1';
          el.scrollTop = (KEY_MAX - 74) * KEY_HEIGHT;
        }
      }}>
        <div className="flex w-max" style={{ height: totalHeight }}>
          {/* Sticky Vertical Piano Keyboard */}
          <div
            className={`sticky left-0 z-20 shrink-0 border-r border-[#252C3B] bg-[#10141C] select-none ${KEYBOARD_WIDTH_CLASS}`}
            style={{ height: totalHeight }}
          >
            {pitches.map((p) => {
              const black = isBlackKey(p);
              const isC = p % 12 === 0;
              return (
                <button
                  key={p}
                  type="button"
                  onPointerDown={() =>
                    onPreviewNote(track, clip, {
                      id: 'preview',
                      pitch: p,
                      startBeat: 0,
                      durationBeats: 0.75,
                      lyric: isVocalTrack ? 'ah' : '',
                      velocity: 0.8,
                      vibratoDepth: 0.15,
                    })
                  }
                  className={`flex w-full items-center justify-end border-b border-[#1D2330] pr-1 sm:pr-1.5 font-mono text-[9px] transition-colors touch-none ${
                    black
                      ? 'bg-[#121620] text-[#647084] hover:bg-[#1D2434] active:bg-[#273146]'
                      : 'bg-[#1F2634] text-[#B8C1D1] hover:bg-[#2A3346] active:bg-[#354159]'
                  } ${isC ? 'font-semibold text-emerald-300' : ''}`}
                  style={{ height: KEY_HEIGHT }}
                >
                  {isC ? midiToNoteName(p) : black ? '' : ''}
                </button>
              );
            })}
          </div>

          {/* Note & Pitch Canvas */}
          <div
            onPointerDown={handleGridPointerDown}
            onDoubleClick={handleGridDoubleClick}
            className={`relative shrink-0 ${
              tool === 'pencil'
                ? 'cursor-crosshair touch-none'
                : tool === 'pitch'
                ? 'cursor-crosshair touch-none'
                : tool === 'erase'
                ? 'cursor-not-allowed'
                : 'cursor-default'
            }`}
            style={{ width: totalWidth, height: totalHeight }}
          >
            {/* Horizontal Pitch Rows */}
            {pitches.map((p) => {
              const black = isBlackKey(p);
              return (
                <div
                  key={p}
                  className={`pointer-events-none w-full border-b border-[#161B26] ${
                    black ? 'bg-[#0B0E14]' : 'bg-[#0F131B]'
                  }`}
                  style={{ height: KEY_HEIGHT }}
                />
              );
            })}

            {/* Vertical Beat Lines */}
            {Array.from({ length: Math.ceil(clip.durationBeats) }).map((_, beatIdx) => (
              <div
                key={beatIdx}
                className={`pointer-events-none absolute top-0 bottom-0 border-l ${
                  beatIdx % 4 === 0 ? 'border-[#252E40]' : 'border-[#181E2B]'
                }`}
                style={{ left: beatIdx * ppb }}
              />
            ))}

            {/* Notes */}
            {clip.notes.map((note) => {
              const top = (KEY_MAX - note.pitch) * KEY_HEIGHT + 1;
              const left = note.startBeat * ppb;
              const width = Math.max(14, note.durationBeats * ppb - 1);
              const selected = note.id === selectedNoteId;

              return (
                <div
                  key={note.id}
                  onPointerDown={(e) =>
                    startNoteDrag(e, note, tool === 'vibrato' ? 'vibrato' : 'move')
                  }
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (isVocalTrack) setEditingNoteId(note.id);
                  }}
                  className={`absolute flex items-center overflow-hidden rounded-[4px] border px-1.5 select-none transition-shadow touch-none ${
                    selected ? 'ring-1 ring-white z-10' : ''
                  }`}
                  style={{
                    top,
                    left,
                    width,
                    height: KEY_HEIGHT - 2,
                    backgroundColor: selected ? `${track.color}CC` : `${track.color}88`,
                    borderColor: selected ? '#FFFFFF' : `${track.color}`,
                  }}
                >
                  {note.breathBefore && (
                    <span className="mr-1 rounded bg-sky-950/80 px-1 text-[8px] font-mono text-sky-300 shrink-0">
                      BR.
                    </span>
                  )}

                  {editingNoteId === note.id ? (
                    <input
                      autoFocus
                      defaultValue={note.lyric}
                      onPointerDown={(e) => e.stopPropagation()}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        commitNotes((notes) =>
                          notes.map((n) => (n.id === note.id ? { ...n, lyric: val || 'ah' } : n))
                        );
                        setEditingNoteId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const val = (e.target as HTMLInputElement).value.trim();
                          commitNotes((notes) =>
                            notes.map((n) => (n.id === note.id ? { ...n, lyric: val || 'ah' } : n))
                          );
                          setEditingNoteId(null);
                        } else if (e.key === 'Escape') {
                          setEditingNoteId(null);
                        }
                      }}
                      className="w-full bg-black/40 px-1 text-[10px] font-medium text-white outline-none"
                    />
                  ) : (
                    <span className="truncate text-[10px] font-medium text-white drop-shadow-sm">
                      {isVocalTrack ? note.lyric || '—' : midiToNoteName(note.pitch)}
                    </span>
                  )}

                  {/* Resize Right Edge (wider on touch screens) */}
                  <div
                    onPointerDown={(e) => startNoteDrag(e, note, 'resize')}
                    className="absolute right-0 top-0 bottom-0 w-3.5 sm:w-2 cursor-ew-resize hover:bg-white/40 active:bg-white/50 touch-none"
                  />
                </div>
              );
            })}

            {/* AI / User Pitch Curve Overlay */}
            {isVocalTrack && pitchPathD && (
              <svg
                ref={pitchSvgRef}
                className="pointer-events-none absolute inset-0"
                width={totalWidth}
                height={totalHeight}
              >
                <path
                  d={pitchPathD}
                  fill="none"
                  stroke={tool === 'pitch' ? '#34D399' : 'rgba(255,255,255,0.75)'}
                  strokeWidth={tool === 'pitch' ? 2.1 : 1.35}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}

            {/* Clip Playhead */}
            {playheadRelBeat >= 0 && playheadRelBeat <= clip.durationBeats && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-emerald-400"
                style={{ left: playheadRelBeat * ppb }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Vocal Parameter Automation Lanes */}
      {isVocalTrack && (
        <div className="flex h-[96px] shrink-0 flex-col border-t border-[#252C3B] bg-[#0F131B]">
          <div className="flex h-7 items-center justify-between border-b border-[#1D2432] px-3">
            <div className="flex items-center gap-1">
              {LANE_META.map((lane) => (
                <button
                  key={lane.id}
                  onClick={() => setActiveLane(lane.id)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    activeLane === lane.id
                      ? 'bg-[#222B3B] text-[#E6E9EF]'
                      : 'text-[#7F8B9F] hover:text-[#D5DAE3]'
                  }`}
                >
                  {lane.label}
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                onUpdateClip(track.id, clip.id, (prev) => ({
                  ...prev,
                  pitchCurve: [],
                }))
              }
              className="text-[10px] text-[#7F8B9F] hover:text-white transition-colors"
            >
              Reset Pitch Curve
            </button>
          </div>
          <div className="flex-1 overflow-x-auto pl-[44px] sm:pl-[56px]">
            <svg
              onPointerDown={handleLaneDraw}
              width={totalWidth}
              height={68}
              className="block cursor-crosshair select-none touch-none"
            >
              <line x1={0} y1={34} x2={totalWidth} y2={34} stroke="#1D2432" strokeDasharray="3 3" />
              {laneArea && (
                <path d={laneArea} fill={laneMeta.color} fillOpacity={0.14} />
              )}
              {lanePath && (
                <path d={lanePath} fill="none" stroke={laneMeta.color} strokeWidth={1.8} />
              )}
              {lanePoints.map((pt, i) => (
                <circle
                  key={i}
                  cx={pt.beat * ppb}
                  cy={(1 - pt.value) * 68}
                  r={3}
                  fill={laneMeta.color}
                />
              ))}
              {playheadRelBeat >= 0 && playheadRelBeat <= clip.durationBeats && (
                <line
                  x1={playheadRelBeat * ppb}
                  y1={0}
                  x2={playheadRelBeat * ppb}
                  y2={68}
                  stroke="#34D399"
                  strokeWidth={1.2}
                />
              )}
            </svg>
          </div>
        </div>
      )}
    </section>
  );
};
