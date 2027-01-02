import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  DEFAULT_MAX_CAPTION_CHARS,
  DEFAULT_MUSIC_SKILL_CONFIG,
  LYRIC_SUB_SKILL_LABELS,
  LYRIC_SUB_SKILL_ORDER,
  MAX_CAPTION_CHARS_LIMIT,
  MAX_MUSIC_GUIDANCE_CHARS,
  MAX_ROLE_SKILL_CHARS,
  MIN_CAPTION_CHARS,
  ROLE_SKILL_META,
  ROLE_SKILL_ORDER,
  getDefaultRolePrompt,
  getRoleSkillBasePrompt,
  hasAnyLyricSkillCustomization,
  isRoleSkillCustomized,
  resolveMusicSkillConfig,
  sanitizeRoleSkills,
  type LyricSubSkillId,
  type RoleSkillId,
  type RoleSkillsOverrides,
} from '../utils/roleSkills';
import { type StudioSyncState } from '../types/studioSync';
import { type ActiveAiModelSelection } from '../types/byok';

interface RoleSkillsPanelProps {
  syncState: StudioSyncState;
  activeAiModel: ActiveAiModelSelection;
  onUpdateRoleSkills: (next: RoleSkillsOverrides | undefined) => void;
  onNotify: (msg: string) => void;
}

export const RoleSkillsPanel: React.FC<RoleSkillsPanelProps> = ({
  syncState,
  activeAiModel,
  onUpdateRoleSkills,
  onNotify,
}) => {
  const [selectedRole, setSelectedRole] = useState<RoleSkillId>('lyrics');
  const [selectedSubSkill, setSelectedSubSkill] = useState<LyricSubSkillId>('default');
  const [promptDraft, setPromptDraft] = useState('');
  const [musicGuidance, setMusicGuidance] = useState('');
  const [musicMaxChars, setMusicMaxChars] = useState(String(DEFAULT_MAX_CAPTION_CHARS));
  const [musicSteps, setMusicSteps] = useState(String(DEFAULT_MUSIC_SKILL_CONFIG.inferenceSteps));
  const [musicCfg, setMusicCfg] = useState(String(DEFAULT_MUSIC_SKILL_CONFIG.guidanceScale));
  const [musicShift, setMusicShift] = useState(String(DEFAULT_MUSIC_SKILL_CONFIG.shift));
  const [musicIncludeHints, setMusicIncludeHints] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const roleSkills = syncState.roleSkills;

  // Sync local draft whenever role, sub-skill, or persisted overrides change
  useEffect(() => {
    setValidationError(null);
    if (selectedRole === 'music') {
      const cfg = resolveMusicSkillConfig(roleSkills);
      setMusicGuidance(cfg.captionGuidance);
      setMusicMaxChars(String(cfg.maxCaptionChars));
      setMusicSteps(String(cfg.inferenceSteps));
      setMusicCfg(String(cfg.guidanceScale));
      setMusicShift(String(cfg.shift));
      setMusicIncludeHints(cfg.includeTempoKeyHints);
      return;
    }
    setPromptDraft(
      getRoleSkillBasePrompt(
        selectedRole,
        roleSkills,
        selectedRole === 'lyrics' ? selectedSubSkill : undefined
      )
    );
  }, [selectedRole, selectedSubSkill, roleSkills]);

  const roleMeta = ROLE_SKILL_META[selectedRole];

  const isCurrentCustomized = useMemo(() => {
    if (selectedRole === 'lyrics') {
      return isRoleSkillCustomized('lyrics', roleSkills, selectedSubSkill);
    }
    return isRoleSkillCustomized(selectedRole, roleSkills);
  }, [selectedRole, selectedSubSkill, roleSkills]);

  const assignedModelInfo = useMemo(() => {
    if (selectedRole === 'compose') {
      return {
        label: activeAiModel.label || 'Not assigned',
        hasModelOverride: false,
      };
    }
    const activeId =
      selectedRole === 'lyrics'
        ? syncState.activeLyricsModelId
        : selectedRole === 'style'
          ? syncState.activeStyleModelId
          : syncState.activeMusicModelId;

    if (activeId === '__auto__') {
      return { label: 'Auto-Route by Capability', hasModelOverride: false };
    }
    const model = syncState.models.find((m) => m.id === activeId);
    if (!model) {
      return { label: 'Auto-Route / Default', hasModelOverride: false };
    }
    return {
      label: model.name,
      hasModelOverride: Boolean(model.settings?.systemPromptOverride?.trim()),
    };
  }, [selectedRole, syncState, activeAiModel]);

  const parseClamped = (raw: string, min: number, max: number, fallback: number, round = false) => {
    const n = Number(raw);
    if (!raw.trim() || !Number.isFinite(n)) return fallback;
    const clamped = Math.min(max, Math.max(min, n));
    return round ? Math.round(clamped) : clamped;
  };

  const isDirty = useMemo(() => {
    if (selectedRole === 'music') {
      const saved = resolveMusicSkillConfig(roleSkills);
      const parsedMax = parseClamped(musicMaxChars, MIN_CAPTION_CHARS, MAX_CAPTION_CHARS_LIMIT, saved.maxCaptionChars, true);
      const parsedSteps = parseClamped(musicSteps, 1, 120, saved.inferenceSteps, true);
      const parsedCfg = parseClamped(musicCfg, 1, 15, saved.guidanceScale);
      const parsedShift = parseClamped(musicShift, 0.5, 8, saved.shift);
      return (
        musicGuidance.trim() !== saved.captionGuidance ||
        parsedMax !== saved.maxCaptionChars ||
        parsedSteps !== saved.inferenceSteps ||
        parsedCfg !== saved.guidanceScale ||
        parsedShift !== saved.shift ||
        musicIncludeHints !== saved.includeTempoKeyHints
      );
    }
    const savedText = getRoleSkillBasePrompt(
      selectedRole,
      roleSkills,
      selectedRole === 'lyrics' ? selectedSubSkill : undefined
    );
    return promptDraft.trim() !== savedText.trim();
  }, [
    selectedRole,
    selectedSubSkill,
    roleSkills,
    promptDraft,
    musicGuidance,
    musicMaxChars,
    musicSteps,
    musicCfg,
    musicShift,
    musicIncludeHints,
  ]);

  const handleSave = () => {
    setValidationError(null);
    const next: RoleSkillsOverrides = {
      ...(roleSkills || {}),
      ...(roleSkills?.lyricsToolkit ? { lyricsToolkit: { ...roleSkills.lyricsToolkit } } : {}),
      ...(roleSkills?.music ? { music: { ...roleSkills.music } } : {}),
    };

    if (selectedRole === 'music') {
      const d = DEFAULT_MUSIC_SKILL_CONFIG;
      const clampedMax = parseClamped(musicMaxChars, MIN_CAPTION_CHARS, MAX_CAPTION_CHARS_LIMIT, d.maxCaptionChars, true);
      const clampedSteps = parseClamped(musicSteps, 1, 120, d.inferenceSteps, true);
      const clampedCfg = parseClamped(musicCfg, 1, 15, d.guidanceScale);
      const clampedShift = parseClamped(musicShift, 0.5, 8, d.shift);
      setMusicMaxChars(String(clampedMax));
      setMusicSteps(String(clampedSteps));
      setMusicCfg(String(clampedCfg));
      setMusicShift(String(clampedShift));
      next.music = {
        captionGuidance: musicGuidance.trim() || undefined,
        maxCaptionChars: clampedMax,
        inferenceSteps: clampedSteps,
        guidanceScale: clampedCfg,
        shift: clampedShift,
        includeTempoKeyHints: musicIncludeHints,
      };
      // Drop music override block if every field matches built-in defaults
      if (
        !next.music.captionGuidance &&
        next.music.maxCaptionChars === d.maxCaptionChars &&
        next.music.inferenceSteps === d.inferenceSteps &&
        next.music.guidanceScale === d.guidanceScale &&
        next.music.shift === d.shift &&
        next.music.includeTempoKeyHints === d.includeTempoKeyHints
      ) {
        delete next.music;
      }
      onUpdateRoleSkills(sanitizeRoleSkills(next));
      onNotify('Saved Music Generator conditioning skill.');
      return;
    }

    const trimmed = promptDraft.trim();
    if (!trimmed) {
      setValidationError('Role instructions cannot be empty. Click Reset to Default to restore built-in rules.');
      return;
    }
    const defaultText = getDefaultRolePrompt(
      selectedRole,
      selectedRole === 'lyrics' ? selectedSubSkill : undefined
    );
    const matchesDefault = trimmed === defaultText.trim();

    if (selectedRole === 'style') {
      if (matchesDefault) delete next.style;
      else next.style = trimmed.slice(0, MAX_ROLE_SKILL_CHARS);
    } else if (selectedRole === 'compose') {
      if (matchesDefault) delete next.compose;
      else next.compose = trimmed.slice(0, MAX_ROLE_SKILL_CHARS);
    } else if (selectedSubSkill === 'syllables') {
      if (matchesDefault) delete next.lyricsSyllables;
      else next.lyricsSyllables = trimmed.slice(0, MAX_ROLE_SKILL_CHARS);
    } else if (selectedSubSkill === 'default') {
      if (matchesDefault) delete next.lyrics;
      else next.lyrics = trimmed.slice(0, MAX_ROLE_SKILL_CHARS);
    } else {
      const tk = { ...(next.lyricsToolkit || {}) };
      if (matchesDefault) delete tk[selectedSubSkill];
      else tk[selectedSubSkill] = trimmed.slice(0, MAX_ROLE_SKILL_CHARS);
      if (Object.keys(tk).length > 0) next.lyricsToolkit = tk;
      else delete next.lyricsToolkit;
    }

    onUpdateRoleSkills(sanitizeRoleSkills(next));
    const label =
      selectedRole === 'lyrics'
        ? `${roleMeta.label} · ${LYRIC_SUB_SKILL_LABELS[selectedSubSkill]}`
        : roleMeta.label;
    onNotify(`Saved ${label} role skill.`);
  };

  const handleReset = () => {
    setValidationError(null);
    const next: RoleSkillsOverrides = {
      ...(roleSkills || {}),
      ...(roleSkills?.lyricsToolkit ? { lyricsToolkit: { ...roleSkills.lyricsToolkit } } : {}),
    };

    if (selectedRole === 'music') {
      delete next.music;
      onUpdateRoleSkills(sanitizeRoleSkills(next));
      onNotify('Reset Music Generator skill to default.');
      return;
    }

    if (selectedRole === 'style') {
      delete next.style;
    } else if (selectedRole === 'compose') {
      delete next.compose;
    } else if (selectedSubSkill === 'syllables') {
      delete next.lyricsSyllables;
    } else if (selectedSubSkill === 'default') {
      delete next.lyrics;
    } else if (next.lyricsToolkit) {
      delete next.lyricsToolkit[selectedSubSkill];
      if (Object.keys(next.lyricsToolkit).length === 0) {
        delete next.lyricsToolkit;
      }
    }

    onUpdateRoleSkills(sanitizeRoleSkills(next));
    const label =
      selectedRole === 'lyrics'
        ? `${roleMeta.label} · ${LYRIC_SUB_SKILL_LABELS[selectedSubSkill]}`
        : roleMeta.label;
    onNotify(`Reset ${label} skill to default.`);
  };

  return (
    <section className="rounded-xl border border-[#252C3B] bg-[#121620] overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#222938] px-6 py-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#E6E9EF]">Role Skills</h2>
          <p className="text-xs text-[#8B95A7] max-w-2xl">
            Every model assigned to a role automatically receives that role&apos;s skill instructions or conditioning defaults. Per-model custom prompt overrides are appended after the role skill so output structure stays reliable.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[#0B0D11] p-1 border border-[#222938]">
          {ROLE_SKILL_ORDER.map((roleId) => {
            const active = selectedRole === roleId;
            const customized =
              roleId === 'lyrics'
                ? hasAnyLyricSkillCustomization(roleSkills)
                : isRoleSkillCustomized(roleId, roleSkills);
            return (
              <button
                key={roleId}
                type="button"
                onClick={() => setSelectedRole(roleId)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1A2433] text-emerald-300'
                    : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                {ROLE_SKILL_META[roleId].label}
                {customized ? ' *' : ''}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#222938] pb-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#E6E9EF]">{roleMeta.label}</h3>
            <p className="text-xs text-[#9AA6BA] max-w-2xl">{roleMeta.summary}</p>
          </div>
          <div className="text-xs text-[#8B95A7] flex flex-wrap items-center gap-2">
            <span>Requires {roleMeta.requiredOutput === 'audio' ? 'Audio' : 'Text'} output</span>
            <span aria-hidden="true">·</span>
            <span>{isCurrentCustomized ? 'Customized' : 'Built-in default'}</span>
            {isDirty && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">Unsaved changes</span>
              </>
            )}
          </div>
        </div>

        {selectedRole === 'lyrics' && (
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0B0D11] p-1 border border-[#222938] w-fit max-w-full">
            {LYRIC_SUB_SKILL_ORDER.map((subId) => {
              const active = selectedSubSkill === subId;
              const customized = isRoleSkillCustomized('lyrics', roleSkills, subId);
              return (
                <button
                  key={subId}
                  type="button"
                  onClick={() => setSelectedSubSkill(subId)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1A2433] text-emerald-300'
                      : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                  }`}
                >
                  {LYRIC_SUB_SKILL_LABELS[subId]}
                  {customized ? ' *' : ''}
                </button>
              );
            })}
          </div>
        )}

        {selectedRole === 'music' ? (
          <div className="space-y-5">
            <label className="block space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#C5CCD8]">Caption Conditioning Guidance</span>
                <span className="font-mono text-[11px] text-[#7F8B9F] tabular-nums">
                  {musicGuidance.length} / {MAX_MUSIC_GUIDANCE_CHARS}
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={MAX_MUSIC_GUIDANCE_CHARS}
                value={musicGuidance}
                onChange={(e) => setMusicGuidance(e.target.value)}
                placeholder="Optional production direction appended to every audio generation caption (e.g. warm analog tape saturation, punchy centered vocals, clean headroom)."
                className="w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3.5 py-2.5 text-xs leading-relaxed text-[#E6E9EF] outline-none focus:border-emerald-500"
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="block font-medium text-[#C5CCD8]">Max Caption Length</span>
                <input
                  type="number"
                  min={MIN_CAPTION_CHARS}
                  max={MAX_CAPTION_CHARS_LIMIT}
                  value={musicMaxChars}
                  onChange={(e) => setMusicMaxChars(e.target.value)}
                  onBlur={() =>
                    setMusicMaxChars(
                      String(parseClamped(musicMaxChars, MIN_CAPTION_CHARS, MAX_CAPTION_CHARS_LIMIT, DEFAULT_MAX_CAPTION_CHARS, true))
                    )
                  }
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="block font-medium text-[#C5CCD8]">Default Steps</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={musicSteps}
                  onChange={(e) => setMusicSteps(e.target.value)}
                  onBlur={() =>
                    setMusicSteps(
                      String(parseClamped(musicSteps, 1, 120, DEFAULT_MUSIC_SKILL_CONFIG.inferenceSteps, true))
                    )
                  }
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="block font-medium text-[#C5CCD8]">Default Guidance (CFG)</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  step={0.1}
                  value={musicCfg}
                  onChange={(e) => setMusicCfg(e.target.value)}
                  onBlur={() =>
                    setMusicCfg(
                      String(parseClamped(musicCfg, 1, 15, DEFAULT_MUSIC_SKILL_CONFIG.guidanceScale))
                    )
                  }
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="block font-medium text-[#C5CCD8]">Default Shift</span>
                <input
                  type="number"
                  min={0.5}
                  max={8}
                  step={0.1}
                  value={musicShift}
                  onChange={(e) => setMusicShift(e.target.value)}
                  onBlur={() =>
                    setMusicShift(
                      String(parseClamped(musicShift, 0.5, 8, DEFAULT_MUSIC_SKILL_CONFIG.shift))
                    )
                  }
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] tabular-nums outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer">
              <input
                type="checkbox"
                checked={musicIncludeHints}
                onChange={(e) => setMusicIncludeHints(e.target.checked)}
                className="accent-emerald-500"
              />
              Append project BPM and key hints to captions when not already present
            </label>
          </div>
        ) : (
          <label className="block space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#C5CCD8]">
                {selectedRole === 'lyrics'
                  ? `${LYRIC_SUB_SKILL_LABELS[selectedSubSkill]} Instructions`
                  : `${roleMeta.label} Instructions`}
              </span>
              <span className="font-mono text-[11px] text-[#7F8B9F] tabular-nums">
                {promptDraft.length} / {MAX_ROLE_SKILL_CHARS}
              </span>
            </div>
            <textarea
              rows={6}
              maxLength={MAX_ROLE_SKILL_CHARS}
              value={promptDraft}
              onChange={(e) => {
                setPromptDraft(e.target.value);
                if (validationError) setValidationError(null);
              }}
              className="w-full rounded-lg border border-[#2C3546] bg-[#0B0D11] px-3.5 py-3 text-xs leading-relaxed text-[#E6E9EF] outline-none focus:border-emerald-500"
            />
          </label>
        )}

        {validationError && (
          <p className="text-xs text-rose-300">{validationError}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#222938] pt-4">
          <div className="text-xs text-[#8B95A7] flex flex-wrap items-center gap-2">
            <span>Assigned model: {assignedModelInfo.label}</span>
            {assignedModelInfo.hasModelOverride && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#C5CCD8]">Model custom override will be appended</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isCurrentCustomized && !isDirty}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3.5 py-2 text-xs font-medium text-[#C5CCD8] hover:text-white disabled:opacity-40 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default
            </button>
            <button
              type="button"
              disabled={!isDirty}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
