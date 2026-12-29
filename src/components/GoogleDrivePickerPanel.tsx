import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileAudio,
  FileJson,
  FileMusic,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DriveFileMetadata,
  PickerFilterMode,
  classifyDriveFileName,
} from '../lib/googlePicker';
import { formatBytes, formatRelativeTime } from '../types/library';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface GoogleDrivePickerPanelProps {
  isCheckingAuth: boolean;
  needsAuth: boolean;
  isSigningIn: boolean;
  authNotice: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  driveFiles: DriveFileMetadata[];
  loadingFiles: boolean;
  driveError: string | null;
  busyAction: 'picker' | 'import' | 'upload-project' | 'upload-bundle' | 'delete' | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshFiles: () => void;
  onOpenPicker: (mode: PickerFilterMode) => void;
  onImportDriveFile: (file: { id: string; name: string; mimeType: string }) => void;
  onUploadActiveProject: () => void;
  onUploadFullLibraryBundle: () => void;
  onDeleteDriveFile: (fileId: string, fileName: string) => void;
  compact?: boolean;
}

const PICKER_MODES: Array<{ id: PickerFilterMode; label: string }> = [
  { id: 'all', label: 'All Studio Files' },
  { id: 'audio', label: 'Audio Tracks' },
  { id: 'midi', label: 'MIDI Files' },
  { id: 'projects', label: 'Projects & Backups' },
];

function FileKindIcon({ name, mimeType }: { name: string; mimeType: string }) {
  const kind = classifyDriveFileName(name, mimeType);
  if (kind === 'audio') return <FileAudio className="h-4 w-4 shrink-0 text-emerald-400" />;
  if (kind === 'midi') return <FileMusic className="h-4 w-4 shrink-0 text-sky-400" />;
  return <FileJson className="h-4 w-4 shrink-0 text-amber-400" />;
}

export const GoogleDrivePickerPanel: React.FC<GoogleDrivePickerPanelProps> = ({
  isCheckingAuth,
  needsAuth,
  isSigningIn,
  authNotice,
  userEmail,
  userDisplayName,
  driveFiles,
  loadingFiles,
  driveError,
  busyAction,
  onSignIn,
  onSignOut,
  onRefreshFiles,
  onOpenPicker,
  onImportDriveFile,
  onUploadActiveProject,
  onUploadFullLibraryBundle,
  onDeleteDriveFile,
  compact = false,
}) => {
  const [filterMode, setFilterMode] = useState<PickerFilterMode>('all');
  const [pendingDelete, setPendingDelete] = useState<DriveFileMetadata | null>(null);

  const isBusy = busyAction !== null;

  return (
    <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <HardDrive className="mt-0.5 h-5 w-5 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#E6E9EF]">
              Google Drive &amp; Google Picker
            </h3>
            <p className="text-xs text-[#8B95A7] mt-0.5">
              Browse and import audio, MIDI, `.aceproj` sessions, and full library backups from Google Drive, or save new backups with your permission.
            </p>
          </div>
        </div>

        {!isCheckingAuth && !needsAuth && (
          <button
            type="button"
            onClick={onSignOut}
            disabled={isBusy}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#2C3546] bg-[#18202E] px-3 text-xs font-medium text-[#D5DAE3] hover:text-white disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        )}
      </div>

      {isCheckingAuth ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-[#222938] bg-[#0B0D11] p-4 text-xs text-[#8B95A7]">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400 shrink-0" />
          <span>Checking Google account session…</span>
        </div>
      ) : needsAuth ? (
        <div className="rounded-lg border border-[#252C3B] bg-[#0B0D11] p-4 sm:p-5 space-y-3.5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#E6E9EF]">
              Connect Google Drive to open Google Picker
            </p>
            <p className="text-xs text-[#8B95A7] leading-relaxed">
              AIO Studio only accesses the specific Google Drive files you select or create with this app and file metadata needed for Google Picker. Your access token stays in memory only.
            </p>
          </div>
          {authNotice && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{authNotice}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Connecting…' : 'Sign in with Google'}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4 border-t border-[#222938] pt-4">
          {/* Account & Picker Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 text-xs text-[#8B95A7]">
              Signed in as{' '}
              <strong className="text-[#E6E9EF] break-all">
                {userDisplayName ? `${userDisplayName} (${userEmail || 'Google'})` : userEmail || 'Google Account'}
              </strong>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Google Picker file type filter"
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as PickerFilterMode)}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              >
                {PICKER_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onOpenPicker(filterMode)}
                className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {busyAction === 'picker' || busyAction === 'import' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FolderOpen className="h-4 w-4" />
                )}
                {busyAction === 'picker'
                  ? 'Opening Picker…'
                  : busyAction === 'import'
                    ? 'Importing…'
                    : 'Open Google Picker'}
              </button>
            </div>
          </div>

          {/* Save / Backup Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onUploadActiveProject}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50"
            >
              {busyAction === 'upload-project' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Save Active .aceproj to Drive
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={onUploadFullLibraryBundle}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-2 rounded-lg border border-[#2C3546] bg-[#18202E] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50"
            >
              {busyAction === 'upload-bundle' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-sky-400" />
              )}
              Backup Full Library to Drive
            </button>
          </div>

          {/* Error / Retry Prompt */}
          {driveError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{driveError}</span>
              </div>
              <button
                type="button"
                onClick={onRefreshFiles}
                className="min-h-[36px] rounded-md border border-rose-400/40 bg-[#1B1316] px-3 font-medium text-rose-100 hover:bg-rose-500/20"
              >
                Retry
              </button>
            </div>
          )}

          {/* Live App Drive Files List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-medium text-[#C5CCD8]">
                {compact ? 'Recent Google Drive Files' : 'Your Google Drive Files (AIO Studio)'}
              </h4>
              <button
                type="button"
                disabled={loadingFiles || isBusy}
                onClick={onRefreshFiles}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md px-2 text-xs text-[#8B95A7] hover:bg-[#18202E] hover:text-[#E6E9EF] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {loadingFiles ? (
              <div className="space-y-2" aria-label="Loading Google Drive files">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-12 w-full animate-pulse rounded-lg border border-[#222938] bg-[#0E121A]"
                  />
                ))}
              </div>
            ) : driveFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#2A3346] bg-[#0B0D11] p-4 text-center text-xs text-[#8B95A7]">
                No Google Drive files connected yet. Use <strong className="text-[#D5DAE3]">Open Google Picker</strong> to choose a file or save a backup above.
              </div>
            ) : (
              <div className="divide-y divide-[#1E2534] rounded-lg border border-[#252C3B] bg-[#0B0D11]">
                {driveFiles.map((file) => {
                  const sizeNum = file.size ? Number(file.size) : NaN;
                  return (
                    <div
                      key={file.id}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <FileKindIcon name={file.name} mimeType={file.mimeType} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[#E6E9EF]" title={file.name}>
                            {file.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#8B95A7] font-mono tabular-nums">
                            {!Number.isNaN(sizeNum) && sizeNum > 0 && <span>{formatBytes(sizeNum)}</span>}
                            {file.modifiedTime && <span>{formatRelativeTime(file.modifiedTime)}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onImportDriveFile({
                              id: file.id,
                              name: file.name,
                              mimeType: file.mimeType,
                            })
                          }
                          className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#18202E] px-2.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5 text-emerald-400" />
                          Import
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingDelete(file)}
                          aria-label={`Delete ${file.name} from Google Drive`}
                          title="Delete from Google Drive"
                          className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Dialog for Destructive Drive Delete */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drive-delete-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#2C3546] bg-[#11151E] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div className="space-y-1 min-w-0">
                <h4 id="drive-delete-title" className="text-sm font-semibold text-[#E6E9EF]">
                  Delete file from Google Drive?
                </h4>
                <p className="text-xs text-[#A2AEC2] leading-relaxed break-words">
                  This permanently deletes <strong className="text-white">{pendingDelete.name}</strong> from your Google Drive. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-[#3E4A61]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'delete'}
                onClick={() => {
                  const target = pendingDelete;
                  setPendingDelete(null);
                  onDeleteDriveFile(target.id, target.name);
                }}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                Delete File
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

interface GoogleDrivePickerModalProps extends GoogleDrivePickerPanelProps {
  open: boolean;
  onClose: () => void;
}

export const GoogleDrivePickerModal: React.FC<GoogleDrivePickerModalProps> = ({
  open,
  onClose,
  ...panelProps
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive and Google Picker"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#2C3546] bg-[#0F131B] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#252C3B] bg-[#141923] px-4 py-3">
          <span className="text-sm font-semibold text-[#E6E9EF]">
            Import or Back Up with Google Drive
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive dialog"
            className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[#8B95A7] hover:bg-[#1E2534] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          <GoogleDrivePickerPanel {...panelProps} compact />
        </div>
      </div>
    </div>
  );
};
