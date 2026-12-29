import React from 'react';
import { Search, X } from 'lucide-react';
import {
  ALL_MODALITIES,
  ModalitySummary,
  ModelModalityDirection,
  ModelModalityFilter,
  formatModalityLabel,
} from '../utils/modelModalities';

interface ModelFilterBarProps {
  query: string;
  onQueryChange: (next: string) => void;
  modality: ModelModalityFilter;
  onModalityChange: (next: ModelModalityFilter) => void;
  direction?: ModelModalityDirection;
  onDirectionChange?: (next: ModelModalityDirection) => void;
  totalCount: number;
  filteredCount: number;
  summary?: ModalitySummary;
  placeholder?: string;
  ariaLabel?: string;
  compact?: boolean;
  onReset?: () => void;
  hasActiveFilters?: boolean;
  extraFilters?: React.ReactNode;
}

const DIRECTION_OPTIONS: { id: ModelModalityDirection; label: string }[] = [
  { id: 'any', label: 'In or Out' },
  { id: 'input', label: 'Input' },
  { id: 'output', label: 'Output' },
];

export const ModelFilterBar: React.FC<ModelFilterBarProps> = ({
  query,
  onQueryChange,
  modality,
  onModalityChange,
  direction = 'any',
  onDirectionChange,
  totalCount,
  filteredCount,
  summary,
  placeholder = 'Filter by name, ID, or format (e.g. text->image, out:audio)…',
  ariaLabel = 'Filter models',
  compact = false,
  onReset,
  hasActiveFilters,
  extraFilters,
}) => {
  const showDirection = modality !== 'all' && Boolean(onDirectionChange);
  const filtersDirty =
    hasActiveFilters ?? (Boolean(query.trim()) || modality !== 'all' || direction !== 'any');

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {/* Search row + live tabular match count */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[170px] flex-1">
          <Search
            className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6F7C92] ${
              compact ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className={`w-full rounded-md border border-[#252E3E] bg-[#0B0D11] pl-8 pr-8 text-xs text-[#E6E9EF] placeholder:text-[#667289] outline-none focus:border-emerald-500/60 ${
              compact ? 'min-h-[36px] py-1.5' : 'min-h-[38px] py-2'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Clear model filter text"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#7F8B9F] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px] text-[#8B95A7] tabular-nums">
          <span>
            {filteredCount === totalCount
              ? `${totalCount} model${totalCount === 1 ? '' : 's'}`
              : `${filteredCount} of ${totalCount}`}
          </span>
          {filtersDirty && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="font-sans text-[11px] font-medium text-emerald-400 hover:text-emerald-300 hover:underline whitespace-nowrap"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Format / Modality segmented filter strip (+ optional direction & extra controls) */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Filter by input or output format"
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            onClick={() => {
              onModalityChange('all');
              onDirectionChange?.('any');
            }}
            aria-pressed={modality === 'all'}
            className={`rounded-md border px-2.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
              compact ? 'min-h-[30px] text-[11px]' : 'min-h-[34px] text-[11px]'
            } ${
              modality === 'all'
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                : 'border-[#252C3B] bg-[#0B0D11] text-[#8B95A7] hover:border-[#344057] hover:text-[#E6E9EF]'
            }`}
          >
            All
            {summary ? ` · ${summary.total}` : ''}
          </button>

          {ALL_MODALITIES.map((mod) => {
            const count = summary ? summary.counts[mod] : undefined;
            const active = modality === mod;
            const empty = count === 0 && !active;
            return (
              <button
                key={mod}
                type="button"
                onClick={() => {
                  if (active) {
                    onModalityChange('all');
                    onDirectionChange?.('any');
                  } else {
                    onModalityChange(mod);
                  }
                }}
                aria-pressed={active}
                className={`rounded-md border px-2.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  compact ? 'min-h-[30px] text-[11px]' : 'min-h-[34px] text-[11px]'
                } ${
                  active
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                    : empty
                      ? 'border-[#1E2432] bg-[#0B0D11]/60 text-[#566176] hover:text-[#8B95A7]'
                      : 'border-[#252C3B] bg-[#0B0D11] text-[#9AA4B6] hover:border-[#344057] hover:text-[#E6E9EF]'
                }`}
              >
                {formatModalityLabel(mod)}
                {typeof count === 'number' ? (
                  <span className="ml-1 font-mono text-[10px] opacity-75 tabular-nums">
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {showDirection && onDirectionChange && (
          <div
            role="group"
            aria-label="Format direction"
            className="flex items-center gap-1 border-l border-[#252C3B] pl-2"
          >
            {DIRECTION_OPTIONS.map((opt) => {
              const active = direction === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onDirectionChange(opt.id)}
                  aria-pressed={active}
                  className={`rounded-md border px-2 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    compact ? 'min-h-[30px] text-[10px]' : 'min-h-[34px] text-[11px]'
                  } ${
                    active
                      ? 'border-emerald-500/50 bg-[#182622] text-emerald-300'
                      : 'border-[#252C3B] bg-[#0B0D11] text-[#7F8B9F] hover:text-[#D5DAE3]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {extraFilters}
      </div>
    </div>
  );
};
