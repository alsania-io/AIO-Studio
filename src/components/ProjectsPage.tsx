import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  MoreVertical,
  PenLine,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LibraryMeta,
  LibrarySortBy,
  LibraryViewMode,
  ProjectEnvelope,
  ProjectStatus,
  ProjectStatusFilter,
  computeVirtualWindow,
  daysUntilPurge,
  filterAndSortEnvelopes,
  formatRelativeTime,
} from '../types/library';
import { StudioToolsSection, StudioToolsSectionProps } from './StudioToolsSection';

interface ProjectsPageProps {
  projects: ProjectEnvelope[];
  trash: ProjectEnvelope[];
  activeProjectId: string;
  loading: boolean;
  storageError: string | null;
  isQuotaError: boolean;
  meta: LibraryMeta;
  viewMode: LibraryViewMode;
  sortBy: LibrarySortBy;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  onChangeSortBy: (sort: LibrarySortBy) => void;
  onOpenProject: (id: string, target: 'studio' | 'write') => void;
  onOpenNewProject: () => void;
  onPinToggle: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onChangeStatus: (id: string, status: ProjectStatus) => void;
  onArchiveProject: (id: string) => void;
  onRestoreArchivedProject: (id: string) => void;
  onMoveToTrash: (id: string) => void;
  onRestoreFromTrash: (id: string) => void;
  onDeletePermanently: (id: string) => void;
  onExportSingleProject: (id: string) => void;
  onExportFullBundle: () => void;
  onEmptyTrash: () => void;
  onDismissMigrationNotice: () => void;
  onReviewMissingAudio: (projectId?: string) => void;
  onRetryLoad: () => void;
  onOpenGoogleDrivePicker?: () => void;
  toolsProps: StudioToolsSectionProps;
}

const STATUS_TABS: Array<{ id: ProjectStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'draft', label: 'Draft' },
  { id: 'ready', label: 'Ready' },
  { id: 'archived', label: 'Archived' },
  { id: 'trash', label: 'Trash' },
];

const STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: 'Draft',
  'in-progress': 'In Progress',
  ready: 'Ready',
  archived: 'Archived',
};

const ROW_HEIGHT = 76;
const CARD_ROW_HEIGHT = 172;

const PrecomputedPreview: React.FC<{ lanes: number[][]; compact?: boolean }> = ({ lanes, compact }) => {
  const palette = ['#10B981', '#38BDF8', '#A78BFA', '#F59E0B'];
  const height = compact ? 28 : 44;
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className={`rounded border border-[#1E2534] bg-[#0B0D11] shrink-0 ${
        compact ? 'h-8 w-16 hidden sm:block' : 'h-12 w-full'
      }`}
      aria-hidden="true"
    >
      {lanes.length === 0 ? (
        <line x1="6" y1={height / 2} x2="94" y2={height / 2} stroke="#252C3B" strokeWidth="1.5" strokeDasharray="3 3" />
      ) : (
        lanes.slice(0, 4).map((segs, laneIdx) => {
          const laneH = (height - 6) / Math.max(1, Math.min(4, lanes.length));
          const y = 3 + laneIdx * laneH + 1;
          const color = palette[laneIdx % palette.length];
          const rects: React.ReactNode[] = [];
          for (let i = 0; i < segs.length; i += 2) {
            const x = segs[i] * 100;
            const w = Math.max(3, (segs[i + 1] - segs[i]) * 100);
            rects.push(
              <rect
                key={`${laneIdx}-${i}`}
                x={x}
                y={y}
                width={w}
                height={Math.max(2.5, laneH - 2)}
                rx="1"
                fill={color}
                fillOpacity="0.72"
              />
            );
          }
          return rects;
        })
      )}
    </svg>
  );
};

export const ProjectsPage: React.FC<ProjectsPageProps> = ({
  projects,
  trash,
  activeProjectId,
  loading,
  storageError,
  isQuotaError,
  meta,
  viewMode,
  sortBy,
  onChangeViewMode,
  onChangeSortBy,
  onOpenProject,
  onOpenNewProject,
  onPinToggle,
  onRenameProject,
  onDuplicateProject,
  onChangeStatus,
  onArchiveProject,
  onRestoreArchivedProject,
  onMoveToTrash,
  onRestoreFromTrash,
  onDeletePermanently,
  onExportSingleProject,
  onExportFullBundle,
  onEmptyTrash,
  onDismissMigrationNotice,
  onReviewMissingAudio,
  onRetryLoad,
  onOpenGoogleDrivePicker,
  toolsProps,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatusFilter>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [permDeleteTarget, setPermDeleteTarget] = useState<ProjectEnvelope | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(460);
  const [containerWidth, setContainerWidth] = useState(1000);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setContainerHeight(Math.max(240, rect.height));
        setContainerWidth(Math.max(260, rect.width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const filtered = useMemo(
    () => filterAndSortEnvelopes(projects, trash, { query, statusFilter, sortBy }),
    [projects, trash, query, statusFilter, sortBy]
  );

  const archivedCount = useMemo(
    () => projects.filter((p) => p.status === 'archived').length,
    [projects]
  );
  const totalMissingAudio = useMemo(
    () => projects.reduce((sum, p) => sum + (p.preview?.missingAudioCount || 0), 0),
    [projects]
  );

  // Virtualization calculations (Lock 5)
  const gridCols = useMemo(() => {
    if (viewMode === 'list') return 1;
    if (containerWidth >= 1200) return 4;
    if (containerWidth >= 860) return 3;
    if (containerWidth >= 560) return 2;
    return 1;
  }, [viewMode, containerWidth]);

  const virtualRowsCount = Math.ceil(filtered.length / gridCols);
  const virtualWin = computeVirtualWindow(
    virtualRowsCount,
    containerHeight,
    scrollTop,
    viewMode === 'list' ? ROW_HEIGHT : CARD_ROW_HEIGHT,
    4
  );

  const visibleSlice = useMemo(() => {
    const startIdx = virtualWin.startIndex * gridCols;
    const endIdx = Math.min(filtered.length, virtualWin.endIndex * gridCols);
    return filtered.slice(startIdx, endIdx);
  }, [filtered, virtualWin.startIndex, virtualWin.endIndex, gridCols]);

  const showMigrationBanner =
    meta.migratedLegacyProjectV1 &&
    meta.migratedProjectCount > 0 &&
    !meta.legacyAudioNoticeDismissed;

  const commitRename = (id: string) => {
    const next = renameDraft.trim();
    if (next) onRenameProject(id, next);
    setRenamingId(null);
  };

  const renderOverflowMenu = (env: ProjectEnvelope) => {
    const isTrash = statusFilter === 'trash';
    return (
      <>
        <div className="fixed inset-0 z-40" onClick={() => setOpenMenuId(null)} />
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 w-52 rounded-xl border border-[#2C3546] bg-[#141923] p-1.5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {isTrash ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onRestoreFromTrash(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                Restore Project
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onExportSingleProject(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
              >
                <Download className="h-3.5 w-3.5 text-[#8B95A7]" />
                Export .aceproj
              </button>
              <div className="my-1 border-t border-[#252C3B]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPermDeleteTarget(env);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Permanently…
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenProject(env.id, 'write');
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
              >
                <PenLine className="h-3.5 w-3.5 text-emerald-400" />
                Open in Write
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onPinToggle(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
              >
                {env.pinned ? <PinOff className="h-3.5 w-3.5 text-[#8B95A7]" /> : <Pin className="h-3.5 w-3.5 text-[#8B95A7]" />}
                {env.pinned ? 'Unpin' : 'Pin to Top'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setRenamingId(env.id);
                  setRenameDraft(env.project.name);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
              >
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDuplicateProject(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
              >
                <Copy className="h-3.5 w-3.5 text-[#8B95A7]" />
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onExportSingleProject(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
              >
                <Download className="h-3.5 w-3.5 text-[#8B95A7]" />
                Export .aceproj
              </button>
              <div className="my-1 border-t border-[#252C3B]" />
              {env.status !== 'archived' && (
                <div className="flex items-center gap-1 px-2 py-1">
                  {(['draft', 'in-progress', 'ready'] as ProjectStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        onChangeStatus(env.id, st);
                        setOpenMenuId(null);
                      }}
                      className={`flex-1 rounded py-1 text-[10px] font-medium transition-colors ${
                        env.status === st
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-[#0B0D11] text-[#8B95A7] hover:text-white'
                      }`}
                    >
                      {st === 'in-progress' ? 'Active' : STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              )}
              {env.status === 'archived' ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRestoreArchivedProject(env.id);
                    setOpenMenuId(null);
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-emerald-300 hover:bg-emerald-500/15"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore from Archive
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onArchiveProject(env.id);
                    setOpenMenuId(null);
                  }}
                  className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                >
                  <Archive className="h-3.5 w-3.5 text-[#8B95A7]" />
                  Archive (Safe)
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onMoveToTrash(env.id);
                  setOpenMenuId(null);
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Move to Trash
              </button>
            </>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-y-auto bg-[#0B0D11] text-[#E6E9EF] pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-8">
      <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold tracking-tight text-[#E6E9EF]">
              Projects
            </h1>
            <p className="text-xs text-[#8B95A7] font-mono tabular-nums mt-0.5">
              {projects.length - archivedCount} active · {archivedCount} archived · {trash.length} in trash
              {totalMissingAudio > 0 ? ` · ${totalMissingAudio} missing audio` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenGoogleDrivePicker && (
              <button
                type="button"
                onClick={onOpenGoogleDrivePicker}
                className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#2C3546] bg-[#141923] px-3.5 text-sm font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
              >
                <HardDrive className="h-4 w-4 text-emerald-400" />
                <span>Drive</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewProject}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              New Project
            </button>
          </div>
        </div>

        {/* Storage / Quota Error Banner */}
        {storageError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <p className="leading-relaxed">{storageError}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isQuotaError && (
                <>
                  <button
                    type="button"
                    onClick={onExportFullBundle}
                    className="min-h-[36px] rounded-md border border-rose-400/50 bg-[#1B1316] px-3 font-medium text-rose-100 hover:bg-rose-500/20"
                  >
                    Export Full Backup
                  </button>
                  {trash.length > 0 && (
                    <button
                      type="button"
                      onClick={onEmptyTrash}
                      className="min-h-[36px] rounded-md border border-rose-400/40 px-3 text-rose-200 hover:bg-rose-500/15"
                    >
                      Empty Trash
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-[36px] rounded-md border border-[#323B4E] bg-[#141923] px-3 text-[#E6E9EF] hover:border-emerald-500/50"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Lock 3: Honest Legacy Migration Notice */}
        {showMigrationBanner && (
          <div
            role="status"
            data-testid="migration-notice"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/8 p-3.5 text-xs text-[#E8D8B0]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Upload className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-medium text-amber-200">
                  Migrated {meta.migratedProjectCount} project{meta.migratedProjectCount === 1 ? '' : 's'} from legacy browser storage.
                </p>
                <p className="text-[#D4C49B]">
                  Legacy browser storage did not save audio files.
                  {meta.legacyMissingAudioCount > 0 || totalMissingAudio > 0
                    ? ` ${Math.max(meta.legacyMissingAudioCount, totalMissingAudio)} audio clip(s) need re-import to restore playback.`
                    : ' Any new audio you import now saves durably inside IndexedDB.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(meta.legacyMissingAudioCount > 0 || totalMissingAudio > 0) && (
                <button
                  type="button"
                  onClick={() => onReviewMissingAudio()}
                  className="min-h-[38px] rounded-md border border-amber-400/50 bg-amber-500/15 px-3 font-medium text-amber-100 hover:bg-amber-500/25"
                >
                  Review &amp; Re-import Audio
                </button>
              )}
              <button
                type="button"
                onClick={onDismissMigrationNotice}
                aria-label="Dismiss migration notice"
                className="flex h-9 w-9 items-center justify-center rounded-md text-amber-200/80 hover:bg-amber-500/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Controls Bar: Search, Status Filters, Sort, List/Grid Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F7C92]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, key, or track…"
                aria-label="Search projects"
                className="min-h-[44px] w-full rounded-lg border border-[#252C3B] bg-[#11151C] pl-9 pr-3 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </div>

            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => onChangeSortBy(e.target.value as LibrarySortBy)}
              className="min-h-[44px] rounded-lg border border-[#252C3B] bg-[#11151C] px-3 text-xs text-[#D5DAE3] outline-none focus:border-emerald-500"
            >
              <option value="updatedAt">Sort: Last Edited</option>
              <option value="openedAt">Sort: Last Opened</option>
              <option value="name">Sort: Name A–Z</option>
              <option value="bpm">Sort: BPM</option>
            </select>

            <div className="flex items-center rounded-lg border border-[#252C3B] bg-[#11151C] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors ${
                  viewMode === 'list' ? 'bg-[#1D2534] text-emerald-300' : 'text-[#8B95A7] hover:text-white'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors ${
                  viewMode === 'grid' ? 'bg-[#1D2534] text-emerald-300' : 'text-[#8B95A7] hover:text-white'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter projects by status"
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              const badge =
                tab.id === 'archived'
                  ? archivedCount
                  : tab.id === 'trash'
                    ? trash.length
                    : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setScrollTop(0);
                  }}
                  className={`min-h-[38px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1D2534] text-[#E6E9EF] border border-[#323B4E]'
                      : 'text-[#8B95A7] hover:text-[#E6E9EF] border border-transparent'
                  }`}
                >
                  {tab.label}
                  {badge !== null && badge > 0 && (
                    <span className="ml-1.5 font-mono text-[10px] text-[#9AA4B6] tabular-nums">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Library Body (Virtualized List / Grid) */}
        {loading ? (
          <div className="space-y-2" aria-label="Loading projects">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-[68px] animate-pulse rounded-xl border border-[#1E2534] bg-[#11151C]"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#252C3B] bg-[#11151C] px-6 py-12 text-center space-y-3">
            <FolderPlus className="h-8 w-8 text-[#59647A]" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#E6E9EF]">
                {query.trim()
                  ? `No projects match "${query.trim()}"`
                  : statusFilter === 'trash'
                    ? 'Trash is empty'
                    : statusFilter === 'archived'
                      ? 'No archived projects'
                      : 'No projects yet'}
              </p>
              <p className="text-xs text-[#8B95A7]">
                {query.trim()
                  ? 'Try clearing your search or switching status filters.'
                  : statusFilter === 'trash'
                    ? 'Deleted projects stay here for 30 days before permanent removal.'
                    : statusFilter === 'archived'
                      ? 'Archive finished or paused sessions to declutter your active list.'
                      : 'Create your first song session or import an existing .aceproj file.'}
              </p>
            </div>
            {query.trim() || statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                }}
                className="min-h-[44px] rounded-lg border border-[#2C3546] bg-[#171D28] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenNewProject}
                className="min-h-[44px] rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-500"
              >
                Create First Project
              </button>
            )}
          </div>
        ) : (
          <div
            ref={scrollerRef}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            data-testid="projects-virtual-scroller"
            className="relative max-h-[540px] overflow-y-auto rounded-xl border border-[#252C3B] bg-[#0D1016]"
          >
            <div style={{ height: virtualWin.totalHeight, position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  top: virtualWin.offsetTop,
                  left: 0,
                  right: 0,
                }}
                className={
                  viewMode === 'list'
                    ? 'divide-y divide-[#1E2534]'
                    : `grid gap-3 p-3 ${
                        gridCols === 4
                          ? 'grid-cols-4'
                          : gridCols === 3
                            ? 'grid-cols-3'
                            : gridCols === 2
                              ? 'grid-cols-2'
                              : 'grid-cols-1'
                      }`
                }
              >
                {visibleSlice.map((env) => {
                  const isActive = env.id === activeProjectId && statusFilter !== 'trash';
                  const isRenaming = renamingId === env.id;
                  const missingCount = env.preview?.missingAudioCount || 0;
                  const purgeDays = statusFilter === 'trash' ? daysUntilPurge(env.purgeAt) : null;

                  if (viewMode === 'list') {
                    return (
                      <div
                        key={env.id}
                        style={{ height: ROW_HEIGHT }}
                        className={`relative flex items-center justify-between gap-3 px-4 transition-colors ${
                          isActive ? 'bg-emerald-500/8' : 'hover:bg-[#141923]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (statusFilter === 'trash') return;
                            onOpenProject(env.id, 'studio');
                          }}
                          disabled={statusFilter === 'trash'}
                          className="flex flex-1 min-w-0 items-center gap-3 text-left min-h-[44px]"
                        >
                          <PrecomputedPreview lanes={env.preview.lanes} compact />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            {isRenaming ? (
                              <input
                                autoFocus
                                value={renameDraft}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => commitRename(env.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(env.id);
                                  if (e.key === 'Escape') setRenamingId(null);
                                }}
                                className="w-full max-w-xs rounded border border-emerald-500 bg-[#0B0D11] px-2 py-0.5 text-sm text-[#E6E9EF] outline-none"
                              />
                            ) : (
                              <div className="flex items-center gap-2 min-w-0">
                                {env.pinned && <Pin className="h-3 w-3 shrink-0 text-emerald-400" />}
                                <span className="truncate text-sm font-medium text-[#E6E9EF]">
                                  {env.project.name}
                                </span>
                                {isActive && (
                                  <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                                    Open
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8B95A7] font-mono tabular-nums truncate">
                              <span>{env.project.bpm} BPM</span>
                              <span aria-hidden="true">·</span>
                              <span>{env.project.keySignature}</span>
                              <span aria-hidden="true">·</span>
                              <span>{env.preview.trackCount} trk</span>
                              <span aria-hidden="true" className="hidden sm:inline">·</span>
                              <span className="hidden sm:inline">{formatRelativeTime(env.updatedAt)}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {statusFilter === 'trash'
                                  ? `Purges in ${purgeDays}d`
                                  : STATUS_LABELS[env.status]}
                              </span>
                            </div>

                            {missingCount > 0 && statusFilter !== 'trash' && (
                              <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReviewMissingAudio(env.id);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.stopPropagation();
                                    onReviewMissingAudio(env.id);
                                  }
                                }}
                                className="inline-block text-[11px] font-medium text-amber-300 underline decoration-amber-400/50 underline-offset-2"
                              >
                                media missing — re-import ({missingCount})
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="relative flex items-center gap-1 shrink-0">
                          {statusFilter === 'trash' && (
                            <button
                              type="button"
                              onClick={() => onRestoreFromTrash(env.id)}
                              className="hidden sm:inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#2C3546] bg-[#171D28] px-2.5 text-xs text-emerald-300 hover:border-emerald-500/50"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId((prev) => (prev === env.id ? null : env.id));
                            }}
                            aria-label={`Actions for ${env.project.name}`}
                            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#9AA4B6] hover:bg-[#1D2534] hover:text-white"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {openMenuId === env.id && renderOverflowMenu(env)}
                        </div>
                      </div>
                    );
                  }

                  // Grid Card
                  return (
                    <div
                      key={env.id}
                      style={{ height: CARD_ROW_HEIGHT - 12 }}
                      className={`relative flex flex-col justify-between rounded-xl border p-3 transition-colors ${
                        isActive
                          ? 'border-emerald-500/60 bg-emerald-500/8'
                          : 'border-[#252C3B] bg-[#11151C] hover:border-[#323B4E]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={statusFilter === 'trash'}
                        onClick={() => onOpenProject(env.id, 'studio')}
                        className="text-left space-y-2 min-w-0 flex-1"
                      >
                        <PrecomputedPreview lanes={env.preview.lanes} />
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="truncate text-sm font-medium text-[#E6E9EF]">
                            {env.project.name}
                          </span>
                          {env.pinned && <Pin className="h-3 w-3 shrink-0 text-emerald-400" />}
                        </div>
                        <div className="text-[11px] font-mono text-[#8B95A7] tabular-nums truncate">
                          {env.project.bpm} BPM · {env.project.keySignature} · {env.preview.trackCount} trk
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#8B95A7] truncate">
                          {missingCount > 0 && statusFilter !== 'trash'
                            ? 'media missing — re-import'
                            : statusFilter === 'trash'
                              ? `Purges in ${purgeDays}d`
                              : `${STATUS_LABELS[env.status]} · ${formatRelativeTime(env.updatedAt)}`}
                        </span>
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setOpenMenuId((prev) => (prev === env.id ? null : env.id))}
                            aria-label={`Actions for ${env.project.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9AA4B6] hover:bg-[#1D2534] hover:text-white"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {openMenuId === env.id && renderOverflowMenu(env)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Job-Grouped Studio Tools */}
        <div className="pt-2">
          <StudioToolsSection {...toolsProps} />
        </div>
      </div>

      {/* Permanent Delete Safety Modal (prompts Export .aceproj first) */}
      {permDeleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="perm-delete-title"
          onClick={() => setPermDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-rose-500/40 bg-[#141923] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div className="space-y-1">
                <h2 id="perm-delete-title" className="font-display text-sm font-semibold text-[#E6E9EF]">
                  Delete &ldquo;{permDeleteTarget.project.name}&rdquo; permanently?
                </h2>
                <p className="text-xs text-[#9AA4B6] leading-relaxed">
                  This removes the project and its saved audio blobs from this browser forever. Export a backup copy first if you might ever want it back.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onExportSingleProject(permDeleteTarget.id)}
                className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                Export .aceproj first
              </button>
              <button
                type="button"
                onClick={() => setPermDeleteTarget(null)}
                className="min-h-[44px] rounded-lg border border-[#2C3546] bg-[#18202E] px-3 text-xs text-[#D5DAE3] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeletePermanently(permDeleteTarget.id);
                  setPermDeleteTarget(null);
                }}
                className="min-h-[44px] rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500"
              >
                Delete Forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
