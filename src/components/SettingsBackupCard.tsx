import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { formatRelativeTime } from '../types/library';
import {
  RestoreSettingsSelection,
  UserSettingsBackupEnvelope,
  parseAndVerifySettingsBackup,
} from '../types/settingsBackup';

export interface SettingsBackupCardProps {
  rosterModelCount: number;
  customProviderCount: number;
  lyricSnapshotCount: number;
  secretStoreEntryCount: number | null;
  lastSettingsBackupAt?: string;
  onExportSettingsBackup: (includeSecretStore: boolean) => Promise<void>;
  onRestoreSettingsBackup: (
    backup: UserSettingsBackupEnvelope,
    selection: RestoreSettingsSelection
  ) => Promise<void>;
}

export const SettingsBackupCard: React.FC<SettingsBackupCardProps> = ({
  rosterModelCount,
  customProviderCount,
  lyricSnapshotCount,
  secretStoreEntryCount,
  lastSettingsBackupAt,
  onExportSettingsBackup,
  onRestoreSettingsBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [includeSecretStore, setIncludeSecretStore] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<UserSettingsBackupEnvelope | null>(null);
  const [selection, setSelection] = useState<RestoreSettingsSelection>({
    preferences: true,
    studioSync: true,
    secretStore: true,
  });

  const hasLocalSecretStore = secretStoreEntryCount !== null;

  const handleExport = async () => {
    setError(null);
    setExporting(true);
    try {
      await onExportSettingsBackup(hasLocalSecretStore && includeSecretStore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export settings backup.');
    } finally {
      setExporting(false);
    }
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setPendingBackup(null);
    setVerifying(true);
    try {
      const text = await file.text();
      const verified = await parseAndVerifySettingsBackup(text);
      setPendingBackup(verified);
      setSelection({
        preferences: true,
        studioSync: true,
        secretStore: verified.includesSecretStore,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify settings backup file.');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    if (!selection.preferences && !selection.studioSync && !(selection.secretStore && pendingBackup.includesSecretStore)) {
      setError('Select at least one section to restore.');
      return;
    }

    setError(null);
    setRestoring(true);
    try {
      await onRestoreSettingsBackup(pendingBackup, {
        preferences: selection.preferences,
        studioSync: selection.studioSync,
        secretStore: selection.secretStore && pendingBackup.includesSecretStore,
      });
      setPendingBackup(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore settings backup.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handlePickFile}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#E6E9EF]">
              User Settings Backup &amp; Restore
            </h3>
            <p className="text-xs text-[#8B95A7] leading-relaxed">
              Save all workspace, audio, model roster, custom provider, and Write settings together with your encrypted Secret Store in one portable file.
            </p>
          </div>
        </div>
      </div>

      {/* What's included summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[#222938] bg-[#0B0D11] p-3.5 text-xs">
        <div>
          <div className="text-[#8B95A7]">Workspace &amp; Audio</div>
          <div className="mt-0.5 font-medium text-[#E6E9EF]">All UI &amp; lock prefs</div>
        </div>
        <div>
          <div className="text-[#8B95A7]">Models &amp; Write</div>
          <div className="mt-0.5 font-mono text-[#E6E9EF] tabular-nums">
            {rosterModelCount} model(s) · {customProviderCount} provider(s)
            {lyricSnapshotCount > 0 ? ` · ${lyricSnapshotCount} snap` : ''}
          </div>
        </div>
        <div>
          <div className="text-[#8B95A7]">Encrypted Secret Store</div>
          <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[#E6E9EF] tabular-nums">
            <Lock className="h-3 w-3 text-emerald-400 shrink-0" />
            {hasLocalSecretStore ? `${secretStoreEntryCount} encrypted key(s)` : 'Not created yet'}
          </div>
        </div>
      </div>

      {hasLocalSecretStore && (
        <label className="flex items-start gap-2 text-xs text-[#C5CCD8] cursor-pointer">
          <input
            type="checkbox"
            checked={includeSecretStore}
            onChange={(e) => setIncludeSecretStore(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-emerald-500 shrink-0"
          />
          <span>
            Include encrypted Secret Store (AES-256-GCM ciphertext only — your passphrase and raw keys are never exported)
          </span>
        </label>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExport()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting ? 'Exporting…' : 'Export All Settings'}
        </button>
        <button
          type="button"
          disabled={verifying}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50"
        >
          {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {verifying ? 'Verifying…' : 'Import & Restore Settings'}
        </button>
      </div>

      <div className="border-t border-[#222938] pt-3 text-xs text-[#8B95A7]">
        Last settings backup:{' '}
        <span className="font-mono text-[#E6E9EF] tabular-nums">
          {lastSettingsBackupAt ? formatRelativeTime(lastSettingsBackupAt) : 'Never'}
        </span>
      </div>

      {/* Inline Restore Preview Confirmation */}
      {pendingBackup && (
        <div className="rounded-lg border border-emerald-500/40 bg-[#0B0D11] p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Backup verified (SHA-256 intact)
            </div>
            <span className="font-mono text-[11px] text-[#8B95A7]">
              Exported {formatRelativeTime(pendingBackup.exportedAt)}
            </span>
          </div>

          <div className="space-y-2.5 text-[#C5CCD8]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selection.preferences}
                onChange={(e) => setSelection((s) => ({ ...s, preferences: e.target.checked }))}
                className="h-4 w-4 accent-emerald-500"
              />
              <span>
                Workspace, Audio &amp; Secret Store preferences ({pendingBackup.data.preferences.defaultNewBpm} BPM, {pendingBackup.data.preferences.defaultNewKey}, {pendingBackup.data.preferences.libraryViewMode} view)
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selection.studioSync}
                onChange={(e) => setSelection((s) => ({ ...s, studioSync: e.target.checked }))}
                className="h-4 w-4 accent-emerald-500"
              />
              <span>
                Models, Providers &amp; Write settings ({pendingBackup.data.studioSync.models.length} model(s), {pendingBackup.data.studioSync.byokProviders.length} provider(s), {pendingBackup.data.studioSync.lyricSnapshots.length} snapshot(s))
              </span>
            </label>

            {pendingBackup.includesSecretStore && pendingBackup.data.secretStore ? (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selection.secretStore}
                  onChange={(e) => setSelection((s) => ({ ...s, secretStore: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-emerald-500 shrink-0"
                />
                <span>
                  Encrypted Secret Store ({pendingBackup.data.secretStore.entryCount} encrypted key(s) — remains locked until you enter its passphrase)
                </span>
              </label>
            ) : (
              <p className="pl-6 text-[11px] text-[#8B95A7]">
                No encrypted Secret Store was included in this backup.
              </p>
            )}
          </div>

          {selection.secretStore && pendingBackup.includesSecretStore && hasLocalSecretStore && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Restoring the Secret Store replaces your current encrypted vault ({secretStoreEntryCount} key(s)) and locks it. Make sure you know the backup&apos;s passphrase.
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={restoring}
              onClick={() => void handleConfirmRestore()}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {restoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {restoring ? 'Restoring…' : 'Restore Selected'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingBackup(null);
                setError(null);
              }}
              className="min-h-[40px] rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-[#C5CCD8] hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
