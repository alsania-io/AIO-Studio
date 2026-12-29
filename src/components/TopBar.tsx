import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Cloud,
  Download,
  FileAudio,
  FileJson,
  FileMusic,
  FolderOpen,
  Globe,
  HardDrive,
  Monitor,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  Save,
  Scissors,
  Settings,
  SkipBack,
  Square,
  Undo2,
  Upload,
  Volume2,
} from 'lucide-react';
import { StudioProject } from '../types/studio';
import { AppView } from '../types/library';
import { KEY_SIGNATURES, formatBarBeat } from '../utils/music';

interface TopBarProps {
  project: StudioProject;
  isPlaying: boolean;
  currentBeat: number;
  metronomeEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isExportingWav: boolean;
  onPlayPause: () => void;
  onStop: () => void;
  onReturnToStart: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onBpmChange: (bpm: number) => void;
  onKeyChange: (key: string) => void;
  onProjectNameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onExportWav: () => void;
  onExportMidi: () => void;
  onSaveProjectFile: () => void;
  onOpenProjectFile: (file: File) => void;
  onImportMidiFile: (file: File) => void;
  onImportAudioFile: (file: File) => void;
  onOpenLinuxModal: () => void;
  onOpenAceMusic: () => void;
  onOpenStemSeparator: () => void;
  onOpenSettings: () => void;
  byokConnectedCount: number;
  aceMusicConnected: boolean;
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onNewProject: () => void;
  onOpenGoogleDrivePicker?: () => void;
}

const VIEW_LABELS: Record<AppView, string> = {
  home: 'Home',
  projects: 'Projects',
  write: 'Write',
  studio: 'Studio',
  acemusic: 'acemusic.ai',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  project,
  isPlaying,
  currentBeat,
  metronomeEnabled,
  canUndo,
  canRedo,
  isExportingWav,
  onPlayPause,
  onStop,
  onReturnToStart,
  onToggleLoop,
  onToggleMetronome,
  onBpmChange,
  onKeyChange,
  onProjectNameChange,
  onUndo,
  onRedo,
  onExportWav,
  onExportMidi,
  onSaveProjectFile,
  onOpenProjectFile,
  onImportMidiFile,
  onImportAudioFile,
  onOpenLinuxModal,
  onOpenAceMusic,
  onOpenStemSeparator,
  onOpenSettings,
  byokConnectedCount,
  aceMusicConnected,
  activeView,
  onChangeView,
  onNewProject,
  onOpenGoogleDrivePicker,
}) => {
  const [menuOpen, setMenuOpen] = useState<'file' | 'export' | 'mobileMore' | null>(null);
  const [editingName, setEditingName] = useState(false);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const midiInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const isStudio = activeView === 'studio';

  return (
    <header className="relative z-30 flex min-h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[#252C3B] bg-[#0E1117] pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:px-4 select-none">
      {/* Hidden shared file pickers */}
      <input
        ref={projectInputRef}
        type="file"
        accept=".aceproj,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onOpenProjectFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={midiInputRef}
        type="file"
        accept=".mid,.midi"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportMidiFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportAudioFile(f);
          e.target.value = '';
        }}
      />

      {/* COMPACT MOBILE / TABLET HEADER (<1024px): brand/title + at most 1 contextual action */}
      <div className="flex lg:hidden w-full items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <svg
            width="22"
            height="22"
            viewBox="0 0 28 28"
            fill="none"
            className="shrink-0 md:hidden"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="7" fill="#141923" stroke="#283245" />
            <path
              d="M5 15.5C7.2 15.5 7.8 9 10 9C12.2 9 12.6 20 14.5 20C16.4 20 17 6.5 19.2 6.5C21.4 6.5 21.8 16.5 23.5 14"
              stroke="#10B981"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF] truncate">
            {isStudio ? project.name : VIEW_LABELS[activeView]}
          </span>
        </div>

        {/* Single contextual button on <1024px: ··· inside Studio, Settings gear everywhere else */}
        {isStudio ? (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen(menuOpen === 'mobileMore' ? null : 'mobileMore')}
              aria-label="Studio actions menu"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[#C5CCD8] hover:bg-[#171C26] hover:text-white"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
            {menuOpen === 'mobileMore' && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
                <div className="absolute right-0 top-full z-50 mt-1 w-60 rounded-xl border border-[#2C3546] bg-[#141923] p-1.5 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      onPlayPause();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-medium text-[#E6E9EF] hover:bg-[#1E2534]"
                  >
                    {isPlaying ? <Pause className="h-4 w-4 text-emerald-400" /> : <Play className="h-4 w-4 text-emerald-400" />}
                    {isPlaying ? 'Pause Playback' : 'Play Session'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioInputRef.current?.click();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <FileAudio className="h-4 w-4 text-[#8B95A7]" />
                    Import Audio Track…
                  </button>
                  {onOpenGoogleDrivePicker && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenGoogleDrivePicker();
                        setMenuOpen(null);
                      }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                    >
                      <HardDrive className="h-4 w-4 text-emerald-400" />
                      Import from Google Drive…
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onOpenStemSeparator();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <Scissors className="h-4 w-4 text-emerald-400" />
                    Separate Stems…
                  </button>
                  <div className="my-1 border-t border-[#252C3B]" />
                  <button
                    type="button"
                    onClick={() => {
                      onExportWav();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <Download className="h-4 w-4 text-emerald-400" />
                    Bounce Mix (.wav)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExportMidi();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <FileMusic className="h-4 w-4 text-sky-400" />
                    Export MIDI (.mid)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveProjectFile();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <Save className="h-4 w-4 text-amber-400" />
                    Export .aceproj
                  </button>
                  <div className="my-1 border-t border-[#252C3B]" />
                  <button
                    type="button"
                    onClick={() => {
                      onChangeView('acemusic');
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <Globe className="h-4 w-4 text-emerald-400" />
                    Open acemusic.ai
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSettings();
                      setMenuOpen(null);
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                  >
                    <Settings className="h-4 w-4 text-[#8B95A7]" />
                    Settings
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors ${
              activeView === 'settings'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-[#C5CCD8] hover:bg-[#171C26] hover:text-white'
            }`}
          >
            <Settings className="h-[19px] w-[19px]" />
          </button>
        )}
      </div>

      {/* DESKTOP CONTEXTUAL HEADER (>=1024px) */}
      <div className="hidden lg:flex w-full items-center justify-between gap-3 min-w-0">
        {/* Left: Current route / project name */}
        <div className="flex items-center gap-2.5 min-w-0">
          {isStudio ? (
            <>
              <span className="text-xs font-medium text-[#8B95A7] shrink-0">Studio</span>
              <span className="text-[#323B4E]" aria-hidden="true">/</span>
              {editingName ? (
                <input
                  autoFocus
                  type="text"
                  defaultValue={project.name}
                  onBlur={(e) => {
                    onProjectNameChange(e.target.value.trim() || 'Untitled Project');
                    setEditingName(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onProjectNameChange((e.target as HTMLInputElement).value.trim() || 'Untitled Project');
                      setEditingName(false);
                    } else if (e.key === 'Escape') {
                      setEditingName(false);
                    }
                  }}
                  className="w-44 rounded border border-emerald-500/60 bg-[#171C26] px-2 py-0.5 text-xs text-[#E6E9EF] outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  title="Click to rename project"
                  className="max-w-[180px] truncate rounded px-1.5 py-1 text-xs font-semibold text-[#E6E9EF] hover:bg-[#171C26] transition-colors whitespace-nowrap"
                >
                  {project.name}
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen(menuOpen === 'file' ? null : 'file')}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#9AA4B6] hover:bg-[#171C26] hover:text-[#E6E9EF] transition-colors whitespace-nowrap"
                >
                  File
                  <ChevronDown className="h-3 w-3" />
                </button>
                {menuOpen === 'file' && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
                    <div className="absolute left-0 top-full z-50 mt-1.5 w-52 rounded-lg border border-[#2C3546] bg-[#141923] p-1 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          onNewProject();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <Plus className="h-3.5 w-3.5 text-emerald-400" />
                        New Project…
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSaveProjectFile();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <Save className="h-3.5 w-3.5 text-[#8B95A7]" />
                        Export Project (.aceproj)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          projectInputRef.current?.click();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-[#8B95A7]" />
                        Open .aceproj…
                      </button>
                      {onOpenGoogleDrivePicker && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenGoogleDrivePicker();
                            setMenuOpen(null);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                        >
                          <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                          Import from Google Drive…
                        </button>
                      )}
                      <div className="my-1 border-t border-[#252C3B]" />
                      <button
                        type="button"
                        onClick={() => {
                          midiInputRef.current?.click();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#8B95A7]" />
                        Import MIDI (.mid)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioInputRef.current?.click();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <FileAudio className="h-3.5 w-3.5 text-[#8B95A7]" />
                        Import Audio Track…
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenStemSeparator();
                          setMenuOpen(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs text-[#D5DAE3] hover:bg-[#1E2534]"
                      >
                        <Scissors className="h-3.5 w-3.5 text-emerald-400" />
                        Separate Stems…
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF] whitespace-nowrap">
                {VIEW_LABELS[activeView]}
              </h1>
              <span className="text-[#323B4E]" aria-hidden="true">·</span>
              <span className="text-xs text-[#8B95A7] truncate">
                Active: {project.name}
              </span>
            </div>
          )}
        </div>

        {/* Center: Transport (Studio only — keeps other views airy) */}
        {isStudio && (
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 rounded-lg border border-[#252C3B] bg-[#131720] p-0.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="rounded p-1.5 text-[#9AA4B6] hover:bg-[#1E2431] hover:text-white disabled:opacity-30"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="rounded p-1.5 text-[#9AA4B6] hover:bg-[#1E2431] hover:text-white disabled:opacity-30"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-0.5 rounded-lg border border-[#252C3B] bg-[#131720] p-0.5">
              <button
                type="button"
                onClick={onReturnToStart}
                title="Return to start (Home)"
                aria-label="Return to start"
                className="rounded p-1.5 text-[#9AA4B6] hover:bg-[#1E2431] hover:text-white"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onStop}
                title="Stop"
                aria-label="Stop"
                className="rounded p-1.5 text-[#9AA4B6] hover:bg-[#1E2431] hover:text-white"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onPlayPause}
                title="Play / Pause (Space)"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors ${
                  isPlaying
                    ? 'bg-emerald-500 text-[#07110D] hover:bg-emerald-400'
                    : 'bg-emerald-600/90 text-white hover:bg-emerald-500'
                }`}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onToggleLoop}
                title="Toggle Loop"
                aria-label="Toggle Loop"
                className={`rounded p-1.5 ${
                  project.loopEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'text-[#8B95A7] hover:bg-[#1E2431] hover:text-white'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMetronome}
                title="Toggle Metronome"
                aria-label="Toggle Metronome"
                className={`rounded p-1.5 ${
                  metronomeEnabled ? 'bg-amber-500/20 text-amber-300' : 'text-[#8B95A7] hover:bg-[#1E2431] hover:text-white'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="hidden xl:flex items-center gap-2.5 rounded-lg border border-[#252C3B] bg-[#131720] px-2.5 py-1">
              <span className="font-mono text-xs font-medium text-[#E6E9EF] tabular-nums">
                {formatBarBeat(currentBeat, project.timeSignature[0])}
              </span>
              <div className="h-3.5 w-px bg-[#252C3B]" />
              <label className="flex items-center gap-1 text-[11px] text-[#8B95A7]">
                <span>BPM</span>
                <input
                  type="number"
                  min={40}
                  max={220}
                  value={project.bpm}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isNaN(v)) onBpmChange(Math.min(220, Math.max(40, v)));
                  }}
                  className="w-11 rounded bg-[#0B0D11] px-1 py-0.5 text-center font-mono text-xs text-[#E6E9EF] outline-none focus:ring-1 focus:ring-emerald-500 tabular-nums"
                />
              </label>
              <div className="h-3.5 w-px bg-[#252C3B]" />
              <select
                aria-label="Key signature"
                value={project.keySignature}
                onChange={(e) => onKeyChange(e.target.value)}
                className="rounded bg-[#0B0D11] px-1 py-0.5 text-xs text-[#D5DAE3] outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {KEY_SIGNATURES.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Right: Contextual Desktop Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {isStudio && (
            <>
              <button
                type="button"
                onClick={onOpenStemSeparator}
                title="Separate vocals and accompaniment"
                className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#151A24] px-2.5 py-1.5 text-xs font-medium text-[#D5DAE3] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
              >
                <Scissors className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden xl:inline">Stems</span>
              </button>
              <button
                type="button"
                onClick={onOpenAceMusic}
                title={aceMusicConnected ? 'ACE Music connected' : 'Connect ACE Music account'}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  aceMusicConnected
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#2C3546] bg-[#151A24] text-[#D5DAE3] hover:border-[#3E4A61]'
                }`}
              >
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden xl:inline">{aceMusicConnected ? 'ACE Music' : 'Connect ACE'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenLinuxModal}
                title="Linux Desktop & MIDI hardware setup"
                className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#151A24] px-2.5 py-1.5 text-xs font-medium text-[#D5DAE3] hover:border-[#3E4A61] transition-colors whitespace-nowrap"
              >
                <Monitor className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden 2xl:inline">Desktop</span>
              </button>
            </>
          )}

          {!isStudio && (
            <button
              type="button"
              onClick={onOpenSettings}
              title={byokConnectedCount > 0 ? `${byokConnectedCount} provider key(s) connected` : 'Settings'}
              className="flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#151A24] px-2.5 py-1.5 text-xs font-medium text-[#D5DAE3] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
            >
              <Settings className="h-3.5 w-3.5 text-[#9AA4B6]" />
              <span>Settings</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(menuOpen === 'export' ? null : 'export')}
              disabled={isExportingWav}
              className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isExportingWav ? 'Rendering…' : 'Export'}</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            {menuOpen === 'export' && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
                <div className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-lg border border-[#2C3546] bg-[#141923] p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      onExportWav();
                      setMenuOpen(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                  >
                    <FileAudio className="h-3.5 w-3.5 text-emerald-400" />
                    <div>
                      <div className="font-medium">Bounce Mix (.wav)</div>
                      <div className="text-[10px] text-[#8B95A7]">16-bit 44.1 kHz stereo PCM</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onExportMidi();
                      setMenuOpen(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                  >
                    <FileMusic className="h-3.5 w-3.5 text-sky-400" />
                    <div>
                      <div className="font-medium">Export MIDI (.mid)</div>
                      <div className="text-[10px] text-[#8B95A7]">Notes &amp; lyrics for Ardour / Bitwig</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveProjectFile();
                      setMenuOpen(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-[#E6E9EF] hover:bg-[#1E2534]"
                  >
                    <FileJson className="h-3.5 w-3.5 text-amber-400" />
                    <div>
                      <div className="font-medium">Export Session (.aceproj)</div>
                      <div className="text-[10px] text-[#8B95A7]">Single-project JSON file</div>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
