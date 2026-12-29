import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { ByokProviderMeta } from '../types/byok';
import { ByokCustomProvider } from '../types/studioSync';
import { StudioPreferences, formatRelativeTime } from '../types/library';
import {
  EncryptedSecretVaultEnvelope,
  MIN_PASSPHRASE_LENGTH,
  SecretEntry,
  SecretKind,
  UpsertSecretInput,
} from '../types/secretStore';

export interface SecretStorePanelProps {
  envelope: EncryptedSecretVaultEnvelope | null;
  unlocked: boolean;
  entries: SecretEntry[];
  loading: boolean;
  applying: boolean;
  providers: ByokProviderMeta[];
  customProviders: ByokCustomProvider[];
  prefs: StudioPreferences;
  onUpdatePrefs: (patch: Partial<StudioPreferences>) => void;
  onCreateVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string, autoApply: boolean) => Promise<void>;
  onLockVault: () => void;
  onSaveSecret: (input: UpsertSecretInput, applyNow: boolean) => Promise<void>;
  onDeleteSecret: (id: string) => Promise<void>;
  onApplyAllSecrets: () => Promise<void>;
  onApplySecret: (entry: SecretEntry) => Promise<void>;
  onChangePassphrase: (currentPassphrase: string, nextPassphrase: string) => Promise<void>;
  onExportEncryptedBackup: () => void;
  onImportEncryptedBackup: (file: File) => Promise<void>;
  onDeleteVault: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const KIND_LABELS: Record<SecretKind, string> = {
  'byok-official': 'Official Provider',
  'custom-provider': 'Custom Base URL',
  acemusic: 'ACE Music',
  custom: 'General / Custom',
};

const REVEAL_TIMEOUT_MS = 15_000;

export const SecretStorePanel: React.FC<SecretStorePanelProps> = ({
  envelope,
  unlocked,
  entries,
  loading,
  applying,
  providers,
  customProviders,
  prefs,
  onUpdatePrefs,
  onCreateVault,
  onUnlockVault,
  onLockVault,
  onSaveSecret,
  onDeleteSecret,
  onApplyAllSecrets,
  onApplySecret,
  onChangePassphrase,
  onExportEncryptedBackup,
  onImportEncryptedBackup,
  onDeleteVault,
  onNotify,
}) => {
  const importInputRef = useRef<HTMLInputElement>(null);
  const revealTimerRef = useRef<number | null>(null);

  // Setup / unlock form state
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [unlockPass, setUnlockPass] = useState('');
  const [autoApplyOnUnlock, setAutoApplyOnUnlock] = useState(true);
  const [showPassInput, setShowPassInput] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / edit entry form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryName, setEntryName] = useState('');
  const [entryKind, setEntryKind] = useState<SecretKind>('byok-official');
  const [entryProviderId, setEntryProviderId] = useState<string>(providers[0]?.id || 'openai');
  const [entryCustomProviderId, setEntryCustomProviderId] = useState<string>(customProviders[0]?.id || '');
  const [entryBaseUrl, setEntryBaseUrl] = useState('');
  const [entryValue, setEntryValue] = useState('');
  const [showEntryValue, setShowEntryValue] = useState(false);
  const [applyOnSave, setApplyOnSave] = useState(true);
  const [savingEntry, setSavingEntry] = useState(false);

  // List filter & reveal state
  const [listSearch, setListSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);

  // Change passphrase & delete vault controls
  const [showChangePass, setShowChangePass] = useState(false);
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');

  useEffect(() => {
    return () => {
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
    };
  }, []);

  // Re-hide revealed secret immediately if vault locks
  useEffect(() => {
    if (!unlocked) {
      setRevealedId(null);
      setEditingId(null);
      setEntryValue('');
      setShowEntryValue(false);
    }
  }, [unlocked]);

  useEffect(() => {
    if (!entryCustomProviderId && customProviders[0]?.id) {
      setEntryCustomProviderId(customProviders[0].id);
    }
  }, [customProviders, entryCustomProviderId]);

  const providerNameMap = useMemo(
    () => new Map<string, string>(providers.map((p) => [p.id, p.name])),
    [providers]
  );

  const filteredEntries = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => {
      const pName = e.providerId ? providerNameMap.get(e.providerId) || e.providerId : '';
      return (
        e.name.toLowerCase().includes(q) ||
        KIND_LABELS[e.kind].toLowerCase().includes(q) ||
        pName.toLowerCase().includes(q) ||
        (e.baseUrl || '').toLowerCase().includes(q)
      );
    });
  }, [entries, listSearch, providerNameMap]);

  const triggerReveal = (id: string) => {
    if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
    if (revealedId === id) {
      setRevealedId(null);
      return;
    }
    setRevealedId(id);
    revealTimerRef.current = window.setTimeout(() => {
      setRevealedId(null);
    }, REVEAL_TIMEOUT_MS);
  };

  const resetEntryForm = () => {
    setEditingId(null);
    setEntryName('');
    setEntryKind('byok-official');
    setEntryProviderId(providers[0]?.id || 'openai');
    setEntryCustomProviderId(customProviders[0]?.id || '');
    setEntryBaseUrl('');
    setEntryValue('');
    setShowEntryValue(false);
  };

  const handleEditEntry = (entry: SecretEntry) => {
    setEditingId(entry.id);
    setEntryName(entry.name);
    setEntryKind(entry.kind);
    if (entry.providerId) setEntryProviderId(entry.providerId);
    if (entry.customProviderId) setEntryCustomProviderId(entry.customProviderId);
    setEntryBaseUrl(entry.baseUrl || '');
    setEntryValue(entry.value);
    setShowEntryValue(false);
    setError(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupPass.length < MIN_PASSPHRASE_LENGTH) {
      setError(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
      return;
    }
    if (setupPass !== setupConfirm) {
      setError('Passphrases do not match.');
      return;
    }
    setBusy(true);
    try {
      await onCreateVault(setupPass);
      setSetupPass('');
      setSetupConfirm('');
      setShowPassInput(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Secret Store.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!unlockPass) {
      setError('Enter your Secret Store passphrase.');
      return;
    }
    setBusy(true);
    try {
      await onUnlockVault(unlockPass, autoApplyOnUnlock);
      setUnlockPass('');
      setShowPassInput(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock Secret Store.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedVal = entryValue.trim();
    if (!trimmedVal) {
      setError('Paste an API key or token value.');
      return;
    }

    const derivedName =
      entryName.trim() ||
      (entryKind === 'byok-official'
        ? `${providerNameMap.get(entryProviderId) || entryProviderId} Key`
        : entryKind === 'acemusic'
          ? 'ACE Music Token'
          : entryKind === 'custom-provider'
            ? `${customProviders.find((p) => p.id === entryCustomProviderId)?.label || 'Custom Provider'} Key`
            : 'Custom API Key');

    setSavingEntry(true);
    try {
      await onSaveSecret(
        {
          id: editingId || undefined,
          name: derivedName,
          kind: entryKind,
          providerId: entryKind === 'byok-official' ? entryProviderId : undefined,
          customProviderId:
            entryKind === 'custom-provider' && entryCustomProviderId
              ? entryCustomProviderId
              : undefined,
          baseUrl:
            entryKind === 'custom-provider' || entryKind === 'custom'
              ? entryBaseUrl.trim() ||
                (entryKind === 'custom-provider'
                  ? customProviders.find((p) => p.id === entryCustomProviderId)?.baseUrl
                  : undefined)
              : undefined,
          value: trimmedVal,
        },
        applyOnSave && entryKind !== 'custom'
      );
      resetEntryForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save secret.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleChangePassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPass.length < MIN_PASSPHRASE_LENGTH) {
      setError(`New passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
      return;
    }
    if (newPass !== confirmNewPass) {
      setError('New passphrases do not match.');
      return;
    }
    setChangingPass(true);
    try {
      await onChangePassphrase(currPass, newPass);
      setCurrPass('');
      setNewPass('');
      setConfirmNewPass('');
      setShowChangePass(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change passphrase.');
    } finally {
      setChangingPass(false);
    }
  };

  const handleCopy = async (entry: SecretEntry) => {
    try {
      await navigator.clipboard.writeText(entry.value);
      onNotify(`Copied "${entry.name}" to clipboard.`);
    } catch {
      onNotify('Clipboard access blocked. Use Reveal to copy manually.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      await onImportEncryptedBackup(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid encrypted backup file.');
    }
  };

  const handleConfirmDeleteVault = async () => {
    if (deleteTyped.trim().toUpperCase() !== 'DELETE') return;
    setError(null);
    try {
      await onDeleteVault();
      setShowDeleteConfirm(false);
      setDeleteTyped('');
      setUnlockPass('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete Secret Store.');
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#252C3B] bg-[#121620] p-8 flex items-center justify-center gap-2 text-xs text-[#9AA6BA]">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
        Loading encrypted Secret Store…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <input
        ref={importInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* Security boundary notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-4 py-3 text-xs text-[#C5D6CF]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <p>
          Keys in your Secret Store are encrypted directly in your browser using AES-256-GCM before saving to IndexedDB. Your passphrase is never stored or sent to any server, and decrypted keys stay in memory only while unlocked.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* State 1: No vault created yet */}
      {!envelope && (
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-[#E6E9EF]">Create Your Encrypted Secret Store</h2>
            </div>
            <p className="text-xs text-[#8B95A7] leading-relaxed">
              Save OpenAI, Anthropic, Gemini, custom endpoint, and ACE Music keys safely across reloads. AIO Studio reads directly from this store whenever you unlock it.
            </p>
          </div>

          <form onSubmit={handleCreateSubmit} className="space-y-4 max-w-md">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Vault Passphrase</span>
              <div className="relative">
                <input
                  type={showPassInput ? 'text' : 'password'}
                  value={setupPass}
                  onChange={(e) => setSetupPass(e.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={`At least ${MIN_PASSPHRASE_LENGTH} characters`}
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] pl-3 pr-10 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassInput((v) => !v)}
                  aria-label={showPassInput ? 'Hide passphrase' : 'Show passphrase'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#8B95A7] hover:text-white"
                >
                  {showPassInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Confirm Passphrase</span>
              <input
                type={showPassInput ? 'text' : 'password'}
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                placeholder="Re-enter passphrase"
                className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </label>

            <p className="text-[11px] text-amber-200/90 leading-relaxed">
              Remember this passphrase: because it is never saved anywhere, a lost passphrase cannot be recovered. Export an encrypted backup anytime to move keys between browsers.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                {busy ? 'Creating…' : 'Create Secret Store'}
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                <Upload className="h-4 w-4" />
                Import Encrypted Backup
              </button>
            </div>
          </form>
        </section>
      )}

      {/* State 2: Vault exists and is locked */}
      {envelope && !unlocked && (
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-[#E6E9EF]">Secret Store Locked</h2>
              </div>
              <p className="text-xs text-[#8B95A7] font-mono tabular-nums">
                {envelope.entryCount} encrypted key(s) · Updated {formatRelativeTime(envelope.updatedAt)} · AES-256-GCM
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-4 max-w-md">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Passphrase</span>
              <div className="relative">
                <input
                  type={showPassInput ? 'text' : 'password'}
                  value={unlockPass}
                  onChange={(e) => setUnlockPass(e.target.value)}
                  autoComplete="current-password"
                  spellCheck={false}
                  placeholder="Enter your Secret Store passphrase"
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] pl-3 pr-10 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassInput((v) => !v)}
                  aria-label={showPassInput ? 'Hide passphrase' : 'Show passphrase'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#8B95A7] hover:text-white"
                >
                  {showPassInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer">
              <input
                type="checkbox"
                checked={autoApplyOnUnlock}
                onChange={(e) => setAutoApplyOnUnlock(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Load saved API keys into AIO Studio immediately on unlock
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
                {busy ? 'Unlocking…' : 'Unlock Secret Store'}
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                <Upload className="h-4 w-4" />
                Import Backup
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm((v) => !v)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Vault
              </button>
            </div>
          </form>

          {showDeleteConfirm && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 space-y-3 max-w-md text-xs text-rose-100">
              <p>
                Deleting the Secret Store permanently removes all encrypted API keys in this browser. Your projects and audio files are not affected. Type <strong>DELETE</strong> to confirm.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder="Type DELETE"
                  className="min-h-[40px] flex-1 min-w-[140px] rounded-md border border-rose-500/50 bg-[#0B0D11] px-3 font-mono text-xs text-[#E6E9EF] outline-none"
                />
                <button
                  type="button"
                  disabled={deleteTyped.trim().toUpperCase() !== 'DELETE'}
                  onClick={handleConfirmDeleteVault}
                  className="min-h-[40px] rounded-md bg-rose-600 px-3 font-medium text-white hover:bg-rose-500 disabled:opacity-40"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* State 3: Unlocked Secret Store */}
      {envelope && unlocked && (
        <>
          {/* Unlocked Header Bar */}
          <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Unlock className="h-4 w-4 text-emerald-400 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-[#E6E9EF]">
                  Secret Store Unlocked
                </h2>
                <p className="text-xs text-[#8B95A7] font-mono tabular-nums">
                  {entries.length} key(s) encrypted in IndexedDB · AES-256-GCM
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {entries.some((e) => e.kind !== 'custom') && (
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void onApplyAllSecrets()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {applying ? 'Applying…' : 'Apply All to Studio'}
                </button>
              )}
              <button
                type="button"
                onClick={onLockVault}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-amber-500/50"
              >
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                Lock Vault
              </button>
            </div>
          </section>

          {/* Add / Edit Secret Form */}
          <form
            onSubmit={handleSaveEntrySubmit}
            className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#E6E9EF]">
                {editingId ? 'Edit Stored Key' : 'Add API Key'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetEntryForm}
                  className="text-xs text-[#8B95A7] hover:text-white"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-[#C5CCD8]">Key Type</span>
                <select
                  value={entryKind}
                  onChange={(e) => setEntryKind(e.target.value as SecretKind)}
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                >
                  <option value="byok-official">Official Provider (OpenAI, Anthropic, Gemini…)</option>
                  <option value="custom-provider">Custom Base URL Provider</option>
                  <option value="acemusic">ACE Music Token</option>
                  <option value="custom">General / Custom API Key</option>
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-[#C5CCD8]">Label (optional)</span>
                <input
                  type="text"
                  value={entryName}
                  onChange={(e) => setEntryName(e.target.value)}
                  placeholder="e.g. Primary OpenAI Key"
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            {entryKind === 'byok-official' && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-[#C5CCD8]">Provider</span>
                <select
                  value={entryProviderId}
                  onChange={(e) => setEntryProviderId(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {entryKind === 'custom-provider' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 text-xs">
                  <span className="font-medium text-[#C5CCD8]">Linked Custom Provider</span>
                  <select
                    value={entryCustomProviderId}
                    onChange={(e) => setEntryCustomProviderId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  >
                    <option value="">Match by Base URL</option>
                    {customProviders.map((cp) => (
                      <option key={cp.id} value={cp.id}>
                        {cp.label} ({cp.baseUrl})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 text-xs">
                  <span className="font-medium text-[#C5CCD8]">Base URL (optional)</span>
                  <input
                    type="url"
                    value={entryBaseUrl}
                    onChange={(e) => setEntryBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                </label>
              </div>
            )}

            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">API Key / Secret Value</span>
              <div className="relative">
                <input
                  type={showEntryValue ? 'text' : 'password'}
                  value={entryValue}
                  onChange={(e) => setEntryValue(e.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder="Paste API key or token…"
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] pl-3 pr-10 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowEntryValue((v) => !v)}
                  aria-label={showEntryValue ? 'Hide secret value' : 'Show secret value'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#8B95A7] hover:text-white"
                >
                  {showEntryValue ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {entryKind !== 'custom' ? (
                <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyOnSave}
                    onChange={(e) => setApplyOnSave(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  Apply to AIO Studio immediately after saving
                </label>
              ) : (
                <span className="text-[11px] text-[#8B95A7]">Stored encrypted for safe reference and copying.</span>
              )}

              <button
                type="submit"
                disabled={savingEntry}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {savingEntry ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {editingId ? 'Update Key' : 'Encrypt & Save'}
              </button>
            </div>
          </form>

          {/* Stored Secrets List */}
          <section className="rounded-xl border border-[#252C3B] bg-[#121620] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222938] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#E6E9EF]">Stored Keys ({entries.length})</h3>
              {entries.length > 0 && (
                <div className="relative flex-1 min-w-[160px] max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6F7C92]" />
                  <input
                    type="search"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    placeholder="Filter saved keys…"
                    aria-label="Filter saved keys"
                    className="min-h-[38px] w-full rounded-md border border-[#252C3B] bg-[#0B0D11] pl-8 pr-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                </div>
              )}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#8B95A7]">
                {entries.length === 0
                  ? 'No API keys saved yet. Add one above or check "Save encrypted to Secret Store" in Models & Providers.'
                  : 'No saved keys match your filter.'}
              </div>
            ) : (
              <div className="divide-y divide-[#222938]">
                {filteredEntries.map((entry) => {
                  const isRevealed = revealedId === entry.id;
                  const providerLabel = entry.providerId
                    ? providerNameMap.get(entry.providerId) || entry.providerId
                    : null;

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-[#E6E9EF] truncate">
                              {entry.name}
                            </span>
                            <span className="text-[11px] text-[#8B95A7]">
                              {KIND_LABELS[entry.kind]}
                              {providerLabel ? ` · ${providerLabel}` : ''}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[#9AA6BA]">
                            <span className="break-all">
                              {isRevealed ? entry.value : entry.keyPreview}
                            </span>
                            <span className="text-[#6F7C92] font-sans">
                              Updated {formatRelativeTime(entry.updatedAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {entry.kind !== 'custom' && (
                          <button
                            type="button"
                            disabled={applying}
                            onClick={() => void onApplySecret(entry)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/12 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            Apply
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => triggerReveal(entry.id)}
                          aria-label={isRevealed ? `Hide ${entry.name}` : `Reveal ${entry.name}`}
                          title={isRevealed ? 'Hide key' : 'Reveal key (auto-hides in 15s)'}
                          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md border border-[#2C3546] bg-[#18202E] text-[#C5CCD8] hover:text-white"
                        >
                          {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(entry)}
                          aria-label={`Copy ${entry.name}`}
                          title="Copy key"
                          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md border border-[#2C3546] bg-[#18202E] text-[#C5CCD8] hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditEntry(entry)}
                          aria-label={`Edit ${entry.name}`}
                          title="Edit key"
                          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md border border-[#2C3546] bg-[#18202E] text-[#C5CCD8] hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteSecret(entry.id)}
                          aria-label={`Delete ${entry.name}`}
                          title="Delete key"
                          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Auto-Lock & Encrypted Backup */}
          <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-5">
            <h3 className="text-sm font-semibold text-[#E6E9EF]">Security &amp; Encrypted Backup</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-[#C5CCD8]">Auto-Lock After Inactivity</span>
                <select
                  value={prefs.secretStoreAutoLockMinutes}
                  onChange={(e) =>
                    onUpdatePrefs({
                      secretStoreAutoLockMinutes: Number(e.target.value) as StudioPreferences['secretStoreAutoLockMinutes'],
                    })
                  }
                  className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                >
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={0}>Never (manual lock only)</option>
                </select>
              </label>

              <label className="flex items-start gap-2.5 pt-1 sm:pt-6 text-xs text-[#C5CCD8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.secretStoreClearOnLock}
                  onChange={(e) => onUpdatePrefs({ secretStoreClearOnLock: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-emerald-500 shrink-0"
                />
                <span>Clear active session keys from Studio &amp; server memory when locking</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-[#222938] pt-4">
              <button
                type="button"
                onClick={onExportEncryptedBackup}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                <Download className="h-4 w-4 text-emerald-400" />
                Export Encrypted Backup
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                <Upload className="h-4 w-4" />
                Import Encrypted Backup
              </button>
              <button
                type="button"
                onClick={() => setShowChangePass((v) => !v)}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                <CheckCircle2 className="h-4 w-4 text-[#8B95A7]" />
                Change Passphrase
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm((v) => !v)}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-4 w-4" />
                Delete Vault
              </button>
            </div>

            {showChangePass && (
              <form
                onSubmit={handleChangePassSubmit}
                className="rounded-lg border border-[#252C3B] bg-[#0B0D11] p-4 space-y-3 max-w-md text-xs"
              >
                <div className="font-semibold text-[#E6E9EF]">Change Vault Passphrase</div>
                <input
                  type="password"
                  value={currPass}
                  onChange={(e) => setCurrPass(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Current passphrase"
                  className="min-h-[40px] w-full rounded-md border border-[#2C3546] bg-[#121620] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  autoComplete="new-password"
                  placeholder={`New passphrase (min ${MIN_PASSPHRASE_LENGTH} chars)`}
                  className="min-h-[40px] w-full rounded-md border border-[#2C3546] bg-[#121620] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  value={confirmNewPass}
                  onChange={(e) => setConfirmNewPass(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Confirm new passphrase"
                  className="min-h-[40px] w-full rounded-md border border-[#2C3546] bg-[#121620] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={changingPass}
                    className="min-h-[38px] rounded-md bg-emerald-600 px-3.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {changingPass ? 'Re-encrypting…' : 'Update Passphrase'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowChangePass(false)}
                    className="min-h-[38px] rounded-md border border-[#2C3546] px-3 text-[#9AA6BA] hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {showDeleteConfirm && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 space-y-3 max-w-md text-xs text-rose-100">
                <p>
                  This deletes only your encrypted API keys in this browser (projects and audio stay safe). Type <strong>DELETE</strong> to confirm.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={deleteTyped}
                    onChange={(e) => setDeleteTyped(e.target.value)}
                    placeholder="Type DELETE"
                    className="min-h-[40px] flex-1 min-w-[140px] rounded-md border border-rose-500/50 bg-[#0B0D11] px-3 font-mono text-xs text-[#E6E9EF] outline-none"
                  />
                  <button
                    type="button"
                    disabled={deleteTyped.trim().toUpperCase() !== 'DELETE'}
                    onClick={handleConfirmDeleteVault}
                    className="min-h-[40px] rounded-md bg-rose-600 px-3 font-medium text-white hover:bg-rose-500 disabled:opacity-40"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
