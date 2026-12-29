import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SlidersHorizontal, Sparkles, Square, Users } from 'lucide-react';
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
import { chordSymbolToMidi, formatBarBeat, generateId, mapLyricsOntoNotes, secondsToBeats } from './utils/music';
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
import { GoogleDrivePickerModal, GoogleDrivePickerPanelProps } from './components/GoogleDrivePickerPanel';
import {
  clearCachedAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout as googleLogout,
} from './lib/googleAuth';
import {
  DriveAuthError,
  DriveFileMetadata,
  PickerFilterMode,
  classifyDriveFileName,
  deleteDriveFile,
  downloadDriveFile,
  listDriveFiles,
  openGooglePicker,
  uploadBlobToDrive,
} from './lib/googlePicker';
import {
  ActiveAiModelSelection,
  ByokVaultState,
  SERVER_GEMINI_SELECTION,
  getAvailableModelSelections,
} from './types/byok';
import {
  StudioSyncState,
  loadStudioSyncState,
  providerTokenKey,
  saveStudioSyncState,
} from './types/studioSync';
import {
  EncryptedSecretVaultEnvelope,
  SecretEntry,
  UpsertSecretInput,
  changeVaultPassphrase,
  createEncryptedVault,
  encryptVaultPayload,
  unlockEncryptedVault,
  upsertSecretEntry,
  validateEncryptedVaultEnvelope,
} from './types/secretStore';
import {
  RestoreSettingsSelection,
  UserSettingsBackupEnvelope,
  buildUserSettingsBackup,
  getSettingsBackupFilename,
} from './types/settingsBackup';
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
  deleteSecretVaultEnvelope,
  deleteTrashRecord,
  getAudioBlob,
  getSecretVaultEnvelope,
  hydrateAndMigrateLibrary,
  importFullLibraryBundle,
  inspectSyncFolder,
  isFolderSyncSupported,
  pickSyncFolder,
  putMeta,
  putProject,
  putSecretVaultEnvelope,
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

  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('voices');
  const [composeOpen, setComposeOpen] = useState(false);
  const [linuxModalOpen, setLinuxModalOpen] = useState(false);
  const [aceMusicOpen, setAceMusicOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>(() => loadPreferences().startupView);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] = useState<'models' | 'secrets' | 'workspace' | 'audio' | 'accounts' | 'data'>('models');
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

  // Google Drive & Google Picker auth state (access token lives strictly in memory in src/lib/googleAuth.ts)
  const [isCheckingGoogleAuth, setIsCheckingGoogleAuth] = useState(true);
  const [googleNeedsAuth, setGoogleNeedsAuth] = useState(true);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [googleAuthNotice, setGoogleAuthNotice] = useState<string | null>(null);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [googleUserDisplayName, setGoogleUserDisplayName] = useState<string | null>(null);
  const [googleDriveFiles, setGoogleDriveFiles] = useState<DriveFileMetadata[]>([]);
  const [googleLoadingFiles, setGoogleLoadingFiles] = useState(false);
  const [googleDriveError, setGoogleDriveError] = useState<string | null>(null);
  const [googleBusyAction, setGoogleBusyAction] = useState<
    'picker' | 'import' | 'upload-project' | 'upload-bundle' | 'delete' | null
  >(null);
  const [googlePickerModalOpen, setGooglePickerModalOpen] = useState(false);

  // Encrypted Secret Store (Web Crypto AES-256-GCM envelope in IndexedDB; key & decrypted values stay in JS memory only)
  const [secretVaultEnvelope, setSecretVaultEnvelope] = useState<EncryptedSecretVaultEnvelope | null>(null);
  const [secretVaultLoading, setSecretVaultLoading] = useState(true);
  const [secretUnlocked, setSecretUnlocked] = useState(false);
  const [secretEntries, setSecretEntries] = useState<SecretEntry[]>([]);
  const [secretApplying, setSecretApplying] = useState(false);
  const secretVaultKeyRef = useRef<CryptoKey | null>(null);
  const byokSessionIdRef = useRef<string | null>(byokSessionId);
  const aceSessionIdRef = useRef<string | null>(aceSessionId);
  useEffect(() => {
    byokSessionIdRef.current = byokSessionId;
  }, [byokSessionId]);
  useEffect(() => {
    aceSessionIdRef.current = aceSessionId;
  }, [aceSessionId]);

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

  // Unlock Web Audio hardware playback on first user gesture (required on iOS Safari & mobile Chrome)
  useEffect(() => {
    const unlockOnce = () => {
      studioAudio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true, once: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
  }, []);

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

  // Load encrypted Secret Store metadata envelope on mount (stays locked until user enters passphrase)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const env = await getSecretVaultEnvelope();
        if (!cancelled) setSecretVaultEnvelope(env);
      } catch {
        if (!cancelled) setSecretVaultEnvelope(null);
      } finally {
        if (!cancelled) setSecretVaultLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applySecretEntriesToStudio = useCallback(
    async (entriesToApply: SecretEntry[], quiet = false) => {
      const connectable = entriesToApply.filter((e) => e.kind !== 'custom');
      if (connectable.length === 0) return;

      setSecretApplying(true);
      let appliedCount = 0;
      let failedCount = 0;
      const runtimePatch: Record<string, string> = {};
      let currentByokSession = byokSessionIdRef.current;
      let latestVaultSnapshot: ByokVaultState | null = null;

      try {
        for (const entry of connectable) {
          if (entry.kind === 'custom-provider') {
            let matchedId = entry.customProviderId;
            if (!matchedId && entry.baseUrl) {
              const norm = entry.baseUrl.replace(/\/+$/, '').toLowerCase();
              matchedId = studioSyncState.byokProviders.find(
                (cp) => cp.baseUrl.replace(/\/+$/, '').toLowerCase() === norm
              )?.id;
            }
            if (matchedId) {
              runtimePatch[providerTokenKey(matchedId)] = entry.value;
              appliedCount += 1;
            }
            continue;
          }

          if (entry.kind === 'byok-official' && entry.providerId) {
            try {
              const res = await fetch('/api/byok/connect', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(currentByokSession ? { Authorization: `Bearer ${currentByokSession}` } : {}),
                },
                body: JSON.stringify({ providerId: entry.providerId, apiKey: entry.value }),
              });
              const data = await res.json();
              if (!res.ok) {
                failedCount += 1;
                continue;
              }
              if (typeof data.sessionId === 'string') {
                currentByokSession = data.sessionId;
                byokSessionIdRef.current = data.sessionId;
                setByokSessionId(data.sessionId);
              }
              latestVaultSnapshot = {
                providers: Array.isArray(data.providers) ? data.providers : byokVault.providers,
                connections: Array.isArray(data.connections) ? data.connections : [],
                serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
              };
              setByokVault(latestVaultSnapshot);
              appliedCount += 1;
            } catch {
              failedCount += 1;
            }
            continue;
          }

          if (entry.kind === 'acemusic') {
            try {
              const res = await fetch('/api/acemusic/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: entry.value }),
              });
              const data = await res.json();
              if (!res.ok) {
                failedCount += 1;
                continue;
              }
              const nextAceSession = typeof data.sessionId === 'string' ? data.sessionId : null;
              aceSessionIdRef.current = nextAceSession;
              setAceSessionId(nextAceSession);
              setAceMusicStatus({
                connected: true,
                source: 'session',
                providerId: data.providerId || 'acemusic',
                baseUrl: data.baseUrl || 'https://api.acemusic.ai',
                models: Array.isArray(data.models) ? data.models : [],
              });
              appliedCount += 1;
            } catch {
              failedCount += 1;
            }
          }
        }

        if (Object.keys(runtimePatch).length > 0) {
          setSyncRuntimeTokens((prev) => ({ ...prev, ...runtimePatch }));
        }

        if (latestVaultSnapshot && (!latestVaultSnapshot.serverGeminiConfigured || activeAiModel.providerId === 'server-gemini')) {
          const available = getAvailableModelSelections(latestVaultSnapshot);
          const nonServer = available.find(
            (s) => s.providerId !== 'server-gemini' && s.providerId !== 'auto'
          );
          if (nonServer) setActiveAiModel(nonServer);
        }

        if (!quiet || failedCount > 0) {
          if (failedCount > 0 && appliedCount > 0) {
            notify(`Loaded ${appliedCount} key(s) into AIO Studio; ${failedCount} failed verification.`);
          } else if (failedCount > 0) {
            notify(`Could not verify ${failedCount} stored key(s). Check key validity or network.`);
          } else if (appliedCount > 0) {
            notify(`Loaded ${appliedCount} key(s) from Secret Store into AIO Studio.`);
          }
        }
      } finally {
        setSecretApplying(false);
      }
    },
    [studioSyncState.byokProviders, byokVault.providers, activeAiModel.providerId, notify]
  );

  const lockSecretVault = useCallback(
    (reason?: string) => {
      secretVaultKeyRef.current = null;
      setSecretEntries([]);
      setSecretUnlocked(false);

      if (prefs.secretStoreClearOnLock) {
        setSyncRuntimeTokens({});
        const currByok = byokSessionIdRef.current;
        if (currByok) {
          byokSessionIdRef.current = null;
          setByokSessionId(null);
          setByokVault((prev) => ({ ...prev, connections: [] }));
          setActiveAiModel(SERVER_GEMINI_SELECTION);
          void fetch('/api/byok/disconnect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currByok}` },
            body: JSON.stringify({}),
          }).catch(() => {});
        }
        const currAce = aceSessionIdRef.current;
        if (currAce) {
          aceSessionIdRef.current = null;
          setAceSessionId(null);
          void fetch('/api/acemusic/disconnect', {
            method: 'POST',
            headers: { Authorization: `Bearer ${currAce}` },
          })
            .then(() => fetch('/api/acemusic/status'))
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (!data) return;
              setAceMusicStatus({
                connected: Boolean(data.connected),
                source: data.source || 'none',
                providerId: data.providerId || 'acemusic',
                baseUrl: data.baseUrl || 'https://api.acemusic.ai',
                models: Array.isArray(data.models) ? data.models : [],
                error: data.error,
              });
            })
            .catch(() => {});
        }
      }
      notify(reason || (prefs.secretStoreClearOnLock ? 'Secret Store locked and session keys cleared.' : 'Secret Store locked.'));
    },
    [prefs.secretStoreClearOnLock, notify]
  );

  // Auto-lock Secret Store after inactivity
  useEffect(() => {
    if (!secretUnlocked || prefs.secretStoreAutoLockMinutes <= 0) return;
    const timeoutMs = prefs.secretStoreAutoLockMinutes * 60_000;
    let timer = window.setTimeout(() => {
      lockSecretVault('Secret Store auto-locked after inactivity.');
    }, timeoutMs);
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        lockSecretVault('Secret Store auto-locked after inactivity.');
      }, timeoutMs);
    };
    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    window.addEventListener('focus', resetTimer, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('focus', resetTimer);
    };
  }, [secretUnlocked, prefs.secretStoreAutoLockMinutes, lockSecretVault]);

  const handleCreateSecretVault = useCallback(
    async (passphrase: string) => {
      const { key, envelope, payload } = await createEncryptedVault(passphrase, []);
      await putSecretVaultEnvelope(envelope);
      secretVaultKeyRef.current = key;
      setSecretVaultEnvelope(envelope);
      setSecretEntries(payload.entries);
      setSecretUnlocked(true);
      notify('Created encrypted Secret Store.');
    },
    [notify]
  );

  const handleUnlockSecretVault = useCallback(
    async (passphrase: string, autoApply: boolean) => {
      if (!secretVaultEnvelope) throw new Error('No Secret Store found yet.');
      const { key, envelope, payload } = await unlockEncryptedVault(secretVaultEnvelope, passphrase);
      secretVaultKeyRef.current = key;
      setSecretVaultEnvelope(envelope);
      setSecretEntries(payload.entries);
      setSecretUnlocked(true);
      if (autoApply && payload.entries.length > 0) {
        await applySecretEntriesToStudio(payload.entries, false);
      } else {
        notify(`Unlocked Secret Store (${payload.entries.length} key(s)).`);
      }
    },
    [secretVaultEnvelope, applySecretEntriesToStudio, notify]
  );

  const handleSaveSecretEntry = useCallback(
    async (input: UpsertSecretInput, applyNow: boolean) => {
      const key = secretVaultKeyRef.current;
      if (!key || !secretVaultEnvelope) {
        throw new Error('Unlock your Secret Store first.');
      }
      const { entries: nextEntries, entry } = upsertSecretEntry(secretEntries, input);
      const nextEnv = await encryptVaultPayload(
        key,
        secretVaultEnvelope.saltB64,
        secretVaultEnvelope.iterations,
        nextEntries
      );
      await putSecretVaultEnvelope(nextEnv);
      setSecretVaultEnvelope(nextEnv);
      setSecretEntries(nextEntries);
      if (applyNow && entry.kind !== 'custom') {
        await applySecretEntriesToStudio([entry], false);
      } else {
        notify(`Encrypted and saved "${entry.name}".`);
      }
    },
    [secretVaultEnvelope, secretEntries, applySecretEntriesToStudio, notify]
  );

  const handleDeleteSecretEntry = useCallback(
    async (id: string) => {
      const key = secretVaultKeyRef.current;
      if (!key || !secretVaultEnvelope) return;
      const target = secretEntries.find((e) => e.id === id);
      const nextEntries = secretEntries.filter((e) => e.id !== id);
      const nextEnv = await encryptVaultPayload(
        key,
        secretVaultEnvelope.saltB64,
        secretVaultEnvelope.iterations,
        nextEntries
      );
      await putSecretVaultEnvelope(nextEnv);
      setSecretVaultEnvelope(nextEnv);
      setSecretEntries(nextEntries);
      notify(target ? `Removed "${target.name}" from Secret Store.` : 'Removed key from Secret Store.');
    },
    [secretVaultEnvelope, secretEntries, notify]
  );

  const handleChangeSecretPassphrase = useCallback(
    async (currentPassphrase: string, nextPassphrase: string) => {
      if (!secretVaultEnvelope) throw new Error('No Secret Store found.');
      const { key, envelope, payload } = await changeVaultPassphrase(
        secretVaultEnvelope,
        currentPassphrase,
        nextPassphrase
      );
      await putSecretVaultEnvelope(envelope);
      secretVaultKeyRef.current = key;
      setSecretVaultEnvelope(envelope);
      setSecretEntries(payload.entries);
      notify('Updated Secret Store passphrase and re-encrypted all keys.');
    },
    [secretVaultEnvelope, notify]
  );

  const handleExportSecretBackup = useCallback(() => {
    if (!secretVaultEnvelope) {
      notify('Create a Secret Store before exporting a backup.');
      return;
    }
    const blob = new Blob([JSON.stringify(secretVaultEnvelope, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aio-studio-secret-vault.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Exported encrypted Secret Store backup (ciphertext only).');
  }, [secretVaultEnvelope, notify]);

  const handleImportSecretBackup = useCallback(
    async (file: File) => {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateEncryptedVaultEnvelope(parsed);
      await putSecretVaultEnvelope(validated);
      secretVaultKeyRef.current = null;
      setSecretVaultEnvelope(validated);
      setSecretEntries([]);
      setSecretUnlocked(false);
      notify(`Imported encrypted Secret Store (${validated.entryCount} key(s)). Enter its passphrase to unlock.`);
    },
    [notify]
  );

  const handleDeleteSecretVault = useCallback(async () => {
    await deleteSecretVaultEnvelope();
    secretVaultKeyRef.current = null;
    setSecretVaultEnvelope(null);
    setSecretEntries([]);
    setSecretUnlocked(false);
    notify('Deleted Secret Store from this browser. Projects and audio are untouched.');
  }, [notify]);

  const handleExportSettingsBackup = useCallback(
    async (includeSecretStore: boolean) => {
      const backup = await buildUserSettingsBackup({
        preferences: prefs,
        studioSync: studioSyncState,
        activeAiModel,
        secretStore: secretVaultEnvelope,
        includeSecretStore,
      });
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = getSettingsBackupFilename(backup.exportedAt);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const nextMeta: LibraryMeta = {
        ...meta,
        lastSettingsBackupAt: backup.exportedAt,
      };
      setMeta(nextMeta);
      putMeta(nextMeta).catch(() => {});

      notify(
        backup.includesSecretStore
          ? `Exported all settings including encrypted Secret Store (${backup.data.secretStore?.entryCount ?? 0} key(s)).`
          : 'Exported all workspace, model, and Write settings.'
      );
    },
    [prefs, studioSyncState, activeAiModel, secretVaultEnvelope, meta, notify]
  );

  const handleRestoreSettingsBackup = useCallback(
    async (backup: UserSettingsBackupEnvelope, selection: RestoreSettingsSelection) => {
      const restoredParts: string[] = [];

      if (selection.preferences) {
        savePreferences(backup.data.preferences);
        setPrefs(backup.data.preferences);
        restoredParts.push('preferences');
      }

      if (selection.studioSync) {
        saveStudioSyncState(backup.data.studioSync);
        setStudioSyncState(backup.data.studioSync);
        setActiveAiModel(backup.data.activeAiModel);
        restoredParts.push('models & Write settings');
      }

      if (selection.secretStore && backup.data.secretStore) {
        await putSecretVaultEnvelope(backup.data.secretStore);
        // Clear any unlocked in-memory keys and reset session tokens when replacing vault
        secretVaultKeyRef.current = null;
        setSecretEntries([]);
        setSecretUnlocked(false);
        setSecretVaultEnvelope(backup.data.secretStore);

        const clearSession = selection.preferences
          ? backup.data.preferences.secretStoreClearOnLock
          : prefs.secretStoreClearOnLock;
        if (clearSession) {
          setSyncRuntimeTokens({});
          const currByok = byokSessionIdRef.current;
          if (currByok) {
            byokSessionIdRef.current = null;
            setByokSessionId(null);
            setByokVault((prev) => ({ ...prev, connections: [] }));
            void fetch('/api/byok/disconnect', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currByok}` },
              body: JSON.stringify({}),
            }).catch(() => {});
          }
          const currAce = aceSessionIdRef.current;
          if (currAce) {
            aceSessionIdRef.current = null;
            setAceSessionId(null);
            void fetch('/api/acemusic/disconnect', {
              method: 'POST',
              headers: { Authorization: `Bearer ${currAce}` },
            })
              .then(() => fetch('/api/acemusic/status'))
              .then((res) => (res.ok ? res.json() : null))
              .then((data) => {
                if (!data) return;
                setAceMusicStatus({
                  connected: Boolean(data.connected),
                  source: data.source || 'none',
                  providerId: data.providerId || 'acemusic',
                  baseUrl: data.baseUrl || 'https://api.acemusic.ai',
                  models: Array.isArray(data.models) ? data.models : [],
                  error: data.error,
                });
              })
              .catch(() => {});
          }
        }
        restoredParts.push(`encrypted Secret Store (${backup.data.secretStore.entryCount} key(s))`);
      }

      notify(
        selection.secretStore && backup.data.secretStore
          ? `Restored ${restoredParts.join(', ')}. Unlock Secret Store with the backup passphrase to load keys.`
          : `Restored ${restoredParts.join(', ')}.`
      );
    },
    [prefs.secretStoreClearOnLock, notify]
  );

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
      if (typeof MediaRecorder === 'undefined') {
        notify('Microphone recording is not supported in this browser.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const chosenType = preferredTypes.find((t) =>
        typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(t) : false
      );
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);
      micChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const blob = new Blob(micChunksRef.current, { type: recorder.mimeType || chosenType || 'audio/mp4' });
          studioAudio.unlock();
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

  // --- Google Drive & Google Picker handlers ---
  const handleDriveAuthFailure = useCallback((notice?: string) => {
    clearCachedAccessToken();
    setGoogleNeedsAuth(true);
    setGoogleUserEmail(null);
    setGoogleUserDisplayName(null);
    setGoogleDriveFiles([]);
    setGoogleDriveError(null);
    setGoogleAuthNotice(
      notice || 'Your Google Drive session expired. Please sign in again to continue.'
    );
  }, []);

  const refreshGoogleDriveFiles = useCallback(async (explicitToken?: string) => {
    const token = explicitToken || getAccessToken();
    if (!token) {
      handleDriveAuthFailure('Sign in with Google to view your connected Drive files.');
      return;
    }
    setGoogleLoadingFiles(true);
    setGoogleDriveError(null);
    try {
      const files = await listDriveFiles(token, 20);
      setGoogleDriveFiles(files);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleDriveAuthFailure(err.message);
      } else {
        setGoogleDriveError(
          err instanceof Error ? err.message : 'Could not load files from Google Drive.'
        );
      }
    } finally {
      setGoogleLoadingFiles(false);
    }
  }, [handleDriveAuthFailure]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setGoogleUserEmail(signedInUser.email);
        setGoogleUserDisplayName(signedInUser.displayName);
        setGoogleNeedsAuth(false);
        setIsCheckingGoogleAuth(false);
        void refreshGoogleDriveFiles(accessToken);
      },
      () => {
        setGoogleUserEmail(null);
        setGoogleUserDisplayName(null);
        setGoogleDriveFiles([]);
        setGoogleNeedsAuth(true);
        setIsCheckingGoogleAuth(false);
      }
    );
    return unsubscribe;
  }, [refreshGoogleDriveFiles]);

  const handleGoogleSignIn = useCallback(async () => {
    setGoogleSigningIn(true);
    setGoogleAuthNotice(null);
    setGoogleDriveError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUserEmail(user.email);
      setGoogleUserDisplayName(user.displayName);
      setGoogleNeedsAuth(false);
      notify(`Connected Google Drive (${user.email || 'Google account'}).`);
      await refreshGoogleDriveFiles(accessToken);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.';
      setGoogleAuthNotice(msg);
    } finally {
      setGoogleSigningIn(false);
    }
  }, [notify, refreshGoogleDriveFiles]);

  const handleGoogleSignOut = useCallback(async () => {
    try {
      await googleLogout();
      setGoogleNeedsAuth(true);
      setGoogleUserEmail(null);
      setGoogleUserDisplayName(null);
      setGoogleDriveFiles([]);
      setGoogleDriveError(null);
      setGoogleAuthNotice(null);
      notify('Signed out of Google Drive.');
    } catch {
      notify('Could not sign out of Google Drive.');
    }
  }, [notify]);

  const importDownloadedDriveFile = useCallback(
    async (file: File) => {
      const kind = classifyDriveFileName(file.name, file.type);
      if (kind === 'midi') {
        await handleImportMidiFile(file);
        setGooglePickerModalOpen(false);
        setActiveView('studio');
        return;
      }
      if (kind === 'audio') {
        await handleImportAudioFile(file);
        setGooglePickerModalOpen(false);
        setActiveView('studio');
        return;
      }
      if (file.name.toLowerCase().endsWith('.json') || file.type === 'application/json') {
        try {
          const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
          if (parsed && parsed.format === 'aio-studio-settings-backup') {
            setGooglePickerModalOpen(false);
            setSettingsCategory('data');
            setActiveView('settings');
            notify(
              `Downloaded "${file.name}". Use Settings → User Settings Backup → Restore to review and apply it safely.`
            );
            return;
          }
          if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.audioManifest)) {
            await handleImportFullBundleFile(file);
            setGooglePickerModalOpen(false);
            return;
          }
          if (parsed && Array.isArray(parsed.tracks)) {
            await handleOpenProjectFile(file);
            setGooglePickerModalOpen(false);
            return;
          }
        } catch {
          notify(`Could not parse JSON file "${file.name}".`);
          return;
        }
      }
      await handleQuickImportAnyFile(file);
      setGooglePickerModalOpen(false);
    },
    [handleImportAudioFile, handleImportFullBundleFile, handleImportMidiFile, handleOpenProjectFile, handleQuickImportAnyFile, notify]
  );

  const handleImportGoogleDriveFile = useCallback(
    async (picked: { id: string; name: string; mimeType: string }) => {
      const token = getAccessToken();
      if (!token) {
        handleDriveAuthFailure('Sign in with Google to import files from Drive.');
        return;
      }
      setGoogleBusyAction('import');
      setGoogleDriveError(null);
      try {
        const file = await downloadDriveFile(picked.id, picked.name, picked.mimeType, token);
        await importDownloadedDriveFile(file);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          setGoogleDriveError(
            err instanceof Error ? err.message : `Could not import "${picked.name}".`
          );
        }
      } finally {
        setGoogleBusyAction(null);
      }
    },
    [handleDriveAuthFailure, importDownloadedDriveFile]
  );

  const handleOpenGooglePicker = useCallback(
    async (mode: PickerFilterMode) => {
      const token = getAccessToken();
      if (!token) {
        handleDriveAuthFailure('Sign in with Google to open Google Picker.');
        return;
      }
      setGoogleBusyAction('picker');
      setGoogleDriveError(null);
      try {
        const selected = await openGooglePicker(token, {
          mode,
          multiSelect: false,
          includeUpload: true,
        });
        if (selected.length === 0) {
          return;
        }
        setGoogleBusyAction('import');
        const first = selected[0];
        const file = await downloadDriveFile(first.id, first.name, first.mimeType, token);
        await importDownloadedDriveFile(file);
        void refreshGoogleDriveFiles(token);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          setGoogleDriveError(
            err instanceof Error ? err.message : 'Google Picker could not be opened.'
          );
        }
      } finally {
        setGoogleBusyAction(null);
      }
    },
    [handleDriveAuthFailure, importDownloadedDriveFile, refreshGoogleDriveFiles]
  );

  const handleUploadActiveProjectToDrive = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      handleDriveAuthFailure('Sign in with Google to save projects to Drive.');
      return;
    }
    setGoogleBusyAction('upload-project');
    setGoogleDriveError(null);
    try {
      const safeSlug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
      const fileName = `${safeSlug}.aceproj`;
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const uploaded = await uploadBlobToDrive(blob, fileName, 'application/json', token);
      notify(`Saved "${uploaded.name}" to Google Drive.`);
      await refreshGoogleDriveFiles(token);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleDriveAuthFailure(err.message);
      } else {
        setGoogleDriveError(
          err instanceof Error ? err.message : 'Could not save project to Google Drive.'
        );
      }
    } finally {
      setGoogleBusyAction(null);
    }
  }, [handleDriveAuthFailure, notify, project, refreshGoogleDriveFiles]);

  const handleUploadFullLibraryBundleToDrive = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      handleDriveAuthFailure('Sign in with Google to back up your library to Drive.');
      return;
    }
    setGoogleBusyAction('upload-bundle');
    setGoogleDriveError(null);
    try {
      const bundle = await buildFullLibraryBundle();
      const fileName = `aio-studio-full-library-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
      const uploaded = await uploadBlobToDrive(blob, fileName, 'application/json', token);
      const nextMeta: LibraryMeta = { ...meta, lastFullLibraryExportAt: bundle.exportedAt };
      setMeta(nextMeta);
      await putMeta(nextMeta);
      notify(`Backed up "${uploaded.name}" (${bundle.projects.length} projects) to Google Drive.`);
      await refreshGoogleDriveFiles(token);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleDriveAuthFailure(err.message);
      } else {
        setGoogleDriveError(
          err instanceof Error ? err.message : 'Could not back up library bundle to Google Drive.'
        );
      }
    } finally {
      setGoogleBusyAction(null);
    }
  }, [handleDriveAuthFailure, meta, notify, refreshGoogleDriveFiles]);

  const handleDeleteGoogleDriveFile = useCallback(
    async (fileId: string, fileName: string) => {
      const token = getAccessToken();
      if (!token) {
        handleDriveAuthFailure('Sign in with Google to manage Drive files.');
        return;
      }
      setGoogleBusyAction('delete');
      setGoogleDriveError(null);
      try {
        await deleteDriveFile(fileId, token);
        setGoogleDriveFiles((prev) => prev.filter((f) => f.id !== fileId));
        notify(`Deleted "${fileName}" from Google Drive.`);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          setGoogleDriveError(
            err instanceof Error ? err.message : `Could not delete "${fileName}".`
          );
        }
      } finally {
        setGoogleBusyAction(null);
      }
    },
    [handleDriveAuthFailure, notify]
  );

  const googleDrivePanelProps: GoogleDrivePickerPanelProps = {
    isCheckingAuth: isCheckingGoogleAuth,
    needsAuth: googleNeedsAuth,
    isSigningIn: googleSigningIn,
    authNotice: googleAuthNotice,
    userEmail: googleUserEmail,
    userDisplayName: googleUserDisplayName,
    driveFiles: googleDriveFiles,
    loadingFiles: googleLoadingFiles,
    driveError: googleDriveError,
    busyAction: googleBusyAction,
    onSignIn: () => void handleGoogleSignIn(),
    onSignOut: () => void handleGoogleSignOut(),
    onRefreshFiles: () => void refreshGoogleDriveFiles(),
    onOpenPicker: (mode) => void handleOpenGooglePicker(mode),
    onImportDriveFile: (file) => void handleImportGoogleDriveFile(file),
    onUploadActiveProject: () => void handleUploadActiveProjectToDrive(),
    onUploadFullLibraryBundle: () => void handleUploadFullLibraryBundleToDrive(),
    onDeleteDriveFile: (id, name) => void handleDeleteGoogleDriveFile(id, name),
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
          onOpenGoogleDrivePicker={() => setGooglePickerModalOpen(true)}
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
            onOpenGoogleDrivePicker={() => setGooglePickerModalOpen(true)}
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
            onOpenGoogleDrivePicker={() => setGooglePickerModalOpen(true)}
            toolsProps={sharedToolsProps}
          />
        )}

      {/* Main Studio Workspace Split (kept mounted so playback & state persist) */}
      <div className={activeView === 'studio' ? 'flex flex-1 min-h-0 overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0' : 'hidden'}>
        {/* Left / Center Canvas + Clip Editor */}
        <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
          {/* Compact Mobile / Tablet Transport Bar (<1024px) */}
          <div className="flex lg:hidden shrink-0 items-center justify-between gap-2 border-b border-[#252C3B] bg-[#10141C] px-2.5 py-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSeek(0)}
                aria-label="Return to start"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252C3B] bg-[#151A24] text-[#C5CCD8] active:bg-[#1E2534]"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252C3B] bg-[#151A24] text-[#C5CCD8] active:bg-[#1E2534]"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handlePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className={`flex h-10 w-12 items-center justify-center rounded-lg transition-colors ${
                  isPlaying
                    ? 'bg-emerald-500 text-[#07110D]'
                    : 'bg-emerald-600 text-white active:bg-emerald-500'
                }`}
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
              </button>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-[#D5DAE3] tabular-nums min-w-0">
              <span className="truncate">{formatBarBeat(currentBeat, project.timeSignature[0])}</span>
              <span className="hidden sm:inline text-[#647084]">·</span>
              <span className="hidden sm:inline text-[#8B95A7]">{project.bpm} BPM</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setInspectorOpen((v) => !v);
              }}
              aria-label={inspectorOpen ? 'Close Voices and Mixer panel' : 'Open Voices and Mixer panel'}
              className={`flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium shrink-0 ${
                inspectorOpen
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#252C3B] bg-[#151A24] text-[#C5CCD8]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Mixer</span>
            </button>
          </div>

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

        {/* Compact Right Dock Rail (desktop >=1024px; mobile/tablet uses transport bar button) */}
        <div className="hidden lg:flex w-10 shrink-0 flex-col items-center gap-1 border-l border-[#252C3B] bg-[#0D1016] py-2">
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
          canAutoRoute={byokVault.serverGeminiConfigured || byokVault.connections.length > 0}
          aceSessionId={aceSessionId}
          aceMusicConnected={aceMusicStatus.connected}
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
          onOpenGoogleDrivePicker={() => setGooglePickerModalOpen(true)}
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
          onOpenGoogleDrivePicker={() => setGooglePickerModalOpen(true)}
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
            settingsBackup: {
              rosterModelCount: studioSyncState.models.length,
              customProviderCount: studioSyncState.byokProviders.length,
              lyricSnapshotCount: studioSyncState.lyricSnapshots.length,
              secretStoreEntryCount: secretVaultEnvelope ? secretVaultEnvelope.entryCount : null,
              lastSettingsBackupAt: meta.lastSettingsBackupAt,
              onExportSettingsBackup: handleExportSettingsBackup,
              onRestoreSettingsBackup: handleRestoreSettingsBackup,
            },
            googleDrive: googleDrivePanelProps,
          }}
          secretStore={{
            envelope: secretVaultEnvelope,
            unlocked: secretUnlocked,
            entries: secretEntries,
            loading: secretVaultLoading,
            applying: secretApplying,
            onCreateVault: handleCreateSecretVault,
            onUnlockVault: handleUnlockSecretVault,
            onLockVault: () => lockSecretVault(),
            onSaveSecret: handleSaveSecretEntry,
            onQuickSaveSecret: (input) => handleSaveSecretEntry(input, false),
            onDeleteSecret: handleDeleteSecretEntry,
            onApplyAllSecrets: () => applySecretEntriesToStudio(secretEntries, false),
            onApplySecret: (entry) => applySecretEntriesToStudio([entry], false),
            onChangePassphrase: handleChangeSecretPassphrase,
            onExportEncryptedBackup: handleExportSecretBackup,
            onImportEncryptedBackup: handleImportSecretBackup,
            onDeleteVault: handleDeleteSecretVault,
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

      <GoogleDrivePickerModal
        open={googlePickerModalOpen}
        onClose={() => setGooglePickerModalOpen(false)}
        {...googleDrivePanelProps}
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
