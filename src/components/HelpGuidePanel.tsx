import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Keyboard,
  PlayCircle,
  Search,
  X,
} from 'lucide-react';
import {
  GUIDE_CATEGORY_LABELS,
  GUIDE_TOPICS,
  GuideActionLink,
  GuideCategory,
  KEYBOARD_SHORTCUTS,
  searchGuideTopics,
} from '../data/projectGuide';
import { StudioPreferences } from '../types/library';

export interface HelpGuidePanelProps {
  globalSearchQuery?: string;
  prefs: StudioPreferences;
  onUpdatePrefs: (patch: Partial<StudioPreferences>) => void;
  onReplayTutorial: () => void;
  onNavigate: (target: GuideActionLink['target']) => void;
}

const CATEGORY_ORDER: Array<'all' | GuideCategory> = [
  'all',
  'workflow',
  'studio',
  'ai-skills',
  'security-data',
  'desktop-mobile',
  'shortcuts',
];

export const HelpGuidePanel: React.FC<HelpGuidePanelProps> = ({
  globalSearchQuery = '',
  prefs,
  onUpdatePrefs,
  onReplayTutorial,
  onNavigate,
}) => {
  const [localQuery, setLocalQuery] = useState('');
  const [category, setCategory] = useState<'all' | GuideCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(GUIDE_TOPICS[0]?.id || null);

  const effectiveQuery = localQuery.trim() ? localQuery : globalSearchQuery;

  const filteredTopics = useMemo(
    () => searchGuideTopics(GUIDE_TOPICS, effectiveQuery, category),
    [effectiveQuery, category]
  );

  const showShortcutsTable =
    category === 'all' || category === 'shortcuts' || effectiveQuery.toLowerCase().includes('shortcut');

  const handleClearFilters = () => {
    setLocalQuery('');
    setCategory('all');
  };

  return (
    <div className="space-y-6" data-testid="help-guide-panel">
      {/* Intro Tutorial Controls */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#252C3B] bg-[#121620] p-5">
        <div className="space-y-1">
          <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">
            Project Help &amp; Quick Start Tutorial
          </h2>
          <p className="text-xs text-[#8B95A7] leading-relaxed">
            Look up any feature, workflow, keyboard shortcut, or setup option in AIO Studio, or replay the introductory walkthrough anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={!prefs.tutorialDismissed}
              onChange={(e) => onUpdatePrefs({ tutorialDismissed: !e.target.checked })}
              className="h-4 w-4 accent-emerald-500"
            />
            <span>Show tutorial on startup</span>
          </label>

          <button
            type="button"
            onClick={onReplayTutorial}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
          >
            <PlayCircle className="h-4 w-4" />
            Replay Tutorial
          </button>
        </div>
      </section>

      {/* Search & Category Filter */}
      <section className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F7C92]" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Search anything about AIO Studio (e.g. melisma, ollama, secret store, electron, midi, backup)…"
            aria-label="Search project help guide"
            className="min-h-[44px] w-full rounded-lg border border-[#252C3B] bg-[#121620] pl-10 pr-10 text-sm text-[#E6E9EF] outline-none focus:border-emerald-500"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => setLocalQuery('')}
              aria-label="Clear help search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B95A7] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_ORDER.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D2534] text-emerald-300'
                    : 'bg-[#121620] text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                {GUIDE_CATEGORY_LABELS[cat]}
              </button>
            );
          })}
          <span className="ml-auto text-xs text-[#7F8B9F] font-mono tabular-nums">
            {filteredTopics.length} {filteredTopics.length === 1 ? 'topic' : 'topics'}
          </span>
        </div>
      </section>

      {/* Topic Accordion List */}
      {filteredTopics.length === 0 ? (
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] px-6 py-12 text-center space-y-3">
          <p className="text-sm font-medium text-[#E6E9EF]">
            No guide topics match &ldquo;{effectiveQuery.trim()}&rdquo;
          </p>
          <p className="text-xs text-[#8B95A7]">
            Try a simpler keyword like lyrics, backup, midi, ollama, skills, or mobile.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="min-h-[40px] rounded-lg border border-[#2C3546] bg-[#18202E] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
          >
            Reset search
          </button>
        </section>
      ) : (
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] divide-y divide-[#222938]">
          {filteredTopics.map((topic) => {
            const isOpen = expandedId === topic.id || effectiveQuery.trim().length > 0;
            return (
              <div key={topic.id} className="p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === topic.id ? null : topic.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-start justify-between gap-3 text-left"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs text-[#7F8B9F]">
                      {GUIDE_CATEGORY_LABELS[topic.category]}
                    </div>
                    <h3 className="text-sm font-semibold text-[#E6E9EF]">{topic.title}</h3>
                    <p className="text-xs text-[#9AA6BA] leading-relaxed">{topic.summary}</p>
                  </div>
                  <span className="mt-1 shrink-0 text-[#7F8B9F]">
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </span>
                </button>

                {isOpen && (
                  <div className="mt-4 space-y-3 border-t border-[#1E2534] pt-3.5 text-xs text-[#C5CCD8]">
                    <ul className="space-y-2 list-disc pl-4 leading-relaxed">
                      {topic.details.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>

                    {topic.tip && (
                      <p className="rounded-lg bg-[#0E121B] px-3 py-2 text-xs text-[#A9B6CB]">
                        <span className="font-medium text-emerald-300">Tip: </span>
                        {topic.tip}
                      </p>
                    )}

                    {topic.action && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => onNavigate(topic.action!.target)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#18202E] px-3 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
                        >
                          {topic.action.label}
                          <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Keyboard Shortcuts Reference Table */}
      {showShortcutsTable && (
        <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-[#E6E9EF]">Keyboard Shortcuts</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#222938] text-[#8B95A7]">
                  <th className="py-2 pr-4 font-medium">Shortcut</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 font-medium">Where</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2534] text-[#C5CCD8]">
                {KEYBOARD_SHORTCUTS.map((sc) => (
                  <tr key={sc.keys}>
                    <td className="py-2.5 pr-4 whitespace-nowrap font-mono text-[11px] text-emerald-300">
                      {sc.keys}
                    </td>
                    <td className="py-2.5 pr-4">{sc.action}</td>
                    <td className="py-2.5 text-[#8B95A7] whitespace-nowrap">{sc.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
