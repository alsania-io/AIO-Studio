import { ActiveAiModelSelection, SERVER_GEMINI_SELECTION } from './byok';
import {
  DEFAULT_STUDIO_PREFERENCES,
  StudioPreferences,
} from './library';
import {
  EncryptedSecretVaultEnvelope,
  validateEncryptedVaultEnvelope,
} from './secretStore';
import {
  StudioSyncState,
  parseStudioSyncState,
} from './studioSync';

export const SETTINGS_BACKUP_FORMAT = 'aio-studio-settings-backup' as const;
export const SETTINGS_BACKUP_VERSION = 1 as const;
export const MAX_SETTINGS_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

export interface SettingsBackupPayload {
  preferences: StudioPreferences;
  studioSync: StudioSyncState;
  activeAiModel: ActiveAiModelSelection;
  /** Strictly AES-256-GCM ciphertext envelope or null — never plaintext keys or passphrase. */
  secretStore: EncryptedSecretVaultEnvelope | null;
}

export interface UserSettingsBackupEnvelope {
  format: typeof SETTINGS_BACKUP_FORMAT;
  version: typeof SETTINGS_BACKUP_VERSION;
  exportedAt: string;
  checksumSha256: string;
  includesSecretStore: boolean;
  data: SettingsBackupPayload;
}

export interface RestoreSettingsSelection {
  preferences: boolean;
  studioSync: boolean;
  secretStore: boolean;
}

export function sanitizeStudioPreferences(raw: unknown): StudioPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STUDIO_PREFERENCES };
  }
  const parsed = raw as Partial<StudioPreferences>;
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
      typeof parsed.defaultNewBpm === 'number' &&
      Number.isFinite(parsed.defaultNewBpm) &&
      parsed.defaultNewBpm >= 40 &&
      parsed.defaultNewBpm <= 220
        ? Math.round(parsed.defaultNewBpm)
        : DEFAULT_STUDIO_PREFERENCES.defaultNewBpm,
    defaultNewKey:
      typeof parsed.defaultNewKey === 'string' && parsed.defaultNewKey.trim()
        ? parsed.defaultNewKey.trim().slice(0, 32)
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
}

function sanitizeActiveAiModel(raw: unknown): ActiveAiModelSelection {
  if (!raw || typeof raw !== 'object') {
    return { ...SERVER_GEMINI_SELECTION };
  }
  const obj = raw as Record<string, unknown>;
  const providerId = typeof obj.providerId === 'string' ? obj.providerId.trim().slice(0, 64) : '';
  const modelId = typeof obj.modelId === 'string' ? obj.modelId.trim().slice(0, 160) : '';
  const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 160) : '';
  if (!providerId || !modelId) {
    return { ...SERVER_GEMINI_SELECTION };
  }
  return {
    providerId: providerId as ActiveAiModelSelection['providerId'],
    modelId,
    label: label || `${providerId} · ${modelId}`,
  };
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeSettingsBackupChecksum(data: SettingsBackupPayload): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable for backup integrity verification.');
  }
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const digest = await subtle.digest('SHA-256', encoded);
  return toHex(digest);
}

/**
 * Builds a complete, sanitized, checksum-verified User Settings Backup envelope.
 * Plaintext API keys are stripped from `studioSync`; `secretStore` contains only the
 * encrypted AES-256-GCM envelope.
 */
export async function buildUserSettingsBackup(params: {
  preferences: StudioPreferences;
  studioSync: StudioSyncState;
  activeAiModel: ActiveAiModelSelection;
  secretStore: EncryptedSecretVaultEnvelope | null;
  includeSecretStore?: boolean;
  exportedAt?: string;
}): Promise<UserSettingsBackupEnvelope> {
  const shouldIncludeSecret = Boolean(params.includeSecretStore ?? true) && params.secretStore !== null;
  const validatedSecret = shouldIncludeSecret
    ? validateEncryptedVaultEnvelope(params.secretStore)
    : null;

  const data: SettingsBackupPayload = {
    preferences: sanitizeStudioPreferences(params.preferences),
    studioSync: parseStudioSyncState(params.studioSync),
    activeAiModel: sanitizeActiveAiModel(params.activeAiModel),
    secretStore: validatedSecret,
  };

  const checksumSha256 = await computeSettingsBackupChecksum(data);

  return {
    format: SETTINGS_BACKUP_FORMAT,
    version: SETTINGS_BACKUP_VERSION,
    exportedAt: params.exportedAt || new Date().toISOString(),
    checksumSha256,
    includesSecretStore: validatedSecret !== null,
    data,
  };
}

/**
 * Parses and strictly validates an imported User Settings Backup JSON string.
 * Verifies format, version, size limit, SHA-256 checksum, sanitized preferences/models,
 * and encrypted Secret Store parameters before returning data for preview & restore.
 */
export async function parseAndVerifySettingsBackup(rawJson: string): Promise<UserSettingsBackupEnvelope> {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    throw new Error('Backup file is empty.');
  }
  if (rawJson.length > MAX_SETTINGS_BACKUP_BYTES) {
    throw new Error('Settings backup file exceeds the 5 MB limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('File is not a valid AIO Studio settings backup.');
  }

  const root = parsed as Record<string, unknown>;
  if (root.format !== SETTINGS_BACKUP_FORMAT || root.version !== SETTINGS_BACKUP_VERSION) {
    throw new Error('File is not a supported AIO Studio settings backup.');
  }

  const claimedChecksum =
    typeof root.checksumSha256 === 'string' ? root.checksumSha256.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(claimedChecksum)) {
    throw new Error('Settings backup checksum is missing or invalid.');
  }

  if (!root.data || typeof root.data !== 'object' || Array.isArray(root.data)) {
    throw new Error('Settings backup data section is missing or invalid.');
  }

  const rawData = root.data as Record<string, unknown>;

  // First verify integrity over the raw serialized data object as exported
  const actualRawChecksum = await computeSettingsBackupChecksum(
    rawData as unknown as SettingsBackupPayload
  );
  if (!constantTimeHexEqual(actualRawChecksum, claimedChecksum)) {
    throw new Error('Settings backup integrity check failed — the file may be corrupted or modified.');
  }

  // Then strictly sanitize every section before anything touches app state or IndexedDB
  const validatedSecret =
    rawData.secretStore !== null && rawData.secretStore !== undefined
      ? validateEncryptedVaultEnvelope(rawData.secretStore)
      : null;

  const data: SettingsBackupPayload = {
    preferences: sanitizeStudioPreferences(rawData.preferences),
    studioSync: parseStudioSyncState(rawData.studioSync),
    activeAiModel: sanitizeActiveAiModel(rawData.activeAiModel),
    secretStore: validatedSecret,
  };

  return {
    format: SETTINGS_BACKUP_FORMAT,
    version: SETTINGS_BACKUP_VERSION,
    exportedAt:
      typeof root.exportedAt === 'string' && root.exportedAt.trim()
        ? root.exportedAt
        : new Date().toISOString(),
    checksumSha256: claimedChecksum,
    includesSecretStore: validatedSecret !== null,
    data,
  };
}

export function getSettingsBackupFilename(isoDate = new Date().toISOString()): string {
  const day = isoDate.slice(0, 10);
  const safeDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : 'backup';
  return `aio-studio-settings-backup-${safeDay}.json`;
}
