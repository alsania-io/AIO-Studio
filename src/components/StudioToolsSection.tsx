import React from 'react';
import {
  Download,
  Monitor,
  PenLine,
  Scissors,
  Sparkles,
  Upload,
} from 'lucide-react';

export interface StudioToolsSectionProps {
  onOpenWrite: () => void;
  onOpenComposeInStudio: () => void;
  onOpenStemSplitter: () => void;
  onTriggerImportFile: () => void;
  onOpenExport: () => void;
  onOpenLinuxSetup: () => void;
}

interface ToolItem {
  id: string;
  name: string;
  purpose: string;
  actionLabel: string;
  icon: React.FC<{ className?: string }>;
  onClick: () => void;
}

export const StudioToolsSection: React.FC<StudioToolsSectionProps> = ({
  onOpenWrite,
  onOpenComposeInStudio,
  onOpenStemSplitter,
  onTriggerImportFile,
  onOpenExport,
  onOpenLinuxSetup,
}) => {
  const groups: Array<{ title: string; items: ToolItem[] }> = [
    {
      title: 'Write & Perfect',
      items: [
        {
          id: 'lyric-lab',
          name: 'Lyric Lab & Sync',
          purpose: 'Draft lyrics, check meter and rhymes, generate hooks, and sync onto vocal clips.',
          actionLabel: 'Open Write',
          icon: PenLine,
          onClick: onOpenWrite,
        },
        {
          id: 'ai-compose',
          name: 'AI Melody Compose',
          purpose: 'Sketch a chord progression and vocal melody straight onto the active clip.',
          actionLabel: 'Open in Studio',
          icon: Sparkles,
          onClick: onOpenComposeInStudio,
        },
      ],
    },
    {
      title: 'Audio & Stems',
      items: [
        {
          id: 'stem-splitter',
          name: 'Separate Vocals & Backing',
          purpose: 'Split any imported audio track into isolated vocal and accompaniment stems.',
          actionLabel: 'Open Splitter',
          icon: Scissors,
          onClick: onOpenStemSplitter,
        },
        {
          id: 'import-file',
          name: 'Import Audio or MIDI',
          purpose: 'Bring .wav, .mp3, .flac, .mid, or .aceproj files into a session.',
          actionLabel: 'Import File',
          icon: Upload,
          onClick: onTriggerImportFile,
        },
      ],
    },
    {
      title: 'Connect & Export',
      items: [
        {
          id: 'export-mix',
          name: 'Export Mix or MIDI',
          purpose: 'Bounce a 16-bit stereo WAV mixdown, multi-track MIDI, or .aceproj backup.',
          actionLabel: 'Open Export',
          icon: Download,
          onClick: onOpenExport,
        },
        {
          id: 'linux-midi',
          name: 'Linux & MIDI Hardware',
          purpose: 'Configure PipeWire/ALSA MIDI controllers and download the desktop launcher.',
          actionLabel: 'Open Setup',
          icon: Monitor,
          onClick: onOpenLinuxSetup,
        },
      ],
    },
  ];

  return (
    <section aria-labelledby="studio-tools-heading" className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="studio-tools-heading" className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF]">
          Studio Tools
        </h2>
        <span className="text-xs text-[#8B95A7]">Grouped by job</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {groups.map((group) => (
          <div
            key={group.title}
            className="rounded-xl border border-[#252C3B] bg-[#11151C] p-4 space-y-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8B95A7]">
              {group.title}
            </h3>
            <div className="divide-y divide-[#1E2534]">
              {group.items.map((tool) => {
                const Icon = tool.icon;
                return (
                  <div
                    key={tool.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#E6E9EF]">{tool.name}</div>
                        <p className="text-xs text-[#8B95A7] leading-relaxed">{tool.purpose}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={tool.onClick}
                      className="min-h-[44px] lg:min-h-[34px] shrink-0 rounded-md border border-[#2C3546] bg-[#171D28] px-3 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/60 hover:text-white transition-colors whitespace-nowrap"
                    >
                      {tool.actionLabel}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
