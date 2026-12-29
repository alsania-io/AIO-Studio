import React, { useState } from 'react';
import {
  Cloud,
  Play,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { StudioProject, StudioTrack, TrackFX, VoiceProfile } from '../types/studio';
import { VOICE_PROFILES, blendVoiceProfiles, getVoiceById } from '../data/voices';

export type InspectorTab = 'voices' | 'fx' | 'mixer';

interface InspectorPanelProps {
  open: boolean;
  activeTab: InspectorTab;
  project: StudioProject;
  selectedTrack: StudioTrack | null;
  trackLevels: Record<string, number>;
  masterLevel: number;
  onTabChange: (tab: InspectorTab) => void;
  onClose: () => void;
  onSelectVoice: (trackId: string, voiceId: string) => void;
  onUpdateVoiceMix: (trackId: string, secondaryVoiceId: string | null, blend: number) => void;
  onUpdateTrackExpression: (trackId: string, breathOffset: number, tensionOffset: number, language: string) => void;
  onUpdateTrackFX: (trackId: string, fx: Partial<TrackFX>) => void;
  onUpdateTrackMix: (trackId: string, patch: Partial<Pick<StudioTrack, 'volume' | 'pan' | 'muted' | 'solo'>>) => void;
  onMasterVolumeChange: (volume: number) => void;
  onAuditionVoice: (voice: VoiceProfile) => void;
  aceMusicConnected: boolean;
  aceMusicModelCount: number;
  onOpenAceMusic: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  open,
  activeTab,
  project,
  selectedTrack,
  trackLevels,
  masterLevel,
  onTabChange,
  onClose,
  onSelectVoice,
  onUpdateVoiceMix,
  onUpdateTrackExpression,
  onUpdateTrackFX,
  onUpdateTrackMix,
  onMasterVolumeChange,
  onAuditionVoice,
  aceMusicConnected,
  aceMusicModelCount,
  onOpenAceMusic,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Vocal' | 'Choir' | 'Instrument'>('All');

  if (!open) return null;

  const primaryVoice = selectedTrack ? getVoiceById(selectedTrack.voiceId) : null;
  const blendedVoice =
    selectedTrack && primaryVoice
      ? blendVoiceProfiles(primaryVoice, selectedTrack.voiceMix.secondaryVoiceId, selectedTrack.voiceMix.blend)
      : null;

  const filteredVoices = VOICE_PROFILES.filter((v) =>
    categoryFilter === 'All' ? true : v.category === categoryFilter
  );

  const vocalCandidates = VOICE_PROFILES.filter((v) => v.category === 'Vocal' || v.category === 'Choir');

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="region"
        aria-label="Studio Inspector"
        className="fixed inset-y-0 right-0 z-50 flex w-[min(340px,92vw)] shrink-0 flex-col border-l border-[#252C3B] bg-[#10141C] overflow-hidden shadow-2xl pt-[env(safe-area-inset-top)] pb-[calc(0.5rem+env(safe-area-inset-bottom))] pr-[env(safe-area-inset-right)] lg:static lg:z-auto lg:w-[320px] lg:shadow-none lg:pt-0 lg:pb-0 lg:pr-0"
      >
        {/* Inspector Tab Header */}
        <div className="flex min-h-[48px] lg:h-10 shrink-0 items-center justify-between border-b border-[#252C3B] bg-[#121620] px-2">
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: 'voices', label: 'Voices', icon: Users },
                { id: 'fx', label: 'FX Rack', icon: Sparkles },
                { id: 'mixer', label: 'Mixer', icon: SlidersHorizontal },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`flex min-h-[38px] lg:min-h-0 items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === id
                    ? 'bg-[#20293A] text-emerald-300'
                    : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="flex h-11 w-11 lg:h-7 lg:w-7 items-center justify-center rounded-md text-[#8B95A7] hover:bg-[#1E2431] hover:text-white"
          >
            <X className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
          </button>
        </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'voices' && selectedTrack && primaryVoice && blendedVoice && (
          <div className="flex flex-col gap-4">
            {/* Online acemusic.ai Account Shortcut */}
            <button
              onClick={onOpenAceMusic}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#252C3B] bg-[#141923] px-3 py-2 text-left hover:border-emerald-500/50 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Cloud className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-[#E6E9EF]">
                    {aceMusicConnected ? 'acemusic.ai Models' : 'Connect acemusic.ai'}
                  </div>
                  <div className="truncate text-[10px] text-[#8B95A7]">
                    {aceMusicConnected
                      ? `${aceMusicModelCount} online model(s) ready`
                      : 'Use online cloud models in studio'}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-medium text-emerald-400 shrink-0">
                {aceMusicConnected ? 'Open' : 'Link'}
              </span>
            </button>

            {/* Active VoiceMix Blending Card */}
            {selectedTrack.kind !== 'audio' && (
              <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#E6E9EF]">Active Voice</span>
                  <span className="text-[10px] text-[#8B95A7]">{selectedTrack.name}</span>
                </div>
                <div className="flex items-center gap-2.5 mb-3">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[#2C3546] bg-[#1A202D]">
                    {primaryVoice.imageUrl ? (
                      <img
                        src={primaryVoice.imageUrl}
                        alt={primaryVoice.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full items-center justify-center text-xs font-semibold text-white"
                        style={{ backgroundColor: `${primaryVoice.accentColor}33` }}
                      >
                        {primaryVoice.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[#E6E9EF]">
                      {blendedVoice.name}
                    </div>
                    <div className="text-[11px] text-[#8B95A7]">
                      {primaryVoice.range} · {primaryVoice.genre}
                    </div>
                  </div>
                  <button
                    onClick={() => onAuditionVoice(blendedVoice)}
                    title="Audition voice"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#2C3546] bg-[#1B2230] text-emerald-400 hover:bg-emerald-500/20"
                  >
                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                  </button>
                </div>

                {/* VoiceMix Seed Blending (Vocal/Choir) */}
                {(selectedTrack.kind === 'vocal' || selectedTrack.kind === 'choir') && (
                  <div className="space-y-2.5 border-t border-[#212836] pt-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#C5CCD8]">VoiceMix Blend</span>
                      <span className="font-mono text-[#8B95A7] tabular-nums">
                        {Math.round(selectedTrack.voiceMix.blend * 100)}%
                      </span>
                    </div>
                    <select
                      aria-label="Secondary VoiceMix seed"
                      value={selectedTrack.voiceMix.secondaryVoiceId || ''}
                      onChange={(e) =>
                        onUpdateVoiceMix(
                          selectedTrack.id,
                          e.target.value || null,
                          e.target.value ? Math.max(0.25, selectedTrack.voiceMix.blend) : 0
                        )
                      }
                      className="w-full rounded border border-[#283142] bg-[#0D1118] px-2 py-1 text-xs text-[#E6E9EF] outline-none"
                    >
                      <option value="">No secondary voice seed</option>
                      {vocalCandidates
                        .filter((v) => v.id !== primaryVoice.id)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            Blend with {v.name} ({v.range})
                          </option>
                        ))}
                    </select>
                    {selectedTrack.voiceMix.secondaryVoiceId && (
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={selectedTrack.voiceMix.blend}
                        onChange={(e) =>
                          onUpdateVoiceMix(
                            selectedTrack.id,
                            selectedTrack.voiceMix.secondaryVoiceId,
                            Number(e.target.value)
                          )
                        }
                        className="studio-slider w-full"
                      />
                    )}

                    {/* Language, Breath & Tension biases */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="text-[10px] text-[#8B95A7]">
                        <div className="flex justify-between mb-1">
                          <span>Breath Bias</span>
                          <span className="font-mono tabular-nums">
                            {selectedTrack.breathOffset >= 0 ? '+' : ''}
                            {Math.round(selectedTrack.breathOffset * 100)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.4}
                          max={0.4}
                          step={0.02}
                          value={selectedTrack.breathOffset}
                          onChange={(e) =>
                            onUpdateTrackExpression(
                              selectedTrack.id,
                              Number(e.target.value),
                              selectedTrack.tensionOffset,
                              selectedTrack.language
                            )
                          }
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="text-[10px] text-[#8B95A7]">
                        <div className="flex justify-between mb-1">
                          <span>Tension Bias</span>
                          <span className="font-mono tabular-nums">
                            {selectedTrack.tensionOffset >= 0 ? '+' : ''}
                            {Math.round(selectedTrack.tensionOffset * 100)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.4}
                          max={0.4}
                          step={0.02}
                          value={selectedTrack.tensionOffset}
                          onChange={(e) =>
                            onUpdateTrackExpression(
                              selectedTrack.id,
                              selectedTrack.breathOffset,
                              Number(e.target.value),
                              selectedTrack.language
                            )
                          }
                          className="studio-slider w-full"
                        />
                      </label>
                    </div>

                    <label className="block text-[10px] text-[#8B95A7] pt-1">
                      <span className="block mb-1">Singing Language</span>
                      <select
                        value={selectedTrack.language}
                        onChange={(e) =>
                          onUpdateTrackExpression(
                            selectedTrack.id,
                            selectedTrack.breathOffset,
                            selectedTrack.tensionOffset,
                            e.target.value
                          )
                        }
                        className="w-full rounded border border-[#283142] bg-[#0D1118] px-2 py-1 text-xs text-[#E6E9EF] outline-none"
                      >
                        {['English', 'Japanese', 'Chinese', 'Korean', 'Spanish', 'Italian', 'French', 'Portuguese'].map(
                          (lang) => (
                            <option key={lang} value={lang}>
                              {lang}
                            </option>
                          )
                        )}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Category Filter */}
            <div className="flex items-center gap-1 rounded-md border border-[#252C3B] bg-[#0B0D11] p-0.5">
              {(['All', 'Vocal', 'Choir', 'Instrument'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`flex-1 rounded py-1 text-[11px] font-medium transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#20293A] text-white'
                      : 'text-[#8B95A7] hover:text-[#D5DAE3]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Voice Catalog */}
            <div className="flex flex-col gap-2">
              {filteredVoices.map((voice) => {
                const active = selectedTrack.voiceId === voice.id;
                return (
                  <div
                    key={voice.id}
                    onClick={() => onSelectVoice(selectedTrack.id, voice.id)}
                    className={`flex items-center gap-2.5 rounded-lg border p-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-500/70 bg-emerald-500/10'
                        : 'border-[#202736] bg-[#131822] hover:border-[#313B4F]'
                    }`}
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-[#2C3546] bg-[#19202E]">
                      {voice.imageUrl ? (
                        <img
                          src={voice.imageUrl}
                          alt={voice.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-white"
                          style={{ backgroundColor: `${voice.accentColor}30` }}
                        >
                          {voice.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-medium text-[#E6E9EF]">
                          {voice.name}
                        </span>
                        <span className="text-[10px] text-[#7F8B9F] shrink-0">{voice.range}</span>
                      </div>
                      <p className="truncate text-[10px] text-[#8B95A7]">{voice.description}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onAuditionVoice(voice);
                      }}
                      title={`Preview ${voice.name}`}
                      className="rounded p-1.5 text-[#8B95A7] hover:bg-[#222B3B] hover:text-emerald-300"
                    >
                      <Play className="h-3 w-3 fill-current" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'fx' && selectedTrack && (
          <div className="flex flex-col gap-4">
            <div className="text-xs font-medium text-[#E6E9EF]">
              Effects Chain <span className="text-[#7F8B9F]">· {selectedTrack.name}</span>
            </div>

            {/* 3-Band Studio EQ */}
            <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-3 space-y-3">
              <div className="text-[11px] font-medium text-[#C5CCD8]">3-Band EQ</div>
              {(
                [
                  { key: 'eqLow', label: 'Low Shelf (220 Hz)' },
                  { key: 'eqMid', label: 'Mid Peak (1.2 kHz)' },
                  { key: 'eqHigh', label: 'Air Shelf (4.2 kHz)' },
                ] as const
              ).map(({ key, label }) => (
                <label key={key} className="block text-[11px] text-[#8B95A7]">
                  <div className="flex justify-between mb-1">
                    <span>{label}</span>
                    <span className="font-mono text-[#D5DAE3] tabular-nums">
                      {selectedTrack.fx[key] >= 0 ? '+' : ''}
                      {selectedTrack.fx[key].toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={selectedTrack.fx[key]}
                    onChange={(e) =>
                      onUpdateTrackFX(selectedTrack.id, { [key]: Number(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              ))}
            </div>

            {/* Dynamics & Space */}
            <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-3 space-y-3">
              <div className="text-[11px] font-medium text-[#C5CCD8]">Dynamics & Space Sends</div>
              {(
                [
                  { key: 'compressor', label: 'Optical Compressor' },
                  { key: 'reverb', label: 'Concert Reverb Send' },
                  { key: 'delay', label: 'Tempo Delay Send' },
                  { key: 'chorus', label: 'Ensemble Width' },
                ] as const
              ).map(({ key, label }) => (
                <label key={key} className="block text-[11px] text-[#8B95A7]">
                  <div className="flex justify-between mb-1">
                    <span>{label}</span>
                    <span className="font-mono text-[#D5DAE3] tabular-nums">
                      {Math.round(selectedTrack.fx[key] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedTrack.fx[key]}
                    onChange={(e) =>
                      onUpdateTrackFX(selectedTrack.id, { [key]: Number(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              ))}
            </div>

            <button
              onClick={() =>
                onUpdateTrackFX(selectedTrack.id, {
                  eqLow: 0,
                  eqMid: 0,
                  eqHigh: 0,
                  compressor: 0.25,
                  reverb: 0.2,
                  delay: 0.08,
                  chorus: 0.1,
                })
              }
              className="rounded-md border border-[#2C3546] bg-[#151A24] py-1.5 text-xs text-[#C5CCD8] hover:bg-[#1E2534]"
            >
              Reset FX Chain
            </button>
          </div>
        )}

        {activeTab === 'mixer' && (
          <div className="flex flex-col gap-3">
            {/* Master Bus */}
            <div className="rounded-lg border border-emerald-500/40 bg-[#131A18] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-[#E6E9EF]">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  Master Bus
                </span>
                <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                  {Math.round(project.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.2}
                step={0.01}
                value={project.masterVolume}
                onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0C1014]">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${Math.round(masterLevel * 100)}%`,
                    backgroundColor: masterLevel > 0.9 ? '#F43F5E' : '#10B981',
                  }}
                />
              </div>
            </div>

            {/* Channel Strips */}
            <div className="flex flex-col gap-2">
              {project.tracks.map((t) => {
                const lvl = trackLevels[t.id] || 0;
                return (
                  <div
                    key={t.id}
                    className="rounded-lg border border-[#222938] bg-[#141923] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                        <span className="truncate text-xs font-medium text-[#E6E9EF]">{t.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onUpdateTrackMix(t.id, { muted: !t.muted })}
                          className={`h-4 w-5 rounded text-[10px] font-semibold ${
                            t.muted ? 'bg-rose-500 text-white' : 'bg-[#1E2431] text-[#8B95A7]'
                          }`}
                        >
                          M
                        </button>
                        <button
                          onClick={() => onUpdateTrackMix(t.id, { solo: !t.solo })}
                          className={`h-4 w-5 rounded text-[10px] font-semibold ${
                            t.solo ? 'bg-amber-500 text-[#120F07]' : 'bg-[#1E2431] text-[#8B95A7]'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-[10px] text-[#8B95A7]">
                      <label>
                        <div className="flex justify-between mb-1">
                          <span>Vol</span>
                          <span className="font-mono tabular-nums">{Math.round(t.volume * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1.2}
                          step={0.01}
                          value={t.volume}
                          onChange={(e) => onUpdateTrackMix(t.id, { volume: Number(e.target.value) })}
                          className="studio-slider w-full"
                        />
                      </label>
                      <label>
                        <div className="flex justify-between mb-1">
                          <span>Pan</span>
                          <span className="font-mono tabular-nums">
                            {t.pan === 0 ? 'C' : t.pan < 0 ? `L${Math.round(-t.pan * 100)}` : `R${Math.round(t.pan * 100)}`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={t.pan}
                          onChange={(e) => onUpdateTrackMix(t.id, { pan: Number(e.target.value) })}
                          className="studio-slider w-full"
                        />
                      </label>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0C0F14]">
                      <div
                        className="h-full transition-[width] duration-75"
                        style={{
                          width: `${Math.round(lvl * 100)}%`,
                          backgroundColor: lvl > 0.88 ? '#F43F5E' : t.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      </aside>
    </>
  );
};
