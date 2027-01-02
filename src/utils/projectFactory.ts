import { StudioProject, StudioTrack } from '../types/studio';
import { CreationMode } from '../types/library';
import {
  DEFAULT_FX,
  createDemoProject,
  createFlatParameters,
} from '../data/demoProject';
import { chordSymbolToMidi, generateId } from './music';
import {
  StudioSyncState,
  SyncModelEntry,
  getModelsForRole,
  normalizeBaseForOpenAi,
  providerTokenKey,
} from '../types/studioSync';
import {
  type RoleSkillsOverrides,
  resolveRoleSystemPrompt,
} from './roleSkills';

export interface CreateSongInput {
  mode: 'blank' | 'demo' | 'idea-simple' | 'idea-custom';
  title?: string;
  prompt?: string;
  lyrics?: string;
  style?: string;
  bpm?: number;
  keySignature?: string;
  instrumental?: boolean;
  moodTag?: string;
  defaultBpm?: number;
  defaultKey?: string;
  /** Optional configured text model + runtime tokens for AI starter drafting. */
  syncState?: StudioSyncState;
  runtimeTokens?: Record<string, string>;
  byokSessionId?: string | null;
}

export interface CreateSongResult {
  project: StudioProject;
  creationMode: CreationMode;
  ideaPrompt?: string;
  stylePrompt?: string;
  lyricsDraft: string;
  usedAiModel: boolean;
  notice: string;
  targetView: 'write' | 'studio';
}

interface MoodPreset {
  bpm: number;
  keySignature: string;
  chords: string[];
  style: string;
}

const MOOD_PRESETS: Record<string, MoodPreset> = {
  'dream pop': {
    bpm: 102,
    keySignature: 'F major',
    chords: ['Fmaj7', 'Am7', 'Dm7', 'Bbmaj7'],
    style: 'dream pop, lush synth pads, airy intimate vocals, shimmering reverb',
  },
  'lo-fi': {
    bpm: 84,
    keySignature: 'D minor',
    chords: ['Dm7', 'Gm7', 'C7', 'Fmaj7'],
    style: 'lo-fi chill, warm Rhodes keys, soft vinyl texture, gentle mellow groove',
  },
  synthwave: {
    bpm: 118,
    keySignature: 'A minor',
    chords: ['Am', 'F', 'C', 'G'],
    style: 'synthwave, retro analog arpeggios, punchy snare, neon midnight atmosphere',
  },
  indie: {
    bpm: 122,
    keySignature: 'G major',
    chords: ['G', 'Em7', 'Cadd9', 'D'],
    style: 'indie rock, bright acoustic guitar, driving rhythm, emotional lead vocal',
  },
  ballad: {
    bpm: 74,
    keySignature: 'C major',
    chords: ['C', 'G/B', 'Am7', 'Fmaj7'],
    style: 'piano ballad, expressive dynamic lead vocal, soft strings swell',
  },
  'hip-hop': {
    bpm: 94,
    keySignature: 'E minor',
    chords: ['Em7', 'Bm7', 'C', 'D'],
    style: 'melodic hip-hop, crisp hi-hats, deep sub bass, nocturnal atmosphere',
  },
};

function deriveTitleFromIdea(prompt: string, fallback = 'Untitled Song'): string {
  const cleaned = prompt
    .replace(/[^\w\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(' ').slice(0, 5);
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function pickMoodPreset(prompt: string, moodTag?: string): MoodPreset | null {
  const haystack = `${moodTag || ''} ${prompt}`.toLowerCase();
  for (const [key, preset] of Object.entries(MOOD_PRESETS)) {
    if (haystack.includes(key)) return preset;
  }
  return null;
}

function buildStarterLyrics(prompt: string, instrumental?: boolean): string {
  if (instrumental) return '[Instrumental]\n(Arrange chords, synth motifs, and drum groove in Studio.)';
  const cleanPrompt = prompt.trim();
  const briefLine = cleanPrompt ? `# Song idea: ${cleanPrompt}\n\n` : '';
  return [
    `${briefLine}[Verse 1]`,
    cleanPrompt ? `${cleanPrompt.slice(0, 72)}` : 'Start your opening image here...',
    '',
    '[Chorus]',
    'Write your central hook line here...',
    '',
    '[Bridge]',
    'Add a contrast or lift before the final chorus...',
  ].join('\n');
}

function createStarterProjectStructure(options: {
  name: string;
  bpm: number;
  keySignature: string;
  chords: string[];
  instrumental?: boolean;
}): StudioProject {
  const now = new Date().toISOString();
  const projectId = generateId('proj');
  const vocalTrackId = generateId('trk');
  const vocalClipId = generateId('clip');
  const keysTrackId = generateId('trk');
  const keysClipId = generateId('clip');

  const chordBlocks = options.chords.map((symbol, idx) => ({
    id: generateId('ch'),
    symbol,
    startBeat: idx * 4,
    durationBeats: 4,
  }));

  const keyNotes = chordBlocks.flatMap((block) =>
    chordSymbolToMidi(block.symbol, 3).map((pitch, nIdx) => ({
      id: generateId('n'),
      pitch,
      startBeat: block.startBeat + (nIdx === 0 ? 0 : 0.05),
      durationBeats: 3.75,
      lyric: '',
      velocity: 0.6,
      vibratoDepth: 0,
    }))
  );

  const tracks: StudioTrack[] = [];

  if (!options.instrumental) {
    tracks.push({
      id: vocalTrackId,
      name: 'Lead Vocal',
      kind: 'vocal',
      voiceId: 'elena-soprano',
      voiceMix: { secondaryVoiceId: null, blend: 0 },
      language: 'English',
      color: '#10B981',
      volume: 0.85,
      pan: 0,
      muted: false,
      solo: false,
      unison: false,
      breathOffset: 0,
      tensionOffset: 0,
      fx: { ...DEFAULT_FX },
      clips: [
        {
          id: vocalClipId,
          trackId: vocalTrackId,
          name: 'Vocal Guide',
          startBeat: 0,
          durationBeats: 16,
          color: '#10B981',
          notes: [],
          parameters: createFlatParameters(16),
          pitchCurve: [],
        },
      ],
    });
  }

  tracks.push({
    id: keysTrackId,
    name: 'Warm Keys',
    kind: 'instrument',
    voiceId: 'warm-keys',
    voiceMix: { secondaryVoiceId: null, blend: 0 },
    language: 'MIDI',
    color: '#38BDF8',
    volume: 0.72,
    pan: 0,
    muted: false,
    solo: false,
    unison: false,
    breathOffset: 0,
    tensionOffset: 0,
    fx: { ...DEFAULT_FX, reverb: 0.22, delay: 0.08 },
    clips: [
      {
        id: keysClipId,
        trackId: keysTrackId,
        name: 'Chord Sketch',
        startBeat: 0,
        durationBeats: 16,
        color: '#38BDF8',
        notes: keyNotes,
        parameters: createFlatParameters(16),
        pitchCurve: [],
      },
    ],
  });

  return {
    id: projectId,
    name: options.name,
    bpm: Math.min(220, Math.max(40, Math.round(options.bpm))),
    timeSignature: [4, 4],
    keySignature: options.keySignature,
    totalBars: 8,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 16,
    masterVolume: 0.85,
    chords: chordBlocks,
    tracks,
    updatedAt: now,
  };
}

function findConfiguredLyricsModel(syncState?: StudioSyncState): SyncModelEntry | null {
  if (!syncState) return null;
  const compatible = getModelsForRole(syncState.models, 'lyrics');
  if (syncState.activeLyricsModelId) {
    const active = compatible.find((m) => m.id === syncState.activeLyricsModelId);
    if (active) return active;
  }
  return compatible[0] || null;
}

async function tryDraftLyricsWithModel(
  model: SyncModelEntry,
  prompt: string,
  bpm: number,
  keySignature: string,
  runtimeTokens: Record<string, string>,
  byokSessionId?: string | null,
  roleSkills?: RoleSkillsOverrides
): Promise<string | null> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 10000);
  try {
    const modelOverride = model.settings?.systemPromptOverride?.trim() || undefined;
    const sysPrompt = resolveRoleSystemPrompt('lyrics', {
      overrides: roleSkills,
      subSkill: 'default',
      modelOverride,
    });
    const userPrompt = `Write lyrics for a song at ${bpm} BPM in ${keySignature}. Song idea: ${prompt}`;

    if (model.protocol === 'byok-proxy') {
      const res = await fetch('/api/studio-sync/text', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(byokSessionId ? { Authorization: `Bearer ${byokSessionId}` } : {}),
        },
        body: JSON.stringify({
          mode: 'lyrics',
          prompt,
          bpm,
          keySignature,
          customSkill: roleSkills?.lyrics,
          modelOverride,
          providerId: model.byokProviderId || (model.source === 'server-gemini' ? 'server-gemini' : 'auto'),
          modelId: model.modelId,
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { text?: string };
      return data.text?.trim() || null;
    }

    if (!model.endpointUrl) return null;
    const token =
      (model.customProviderId ? runtimeTokens[providerTokenKey(model.customProviderId)] : '') ||
      runtimeTokens[model.id] ||
      '';

    if (model.protocol === 'ollama') {
      const res = await fetch(`${model.endpointUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model.modelId,
          prompt: `${sysPrompt}\n\n${userPrompt}`,
          stream: false,
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { response?: string };
      return data.response?.trim() || null;
    }

    const res = await fetch(`${normalizeBaseForOpenAi(model.endpointUrl)}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        model: model.modelId,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 480,
        temperature: 0.75,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Lock 2: Single shared creation engine used by BOTH Home ("Create Song")
 * and Projects ("+ New Project" sheet).
 * Deterministic and instant with zero error wall when no AI model is configured.
 */
export async function createSongProject(input: CreateSongInput): Promise<CreateSongResult> {
  const defaultBpm = input.defaultBpm || 112;
  const defaultKey = input.defaultKey || 'A minor';

  if (input.mode === 'demo') {
    const demo = createDemoProject();
    demo.id = generateId('proj');
    demo.updatedAt = new Date().toISOString();
    return {
      project: demo,
      creationMode: 'demo',
      lyricsDraft: '',
      usedAiModel: false,
      notice: `Loaded starter demo "${demo.name}".`,
      targetView: 'studio',
    };
  }

  if (input.mode === 'blank') {
    const project = createStarterProjectStructure({
      name: input.title?.trim() || 'Untitled Session',
      bpm: input.bpm || defaultBpm,
      keySignature: input.keySignature || defaultKey,
      chords: ['Am', 'F', 'C', 'G'],
    });
    return {
      project,
      creationMode: 'blank',
      lyricsDraft: '',
      usedAiModel: false,
      notice: `Created blank session "${project.name}".`,
      targetView: 'studio',
    };
  }

  // Idea-Simple or Idea-Custom flow
  const rawPrompt = (input.prompt || '').trim();
  const preset = pickMoodPreset(rawPrompt, input.moodTag);
  const bpm = input.bpm || preset?.bpm || defaultBpm;
  const keySignature = input.keySignature || preset?.keySignature || defaultKey;
  const stylePrompt =
    (input.style || '').trim() ||
    preset?.style ||
    (input.moodTag ? `${input.moodTag}, polished vocal production` : '');
  const title = input.title?.trim() || deriveTitleFromIdea(rawPrompt || input.moodTag || '', 'New Song Idea');

  const project = createStarterProjectStructure({
    name: title,
    bpm,
    keySignature,
    chords: preset?.chords || ['Am', 'F', 'C', 'G'],
    instrumental: input.instrumental,
  });

  // Preserve custom lyrics verbatim when provided
  if (input.mode === 'idea-custom' && input.lyrics?.trim()) {
    return {
      project,
      creationMode: 'deterministic-no-model',
      ideaPrompt: rawPrompt || undefined,
      stylePrompt: stylePrompt || undefined,
      lyricsDraft: input.lyrics.trim(),
      usedAiModel: false,
      notice: `Created "${project.name}" with your lyrics ready in Write.`,
      targetView: input.instrumental ? 'studio' : 'write',
    };
  }

  // Optionally ask configured model if non-instrumental & prompt present
  const model = !input.instrumental && rawPrompt ? findConfiguredLyricsModel(input.syncState) : null;
  if (model) {
    const generated = await tryDraftLyricsWithModel(
      model,
      rawPrompt,
      bpm,
      keySignature,
      input.runtimeTokens || {},
      input.byokSessionId,
      input.syncState?.roleSkills
    );
    if (generated) {
      return {
        project,
        creationMode: 'idea-ai',
        ideaPrompt: rawPrompt,
        stylePrompt: stylePrompt || undefined,
        lyricsDraft: generated,
        usedAiModel: true,
        notice: `Created "${project.name}" with starter lyrics from ${model.name}.`,
        targetView: 'write',
      };
    }
  }

  // Deterministic offline no-model fallback (never blocks or throws an API-key wall)
  return {
    project,
    creationMode: 'deterministic-no-model',
    ideaPrompt: rawPrompt || undefined,
    stylePrompt: stylePrompt || undefined,
    lyricsDraft: buildStarterLyrics(rawPrompt, input.instrumental),
    usedAiModel: false,
    notice: input.instrumental
      ? `Created instrumental starter "${project.name}" in Studio.`
      : 'Created starter session — no AI model connected. Edit lyrics in Write or connect a model in Settings.',
    targetView: input.instrumental ? 'studio' : 'write',
  };
}
