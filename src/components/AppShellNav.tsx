import React from 'react';
import {
  AudioLines,
  FolderKanban,
  Globe,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
  Settings,
} from 'lucide-react';
import { AppView, PrimaryView } from '../types/library';

interface AppShellNavProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  /** Desktop sidebar expanded state (at >=1024px defaults true unless user toggled). */
  sidebarExpanded: boolean;
  onToggleSidebar: () => void;
  /** Tablet overlay drawer open state (768-1023px). */
  tabletDrawerOpen: boolean;
  onSetTabletDrawerOpen: (open: boolean) => void;
  onOpenNewProject: () => void;
  missingAudioTotal: number;
  byokConnectedCount: number;
}

const PRIMARY_ITEMS: Array<{
  id: PrimaryView;
  label: string;
  title: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', title: 'Home — Idea-to-song front door', icon: Home },
  { id: 'projects', label: 'Projects', title: 'Projects — Session library', icon: FolderKanban },
  { id: 'write', label: 'Write', title: 'Write — Studio Sync & Lyric Lab', icon: PenLine },
  { id: 'studio', label: 'Studio', title: 'Studio — Timeline & vocal editor', icon: AudioLines },
];

const UTILITY_ITEMS: Array<{
  id: 'acemusic' | 'settings';
  label: string;
  title: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'acemusic', label: 'acemusic.ai', title: 'acemusic.ai — Online generator window', icon: Globe },
  { id: 'settings', label: 'Settings', title: 'Settings — Models, workspace & backups', icon: Settings },
];

export const AppShellNav: React.FC<AppShellNavProps> = ({
  activeView,
  onChangeView,
  sidebarExpanded,
  onToggleSidebar,
  tabletDrawerOpen,
  onSetTabletDrawerOpen,
  onOpenNewProject,
  missingAudioTotal,
  byokConnectedCount,
}) => {
  const renderNavItem = (
    item: { id: AppView; label: string; title: string; icon: React.FC<{ className?: string }> },
    expanded: boolean,
    closeOverlay?: () => void
  ) => {
    const Icon = item.icon;
    const isActive = activeView === item.id;
    const showBadge =
      (item.id === 'projects' && missingAudioTotal > 0) ||
      (item.id === 'settings' && byokConnectedCount > 0);

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onChangeView(item.id);
          closeOverlay?.();
        }}
        title={item.title}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        className={`group relative flex min-h-[44px] w-full items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors ${
          isActive
            ? 'bg-emerald-500/15 text-emerald-300'
            : 'text-[#9AA4B6] hover:bg-[#171D28] hover:text-[#E6E9EF]'
        } ${expanded ? 'justify-start' : 'justify-center'}`}
      >
        <Icon
          className={`h-[18px] w-[18px] shrink-0 ${
            isActive ? 'text-emerald-400' : 'text-[#7F8B9F] group-hover:text-[#D5DAE3]'
          }`}
        />
        {expanded && <span className="truncate whitespace-nowrap">{item.label}</span>}
        {expanded && item.id === 'projects' && missingAudioTotal > 0 && (
          <span
            className="ml-auto font-mono text-[10px] text-amber-300 tabular-nums"
            title={`${missingAudioTotal} clip(s) missing audio`}
          >
            {missingAudioTotal}
          </span>
        )}
        {expanded && item.id === 'settings' && byokConnectedCount > 0 && (
          <span className="ml-auto font-mono text-[10px] text-emerald-300 tabular-nums">
            {byokConnectedCount}
          </span>
        )}
        {!expanded && showBadge && (
          <span
            className={`absolute right-2 top-2 h-2 w-2 rounded-full ${
              item.id === 'projects' ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
        )}
      </button>
    );
  };

  return (
    <>
      {/* Tablet & Desktop Left Rail (hidden below 768px) */}
      <aside
        aria-label="Primary navigation"
        data-testid="app-sidebar"
        data-expanded={sidebarExpanded ? 'true' : 'false'}
        className={`hidden md:flex shrink-0 flex-col border-r border-[#252C3B] bg-[#0D1016] transition-[width] duration-150 ${
          sidebarExpanded ? 'lg:w-[220px]' : 'lg:w-[60px]'
        } w-[60px]`}
      >
        {/* Top brand / expand toggle */}
        <div
          className={`flex h-[52px] shrink-0 items-center border-b border-[#252C3B] px-2.5 ${
            sidebarExpanded ? 'lg:justify-between justify-center' : 'justify-center'
          }`}
        >
          <button
            type="button"
            onClick={() => onChangeView('home')}
            className="flex items-center gap-2.5 min-w-0"
            aria-label="AIO Studio Home"
          >
            <svg width="24" height="24" viewBox="0 0 28 28" fill="none" className="shrink-0" aria-hidden="true">
              <rect width="28" height="28" rx="7" fill="#141923" stroke="#283245" />
              <path
                d="M5 15.5C7.2 15.5 7.8 9 10 9C12.2 9 12.6 20 14.5 20C16.4 20 17 6.5 19.2 6.5C21.4 6.5 21.8 16.5 23.5 14"
                stroke="#10B981"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {sidebarExpanded && (
              <span className="hidden lg:inline font-display text-sm font-semibold tracking-tight text-[#E6E9EF] truncate">
                AIO Studio
              </span>
            )}
          </button>

          {/* Desktop collapse toggle */}
          {sidebarExpanded && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden lg:flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#7F8B9F] hover:bg-[#171D28] hover:text-[#E6E9EF]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Quick New Project action */}
        <div className="px-2 pt-3 pb-1">
          <button
            type="button"
            onClick={onOpenNewProject}
            title="New Project"
            aria-label="New Project"
            className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-2.5 text-sm font-medium text-white hover:bg-emerald-500 transition-colors ${
              sidebarExpanded ? 'lg:justify-start' : 'justify-center'
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {sidebarExpanded && <span className="hidden lg:inline truncate">New Project</span>}
          </button>
        </div>

        {/* Desktop (>=1024px) Nav */}
        <nav className="hidden lg:flex flex-1 flex-col gap-1 px-2 py-2 overflow-y-auto">
          {PRIMARY_ITEMS.map((item) => renderNavItem(item, sidebarExpanded))}
          <div className="my-2 border-t border-[#1E2534]" role="separator" />
          {UTILITY_ITEMS.map((item) => renderNavItem(item, sidebarExpanded))}
        </nav>

        {/* Tablet (768-1023px) Collapsed Rail Nav */}
        <nav className="flex lg:hidden flex-1 flex-col gap-1 px-2 py-2 overflow-y-auto">
          {PRIMARY_ITEMS.map((item) => renderNavItem(item, false))}
          <div className="my-2 border-t border-[#1E2534]" role="separator" />
          {UTILITY_ITEMS.map((item) => renderNavItem(item, false))}
        </nav>

        {/* Bottom expand button for collapsed states */}
        <div className="border-t border-[#1E2534] p-2">
          {/* Tablet opens overlay drawer */}
          <button
            type="button"
            onClick={() => onSetTabletDrawerOpen(true)}
            aria-label="Expand navigation menu"
            title="Expand navigation"
            className="flex lg:hidden min-h-[44px] w-full items-center justify-center rounded-lg text-[#7F8B9F] hover:bg-[#171D28] hover:text-[#E6E9EF]"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>

          {/* Desktop shows expand button only when collapsed */}
          {!sidebarExpanded && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="hidden lg:flex min-h-[44px] w-full items-center justify-center rounded-lg text-[#7F8B9F] hover:bg-[#171D28] hover:text-[#E6E9EF]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Tablet Overlay Drawer (768-1023px) */}
      {tabletDrawerOpen && (
        <div className="fixed inset-0 z-50 hidden md:flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => onSetTabletDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-[236px] flex-col border-r border-[#252C3B] bg-[#0D1016] shadow-2xl pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)]">
            <div className="flex h-[52px] items-center justify-between border-b border-[#252C3B] px-3">
              <span className="font-display text-sm font-semibold text-[#E6E9EF]">AIO Studio</span>
              <button
                type="button"
                onClick={() => onSetTabletDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8B95A7] hover:bg-[#171D28] hover:text-white"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            <div className="p-2">
              <button
                type="button"
                onClick={() => {
                  onSetTabletDrawerOpen(false);
                  onOpenNewProject();
                }}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                <span>New Project</span>
              </button>
            </div>
            <nav className="flex flex-1 flex-col gap-1 px-2 py-1 overflow-y-auto">
              {PRIMARY_ITEMS.map((item) =>
                renderNavItem(item, true, () => onSetTabletDrawerOpen(false))
              )}
              <div className="my-2 border-t border-[#1E2534]" role="separator" />
              {UTILITY_ITEMS.map((item) =>
                renderNavItem(item, true, () => onSetTabletDrawerOpen(false))
              )}
            </nav>
          </div>
        </div>
      )}

      {/* Phone Fixed Bottom Tab Bar (<768px): strictly 4 flex-1 tabs with safe-area padding */}
      <nav
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-bar"
        className="fixed inset-x-0 bottom-0 z-40 flex md:hidden border-t border-[#252C3B] bg-[#0D1016]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-1 min-w-0 min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-emerald-400' : 'text-[#8B95A7] active:text-[#E6E9EF]'
              }`}
            >
              <Icon className="h-[19px] w-[19px] shrink-0" />
              <span className="truncate max-w-full leading-none">{item.label}</span>
              {item.id === 'projects' && missingAudioTotal > 0 && (
                <span
                  className="absolute right-[22%] top-2 h-2 w-2 rounded-full bg-amber-400"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
