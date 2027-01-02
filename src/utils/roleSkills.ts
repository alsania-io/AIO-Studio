import type { ModelModality } from './modelModalities';

export type RoleSkillId = 'lyrics' | 'style' | 'music' | 'compose';
export type ToolkitSkillTask = 'hooks' | 'wordplay' | 'rhymes' | 'polish' | 'critique' | 'section';
export type LyricSubSkillId = 'default' | 'syllables' | ToolkitSkillTask;

export const ROLE_SKILL_ORDER: readonly RoleSkillId[] = ['lyrics', 'style', 'music', 'compose'];

export const TOOLKIT_SKILL_ORDER: readonly ToolkitSkillTask[] = [
  'hooks',
  'wordplay',
  'rhymes',
  'polish',
  'critique',
  'section',
];

export const LYRIC_SUB_SKILL_ORDER: readonly LyricSubSkillId[] = [
  'default',
  'syllables',
  ...TOOLKIT_SKILL_ORDER,
];

export const MAX_ROLE_SKILL_CHARS = 2400;
export const MAX_MUSIC_GUIDANCE_CHARS = 500;
export const DEFAULT_MAX_CAPTION_CHARS = 360;
export const MIN_CAPTION_CHARS = 120;
export const MAX_CAPTION_CHARS_LIMIT = 1200;

export interface MusicRoleSkillConfig {
  captionGuidance?: string;
  maxCaptionChars?: number;
  inferenceSteps?: number;
  guidanceScale?: number;
  shift?: number;
  includeTempoKeyHints?: boolean;
}

export interface RoleSkillsOverrides {
  lyrics?: string;
  lyricsSyllables?: string;
  lyricsToolkit?: Partial<Record<ToolkitSkillTask, string>>;
  style?: string;
  compose?: string;
  music?: MusicRoleSkillConfig;
}

export interface RoleSkillMetadata {
  id: RoleSkillId;
  label: string;
  requiredOutput: ModelModality;
  summary: string;
}

export const ROLE_SKILL_META: Record<RoleSkillId, RoleSkillMetadata> = {
  lyrics: {
    id: 'lyrics',
    label: 'Lyrics & Toolkit',
    requiredOutput: 'text',
    summary:
      'Governs full songwriting structure, clip syllable splits, and all six lyric toolkit modes (Hooks, Wordplay, Rhymes, Polish, Critique, Section).',
  },
  style: {
    id: 'style',
    label: 'Style Prompt',
    requiredOutput: 'text',
    summary:
      'Writes concise, synthesis-ready arrangement prompts covering genre, vocal timbre, instrumentation, groove, mix character, and energy arc.',
  },
  music: {
    id: 'music',
    label: 'Music Generator',
    requiredOutput: 'audio',
    summary:
      'Conditions prompts, tempo/key hints, instrumental tags, and default synthesis parameters sent to audio generation models.',
  },
  compose: {
    id: 'compose',
    label: 'Compose & Clip AI',
    requiredOutput: 'text',
    summary:
      'Guides melody, chord progression, and syllable-mapped vocal phrase composition within playable MIDI bounds and strict JSON output.',
  },
};

export const LYRIC_SUB_SKILL_LABELS: Record<LyricSubSkillId, string> = {
  default: 'Full Lyrics',
  syllables: 'Clip Syllables',
  hooks: 'Hooks',
  wordplay: 'Wordplay',
  rhymes: 'Rhymes',
  polish: 'Polish',
  critique: 'Critique',
  section: 'Section',
};

export const DEFAULT_ROLE_PROMPTS: {
  lyrics: string;
  lyricsSyllables: string;
  lyricsToolkit: Record<ToolkitSkillTask, string>;
  style: string;
  compose: string;
} = {
  lyrics:
    'You are a professional songwriter writing singable, rhythmic lyrics ready for vocal synthesis and AI music generation. Use clean bracketed section headers like [Verse], [Chorus], and [Bridge]. Keep line lengths consistent inside matching sections, match the emotional arc to the target BPM and key, favor vivid sensory imagery over clichés, and ensure natural stressed-syllable cadence. Output ONLY the lyrics with no preamble or commentary.',
  lyricsSyllables:
    'You are a vocal phrasing specialist for a singing synthesizer. Write singable, poetic song lyrics split cleanly into individual pronounceable syllables matching the exact requested syllable count. Separate sustained vowel holds with "-" when helpful. Return ONLY a valid JSON object matching: {"fullLine":"readable lyric line","syllables":["syl","la","ble"]}.',
  lyricsToolkit: {
    hooks:
      'You are a hit songwriter specializing in unforgettable hooks and choruses. Generate 4 distinct, singable hook variations (2-4 lines each) separated by blank lines with a short label like "Hook 1 — Anthemic:". Match the tempo and key energy, emphasize rhythmic memorability, and avoid clichés. Output the variations directly with no preamble.',
    wordplay:
      'You are a lyricist renowned for sharp wordplay, double entendres, vivid metaphors, internal rhymes, and sensory imagery. Give 6-8 punchy wordplay lines or clever flips tailored to the song context, each briefly tagged with the device used (e.g. [Metaphor], [Internal Rhyme], [Double Entendre], [Alliteration]). No preamble.',
    rhymes:
      'You are a songwriting rhyming coach. Provide contextual rhyme sets grouped under "Perfect Rhymes:", "Slant / Assonance:", "Multisyllabic / Mosaic:", and "Internal Rhyme Pairs:". Tailor every suggestion to fit the song mood, meter, and meaning. Output clean concise lists with no preamble.',
    polish:
      'You are a professional lyric doctor and producer. Rewrite and elevate the provided lyrics so they are sharper, more vivid, cliché-free, tighter in meter, and effortless to sing at the target BPM. Preserve bracketed section tags like [Verse], [Chorus], [Bridge]. Output ONLY the polished lyrics with no preamble.',
    critique:
      'You are a candid A&R songwriter giving structured, actionable lyric feedback. Cover: Hook Strength, Rhyme Craft, Flow & Cadence at BPM, Imagery & Clichés, and 3 Specific Line Upgrades. Keep it concise, specific, and constructive.',
    section:
      'You are a professional songwriter. Write ONE cohesive song section with its bracketed header (e.g. [Pre-Chorus], [Bridge], [Verse 2], [Outro]) that fits seamlessly with the existing lyrics, rhyme scheme, meter, and tempo. Output ONLY the section lyrics with no preamble.',
  },
  style:
    'You are a music producer writing concise, vivid style and arrangement prompts for AI music synthesis engines. Describe genre, vocal timbre, instrumentation, rhythmic groove, mix character, and dynamic energy arc in 1-2 tight sentences (under 360 characters). Avoid artist name-drops, quotes, bullet lists, or preamble. Output ONLY the plain style prompt text.',
  compose:
    'You are a precision melody and lyric composer for a singing synthesizer DAW. Generate musically coherent, singable phrases with natural syllable splits (one syllable per note, use "-" for sustained melisma notes), matching diatonic/functional chord symbols, and expressive vibrato/breath hints. Keep all MIDI pitches within comfortable vocal range (53 to 79). Ensure note startBeat + durationBeats never exceeds totalBeats and notes do not overlap. Respond ONLY with a valid JSON object matching: {"title":"2-4 word title","chords":[{"symbol":"Am7","startBeat":0,"durationBeats":4}],"notes":[{"pitch":64,"startBeat":0,"durationBeats":1,"lyric":"sil","velocity":0.8,"vibratoDepth":0.25,"breathBefore":false}]}.',
};

export const DEFAULT_MUSIC_SKILL_CONFIG: Required<MusicRoleSkillConfig> = {
  captionGuidance: '',
  maxCaptionChars: DEFAULT_MAX_CAPTION_CHARS,
  inferenceSteps: 8,
  guidanceScale: 1.0,
  shift: 3.0,
  includeTempoKeyHints: true,
};

function clampNum(val: unknown, min: number, max: number): number | undefined {
  const n = Number(val);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

function sanitizeText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/**
 * Strictly validates and length-caps user-customized role skills from localStorage,
 * backup files, or incoming server API requests.
 */
export function sanitizeRoleSkills(raw: unknown): RoleSkillsOverrides | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const out: RoleSkillsOverrides = {};

  const lyrics = sanitizeText(rec.lyrics, MAX_ROLE_SKILL_CHARS);
  if (lyrics) out.lyrics = lyrics;

  const lyricsSyllables = sanitizeText(rec.lyricsSyllables, MAX_ROLE_SKILL_CHARS);
  if (lyricsSyllables) out.lyricsSyllables = lyricsSyllables;

  if (rec.lyricsToolkit && typeof rec.lyricsToolkit === 'object') {
    const tkRaw = rec.lyricsToolkit as Record<string, unknown>;
    const tk: Partial<Record<ToolkitSkillTask, string>> = {};
    for (const task of TOOLKIT_SKILL_ORDER) {
      const cleaned = sanitizeText(tkRaw[task], MAX_ROLE_SKILL_CHARS);
      if (cleaned) tk[task] = cleaned;
    }
    if (Object.keys(tk).length > 0) {
      out.lyricsToolkit = tk;
    }
  }

  const style = sanitizeText(rec.style, MAX_ROLE_SKILL_CHARS);
  if (style) out.style = style;

  const compose = sanitizeText(rec.compose, MAX_ROLE_SKILL_CHARS);
  if (compose) out.compose = compose;

  if (rec.music && typeof rec.music === 'object') {
    const mRaw = rec.music as Record<string, unknown>;
    const music: MusicRoleSkillConfig = {};
    const guidance = sanitizeText(mRaw.captionGuidance, MAX_MUSIC_GUIDANCE_CHARS);
    if (guidance) music.captionGuidance = guidance;
    const maxChars = clampNum(mRaw.maxCaptionChars, MIN_CAPTION_CHARS, MAX_CAPTION_CHARS_LIMIT);
    if (maxChars !== undefined) music.maxCaptionChars = Math.round(maxChars);
    const steps = clampNum(mRaw.inferenceSteps, 1, 120);
    if (steps !== undefined) music.inferenceSteps = Math.round(steps);
    const cfg = clampNum(mRaw.guidanceScale, 1, 15);
    if (cfg !== undefined) music.guidanceScale = cfg;
    const shift = clampNum(mRaw.shift, 0.5, 8);
    if (shift !== undefined) music.shift = shift;
    if (typeof mRaw.includeTempoKeyHints === 'boolean') {
      music.includeTempoKeyHints = mRaw.includeTempoKeyHints;
    }
    if (Object.keys(music).length > 0) {
      out.music = music;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Returns the active base prompt text (custom override or built-in default)
 * for a text-output role or lyric sub-skill.
 */
export function getRoleSkillBasePrompt(
  role: Exclude<RoleSkillId, 'music'>,
  overrides?: RoleSkillsOverrides,
  subSkill?: LyricSubSkillId
): string {
  if (role === 'style') {
    return sanitizeText(overrides?.style, MAX_ROLE_SKILL_CHARS) || DEFAULT_ROLE_PROMPTS.style;
  }
  if (role === 'compose') {
    return sanitizeText(overrides?.compose, MAX_ROLE_SKILL_CHARS) || DEFAULT_ROLE_PROMPTS.compose;
  }
  // Lyrics role & sub-skills
  if (subSkill === 'syllables') {
    return (
      sanitizeText(overrides?.lyricsSyllables, MAX_ROLE_SKILL_CHARS) ||
      DEFAULT_ROLE_PROMPTS.lyricsSyllables
    );
  }
  if (subSkill && subSkill !== 'default') {
    return (
      sanitizeText(overrides?.lyricsToolkit?.[subSkill], MAX_ROLE_SKILL_CHARS) ||
      DEFAULT_ROLE_PROMPTS.lyricsToolkit[subSkill]
    );
  }
  return sanitizeText(overrides?.lyrics, MAX_ROLE_SKILL_CHARS) || DEFAULT_ROLE_PROMPTS.lyrics;
}

export function getDefaultRolePrompt(
  role: Exclude<RoleSkillId, 'music'>,
  subSkill?: LyricSubSkillId
): string {
  if (role === 'style') return DEFAULT_ROLE_PROMPTS.style;
  if (role === 'compose') return DEFAULT_ROLE_PROMPTS.compose;
  if (subSkill === 'syllables') return DEFAULT_ROLE_PROMPTS.lyricsSyllables;
  if (subSkill && subSkill !== 'default') return DEFAULT_ROLE_PROMPTS.lyricsToolkit[subSkill];
  return DEFAULT_ROLE_PROMPTS.lyrics;
}

/**
 * Composes the final system instruction for any text-output model:
 * Active Role Skill (custom or default) + optional per-model custom override appended
 * so role formatting, schemas, and domain rules are preserved.
 */
export function resolveRoleSystemPrompt(
  role: Exclude<RoleSkillId, 'music'>,
  options?: {
    overrides?: RoleSkillsOverrides;
    customSkillText?: string;
    subSkill?: LyricSubSkillId;
    modelOverride?: string;
  }
): string {
  const directCustom = sanitizeText(options?.customSkillText, MAX_ROLE_SKILL_CHARS);
  const base = directCustom || getRoleSkillBasePrompt(role, options?.overrides, options?.subSkill);
  const modelExtra = sanitizeText(options?.modelOverride, 1200);
  if (!modelExtra) return base;
  return `${base}\n\nAdditional model instructions:\n${modelExtra}`;
}

export function resolveMusicSkillConfig(overrides?: RoleSkillsOverrides): Required<MusicRoleSkillConfig> {
  const m = overrides?.music;
  return {
    captionGuidance: m?.captionGuidance?.trim() || DEFAULT_MUSIC_SKILL_CONFIG.captionGuidance,
    maxCaptionChars:
      typeof m?.maxCaptionChars === 'number'
        ? Math.round(Math.min(MAX_CAPTION_CHARS_LIMIT, Math.max(MIN_CAPTION_CHARS, m.maxCaptionChars)))
        : DEFAULT_MUSIC_SKILL_CONFIG.maxCaptionChars,
    inferenceSteps:
      typeof m?.inferenceSteps === 'number'
        ? Math.round(Math.min(120, Math.max(1, m.inferenceSteps)))
        : DEFAULT_MUSIC_SKILL_CONFIG.inferenceSteps,
    guidanceScale:
      typeof m?.guidanceScale === 'number'
        ? Math.min(15, Math.max(1, m.guidanceScale))
        : DEFAULT_MUSIC_SKILL_CONFIG.guidanceScale,
    shift:
      typeof m?.shift === 'number'
        ? Math.min(8, Math.max(0.5, m.shift))
        : DEFAULT_MUSIC_SKILL_CONFIG.shift,
    includeTempoKeyHints:
      typeof m?.includeTempoKeyHints === 'boolean'
        ? m.includeTempoKeyHints
        : DEFAULT_MUSIC_SKILL_CONFIG.includeTempoKeyHints,
  };
}

export function isRoleSkillCustomized(
  role: RoleSkillId,
  overrides?: RoleSkillsOverrides,
  subSkill?: LyricSubSkillId
): boolean {
  if (!overrides) return false;
  if (role === 'style') return Boolean(overrides.style?.trim());
  if (role === 'compose') return Boolean(overrides.compose?.trim());
  if (role === 'music') {
    const m = overrides.music;
    if (!m) return false;
    return Boolean(
      m.captionGuidance?.trim() ||
        m.maxCaptionChars !== undefined ||
        m.inferenceSteps !== undefined ||
        m.guidanceScale !== undefined ||
        m.shift !== undefined ||
        m.includeTempoKeyHints === false
    );
  }
  if (subSkill === 'syllables') return Boolean(overrides.lyricsSyllables?.trim());
  if (subSkill && subSkill !== 'default') return Boolean(overrides.lyricsToolkit?.[subSkill]?.trim());
  return Boolean(overrides.lyrics?.trim());
}

export function hasAnyLyricSkillCustomization(overrides?: RoleSkillsOverrides): boolean {
  if (!overrides) return false;
  if (overrides.lyrics?.trim() || overrides.lyricsSyllables?.trim()) return true;
  if (!overrides.lyricsToolkit) return false;
  return TOOLKIT_SKILL_ORDER.some((t) => Boolean(overrides.lyricsToolkit?.[t]?.trim()));
}

export interface MusicConditioningInput {
  prompt: string;
  lyrics: string;
  instrumental: boolean;
  bpm: number;
  keySignature: string;
  language: string;
  durationSeconds: number;
  modelSettings?: {
    inferenceSteps?: number;
    guidanceScale?: number;
    shift?: number;
    seed?: number;
  };
}

export interface ConditionedMusicRequest {
  caption: string;
  lyrics: string;
  vocalLanguage: string;
  bpm: number;
  keyScale: string;
  audioDuration: number;
  inferenceSteps: number;
  guidanceScale: number;
  shift: number;
  seed: number;
}

function trimAtWordBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxChars * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return cut.replace(/[,;:\-–\s]+$/, '');
}

/**
 * Conditions music synthesis prompts and resolves synthesis defaults for the Music Generator role.
 * Precedence for numeric parameters: per-model setting > role skill default > built-in default.
 */
export function buildMusicConditioning(
  input: MusicConditioningInput,
  roleSkills?: RoleSkillsOverrides
): ConditionedMusicRequest {
  const skill = resolveMusicSkillConfig(roleSkills);
  const bpm = Math.min(240, Math.max(40, Math.round(Number(input.bpm) || 104)));
  const keyScale = (input.keySignature || 'C minor').trim();
  const audioDuration = Math.min(240, Math.max(15, Math.round(Number(input.durationSeconds) || 60)));

  let caption = (input.prompt || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();

  if (skill.captionGuidance && !caption.toLowerCase().includes(skill.captionGuidance.toLowerCase())) {
    caption = caption ? `${caption}. ${skill.captionGuidance}` : skill.captionGuidance;
  }

  if (skill.includeTempoKeyHints) {
    const lower = caption.toLowerCase();
    const hints: string[] = [];
    if (!/\b\d+\s*bpm\b/.test(lower)) hints.push(`${bpm} BPM`);
    if (keyScale && !lower.includes(keyScale.toLowerCase())) hints.push(keyScale);
    if (hints.length > 0) {
      caption = caption ? `${caption} (${hints.join(', ')})` : hints.join(', ');
    }
  }

  caption = trimAtWordBoundary(caption, skill.maxCaptionChars);

  const rawLyrics = (input.lyrics || '').trim();
  const lyrics = input.instrumental ? '[Instrumental]' : rawLyrics;

  const model = input.modelSettings || {};
  return {
    caption,
    lyrics,
    vocalLanguage: (input.language || 'English').slice(0, 2).toLowerCase(),
    bpm,
    keyScale,
    audioDuration,
    inferenceSteps: model.inferenceSteps ?? skill.inferenceSteps,
    guidanceScale: model.guidanceScale ?? skill.guidanceScale,
    shift: model.shift ?? skill.shift,
    seed: model.seed ?? -1,
  };
}
