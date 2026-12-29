import crypto from 'node:crypto';
import {
  extractModalitiesFromPayload,
  type ModelModality,
} from '../src/utils/modelModalities.js';

export type AceMusicProviderId = 'acemusic' | 'acedata';

export interface AceMusicProviderConfig {
  id: AceMusicProviderId;
  label: string;
  baseUrl: string;
}

export const ACEMUSIC_PROVIDERS: Record<AceMusicProviderId, AceMusicProviderConfig> = {
  acemusic: {
    id: 'acemusic',
    label: 'ACE Music Official (api.acemusic.ai)',
    baseUrl: 'https://api.acemusic.ai',
  },
  acedata: {
    id: 'acedata',
    label: 'Ace Data Cloud (api.acedata.cloud)',
    baseUrl: 'https://api.acedata.cloud',
  },
};

export type AceStepTaskType = 'text2music' | 'cover' | 'repaint' | 'extract';
export type AceStepAudioFormat = 'wav' | 'mp3' | 'flac';

export interface AceMusicModel {
  id: string;
  name: string;
  description: string;
  maxDurationSec?: number;
  capabilities: string[];
  huggingFaceRepo?: string;
  parameters?: string;
  defaultSteps?: number;
  defaultGuidanceScale?: number;
  defaultShift?: number;
  supportsCfg?: boolean;
  supportedTasks?: AceStepTaskType[];
  vramHint?: string;
  tier?: 'xl-turbo' | 'xl-sft' | 'xl-base' | 'cloud';
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
}

/**
 * Official ACE-Step 1.5 XL (4B DiT) model family powering acemusic.ai/create/.
 */
export const ACE_STEP_XL_MODELS: AceMusicModel[] = [
  {
    id: 'acestep-v15-xl-turbo',
    name: 'ACE-Step 1.5 XL Turbo',
    description: 'Distilled 4B DiT model for fast 8-step generation with baked-in guidance (CFG locked to 1.0).',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-turbo',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 8,
    defaultGuidanceScale: 1.0,
    defaultShift: 3.0,
    supportsCfg: false,
    supportedTasks: ['text2music'],
    vramHint: '12–20 GB VRAM',
    tier: 'xl-turbo',
    capabilities: ['Text-to-Music', 'Lyrics', '8-Step Fast'],
    inputModalities: ['text'],
    outputModalities: ['audio'],
  },
  {
    id: 'acestep-v15-xl-sft',
    name: 'ACE-Step 1.5 XL SFT',
    description: 'Supervised fine-tuned 4B DiT model for studio-grade vocal clarity, mix balance, and dynamic phrasing.',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-sft',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7.0,
    defaultShift: 3.0,
    supportsCfg: true,
    supportedTasks: ['text2music'],
    vramHint: '16–24 GB VRAM',
    tier: 'xl-sft',
    capabilities: ['Text-to-Music', 'Lyrics', 'Studio CFG'],
    inputModalities: ['text'],
    outputModalities: ['audio'],
  },
  {
    id: 'acestep-v15-xl-base',
    name: 'ACE-Step 1.5 XL Base',
    description: 'Full foundation 4B DiT model unlocking covers, section repainting, and stem extraction workflows.',
    huggingFaceRepo: 'ACE-Step/acestep-v15-xl-base',
    parameters: '4B DiT',
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7.0,
    defaultShift: 3.0,
    supportsCfg: true,
    supportedTasks: ['text2music', 'cover', 'repaint', 'extract'],
    vramHint: '16–24 GB VRAM',
    tier: 'xl-base',
    capabilities: ['Text-to-Music', 'Cover', 'Repaint', 'Extract'],
    inputModalities: ['text', 'audio'],
    outputModalities: ['audio'],
  },
];

export function isAceStepXlTurbo(modelId: string): boolean {
  return /turbo/i.test(modelId);
}

export interface AceStepGenerateInput {
  model: string;
  prompt: string;
  lyrics: string;
  bpm: number;
  keySignature: string;
  durationSeconds: number;
  language: string;
  taskType?: AceStepTaskType;
  inferenceSteps?: number;
  guidanceScale?: number;
  shift?: number;
  seed?: number;
  thinking?: boolean;
  audioFormat?: AceStepAudioFormat;
  instrumental?: boolean;
}

export function buildAceStepPayload(input: AceStepGenerateInput, aiToken?: string): Record<string, unknown> {
  const model = String(input.model || 'acestep-v15-xl-turbo').trim().slice(0, 120);
  const turbo = isAceStepXlTurbo(model);
  const allowedTasks: AceStepTaskType[] = ['text2music', 'cover', 'repaint', 'extract'];
  const taskType: AceStepTaskType = allowedTasks.includes(input.taskType || 'text2music')
    ? (input.taskType as AceStepTaskType)
    : 'text2music';
  const allowedFormats: AceStepAudioFormat[] = ['wav', 'mp3', 'flac'];
  const audioFormat: AceStepAudioFormat = allowedFormats.includes(input.audioFormat || 'wav')
    ? (input.audioFormat as AceStepAudioFormat)
    : 'wav';

  const defaultSteps = turbo ? 8 : 50;
  const inferenceSteps = Math.min(
    turbo ? 20 : 120,
    Math.max(1, Math.round(Number(input.inferenceSteps) || defaultSteps))
  );
  // ACE-Step 1.5 XL Turbo is guidance-distilled; upstream overrides CFG > 1.0 to 1.0.
  const guidanceScale = turbo
    ? 1.0
    : Math.min(15, Math.max(1, Number(input.guidanceScale) || 7.0));
  const shift = Math.min(8, Math.max(0.5, Number(input.shift) || 3.0));
  const seed = Number.isFinite(Number(input.seed)) ? Math.round(Number(input.seed)) : -1;
  const bpm = Math.min(220, Math.max(40, Math.round(Number(input.bpm) || 104)));
  const audioDuration = Math.min(240, Math.max(10, Number(input.durationSeconds) || 30));
  const caption = String(input.prompt || '').trim().slice(0, 600);
  const lyrics = input.instrumental
    ? '[Instrumental]'
    : String(input.lyrics || '').trim().slice(0, 3000);
  const keyScale = String(input.keySignature || 'A minor').trim().slice(0, 32);
  const vocalLanguage = String(input.language || 'en').trim().slice(0, 16);

  const payload: Record<string, unknown> = {
    model,
    prompt: caption,
    caption,
    lyrics,
    bpm,
    key_scale: keyScale,
    audio_duration: audioDuration,
    vocal_language: vocalLanguage,
    task_type: taskType,
    inference_steps: inferenceSteps,
    guidance_scale: guidanceScale,
    shift,
    seed,
    thinking: input.thinking !== false,
    audio_format: audioFormat,
  };

  if (aiToken) {
    payload.ai_token = aiToken;
  }

  return payload;
}

export interface AceMusicSession {
  token: string;
  providerId: AceMusicProviderId;
  baseUrl: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const ALLOWED_AUDIO_HOST_SUFFIXES = ['.acemusic.ai', '.acedata.cloud'];
const ALLOWED_AUDIO_HOSTS = new Set([
  'acemusic.ai',
  'api.acemusic.ai',
  'cdn.acemusic.ai',
  'storage.acemusic.ai',
  'api.acedata.cloud',
  'cdn.acedata.cloud',
  'acedata.cloud',
]);

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i;

const sessions = new Map<string, AceMusicSession>();

export function pruneExpiredSessions(now = Date.now()): void {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(id);
    }
  }
}

export function createAceMusicSession(
  token: string,
  providerId: AceMusicProviderId,
  baseUrl: string
): { sessionId: string; session: AceMusicSession } {
  const now = Date.now();
  pruneExpiredSessions(now);
  if (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey) sessions.delete(oldestKey);
  }
  const sessionId = crypto.randomBytes(32).toString('hex');
  const session: AceMusicSession = {
    token,
    providerId,
    baseUrl,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(sessionId, session);
  return { sessionId, session };
}

export function getAceMusicSession(sessionId: string | null | undefined): AceMusicSession | null {
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

export function deleteAceMusicSession(sessionId: string | null | undefined): boolean {
  if (!sessionId) return false;
  return sessions.delete(sessionId);
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+([A-Za-z0-9._~+/=-]+)$/);
  return match ? match[1] : null;
}

export function resolveProvider(providerInput: unknown): AceMusicProviderConfig {
  if (providerInput === 'acedata') return ACEMUSIC_PROVIDERS.acedata;
  return ACEMUSIC_PROVIDERS.acemusic;
}

export function isAllowedAudioUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_HOST_REGEX.test(host)) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return false;
    if (ALLOWED_AUDIO_HOSTS.has(host)) return true;
    return ALLOWED_AUDIO_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function normalizeModelsResponse(payload: unknown): AceMusicModel[] {
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const rawList =
    (Array.isArray(record.data) ? record.data : null) ||
    (Array.isArray(record.models) ? record.models : null) ||
    (Array.isArray(payload) ? payload : null) ||
    [];

  const models: AceMusicModel[] = [];
  for (const item of rawList) {
    if (typeof item === 'string' && item.trim()) {
      const id = item.trim();
      const modalities = extractModalitiesFromPayload({ id }, { protocol: 'acestep' });
      models.push({
        id,
        name: id,
        description: 'Online ACE Music model',
        capabilities: ['Text-to-Music', 'Lyrics'],
        inputModalities: modalities.inputModalities,
        outputModalities: modalities.outputModalities,
      });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const id = String(m.id || m.model || m.name || '').trim();
    if (!id) continue;
    const caps = Array.isArray(m.capabilities)
      ? m.capabilities.map(String).slice(0, 6)
      : ['Text-to-Music', 'Lyrics'];
    const modalities = extractModalitiesFromPayload(
      { ...m, id },
      { protocol: 'acestep', supportedTasks: caps }
    );
    models.push({
      id,
      name: String(m.name || m.display_name || id).trim(),
      description: String(m.description || 'Online ACE Music generation model').slice(0, 180),
      maxDurationSec: typeof m.max_duration === 'number' ? m.max_duration : undefined,
      capabilities: caps,
      inputModalities: modalities.inputModalities,
      outputModalities: modalities.outputModalities,
    });
  }
  return models;
}

export interface NormalizedTaskStatus {
  taskId: string;
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  audioUrls: string[];
  error?: string;
  rawStatus?: unknown;
}

export function normalizeTaskResult(taskId: string, payload: unknown): NormalizedTaskStatus {
  const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const dataField = root.data;
  const entry = Array.isArray(dataField)
    ? ((dataField[0] || {}) as Record<string, unknown>)
    : ((dataField && typeof dataField === 'object' ? dataField : root) as Record<string, unknown>);

  const statusVal = entry.status ?? root.status;
  let status: NormalizedTaskStatus['status'] = 'processing';
  if (
    statusVal === 1 ||
    statusVal === 'succeeded' ||
    statusVal === 'success' ||
    statusVal === 'completed' ||
    statusVal === 'done'
  ) {
    status = 'succeeded';
  } else if (statusVal === 2 || statusVal === 'failed' || statusVal === 'error' || statusVal === 'cancelled') {
    status = 'failed';
  } else if (statusVal === 0 || statusVal === 'queued' || statusVal === 'pending') {
    status = 'queued';
  }

  // Extract result audio URLs from common ACE-Step / acemusic response envelopes
  const audioUrls: string[] = [];
  const pushUrl = (candidate: unknown) => {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
      audioUrls.push(candidate.trim());
    }
  };

  if (typeof entry.result === 'string') {
    try {
      const parsedResult = JSON.parse(entry.result) as unknown;
      if (Array.isArray(parsedResult)) {
        for (const r of parsedResult) {
          if (r && typeof r === 'object') {
            const rr = r as Record<string, unknown>;
            pushUrl(rr.file || rr.url || rr.audio_url);
          }
        }
      }
    } catch {
      // ignore non-JSON result string
    }
  } else if (Array.isArray(entry.result)) {
    for (const r of entry.result) {
      if (r && typeof r === 'object') {
        const rr = r as Record<string, unknown>;
        pushUrl(rr.file || rr.url || rr.audio_url);
      }
    }
  }

  pushUrl(entry.audio_url);
  pushUrl(entry.output_url);
  pushUrl(entry.url);
  if (Array.isArray(entry.audio_urls)) {
    for (const u of entry.audio_urls) pushUrl(u);
  }
  if (Array.isArray(entry.files)) {
    for (const f of entry.files) {
      if (typeof f === 'string') pushUrl(f);
      else if (f && typeof f === 'object') {
        const fo = f as Record<string, unknown>;
        pushUrl(fo.url || fo.file || fo.audio_url);
      }
    }
  }

  const errorMsg =
    status === 'failed'
      ? String(entry.error || entry.message || root.error || root.message || 'Generation failed upstream.')
      : undefined;

  return {
    taskId,
    status,
    audioUrls,
    error: errorMsg,
    rawStatus: statusVal,
  };
}

export async function fetchUpstreamModels(baseUrl: string, token: string): Promise<AceMusicModel[]> {
  const cleanBase = baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
  const paths = ['/v1/models', '/models'];
  let lastError = 'Unable to reach ACE Music models endpoint.';

  for (const p of paths) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(`${cleanBase}${p}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 401 || res.status === 403) {
        throw new Error(`Authentication rejected by ${cleanBase} (HTTP ${res.status}). Check your account token.`);
      }

      if (res.ok) {
        const json = (await res.json()) as unknown;
        return normalizeModelsResponse(json);
      }

      if (res.status === 404) {
        lastError = `Endpoint ${p} returned 404 on ${cleanBase}.`;
        continue;
      }

      const rawText = (await res.text().catch(() => '')).slice(0, 400);
      let friendlyMsg = rawText;
      try {
        const parsed = JSON.parse(rawText) as { error?: { message?: string } | string; message?: string };
        if (typeof parsed.error === 'object' && parsed.error?.message) friendlyMsg = parsed.error.message;
        else if (typeof parsed.error === 'string') friendlyMsg = parsed.error;
        else if (parsed.message) friendlyMsg = parsed.message;
      } catch {
        // leave rawText
      }
      lastError = `Upstream HTTP ${res.status}${friendlyMsg ? `: ${friendlyMsg}` : ''}`;
      if (res.status === 410) {
        throw new Error(lastError);
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      if (
        err instanceof Error &&
        (err.message.startsWith('Authentication rejected') || err.message.startsWith('Upstream HTTP 410'))
      ) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = `Request timed out connecting to ${cleanBase}.`;
      } else {
        lastError = err instanceof Error ? err.message : 'Network error reaching ACE Music API.';
      }
    }
  }

  throw new Error(lastError);
}

export function resolveActiveCredentials(authHeader: string | undefined): {
  token: string;
  baseUrl: string;
  source: 'session' | 'env';
  providerId: AceMusicProviderId;
} | null {
  const sessionId = extractBearerToken(authHeader);
  const session = getAceMusicSession(sessionId);
  if (session) {
    return {
      token: session.token,
      baseUrl: session.baseUrl,
      source: 'session',
      providerId: session.providerId,
    };
  }

  const envKey = process.env.ACEMUSIC_API_KEY?.trim();
  if (envKey) {
    const rawBase = process.env.ACEMUSIC_API_BASE?.trim() || ACEMUSIC_PROVIDERS.acemusic.baseUrl;
    const providerId: AceMusicProviderId = rawBase.includes('acedata.cloud') ? 'acedata' : 'acemusic';
    return {
      token: envKey,
      baseUrl: rawBase.replace(/\/+$/, ''),
      source: 'env',
      providerId,
    };
  }

  return null;
}
