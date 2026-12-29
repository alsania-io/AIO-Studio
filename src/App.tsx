import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, Sparkles, Users } from 'lucide-react';
import {
  ChordBlock,
  MidiDeviceSummary,
  MidiNote,
  StudioClip,
  StudioProject,
  StudioTrack,
  TrackFX,
  TrackKind,
  VoiceProfile,
} from './types/studio';
import { DEFAULT_FX, createDemoProject, createFlatParameters } from './data/demoProject';
import { getVoiceById } from './data/voices';
import { studioAudio } from './audio/engine';
import { chordSymbolToMidi, generateId, mapLyricsOntoNotes, secondsToBeats } from './utils/music';
import { exportProjectToMidi, parseMidiFile } from './utils/midi';
import { renderProjectToWav } from './utils/wavExport';
import { extractNotesFromAudioBuffer, extractWaveformPeaks } from './utils/pitchDetect';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { TopBar } from './components/TopBar';
import { AppShellNav } from './components/AppShellNav';
import { HomePage } from './components/HomePage';
import { ProjectsPage } from './components/ProjectsPage';
import { NewProjectSheet } from './components/NewProjectSheet';
import { CanvasTimeline } from './components/CanvasTimeline';
import { ClipEditor } from './components/ClipEditor';
import { InspectorPanel, InspectorTab } from './components/InspectorPanel';
import { ComposeModal } from './components/ComposeModal';
import { LinuxDesktopModal } from './components/LinuxDesktopModal';
import { AceMusicModal, AceMusicStatusState } from './components/AceMusicModal';
import { AceMusicPage } from './components/AceMusicPage';
import { StudioSyncPage } from './components/StudioSyncPage';
import { StemCommitPayload, StemSeparatorModal } from './components/StemSeparatorModal';
import { SettingsPage } from './components/SettingsPage';
import {
  ActiveAiModelSelection,
  ByokVaultState,
  SERVER_GEMINI_SELECTION,
} from './types/byok';
import {
  StudioSyncState,
  loadStudioSyncState,
  saveStudioSyncState,
} from './types/studioSync';
import {
  AppView,
  DEFAULT_LIBRARY_META,
  DEFAULT_STUDIO_PREFERENCES,
  FullLibraryBundle,
  LibraryMeta,
  ProjectEnvelope,
  ProjectStatus,
  StudioPreferences,
  SyncDiffItem,
  computeProjectChecksum,
  computeProjectPreview,
  getMissingAudioClips,
  loadPreferences,
  restoreEnvelopeFromTrash,
  savePreferences,
  trashEnvelope,
  wrapProjectEnvelope,
} from './types/library';
import {
  StorageHealthInfo,
  StorageQuotaError,
  buildFullLibraryBundle,
  checkStorageHealth,
  deleteAudioBlobsForProject,
  deleteLegacyLocalStorageKey,
  deleteProjectRecord,
  deleteTrashRecord,
  getAudioBlob,
  hydrateAndMigrateLibrary,
  importFullLibraryBundle,
  inspectSyncFolder,
  isFolderSyncSupported,
  pickSyncFolder,
  putMeta,
  putProject,
  putTrash,
  saveAudioBlob,
  syncWithFolder,
} from './storage/indexedDb';
import { CreateSongInput, createSongProject } from './utils/projectFactory';

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const dataBytes = numFrames * numCh * 2;
  const arrayBuf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(arrayBuf);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i] || 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [prefs, setPrefs] = useState<StudioPreferences>(() => loadPreferences());
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState(false);
  const [projects, setProjects] = useState<ProjectEnvelope[]>([]);
  const [trash, setTrash] = useState<ProjectEnvelope[]>([]);
  const [audioIds, setAudioIds] = useState<Set<string>>(() => new Set());
  const [meta, setMeta] = useState<LibraryMeta>(DEFAULT_LIBRARY_META);
  const [storageHealth, setStorageHealth] = useState<StorageHealthInfo>({
    supported: false,
    persisted: false,
    usageBytes: 0,
    quotaBytes: 0,
  });

  const [project, setProject] = useState<StudioProject>(() => createDemoProject());
  const [history, setHistory] = useState<StudioProject[]>([]);
  const [future, setFuture] = useState<StudioProject[]>([]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => project.tracks[0]?.id || '');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => project.tracks[0]?.clips[0]?.id || null
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [isRecordingMic, setIsRecordingMic] = useState(false);

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('voices');
  const [composeOpen, setComposeOpen] = useState(false);
  const [linuxModalOpen, setLinuxModalOpen] = useState(false);
  const [aceMusicOpen, setAceMusicOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>(() => loadPreferences().startupView);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] = useState<'models' | 'workspace' | 'audio' | 'accounts' | 'data'>('models');
  const [studioSyncState, setStudioSyncState] = useState<StudioSyncState>(loadStudioSyncState);
  const [syncRuntimeTokens, setSyncRuntimeTokens] = useState<Record<string, string>>({});
  const [stemModalOpen, setStemModalOpen] = useState(false);
  const [stemTargetTrackId, setStemTargetTrackId] = useState<string | null>(null);
  const [aceSessionId, setAceSessionId] = useState<string | null>(null);
  const [aceMusicStatus, setAceMusicStatus] = useState<AceMusicStatusState>({
    connected: false,
    source: 'none',
    providerId: 'acemusic',
    baseUrl: 'https://api.acemusic.ai',
    models: [],
  });
  const [byokSessionId, setByokSessionId] = useState<string | null>(null);
  const [byokVault, setByokVault] = useState<ByokVaultState>({
    providers: [],
    connections: [],
    serverGeminiConfigured: false,
  });
  const [activeAiModel, setActiveAiModel] = useState<ActiveAiModelSelection>(SERVER_GEMINI_SELECTION);

  // Phase 3A Folder Sync runtime handle
  const [syncFolderHandle, setSyncFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderSyncBusy, setFolderSyncBusy] = useState(false);
  const [syncDiffs, setSyncDiffs] = useState<SyncDiffItem[]>([]);

  const [midiDevices, setMidiDevices] = useState<MidiDeviceSummary[]>([]);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);

  const [trackLevels, setTrackLevels] = useState<Record<string, number>>({});
  const [masterLevel, setMasterLevel] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const reimportTargetRef = useRef<{ trackId: string; clipId: string; audioId: string } | null>(null);
  const reimportInputRef = useRef<HTMLInputElement>(null);
  const quickImportInputRef = useRef<HTMLInputElement>(null);
  const hydratedRef = useRef(false);
  const projectRef = useRef<StudioProject>(project);
  useEffect(() => {
    projectRef.current = project;
  }, [project]);
  const lastSavedPairRef = useRef<{ project: StudioProject; audioIds: Set<string> } | null>(null);
  const projectsRef = useRef<ProjectEnvelope[]>(projects);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  const notify = useCallback((msg: string, undo?: () => void) => {
    setToast({ msg, undo });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), undo ? 6500 : 3500);
  }, []);

  const handleStorageFailure = useCallback((err: unknown) => {
    const quota = err instanceof StorageQuotaError;
    setIsQuotaError(quota);
    setStorageError(
      err instanceof Error
        ? err.message
        : 'Browser storage operation failed. Export a backup to protect your work.'
    );
  }, []);

  // Persist tiny UI preferences only to localStorage
  const updatePrefs = useCallback((patch: Partial<StudioPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  // Reflect reduced motion override on document root
  useEffect(() => {
    document.documentElement.setAttribute('data-reduced-motion', prefs.reducedMotion ? 'true' : 'false');
  }, [prefs.reducedMotion]);

  // Rehydrate audio blobs from IndexedDB for the active project
  const hydrateAudioForProject = useCallback(async (proj: StudioProject, knownAudioIds: Set<string>) => {
    for (const track of proj.tracks) {
      if (track.kind !== 'audio') continue;
      for (const clip of track.clips) {
        if (!clip.audioId || !knownAudioIds.has(clip.audioId)) continue;
        if (studioAudio.getAudioBuffer(clip.audioId)) continue;
        try {
          const rec = await getAudioBlob(clip.audioId);
          if (!rec) continue;
          const file = new File([rec.blob], rec.fileName || clip.audioFileName || 'audio.wav', {
            type: rec.mimeType || rec.blob.type || 'audio/wav',
          });
          await studioAudio.decodeAudioFile(clip.audioId, file);
        } catch {
          // Missing or undecodable blob stays flagged for re-import
        }
      }
    }
  }, []);

  const refreshLibrary = useCallback(async () => {
    setLibraryLoading(true);
    setStorageError(null);
    setIsQuotaError(false);
    try {
      const res = await hydrateAndMigrateLibrary();
      setProjects(res.projects);
      setTrash(res.trash);
      setAudioIds(res.audioIds);
      setMeta(res.meta);
      setStorageHealth(res.storageHealth);

      const activeCandidate =
        [...res.projects]
          .filter((p) => p.status !== 'archived')
          .sort((a, b) => Date.parse(b.openedAt || b.updatedAt) - Date.parse(a.openedAt || a.updatedAt))[0] ||
        res.projects[0];

      if (activeCandidate) {
        lastSavedPairRef.current = { project: activeCandidate.project, audioIds: res.audioIds };
        setProject(activeCandidate.project);
        setSelectedTrackId(activeCandidate.project.tracks[0]?.id || '');
        setSelectedClipId(activeCandidate.project.tracks[0]?.clips[0]?.id || null);
        void hydrateAudioForProject(activeCandidate.project, res.audioIds);
      } else {
        lastSavedPairRef.current = { project: projectRef.current, audioIds: res.audioIds };
      }
      hydratedRef.current = true;
    } catch (err) {
      handleStorageFailure(err);
    } finally {
      setLibraryLoading(false);
    }
  }, [handleStorageFailure, hydrateAudioForProject]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  // Persist active project into IndexedDB ONLY (zero dual writes to legacy localStorage key)
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (
      lastSavedPairRef.current &&
      lastSavedPairRef.current.project === project &&
      lastSavedPairRef.current.audioIds === audioIds
    ) {
      return;
    }
    const id = window.setTimeout(() => {
      lastSavedPairRef.current = { project, audioIds };
      const now = new Date().toISOString();
      const updatedProject: StudioProject = { ...project, updatedAt: now };
      const existing = projectsRef.current.find((e) => e.id === updatedProject.id);
      const nextEnv: ProjectEnvelope = {
        ...(existing || wrapProjectEnvelope(updatedProject, { availableAudioIds: audioIds })),
        id: updatedProject.id,
        project: updatedProject,
        updatedAt: now,
        checksum: computeProjectChecksum(updatedProject),
        preview: computeProjectPreview(updatedProject, audioIds),
      };
      putProject(nextEnv).catch(handleStorageFailure);
      setProjects((prev) => {
        if (!prev.some((e) => e.id === nextEnv.id)) return [nextEnv, ...prev];
        return prev.map((e) => (e.id === nextEnv.id ? nextEnv : e));
      });
    }, 350);
    return () => window.clearTimeout(id);
  }, [project, audioIds, handleStorageFailure]);

  // Persist non-secret Studio Sync model definitions & drafts locally
  useEffect(() => {
    const id = window.setTimeout(() => {
      saveStudioSyncState(studioSyncState);
    }, 300);
    return () => window.clearTimeout(id);
  }, [studioSyncState]);

  // Sync live audio parameters to Web Audio buses
  useEffect(() => {
    studioAudio.syncProject(project);
  }, [project]);

  // Animate live track & master level meters while playing
  useEffect(() => {
    if (!isPlaying) {
      setTrackLevels({});
      setMasterLevel(0);
      return;
    }
    const id = window.setInterval(() => {
      const levels: Record<string, number> = {};
      for (const t of project.tracks) {
        levels[t.id] = studioAudio.getTrackLevel(t.id);
      }
      setTrackLevels(levels);
      setMasterLevel(studioAudio.getMasterLevel());
    }, 65);
    return () => window.clearInterval(id);
  }, [isPlaying, project.tracks]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      studioAudio.stop();
    };
  }, []);

  // Check if ACEMUSIC_API_KEY is configured server-side
  const refreshAceMusicStatus = useCallback(async (overrideSessionId?: string | null) => {
    const activeId = overrideSessionId !== undefined ? overrideSessionId : aceSessionId;
    try {
      const res = await fetch('/api/acemusic/status', {
        headers: activeId ? { Authorization: `Bearer ${activeId}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      setAceMusicStatus({
        connected: Boolean(data.connected),
        source: data.source || 'none',
        providerId: data.providerId || 'acemusic',
        baseUrl: data.baseUrl || 'https://api.acemusic.ai',
        models: Array.isArray(data.models) ? data.models : [],
        error: data.error,
      });
    } catch {
      // Leave current state untouched on transient failure
    }
  }, [aceSessionId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/acemusic/status');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setAceMusicStatus({
          connected: Boolean(data.connected),
          source: data.source || 'none',
          providerId: data.providerId || 'acemusic',
          baseUrl: data.baseUrl || 'https://api.acemusic.ai',
          models: Array.isArray(data.models) ? data.models : [],
          error: data.error,
        });
      } catch {
        // Leave initial state untouched on transient error
      }
    })();
    (async () => {
      try {
        const res = await fetch('/api/byok/status');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setByokVault({
          providers: Array.isArray(data.providers) ? data.providers : [],
          connections: Array.isArray(data.connections) ? data.connections : [],
          serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
        });
      } catch {
        // Leave initial state untouched on transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const commitProject = useCallback((updater: (prev: StudioProject) => StudioProject, recordUndo = true) => {
    setProject((prev) => {
      const next = updater(prev);
      if (recordUndo) {
        setHistory((h) => [...h.slice(-29), prev]);
        setFuture([]);
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [project, ...f.slice(0, 29)]);
      setProject(previous);
      return h.slice(0, -1);
    });
  }, [project]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-29), project]);
      setProject(next);
      return f.slice(1);
    });
  }, [project]);

  const selectedTrack = useMemo(
    () => project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0] || null,
    [project.tracks, selectedTrackId]
  );

  const selectedClip = useMemo(() => {
    if (!selectedTrack) return null;
    return selectedTrack.clips.find((c) => c.id === selectedClipId) || selectedTrack.clips[0] || null;
  }, [selectedTrack, selectedClipId]);

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      studioAudio.stop();
      setIsPlaying(false);
    } else {
      studioAudio.setMetronome(metronomeEnabled);
      studioAudio.start(project, currentBeat, (beat) => {
        setCurrentBeat(beat);
      });
      setIsPlaying(true);
    }
  }, [isPlaying, metronomeEnabled, project, currentBeat]);

  const handleStop = useCallback(() => {
    studioAudio.stop();
    setIsPlaying(false);
    setCurrentBeat(0);
  }, []);

  const handleSeek = useCallback(
    (beat: number) => {
      setCurrentBeat(beat);
      if (isPlaying) {
        studioAudio.start(project, beat, (b) => setCurrentBeat(b));
      }
    },
    [isPlaying, project]
  );

  // Global DAW Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayPause();
      } else if (e.code === 'Home') {
        e.preventDefault();
        handleSeek(0);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePlayPause, handleSeek, handleUndo, handleRedo]);

  // Web MIDI API Hardware Controller Connection (Linux ALSA / PipeWire via browser)
  const requestMidiAccess = useCallback(async () => {
    setMidiError(null);
    const nav = navigator as Navigator & {
      requestMIDIAccess?: () => Promise<{
        inputs: Map<string, { id: string; name?: string; manufacturer?: string; state: string; onmidimessage: ((ev: { data: Uint8Array }) => void) | null }>;
      }>;
    };
    if (!nav.requestMIDIAccess) {
      setMidiError('Web MIDI API is unavailable in this browser. Use Chromium or Google Chrome on Linux for hardware MIDI.');
      return;
    }
    try {
      const access = await nav.requestMIDIAccess();
      const list: MidiDeviceSummary[] = [];
      access.inputs.forEach((input) => {
        list.push({
          id: input.id,
          name: input.name || 'MIDI Input',
          manufacturer: input.manufacturer || '',
          state: input.state,
        });
        input.onmidimessage = (ev) => {
          if (!ev.data || ev.data.length < 3) return;
          const [status, pitch, vel] = ev.data;
          const cmd = status & 0xf0;
          if (cmd === 0x90 && vel > 0 && selectedTrack && selectedClip) {
            studioAudio.previewNote(
              selectedTrack,
              selectedClip,
              {
                id: 'midi-live',
                pitch,
                startBeat: 0,
                durationBeats: 0.75,
                lyric: selectedTrack.kind === 'vocal' || selectedTrack.kind === 'choir' ? 'ah' : '',
                velocity: vel / 127,
                vibratoDepth: 0.2,
              },
              project.bpm
            );
          }
        };
      });
      setMidiDevices(list);
      notify(list.length > 0 ? `Connected ${list.length} MIDI input device(s).` : 'No MIDI devices detected.');
    } catch {
      setMidiError('MIDI permission was denied or no ALSA/PipeWire MIDI service is running.');
    }
  }, [selectedTrack, selectedClip, project.bpm, notify]);

  const handleToggleMetronome = () => {
    const next = !metronomeEnabled;
    setMetronomeEnabled(next);
    studioAudio.setMetronome(next);
  };

  const handleSelectClip = (trackId: string, clipId: string) => {
    setSelectedTrackId(trackId);
    setSelectedClipId(clipId);
  };

  const handleAddTrack = (kind: TrackKind, voiceId?: string) => {
    const voice = getVoiceById(voiceId || (kind === 'choir' ? 'solstice-choir' : 'elena-soprano'));
    const trackId = generateId('trk');
    const clipId = generateId('clip');
    const newTrack: StudioTrack = {
      id: trackId,
      name: voice.name,
      kind,
      voiceId: voice.id,
      voiceMix: { secondaryVoiceId: null, blend: 0 },
      language: kind === 'vocal' || kind === 'choir' ? 'English' : 'MIDI',
      color: voice.accentColor,
      volume: 0.75,
      pan: 0,
      muted: false,
      solo: false,
      unison: kind === 'choir',
      breathOffset: 0,
      tensionOffset: 0,
      fx: { ...DEFAULT_FX },
      clips:
        kind === 'audio'
          ? []
          : [
              {
                id: clipId,
                trackId,
                name: `${voice.name} Clip`,
                startBeat: 0,
                durationBeats: 16,
                color: voice.accentColor,
                notes: [],
                parameters: createFlatParameters(16),
                pitchCurve: [],
              },
            ],
    };
    commitProject((prev) => ({
      ...prev,
      tracks: [...prev.tracks, newTrack],
    }));
    setSelectedTrackId(trackId);
    setSelectedClipId(kind === 'audio' ? null : clipId);
    notify(`Added ${voice.name} track.`);
  };

  const handleImportAudioFile = async (file: File) => {
    try {
      const audioId = generateId('aud');
      const buffer = await studioAudio.decodeAudioFile(audioId, file);
      // Persist binary audio blob in IndexedDB keyed by clip.audioId (zero StudioProject format change)
      try {
        await saveAudioBlob({
          audioId,
          projectId: project.id,
          mimeType: file.type || 'audio/wav',
          fileName: file.name,
          sizeBytes: file.size,
          blob: file,
          updatedAt: new Date().toISOString(),
        });
        setAudioIds((prev) => {
          const next = new Set(prev);
          next.add(audioId);
          return next;
        });
      } catch (err) {
        handleStorageFailure(err);
      }
      const peaks = extractWaveformPeaks(buffer, 180);
      const durationBeats = Math.max(2, Math.round(secondsToBeats(buffer.duration, project.bpm) * 2) / 2);

      const trackId = generateId('trk');
      const clipId = generateId('clip');
      const audioTrack: StudioTrack = {
        id: trackId,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 22),
        kind: 'audio',
        voiceId: 'elena-soprano',
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: 'PCM',
        color: '#2DD4BF',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.1, delay: 0 },
        clips: [
          {
            id: clipId,
            trackId,
            name: file.name,
            startBeat: 0,
            durationBeats,
            color: '#2DD4BF',
            notes: [],
            parameters: createFlatParameters(durationBeats),
            pitchCurve: [],
            audioId,
            waveform: peaks,
            audioFileName: file.name,
            audioDurationSec: buffer.duration,
          },
        ],
      };

      commitProject((prev) => ({
        ...prev,
        totalBars: Math.max(prev.totalBars, Math.ceil(durationBeats / 4)),
        tracks: [...prev.tracks, audioTrack],
      }));
      setSelectedTrackId(trackId);
      setSelectedClipId(clipId);
      notify(`Imported "${file.name}" and saved audio durably in IndexedDB.`);
    } catch {
      notify('Could not decode audio file. Try WAV, MP3, OGG, or FLAC.');
    }
  };

  const handleCommitStems = useCallback(
    (payload: StemCommitPayload) => {
      const vocalAudioId = generateId('aud-voc');
      const instAudioId = generateId('aud-inst');
      studioAudio.registerAudioBuffer(vocalAudioId, payload.vocalsBuffer);
      studioAudio.registerAudioBuffer(instAudioId, payload.accompanimentBuffer);
      const nowIso = new Date().toISOString();
      const vocBlob = audioBufferToWavBlob(payload.vocalsBuffer);
      const instBlob = audioBufferToWavBlob(payload.accompanimentBuffer);
      Promise.all([
        saveAudioBlob({
          audioId: vocalAudioId,
          projectId: project.id,
          mimeType: 'audio/wav',
          fileName: `${payload.baseName}-vocals.wav`,
          sizeBytes: vocBlob.size,
          blob: vocBlob,
          updatedAt: nowIso,
        }),
        saveAudioBlob({
          audioId: instAudioId,
          projectId: project.id,
          mimeType: 'audio/wav',
          fileName: `${payload.baseName}-accompaniment.wav`,
          sizeBytes: instBlob.size,
          blob: instBlob,
          updatedAt: nowIso,
        }),
      ])
        .then(() => {
          setAudioIds((prev) => {
            const next = new Set(prev);
            next.add(vocalAudioId);
            next.add(instAudioId);
            return next;
          });
        })
        .catch(handleStorageFailure);

      const vocalTrackId = generateId('trk');
      const vocalClipId = generateId('clip');
      const instTrackId = generateId('trk');
      const instClipId = generateId('clip');
      const shortName = payload.baseName.slice(0, 15);

      const vocalTrack: StudioTrack = {
        id: vocalTrackId,
        name: `${shortName} · Vocals`,
        kind: 'audio',
        voiceId: 'elena-soprano',
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: 'PCM',
        color: '#10B981',
        volume: 0.9,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.12, delay: 0 },
        clips: [
          {
            id: vocalClipId,
            trackId: vocalTrackId,
            name: `${payload.baseName} (Vocals)`,
            startBeat: payload.startBeat,
            durationBeats: payload.durationBeats,
            color: '#10B981',
            notes: [],
            parameters: createFlatParameters(payload.durationBeats),
            pitchCurve: [],
            audioId: vocalAudioId,
            waveform: payload.vocalsPeaks,
            audioFileName: `${payload.baseName}-vocals.wav`,
            audioDurationSec: payload.audioDurationSec,
          },
        ],
      };

      const instTrack: StudioTrack = {
        id: instTrackId,
        name: `${shortName} · Inst`,
        kind: 'audio',
        voiceId: 'chorus-strings',
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: 'PCM',
        color: '#38BDF8',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX, reverb: 0.08, delay: 0 },
        clips: [
          {
            id: instClipId,
            trackId: instTrackId,
            name: `${payload.baseName} (Accompaniment)`,
            startBeat: payload.startBeat,
            durationBeats: payload.durationBeats,
            color: '#38BDF8',
            notes: [],
            parameters: createFlatParameters(payload.durationBeats),
            pitchCurve: [],
            audioId: instAudioId,
            waveform: payload.accompanimentPeaks,
            audioFileName: `${payload.baseName}-accompaniment.wav`,
            audioDurationSec: payload.audioDurationSec,
          },
        ],
      };

      const tracksToAdd: StudioTrack[] = [vocalTrack, instTrack];
      let transcribedCount = 0;
      let focusTrackId = vocalTrackId;
      let focusClipId = vocalClipId;

      if (payload.alsoTranscribeMidi) {
        const extracted = extractNotesFromAudioBuffer(payload.vocalsBuffer, project.bpm);
        transcribedCount = extracted.length;
        if (extracted.length > 0) {
          const midiTrackId = generateId('trk');
          const midiClipId = generateId('clip');
          const midiTrack: StudioTrack = {
            id: midiTrackId,
            name: `${shortName} · Vocal MIDI`,
            kind: 'vocal',
            voiceId: 'elena-soprano',
            voiceMix: { secondaryVoiceId: null, blend: 0 },
            language: 'English',
            color: '#A78BFA',
            volume: 0.82,
            pan: 0,
            muted: false,
            solo: false,
            unison: false,
            breathOffset: 0,
            tensionOffset: 0,
            fx: { ...DEFAULT_FX },
            clips: [
              {
                id: midiClipId,
                trackId: midiTrackId,
                name: `${payload.baseName} (MIDI)`,
                startBeat: payload.startBeat,
                durationBeats: payload.durationBeats,
                color: '#A78BFA',
                notes: extracted,
                parameters: createFlatParameters(payload.durationBeats),
                pitchCurve: [],
              },
            ],
          };
          tracksToAdd.push(midiTrack);
          focusTrackId = midiTrackId;
          focusClipId = midiClipId;
        }
      }

      commitProject((prev) => ({
        ...prev,
        totalBars: Math.max(prev.totalBars, Math.ceil((payload.startBeat + payload.durationBeats) / 4)),
        tracks: [
          ...prev.tracks.map((t) =>
            payload.muteOriginal && payload.sourceTrackId && t.id === payload.sourceTrackId
              ? { ...t, muted: true }
              : t
          ),
          ...tracksToAdd,
        ],
      }));

      setSelectedTrackId(focusTrackId);
      setSelectedClipId(focusClipId);

      if (payload.alsoTranscribeMidi) {
        notify(
          transcribedCount > 0
            ? `Added vocal & accompaniment stems + transcribed ${transcribedCount} MIDI note(s).`
            : 'Added vocal & accompaniment stems (no clear sung melody detected for MIDI).'
        );
      } else {
        notify(`Separated "${payload.baseName}" into Vocals and Accompaniment tracks.`);
      }
    },
    [commitProject, project.bpm, project.id, handleStorageFailure, notify]
  );

  const handleImportMidiFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = parseMidiFile(bytes);
      if (parsed.notes.length === 0) {
        notify('No playable notes found in MIDI file.');
        return;
      }
      const maxBeat = Math.max(8, ...parsed.notes.map((n) => n.startBeat + n.durationBeats));
      const clipDuration = Math.ceil(maxBeat / 4) * 4;
      const trackId = generateId('trk');
      const clipId = generateId('clip');
      const track: StudioTrack = {
        id: trackId,
        name: parsed.trackName.slice(0, 22),
        kind: 'vocal',
        voiceId: 'elena-soprano',
        voiceMix: { secondaryVoiceId: null, blend: 0 },
        language: 'English',
        color: '#34D399',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        unison: false,
        breathOffset: 0,
        tensionOffset: 0,
        fx: { ...DEFAULT_FX },
        clips: [
          {
            id: clipId,
            trackId,
            name: file.name.replace(/\.[^.]+$/, ''),
            startBeat: 0,
            durationBeats: clipDuration,
            color: '#34D399',
            notes: parsed.notes,
            parameters: createFlatParameters(clipDuration),
            pitchCurve: [],
          },
        ],
      };

      commitProject((prev) => ({
        ...prev,
        bpm: parsed.bpm >= 40 && parsed.bpm <= 220 ? parsed.bpm : prev.bpm,
        totalBars: Math.max(prev.totalBars, Math.ceil(clipDuration / 4)),
        tracks: [...prev.tracks, track],
      }));
      setSelectedTrackId(trackId);
      setSelectedClipId(clipId);
      notify(`Imported ${parsed.notes.length} MIDI notes from "${file.name}".`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to parse MIDI file.');
    }
  };

  const handleToggleMicRecord = async () => {
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      setIsRecordingMic(false);
      return;
    }
    if (!selectedTrack || !selectedClip) {
      notify('Select a vocal clip first to capture Vocal-to-MIDI.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      micChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const blob = new Blob(micChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          const ctx = studioAudio.ensureContext();
          const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
          const extracted = extractNotesFromAudioBuffer(buf, project.bpm);
          if (extracted.length === 0) {
            notify('No clear sung melody detected. Try singing louder near your microphone.');
            return;
          }
          commitProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.id === selectedTrack.id
                ? {
                    ...t,
                    clips: t.clips.map((c) =>
                      c.id === selectedClip.id
                        ? { ...c, notes: extracted }
                        : c
                    ),
                  }
                : t
            ),
          }));
          notify(`Vocal-to-MIDI transcribed ${extracted.length} note(s).`);
        } catch {
          notify('Could not process recorded microphone audio.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingMic(true);
      notify('Recording microphone… sing a melody and click Stop Mic.');
    } catch {
      notify('Microphone access was denied.');
    }
  };

  const handleExportWav = async () => {
    setIsExportingWav(true);
    try {
      const blob = await renderProjectToWav(project, studioAudio.decodedAudioBuffers, 44100);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'acestudio-mix'}.wav`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Bounced 16-bit stereo WAV mixdown.');
    } catch {
      notify('WAV bounce failed.');
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleExportMidi = () => {
    const bytes = exportProjectToMidi(project);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'acestudio-session'}.mid`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported multi-track MIDI (.mid) with lyrics.');
  };

  const exportSingleProjectById = useCallback(
    (targetId: string) => {
      const env =
        projects.find((p) => p.id === targetId) ||
        trash.find((p) => p.id === targetId);
      const targetProj = env ? env.project : project;
      const blob = new Blob([JSON.stringify(targetProj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${targetProj.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.aceproj`;
      a.click();
      URL.revokeObjectURL(url);
      // Lock 4: Single .aceproj export records lastSingleProjectExportAt ONLY (never unlocks legacy key deletion)
      const nextMeta: LibraryMeta = { ...meta, lastSingleProjectExportAt: new Date().toISOString() };
      setMeta(nextMeta);
      putMeta(nextMeta).catch(() => {});
      notify(`Exported "${targetProj.name}.aceproj".`);
    },
    [projects, trash, project, meta, notify]
  );

  const handleSaveProjectFile = () => exportSingleProjectById(project.id);

  const handleExportFullBundle = useCallback(async () => {
    try {
      const bundle = await buildFullLibraryBundle();
      const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aio-studio-full-library-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      // Lock 4: ONLY full library bundle export unlocks legacy key removal
      const nextMeta: LibraryMeta = { ...meta, lastFullLibraryExportAt: bundle.exportedAt };
      setMeta(nextMeta);
      await putMeta(nextMeta);
      notify(`Exported full library bundle (${bundle.projects.length} projects, ${bundle.audioManifest.length} audio files).`);
    } catch (err) {
      handleStorageFailure(err);
      notify('Could not export full library bundle.');
    }
  }, [meta, handleStorageFailure, notify]);

  const handleImportFullBundleFile = useCallback(
    async (file: File) => {
      try {
        const parsed = JSON.parse(await file.text()) as FullLibraryBundle;
        const result = await importFullLibraryBundle(parsed, 'merge');
        await refreshLibrary();
        notify(`Imported ${result.importedProjects} project(s) and ${result.importedAudio} audio file(s).`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Invalid library bundle file.');
      }
    },
    [refreshLibrary, notify]
  );

  const handleOpenProjectFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as StudioProject;
      if (!Array.isArray(parsed.tracks)) throw new Error('Invalid project file.');
      const imported: StudioProject = {
        ...parsed,
        id: parsed.id || generateId('proj'),
        updatedAt: new Date().toISOString(),
      };
      const env = wrapProjectEnvelope(imported, {
        status: 'in-progress',
        creationMode: 'import',
        availableAudioIds: audioIds,
      });
      await putProject(env);
      setProjects((prev) => [env, ...prev.filter((p) => p.id !== env.id)]);
      setProject(imported);
      setSelectedTrackId(imported.tracks[0]?.id || '');
      setSelectedClipId(imported.tracks[0]?.clips[0]?.id || null);
      setActiveView('studio');
      void hydrateAudioForProject(imported, audioIds);
      notify(`Imported "${imported.name}" into Projects.`);
    } catch (err) {
      if (err instanceof StorageQuotaError) handleStorageFailure(err);
      else notify('Could not open .aceproj file.');
    }
  };

  const handleQuickImportAnyFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.aceproj') || lower.endsWith('.json')) {
      await handleOpenProjectFile(file);
    } else if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
      await handleImportMidiFile(file);
      setActiveView('studio');
    } else {
      await handleImportAudioFile(file);
      setActiveView('studio');
    }
  };

  // Shared Lock 2 creation flow used by BOTH Home ("Create Song") and Projects ("+ New Project")
  const handleSharedCreateSong = useCallback(
    async (input: CreateSongInput) => {
      studioAudio.stop();
      setIsPlaying(false);
      const result = await createSongProject({
        ...input,
        defaultBpm: prefs.defaultNewBpm,
        defaultKey: prefs.defaultNewKey,
        syncState: studioSyncState,
        runtimeTokens: syncRuntimeTokens,
        byokSessionId,
      });
      const env = wrapProjectEnvelope(result.project, {
        status: 'draft',
        creationMode: result.creationMode,
        ideaPrompt: result.ideaPrompt,
        stylePrompt: result.stylePrompt,
        lyricsDraft: result.lyricsDraft,
        availableAudioIds: audioIds,
      });
      try {
        await putProject(env);
      } catch (err) {
        handleStorageFailure(err);
      }
      lastSavedPairRef.current = { project: result.project, audioIds };
      setProjects((prev) => [env, ...prev]);
      setProject(result.project);
      setHistory([]);
      setFuture([]);
      setSelectedTrackId(result.project.tracks[0]?.id || '');
      setSelectedClipId(result.project.tracks[0]?.clips[0]?.id || null);
      setCurrentBeat(0);

      if (result.lyricsDraft || result.stylePrompt) {
        setStudioSyncState((prev) => ({
          ...prev,
          lyrics: result.lyricsDraft || prev.lyrics,
          stylePrompt: result.stylePrompt || prev.stylePrompt,
        }));
      }

      setActiveView(result.targetView);
      notify(result.notice);
    },
    [prefs.defaultNewBpm, prefs.defaultNewKey, studioSyncState, syncRuntimeTokens, byokSessionId, audioIds, handleStorageFailure, notify]
  );

  const handleOpenProjectById = useCallback(
    (id: string, target: 'studio' | 'write') => {
      const env = projects.find((p) => p.id === id);
      if (!env) return;
      studioAudio.stop();
      setIsPlaying(false);
      const openedAt = new Date().toISOString();
      const updatedEnv = { ...env, openedAt };
      lastSavedPairRef.current = { project: env.project, audioIds };
      setProjects((prev) => prev.map((p) => (p.id === id ? updatedEnv : p)));
      putProject(updatedEnv).catch(handleStorageFailure);
      setProject(env.project);
      setHistory([]);
      setFuture([]);
      setSelectedTrackId(env.project.tracks[0]?.id || '');
      setSelectedClipId(env.project.tracks[0]?.clips[0]?.id || null);
      setCurrentBeat(0);
      if (env.lyricsDraft || env.stylePrompt) {
        setStudioSyncState((prev) => ({
          ...prev,
          lyrics: env.lyricsDraft ?? prev.lyrics,
          stylePrompt: env.stylePrompt ?? prev.stylePrompt,
        }));
      }
      void hydrateAudioForProject(env.project, audioIds);
      setActiveView(target);
    },
    [projects, audioIds, handleStorageFailure, hydrateAudioForProject]
  );

  const handleArchiveProject = useCallback(
    (id: string) => {
      const env = projects.find((p) => p.id === id);
      if (!env) return;
      const nextEnv: ProjectEnvelope = { ...env, status: 'archived', updatedAt: new Date().toISOString() };
      setProjects((prev) => prev.map((p) => (p.id === id ? nextEnv : p)));
      putProject(nextEnv).catch(handleStorageFailure);
      notify(`Archived "${env.project.name}".`, () => {
        const restored = { ...env, status: env.status === 'archived' ? 'in-progress' : env.status };
        setProjects((prev) => prev.map((p) => (p.id === id ? restored : p)));
        putProject(restored).catch(handleStorageFailure);
      });
    },
    [projects, handleStorageFailure, notify]
  );

  const handleRestoreArchivedProject = useCallback(
    (id: string) => {
      const env = projects.find((p) => p.id === id);
      if (!env) return;
      const nextEnv: ProjectEnvelope = { ...env, status: 'in-progress', updatedAt: new Date().toISOString() };
      setProjects((prev) => prev.map((p) => (p.id === id ? nextEnv : p)));
      putProject(nextEnv).catch(handleStorageFailure);
      notify(`Restored "${env.project.name}" from Archive.`);
    },
    [projects, handleStorageFailure, notify]
  );

  const handleMoveToTrash = useCallback(
    (id: string) => {
      const env = projects.find((p) => p.id === id);
      if (!env) return;
      const trashed = trashEnvelope(env);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setTrash((prev) => [trashed, ...prev]);
      deleteProjectRecord(id).catch(handleStorageFailure);
      putTrash(trashed).catch(handleStorageFailure);
      notify(`Moved "${env.project.name}" to Trash (purges in 30 days).`, () => {
        const restored = restoreEnvelopeFromTrash(trashed);
        setTrash((prev) => prev.filter((p) => p.id !== id));
        setProjects((prev) => [restored, ...prev]);
        deleteTrashRecord(id).catch(handleStorageFailure);
        putProject(restored).catch(handleStorageFailure);
      });
    },
    [projects, handleStorageFailure, notify]
  );

  const handleRestoreFromTrash = useCallback(
    (id: string) => {
      const env = trash.find((p) => p.id === id);
      if (!env) return;
      const restored = restoreEnvelopeFromTrash(env);
      setTrash((prev) => prev.filter((p) => p.id !== id));
      setProjects((prev) => [restored, ...prev]);
      deleteTrashRecord(id).catch(handleStorageFailure);
      putProject(restored).catch(handleStorageFailure);
      notify(`Restored "${env.project.name}" from Trash.`);
    },
    [trash, handleStorageFailure, notify]
  );

  const handleDeletePermanently = useCallback(
    (id: string) => {
      setTrash((prev) => prev.filter((p) => p.id !== id));
      Promise.all([deleteTrashRecord(id), deleteAudioBlobsForProject(id)]).catch(handleStorageFailure);
      notify('Project deleted permanently.');
    },
    [handleStorageFailure, notify]
  );

  const handleEmptyTrash = useCallback(async () => {
    const ids = trash.map((t) => t.id);
    setTrash([]);
    try {
      await Promise.all(ids.flatMap((id) => [deleteTrashRecord(id), deleteAudioBlobsForProject(id)]));
      const health = await checkStorageHealth(false);
      setStorageHealth(health);
      setStorageError(null);
      setIsQuotaError(false);
      notify(`Emptied ${ids.length} project(s) from Trash.`);
    } catch (err) {
      handleStorageFailure(err);
    }
  }, [trash, handleStorageFailure, notify]);

  const handleReimportAudioFile = useCallback(
    async (file: File) => {
      const target = reimportTargetRef.current;
      reimportTargetRef.current = null;
      if (!target) return;
      try {
        const buffer = await studioAudio.decodeAudioFile(target.audioId, file);
        await saveAudioBlob({
          audioId: target.audioId,
          projectId: project.id,
          mimeType: file.type || 'audio/wav',
          fileName: file.name,
          sizeBytes: file.size,
          blob: file,
          updatedAt: new Date().toISOString(),
        });
        const nextIds = new Set(audioIds);
        nextIds.add(target.audioId);
        setAudioIds(nextIds);
        const peaks = extractWaveformPeaks(buffer, 180);
        commitProject((p) => ({
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === target.trackId
              ? {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === target.clipId
                      ? { ...c, waveform: peaks, audioFileName: file.name, audioDurationSec: buffer.duration }
                      : c
                  ),
                }
              : t
          ),
        }), false);
        notify(`Re-imported audio for "${file.name}".`);
      } catch {
        notify('Could not decode re-imported audio file.');
      }
    },
    [project.id, audioIds, commitProject, notify]
  );

  const handleReviewMissingAudio = useCallback(
    (projectId?: string) => {
      const targetEnv = projectId
        ? projects.find((p) => p.id === projectId)
        : projects.find((p) => (p.preview?.missingAudioCount || 0) > 0);
      if (!targetEnv) {
        notify('No clips are currently missing audio.');
        return;
      }
      handleOpenProjectById(targetEnv.id, 'studio');
      const missing = getMissingAudioClips(targetEnv.project, audioIds);
      if (missing.length > 0) {
        reimportTargetRef.current = {
          trackId: missing[0].trackId,
          clipId: missing[0].clipId,
          audioId: missing[0].audioId,
        };
        notify(`Opened "${targetEnv.project.name}" — ${missing.length} clip(s) need audio re-import. Click Re-import Audio on the highlighted clip.`);
      }
    },
    [projects, audioIds, handleOpenProjectById, notify]
  );

  // Phase 3A Folder Sync handlers
  const handleConnectSyncFolder = useCallback(async () => {
    try {
      const handle = await pickSyncFolder();
      setSyncFolderHandle(handle);
      const inspection = await inspectSyncFolder(handle, meta.lastSyncAt);
      setSyncDiffs(inspection.diffs);
      const nextMeta: LibraryMeta = { ...meta, syncProvider: 'folder', syncFolderName: handle.name };
      setMeta(nextMeta);
      await putMeta(nextMeta);
      notify(`Connected sync folder "${handle.name}". Click Sync Now to exchange backups.`);
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        notify(err.message);
      }
    }
  }, [meta, notify]);

  const handleSyncFolderNow = useCallback(
    async (resolution: 'merge-keep-newer' | 'keep-both' | 'push-local' = 'merge-keep-newer') => {
      if (!syncFolderHandle) return;
      setFolderSyncBusy(true);
      try {
        const res = await syncWithFolder(syncFolderHandle, resolution);
        await refreshLibrary();
        const inspection = await inspectSyncFolder(syncFolderHandle, res.syncedAt);
        setSyncDiffs(inspection.diffs);
        notify(
          res.conflicts.length > 0 && resolution === 'merge-keep-newer'
            ? `Synced with ${res.conflicts.length} conflict(s) detected — review in Settings.`
            : `Synced ${res.pushedCount} project(s) with "${syncFolderHandle.name}".`
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Folder sync failed.');
      } finally {
        setFolderSyncBusy(false);
      }
    },
    [syncFolderHandle, refreshLibrary, notify]
  );

  const handleDisconnectSyncFolder = useCallback(async () => {
    setSyncFolderHandle(null);
    setSyncDiffs([]);
    const nextMeta: LibraryMeta = { ...meta, syncProvider: null, syncFolderName: undefined };
    setMeta(nextMeta);
    await putMeta(nextMeta);
    notify('Disconnected sync folder (local IndexedDB projects untouched).');
  }, [meta, notify]);

  const missingAudioIds = useMemo(() => {
    const missing = new Set<string>();
    for (const info of getMissingAudioClips(project, audioIds)) {
      missing.add(info.audioId);
    }
    return missing;
  }, [project, audioIds]);

  const totalMissingAudio = useMemo(
    () => projects.reduce((sum, p) => sum + (p.preview?.missingAudioCount || 0), 0),
    [projects]
  );

  const hasConfiguredTextModel = useMemo(
    () =>
      studioSyncState.models.some((m) => m.capabilities.includes('lyrics')) ||
      byokVault.serverGeminiConfigured ||
      byokVault.connections.length > 0,
    [studioSyncState.models, byokVault]
  );

  const sidebarExpanded = prefs.sidebarCollapsed === null ? true : !prefs.sidebarCollapsed;

  const sharedToolsProps = {
    aceMusicConnected: aceMusicStatus.connected,
    onOpenWrite: () => setActiveView('write'),
    onOpenComposeInStudio: () => {
      setActiveView('studio');
      setComposeOpen(true);
    },
    onOpenStemSplitter: () => {
      setActiveView('studio');
      setStemTargetTrackId(selectedTrack?.kind === 'audio' ? selectedTrack.id : null);
      setStemModalOpen(true);
    },
    onTriggerImportFile: () => quickImportInputRef.current?.click(),
    onOpenAceMusic: () => setActiveView('acemusic'),
    onOpenAccountSettings: () => {
      setSettingsCategory('accounts');
      setActiveView('settings');
    },
    onOpenExport: () => {
      setActiveView('studio');
      notify('Use the Export menu in Studio to bounce WAV, MIDI, or .aceproj.');
    },
    onOpenLinuxSetup: () => setLinuxModalOpen(true),
  };

  const handleAuditionVoice = (voice: VoiceProfile) => {
    const dummyTrack: StudioTrack = selectedTrack || project.tracks[0];
    const tmpTrack: StudioTrack = {
      ...dummyTrack,
      voiceId: voice.id,
      kind: voice.category === 'Choir' ? 'choir' : voice.category === 'Vocal' ? 'vocal' : 'instrument',
      unison: voice.category === 'Choir',
      muted: false,
    };
    const tmpClip: StudioClip = {
      id: 'audition',
      trackId: tmpTrack.id,
      name: 'audition',
      startBeat: 0,
      durationBeats: 4,
      color: voice.accentColor,
      notes: [],
      parameters: createFlatParameters(4),
      pitchCurve: [],
    };
    const pitch = voice.range === 'Baritone' ? 55 : voice.range === 'Tenor' ? 60 : voice.engine === 'bass' ? 45 : voice.engine === 'drums' ? 36 : 67;
    studioAudio.previewNote(
      tmpTrack,
      tmpClip,
      {
        id: 'aud',
        pitch,
        startBeat: 0,
        durationBeats: 0.9,
        lyric: voice.category === 'Instrument' ? '' : 'ah',
        velocity: 0.85,
        vibratoDepth: 0.25,
      },
      project.bpm
    );
  };

  const handleAuditionChord = (chord: ChordBlock) => {
    const keysTrack = project.tracks.find((t) => t.voiceId === 'warm-keys') || project.tracks[0];
    if (!keysTrack) return;
    const pitches = chordSymbolToMidi(chord.symbol, 3);
    const tmpClip: StudioClip = {
      id: 'chord-aud',
      trackId: keysTrack.id,
      name: chord.symbol,
      startBeat: 0,
      durationBeats: 4,
      color: keysTrack.color,
      notes: [],
      parameters: createFlatParameters(4),
      pitchCurve: [],
    };
    pitches.forEach((pitch) => {
      studioAudio.previewNote(
        { ...keysTrack, voiceId: 'warm-keys', kind: 'instrument', muted: false },
        tmpClip,
        { id: `ch-${pitch}`, pitch, startBeat: 0, durationBeats: 0.9, lyric: '', velocity: 0.58, vibratoDepth: 0 },
        project.bpm
      );
    });
  };

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#0B0D11] text-[#E6E9EF]">
      {/* Hidden shared pickers for quick import & clip re-import */}
      <input
        ref={quickImportInputRef}
        type="file"
        accept=".aceproj,.json,.mid,.midi,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleQuickImportAnyFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={reimportInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReimportAudioFile(f);
          e.target.value = '';
        }}
      />

      {/* Persistent App Navigation Rail (Desktop/Tablet) + Flex Safe-Area Bottom Bar (Phone) */}
      <AppShellNav
        activeView={activeView}
        onChangeView={(v) => {
          if (v === 'settings') setSettingsCategory('models');
          setActiveView(v);
        }}
        sidebarExpanded={sidebarExpanded}
        onToggleSidebar={() => updatePrefs({ sidebarCollapsed: sidebarExpanded })}
        tabletDrawerOpen={tabletDrawerOpen}
        onSetTabletDrawerOpen={setTabletDrawerOpen}
        onOpenNewProject={() => setNewProjectOpen(true)}
        missingAudioTotal={totalMissingAudio}
        byokConnectedCount={byokVault.connections.length}
      />

      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        <TopBar
          project={project}
          isPlaying={isPlaying}
          currentBeat={currentBeat}
          metronomeEnabled={metronomeEnabled}
          canUndo={history.length > 0}
          canRedo={future.length > 0}
          isExportingWav={isExportingWav}
          onPlayPause={handlePlayPause}
          onStop={handleStop}
          onReturnToStart={() => handleSeek(0)}
          onToggleLoop={() => commitProject((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)}
          onToggleMetronome={handleToggleMetronome}
          onBpmChange={(bpm) => commitProject((p) => ({ ...p, bpm }), false)}
          onKeyChange={(keySignature) => commitProject((p) => ({ ...p, keySignature }))}
          onProjectNameChange={(name) => commitProject((p) => ({ ...p, name }))}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onExportWav={handleExportWav}
          onExportMidi={handleExportMidi}
          onSaveProjectFile={handleSaveProjectFile}
          onOpenProjectFile={handleOpenProjectFile}
          onImportMidiFile={handleImportMidiFile}
          onImportAudioFile={handleImportAudioFile}
          onOpenLinuxModal={() => setLinuxModalOpen(true)}
          onOpenAceMusic={() => setAceMusicOpen(true)}
          onOpenStemSeparator={() => {
            setStemTargetTrackId(selectedTrack?.kind === 'audio' ? selectedTrack.id : null);
            setStemModalOpen(true);
          }}
          onOpenSettings={() => {
            setSettingsCategory('models');
            setActiveView('settings');
          }}
          byokConnectedCount={byokVault.connections.length}
          aceMusicConnected={aceMusicStatus.connected}
          activeView={activeView}
          onChangeView={setActiveView}
          onNewProject={() => setNewProjectOpen(true)}
        />

        {/* Phase 2: Suno-Inspired Home Front Door */}
        {activeView === 'home' && (
          <HomePage
            projects={projects}
            activeProjectId={project.id}
            meta={meta}
            defaultBpm={prefs.defaultNewBpm}
            defaultKey={prefs.defaultNewKey}
            hasConfiguredTextModel={hasConfiguredTextModel}
            onCreateSong={handleSharedCreateSong}
            onOpenProject={handleOpenProjectById}
            onViewAllProjects={() => setActiveView('projects')}
            onOpenModelSettings={() => {
              setSettingsCategory('models');
              setActiveView('settings');
            }}
            onDismissMigrationNotice={() => {
              const nextMeta = { ...meta, legacyAudioNoticeDismissed: true };
              setMeta(nextMeta);
              putMeta(nextMeta).catch(() => {});
            }}
            onReviewMissingAudio={() => handleReviewMissingAudio()}
            toolsProps={sharedToolsProps}
          />
        )}

        {/* Phase 1: Virtualized List-First Projects Library */}
        {activeView === 'projects' && (
          <ProjectsPage
            projects={projects}
            trash={trash}
            activeProjectId={project.id}
            loading={libraryLoading}
            storageError={storageError}
            isQuotaError={isQuotaError}
            meta={meta}
            viewMode={prefs.libraryViewMode}
            sortBy={prefs.librarySortBy}
            onChangeViewMode={(mode) => updatePrefs({ libraryViewMode: mode })}
            onChangeSortBy={(sort) => updatePrefs({ librarySortBy: sort })}
            onOpenProject={handleOpenProjectById}
            onOpenNewProject={() => setNewProjectOpen(true)}
            onPinToggle={(id) => {
              const env = projects.find((p) => p.id === id);
              if (!env) return;
              const nextEnv = { ...env, pinned: !env.pinned };
              setProjects((prev) => prev.map((p) => (p.id === id ? nextEnv : p)));
              putProject(nextEnv).catch(handleStorageFailure);
            }}
            onRenameProject={(id, name) => {
              const env = projects.find((p) => p.id === id);
              if (!env) return;
              const nextProj = { ...env.project, name, updatedAt: new Date().toISOString() };
              const nextEnv = {
                ...env,
                project: nextProj,
                updatedAt: nextProj.updatedAt,
                checksum: computeProjectChecksum(nextProj),
              };
              setProjects((prev) => prev.map((p) => (p.id === id ? nextEnv : p)));
              if (project.id === id) setProject(nextProj);
              putProject(nextEnv).catch(handleStorageFailure);
            }}
            onDuplicateProject={(id) => {
              const env = projects.find((p) => p.id === id);
              if (!env) return;
              const copyProj: StudioProject = {
                ...JSON.parse(JSON.stringify(env.project)),
                id: generateId('proj'),
                name: `${env.project.name} (Copy)`,
                updatedAt: new Date().toISOString(),
              };
              const copyEnv = wrapProjectEnvelope(copyProj, {
                status: env.status === 'archived' ? 'draft' : env.status,
                availableAudioIds: audioIds,
              });
              setProjects((prev) => [copyEnv, ...prev]);
              putProject(copyEnv).catch(handleStorageFailure);
              notify(`Duplicated "${env.project.name}".`);
            }}
            onChangeStatus={(id, status: ProjectStatus) => {
              const env = projects.find((p) => p.id === id);
              if (!env) return;
              const nextEnv = { ...env, status, updatedAt: new Date().toISOString() };
              setProjects((prev) => prev.map((p) => (p.id === id ? nextEnv : p)));
              putProject(nextEnv).catch(handleStorageFailure);
            }}
            onArchiveProject={handleArchiveProject}
            onRestoreArchivedProject={handleRestoreArchivedProject}
            onMoveToTrash={handleMoveToTrash}
            onRestoreFromTrash={handleRestoreFromTrash}
            onDeletePermanently={handleDeletePermanently}
            onExportSingleProject={exportSingleProjectById}
            onExportFullBundle={handleExportFullBundle}
            onEmptyTrash={handleEmptyTrash}
            onDismissMigrationNotice={() => {
              const nextMeta = { ...meta, legacyAudioNoticeDismissed: true };
              setMeta(nextMeta);
              putMeta(nextMeta).catch(() => {});
            }}
            onReviewMissingAudio={handleReviewMissingAudio}
            onRetryLoad={() => void refreshLibrary()}
            toolsProps={sharedToolsProps}
          />
        )}

      {/* Main Studio Workspace Split (kept mounted so playback & state persist) */}
      <div className={activeView === 'studio' ? 'flex flex-1 min-h-0 overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0' : 'hidden'}>
        {/* Left / Center Canvas + Clip Editor */}
        <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
          <CanvasTimeline
            project={project}
            selectedTrackId={selectedTrackId}
            selectedClipId={selectedClip?.id || null}
            currentBeat={currentBeat}
            pixelsPerBeat={38}
            trackLevels={trackLevels}
            onSelectTrack={(trackId) => {
              setSelectedTrackId(trackId);
              const t = project.tracks.find((tr) => tr.id === trackId);
              if (t && t.clips[0]) setSelectedClipId(t.clips[0].id);
            }}
            onSelectClip={handleSelectClip}
            onSeek={handleSeek}
            onToggleMute={(trackId) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
              }), false)
            }
            onToggleSolo={(trackId) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, solo: !t.solo } : t)),
              }), false)
            }
            onToggleUnison={(trackId) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, unison: !t.unison } : t)),
              }), false)
            }
            onTrackVolumeChange={(trackId, volume) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, volume } : t)),
              }), false)
            }
            onAddTrack={handleAddTrack}
            onDuplicateTrack={(trackId) => {
              const src = project.tracks.find((t) => t.id === trackId);
              if (!src) return;
              const newId = generateId('trk');
              const dup: StudioTrack = {
                ...src,
                id: newId,
                name: `${src.name} Copy`,
                clips: src.clips.map((c) => ({ ...c, id: generateId('clip'), trackId: newId })),
              };
              commitProject((p) => ({ ...p, tracks: [...p.tracks, dup] }));
              setSelectedTrackId(newId);
            }}
            onDeleteTrack={(trackId) => {
              commitProject((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== trackId) }));
              if (selectedTrackId === trackId) {
                const next = project.tracks.find((t) => t.id !== trackId);
                setSelectedTrackId(next?.id || '');
                setSelectedClipId(next?.clips[0]?.id || null);
              }
            }}
            onMoveClip={(trackId, clipId, newStartBeat) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === trackId
                    ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, startBeat: newStartBeat } : c)) }
                    : t
                ),
              }), false)
            }
            onResizeClip={(trackId, clipId, newDurationBeats) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === trackId
                    ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, durationBeats: newDurationBeats } : c)) }
                    : t
                ),
              }), false)
            }
            onAddEmptyClip={(trackId, startBeat) => {
              const t = project.tracks.find((tr) => tr.id === trackId);
              if (!t) return;
              const clipId = generateId('clip');
              const newClip: StudioClip = {
                id: clipId,
                trackId,
                name: 'New Clip',
                startBeat,
                durationBeats: 8,
                color: t.color,
                notes: [],
                parameters: createFlatParameters(8),
                pitchCurve: [],
              };
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((tr) => (tr.id === trackId ? { ...tr, clips: [...tr.clips, newClip] } : tr)),
              }));
              setSelectedTrackId(trackId);
              setSelectedClipId(clipId);
            }}
            onDeleteClip={(trackId, clipId) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === trackId ? { ...t, clips: t.clips.filter((c) => c.id !== clipId) } : t
                ),
              }))
            }
            onUpdateChord={(chordId, symbol) =>
              commitProject((p) => ({
                ...p,
                chords: p.chords.map((c) => (c.id === chordId ? { ...c, symbol } : c)),
              }))
            }
            onAuditionChord={handleAuditionChord}
            onImportAudio={handleImportAudioFile}
            onSeparateStems={(trackId) => {
              setSelectedTrackId(trackId);
              setStemTargetTrackId(trackId);
              setStemModalOpen(true);
            }}
            onOpenVoiceLibrary={(trackId) => {
              setSelectedTrackId(trackId);
              setInspectorTab('voices');
              setInspectorOpen(true);
            }}
            missingAudioIds={missingAudioIds}
            onReimportAudioClip={(trackId, clipId, audioId) => {
              reimportTargetRef.current = { trackId, clipId, audioId };
              reimportInputRef.current?.click();
            }}
          />

          <ClipEditor
            track={selectedTrack}
            clip={selectedClip}
            currentBeat={currentBeat}
            bpm={project.bpm}
            isRecordingMic={isRecordingMic}
            onUpdateClip={(trackId, clipId, updater) =>
              commitProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === trackId
                    ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? updater(c) : c)) }
                    : t
                ),
              }), false)
            }
            onPreviewNote={(t, c, note) => studioAudio.previewNote(t, c, note, project.bpm)}
            onOpenComposeModal={() => setComposeOpen(true)}
            onToggleMicRecord={handleToggleMicRecord}
            byokSessionId={byokSessionId}
            byokVault={byokVault}
            activeModel={activeAiModel}
            onSelectActiveModel={setActiveAiModel}
            onOpenSettings={() => setActiveView('settings')}
          />
        </main>

        {/* Right Inspector Panel */}
        <InspectorPanel
          open={inspectorOpen}
          activeTab={inspectorTab}
          project={project}
          selectedTrack={selectedTrack}
          trackLevels={trackLevels}
          masterLevel={masterLevel}
          onTabChange={setInspectorTab}
          onClose={() => setInspectorOpen(false)}
          onSelectVoice={(trackId, voiceId) => {
            const voice = getVoiceById(voiceId);
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === trackId
                  ? {
                      ...t,
                      voiceId,
                      color: voice.accentColor,
                      unison: voice.category === 'Choir' ? true : t.unison,
                      clips: t.clips.map((c) => ({ ...c, color: voice.accentColor })),
                    }
                  : t
              ),
            }));
          }}
          onUpdateVoiceMix={(trackId, secondaryVoiceId, blend) =>
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === trackId ? { ...t, voiceMix: { secondaryVoiceId, blend } } : t
              ),
            }), false)
          }
          onUpdateTrackExpression={(trackId, breathOffset, tensionOffset, language) =>
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === trackId ? { ...t, breathOffset, tensionOffset, language } : t
              ),
            }), false)
          }
          onUpdateTrackFX={(trackId, fxPatch: Partial<TrackFX>) =>
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === trackId ? { ...t, fx: { ...t.fx, ...fxPatch } } : t
              ),
            }), false)
          }
          onUpdateTrackMix={(trackId, patch) =>
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
            }), false)
          }
          onMasterVolumeChange={(masterVolume) =>
            commitProject((p) => ({ ...p, masterVolume }), false)
          }
          onAuditionVoice={handleAuditionVoice}
          aceMusicConnected={aceMusicStatus.connected}
          aceMusicModelCount={aceMusicStatus.models.length}
          onOpenAceMusic={() => setAceMusicOpen(true)}
        />

        {/* Compact Right Dock Rail */}
        <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-l border-[#252C3B] bg-[#0D1016] py-2">
          {(
            [
              { id: 'voices', label: 'Voices', icon: Users },
              { id: 'fx', label: 'FX Rack', icon: Sparkles },
              { id: 'mixer', label: 'Mixer', icon: SlidersHorizontal },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = inspectorOpen && inspectorTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  if (active) setInspectorOpen(false);
                  else {
                    setInspectorTab(id);
                    setInspectorOpen(true);
                  }
                }}
                title={label}
                aria-label={label}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-[#8B95A7] hover:bg-[#1A202D] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Dedicated Studio Sync / Write Page */}
      {activeView === 'write' && (
        <StudioSyncPage
          syncState={studioSyncState}
          onUpdateSyncState={(patch) =>
            setStudioSyncState((prev) => ({ ...prev, ...patch }))
          }
          runtimeTokens={syncRuntimeTokens}
          projectBpm={project.bpm}
          projectKey={project.keySignature}
          activeTrackName={selectedTrack?.name || ''}
          activeClipName={selectedClip?.name || ''}
          activeClipNoteCount={selectedClip?.notes.length || 0}
          activeClipLyrics={
            selectedClip && selectedClip.notes.length > 0
              ? [...selectedClip.notes]
                  .sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch)
                  .map((n) => n.lyric)
                  .filter(Boolean)
                  .join(' ')
              : ''
          }
          canPushLyricsToClip={Boolean(
            selectedTrack &&
              (selectedTrack.kind === 'vocal' || selectedTrack.kind === 'choir') &&
              selectedClip &&
              selectedClip.notes.length > 0
          )}
          byokSessionId={byokSessionId}
          onOpenSettings={() => setActiveView('settings')}
          onOpenAceMusicPage={() => setActiveView('acemusic')}
          onBackToStudio={() => setActiveView('studio')}
          onPushLyricsToClip={(lyricsText) => {
            if (!selectedTrack || !selectedClip || selectedClip.notes.length === 0) return;
            const cleaned = lyricsText.replace(/\[[^\]]*\]/g, ' ').trim();
            if (!cleaned) {
              notify('Enter lyrics text before pushing to the active clip.');
              return;
            }
            const nextNotes = mapLyricsOntoNotes(selectedClip.notes, cleaned);
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === selectedTrack.id
                  ? {
                      ...t,
                      clips: t.clips.map((c) =>
                        c.id === selectedClip.id ? { ...c, notes: nextNotes } : c
                      ),
                    }
                  : t
              ),
            }));
            notify(`Synced lyrics onto ${nextNotes.length} note(s) in "${selectedClip.name}".`);
          }}
          onImportAudioFile={handleImportAudioFile}
          onNotify={notify}
        />
      )}

      {/* Embedded acemusic.ai Window Page */}
      {activeView === 'acemusic' && (
        <AceMusicPage
          aceMusicConnected={aceMusicStatus.connected}
          onBackToStudio={() => setActiveView('studio')}
          onOpenStudioSync={() => setActiveView('write')}
          onOpenApiSettings={() => setAceMusicOpen(true)}
          onImportAudioFile={handleImportAudioFile}
          onNotify={notify}
        />
      )}

      {/* Dedicated Searchable Settings Page (Models & Providers stays put + Data/Backups/Folder Sync) */}
      {activeView === 'settings' && (
        <SettingsPage
          syncState={studioSyncState}
          onUpdateSyncState={(patch) =>
            setStudioSyncState((prev) => ({ ...prev, ...patch }))
          }
          runtimeTokens={syncRuntimeTokens}
          onSetRuntimeToken={(entryId, token) =>
            setSyncRuntimeTokens((prev) => {
              if (!token) {
                const next = { ...prev };
                delete next[entryId];
                return next;
              }
              return { ...prev, [entryId]: token };
            })
          }
          byokSessionId={byokSessionId}
          byokVault={byokVault}
          activeAiModel={activeAiModel}
          onSessionUpdate={(nextSessionId, nextVault) => {
            setByokSessionId(nextSessionId);
            setByokVault(nextVault);
          }}
          onSelectActiveAiModel={setActiveAiModel}
          aceMusicConnected={aceMusicStatus.connected}
          aceMusicModelCount={aceMusicStatus.models.length}
          projectBpm={project.bpm}
          projectKey={project.keySignature}
          onOpenAceMusic={() => setAceMusicOpen(true)}
          onOpenLinuxModal={() => setLinuxModalOpen(true)}
          onOpenStudioSync={() => setActiveView('write')}
          onBackToStudio={() => setActiveView('studio')}
          onNotify={notify}
          initialCategory={settingsCategory}
          extraPanels={{
            prefs,
            onUpdatePrefs: updatePrefs,
            meta,
            storageHealth,
            totalMissingAudio,
            folderSyncSupported: isFolderSyncSupported(),
            folderSyncConnectedName: syncFolderHandle?.name || null,
            folderSyncBusy,
            syncDiffs,
            onRequestPersist: async () => {
              const health = await checkStorageHealth(true);
              setStorageHealth(health);
              notify(health.persisted ? 'Browser granted persistent storage.' : 'Browser kept best-effort storage.');
            },
            onReviewMissingAudio: () => handleReviewMissingAudio(),
            onExportSingleAceproj: handleSaveProjectFile,
            onExportFullBundle: handleExportFullBundle,
            onImportFullBundleFile: handleImportFullBundleFile,
            onDeleteLegacyKey: async () => {
              try {
                const nextMeta = await deleteLegacyLocalStorageKey();
                setMeta(nextMeta);
                notify('Removed legacy localStorage key safely.');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Cannot delete legacy key yet.');
              }
            },
            onConnectSyncFolder: handleConnectSyncFolder,
            onSyncFolderNow: handleSyncFolderNow,
            onDisconnectSyncFolder: handleDisconnectSyncFolder,
            onResetPrefs: () => {
              savePreferences(DEFAULT_STUDIO_PREFERENCES);
              setPrefs({ ...DEFAULT_STUDIO_PREFERENCES });
              notify('Reset UI preferences to defaults.');
            },
          }}
        />
      )}
      </div>

      {/* Unified New Project Sheet */}
      <NewProjectSheet
        open={newProjectOpen}
        defaultBpm={prefs.defaultNewBpm}
        defaultKey={prefs.defaultNewKey}
        hasConfiguredTextModel={hasConfiguredTextModel}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleSharedCreateSong}
        onImportFile={handleQuickImportAnyFile}
      />

      {/* Modals */}
      <ComposeModal
        open={composeOpen}
        keySignature={project.keySignature}
        bpm={project.bpm}
        byokSessionId={byokSessionId}
        byokVault={byokVault}
        activeModel={activeAiModel}
        onSelectActiveModel={setActiveAiModel}
        onOpenSettings={() => {
          setComposeOpen(false);
          setActiveView('settings');
        }}
        onClose={() => setComposeOpen(false)}
        onApply={(title, notes, chords) => {
          if (!selectedTrack) return;
          const targetClipId = selectedClip?.id || generateId('clip');
          const durationBeats = Math.max(8, Math.ceil(Math.max(...notes.map((n) => n.startBeat + n.durationBeats), 8) / 4) * 4);
          commitProject((p) => ({
            ...p,
            chords: chords.length > 0 ? chords : p.chords,
            tracks: p.tracks.map((t) => {
              if (t.id !== selectedTrack.id) return t;
              if (selectedClip) {
                return {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === selectedClip.id
                      ? { ...c, name: title, notes, durationBeats: Math.max(c.durationBeats, durationBeats), pitchCurve: [] }
                      : c
                  ),
                };
              }
              return {
                ...t,
                clips: [
                  ...t.clips,
                  {
                    id: targetClipId,
                    trackId: t.id,
                    name: title,
                    startBeat: 0,
                    durationBeats,
                    color: t.color,
                    notes,
                    parameters: createFlatParameters(durationBeats),
                    pitchCurve: [],
                  },
                ],
              };
            }),
          }));
          setSelectedClipId(targetClipId);
          notify(`Composed "${title}" with ${notes.length} notes.`);
        }}
      />

      <LinuxDesktopModal
        open={linuxModalOpen}
        midiDevices={midiDevices}
        midiError={midiError}
        onRequestMidi={requestMidiAccess}
        onClose={() => setLinuxModalOpen(false)}
      />

      <AceMusicModal
        open={aceMusicOpen}
        status={aceMusicStatus}
        sessionId={aceSessionId}
        projectBpm={project.bpm}
        projectKey={project.keySignature}
        activeClipLyrics={
          selectedClip && selectedClip.notes.length > 0
            ? [...selectedClip.notes]
                .sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch)
                .map((n) => n.lyric)
                .filter(Boolean)
                .join(' ')
            : ''
        }
        onClose={() => setAceMusicOpen(false)}
        onOpenAceMusicPage={() => {
          setAceMusicOpen(false);
          setActiveView('acemusic');
        }}
        onSessionChange={(nextSessionId, nextStatus) => {
          setAceSessionId(nextSessionId);
          setAceMusicStatus(nextStatus);
          notify(
            nextStatus.connected
              ? `Connected acemusic.ai account (${nextStatus.models.length} model(s) loaded).`
              : 'Disconnected acemusic.ai account.'
          );
        }}
        onRefreshStatus={refreshAceMusicStatus}
        onImportGeneratedAudio={async (blob, trackName) => {
          const ext = blob.type.includes('wav') ? 'wav' : blob.type.includes('ogg') ? 'ogg' : 'mp3';
          const safeName = `${trackName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'acemusic'}.${ext}`;
          const file = new File([blob], safeName, { type: blob.type || 'audio/mpeg' });
          await handleImportAudioFile(file);
        }}
      />

      <StemSeparatorModal
        open={stemModalOpen}
        tracks={project.tracks}
        initialTrackId={stemTargetTrackId}
        projectBpm={project.bpm}
        onClose={() => setStemModalOpen(false)}
        onCommitStems={handleCommitStems}
      />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 left-4 z-50 rounded-md border border-amber-500/50 bg-[#1B170D] px-3 py-1.5 text-xs font-medium text-amber-300 shadow-lg">
          Offline Mode — Local synthesis, MIDI, and WAV export remain active.
        </div>
      )}

      {/* Action Toast (supports instant Undo for Archive & Move to Trash) */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 right-4 md:right-14 z-50 flex items-center gap-3 rounded-lg border border-[#2C3546] bg-[#141923] px-3.5 py-2.5 text-xs text-[#E6E9EF] shadow-xl max-w-[calc(100vw-2rem)]"
        >
          <span>{toast.msg}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.undo;
                setToast(null);
                fn?.();
              }}
              className="shrink-0 font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
