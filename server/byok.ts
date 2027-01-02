import crypto from 'node:crypto';
import {
  extractModalitiesFromPayload,
  inferModelModalities,
  type ModelModality,
} from '../src/utils/modelModalities.js';

export type ByokProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'mistral'
  | 'deepseek'
  | 'together'
  | 'xai'
  | 'cohere'
  | 'fireworks'
  | 'cerebras'
  | 'sambanova'
  | 'deepinfra'
  | 'novita'
  | 'nebius'
  | 'nvidia'
  | 'huggingface'
  | 'moonshot'
  | 'zai'
  | 'qwen'
  | 'siliconflow'
  | 'venice'
  | 'hyperbolic'
  | 'minimax';

export type ByokProtocol = 'openai' | 'anthropic' | 'gemini';

export interface ByokProviderMeta {
  id: ByokProviderId;
  name: string;
  protocol: ByokProtocol;
  baseUrl: string;
  docsUrl: string;
  keyHint: string;
  description: string;
}

export interface ByokModelInfo {
  id: string;
  name: string;
  providerId: ByokProviderId;
  contextLength?: number;
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
}

export interface ByokStoredKey {
  providerId: ByokProviderId;
  apiKey: string;
  keyPreview: string;
  models: ByokModelInfo[];
  connectedAt: number;
  lastError?: string;
}

export interface ByokSessionVault {
  createdAt: number;
  expiresAt: number;
  keys: Map<ByokProviderId, ByokStoredKey>;
}

/**
 * Strict server-side provider allowlist. Outbound requests are restricted solely
 * to these verified HTTPS API origins, eliminating open-proxy / SSRF risk.
 */
export const BYOK_PROVIDERS: Record<ByokProviderId, ByokProviderMeta> = {
  openai: {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    docsUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'sk-...',
    description: 'GPT-4.1, GPT-4o, o3, and o4-mini models',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'sk-ant-...',
    description: 'Claude Sonnet, Opus, and Haiku models',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    docsUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'AIza...',
    description: 'Gemini 2.5 Pro, Flash, and experimental models',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    docsUrl: 'https://openrouter.ai/keys',
    keyHint: 'sk-or-...',
    description: 'Unified catalog across 200+ cloud & open models',
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    docsUrl: 'https://console.groq.com/keys',
    keyHint: 'gsk_...',
    description: 'Ultra-low-latency Llama, Qwen, and Mixtral inference',
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral AI',
    protocol: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    docsUrl: 'https://console.mistral.ai/api-keys',
    keyHint: 'mistral key',
    description: 'Mistral Large, Small, Medium, and Codestral',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'sk-...',
    description: 'DeepSeek Chat and Reasoner models',
  },
  together: {
    id: 'together',
    name: 'Together AI',
    protocol: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    docsUrl: 'https://api.together.ai/settings/api-keys',
    keyHint: 'together key',
    description: 'Hosted open-weight Llama, Qwen, and DeepSeek models',
  },
  xai: {
    id: 'xai',
    name: 'xAI (Grok)',
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    docsUrl: 'https://console.x.ai/',
    keyHint: 'xai-...',
    description: 'Grok models via OpenAI-compatible API',
  },
  cohere: {
    id: 'cohere',
    name: 'Cohere',
    protocol: 'openai',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    keyHint: 'cohere key',
    description: 'Command A, Command R+, and enterprise language models',
  },
  fireworks: {
    id: 'fireworks',
    name: 'Fireworks AI',
    protocol: 'openai',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    docsUrl: 'https://fireworks.ai/account/api-keys',
    keyHint: 'fw_...',
    description: 'Fast serverless Llama, Qwen, DeepSeek, and GLM inference',
  },
  cerebras: {
    id: 'cerebras',
    name: 'Cerebras',
    protocol: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    docsUrl: 'https://cloud.cerebras.ai/',
    keyHint: 'csk-...',
    description: 'Wafer-scale ultra-fast open-weight inference',
  },
  sambanova: {
    id: 'sambanova',
    name: 'SambaNova',
    protocol: 'openai',
    baseUrl: 'https://api.sambanova.ai/v1',
    docsUrl: 'https://cloud.sambanova.ai/apis',
    keyHint: 'sambanova key',
    description: 'High-throughput RDU-accelerated Llama and DeepSeek models',
  },
  deepinfra: {
    id: 'deepinfra',
    name: 'DeepInfra',
    protocol: 'openai',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    docsUrl: 'https://deepinfra.com/dash/api_keys',
    keyHint: 'deepinfra key',
    description: 'Cost-effective hosted open-weight LLM and vision catalog',
  },
  novita: {
    id: 'novita',
    name: 'Novita AI',
    protocol: 'openai',
    baseUrl: 'https://api.novita.ai/openai/v1',
    docsUrl: 'https://novita.ai/settings/key-management',
    keyHint: 'sk_...',
    description: 'Serverless open-source chat, reasoning, and multimodal models',
  },
  nebius: {
    id: 'nebius',
    name: 'Nebius Token Factory',
    protocol: 'openai',
    baseUrl: 'https://api.tokenfactory.nebius.com/v1',
    docsUrl: 'https://studio.nebius.com/settings/api-keys',
    keyHint: 'nebius key',
    description: 'High-throughput European cloud for frontier open models',
  },
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    protocol: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    docsUrl: 'https://build.nvidia.com/settings/api-keys',
    keyHint: 'nvapi-...',
    description: 'Nemotron and partner models via NVIDIA API Catalog',
  },
  huggingface: {
    id: 'huggingface',
    name: 'Hugging Face',
    protocol: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    docsUrl: 'https://huggingface.co/settings/tokens',
    keyHint: 'hf_...',
    description: 'Unified Inference Providers router for open models',
  },
  moonshot: {
    id: 'moonshot',
    name: 'Moonshot AI (Kimi)',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.ai/v1',
    docsUrl: 'https://platform.moonshot.ai/console/api-keys',
    keyHint: 'sk-...',
    description: 'Long-context Kimi language and reasoning models',
  },
  zai: {
    id: 'zai',
    name: 'Z.ai (GLM)',
    protocol: 'openai',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    docsUrl: 'https://z.ai/manage-apikey/apikey-list',
    keyHint: 'z.ai key',
    description: 'Official GLM family for chat, coding, and reasoning',
  },
  qwen: {
    id: 'qwen',
    name: 'Alibaba Cloud (Qwen)',
    protocol: 'openai',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    docsUrl: 'https://modelstudio.console.alibabacloud.com/',
    keyHint: 'sk-...',
    description: 'Qwen Max, Plus, Flash, and Coder via Model Studio',
  },
  siliconflow: {
    id: 'siliconflow',
    name: 'SiliconFlow',
    protocol: 'openai',
    baseUrl: 'https://api.siliconflow.com/v1',
    docsUrl: 'https://cloud.siliconflow.com/account/ak',
    keyHint: 'sk-...',
    description: 'Accelerated DeepSeek, Qwen, GLM, and open multimodal models',
  },
  venice: {
    id: 'venice',
    name: 'Venice AI',
    protocol: 'openai',
    baseUrl: 'https://api.venice.ai/api/v1',
    docsUrl: 'https://venice.ai/settings/api',
    keyHint: 'venice key',
    description: 'Privacy-first zero-data-retention open-weight inference',
  },
  hyperbolic: {
    id: 'hyperbolic',
    name: 'Hyperbolic',
    protocol: 'openai',
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    docsUrl: 'https://app.hyperbolic.xyz/settings',
    keyHint: 'hyperbolic key',
    description: 'Serverless GPU inference for frontier open models',
  },
  minimax: {
    id: 'minimax',
    name: 'MiniMax',
    protocol: 'openai',
    baseUrl: 'https://api.minimax.io/v1',
    docsUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    keyHint: 'minimax key',
    description: 'Official MiniMax M-series language and creative models',
  },
};

export const BYOK_PROVIDER_LIST: ByokProviderMeta[] = Object.values(BYOK_PROVIDERS);

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const REQUEST_TIMEOUT_MS = 25000;
const MODEL_FETCH_TIMEOUT_MS = 12000;

const vaults = new Map<string, ByokSessionVault>();

export function isByokProviderId(value: unknown): value is ByokProviderId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BYOK_PROVIDERS, value);
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  const last4 = trimmed.slice(-4);
  const prefix = trimmed.includes('-') ? `${trimmed.split('-')[0].slice(0, 3)}-` : '';
  return `${prefix}••••${last4}`;
}

export function pruneExpiredByokVaults(now = Date.now()): void {
  for (const [id, vault] of vaults) {
    if (vault.expiresAt <= now) {
      vaults.delete(id);
    }
  }
}

export function getOrCreateByokVault(existingSessionId: string | null): {
  sessionId: string;
  vault: ByokSessionVault;
} {
  const now = Date.now();
  pruneExpiredByokVaults(now);

  if (existingSessionId) {
    const found = vaults.get(existingSessionId);
    if (found && found.expiresAt > now) {
      return { sessionId: existingSessionId, vault: found };
    }
  }

  if (vaults.size >= MAX_SESSIONS) {
    const oldest = vaults.keys().next().value;
    if (oldest) vaults.delete(oldest);
  }

  const sessionId = crypto.randomBytes(32).toString('hex');
  const vault: ByokSessionVault = {
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    keys: new Map(),
  };
  vaults.set(sessionId, vault);
  return { sessionId, vault };
}

export function getByokVault(sessionId: string | null | undefined): ByokSessionVault | null {
  if (!sessionId) return null;
  const vault = vaults.get(sessionId);
  if (!vault) return null;
  if (vault.expiresAt <= Date.now()) {
    vaults.delete(sessionId);
    return null;
  }
  return vault;
}

export function getByokKeyEntry(
  sessionId: string | null | undefined,
  providerId: ByokProviderId
): ByokStoredKey | null {
  const vault = getByokVault(sessionId);
  if (!vault) return null;
  return vault.keys.get(providerId) || null;
}

export function setByokKeyEntry(
  existingSessionId: string | null,
  providerId: ByokProviderId,
  apiKey: string,
  models: ByokModelInfo[]
): { sessionId: string; entry: ByokStoredKey } {
  const { sessionId, vault } = getOrCreateByokVault(existingSessionId);
  const entry: ByokStoredKey = {
    providerId,
    apiKey,
    keyPreview: maskApiKey(apiKey),
    models,
    connectedAt: Date.now(),
  };
  vault.keys.set(providerId, entry);
  return { sessionId, entry };
}

export function deleteByokKeyEntry(
  sessionId: string | null | undefined,
  providerId?: ByokProviderId
): boolean {
  const vault = getByokVault(sessionId);
  if (!vault) return false;
  if (providerId) {
    return vault.keys.delete(providerId);
  }
  return vaults.delete(sessionId!);
}

/** Public-safe summary of a session vault — never returns raw API keys. */
export function serializeVaultStatus(sessionId: string | null | undefined) {
  const vault = getByokVault(sessionId);
  const connections = vault
    ? Array.from(vault.keys.values()).map((entry) => ({
        providerId: entry.providerId,
        keyPreview: entry.keyPreview,
        modelCount: entry.models.length,
        models: entry.models,
        connectedAt: entry.connectedAt,
      }))
    : [];

  return {
    providers: BYOK_PROVIDER_LIST,
    connections,
    serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  };
}

function parseErrorMessage(rawText: string, status: number, providerName: string): string {
  const trimmed = rawText.slice(0, 400).trim();
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'object' && parsed.error?.message) {
      return `${providerName} (HTTP ${status}): ${parsed.error.message}`;
    }
    if (typeof parsed.error === 'string' && parsed.error) {
      return `${providerName} (HTTP ${status}): ${parsed.error}`;
    }
    if (parsed.message) {
      return `${providerName} (HTTP ${status}): ${parsed.message}`;
    }
  } catch {
    // plain text fallback
  }
  return trimmed
    ? `${providerName} (HTTP ${status}): ${trimmed}`
    : `${providerName} returned HTTP ${status}.`;
}

export function normalizeByokModels(providerId: ByokProviderId, payload: unknown): ByokModelInfo[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const models: ByokModelInfo[] = [];
  const seen = new Set<string>();
  const protocol = BYOK_PROVIDERS[providerId]?.protocol;

  const pushModel = (
    idRaw: string,
    nameRaw?: string,
    contextLength?: number,
    rawItem?: unknown
  ) => {
    const id = idRaw.trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    const modalities =
      rawItem && typeof rawItem === 'object'
        ? extractModalitiesFromPayload(
            { ...(rawItem as Record<string, unknown>), id },
            { providerId, protocol }
          )
        : inferModelModalities(id, nameRaw, { providerId, protocol });
    models.push({
      id,
      name: (nameRaw || id).trim(),
      providerId,
      contextLength,
      inputModalities: modalities.inputModalities,
      outputModalities: modalities.outputModalities,
    });
  };

  if (providerId === 'gemini') {
    const list = Array.isArray(root.models) ? root.models : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods.map(String)
        : [];
      if (methods.length > 0 && !methods.includes('generateContent')) continue;
      const fullName = String(m.name || '');
      const shortId = fullName.replace(/^models\//, '');
      if (!shortId) continue;
      pushModel(
        shortId,
        typeof m.displayName === 'string' ? m.displayName : shortId,
        typeof m.inputTokenLimit === 'number' ? m.inputTokenLimit : undefined,
        m
      );
    }
  } else {
    const list = Array.isArray(root.data)
      ? root.data
      : Array.isArray(root.models)
        ? root.models
        : Array.isArray(payload)
          ? payload
          : [];

    // Filter out obvious non-chat embedding/moderation/TTS models when provider returns everything
    const skipRegex =
      /(?:^|\/)(text-embedding|embed|bge-|e5-|whisper-|tts-|dall-e-|gpt-image-|omni-moderation|moderation|babbage|davinci|rerank|jina-reranker)/i;
    for (const item of list) {
      if (typeof item === 'string') {
        if (!skipRegex.test(item)) pushModel(item);
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      const id = String(m.id || m.name || '').trim();
      if (!id || skipRegex.test(id)) continue;
      const label =
        typeof m.display_name === 'string'
          ? m.display_name
          : typeof m.name === 'string' && m.name !== id
            ? m.name
            : id;
      const ctxLen =
        typeof m.context_length === 'number'
          ? m.context_length
          : typeof m.context_window === 'number'
            ? m.context_window
            : undefined;
      pushModel(id, label, ctxLen, m);
    }
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models.slice(0, 300);
}

/** Validates a user-supplied provider API key and returns the live available models list. */
export async function fetchByokModels(
  providerId: ByokProviderId,
  apiKey: string
): Promise<ByokModelInfo[]> {
  const provider = BYOK_PROVIDERS[providerId];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_FETCH_TIMEOUT_MS);

  try {
    let url = `${provider.baseUrl}/models`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (provider.protocol === 'anthropic') {
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (provider.protocol === 'gemini') {
      // Send key via header instead of query string to avoid leaking secrets in URL logs
      headers['x-goog-api-key'] = apiKey;
      url = `${provider.baseUrl}/models?pageSize=200`;
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(parseErrorMessage(text, res.status, provider.name));
    }

    const payload = (await res.json()) as unknown;
    const models = normalizeByokModels(providerId, payload);
    if (models.length === 0) {
      throw new Error(`${provider.name} authenticated successfully, but returned no compatible text models.`);
    }
    return models;
  } catch (err: unknown) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timed out connecting to ${provider.name}. Check your network and retry.`);
    }
    throw err instanceof Error ? err : new Error(`Failed to connect to ${provider.name}.`);
  }
}

/** Extracts a JSON object cleanly even if a model wraps output in markdown fences. */
export function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error('Empty response received from model.');

  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fence if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model response did not contain valid JSON.');
  }
}

/**
 * Invokes any connected BYOK provider & model and returns raw text output.
 * Validates model IDs against basic safe character limits before calling upstream.
 */
export async function generateWithByok(params: {
  providerId: ByokProviderId;
  apiKey: string;
  modelId: string;
  systemPrompt: string;
  userPrompt: string;
  expectJson?: boolean;
}): Promise<string> {
  const expectJson = params.expectJson !== false;
  const provider = BYOK_PROVIDERS[params.providerId];
  const modelId = params.modelId.trim();
  if (!modelId || modelId.length > 160 || /[\s\r\n?#\\]/.test(modelId)) {
    throw new Error('Invalid model identifier.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    if (provider.protocol === 'anthropic') {
      const res = await fetch(`${provider.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-api-key': params.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: modelId,
          max_tokens: 2048,
          system: params.systemPrompt,
          messages: [{ role: 'user', content: params.userPrompt }],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(parseErrorMessage(text, res.status, provider.name));
      }
      const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
      const text = (data.content || [])
        .filter((part) => part.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text!)
        .join('\n')
        .trim();
      if (!text) throw new Error(`${provider.name} returned an empty response.`);
      return text;
    }

    if (provider.protocol === 'gemini') {
      const encodedModel = encodeURIComponent(modelId);
      const res = await fetch(`${provider.baseUrl}/models/${encodedModel}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-goog-api-key': params.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
          generationConfig: {
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
            temperature: 0.7,
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(parseErrorMessage(text, res.status, provider.name));
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('\n')
        .trim();
      if (!text) throw new Error(`${provider.name} returned an empty response.`);
      return text;
    }

    // OpenAI-compatible protocol (OpenAI, OpenRouter, Groq, Mistral, DeepSeek, Together, xAI)
    const callOpenAi = async (withJsonMode: boolean) => {
      const payload: Record<string, unknown> = {
        model: modelId,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        temperature: 0.7,
      };
      if (withJsonMode) {
        payload.response_format = { type: 'json_object' };
      }
      return fetch(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    };

    let res = await callOpenAi(expectJson);
    // Retry once without response_format if the chosen model rejects JSON mode (e.g., reasoning models)
    if (expectJson && res.status === 400) {
      const errBody = await res.text().catch(() => '');
      if (/response_format|json_object|unsupported/i.test(errBody)) {
        res = await callOpenAi(false);
      } else {
        clearTimeout(timer);
        throw new Error(parseErrorMessage(errBody, res.status, provider.name));
      }
    }

    clearTimeout(timer);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(parseErrorMessage(text, res.status, provider.name));
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    const text =
      typeof content === 'string'
        ? content.trim()
        : Array.isArray(content)
          ? content.map((p) => p.text || '').join('\n').trim()
          : '';
    if (!text) throw new Error(`${provider.name} returned an empty response.`);
    return text;
  } catch (err: unknown) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timed out waiting for ${provider.name} (${modelId}).`);
    }
    throw err instanceof Error ? err : new Error(`Failed calling ${provider.name}.`);
  }
}
