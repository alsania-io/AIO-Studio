import React, { useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  FolderSync,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import {
  LibraryMeta,
  StudioPreferences,
  SyncDiffItem,
  canDeleteLegacyKey,
  formatBytes,
  formatRelativeTime,
} from '../types/library';
import { StorageHealthInfo } from '../storage/indexedDb';
import { KEY_SIGNATURES } from '../utils/music';
import { SettingsBackupCard, SettingsBackupCardProps } from './SettingsBackupCard';
import { PWAInstallButton } from './PWAInstallButton';

export interface SettingsExtraPanelsProps {
  category: 'workspace' | 'audio' | 'accounts' | 'data';
  searchQuery: string;
  prefs: StudioPreferences;
  onUpdatePrefs: (patch: Partial<StudioPreferences>) => void;
  meta: LibraryMeta;
  storageHealth: StorageHealthInfo;
  projectBpm: number;
  projectKey: string;
  aceMusicConnected: boolean;
  aceMusicModelCount: number;
  totalMissingAudio: number;
  folderSyncSupported: boolean;
  folderSyncConnectedName: string | null;
  folderSyncBusy: boolean;
  syncDiffs: SyncDiffItem[];
  onRequestPersist: () => void;
  onReviewMissingAudio: () => void;
  onExportSingleAceproj: () => void;
  onExportFullBundle: () => void;
  onImportFullBundleFile: (file: File) => void;
  onDeleteLegacyKey: () => void;
  onConnectSyncFolder: () => void;
  onSyncFolderNow: (resolution?: 'merge-keep-newer' | 'keep-both' | 'push-local') => void;
  onDisconnectSyncFolder: () => void;
  onOpenAceMusic: () => void;
  onOpenLinuxModal: () => void;
  onResetPrefs: () => void;
  settingsBackup: SettingsBackupCardProps;
}

function matchesSearch(query: string, keywords: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return keywords.toLowerCase().includes(q);
}

export const SettingsExtraPanels: React.FC<SettingsExtraPanelsProps> = ({
  category,
  searchQuery,
  prefs,
  onUpdatePrefs,
  meta,
  storageHealth,
  projectBpm,
  projectKey,
  aceMusicConnected,
  aceMusicModelCount,
  totalMissingAudio,
  folderSyncSupported,
  folderSyncConnectedName,
  folderSyncBusy,
  syncDiffs,
  onRequestPersist,
  onReviewMissingAudio,
  onExportSingleAceproj,
  onExportFullBundle,
  onImportFullBundleFile,
  onDeleteLegacyKey,
  onConnectSyncFolder,
  onSyncFolderNow,
  onDisconnectSyncFolder,
  onOpenAceMusic,
  onOpenLinuxModal,
  onResetPrefs,
  settingsBackup,
}) => {
  const bundleInputRef = useRef<HTMLInputElement>(null);
  const legacyDeleteUnlocked = canDeleteLegacyKey(meta);
  const conflictCount = syncDiffs.filter((d) => d.state === 'conflict').length;

  if (category === 'workspace') {
    const showStartup = matchesSearch(searchQuery, 'startup launch screen home projects studio');
    const showViewMode = matchesSearch(searchQuery, 'library view default list grid');
    const showSort = matchesSearch(searchQuery, 'sort order last edited opened name bpm');
    const showSidebar = matchesSearch(searchQuery, 'sidebar collapse expand rail navigation');
    const showMotion = matchesSearch(searchQuery, 'reduced motion animation accessibility');
    const showInstall = matchesSearch(searchQuery, 'install app pwa mobile android ios home screen offline');
    const anyMatch = showStartup || showViewMode || showSort || showSidebar || showMotion || showInstall;

    if (!anyMatch) return null;

    return (
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] divide-y divide-[#222938]">
        {showStartup && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Startup Screen</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">Choose which view AIO Studio opens to on launch.</p>
            </div>
            <select
              aria-label="Startup screen"
              value={prefs.startupView}
              onChange={(e) => onUpdatePrefs({ startupView: e.target.value as StudioPreferences['startupView'] })}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
            >
              <option value="home">Home (Idea prompt front door)</option>
              <option value="projects">Projects (Session library)</option>
              <option value="studio">Studio (Active timeline)</option>
            </select>
          </div>
        )}

        {showViewMode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Default Library View</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">List view is default for fast scanning across large libraries.</p>
            </div>
            <div className="flex rounded-lg border border-[#2C3546] bg-[#0B0D11] p-1">
              {(['list', 'grid'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdatePrefs({ libraryViewMode: mode })}
                  className={`min-h-[36px] rounded-md px-4 text-xs font-medium capitalize transition-colors ${
                    prefs.libraryViewMode === mode
                      ? 'bg-[#1D2534] text-emerald-300'
                      : 'text-[#8B95A7] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        )}

        {showSort && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Default Sort Order</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">Applied whenever you open Projects.</p>
            </div>
            <select
              aria-label="Default sort order"
              value={prefs.librarySortBy}
              onChange={(e) => onUpdatePrefs({ librarySortBy: e.target.value as StudioPreferences['librarySortBy'] })}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
            >
              <option value="updatedAt">Last Edited</option>
              <option value="openedAt">Last Opened</option>
              <option value="name">Name (A–Z)</option>
              <option value="bpm">BPM (High–Low)</option>
            </select>
          </div>
        )}

        {showSidebar && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Desktop Sidebar Behavior</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">Responsive expands at 1024px+ and collapses to a 60px rail on tablets.</p>
            </div>
            <select
              aria-label="Desktop sidebar behavior"
              value={prefs.sidebarCollapsed === null ? 'auto' : prefs.sidebarCollapsed ? 'collapsed' : 'expanded'}
              onChange={(e) =>
                onUpdatePrefs({
                  sidebarCollapsed:
                    e.target.value === 'auto' ? null : e.target.value === 'collapsed',
                })
              }
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
            >
              <option value="auto">Auto (expand at 1024px+)</option>
              <option value="expanded">Always Expanded</option>
              <option value="collapsed">Always Collapsed Rail</option>
            </select>
          </div>
        )}

        {showMotion && (
          <div className="flex items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Reduced Motion</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">Minimize non-essential transitions and animations across the studio.</p>
            </div>
            <input
              type="checkbox"
              aria-label="Enable reduced motion"
              checked={prefs.reducedMotion}
              onChange={(e) => onUpdatePrefs({ reducedMotion: e.target.checked })}
              className="h-5 w-5 accent-emerald-500 shrink-0"
            />
          </div>
        )}

        {showInstall && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5">
            <div>
              <h3 className="text-sm font-medium text-[#E6E9EF]">Install AIO Studio (Android &amp; iOS)</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Add to your home screen for full-screen launch, offline playback, and native-feeling controls.
              </p>
            </div>
            <PWAInstallButton />
          </div>
        )}

        <div className="flex items-center justify-between gap-3 p-5">
          <div>
            <h3 className="text-xs font-medium text-[#C5CCD8]">Reset UI Preferences</h3>
            <p className="text-[11px] text-[#8B95A7]">Restores defaults without touching any project or audio file.</p>
          </div>
          <button
            type="button"
            onClick={onResetPrefs}
            className="min-h-[38px] rounded-lg border border-[#2C3546] bg-[#18202E] px-3 text-xs text-[#E6E9EF] hover:border-emerald-500/50"
          >
            Reset Prefs
          </button>
        </div>
      </section>
    );
  }

  if (category === 'audio') {
    return (
      <div className="space-y-5">
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#E6E9EF]">New Project Defaults</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Default Tempo (BPM)</span>
              <input
                type="number"
                min={40}
                max={220}
                value={prefs.defaultNewBpm}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n)) {
                    onUpdatePrefs({ defaultNewBpm: Math.min(220, Math.max(40, Math.round(n))) });
                  }
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 font-mono text-sm text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Default Key Signature</span>
              <select
                value={prefs.defaultNewKey}
                onChange={(e) => onUpdatePrefs({ defaultNewKey: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
              >
                {KEY_SIGNATURES.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#E6E9EF]">Current Session Engine</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[#222938] pt-4 text-xs">
            <div>
              <div className="text-[#8B95A7]">Tempo</div>
              <div className="font-mono text-sm text-[#E6E9EF] tabular-nums mt-0.5">{projectBpm} BPM</div>
            </div>
            <div>
              <div className="text-[#8B95A7]">Key Signature</div>
              <div className="font-mono text-sm text-[#E6E9EF] mt-0.5">{projectKey}</div>
            </div>
            <div>
              <div className="text-[#8B95A7]">Audio Engine</div>
              <div className="text-sm text-[#E6E9EF] mt-0.5">Web Audio PCM</div>
            </div>
            <div>
              <div className="text-[#8B95A7]">Stem Separation</div>
              <div className="text-sm text-[#E6E9EF] mt-0.5">Offline STFT + HPSS</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <SlidersHorizontal className="h-5 w-5 text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#E6E9EF]">Linux Desktop &amp; Hardware MIDI</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Configure PipeWire / ALSA Web MIDI controllers and install the standalone XDG desktop launcher.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLinuxModal}
            className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
          >
            Open Setup
          </button>
        </section>
      </div>
    );
  }

  if (category === 'accounts') {
    return (
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Cloud className="h-5 w-5 text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-[#E6E9EF]">ACE Music / Ace Data Cloud Account</h3>
            <p className="text-xs text-[#8B95A7] mt-0.5">
              {aceMusicConnected
                ? `Connected · ${aceMusicModelCount} audio model(s) loaded`
                : 'Link your ACE-Step compatible API token for cloud music synthesis.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAceMusic}
          className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
        >
          {aceMusicConnected ? 'Manage' : 'Connect'}
        </button>
      </section>
    );
  }

  // Category: Data & Backups (IndexedDB health, Migration summary, Full Bundle Gate, Phase 3A Folder Sync, Phase 3B Drive OAuth gate)
  return (
    <div className="space-y-5">
      <SettingsBackupCard {...settingsBackup} />

      <input
        ref={bundleInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportFullBundleFile(f);
          e.target.value = '';
        }}
      />

      {/* IndexedDB Storage Health */}
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HardDrive className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#E6E9EF]">Durable Browser Storage (IndexedDB)</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Projects, Trash, and imported audio blobs are stored in IndexedDB. Only lightweight preferences stay in localStorage.
              </p>
            </div>
          </div>
          {!storageHealth.persisted && storageHealth.supported && (
            <button
              type="button"
              onClick={onRequestPersist}
              className="min-h-[38px] rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              Request Persistence
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[#222938] pt-4 text-xs">
          <div>
            <div className="text-[#8B95A7]">Persistence</div>
            <div className={`mt-0.5 font-medium ${storageHealth.persisted ? 'text-emerald-300' : 'text-amber-300'}`}>
              {storageHealth.persisted ? 'Persistent' : 'Best-Effort'}
            </div>
          </div>
          <div>
            <div className="text-[#8B95A7]">Used</div>
            <div className="mt-0.5 font-mono text-[#E6E9EF] tabular-nums">{formatBytes(storageHealth.usageBytes)}</div>
          </div>
          <div>
            <div className="text-[#8B95A7]">Quota</div>
            <div className="mt-0.5 font-mono text-[#E6E9EF] tabular-nums">
              {storageHealth.quotaBytes > 0 ? formatBytes(storageHealth.quotaBytes) : 'Unknown'}
            </div>
          </div>
          <div>
            <div className="text-[#8B95A7]">Missing Audio</div>
            <div className={`mt-0.5 font-mono tabular-nums ${totalMissingAudio > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {totalMissingAudio} clip(s)
            </div>
          </div>
        </div>

        {meta.migratedLegacyProjectV1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#252C3B] bg-[#0B0D11] p-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-medium text-[#E6E9EF]">
                Legacy migration: {meta.migratedProjectCount} project(s) migrated
              </div>
              <div className="text-[#8B95A7]">
                Legacy browser storage did not save audio files.
                {totalMissingAudio > 0 ? ` ${totalMissingAudio} clip(s) need re-import.` : ''}
              </div>
            </div>
            {totalMissingAudio > 0 && (
              <button
                type="button"
                onClick={onReviewMissingAudio}
                className="min-h-[36px] rounded-md border border-amber-400/50 bg-amber-500/15 px-3 text-amber-100 hover:bg-amber-500/25"
              >
                Review &amp; Re-import Audio
              </button>
            )}
          </div>
        )}
      </section>

      {/* Local Backups + Lock 4 Full-Library Bundle Export Gate */}
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#E6E9EF]">Backups &amp; Legacy Key Cleanup</h3>
          <p className="text-xs text-[#8B95A7]">
            A full library bundle includes every active, archived, and trashed project plus your saved audio blobs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onExportFullBundle}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <Download className="h-4 w-4" />
            Export Full Library Bundle
          </button>
          <button
            type="button"
            onClick={() => bundleInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
          >
            <Upload className="h-4 w-4" />
            Import Library Bundle
          </button>
          <button
            type="button"
            onClick={onExportSingleAceproj}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#C5CCD8] hover:border-[#3E4A61]"
          >
            <Download className="h-4 w-4" />
            Export Active .aceproj
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-[#222938] pt-3">
          <div className="text-[#8B95A7]">
            Last full library export:{' '}
            <span className="font-mono text-[#E6E9EF] tabular-nums">
              {meta.lastFullLibraryExportAt ? formatRelativeTime(meta.lastFullLibraryExportAt) : 'Never'}
            </span>
          </div>
          <div className="text-[#8B95A7]">
            Last single .aceproj export:{' '}
            <span className="font-mono text-[#E6E9EF] tabular-nums">
              {meta.lastSingleProjectExportAt ? formatRelativeTime(meta.lastSingleProjectExportAt) : 'Never'}
            </span>
          </div>
        </div>

        {/* Lock 4 Gate: Legacy-key deletion disabled until FULL bundle export */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#252C3B] bg-[#0B0D11] p-3.5 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                legacyDeleteUnlocked ? 'text-amber-400' : 'text-[#6F7C92]'
              }`}
            />
            <div className="space-y-0.5">
              <div className="font-medium text-[#E6E9EF]">
                Legacy Key: <span className="font-mono">acestudio-linux-project-v1</span>
              </div>
              <p className="text-[#8B95A7]">
                {meta.legacyKeyStatus === 'deleted'
                  ? 'Legacy key has been removed safely.'
                  : meta.legacyKeyStatus === 'absent'
                    ? 'No legacy localStorage key was found.'
                    : legacyDeleteUnlocked
                      ? 'Unlocked — full library bundle exported. You can safely delete the old read-only key.'
                      : 'Export a full library bundle first to unlock legacy key removal (single .aceproj exports do not unlock this).'}
              </p>
            </div>
          </div>
          {meta.legacyKeyStatus === 'present-read-only' && (
            <button
              type="button"
              disabled={!legacyDeleteUnlocked}
              onClick={onDeleteLegacyKey}
              data-testid="delete-legacy-key-btn"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Legacy Key
            </button>
          )}
        </div>
      </section>

      {/* Phase 3A: Vendor-Neutral Cloud Folder Sync (Dropbox / iCloud / OneDrive / Nextcloud / Syncthing) */}
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FolderSync className="mt-0.5 h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#E6E9EF]">Sync to Cloud Folder (Bring Your Own Storage)</h3>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Point AIO Studio at any local or cloud-synced folder (Dropbox, iCloud Drive, OneDrive, Nextcloud, Syncthing) — no vendor lock-in.
              </p>
            </div>
          </div>
          {folderSyncConnectedName ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={folderSyncBusy}
                onClick={() => onSyncFolderNow('merge-keep-newer')}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${folderSyncBusy ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
              <button
                type="button"
                onClick={onDisconnectSyncFolder}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#2C3546] bg-[#18202E] px-3 text-xs text-[#D5DAE3] hover:text-white"
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={folderSyncSupported ? onConnectSyncFolder : onExportFullBundle}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <FolderSync className="h-4 w-4" />
              {folderSyncSupported ? 'Connect Folder' : 'Export Sync Bundle'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#8B95A7] border-t border-[#222938] pt-3">
          <span>
            Status:{' '}
            <strong className={folderSyncConnectedName ? 'text-emerald-300' : 'text-[#C5CCD8]'}>
              {folderSyncConnectedName ? `Connected to "${folderSyncConnectedName}"` : 'Not connected'}
            </strong>
          </span>
          <span>
            Last synced:{' '}
            <span className="font-mono text-[#E6E9EF] tabular-nums">
              {meta.lastSyncAt ? formatRelativeTime(meta.lastSyncAt) : 'Never'}
            </span>
          </span>
          {!folderSyncSupported && (
            <span className="text-amber-300">
              Direct folder access needs Chromium — use Export / Import Library Bundle in this browser.
            </span>
          )}
        </div>

        {conflictCount > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs text-amber-100">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              {conflictCount} project(s) changed both locally and in your sync folder.
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSyncFolderNow('keep-both')}
                className="min-h-[36px] rounded-md border border-amber-400/50 bg-amber-500/20 px-3 font-medium hover:bg-amber-500/30"
              >
                Keep Both Versions
              </button>
              <button
                type="button"
                onClick={() => onSyncFolderNow('push-local')}
                className="min-h-[36px] rounded-md border border-[#323B4E] bg-[#141923] px-3 text-[#E6E9EF]"
              >
                Overwrite Folder with Local
              </button>
            </div>
          </div>
        )}

        {syncDiffs.length > 0 && (
          <div className="divide-y divide-[#1E2534] rounded-lg border border-[#252C3B] bg-[#0B0D11]">
            {syncDiffs.slice(0, 6).map((diff) => (
              <div key={diff.projectId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="truncate text-[#E6E9EF]">{diff.name}</span>
                <span
                  className={`shrink-0 font-mono text-[11px] ${
                    diff.state === 'synced'
                      ? 'text-emerald-300'
                      : diff.state === 'conflict'
                        ? 'text-amber-300'
                        : 'text-sky-300'
                  }`}
                >
                  {diff.state === 'synced' ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Synced
                    </span>
                  ) : diff.state === 'local-newer' ? (
                    'Local newer'
                  ) : diff.state === 'remote-newer' ? (
                    'Folder newer'
                  ) : diff.state === 'local-only' ? (
                    'Local only'
                  ) : diff.state === 'remote-only' ? (
                    'Folder only'
                  ) : (
                    'Conflict'
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Phase 3B: Google Drive OAuth (gated behind explicit consent) */}
      <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <Cloud className="mt-0.5 h-5 w-5 text-[#7F8B9F] shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-[#E6E9EF]">Google Drive Cloud Sync (Phase 3B)</h3>
            <p className="text-xs text-[#8B95A7] mt-0.5">
              Uses least-privilege <span className="font-mono">drive.file</span> client-side OAuth (accesses only AIO Studio backup files). Ready to enable after you approve Google Drive OAuth access.
            </p>
          </div>
        </div>
        <span className="font-mono text-[11px] text-[#8B95A7] shrink-0">Awaiting OAuth approval</span>
      </section>
    </div>
  );
};
