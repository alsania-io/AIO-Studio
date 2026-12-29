/**
 * Client-side encrypted Secret Store engine (Web Crypto API).
 *
 * Uses PBKDF2-SHA256 (600,000 iterations by default) to derive a non-extractable
 * AES-256-GCM CryptoKey from a user-chosen passphrase. Only the ciphertext,
 * random salt, random 12-byte IV, and public metadata are stored in IndexedDB.
 *
 * The raw passphrase is never stored, logged, or serialized. Decrypted secret
 * values exist strictly in JS memory while the vault is unlocked.
 */

export type SecretKind = 'byok-official' | 'custom-provider' | 'acemusic' | 'custom';

export interface SecretEntry {
  id: string;
  name: string;
  kind: SecretKind;
  /** Official BYOK provider ID (e.g. 'openai', 'anthropic', 'gemini'). */
  providerId?: string;
  /** Custom BYOK provider ID from StudioSyncState.byokProviders. */
  customProviderId?: string;
  /** Optional base URL hint to match custom providers after re-import. */
  baseUrl?: string;
  /** Raw secret value — exists ONLY in memory when unlocked or inside AES-GCM ciphertext. */
  value: string;
  keyPreview: string;
  createdAt: string;
  updatedAt: string;
}

/** Public-safe metadata view of a stored secret (never includes the raw value). */
export interface SecretEntryMeta {
  id: string;
  name: string;
  kind: SecretKind;
  providerId?: string;
  customProviderId?: string;
  baseUrl?: string;
  keyPreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface SecretVaultPayload {
  version: 1;
  entries: SecretEntry[];
}

export interface EncryptedSecretVaultEnvelope {
  format: 'aio-studio-secret-vault';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-256-GCM';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  entryCount: number;
  updatedAt: string;
}

export interface UpsertSecretInput {
  id?: string;
  name: string;
  kind: SecretKind;
  providerId?: string;
  customProviderId?: string;
  baseUrl?: string;
  value: string;
}

export const SECRET_VAULT_FORMAT = 'aio-studio-secret-vault' as const;
export const SECRET_VAULT_VERSION = 1 as const;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 2_000_000;
export const MIN_PASSPHRASE_LENGTH = 8;
export const MAX_SECRET_ENTRIES = 100;
export const MAX_SECRET_VALUE_LENGTH = 4096;
export const MAX_SECRET_NAME_LENGTH = 100;

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BITS = 256;

const VALID_KINDS = new Set<SecretKind>(['byok-official', 'custom-provider', 'acemusic', 'custom']);
const VALID_B64 = /^[A-Za-z0-9+/]+={0,2}$/;

function getSubtleCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment (requires HTTPS or localhost).');
  }
  return c.subtle;
}

function getRandomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length);
  const bytes = new Uint8Array(buf);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const nodeBuf = Buffer.from(b64, 'base64');
    const out = new ArrayBuffer(nodeBuf.byteLength);
    new Uint8Array(out).set(nodeBuf);
    return new Uint8Array(out);
  }
  const binary = atob(b64);
  const out = new ArrayBuffer(binary.length);
  const view = new Uint8Array(out);
  for (let i = 0; i < binary.length; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return view;
}

function toUtf8Bytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const out = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(out).set(encoded);
  return new Uint8Array(out);
}

export function maskSecretValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '••••••••';
  if (trimmed.length <= 8) return '••••••••';
  const last4 = trimmed.slice(-4);
  const dashIdx = trimmed.indexOf('-');
  if (dashIdx > 0 && dashIdx <= 6) {
    return `${trimmed.slice(0, Math.min(3, dashIdx))}-••••${last4}`;
  }
  return `••••${last4}`;
}

export function validatePassphraseStrength(passphrase: string): string | null {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`;
  }
  if (passphrase.length > 256) {
    return 'Passphrase must be 256 characters or fewer.';
  }
  return null;
}

export function toSecretMeta(entry: SecretEntry): SecretEntryMeta {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    providerId: entry.providerId,
    customProviderId: entry.customProviderId,
    baseUrl: entry.baseUrl,
    keyPreview: entry.keyPreview,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export function toSecretMetaList(entries: SecretEntry[]): SecretEntryMeta[] {
  return entries.map(toSecretMeta);
}

function sanitizeBaseUrl(raw?: string): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export function createSecretId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `sec_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  const bytes = getRandomBytes(8);
  return `sec_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Adds or updates a secret entry cleanly.
 * - Matches by explicit `id` when editing.
 * - Otherwise deduplicates connectable keys by `(kind, providerId)` for official BYOK,
 *   `(kind, customProviderId)` for custom providers, or single `acemusic` entry.
 */
export function upsertSecretEntry(
  existing: SecretEntry[],
  input: UpsertSecretInput,
  nowIso = new Date().toISOString()
): { entries: SecretEntry[]; entry: SecretEntry } {
  const value = input.value.trim();
  if (!value) throw new Error('API key value cannot be empty.');
  if (value.length > MAX_SECRET_VALUE_LENGTH) {
    throw new Error(`API key must be ${MAX_SECRET_VALUE_LENGTH} characters or fewer.`);
  }
  const name = input.name.trim().slice(0, MAX_SECRET_NAME_LENGTH);
  if (!name) throw new Error('Enter a label for this API key.');
  if (!VALID_KINDS.has(input.kind)) throw new Error('Invalid secret category.');

  const providerId = input.providerId?.trim().slice(0, 64) || undefined;
  const customProviderId = input.customProviderId?.trim().slice(0, 64) || undefined;
  const baseUrl = sanitizeBaseUrl(input.baseUrl);

  let matchIndex = -1;
  if (input.id) {
    matchIndex = existing.findIndex((e) => e.id === input.id);
  } else if (input.kind === 'byok-official' && providerId) {
    matchIndex = existing.findIndex((e) => e.kind === 'byok-official' && e.providerId === providerId);
  } else if (input.kind === 'custom-provider' && customProviderId) {
    matchIndex = existing.findIndex((e) => e.kind === 'custom-provider' && e.customProviderId === customProviderId);
  } else if (input.kind === 'acemusic') {
    matchIndex = existing.findIndex((e) => e.kind === 'acemusic');
  }

  if (matchIndex === -1 && existing.length >= MAX_SECRET_ENTRIES) {
    throw new Error(`Secret Store holds up to ${MAX_SECRET_ENTRIES} keys.`);
  }

  const prev = matchIndex >= 0 ? existing[matchIndex] : undefined;
  const entry: SecretEntry = {
    id: prev?.id || input.id || createSecretId(),
    name,
    kind: input.kind,
    providerId,
    customProviderId,
    baseUrl,
    value,
    keyPreview: maskSecretValue(value),
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const entries =
    matchIndex >= 0
      ? existing.map((item, idx) => (idx === matchIndex ? entry : item))
      : [entry, ...existing];

  return { entries, entry };
}

function sanitizePayload(raw: unknown): SecretVaultPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Decrypted secret store payload is invalid.');
  }
  const obj = raw as { version?: unknown; entries?: unknown };
  if (obj.version !== SECRET_VAULT_VERSION || !Array.isArray(obj.entries)) {
    throw new Error('Unsupported secret store payload version.');
  }
  const entries: SecretEntry[] = [];
  for (const item of obj.entries.slice(0, MAX_SECRET_ENTRIES)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : createSecretId();
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, MAX_SECRET_NAME_LENGTH) : '';
    const value = typeof rec.value === 'string' ? rec.value.trim().slice(0, MAX_SECRET_VALUE_LENGTH) : '';
    const kind = VALID_KINDS.has(rec.kind as SecretKind) ? (rec.kind as SecretKind) : 'custom';
    if (!name || !value) continue;
    const createdAt = typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString();
    const updatedAt = typeof rec.updatedAt === 'string' ? rec.updatedAt : createdAt;
    entries.push({
      id,
      name,
      kind,
      providerId: typeof rec.providerId === 'string' && rec.providerId.trim() ? rec.providerId.trim().slice(0, 64) : undefined,
      customProviderId:
        typeof rec.customProviderId === 'string' && rec.customProviderId.trim()
          ? rec.customProviderId.trim().slice(0, 64)
          : undefined,
      baseUrl: typeof rec.baseUrl === 'string' ? sanitizeBaseUrl(rec.baseUrl) : undefined,
      value,
      keyPreview: maskSecretValue(value),
      createdAt,
      updatedAt,
    });
  }
  return { version: 1, entries };
}

/**
 * Strictly validates an encrypted vault envelope (e.g. from IndexedDB or imported backup JSON).
 * Blocks KDF iteration downgrade attacks and malformed fields.
 */
export function validateEncryptedVaultEnvelope(raw: unknown): EncryptedSecretVaultEnvelope {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid encrypted secret store file.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== SECRET_VAULT_FORMAT || obj.version !== SECRET_VAULT_VERSION) {
    throw new Error('File is not a valid AIO Studio encrypted Secret Store backup.');
  }
  if (obj.kdf !== 'PBKDF2-SHA256' || obj.cipher !== 'AES-256-GCM') {
    throw new Error('Unsupported encryption parameters in Secret Store backup.');
  }
  const iterations = Number(obj.iterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error('Secret Store iteration count is outside safe bounds.');
  }
  const saltB64 = typeof obj.saltB64 === 'string' ? obj.saltB64.trim() : '';
  const ivB64 = typeof obj.ivB64 === 'string' ? obj.ivB64.trim() : '';
  const ciphertextB64 = typeof obj.ciphertextB64 === 'string' ? obj.ciphertextB64.trim() : '';

  if (!saltB64 || !VALID_B64.test(saltB64)) throw new Error('Invalid salt encoding in Secret Store.');
  if (!ivB64 || !VALID_B64.test(ivB64)) throw new Error('Invalid IV encoding in Secret Store.');
  if (!ciphertextB64 || !VALID_B64.test(ciphertextB64)) {
    throw new Error('Invalid ciphertext encoding in Secret Store.');
  }

  const saltLen = base64ToBytes(saltB64).byteLength;
  const ivLen = base64ToBytes(ivB64).byteLength;
  if (saltLen < SALT_BYTES) throw new Error('Secret Store salt length is too short.');
  if (ivLen !== IV_BYTES) throw new Error('Secret Store IV must be 12 bytes.');

  const entryCount =
    typeof obj.entryCount === 'number' && Number.isFinite(obj.entryCount) && obj.entryCount >= 0
      ? Math.min(MAX_SECRET_ENTRIES, Math.floor(obj.entryCount))
      : 0;

  return {
    format: SECRET_VAULT_FORMAT,
    version: SECRET_VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-256-GCM',
    iterations,
    saltB64,
    ivB64,
    ciphertextB64,
    entryCount,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

/**
 * Derives a non-extractable AES-256-GCM CryptoKey from the user passphrase via PBKDF2-SHA256.
 * Because `extractable` is false, the raw key material can never be exported out of Web Crypto.
 */
export async function deriveVaultKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const baseKey = await subtle.importKey(
    'raw',
    toUtf8Bytes(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: KEY_BITS,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts entries using the active CryptoKey with a fresh random 12-byte IV on every write.
 */
export async function encryptVaultPayload(
  key: CryptoKey,
  saltB64: string,
  iterations: number,
  entries: SecretEntry[]
): Promise<EncryptedSecretVaultEnvelope> {
  const subtle = getSubtleCrypto();
  const iv = getRandomBytes(IV_BYTES);
  const payload: SecretVaultPayload = { version: 1, entries };
  const plaintext = toUtf8Bytes(JSON.stringify(payload));
  const ciphertextBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      tagLength: 128,
    },
    key,
    plaintext
  );
  return {
    format: SECRET_VAULT_FORMAT,
    version: SECRET_VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-256-GCM',
    iterations,
    saltB64,
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    entryCount: entries.length,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Creates a brand-new encrypted Secret Store envelope and returns the unlocked in-memory key.
 */
export async function createEncryptedVault(
  passphrase: string,
  initialEntries: SecretEntry[] = [],
  options?: { iterations?: number }
): Promise<{ key: CryptoKey; envelope: EncryptedSecretVaultEnvelope; payload: SecretVaultPayload }> {
  const err = validatePassphraseStrength(passphrase);
  if (err) throw new Error(err);

  const iterations = options?.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error('Iteration count is outside safe bounds.');
  }

  const salt = getRandomBytes(SALT_BYTES);
  const key = await deriveVaultKey(passphrase, salt, iterations);
  const payload: SecretVaultPayload = { version: 1, entries: initialEntries };
  const envelope = await encryptVaultPayload(key, bytesToBase64(salt), iterations, initialEntries);
  return { key, envelope, payload };
}

/**
 * Unlocks an encrypted Secret Store envelope using the user passphrase.
 * Throws a plain error if the passphrase is wrong or the ciphertext was modified.
 */
export async function unlockEncryptedVault(
  rawEnvelope: EncryptedSecretVaultEnvelope,
  passphrase: string
): Promise<{ key: CryptoKey; envelope: EncryptedSecretVaultEnvelope; payload: SecretVaultPayload }> {
  if (!passphrase) {
    throw new Error('Enter your Secret Store passphrase.');
  }
  const envelope = validateEncryptedVaultEnvelope(rawEnvelope);
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);
  const key = await deriveVaultKey(passphrase, salt, envelope.iterations);

  try {
    const decryptedBuf = await getSubtleCrypto().decrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: 128,
      },
      key,
      ciphertext
    );
    const jsonText = new TextDecoder().decode(decryptedBuf);
    const parsed = JSON.parse(jsonText) as unknown;
    const payload = sanitizePayload(parsed);
    return { key, envelope, payload };
  } catch {
    throw new Error('Incorrect passphrase or corrupted Secret Store data.');
  }
}

/**
 * Verifies the current passphrase, generates a fresh random salt & IV, and re-encrypts
 * all entries under the new passphrase.
 */
export async function changeVaultPassphrase(
  envelope: EncryptedSecretVaultEnvelope,
  currentPassphrase: string,
  newPassphrase: string,
  options?: { iterations?: number }
): Promise<{ key: CryptoKey; envelope: EncryptedSecretVaultEnvelope; payload: SecretVaultPayload }> {
  const strengthErr = validatePassphraseStrength(newPassphrase);
  if (strengthErr) throw new Error(strengthErr);

  const unlocked = await unlockEncryptedVault(envelope, currentPassphrase);
  return createEncryptedVault(newPassphrase, unlocked.payload.entries, {
    iterations: options?.iterations ?? envelope.iterations,
  });
}
