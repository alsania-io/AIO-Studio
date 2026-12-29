import { StudioProject } from '../types/studio';
import {
  AudioBlobRecord,
  DEFAULT_LIBRARY_META,
  FullLibraryBundle,
  LEGACY_PROJECT_STORAGE_KEY,
  LIBRARY_SCHEMA_VERSION,
  LibraryMeta,
  ProjectEnvelope,
  SyncDiffItem,
  canDeleteLegacyKey,
  compareSyncManifests,
  computeProjectChecksum,
  computeProjectPreview,
  countMissingAudioClips,
  isPurgeDue,
  wrapProjectEnvelope,
} from '../types/library';
import { createDemoProject } from '../data/demoProject';

import { EncryptedSecretVaultEnvelope, validateEncryptedVaultEnvelope } from '../types/secretStore';

const DB_NAME = 'aio-studio-db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_AUDIO = 'audioBlobs';
const STORE_TRASH = 'trash';
const STORE_META = 'meta';
const STORE_SECRETS = 'secrets';
const META_KEY = 'library-meta-v1';
const SECRETS_KEY = 'secret-vault-v1';
const BUNDLE_FILENAME = 'aio-studio-library-bundle.json';

export class StorageQuotaError extends Error {
  constructor(message = 'Browser storage quota exceeded. Export a full library backup or empty Trash to free space.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        const store = db.createObjectStore(STORE_AUDIO, { keyPath: 'audioId' });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TRASH)) {
        db.createObjectStore(STORE_TRASH, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SECRETS)) {
        db.createObjectStore(STORE_SECRETS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB.'));
    };
  });
  return dbPromise;
}

function wrapReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      if (isQuotaError(req.error)) reject(new StorageQuotaError());
      else reject(req.error || new Error('IndexedDB request failed.'));
    };
  });
}

function wrapTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      if (isQuotaError(tx.error)) reject(new StorageQuotaError());
      else reject(tx.error || new Error('IndexedDB transaction failed.'));
    };
    tx.onabort = () => {
      if (isQuotaError(tx.error)) reject(new StorageQuotaError());
      else reject(tx.error || new Error('IndexedDB transaction aborted.'));
    };
  });
}

export async function getMeta(): Promise<LibraryMeta> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = (await wrapReq(tx.objectStore(STORE_META).get(META_KEY))) as
    | { key: string; value: LibraryMeta }
    | undefined;
  return row?.value ? { ...DEFAULT_LIBRARY_META, ...row.value } : { ...DEFAULT_LIBRARY_META };
}

export async function putMeta(next: LibraryMeta): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put({ key: META_KEY, value: next });
  await wrapTx(tx);
}

export async function getSecretVaultEnvelope(): Promise<EncryptedSecretVaultEnvelope | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_SECRETS, 'readonly');
  const row = (await wrapReq(tx.objectStore(STORE_SECRETS).get(SECRETS_KEY))) as
    | { key: string; value: unknown }
    | undefined;
  if (!row?.value) return null;
  return validateEncryptedVaultEnvelope(row.value);
}

export async function putSecretVaultEnvelope(envelope: EncryptedSecretVaultEnvelope): Promise<void> {
  const validated = validateEncryptedVaultEnvelope(envelope);
  const db = await openDb();
  const tx = db.transaction(STORE_SECRETS, 'readwrite');
  tx.objectStore(STORE_SECRETS).put({ key: SECRETS_KEY, value: validated });
  await wrapTx(tx);
}

export async function deleteSecretVaultEnvelope(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SECRETS, 'readwrite');
  tx.objectStore(STORE_SECRETS).delete(SECRETS_KEY);
  await wrapTx(tx);
}

export async function listProjects(): Promise<ProjectEnvelope[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  return (await wrapReq(tx.objectStore(STORE_PROJECTS).getAll())) as ProjectEnvelope[];
}

export async function getProject(id: string): Promise<ProjectEnvelope | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  return (await wrapReq(tx.objectStore(STORE_PROJECTS).get(id))) as ProjectEnvelope | undefined;
}

export async function putProject(envelope: ProjectEnvelope): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  tx.objectStore(STORE_PROJECTS).put(envelope);
  await wrapTx(tx);
}

export async function deleteProjectRecord(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  tx.objectStore(STORE_PROJECTS).delete(id);
  await wrapTx(tx);
}

export async function listTrash(): Promise<ProjectEnvelope[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRASH, 'readonly');
  return (await wrapReq(tx.objectStore(STORE_TRASH).getAll())) as ProjectEnvelope[];
}

export async function putTrash(envelope: ProjectEnvelope): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRASH, 'readwrite');
  tx.objectStore(STORE_TRASH).put(envelope);
  await wrapTx(tx);
}

export async function deleteTrashRecord(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_TRASH, 'readwrite');
  tx.objectStore(STORE_TRASH).delete(id);
  await wrapTx(tx);
}

export async function saveAudioBlob(record: AudioBlobRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  tx.objectStore(STORE_AUDIO).put(record);
  await wrapTx(tx);
}

export async function getAudioBlob(audioId: string): Promise<AudioBlobRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  return (await wrapReq(tx.objectStore(STORE_AUDIO).get(audioId))) as AudioBlobRecord | undefined;
}

export async function getAllAudioBlobIds(): Promise<Set<string>> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  const keys = (await wrapReq(tx.objectStore(STORE_AUDIO).getAllKeys())) as IDBValidKey[];
  return new Set(keys.map(String));
}

export async function listAllAudioBlobs(): Promise<AudioBlobRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  return (await wrapReq(tx.objectStore(STORE_AUDIO).getAll())) as AudioBlobRecord[];
}

export async function deleteAudioBlobsForProject(projectId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  const store = tx.objectStore(STORE_AUDIO);
  const idx = store.index('projectId');
  const keys = (await wrapReq(idx.getAllKeys(projectId))) as IDBValidKey[];
  for (const key of keys) {
    store.delete(key);
  }
  await wrapTx(tx);
}

export interface StorageHealthInfo {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
}

export async function checkStorageHealth(requestPersist = false): Promise<StorageHealthInfo> {
  const supported = typeof navigator !== 'undefined' && Boolean(navigator.storage);
  if (!supported) {
    return { supported: false, persisted: false, usageBytes: 0, quotaBytes: 0 };
  }
  let persisted = false;
  try {
    if (requestPersist && navigator.storage.persist) {
      persisted = await navigator.storage.persist();
    } else if (navigator.storage.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    persisted = false;
  }
  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage || 0;
      quotaBytes = est.quota || 0;
    }
  } catch {
    // Best-effort readout
  }
  return { supported, persisted, usageBytes, quotaBytes };
}

export interface HydrationResult {
  projects: ProjectEnvelope[];
  trash: ProjectEnvelope[];
  audioIds: Set<string>;
  meta: LibraryMeta;
  storageHealth: StorageHealthInfo;
  purgeDueCount: number;
}

/**
 * One-time idempotent legacy migration (ZERO dual-writes).
 * Reads `acestudio-linux-project-v1` non-destructively, writes to IndexedDB `projects`,
 * reads back to verify ID/track count/checksum, and leaves the old key read-only.
 */
export async function hydrateAndMigrateLibrary(): Promise<HydrationResult> {
  const meta = await getMeta();
  const audioIds = await getAllAudioBlobIds();
  let projects = await listProjects();
  const trash = await listTrash();
  let nextMeta: LibraryMeta = { ...meta };
  let metaDirty = false;

  if (!meta.migratedLegacyProjectV1) {
    let rawLegacy: string | null = null;
    try {
      rawLegacy = typeof localStorage !== 'undefined' ? localStorage.getItem(LEGACY_PROJECT_STORAGE_KEY) : null;
    } catch {
      rawLegacy = null;
    }

    if (rawLegacy) {
      try {
        const parsed = JSON.parse(rawLegacy) as StudioProject;
        if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
          const safeProject: StudioProject = {
            ...parsed,
            id: parsed.id || 'legacy-migrated-project',
            name: parsed.name || 'Migrated Session',
          };
          const envelope = wrapProjectEnvelope(safeProject, {
            status: 'in-progress',
            availableAudioIds: audioIds,
          });
          await putProject(envelope);

          // Read-back verification (ID, track count, checksum)
          const verified = await getProject(envelope.id);
          if (
            !verified ||
            verified.id !== envelope.id ||
            verified.project.tracks.length !== safeProject.tracks.length ||
            verified.checksum !== computeProjectChecksum(verified.project)
          ) {
            throw new Error('Migration verification failed on read-back.');
          }

          const missingCount = countMissingAudioClips(verified.project, audioIds);
          nextMeta = {
            ...nextMeta,
            migratedLegacyProjectV1: true,
            migratedProjectCount: 1,
            migratedAt: new Date().toISOString(),
            legacyKeyStatus: 'present-read-only',
            legacyAudioNoticeDismissed: false,
            legacyMissingAudioCount: missingCount,
          };
          metaDirty = true;
          projects = await listProjects();
        } else {
          nextMeta = {
            ...nextMeta,
            migratedLegacyProjectV1: true,
            migratedProjectCount: 0,
            migratedAt: new Date().toISOString(),
            legacyKeyStatus: 'present-read-only',
            legacyMissingAudioCount: 0,
          };
          metaDirty = true;
        }
      } catch {
        // Leave legacy key untouched and surface empty library or existing entries
        nextMeta = {
          ...nextMeta,
          migratedLegacyProjectV1: false,
          legacyKeyStatus: 'present-read-only',
        };
      }
    } else {
      nextMeta = {
        ...nextMeta,
        migratedLegacyProjectV1: true,
        migratedProjectCount: 0,
        migratedAt: new Date().toISOString(),
        legacyKeyStatus: 'absent',
        legacyMissingAudioCount: 0,
      };
      metaDirty = true;
    }
  }

  // First-ever launch with zero projects: seed one starter demo session cleanly into IndexedDB
  if (projects.length === 0 && trash.length === 0) {
    const demo = createDemoProject();
    const demoEnv = wrapProjectEnvelope(demo, {
      status: 'ready',
      creationMode: 'demo',
      availableAudioIds: audioIds,
    });
    await putProject(demoEnv);
    projects = [demoEnv];
  }

  if (metaDirty) {
    await putMeta(nextMeta);
  }

  const storageHealth = await checkStorageHealth(true);
  const purgeDueCount = trash.filter((t) => isPurgeDue(t.purgeAt)).length;

  return {
    projects,
    trash,
    audioIds,
    meta: nextMeta,
    storageHealth,
    purgeDueCount,
  };
}

/**
 * Lock 4: Throws unless a FULL library bundle export has been completed.
 */
export async function deleteLegacyLocalStorageKey(): Promise<LibraryMeta> {
  const meta = await getMeta();
  if (!canDeleteLegacyKey(meta)) {
    throw new Error(
      'Export a full library bundle backup first to unlock legacy key removal. Single .aceproj exports do not unlock this.'
    );
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_PROJECT_STORAGE_KEY);
  }
  const next: LibraryMeta = { ...meta, legacyKeyStatus: 'deleted' };
  await putMeta(next);
  return next;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(b64: string, mimeType: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export async function buildFullLibraryBundle(): Promise<FullLibraryBundle> {
  const [projects, trash, blobs] = await Promise.all([
    listProjects(),
    listTrash(),
    listAllAudioBlobs(),
  ]);
  const audioManifest = await Promise.all(
    blobs.map(async (rec) => ({
      audioId: rec.audioId,
      projectId: rec.projectId,
      mimeType: rec.mimeType,
      fileName: rec.fileName,
      sizeBytes: rec.sizeBytes,
      updatedAt: rec.updatedAt,
      dataBase64: await blobToBase64(rec.blob),
    }))
  );
  return {
    format: 'aio-studio-library-bundle',
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    projects,
    trash,
    audioManifest,
  };
}

export async function importFullLibraryBundle(
  bundle: FullLibraryBundle,
  strategy: 'merge' | 'prefer-remote' = 'merge'
): Promise<{ importedProjects: number; importedAudio: number }> {
  if (!bundle || bundle.format !== 'aio-studio-library-bundle' || !Array.isArray(bundle.projects)) {
    throw new Error('Invalid AIO Studio library bundle file.');
  }

  let importedAudio = 0;
  const existingAudioIds = await getAllAudioBlobIds();
  if (Array.isArray(bundle.audioManifest)) {
    for (const item of bundle.audioManifest) {
      if (!item.audioId || !item.dataBase64) continue;
      if (strategy === 'merge' && existingAudioIds.has(item.audioId)) continue;
      const blob = base64ToBlob(item.dataBase64, item.mimeType);
      await saveAudioBlob({
        audioId: item.audioId,
        projectId: item.projectId,
        mimeType: item.mimeType,
        fileName: item.fileName,
        sizeBytes: blob.size,
        blob,
        updatedAt: item.updatedAt || new Date().toISOString(),
      });
      existingAudioIds.add(item.audioId);
      importedAudio += 1;
    }
  }

  const localProjects = await listProjects();
  const localMap = new Map(localProjects.map((p) => [p.id, p]));
  let importedProjects = 0;

  for (const remoteEnv of bundle.projects) {
    if (!remoteEnv?.id || !remoteEnv.project) continue;
    const localEnv = localMap.get(remoteEnv.id);
    if (localEnv && strategy === 'merge') {
      const locMs = Date.parse(localEnv.updatedAt) || 0;
      const remMs = Date.parse(remoteEnv.updatedAt) || 0;
      if (locMs >= remMs) continue;
    }
    const nextEnv: ProjectEnvelope = {
      ...remoteEnv,
      preview: computeProjectPreview(remoteEnv.project, existingAudioIds),
    };
    await putProject(nextEnv);
    importedProjects += 1;
  }

  if (Array.isArray(bundle.trash)) {
    const localTrash = await listTrash();
    const trashIds = new Set(localTrash.map((t) => t.id));
    for (const tEnv of bundle.trash) {
      if (!tEnv?.id || !tEnv.project) continue;
      if (!trashIds.has(tEnv.id) || strategy === 'prefer-remote') {
        await putTrash(tEnv);
      }
    }
  }

  return { importedProjects, importedAudio };
}

export interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export function isFolderSyncSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function pickSyncFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) {
    throw new Error('Direct folder sync requires a Chromium-based browser. Use Manual Full Bundle Export/Import instead.');
  }
  return picker({ mode: 'readwrite' });
}

export async function inspectSyncFolder(
  handle: FileSystemDirectoryHandle,
  lastSyncedAt?: string
): Promise<{ diffs: SyncDiffItem[]; remoteBundle: FullLibraryBundle | null }> {
  const localProjects = await listProjects();
  try {
    const fileHandle = await handle.getFileHandle(BUNDLE_FILENAME, { create: false });
    const file = await fileHandle.getFile();
    const parsed = JSON.parse(await file.text()) as FullLibraryBundle;
    if (parsed?.format !== 'aio-studio-library-bundle') {
      return { diffs: compareSyncManifests(localProjects, [], lastSyncedAt), remoteBundle: null };
    }
    return {
      diffs: compareSyncManifests(localProjects, parsed.projects || [], lastSyncedAt),
      remoteBundle: parsed,
    };
  } catch {
    return { diffs: compareSyncManifests(localProjects, [], lastSyncedAt), remoteBundle: null };
  }
}

export async function writeBundleToSyncFolder(
  handle: FileSystemDirectoryHandle,
  bundle: FullLibraryBundle
): Promise<void> {
  const fileHandle = await handle.getFileHandle(BUNDLE_FILENAME, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(bundle));
  await writable.close();
}

export async function syncWithFolder(
  handle: FileSystemDirectoryHandle,
  resolution: 'merge-keep-newer' | 'keep-both' | 'push-local' = 'merge-keep-newer'
): Promise<{ syncedAt: string; pulledCount: number; pushedCount: number; conflicts: SyncDiffItem[] }> {
  const meta = await getMeta();
  const { diffs, remoteBundle } = await inspectSyncFolder(handle, meta.lastSyncAt);
  const conflicts = diffs.filter((d) => d.state === 'conflict');

  let pulledCount = 0;
  if (remoteBundle && resolution !== 'push-local') {
    if (resolution === 'keep-both' && conflicts.length > 0) {
      const conflictIds = new Set(conflicts.map((c) => c.projectId));
      const adjustedProjects = remoteBundle.projects.map((p) => {
        if (!conflictIds.has(p.id)) return p;
        const copyId = `${p.id}-cloud-${Date.now().toString(36)}`;
        return {
          ...p,
          id: copyId,
          project: {
            ...p.project,
            id: copyId,
            name: `${p.project.name} (Cloud Copy)`,
          },
        };
      });
      const res = await importFullLibraryBundle({ ...remoteBundle, projects: adjustedProjects }, 'merge');
      pulledCount = res.importedProjects;
    } else {
      const res = await importFullLibraryBundle(remoteBundle, 'merge');
      pulledCount = res.importedProjects;
    }
  }

  const nextBundle = await buildFullLibraryBundle();
  await writeBundleToSyncFolder(handle, nextBundle);
  const syncedAt = new Date().toISOString();
  const nextMeta: LibraryMeta = {
    ...meta,
    lastSyncAt: syncedAt,
    lastFullLibraryExportAt: syncedAt,
    syncProvider: 'folder',
    syncFolderName: handle.name,
  };
  await putMeta(nextMeta);

  return {
    syncedAt,
    pulledCount,
    pushedCount: nextBundle.projects.length,
    conflicts,
  };
}
