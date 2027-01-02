import { ByokProviderId } from './byok';
import {
  extractModalitiesFromPayload,
  isModelCompatibleWithRole,
  resolveModelModalities,
  sanitizeModalityList,
  type ModelModality,
} from '../utils/modelModalities';
import {
  type RoleSkillsOverrides,
  sanitizeRoleSkills,
} from '../utils/roleSkills';

export type SyncCapability = 'lyrics' | 'style' | 'music';
export type SyncModelSource = 'local' | 'byok' | 'server-gemini';
export type SyncProtocol = 'openai-compat' | 'ollama' | 'acestep-api' | 'byok-proxy';

export interface LocalModelSettings {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxTokens?: number;
  repeatPenalty?: number;
  contextWindow?: number;
  seed?: number;
  systemPromptOverride?: string;
  /** Audio synthesis tuning for ACE-Step Music API models */
  inferenceSteps?: number;
  guidanceScale?: number;
  shift?: number;
}

export const DEFAULT_LOCAL_TEXT_SETTINGS: Required<
  Pick<
    LocalModelSettings,
    'temperature' | 'topP' | 'topK' | 'maxTokens' | 'repeatPenalty' | 'contextWindow' | 'seed'
  >
> = {
  temperature: 0.75,
  topP: 0.9,
  topK: 40,
  maxTokens: 1024,
  repeatPenalty: 1.1,
  contextWindow: 4096,
  seed: -1,
};

export const DEFAULT_LOCAL_MUSIC_SETTINGS: Required<
  Pick<LocalModelSettings, 'inferenceSteps' | 'guidanceScale' | 'shift' | 'seed'>
> = {
  inferenceSteps: 8,
  guidanceScale: 1.0,
  shift: 3.0,
  seed: -1,
};

export interface DiscoveredModelOption {
  id: string;
  name: string;
  contextLength?: number;
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
}

/**
 * Non-secret metadata for a user-added BYOK provider endpoint (Base URL + discovered models).
 * The API key itself is stored strictly in React in-memory state keyed by `providerTokenKey(id)`.
 */
export interface ByokCustomProvider {
  id: string;
  label: string;
  baseUrl: string;
  protocol: 'openai-compat' | 'acestep-api';
  models: DiscoveredModelOption[];
  addedAt: number;
}

export function providerTokenKey(providerId: string): string {
  return `provider::${providerId}`;
}

export interface SyncModelEntry {
  id: string;
  name: string;
  modelId: string;
  source: SyncModelSource;
  protocol: SyncProtocol;
  capabilities: SyncCapability[];
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
  /** Used for local direct calls and custom BYOK Base URL calls. Never sent to backend proxy. */
  endpointUrl?: string;
  /** Used when source === 'byok' referencing Settings vault provider. */
  byokProviderId?: ByokProviderId;
  /** Used when source === 'byok' referencing a Studio Sync Base URL + Key provider. */
  customProviderId?: string;
  /** Non-secret indicator; actual token stays in memory state only. */
  requiresToken?: boolean;
  /** Per-model inference parameters (temperature, topP, maxTokens, steps, CFG, shift, etc.). */
  settings?: LocalModelSettings;
  addedAt: number;
}

export interface LyricSnapshot {
  id: string;
  label: string;
  lyrics: string;
  createdAt: number;
}

export interface StudioSyncState {
  models: SyncModelEntry[];
  byokProviders: ByokCustomProvider[];
  activeLyricsModelId: string | null;
  activeStyleModelId: string | null;
  activeMusicModelId: string | null;
  moodTheme: string;
  stylePrompt: string;
  lyrics: string;
  instrumental: boolean;
  durationSeconds: number;
  language: string;
  audioFormat: 'wav' | 'mp3' | 'flac';
  lyricSnapshots: LyricSnapshot[];
  roleSkills?: RoleSkillsOverrides;
}

export const STUDIO_SYNC_STORAGE_KEY = 'acestudio-studio-sync-v1';

export const DEFAULT_STUDIO_SYNC_STATE: StudioSyncState = {
  models: [],
  byokProviders: [],
  activeLyricsModelId: null,
  activeStyleModelId: null,
  activeMusicModelId: null,
  moodTheme: 'late-night synth-pop anthem about finding clarity after the rain',
  stylePrompt: '',
  lyrics: '',
  instrumental: false,
  durationSeconds: 60,
  language: 'English',
  audioFormat: 'wav',
  lyricSnapshots: [],
};

/**
 * Validates user-supplied direct-browser endpoint URLs (local or BYOK Base URL).
 * Rejects non-http(s) schemes and embedded URL credentials.
 */
export function sanitizeEndpointUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function normalizeBaseForOpenAi(endpointUrl: string): string {
  const cleaned = endpointUrl.replace(/\/+$/, '');
  if (/\/v1$/i.test(cleaned)) return cleaned;
  return `${cleaned}/v1`;
}

export function normalizeBaseForAceStep(endpointUrl: string): string {
  return endpointUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
}

export function inferProviderLabelFromUrl(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host.includes('openai.com')) return 'OpenAI';
    if (host.includes('openrouter.ai')) return 'OpenRouter';
    if (host.includes('anthropic.com')) return 'Anthropic';
    if (host.includes('groq.com')) return 'Groq';
    if (host.includes('deepseek.com')) return 'DeepSeek';
    if (host.includes('mistral.ai')) return 'Mistral';
    if (host.includes('together.xyz')) return 'Together AI';
    if (host.includes('x.ai')) return 'xAI';
    if (host.includes('fireworks.ai')) return 'Fireworks';
    if (host.includes('perplexity.ai')) return 'Perplexity';
    if (host.includes('acedata.cloud')) return 'Ace Data Cloud';
    if (host.includes('googleapis.com')) return 'Google Gemini';
    return host.replace(/^api\./, '');
  } catch {
    return 'Custom Provider';
  }
}

export function clampLocalSettings(raw: unknown): LocalModelSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: LocalModelSettings = {};
  const num = (val: unknown, min: number, max: number): number | undefined => {
    const n = Number(val);
    if (!Number.isFinite(n)) return undefined;
    return Math.min(max, Math.max(min, n));
  };

  if (r.temperature !== undefined) out.temperature = num(r.temperature, 0, 2);
  if (r.topP !== undefined) out.topP = num(r.topP, 0.05, 1);
  if (r.topK !== undefined) {
    const v = num(r.topK, 0, 200);
    if (v !== undefined) out.topK = Math.round(v);
  }
  if (r.maxTokens !== undefined) {
    const v = num(r.maxTokens, 64, 16384);
    if (v !== undefined) out.maxTokens = Math.round(v);
  }
  if (r.repeatPenalty !== undefined) out.repeatPenalty = num(r.repeatPenalty, 0.8, 2);
  if (r.contextWindow !== undefined) {
    const v = num(r.contextWindow, 512, 131072);
    if (v !== undefined) out.contextWindow = Math.round(v);
  }
  if (r.seed !== undefined && Number.isFinite(Number(r.seed))) {
    out.seed = Math.round(Number(r.seed));
  }
  if (typeof r.systemPromptOverride === 'string' && r.systemPromptOverride.trim()) {
    out.systemPromptOverride = r.systemPromptOverride.trim().slice(0, 1200);
  }
  if (r.inferenceSteps !== undefined) {
    const v = num(r.inferenceSteps, 1, 120);
    if (v !== undefined) out.inferenceSteps = Math.round(v);
  }
  if (r.guidanceScale !== undefined) out.guidanceScale = num(r.guidanceScale, 1, 15);
  if (r.shift !== undefined) out.shift = num(r.shift, 0.5, 8);

  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Parses model discovery responses from OpenAI-compatible (/v1/models),
 * Ollama (/api/tags), or ACE-Step servers.
 */
export function normalizeDiscoveredModels(
  protocol: Exclude<SyncProtocol, 'byok-proxy'>,
  payload: unknown
): DiscoveredModelOption[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const detectionProtocol = protocol === 'acestep-api' ? 'acestep' : protocol;

  if (protocol === 'ollama') {
    const list = Array.isArray(root.models) ? root.models : [];
    const results: DiscoveredModelOption[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.name || rec.model || '').trim();
      if (!id) continue;
      const modalities = extractModalitiesFromPayload({ ...rec, id }, { protocol: 'ollama' });
      results.push({
        id,
        name: id,
        inputModalities: modalities.inputModalities,
        outputModalities: modalities.outputModalities,
      });
    }
    return results;
  }

  const list =
    (Array.isArray(root.data) ? root.data : null) ||
    (Array.isArray(root.models) ? root.models : null) ||
    (Array.isArray(payload) ? payload : null) ||
    [];

  const seen = new Set<string>();
  const results: DiscoveredModelOption[] = [];
  for (const item of list) {
    if (typeof item === 'string') {
      const id = item.trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        const modalities = extractModalitiesFromPayload({ id }, { protocol: detectionProtocol });
        results.push({
          id,
          name: id,
          inputModalities: modalities.inputModalities,
          outputModalities: modalities.outputModalities,
        });
      }
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id || rec.model || rec.name || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const contextLength =
      typeof rec.context_length === 'number'
        ? rec.context_length
        : typeof rec.context_window === 'number'
          ? rec.context_window
          : undefined;
    const modalities = extractModalitiesFromPayload({ ...rec, id }, { protocol: detectionProtocol });
    results.push({
      id,
      name: String(rec.display_name || rec.name || id).trim(),
      contextLength,
      inputModalities: modalities.inputModalities,
      outputModalities: modalities.outputModalities,
    });
  }
  return results;
}

/**
 * Sanitizes persisted Studio Sync config so secrets/tokens are never retained
 * even if someone manually edits localStorage. Also migrates legacy 'custom-api'
 * entries cleanly into 'byok'.
 */
export function parseStudioSyncState(raw: unknown): StudioSyncState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STUDIO_SYNC_STATE };
  const rec = raw as Record<string, unknown>;
  const validCaps = new Set<SyncCapability>(['lyrics', 'style', 'music']);
  const validProtocols = new Set<SyncProtocol>(['openai-compat', 'ollama', 'acestep-api', 'byok-proxy']);
  const validFormats = new Set(['wav', 'mp3', 'flac']);

  const byokProviders: ByokCustomProvider[] = [];
  if (Array.isArray(rec.byokProviders)) {
    for (const item of rec.byokProviders) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const id = String(p.id || '').trim();
      const baseUrl = typeof p.baseUrl === 'string' ? sanitizeEndpointUrl(p.baseUrl) : null;
      const protocol = p.protocol === 'acestep-api' ? 'acestep-api' : 'openai-compat';
      if (!id || !baseUrl) continue;
      const modelsRaw = Array.isArray(p.models) ? p.models : [];
      const models: DiscoveredModelOption[] = [];
      for (const m of modelsRaw) {
        if (!m || typeof m !== 'object') continue;
        const mo = m as Record<string, unknown>;
        const mid = String(mo.id || '').trim();
        if (!mid) continue;
        const modSpec = resolveModelModalities(
          mo.inputModalities,
          mo.outputModalities,
          mid,
          { protocol: protocol === 'acestep-api' ? 'acestep' : protocol }
        );
        models.push({
          id: mid.slice(0, 160),
          name: String(mo.name || mid).trim().slice(0, 160),
          contextLength: typeof mo.contextLength === 'number' ? mo.contextLength : undefined,
          inputModalities: modSpec.inputModalities,
          outputModalities: modSpec.outputModalities,
        });
      }
      // Explicit field whitelist guarantees no apiKey/token is ever stored
      byokProviders.push({
        id: id.slice(0, 80),
        label: String(p.label || inferProviderLabelFromUrl(baseUrl)).trim().slice(0, 60),
        baseUrl,
        protocol,
        models,
        addedAt: Number(p.addedAt) || Date.now(),
      });
    }
  }

  const models: SyncModelEntry[] = [];
  if (Array.isArray(rec.models)) {
    for (const item of rec.models) {
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      const id = String(m.id || '').trim();
      const name = String(m.name || '').trim();
      const modelId = String(m.modelId || '').trim();
      const rawSource = String(m.source || '');
      const source: SyncModelSource | null =
        rawSource === 'custom-api'
          ? 'byok'
          : rawSource === 'local' || rawSource === 'byok' || rawSource === 'server-gemini'
            ? rawSource
            : null;
      const protocol = String(m.protocol || '') as SyncProtocol;
      if (!id || !name || !modelId || !source || !validProtocols.has(protocol)) {
        continue;
      }
      const capsRaw = Array.isArray(m.capabilities) ? m.capabilities : [];
      const capabilities = Array.from(
        new Set(capsRaw.map(String).filter((c): c is SyncCapability => validCaps.has(c as SyncCapability)))
      );
      if (capabilities.length === 0) continue;

      const endpointUrl =
        typeof m.endpointUrl === 'string' && sanitizeEndpointUrl(m.endpointUrl)
          ? sanitizeEndpointUrl(m.endpointUrl)!
          : undefined;

      const fallbackOut: ModelModality[] =
        protocol === 'acestep-api' || (capabilities.length === 1 && capabilities[0] === 'music')
          ? ['audio']
          : ['text'];
      const inferredMod = resolveModelModalities(
        undefined,
        undefined,
        modelId,
        {
          providerId: typeof m.byokProviderId === 'string' ? m.byokProviderId : undefined,
          protocol: protocol === 'acestep-api' ? 'acestep' : protocol,
        }
      );
      const inputModalities = Array.isArray(m.inputModalities)
        ? sanitizeModalityList(m.inputModalities, inferredMod.inputModalities)
        : inferredMod.inputModalities;
      const outputModalities = Array.isArray(m.outputModalities)
        ? sanitizeModalityList(m.outputModalities, fallbackOut)
        : protocol === 'acestep-api'
          ? ['audio' as ModelModality]
          : inferredMod.outputModalities;

      // Explicit field whitelist guarantees no apiKey/token is ever rehydrated from storage
      models.push({
        id,
        name: name.slice(0, 80),
        modelId: modelId.slice(0, 160),
        source,
        protocol,
        capabilities,
        inputModalities,
        outputModalities,
        endpointUrl,
        byokProviderId:
          source === 'byok' && typeof m.byokProviderId === 'string'
            ? (m.byokProviderId as ByokProviderId)
            : undefined,
        customProviderId:
          source === 'byok' && typeof m.customProviderId === 'string'
            ? m.customProviderId.slice(0, 80)
            : undefined,
        requiresToken: Boolean(m.requiresToken),
        settings: clampLocalSettings(m.settings),
        addedAt: Number(m.addedAt) || Date.now(),
      });
    }
  }

  const audioFormat = validFormats.has(String(rec.audioFormat))
    ? (String(rec.audioFormat) as 'wav' | 'mp3' | 'flac')
    : 'wav';

  const lyricSnapshots: LyricSnapshot[] = [];
  if (Array.isArray(rec.lyricSnapshots)) {
    for (const item of rec.lyricSnapshots.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const snap = item as Record<string, unknown>;
      const id = String(snap.id || '').trim().slice(0, 64);
      const label = String(snap.label || 'Draft').trim().slice(0, 60);
      const lyrics = typeof snap.lyrics === 'string' ? snap.lyrics.slice(0, 8000) : '';
      if (!id || !lyrics.trim()) continue;
      lyricSnapshots.push({ id, label, lyrics, createdAt: Number(snap.createdAt) || Date.now() });
    }
  }

  return {
    models,
    byokProviders,
    activeLyricsModelId: typeof rec.activeLyricsModelId === 'string' ? rec.activeLyricsModelId : null,
    activeStyleModelId: typeof rec.activeStyleModelId === 'string' ? rec.activeStyleModelId : null,
    activeMusicModelId: typeof rec.activeMusicModelId === 'string' ? rec.activeMusicModelId : null,
    moodTheme:
      typeof rec.moodTheme === 'string' ? rec.moodTheme.slice(0, 500) : DEFAULT_STUDIO_SYNC_STATE.moodTheme,
    stylePrompt: typeof rec.stylePrompt === 'string' ? rec.stylePrompt.slice(0, 2000) : '',
    lyrics: typeof rec.lyrics === 'string' ? rec.lyrics.slice(0, 8000) : '',
    instrumental: Boolean(rec.instrumental),
    durationSeconds: Math.min(240, Math.max(15, Number(rec.durationSeconds) || 60)),
    language: typeof rec.language === 'string' ? rec.language.slice(0, 32) : 'English',
    audioFormat,
    lyricSnapshots,
    roleSkills: sanitizeRoleSkills(rec.roleSkills),
  };
}

export function loadStudioSyncState(): StudioSyncState {
  try {
    const raw = localStorage.getItem(STUDIO_SYNC_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDIO_SYNC_STATE };
    return parseStudioSyncState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_STUDIO_SYNC_STATE };
  }
}

export function saveStudioSyncState(state: StudioSyncState): void {
  try {
    localStorage.setItem(STUDIO_SYNC_STORAGE_KEY, JSON.stringify(parseStudioSyncState(state)));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function extractAudioUrlFromResponse(payload: unknown, baseUrl: string): string | null {
  const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const dataField = root.data;
  const entry = Array.isArray(dataField)
    ? ((dataField[0] || {}) as Record<string, unknown>)
    : ((dataField && typeof dataField === 'object' ? dataField : root) as Record<string, unknown>);

  const candidates: unknown[] = [entry.audio_url, entry.output_url, entry.url];
  if (Array.isArray(entry.audio_urls)) candidates.push(...entry.audio_urls);
  if (Array.isArray(entry.files)) {
    for (const f of entry.files) {
      if (typeof f === 'string') candidates.push(f);
      else if (f && typeof f === 'object') {
        const fo = f as Record<string, unknown>;
        candidates.push(fo.url, fo.file, fo.audio_url);
      }
    }
  }
  if (Array.isArray(entry.result)) {
    for (const r of entry.result) {
      if (r && typeof r === 'object') {
        const ro = r as Record<string, unknown>;
        candidates.push(ro.file, ro.url, ro.audio_url);
      }
    }
  } else if (typeof entry.result === 'string') {
    try {
      const parsed = JSON.parse(entry.result) as unknown;
      if (Array.isArray(parsed)) {
        for (const r of parsed) {
          if (r && typeof r === 'object') {
            const ro = r as Record<string, unknown>;
            candidates.push(ro.file, ro.url, ro.audio_url);
          }
        }
      }
    } catch {
      // ignore non-JSON
    }
  }

  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const trimmed = c.trim();
    if (!trimmed) continue;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/')) {
      return `${normalizeBaseForAceStep(baseUrl)}${trimmed}`;
    }
  }
  return null;
}

export function getModelsForRole(
  models: SyncModelEntry[],
  role: SyncCapability
): SyncModelEntry[] {
  return models.filter((m) => {
    if (!m.capabilities.includes(role)) return false;
    return isModelCompatibleWithRole(m, role, {
      providerId: m.byokProviderId,
      protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
    });
  });
}

/**
 * Ranks configured ACE-Step music generator entries for Auto-Route by Capability,
 * filtering out entries incompatible with audio output or missing runtime credentials/URLs.
 */
export function rankMusicAutoCandidates(
  models: SyncModelEntry[],
  hasTokenFn: (model: SyncModelEntry) => boolean,
  requireAudioInput = false
): SyncModelEntry[] {
  const usable = getModelsForRole(models, 'music').filter((m) => {
    if (m.protocol !== 'acestep-api' || !m.endpointUrl) return false;
    if (m.requiresToken && !hasTokenFn(m)) return false;
    if (requireAudioInput && !(m.inputModalities || []).includes('audio')) return false;
    return true;
  });

  const scoreModel = (m: SyncModelEntry): number => {
    const id = m.modelId.toLowerCase();
    let score = m.source === 'local' ? 10 : 5;
    if (requireAudioInput) {
      if (id.includes('base')) score += 40;
    } else if (id.includes('turbo')) {
      score += 40;
    } else if (id.includes('sft')) {
      score += 30;
    } else if (id.includes('base')) {
      score += 20;
    }
    return score;
  };

  return [...usable].sort((a, b) => scoreModel(b) - scoreModel(a) || a.name.localeCompare(b.name));
}

