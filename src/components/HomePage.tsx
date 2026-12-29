import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  HardDrive,
  Loader2,
  Pin,
  Settings,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { LibraryMeta, ProjectEnvelope, formatRelativeTime } from '../types/library';
import { CreateSongInput } from '../utils/projectFactory';
import { KEY_SIGNATURES } from '../utils/music';
import { StudioToolsSection, StudioToolsSectionProps } from './StudioToolsSection';

interface HomePageProps {
  projects: ProjectEnvelope[];
  activeProjectId: string;
  meta: LibraryMeta;
  defaultBpm: number;
  defaultKey: string;
  hasConfiguredTextModel: boolean;
  onCreateSong: (input: CreateSongInput) => Promise<void>;
  onOpenProject: (id: string, target: 'studio' | 'write') => void;
  onViewAllProjects: () => void;
  onOpenModelSettings: () => void;
  onDismissMigrationNotice: () => void;
  onReviewMissingAudio: () => void;
  onOpenGoogleDrivePicker?: () => void;
  toolsProps: StudioToolsSectionProps;
}

const STARTER_MOODS = ['dream pop', 'lo-fi', 'synthwave', 'indie', 'ballad', 'hip-hop'];

export const HomePage: React.FC<HomePageProps> = ({
  projects,
  activeProjectId,
  meta,
  defaultBpm,
  defaultKey,
  hasConfiguredTextModel,
  onCreateSong,
  onOpenProject,
  onViewAllProjects,
  onOpenModelSettings,
  onDismissMigrationNotice,
  onReviewMissingAudio,
  onOpenGoogleDrivePicker,
  toolsProps,
}) => {
  const [composerMode, setComposerMode] = useState<'simple' | 'custom'>('simple');
  const [prompt, setPrompt] = useState('');
  const [title, setTitle] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [style, setStyle] = useState('');
  const [bpm, setBpm] = useState(defaultBpm);
  const [keySignature, setKeySignature] = useState(defaultKey);
  const [moodTag, setMoodTag] = useState('');
  const [instrumental, setInstrumental] = useState(false);
  const [creating, setCreating] = useState(false);

  const recentProjects = useMemo(() => {
    return [...projects]
      .filter((p) => p.status !== 'archived')
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.openedAt || b.updatedAt) - Date.parse(a.openedAt || a.updatedAt);
      })
      .slice(0, 5);
  }, [projects]);

  const totalMissingAudio = useMemo(
    () => projects.reduce((sum, p) => sum + (p.preview?.missingAudioCount || 0), 0),
    [projects]
  );

  const showMigrationBanner =
    meta.migratedLegacyProjectV1 &&
    meta.migratedProjectCount > 0 &&
    !meta.legacyAudioNoticeDismissed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateSong({
        mode: composerMode === 'custom' ? 'idea-custom' : 'idea-simple',
        title: title.trim() || undefined,
        prompt: prompt.trim(),
        lyrics: composerMode === 'custom' ? lyrics : undefined,
        style: composerMode === 'custom' ? style : undefined,
        bpm: composerMode === 'custom' ? bpm : undefined,
        keySignature: composerMode === 'custom' ? keySignature : undefined,
        moodTag: moodTag || undefined,
        instrumental,
        defaultBpm,
        defaultKey,
      });
      setPrompt('');
      setTitle('');
      setLyrics('');
      setStyle('');
      setMoodTag('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-y-auto bg-[#0B0D11] text-[#E6E9EF] pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-10">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 sm:py-10 space-y-9">
        {/* Lock 3: Honest Migration Notice (if not yet dismissed) */}
        {showMigrationBanner && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/8 p-3.5 text-xs text-[#E8D8B0]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Upload className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-medium text-amber-200">
                  Migrated {meta.migratedProjectCount} project{meta.migratedProjectCount === 1 ? '' : 's'} — legacy storage had no audio files.
                </p>
                <p className="text-[#D4C49B]">
                  {totalMissingAudio > 0
                    ? `${totalMissingAudio} audio clip(s) need re-import to restore playback.`
                    : 'New imported audio is now saved durably in browser IndexedDB.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {totalMissingAudio > 0 && (
                <button
                  type="button"
                  onClick={onReviewMissingAudio}
                  className="min-h-[36px] rounded-md border border-amber-400/50 bg-amber-500/15 px-3 font-medium text-amber-100 hover:bg-amber-500/25"
                >
                  Review &amp; Re-import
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

        {/* Suno-Inspired Idea-to-Song Front Door */}
        <section aria-labelledby="home-composer-heading" className="mx-auto w-full max-w-3xl space-y-5">
          <div className="space-y-2 text-center">
            <h1
              id="home-composer-heading"
              className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[#E6E9EF]"
            >
              Turn any idea into a song
            </h1>
            <p className="text-sm text-[#8B95A7] max-w-xl mx-auto">
              Start with one sentence, a mood, or custom lyrics — AIO Studio sets up your session ready for Write and Studio.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#252C3B] bg-[#11151C] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            {/* Simple | Custom Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[#252C3B] bg-[#0B0D11] p-0.5">
                {(['simple', 'custom'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setComposerMode(m)}
                    className={`min-h-[36px] rounded-md px-4 text-xs font-medium capitalize transition-colors ${
                      composerMode === m ? 'bg-[#1D2534] text-emerald-300' : 'text-[#8B95A7] hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={instrumental}
                  onChange={(e) => setInstrumental(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                Instrumental
              </label>
            </div>

            {composerMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-1 space-y-1 text-xs">
                  <span className="text-[#9AA4B6]">Title</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Song title (optional)"
                    className="min-h-[42px] w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B6]">BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={220}
                    value={bpm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v)) setBpm(Math.min(220, Math.max(40, Math.round(v))));
                    }}
                    className="min-h-[42px] w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] px-3 font-mono text-xs text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B6]">Key</span>
                  <select
                    value={keySignature}
                    onChange={(e) => setKeySignature(e.target.value)}
                    className="min-h-[42px] w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] px-3 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  >
                    {KEY_SIGNATURES.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <textarea
              rows={composerMode === 'custom' ? 2 : 3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A midnight synthwave drive through rain-lit streets about starting over…"
              aria-label="Song idea prompt"
              className="w-full rounded-xl border border-[#252C3B] bg-[#0B0D11] p-3.5 text-sm text-[#E6E9EF] placeholder:text-[#5E6A80] outline-none focus:border-emerald-500 resize-none"
            />

            {composerMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA4B6]">Style Prompt</span>
                  <textarea
                    rows={3}
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    placeholder="dream pop, shimmering pads, intimate vocal, analog bass…"
                    className="w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] p-2.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                </label>
                {!instrumental && (
                  <label className="space-y-1 text-xs">
                    <span className="text-[#9AA4B6]">Lyrics (kept verbatim)</span>
                    <textarea
                      rows={3}
                      value={lyrics}
                      onChange={(e) => setLyrics(e.target.value)}
                      placeholder="[Verse 1]&#10;Your custom lyrics…"
                      className="w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] p-2.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                    />
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {STARTER_MOODS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setMoodTag((prev) => (prev === tag ? '' : tag))}
                    className={`min-h-[34px] rounded-md border px-2.5 text-xs transition-colors ${
                      moodTag === tag
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-[#252C3B] bg-[#0B0D11] text-[#8B95A7] hover:text-[#E6E9EF]'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={creating}
                data-testid="home-create-song-btn"
                className="flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {creating ? 'Creating…' : 'Create Song'}
              </button>
            </div>

            {!hasConfiguredTextModel && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2534] pt-3 text-xs text-[#8B95A7]">
                <span>
                  No AI model connected — Create Song builds an editable starter session offline right away.
                </span>
                <button
                  type="button"
                  onClick={onOpenModelSettings}
                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 whitespace-nowrap"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Connect Model
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Recent Projects Strip */}
        <section aria-labelledby="recent-projects-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="recent-projects-heading" className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF]">
              Recent Projects
            </h2>
            <div className="flex items-center gap-3">
              {onOpenGoogleDrivePicker && (
                <button
                  type="button"
                  onClick={onOpenGoogleDrivePicker}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#252C3B] bg-[#11151C] px-2.5 text-xs font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white transition-colors"
                >
                  <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                  Drive
                </button>
              )}
              <button
                type="button"
                onClick={onViewAllProjects}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
              >
                View all projects
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#1E2534] rounded-xl border border-[#252C3B] bg-[#11151C]">
            {recentProjects.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#8B95A7]">
                No sessions yet — use the prompt box above to create your first song.
              </div>
            ) : (
              recentProjects.map((env) => {
                const isActive = env.id === activeProjectId;
                const missing = env.preview?.missingAudioCount || 0;
                return (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => onOpenProject(env.id, 'studio')}
                    className={`flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      isActive ? 'bg-emerald-500/8' : 'hover:bg-[#161C28]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        {env.pinned && <Pin className="h-3 w-3 shrink-0 text-emerald-400" />}
                        <span className="truncate text-sm font-medium text-[#E6E9EF]">
                          {env.project.name}
                        </span>
                        {isActive && (
                          <span className="font-mono text-[10px] text-emerald-400 shrink-0">Open</span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-[#8B95A7] tabular-nums truncate">
                        {env.project.bpm} BPM · {env.project.keySignature} · {env.preview.trackCount} trk · {formatRelativeTime(env.updatedAt)}
                        {missing > 0 ? ' · media missing — re-import' : ''}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs text-[#9AA4B6]">Open</span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Shared Job-Grouped Studio Tools */}
        <StudioToolsSection {...toolsProps} />
      </div>
    </div>
  );
};
