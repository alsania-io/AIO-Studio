import { StudioProject } from './studio';

/** One exact destination set across desktop, tablet, and phone. */
export type PrimaryView = 'home' | 'projects' | 'write' | 'studio';
export type UtilityView = 'settings';
export type AppView = PrimaryView | UtilityView;

export type ProjectStatus = 'draft' | 'in-progress' | 'ready' | 'archived';
export type ProjectStatusFilter = 'all' | 'active' | 'draft' | 'ready' | 'archived' | 'trash';
export type LibraryViewMode = 'list' | 'grid';
export type LibrarySortBy = 'updatedAt' | 'openedAt' | 'name' | 'bpm';
export type CreationMode =
  | 'blank'
  | 'demo'
  | 'import'
  | 'idea-ai'
  | 'deterministic-no-model';

export const LEGACY_PROJECT_STORAGE_KEY = 'acestudio-linux-project-v1';
export const PREFS_STORAGE_KEY = 'aio-studio-prefs-v1';
export const LIBRARY_SCHEMA_VERSION = 1;
export const TRASH_RETENTION_DAYS = 30;
export const MS_PER_DAY = 86_400_000;

/**
 * Lightweight preview summary precomputed strictly on save/import/migrate
 * so virtualized list rows & grid cards never traverse project tracks per render.
 */
export interface ProjectPreview {
  trackCount: number;
  clipCount: number;
  barCount: number;
  audioClipCount: number;
  missingAudioCount: number;
  /** Up to 4 track lanes, each holding normalized clip segments [startFrac, endFrac] flattened as pairs. */
  lanes: number[][];
}

/**
 * Versioned IndexedDB wrapper around an unmodified StudioProject.
 * Zero edits are made to StudioProject, StudioTrack, StudioClip, or MidiNote.
 */
export interface ProjectEnvelope {
  id: string;
  schemaVersion: number;
  project: StudioProject;
  status: ProjectStatus;
  pinned: boolean;
  creationMode?: CreationMode;
  ideaPrompt?: string;
  stylePrompt?: string;
  lyricsDraft?: string;
  openedAt: string;
  updatedAt: string;
  deletedAt?: string;
  purgeAt?: string;
  checksum: string;
  preview: ProjectPreview;
}

export interface AudioBlobRecord {
  audioId: string;
  projectId: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  blob: Blob;
  updatedAt: string;
}

export interface LibraryMeta {
  migratedLegacyProjectV1: boolean;
  migratedProjectCount: number;
  migratedAt?: string;
  legacyKeyStatus: 'present-read-only' | 'absent' | 'deleted';
  legacyAudioNoticeDismissed: boolean;
  legacyMissingAudioCount: number;
  lastSingleProjectExportAt?: string;
  lastFullLibraryExportAt?: string;
  lastSettingsBackupAt?: string;
  lastSyncAt?: string;
  syncProvider?: 'folder' | 'gdrive' | null;
  syncFolderName?: string;
}

export interface StudioPreferences {
  startupView: 'home' | 'projects' | 'studio';
  libraryViewMode: LibraryViewMode;
  librarySortBy: LibrarySortBy;
  /** null = responsive default (auto-expanded at >=1024px, collapsed at 768-1023px). */
  sidebarCollapsed: boolean | null;
  defaultNewBpm: number;
  defaultNewKey: string;
  reducedMotion: boolean;
  secretStoreAutoLockMinutes: 0 | 5 | 15 | 30 | 60;
  secretStoreClearOnLock: boolean;
  tutorialDismissed: boolean;
}

export const DEFAULT_LIBRARY_META: LibraryMeta = {
  migratedLegacyProjectV1: false,
  migratedProjectCount: 0,
  legacyKeyStatus: 'absent',
  legacyAudioNoticeDismissed: false,
  legacyMissingAudioCount: 0,
  syncProvider: null,
};

export const DEFAULT_STUDIO_PREFERENCES: StudioPreferences = {
  startupView: 'home',
  libraryViewMode: 'list',
  librarySortBy: 'updatedAt',
  sidebarCollapsed: null,
  defaultNewBpm: 112,
  defaultNewKey: 'A minor',
  reducedMotion: false,
  secretStoreAutoLockMinutes: 15,
  secretStoreClearOnLock: true,
  tutorialDismissed: false,
};

export interface MissingAudioClipInfo {
  trackId: string;
  trackName: string;
  clipId: string;
  clipName: string;
  audioId: string;
  fileName?: string;
}

export interface FullLibraryBundle {
  format: 'aio-studio-library-bundle';
  schemaVersion: number;
  exportedAt: string;
  projects: ProjectEnvelope[];
  trash: ProjectEnvelope[];
  audioManifest: Array<{
    audioId: string;
    projectId: string;
    mimeType: string;
    fileName: string;
    sizeBytes: number;
    updatedAt: string;
    dataBase64: string;
  }>;
}

export type SyncComparisonState =
  | 'synced'
  | 'local-only'
  | 'remote-only'
  | 'local-newer'
  | 'remote-newer'
  | 'conflict';

export interface SyncDiffItem {
  projectId: string;
  name: string;
  state: SyncComparisonState;
  localUpdatedAt?: string;
  remoteUpdatedAt?: string;
}

/** Fast deterministic FNV-1a checksum used strictly for migration read-back integrity checks. */
export function computeProjectChecksum(project: StudioProject): string {
  const input = JSON.stringify(project);
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function getMissingAudioClips(
  project: StudioProject,
  availableAudioIds: Set<string>
): MissingAudioClipInfo[] {
  const missing: MissingAudioClipInfo[] = [];
  for (const track of project.tracks) {
    if (track.kind !== 'audio') continue;
    for (const clip of track.clips) {
      if (!clip.audioId) continue;
      if (!availableAudioIds.has(clip.audioId)) {
        missing.push({
          trackId: track.id,
          trackName: track.name,
          clipId: clip.id,
          clipName: clip.name,
          audioId: clip.audioId,
          fileName: clip.audioFileName,
        });
      }
    }
  }
  return missing;
}

export function countMissingAudioClips(
  project: StudioProject,
  availableAudioIds: Set<string>
): number {
  return getMissingAudioClips(project, availableAudioIds).length;
}

/** Precomputes a tiny deterministic lane preview summary strictly on write/import/migrate. */
export function computeProjectPreview(
  project: StudioProject,
  availableAudioIds: Set<string> = new Set()
): ProjectPreview {
  const beatsPerBar = project.timeSignature?.[0] || 4;
  const barCount = Math.max(1, project.totalBars || 8);
  const totalBeats = Math.max(4, barCount * beatsPerBar);

  let clipCount = 0;
  let audioClipCount = 0;
  let missingAudioCount = 0;
  const lanes: number[][] = [];

  for (const track of project.tracks) {
    const segs: number[] = [];
    for (const clip of track.clips) {
      clipCount += 1;
      if (track.kind === 'audio' && clip.audioId) {
        audioClipCount += 1;
        if (!availableAudioIds.has(clip.audioId)) {
          missingAudioCount += 1;
        }
      }
      if (lanes.length < 4 && segs.length < 16) {
        const s = Math.max(0, Math.min(1, clip.startBeat / totalBeats));
        const e = Math.max(s + 0.04, Math.min(1, (clip.startBeat + clip.durationBeats) / totalBeats));
        segs.push(Number(s.toFixed(3)), Number(e.toFixed(3)));
      }
    }
    if (lanes.length < 4) {
      lanes.push(segs);
    }
  }

  return {
    trackCount: project.tracks.length,
    clipCount,
    barCount,
    audioClipCount,
    missingAudioCount,
    lanes,
  };
}

export function wrapProjectEnvelope(
  project: StudioProject,
  options: {
    status?: ProjectStatus;
    pinned?: boolean;
    creationMode?: CreationMode;
    ideaPrompt?: string;
    stylePrompt?: string;
    lyricsDraft?: string;
    openedAt?: string;
    updatedAt?: string;
    availableAudioIds?: Set<string>;
  } = {}
): ProjectEnvelope {
  const now = new Date().toISOString();
  const updatedAt = options.updatedAt || project.updatedAt || now;
  return {
    id: project.id,
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    project: { ...project, updatedAt },
    status: options.status || 'draft',
    pinned: Boolean(options.pinned),
    creationMode: options.creationMode,
    ideaPrompt: options.ideaPrompt,
    stylePrompt: options.stylePrompt,
    lyricsDraft: options.lyricsDraft,
    openedAt: options.openedAt || updatedAt,
    updatedAt,
    checksum: computeProjectChecksum({ ...project, updatedAt }),
    preview: computeProjectPreview(project, options.availableAudioIds),
  };
}

export function trashEnvelope(envelope: ProjectEnvelope, nowMs = Date.now()): ProjectEnvelope {
  const deletedAt = new Date(nowMs).toISOString();
  const purgeAt = new Date(nowMs + TRASH_RETENTION_DAYS * MS_PER_DAY).toISOString();
  return {
    ...envelope,
    deletedAt,
    purgeAt,
  };
}

export function restoreEnvelopeFromTrash(envelope: ProjectEnvelope): ProjectEnvelope {
  const rest: ProjectEnvelope = { ...envelope };
  delete rest.deletedAt;
  delete rest.purgeAt;
  return rest;
}

export function daysUntilPurge(purgeAt?: string, nowMs = Date.now()): number {
  if (!purgeAt) return TRASH_RETENTION_DAYS;
  const target = Date.parse(purgeAt);
  if (Number.isNaN(target)) return TRASH_RETENTION_DAYS;
  return Math.max(0, Math.ceil((target - nowMs) / MS_PER_DAY));
}

export function isPurgeDue(purgeAt?: string, nowMs = Date.now()): boolean {
  if (!purgeAt) return false;
  const target = Date.parse(purgeAt);
  return !Number.isNaN(target) && nowMs >= target;
}

/**
 * Lock 4: Legacy-key deletion unlocks ONLY after a full library bundle export,
 * never after a single-project `.aceproj` export.
 */
export function canDeleteLegacyKey(meta: LibraryMeta): boolean {
  return Boolean(meta.lastFullLibraryExportAt && meta.legacyKeyStatus === 'present-read-only');
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'just now';
  const diffSec = Math.max(0, Math.floor((nowMs - t) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function filterAndSortEnvelopes(
  items: ProjectEnvelope[],
  trashItems: ProjectEnvelope[],
  options: {
    query: string;
    statusFilter: ProjectStatusFilter;
    sortBy: LibrarySortBy;
  }
): ProjectEnvelope[] {
  const q = options.query.trim().toLowerCase();
  const base = options.statusFilter === 'trash' ? trashItems : items;

  const filtered = base.filter((env) => {
    if (options.statusFilter !== 'trash') {
      if (options.statusFilter === 'active') {
        if (env.status === 'archived') return false;
      } else if (options.statusFilter === 'all') {
        if (env.status === 'archived') return false;
      } else if (env.status !== options.statusFilter) {
        return false;
      }
    }
    if (!q) return true;
    if (env.project.name.toLowerCase().includes(q)) return true;
    if (env.project.keySignature.toLowerCase().includes(q)) return true;
    if (env.ideaPrompt && env.ideaPrompt.toLowerCase().includes(q)) return true;
    if (env.project.tracks.some((t) => t.name.toLowerCase().includes(q))) return true;
    return false;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (options.statusFilter !== 'trash' && a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    if (options.sortBy === 'name') {
      return a.project.name.localeCompare(b.project.name);
    }
    if (options.sortBy === 'bpm') {
      return b.project.bpm - a.project.bpm;
    }
    if (options.sortBy === 'openedAt') {
      return Date.parse(b.openedAt) - Date.parse(a.openedAt);
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  return sorted;
}

export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
  offsetTop: number;
  totalHeight: number;
}

/** Pure virtualization window math for low-end smooth scrolling across 500+ projects. */
export function computeVirtualWindow(
  totalCount: number,
  containerHeight: number,
  scrollTop: number,
  itemHeight: number,
  overscan = 4
): VirtualWindow {
  const safeHeight = Math.max(1, itemHeight);
  const totalHeight = Math.max(0, totalCount * safeHeight);
  if (totalCount <= 0) {
    return { startIndex: 0, endIndex: 0, offsetTop: 0, totalHeight: 0 };
  }
  const safeContainer = Math.max(safeHeight, containerHeight);
  const safeScroll = Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - safeContainer)));
  const rawStart = Math.floor(safeScroll / safeHeight);
  const visibleCount = Math.ceil(safeContainer / safeHeight);
  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(totalCount, rawStart + visibleCount + overscan);
  return {
    startIndex,
    endIndex,
    offsetTop: startIndex * safeHeight,
    totalHeight,
  };
}

/** Pure sync manifest diff used by Folder Sync (Phase 3A) and Google Drive Sync (Phase 3B). */
export function compareSyncManifests(
  localItems: ProjectEnvelope[],
  remoteItems: ProjectEnvelope[],
  lastSyncedAt?: string
): SyncDiffItem[] {
  const localMap = new Map(localItems.map((e) => [e.id, e]));
  const remoteMap = new Map(remoteItems.map((e) => [e.id, e]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
  const syncMs = lastSyncedAt ? Date.parse(lastSyncedAt) : 0;
  const diffs: SyncDiffItem[] = [];

  for (const id of allIds) {
    const loc = localMap.get(id);
    const rem = remoteMap.get(id);
    if (loc && !rem) {
      diffs.push({ projectId: id, name: loc.project.name, state: 'local-only', localUpdatedAt: loc.updatedAt });
      continue;
    }
    if (!loc && rem) {
      diffs.push({ projectId: id, name: rem.project.name, state: 'remote-only', remoteUpdatedAt: rem.updatedAt });
      continue;
    }
    if (loc && rem) {
      if (loc.checksum === rem.checksum) {
        diffs.push({
          projectId: id,
          name: loc.project.name,
          state: 'synced',
          localUpdatedAt: loc.updatedAt,
          remoteUpdatedAt: rem.updatedAt,
        });
        continue;
      }
      const locMs = Date.parse(loc.updatedAt) || 0;
      const remMs = Date.parse(rem.updatedAt) || 0;
      if (syncMs > 0 && locMs > syncMs && remMs > syncMs) {
        diffs.push({
          projectId: id,
          name: loc.project.name,
          state: 'conflict',
          localUpdatedAt: loc.updatedAt,
          remoteUpdatedAt: rem.updatedAt,
        });
      } else if (locMs >= remMs) {
        diffs.push({
          projectId: id,
          name: loc.project.name,
          state: 'local-newer',
          localUpdatedAt: loc.updatedAt,
          remoteUpdatedAt: rem.updatedAt,
        });
      } else {
        diffs.push({
          projectId: id,
          name: loc.project.name,
          state: 'remote-newer',
          localUpdatedAt: loc.updatedAt,
          remoteUpdatedAt: rem.updatedAt,
        });
      }
    }
  }

  return diffs;
}

export function loadPreferences(): StudioPreferences {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_STUDIO_PREFERENCES };
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StudioPreferences>;
    return {
      startupView:
        parsed.startupView === 'home' || parsed.startupView === 'projects' || parsed.startupView === 'studio'
          ? parsed.startupView
          : DEFAULT_STUDIO_PREFERENCES.startupView,
      libraryViewMode:
        parsed.libraryViewMode === 'list' || parsed.libraryViewMode === 'grid'
          ? parsed.libraryViewMode
          : DEFAULT_STUDIO_PREFERENCES.libraryViewMode,
      librarySortBy:
        parsed.librarySortBy === 'updatedAt' ||
        parsed.librarySortBy === 'openedAt' ||
        parsed.librarySortBy === 'name' ||
        parsed.librarySortBy === 'bpm'
          ? parsed.librarySortBy
          : DEFAULT_STUDIO_PREFERENCES.librarySortBy,
      sidebarCollapsed:
        typeof parsed.sidebarCollapsed === 'boolean' ? parsed.sidebarCollapsed : null,
      defaultNewBpm:
        typeof parsed.defaultNewBpm === 'number' && parsed.defaultNewBpm >= 40 && parsed.defaultNewBpm <= 220
          ? Math.round(parsed.defaultNewBpm)
          : DEFAULT_STUDIO_PREFERENCES.defaultNewBpm,
      defaultNewKey:
        typeof parsed.defaultNewKey === 'string' && parsed.defaultNewKey.trim()
          ? parsed.defaultNewKey
          : DEFAULT_STUDIO_PREFERENCES.defaultNewKey,
      reducedMotion: Boolean(parsed.reducedMotion),
      secretStoreAutoLockMinutes:
        parsed.secretStoreAutoLockMinutes === 0 ||
        parsed.secretStoreAutoLockMinutes === 5 ||
        parsed.secretStoreAutoLockMinutes === 15 ||
        parsed.secretStoreAutoLockMinutes === 30 ||
        parsed.secretStoreAutoLockMinutes === 60
          ? parsed.secretStoreAutoLockMinutes
          : DEFAULT_STUDIO_PREFERENCES.secretStoreAutoLockMinutes,
      secretStoreClearOnLock:
        typeof parsed.secretStoreClearOnLock === 'boolean'
          ? parsed.secretStoreClearOnLock
          : DEFAULT_STUDIO_PREFERENCES.secretStoreClearOnLock,
      tutorialDismissed:
        typeof parsed.tutorialDismissed === 'boolean'
          ? parsed.tutorialDismissed
          : DEFAULT_STUDIO_PREFERENCES.tutorialDismissed,
    };
  } catch {
    return { ...DEFAULT_STUDIO_PREFERENCES };
  }
}

export function savePreferences(prefs: StudioPreferences): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors for lightweight prefs
  }
}
