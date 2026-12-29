import React, { useMemo, useState } from 'react';
import { KeyRound, Sparkles, X } from 'lucide-react';
import { ChordBlock, MidiNote } from '../types/studio';
import {
  ActiveAiModelSelection,
  ByokVaultState,
  SERVER_GEMINI_SELECTION,
  getAvailableModelSelections,
} from '../types/byok';
import { generateId } from '../utils/music';

interface ComposeModalProps {
  open: boolean;
  keySignature: string;
  bpm: number;
  byokSessionId: string | null;
  byokVault: ByokVaultState;
  activeModel: ActiveAiModelSelection;
  onSelectActiveModel: (sel: ActiveAiModelSelection) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onApply: (title: string, notes: MidiNote[], chords: ChordBlock[]) => void;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  open,
  keySignature,
  bpm,
  byokSessionId,
  byokVault,
  activeModel,
  onSelectActiveModel,
  onOpenSettings,
  onClose,
  onApply,
}) => {
  const [prompt, setPrompt] = useState('melancholic synth-pop chorus about city rain and quiet stars');
  const [voiceStyle, setVoiceStyle] = useState('Indie Pop Lead');
  const [bars, setBars] = useState(4);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modelOptions = useMemo(() => getAvailableModelSelections(byokVault), [byokVault]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/compose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(byokSessionId ? { Authorization: `Bearer ${byokSessionId}` } : {}),
        },
        body: JSON.stringify({
          prompt,
          keySignature,
          bpm,
          bars,
          voiceStyle,
          providerId: activeModel.providerId,
          modelId: activeModel.modelId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Composition failed.');
        return;
      }

      const notes: MidiNote[] = (data.notes || []).map((n: Record<string, unknown>) => ({
        id: generateId('ai'),
        pitch: Math.min(84, Math.max(48, Number(n.pitch) || 64)),
        startBeat: Math.max(0, Number(n.startBeat) || 0),
        durationBeats: Math.max(0.25, Number(n.durationBeats) || 0.5),
        lyric: String(n.lyric || 'la'),
        velocity: Math.min(1, Math.max(0.35, Number(n.velocity) || 0.78)),
        vibratoDepth: Math.min(1, Math.max(0, Number(n.vibratoDepth) || 0.25)),
        breathBefore: Boolean(n.breathBefore),
      }));

      const chords: ChordBlock[] = (data.chords || []).map((c: Record<string, unknown>) => ({
        id: generateId('ch'),
        symbol: String(c.symbol || 'Am7'),
        startBeat: Math.max(0, Number(c.startBeat) || 0),
        durationBeats: Math.max(1, Number(c.durationBeats) || 4),
      }));

      onApply(String(data.title || 'AI Phrase'), notes, chords);
      onClose();
    } catch {
      setError('Could not reach the composition server route.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#2C3546] bg-[#121620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#252C3B] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">
              AI Melody & Lyric Composer
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Active AI Model Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#C5CCD8]">AI Model</label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
              >
                <KeyRound className="h-3 w-3" />
                Manage API Keys
              </button>
            </div>
            {modelOptions.length > 0 ? (
              <select
                aria-label="Composition AI model"
                value={`${activeModel.providerId}::${activeModel.modelId}`}
                onChange={(e) => {
                  const found = modelOptions.find(
                    (o) => `${o.providerId}::${o.modelId}` === e.target.value
                  );
                  if (found) onSelectActiveModel(found);
                }}
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              >
                {byokVault.serverGeminiConfigured && (
                  <optgroup label="Built-in Server">
                    <option value={`${SERVER_GEMINI_SELECTION.providerId}::${SERVER_GEMINI_SELECTION.modelId}`}>
                      {SERVER_GEMINI_SELECTION.label}
                    </option>
                  </optgroup>
                )}
                {byokVault.connections.map((conn) => {
                  const meta = byokVault.providers.find((p) => p.id === conn.providerId);
                  return (
                    <optgroup key={conn.providerId} label={meta?.name || conn.providerId}>
                      {conn.models.map((m) => (
                        <option key={`${conn.providerId}::${m.id}`} value={`${conn.providerId}::${m.id}`}>
                          {m.name !== m.id ? `${m.name} (${m.id})` : m.id}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            ) : (
              <div className="rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-[11px] text-[#8B95A7]">
                No model configured. Click <span className="text-emerald-400">Manage API Keys</span> to connect OpenAI, Anthropic, Gemini, OpenRouter, Groq, or another provider.
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#C5CCD8]">
              Mood, lyric theme, or phrasing idea
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              placeholder="Describe the melody vibe, lyrics, and phrasing…"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-[#9AA4B6]">
              <span className="mb-1 block font-medium text-[#C5CCD8]">Vocal Style</span>
              <select
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none"
              >
                <option>Indie Pop Lead</option>
                <option>Neo-Soul Ballad</option>
                <option>Ethereal Choir</option>
                <option>Upbeat Synth Pop</option>
                <option>Acoustic Folk</option>
              </select>
            </label>
            <label className="text-xs text-[#9AA4B6]">
              <span className="mb-1 block font-medium text-[#C5CCD8]">Length</span>
              <select
                value={bars}
                onChange={(e) => setBars(Number(e.target.value))}
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none"
              >
                <option value={2}>2 bars</option>
                <option value={4}>4 bars</option>
                <option value={8}>8 bars</option>
              </select>
            </label>
          </div>

          <div className="text-[11px] text-[#7F8B9F]">
            Generating in <span className="text-[#C5CCD8] font-medium">{keySignature}</span> ·{' '}
            <span className="font-mono text-[#C5CCD8]">{bpm} BPM</span>. Notes and chord symbols replace the active clip.
          </div>

          {error && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#2C3546] px-3.5 py-1.5 text-xs text-[#C5CCD8] hover:bg-[#1E2431]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loading ? 'Composing…' : 'Compose Phrase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
