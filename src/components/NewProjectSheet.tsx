import React, { useRef, useState } from 'react';
import {
  FileMusic,
  Loader2,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CreateSongInput } from '../utils/projectFactory';

interface NewProjectSheetProps {
  open: boolean;
  defaultBpm: number;
  defaultKey: string;
  hasConfiguredTextModel: boolean;
  onClose: () => void;
  onCreate: (input: CreateSongInput) => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
}

const MOOD_TAGS = ['dream pop', 'lo-fi', 'synthwave', 'indie', 'ballad', 'hip-hop'];

export const NewProjectSheet: React.FC<NewProjectSheetProps> = ({
  open,
  defaultBpm,
  defaultKey,
  hasConfiguredTextModel,
  onClose,
  onCreate,
  onImportFile,
}) => {
  const [tab, setTab] = useState<'idea' | 'blank' | 'demo' | 'import'>('blank');
  const [title, setTitle] = useState('');
  const [ideaPrompt, setIdeaPrompt] = useState('');
  const [moodTag, setMoodTag] = useState<string>('');
  const [instrumental, setInstrumental] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleCreate = async (mode: 'idea-simple' | 'blank' | 'demo') => {
    setBusy(true);
    try {
      await onCreate({
        mode,
        title: title.trim() || undefined,
        prompt: mode === 'idea-simple' ? ideaPrompt : undefined,
        moodTag: mode === 'idea-simple' ? moodTag || undefined : undefined,
        instrumental: mode === 'idea-simple' ? instrumental : undefined,
        defaultBpm,
        defaultKey,
      });
      setTitle('');
      setIdeaPrompt('');
      setMoodTag('');
      setInstrumental(false);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-[#2C3546] bg-[#11151C] p-5 shadow-2xl space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="new-project-title" className="font-display text-base font-semibold text-[#E6E9EF]">
            New Project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new project dialog"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[#8B95A7] hover:bg-[#1A202D] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#252C3B] bg-[#0B0D11] p-1">
          {(
            [
              { id: 'blank', label: 'Blank' },
              { id: 'idea', label: 'From Idea' },
              { id: 'demo', label: 'Demo' },
              { id: 'import', label: 'Import' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-[#1D2534] text-[#E6E9EF]' : 'text-[#8B95A7] hover:text-[#E6E9EF]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'blank' && (
          <div className="space-y-4">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#C5CCD8]">Session Name</span>
              <input
                autoFocus
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Untitled Session"
                className="w-full min-h-[44px] rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </label>
            <p className="text-xs text-[#8B95A7] font-mono tabular-nums">
              Defaults: {defaultBpm} BPM · {defaultKey} · Lead Vocal + Warm Keys
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleCreate('blank')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create Blank Session
            </button>
          </div>
        )}

        {tab === 'idea' && (
          <div className="space-y-3">
            <textarea
              rows={3}
              value={ideaPrompt}
              onChange={(e) => setIdeaPrompt(e.target.value)}
              placeholder="Describe your song idea, mood, or story..."
              className="w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] p-3 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {MOOD_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setMoodTag((prev) => (prev === tag ? '' : tag))}
                  className={`min-h-[34px] rounded-md border px-2.5 text-xs transition-colors ${
                    moodTag === tag
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#252C3B] bg-[#0B0D11] text-[#9AA4B6] hover:text-white'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-[#C5CCD8]">
              <input
                type="checkbox"
                checked={instrumental}
                onChange={(e) => setInstrumental(e.target.checked)}
                className="accent-emerald-500"
              />
              Instrumental only (skip vocal guide track)
            </label>
            {!hasConfiguredTextModel && (
              <p className="text-xs text-[#8B95A7]">
                No AI model connected — creates a ready-to-edit starter session directly with your prompt seeded in Write.
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => handleCreate('idea-simple')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Create Song
            </button>
          </div>
        )}

        {tab === 'demo' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-[#252C3B] bg-[#0B0D11] p-3.5">
              <FileMusic className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="space-y-1 text-xs text-[#9AA4B6]">
                <div className="font-medium text-[#E6E9EF]">Starter Multi-Track Demo</div>
                <p>Includes a complete chord progression, lead vocal melody, choir harmony, bass, and keys to test editing and export right away.</p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleCreate('demo')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Load Starter Demo
            </button>
          </div>
        )}

        {tab === 'import' && (
          <div className="space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept=".aceproj,.json,.mid,.midi,audio/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setBusy(true);
                try {
                  await onImportFile(f);
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#323B4E] bg-[#0B0D11] p-4 text-center hover:border-emerald-500/60 transition-colors"
            >
              <Upload className="h-6 w-6 text-emerald-400" />
              <span className="text-sm font-medium text-[#E6E9EF]">Choose .aceproj, .mid, or audio file</span>
              <span className="text-xs text-[#8B95A7]">Audio files are stored durably in browser IndexedDB</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
