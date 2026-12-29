import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  Copy,
  CornerDownLeft,
  Loader2,
  Replace,
  Settings,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  analyzeLyrics,
  exploreWordplayOffline,
  findRhymes,
  formatDurationCompact,
} from '../utils/lyricToolkit';
import { SyncModelEntry } from '../types/studioSync';

export type ToolkitTask = 'hooks' | 'wordplay' | 'rhymes' | 'polish' | 'critique' | 'section';
export type ToolkitTab = 'analyze' | 'rhymes' | 'hooks' | 'wordplay';

interface LyricToolkitPanelProps {
  lyrics: string;
  moodTheme: string;
  bpm: number;
  activeLyricsModel: SyncModelEntry | null;
  canAutoRoute?: boolean;
  busyTask: ToolkitTask | null;
  aiOutput: { task: ToolkitTask; text: string } | null;
  onRunAiTask: (task: ToolkitTask, prompt: string) => void;
  onClearAiOutput: () => void;
  onInsertText: (text: string) => void;
  onReplaceLyrics: (text: string) => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

const RHYME_BADGE_COLORS = [
  'text-emerald-300 border-emerald-500/40 bg-emerald-500/12',
  'text-sky-300 border-sky-500/40 bg-sky-500/12',
  'text-amber-300 border-amber-500/40 bg-amber-500/12',
  'text-violet-300 border-violet-500/40 bg-violet-500/12',
  'text-rose-300 border-rose-500/40 bg-rose-500/12',
  'text-teal-300 border-teal-500/40 bg-teal-500/12',
];

const QUICK_RHYME_SEEDS = ['night', 'rain', 'heart', 'fire', 'dream', 'stay', 'time', 'free'];
const SECTION_OPTIONS = ['Pre-Chorus', 'Chorus', 'Verse 2', 'Bridge', 'Outro'];

export const LyricToolkitPanel: React.FC<LyricToolkitPanelProps> = ({
  lyrics,
  moodTheme,
  bpm,
  activeLyricsModel,
  canAutoRoute = false,
  busyTask,
  aiOutput,
  onRunAiTask,
  onClearAiOutput,
  onInsertText,
  onReplaceLyrics,
  onOpenSettings,
  onNotify,
}) => {
  const [tab, setTab] = useState<ToolkitTab>('analyze');
  const [rhymeInput, setRhymeInput] = useState('night');
  const [wordplayInput, setWordplayInput] = useState('night');
  const [hookDirection, setHookDirection] = useState('');
  const [polishDirection, setPolishDirection] = useState('tighten cadence, cut clichés, sharpen end rhymes');
  const [sectionChoice, setSectionChoice] = useState('Chorus');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const report = useMemo(() => analyzeLyrics(lyrics, bpm), [lyrics, bpm]);
  const rhymeResults = useMemo(() => findRhymes(rhymeInput), [rhymeInput]);
  const wordplayResults = useMemo(() => exploreWordplayOffline(wordplayInput), [wordplayInput]);

  // Pull unique end words straight from the user's draft for instant 1-click rhyme checks
  const draftEndWords = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const sec of report.sections) {
      for (const l of sec.lines) {
        const w = l.endWord.toLowerCase();
        if (w.length >= 2 && !seen.has(w)) {
          seen.add(w);
          out.push(w);
          if (out.length >= 8) return out;
        }
      }
    }
    return out;
  }, [report.sections]);

  const copySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify('Copied to clipboard.');
      window.setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      onNotify('Clipboard blocked in this browser.');
    }
  };

  const renderAiOutputBlock = (expectedTasks: ToolkitTask[]) => {
    if (!aiOutput || !expectedTasks.includes(aiOutput.task)) return null;
    const isReplaceFriendly = aiOutput.task === 'polish';
    return (
      <div className="border-t border-[#222938] pt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-emerald-300 capitalize">
            {aiOutput.task === 'critique' ? 'Songwriting Critique' : `${aiOutput.task} Result`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => copySnippet(`ai-${aiOutput.task}`, aiOutput.text)}
              className="inline-flex items-center gap-1 rounded border border-[#2C3546] bg-[#161C28] px-2 py-1 text-[11px] text-[#D5DAE3] hover:text-white"
            >
              {copiedKey === `ai-${aiOutput.task}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              Copy
            </button>
            {aiOutput.task !== 'critique' && (
              <button
                type="button"
                onClick={() => onInsertText(aiOutput.text)}
                className="inline-flex items-center gap-1 rounded border border-[#2C3546] bg-[#161C28] px-2 py-1 text-[11px] text-emerald-300 hover:border-emerald-500/50"
              >
                <CornerDownLeft className="h-3 w-3" />
                Append
              </button>
            )}
            {isReplaceFriendly && (
              <button
                type="button"
                onClick={() => onReplaceLyrics(aiOutput.text)}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                <Replace className="h-3 w-3" />
                Apply
              </button>
            )}
            <button
              type="button"
              onClick={onClearAiOutput}
              className="text-[11px] text-[#8B95A7] hover:text-white px-1"
            >
              Clear
            </button>
          </div>
        </div>
        <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#252C3B] bg-[#0B0D11] p-3.5 font-mono text-xs leading-relaxed text-[#E6E9EF]">
          {aiOutput.text}
        </pre>
      </div>
    );
  };

  return (
    <aside className="flex flex-col rounded-xl border border-[#252C3B] bg-[#121620] overflow-hidden">
      {/* Toolkit Header + Clean Tab Strip */}
      <div className="border-b border-[#222938] bg-[#10141D] px-4 pt-3 pb-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#C5CCD8]">
            Lyric Toolkit
          </h2>
          {activeLyricsModel ? (
            <span className="truncate max-w-[180px] text-[11px] text-emerald-400 font-mono">
              {activeLyricsModel.name}
            </span>
          ) : canAutoRoute ? (
            <span className="truncate max-w-[180px] text-[11px] text-emerald-400 font-mono">
              Auto-Route (Capability)
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 text-[11px] text-[#8B95A7] hover:text-emerald-400 whitespace-nowrap"
            >
              <Settings className="h-3 w-3" />
              Add AI model
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'analyze', label: 'Analyze', icon: BarChart3 },
              { id: 'rhymes', label: 'Rhymes', icon: BookOpen },
              { id: 'hooks', label: 'Hooks & AI', icon: Sparkles },
              { id: 'wordplay', label: 'Wordplay', icon: Wand2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-1.5 border-b-2 px-1 py-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-emerald-400 text-[#E6E9EF]'
                    : 'border-transparent text-[#8B95A7] hover:text-[#D5DAE3]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Toolkit Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 max-h-[680px]">
        {/* TAB 1: ANALYZE (100% instant offline analysis) */}
        {tab === 'analyze' && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-lg bg-[#0B0D11] border border-[#222938] px-2.5 py-2.5">
                <div className="text-[10px] text-[#8B95A7]">Meter</div>
                <div className="font-mono text-sm font-semibold text-[#E6E9EF] tabular-nums mt-0.5">
                  {report.meterConsistency}%
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0D11] border border-[#222938] px-2.5 py-2.5">
                <div className="text-[10px] text-[#8B95A7]">Rhyme</div>
                <div className="font-mono text-sm font-semibold text-emerald-300 tabular-nums mt-0.5">
                  {report.rhymeDensity}%
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0D11] border border-[#222938] px-2.5 py-2.5">
                <div className="text-[10px] text-[#8B95A7]">Variety</div>
                <div className="font-mono text-sm font-semibold text-[#E6E9EF] tabular-nums mt-0.5">
                  {report.lexicalDiversity}%
                </div>
              </div>
              <div className="rounded-lg bg-[#0B0D11] border border-[#222938] px-2.5 py-2.5">
                <div className="text-[10px] text-[#8B95A7]">Est. Time</div>
                <div className="font-mono text-sm font-semibold text-[#E6E9EF] tabular-nums mt-0.5">
                  {formatDurationCompact(report.estimatedDurationSec)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8B95A7] font-mono tabular-nums border-b border-[#222938] pb-3">
              <span>{report.totalLines} lines · {report.totalWords} words · {report.totalSyllables} syl</span>
              <span>Target {report.targetSyllablesRange[0]}–{report.targetSyllablesRange[1]} syl/line @ {bpm} BPM</span>
            </div>

            {/* Coach Tips */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#E6E9EF]">Craft Notes</div>
              <ul className="space-y-1.5 text-xs text-[#A8B3C5] leading-relaxed">
                {report.tips.map((tip, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-emerald-400 shrink-0">•</span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Hook detection */}
            {report.hookLine && (
              <div className="border-t border-[#222938] pt-3 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E6E9EF]">Detected Hook</span>
                  <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                    ×{report.hookRepeats} repeats
                  </span>
                </div>
                <p className="text-xs text-[#C5CCD8] italic">“{report.hookLine}”</p>
              </div>
            )}

            {/* Cliché alerts */}
            {report.clicheHits.length > 0 && (
              <div className="border-t border-[#222938] pt-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Clichés Flagged ({report.clicheHits.length})
                </div>
                <div className="space-y-2">
                  {report.clicheHits.map((c) => (
                    <div key={c.phrase} className="text-xs">
                      <span className="font-medium text-[#E6E9EF]">“{c.phrase}”</span>
                      <span className="text-[#8B95A7]"> — {c.suggestion}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Section-by-Section Line Meter & Rhyme Scheme */}
            {report.sections.length > 0 && (
              <div className="border-t border-[#222938] pt-3 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#E6E9EF]">Line-by-Line Meter &amp; Rhyme Scheme</span>
                  <span className="text-[10px] text-[#8B95A7]">Click end word for rhymes</span>
                </div>
                {report.sections.map((sec, si) => (
                  <div key={`${sec.name}-${si}`} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#D5DAE3]">[{sec.name}]</span>
                      <div className="flex items-center gap-2 font-mono text-[#8B95A7] tabular-nums">
                        <span className="text-emerald-400">{sec.rhymeScheme || '—'}</span>
                        <span>avg {sec.avgSyllables} syl</span>
                        <span>{sec.meterConsistency}% even</span>
                      </div>
                    </div>
                    <div className="divide-y divide-[#1E2534]">
                      {sec.lines.map((line) => (
                        <div key={line.lineNumber} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border font-mono text-[10px] font-semibold ${
                                line.rhymeLetter === '·'
                                  ? 'border-[#252C3B] text-[#6E7A8F]'
                                  : RHYME_BADGE_COLORS[line.rhymeColorIndex]
                              }`}
                            >
                              {line.rhymeLetter}
                            </span>
                            <span className="truncate text-[#C5CCD8]" title={line.text}>
                              {line.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] tabular-nums">
                            {line.internalRhymes.length > 0 && (
                              <span className="text-violet-300" title={`Internal rhyme: ${line.internalRhymes.map((p) => p.join('/')).join(', ')}`}>
                                IR
                              </span>
                            )}
                            <span
                              className={
                                line.pacing === 'dense'
                                  ? 'text-amber-300'
                                  : line.pacing === 'sparse'
                                    ? 'text-sky-300'
                                    : 'text-[#8B95A7]'
                              }
                            >
                              {line.syllables}
                            </span>
                            {line.endWord && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRhymeInput(line.endWord);
                                  setTab('rhymes');
                                }}
                                className="text-[#7F8B9F] hover:text-emerald-400 underline decoration-dotted max-w-[74px] truncate"
                                title={`Find rhymes for "${line.endWord}"`}
                              >
                                {line.endWord}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Top Repeated Words */}
            {report.topWords.length > 0 && (
              <div className="border-t border-[#222938] pt-3 space-y-2">
                <div className="text-xs font-semibold text-[#E6E9EF]">Frequent Words</div>
                <div className="flex flex-wrap gap-1.5">
                  {report.topWords.map(({ word, count }) => (
                    <button
                      key={word}
                      type="button"
                      onClick={() => {
                        setWordplayInput(word);
                        setTab('wordplay');
                      }}
                      className="rounded border border-[#252C3B] bg-[#0B0D11] px-2 py-0.5 text-[11px] text-[#C5CCD8] hover:border-emerald-500/50 tabular-nums"
                      title="Explore wordplay & synonyms"
                    >
                      {word} <span className="text-[#7F8B9F] font-mono">×{count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: RHYMES (Instant offline + optional AI contextual rhymes) */}
        {tab === 'rhymes' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={rhymeInput}
                onChange={(e) => setRhymeInput(e.target.value)}
                placeholder="Type a word (e.g. night, rain, heart)…"
                className="flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={busyTask !== null || !rhymeInput.trim()}
                onClick={() => onRunAiTask('rhymes', rhymeInput.trim())}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {busyTask === 'rhymes' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                AI Deep
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(draftEndWords.length > 0 ? draftEndWords : QUICK_RHYME_SEEDS).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setRhymeInput(w)}
                  className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                    rhymeInput.trim().toLowerCase() === w
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#252C3B] bg-[#0B0D11] text-[#9AA6BA] hover:text-white'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            {(
              [
                { title: 'Perfect Rhymes', items: rhymeResults.perfect, accent: 'text-emerald-300' },
                { title: 'Multi-Syllable & Phrases', items: rhymeResults.multisyllable, accent: 'text-sky-300' },
                { title: 'Slant & Assonance', items: rhymeResults.slant, accent: 'text-amber-300' },
              ] as const
            ).map((group) => (
              <div key={group.title} className="border-t border-[#222938] pt-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${group.accent}`}>{group.title}</span>
                  <span className="font-mono text-[10px] text-[#7F8B9F] tabular-nums">{group.items.length}</span>
                </div>
                {group.items.length === 0 ? (
                  <p className="text-[11px] text-[#7F8B9F]">
                    No offline match yet — try another word or click AI Deep for contextual rhymes.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.map((m) => (
                      <button
                        key={m.word}
                        type="button"
                        onClick={() => copySnippet(`r-${m.word}`, m.word)}
                        onDoubleClick={() => onInsertText(m.word)}
                        title="Click to copy · Double-click to append to lyrics"
                        className="inline-flex items-center gap-1 rounded border border-[#252C3B] bg-[#0B0D11] px-2 py-1 text-[11px] text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white"
                      >
                        <span>{m.word}</span>
                        <span className="font-mono text-[9px] text-[#6E7A8F] tabular-nums">{m.syllables}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {renderAiOutputBlock(['rhymes'])}
          </div>
        )}

        {/* TAB 3: HOOKS & POLISH (AI Lyric Doctor) */}
        {tab === 'hooks' && (
          <div className="space-y-4">
            {!activeLyricsModel && !canAutoRoute && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-2">
                <p>Configure a Lyrics model in Settings to run AI hook generation, polishing, critique, and section writing.</p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30"
                >
                  <Settings className="h-3 w-3" />
                  Open Settings → Models &amp; Providers
                </button>
              </div>
            )}

            {/* Hook Generator */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EF]">Hook &amp; Chorus Generator</div>
              <input
                type="text"
                value={hookDirection}
                onChange={(e) => setHookDirection(e.target.value)}
                placeholder={moodTheme || 'Optional hook angle (e.g. anthemic, whispery, ironic)…'}
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={busyTask !== null}
                onClick={() => onRunAiTask('hooks', hookDirection.trim() || moodTheme)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                {busyTask === 'hooks' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Generate 4 Hook Options
              </button>
            </div>

            {/* Polish / Tighten Flow */}
            <div className="border-t border-[#222938] pt-4 space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EF]">Polish &amp; Flow Doctor</div>
              <input
                type="text"
                value={polishDirection}
                onChange={(e) => setPolishDirection(e.target.value)}
                placeholder="Direction: punchier imagery, fewer clichés, tighter meter…"
                className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyTask !== null || !lyrics.trim()}
                  onClick={() => onRunAiTask('polish', polishDirection.trim())}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-2 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-45"
                >
                  {busyTask === 'polish' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5 text-emerald-400" />}
                  Polish Draft
                </button>
                <button
                  type="button"
                  disabled={busyTask !== null || !lyrics.trim()}
                  onClick={() => onRunAiTask('critique', 'Detailed songwriting critique and line upgrades')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-2 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-45"
                >
                  {busyTask === 'critique' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BarChart3 className="h-3.5 w-3.5 text-sky-400" />}
                  Critique
                </button>
              </div>
            </div>

            {/* Write Next Section */}
            <div className="border-t border-[#222938] pt-4 space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EF]">Expand Section</div>
              <div className="flex gap-2">
                <select
                  value={sectionChoice}
                  onChange={(e) => setSectionChoice(e.target.value)}
                  className="flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none"
                >
                  {SECTION_OPTIONS.map((s) => (
                    <option key={s} value={s}>[{s}]</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyTask !== null}
                  onClick={() => onRunAiTask('section', `Write a [${sectionChoice}] matching the song mood and meter`)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 py-2 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-45 whitespace-nowrap"
                >
                  {busyTask === 'section' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-emerald-400" />}
                  Write Section
                </button>
              </div>
            </div>

            {renderAiOutputBlock(['hooks', 'polish', 'critique', 'section'])}
          </div>
        )}

        {/* TAB 4: WORDPLAY LAB (Instant offline imagery/alliteration + AI double entendres) */}
        {tab === 'wordplay' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={wordplayInput}
                onChange={(e) => setWordplayInput(e.target.value)}
                placeholder="Word or concept (night, love, rain, fire, time)…"
                className="flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={busyTask !== null}
                onClick={() => onRunAiTask('wordplay', wordplayInput.trim() || moodTheme)}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {busyTask === 'wordplay' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                AI Flips
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['night', 'love', 'rain', 'heart', 'dream', 'fire', 'time'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setWordplayInput(t)}
                  className={`rounded border px-2 py-0.5 text-[11px] capitalize ${
                    wordplayInput.trim().toLowerCase() === t
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#252C3B] bg-[#0B0D11] text-[#9AA6BA] hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="border-t border-[#222938] pt-3 space-y-2">
              <div className="text-xs font-semibold text-emerald-300">Synonyms &amp; Vivid Upgrades</div>
              <div className="flex flex-wrap gap-1.5">
                {wordplayResults.synonyms.map((syn) => (
                  <button
                    key={syn}
                    type="button"
                    onClick={() => copySnippet(`syn-${syn}`, syn)}
                    onDoubleClick={() => onInsertText(syn)}
                    className="rounded border border-[#252C3B] bg-[#0B0D11] px-2 py-1 text-[11px] text-[#D5DAE3] hover:border-emerald-500/50"
                    title="Click to copy · Double-click to append"
                  >
                    {syn}
                  </button>
                ))}
              </div>
            </div>

            {wordplayResults.alliteration.length > 0 && (
              <div className="border-t border-[#222938] pt-3 space-y-2">
                <div className="text-xs font-semibold text-sky-300">Alliteration Starters</div>
                <div className="flex flex-wrap gap-1.5">
                  {wordplayResults.alliteration.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => copySnippet(`all-${w}`, w)}
                      className="rounded border border-[#252C3B] bg-[#0B0D11] px-2 py-0.5 text-[11px] text-[#C5CCD8] hover:border-sky-500/50"
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-[#222938] pt-3 space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EF]">Concrete Imagery Prompts</div>
              <ul className="space-y-1.5 text-xs text-[#A8B3C5] leading-relaxed">
                {wordplayResults.imageryPrompts.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-emerald-400 shrink-0">→</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-[#222938] pt-3 space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EF]">Wordplay Angles</div>
              <ul className="space-y-1.5 text-xs text-[#A8B3C5] leading-relaxed">
                {wordplayResults.angles.map((a, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-amber-400 shrink-0">•</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>

            {renderAiOutputBlock(['wordplay'])}
          </div>
        )}
      </div>
    </aside>
  );
};
