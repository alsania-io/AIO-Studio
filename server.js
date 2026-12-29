// server.ts
import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// server/acemusic.ts
import crypto from "node:crypto";
var ACEMUSIC_PROVIDERS = {
  acemusic: {
    id: "acemusic",
    label: "ACE Music Official (api.acemusic.ai)",
    baseUrl: "https://api.acemusic.ai"
  },
  acedata: {
    id: "acedata",
    label: "Ace Data Cloud (api.acedata.cloud)",
    baseUrl: "https://api.acedata.cloud"
  }
};
var ACE_STEP_XL_MODELS = [
  {
    id: "acestep-v15-xl-turbo",
    name: "ACE-Step 1.5 XL Turbo",
    description: "Distilled 4B DiT model for fast 8-step generation with baked-in guidance (CFG locked to 1.0).",
    huggingFaceRepo: "ACE-Step/acestep-v15-xl-turbo",
    parameters: "4B DiT",
    maxDurationSec: 240,
    defaultSteps: 8,
    defaultGuidanceScale: 1,
    defaultShift: 3,
    supportsCfg: false,
    supportedTasks: ["text2music"],
    vramHint: "12\u201320 GB VRAM",
    tier: "xl-turbo",
    capabilities: ["Text-to-Music", "Lyrics", "8-Step Fast"]
  },
  {
    id: "acestep-v15-xl-sft",
    name: "ACE-Step 1.5 XL SFT",
    description: "Supervised fine-tuned 4B DiT model for studio-grade vocal clarity, mix balance, and dynamic phrasing.",
    huggingFaceRepo: "ACE-Step/acestep-v15-xl-sft",
    parameters: "4B DiT",
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7,
    defaultShift: 3,
    supportsCfg: true,
    supportedTasks: ["text2music"],
    vramHint: "16\u201324 GB VRAM",
    tier: "xl-sft",
    capabilities: ["Text-to-Music", "Lyrics", "Studio CFG"]
  },
  {
    id: "acestep-v15-xl-base",
    name: "ACE-Step 1.5 XL Base",
    description: "Full foundation 4B DiT model unlocking covers, section repainting, and stem extraction workflows.",
    huggingFaceRepo: "ACE-Step/acestep-v15-xl-base",
    parameters: "4B DiT",
    maxDurationSec: 240,
    defaultSteps: 50,
    defaultGuidanceScale: 7,
    defaultShift: 3,
    supportsCfg: true,
    supportedTasks: ["text2music", "cover", "repaint", "extract"],
    vramHint: "16\u201324 GB VRAM",
    tier: "xl-base",
    capabilities: ["Text-to-Music", "Cover", "Repaint", "Extract"]
  }
];
function isAceStepXlTurbo(modelId) {
  return /turbo/i.test(modelId);
}
function buildAceStepPayload(input, aiToken) {
  const model = String(input.model || "acestep-v15-xl-turbo").trim().slice(0, 120);
  const turbo = isAceStepXlTurbo(model);
  const allowedTasks = ["text2music", "cover", "repaint", "extract"];
  const taskType = allowedTasks.includes(input.taskType || "text2music") ? input.taskType : "text2music";
  const allowedFormats = ["wav", "mp3", "flac"];
  const audioFormat = allowedFormats.includes(input.audioFormat || "wav") ? input.audioFormat : "wav";
  const defaultSteps = turbo ? 8 : 50;
  const inferenceSteps = Math.min(
    turbo ? 20 : 120,
    Math.max(1, Math.round(Number(input.inferenceSteps) || defaultSteps))
  );
  const guidanceScale = turbo ? 1 : Math.min(15, Math.max(1, Number(input.guidanceScale) || 7));
  const shift = Math.min(8, Math.max(0.5, Number(input.shift) || 3));
  const seed = Number.isFinite(Number(input.seed)) ? Math.round(Number(input.seed)) : -1;
  const bpm = Math.min(220, Math.max(40, Math.round(Number(input.bpm) || 104)));
  const audioDuration = Math.min(240, Math.max(10, Number(input.durationSeconds) || 30));
  const caption = String(input.prompt || "").trim().slice(0, 600);
  const lyrics = input.instrumental ? "[Instrumental]" : String(input.lyrics || "").trim().slice(0, 3e3);
  const keyScale = String(input.keySignature || "A minor").trim().slice(0, 32);
  const vocalLanguage = String(input.language || "en").trim().slice(0, 16);
  const payload = {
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
    audio_format: audioFormat
  };
  if (aiToken) {
    payload.ai_token = aiToken;
  }
  return payload;
}
var SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var MAX_SESSIONS = 500;
var ALLOWED_AUDIO_HOST_SUFFIXES = [".acemusic.ai", ".acedata.cloud"];
var ALLOWED_AUDIO_HOSTS = /* @__PURE__ */ new Set([
  "acemusic.ai",
  "api.acemusic.ai",
  "cdn.acemusic.ai",
  "storage.acemusic.ai",
  "api.acedata.cloud",
  "cdn.acedata.cloud",
  "acedata.cloud"
]);
var PRIVATE_HOST_REGEX = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i;
var sessions = /* @__PURE__ */ new Map();
function pruneExpiredSessions(now = Date.now()) {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(id);
    }
  }
}
function createAceMusicSession(token, providerId, baseUrl) {
  const now = Date.now();
  pruneExpiredSessions(now);
  if (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey) sessions.delete(oldestKey);
  }
  const sessionId = crypto.randomBytes(32).toString("hex");
  const session = {
    token,
    providerId,
    baseUrl,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS
  };
  sessions.set(sessionId, session);
  return { sessionId, session };
}
function getAceMusicSession(sessionId) {
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}
function deleteAceMusicSession(sessionId) {
  if (!sessionId) return false;
  return sessions.delete(sessionId);
}
function extractBearerToken(headerValue) {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+([A-Za-z0-9._~+/=-]+)$/);
  return match ? match[1] : null;
}
function resolveProvider(providerInput) {
  if (providerInput === "acedata") return ACEMUSIC_PROVIDERS.acedata;
  return ACEMUSIC_PROVIDERS.acemusic;
}
function isAllowedAudioUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_HOST_REGEX.test(host)) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return false;
    if (ALLOWED_AUDIO_HOSTS.has(host)) return true;
    return ALLOWED_AUDIO_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}
function normalizeModelsResponse(payload) {
  if (!payload || typeof payload !== "object") return [];
  const record = payload;
  const rawList = (Array.isArray(record.data) ? record.data : null) || (Array.isArray(record.models) ? record.models : null) || (Array.isArray(payload) ? payload : null) || [];
  const models = [];
  for (const item of rawList) {
    if (typeof item === "string" && item.trim()) {
      models.push({
        id: item.trim(),
        name: item.trim(),
        description: "Online ACE Music model",
        capabilities: ["Text-to-Music", "Lyrics"]
      });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const m = item;
    const id = String(m.id || m.model || m.name || "").trim();
    if (!id) continue;
    models.push({
      id,
      name: String(m.name || m.display_name || id).trim(),
      description: String(m.description || "Online ACE Music generation model").slice(0, 180),
      maxDurationSec: typeof m.max_duration === "number" ? m.max_duration : void 0,
      capabilities: Array.isArray(m.capabilities) ? m.capabilities.map(String).slice(0, 6) : ["Text-to-Music", "Lyrics"]
    });
  }
  return models;
}
function normalizeTaskResult(taskId, payload) {
  const root = payload && typeof payload === "object" ? payload : {};
  const dataField = root.data;
  const entry = Array.isArray(dataField) ? dataField[0] || {} : dataField && typeof dataField === "object" ? dataField : root;
  const statusVal = entry.status ?? root.status;
  let status = "processing";
  if (statusVal === 1 || statusVal === "succeeded" || statusVal === "success" || statusVal === "completed" || statusVal === "done") {
    status = "succeeded";
  } else if (statusVal === 2 || statusVal === "failed" || statusVal === "error" || statusVal === "cancelled") {
    status = "failed";
  } else if (statusVal === 0 || statusVal === "queued" || statusVal === "pending") {
    status = "queued";
  }
  const audioUrls = [];
  const pushUrl = (candidate) => {
    if (typeof candidate === "string" && /^https?:\/\//i.test(candidate.trim())) {
      audioUrls.push(candidate.trim());
    }
  };
  if (typeof entry.result === "string") {
    try {
      const parsedResult = JSON.parse(entry.result);
      if (Array.isArray(parsedResult)) {
        for (const r of parsedResult) {
          if (r && typeof r === "object") {
            const rr = r;
            pushUrl(rr.file || rr.url || rr.audio_url);
          }
        }
      }
    } catch {
    }
  } else if (Array.isArray(entry.result)) {
    for (const r of entry.result) {
      if (r && typeof r === "object") {
        const rr = r;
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
      if (typeof f === "string") pushUrl(f);
      else if (f && typeof f === "object") {
        const fo = f;
        pushUrl(fo.url || fo.file || fo.audio_url);
      }
    }
  }
  const errorMsg = status === "failed" ? String(entry.error || entry.message || root.error || root.message || "Generation failed upstream.") : void 0;
  return {
    taskId,
    status,
    audioUrls,
    error: errorMsg,
    rawStatus: statusVal
  };
}
async function fetchUpstreamModels(baseUrl, token) {
  const cleanBase = baseUrl.replace(/\/+$/, "").replace(/\/v1$/i, "");
  const paths = ["/v1/models", "/models"];
  let lastError = "Unable to reach ACE Music models endpoint.";
  for (const p of paths) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1e4);
    try {
      const res = await fetch(`${cleanBase}${p}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json"
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Authentication rejected by ${cleanBase} (HTTP ${res.status}). Check your account token.`);
      }
      if (res.ok) {
        const json = await res.json();
        return normalizeModelsResponse(json);
      }
      if (res.status === 404) {
        lastError = `Endpoint ${p} returned 404 on ${cleanBase}.`;
        continue;
      }
      const rawText = (await res.text().catch(() => "")).slice(0, 400);
      let friendlyMsg = rawText;
      try {
        const parsed = JSON.parse(rawText);
        if (typeof parsed.error === "object" && parsed.error?.message) friendlyMsg = parsed.error.message;
        else if (typeof parsed.error === "string") friendlyMsg = parsed.error;
        else if (parsed.message) friendlyMsg = parsed.message;
      } catch {
      }
      lastError = `Upstream HTTP ${res.status}${friendlyMsg ? `: ${friendlyMsg}` : ""}`;
      if (res.status === 410) {
        throw new Error(lastError);
      }
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && (err.message.startsWith("Authentication rejected") || err.message.startsWith("Upstream HTTP 410"))) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        lastError = `Request timed out connecting to ${cleanBase}.`;
      } else {
        lastError = err instanceof Error ? err.message : "Network error reaching ACE Music API.";
      }
    }
  }
  throw new Error(lastError);
}
function resolveActiveCredentials(authHeader) {
  const sessionId = extractBearerToken(authHeader);
  const session = getAceMusicSession(sessionId);
  if (session) {
    return {
      token: session.token,
      baseUrl: session.baseUrl,
      source: "session",
      providerId: session.providerId
    };
  }
  const envKey = process.env.ACEMUSIC_API_KEY?.trim();
  if (envKey) {
    const rawBase = process.env.ACEMUSIC_API_BASE?.trim() || ACEMUSIC_PROVIDERS.acemusic.baseUrl;
    const providerId = rawBase.includes("acedata.cloud") ? "acedata" : "acemusic";
    return {
      token: envKey,
      baseUrl: rawBase.replace(/\/+$/, ""),
      source: "env",
      providerId
    };
  }
  return null;
}

// server/byok.ts
import crypto2 from "node:crypto";
var BYOK_PROVIDERS = {
  openai: {
    id: "openai",
    name: "OpenAI",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    docsUrl: "https://platform.openai.com/api-keys",
    keyHint: "sk-...",
    description: "GPT-4.1, GPT-4o, o3, and o4-mini models"
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    docsUrl: "https://console.anthropic.com/settings/keys",
    keyHint: "sk-ant-...",
    description: "Claude Sonnet, Opus, and Haiku models"
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    docsUrl: "https://aistudio.google.com/apikey",
    keyHint: "AIza...",
    description: "Gemini 2.5 Pro, Flash, and experimental models"
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    protocol: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    docsUrl: "https://openrouter.ai/keys",
    keyHint: "sk-or-...",
    description: "Unified catalog across 200+ cloud & open models"
  },
  groq: {
    id: "groq",
    name: "Groq",
    protocol: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    docsUrl: "https://console.groq.com/keys",
    keyHint: "gsk_...",
    description: "Ultra-low-latency Llama, Qwen, and Mixtral inference"
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    protocol: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    docsUrl: "https://console.mistral.ai/api-keys",
    keyHint: "mistral key",
    description: "Mistral Large, Small, Medium, and Codestral"
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    docsUrl: "https://platform.deepseek.com/api_keys",
    keyHint: "sk-...",
    description: "DeepSeek Chat and Reasoner models"
  },
  together: {
    id: "together",
    name: "Together AI",
    protocol: "openai",
    baseUrl: "https://api.together.xyz/v1",
    docsUrl: "https://api.together.ai/settings/api-keys",
    keyHint: "together key",
    description: "Hosted open-weight Llama, Qwen, and DeepSeek models"
  },
  xai: {
    id: "xai",
    name: "xAI (Grok)",
    protocol: "openai",
    baseUrl: "https://api.x.ai/v1",
    docsUrl: "https://console.x.ai/",
    keyHint: "xai-...",
    description: "Grok models via OpenAI-compatible API"
  }
};
var BYOK_PROVIDER_LIST = Object.values(BYOK_PROVIDERS);
var SESSION_TTL_MS2 = 24 * 60 * 60 * 1e3;
var MAX_SESSIONS2 = 500;
var REQUEST_TIMEOUT_MS = 25e3;
var MODEL_FETCH_TIMEOUT_MS = 12e3;
var vaults = /* @__PURE__ */ new Map();
function isByokProviderId(value) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(BYOK_PROVIDERS, value);
}
function maskApiKey(apiKey) {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  const last4 = trimmed.slice(-4);
  const prefix = trimmed.includes("-") ? `${trimmed.split("-")[0].slice(0, 3)}-` : "";
  return `${prefix}\u2022\u2022\u2022\u2022${last4}`;
}
function pruneExpiredByokVaults(now = Date.now()) {
  for (const [id, vault] of vaults) {
    if (vault.expiresAt <= now) {
      vaults.delete(id);
    }
  }
}
function getOrCreateByokVault(existingSessionId) {
  const now = Date.now();
  pruneExpiredByokVaults(now);
  if (existingSessionId) {
    const found = vaults.get(existingSessionId);
    if (found && found.expiresAt > now) {
      return { sessionId: existingSessionId, vault: found };
    }
  }
  if (vaults.size >= MAX_SESSIONS2) {
    const oldest = vaults.keys().next().value;
    if (oldest) vaults.delete(oldest);
  }
  const sessionId = crypto2.randomBytes(32).toString("hex");
  const vault = {
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS2,
    keys: /* @__PURE__ */ new Map()
  };
  vaults.set(sessionId, vault);
  return { sessionId, vault };
}
function getByokVault(sessionId) {
  if (!sessionId) return null;
  const vault = vaults.get(sessionId);
  if (!vault) return null;
  if (vault.expiresAt <= Date.now()) {
    vaults.delete(sessionId);
    return null;
  }
  return vault;
}
function getByokKeyEntry(sessionId, providerId) {
  const vault = getByokVault(sessionId);
  if (!vault) return null;
  return vault.keys.get(providerId) || null;
}
function setByokKeyEntry(existingSessionId, providerId, apiKey, models) {
  const { sessionId, vault } = getOrCreateByokVault(existingSessionId);
  const entry = {
    providerId,
    apiKey,
    keyPreview: maskApiKey(apiKey),
    models,
    connectedAt: Date.now()
  };
  vault.keys.set(providerId, entry);
  return { sessionId, entry };
}
function deleteByokKeyEntry(sessionId, providerId) {
  const vault = getByokVault(sessionId);
  if (!vault) return false;
  if (providerId) {
    return vault.keys.delete(providerId);
  }
  return vaults.delete(sessionId);
}
function serializeVaultStatus(sessionId) {
  const vault = getByokVault(sessionId);
  const connections = vault ? Array.from(vault.keys.values()).map((entry) => ({
    providerId: entry.providerId,
    keyPreview: entry.keyPreview,
    modelCount: entry.models.length,
    models: entry.models,
    connectedAt: entry.connectedAt
  })) : [];
  return {
    providers: BYOK_PROVIDER_LIST,
    connections,
    serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY)
  };
}
function parseErrorMessage(rawText, status, providerName) {
  const trimmed = rawText.slice(0, 400).trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed.error === "object" && parsed.error?.message) {
      return `${providerName} (HTTP ${status}): ${parsed.error.message}`;
    }
    if (typeof parsed.error === "string" && parsed.error) {
      return `${providerName} (HTTP ${status}): ${parsed.error}`;
    }
    if (parsed.message) {
      return `${providerName} (HTTP ${status}): ${parsed.message}`;
    }
  } catch {
  }
  return trimmed ? `${providerName} (HTTP ${status}): ${trimmed}` : `${providerName} returned HTTP ${status}.`;
}
function normalizeByokModels(providerId, payload) {
  if (!payload || typeof payload !== "object") return [];
  const root = payload;
  const models = [];
  const seen = /* @__PURE__ */ new Set();
  const pushModel = (idRaw, nameRaw, contextLength) => {
    const id = idRaw.trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    models.push({
      id,
      name: (nameRaw || id).trim(),
      providerId,
      contextLength
    });
  };
  if (providerId === "gemini") {
    const list = Array.isArray(root.models) ? root.models : [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const m = item;
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods.map(String) : [];
      if (methods.length > 0 && !methods.includes("generateContent")) continue;
      const fullName = String(m.name || "");
      const shortId = fullName.replace(/^models\//, "");
      if (!shortId) continue;
      pushModel(
        shortId,
        typeof m.displayName === "string" ? m.displayName : shortId,
        typeof m.inputTokenLimit === "number" ? m.inputTokenLimit : void 0
      );
    }
  } else {
    const list = Array.isArray(root.data) ? root.data : Array.isArray(root.models) ? root.models : Array.isArray(payload) ? payload : [];
    const skipRegex = /^(text-embedding|whisper-|tts-|dall-e-|gpt-image-|omni-moderation|moderation|babbage|davinci|rerank)/i;
    for (const item of list) {
      if (typeof item === "string") {
        if (!skipRegex.test(item)) pushModel(item);
        continue;
      }
      if (!item || typeof item !== "object") continue;
      const m = item;
      const id = String(m.id || m.name || "").trim();
      if (!id || skipRegex.test(id)) continue;
      const label = typeof m.display_name === "string" ? m.display_name : typeof m.name === "string" && m.name !== id ? m.name : id;
      const ctxLen = typeof m.context_length === "number" ? m.context_length : typeof m.context_window === "number" ? m.context_window : void 0;
      pushModel(id, label, ctxLen);
    }
  }
  models.sort((a, b) => a.id.localeCompare(b.id));
  return models.slice(0, 300);
}
async function fetchByokModels(providerId, apiKey) {
  const provider = BYOK_PROVIDERS[providerId];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_FETCH_TIMEOUT_MS);
  try {
    let url = `${provider.baseUrl}/models`;
    const headers = {
      Accept: "application/json"
    };
    if (provider.protocol === "anthropic") {
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else if (provider.protocol === "gemini") {
      headers["x-goog-api-key"] = apiKey;
      url = `${provider.baseUrl}/models?pageSize=200`;
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const res = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(parseErrorMessage(text, res.status, provider.name));
    }
    const payload = await res.json();
    const models = normalizeByokModels(providerId, payload);
    if (models.length === 0) {
      throw new Error(`${provider.name} authenticated successfully, but returned no compatible text models.`);
    }
    return models;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Timed out connecting to ${provider.name}. Check your network and retry.`);
    }
    throw err instanceof Error ? err : new Error(`Failed to connect to ${provider.name}.`);
  }
}
function extractJsonFromText(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error("Empty response received from model.");
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model response did not contain valid JSON.");
  }
}
async function generateWithByok(params) {
  const provider = BYOK_PROVIDERS[params.providerId];
  const modelId = params.modelId.trim();
  if (!modelId || modelId.length > 160 || /[\s\r\n?#\\]/.test(modelId)) {
    throw new Error("Invalid model identifier.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    if (provider.protocol === "anthropic") {
      const res2 = await fetch(`${provider.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-api-key": params.apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: modelId,
          max_tokens: 2048,
          system: params.systemPrompt,
          messages: [{ role: "user", content: params.userPrompt }]
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res2.ok) {
        const text3 = await res2.text().catch(() => "");
        throw new Error(parseErrorMessage(text3, res2.status, provider.name));
      }
      const data2 = await res2.json();
      const text2 = (data2.content || []).filter((part) => part.type === "text" && typeof part.text === "string").map((part) => part.text).join("\n").trim();
      if (!text2) throw new Error(`${provider.name} returned an empty response.`);
      return text2;
    }
    if (provider.protocol === "gemini") {
      const encodedModel = encodeURIComponent(modelId);
      const res2 = await fetch(`${provider.baseUrl}/models/${encodedModel}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-goog-api-key": params.apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.7
          }
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res2.ok) {
        const text3 = await res2.text().catch(() => "");
        throw new Error(parseErrorMessage(text3, res2.status, provider.name));
      }
      const data2 = await res2.json();
      const text2 = (data2.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("\n").trim();
      if (!text2) throw new Error(`${provider.name} returned an empty response.`);
      return text2;
    }
    const callOpenAi = async (withJsonMode) => {
      const payload = {
        model: modelId,
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: params.userPrompt }
        ],
        temperature: 0.7
      };
      if (withJsonMode) {
        payload.response_format = { type: "json_object" };
      }
      return fetch(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${params.apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    };
    let res = await callOpenAi(true);
    if (res.status === 400) {
      const errBody = await res.text().catch(() => "");
      if (/response_format|json_object|unsupported/i.test(errBody)) {
        res = await callOpenAi(false);
      } else {
        clearTimeout(timer);
        throw new Error(parseErrorMessage(errBody, res.status, provider.name));
      }
    }
    clearTimeout(timer);
    if (!res.ok) {
      const text2 = await res.text().catch(() => "");
      throw new Error(parseErrorMessage(text2, res.status, provider.name));
    }
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    const text = typeof content === "string" ? content.trim() : Array.isArray(content) ? content.map((p) => p.text || "").join("\n").trim() : "";
    if (!text) throw new Error(`${provider.name} returned an empty response.`);
    return text;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Timed out waiting for ${provider.name} (${modelId}).`);
    }
    throw err instanceof Error ? err : new Error(`Failed calling ${provider.name}.`);
  }
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var HOST = process.env.HOST || "0.0.0.0";
var MODEL_NAME = "gemini-helium";
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
var app = express();
app.use(express.json({ limit: "2mb" }));
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    runtime: "node-express"
  });
});
var COMPOSE_SYSTEM_INSTRUCTION = 'You are a precision melody and lyric composer for a singing synthesizer DAW. Generate musically coherent, singable phrases with natural syllable splits (one syllable per note, use "-" for sustained melisma notes), matching chord symbols, and expressive vibrato/breath hints. Keep all MIDI pitches within comfortable vocal range (53 to 79). Ensure note startBeat + durationBeats never exceeds totalBeats and notes do not overlap. Respond ONLY with a valid JSON object matching: {"title":"2-4 word title","chords":[{"symbol":"Am7","startBeat":0,"durationBeats":4}],"notes":[{"pitch":64,"startBeat":0,"durationBeats":1,"lyric":"sil","velocity":0.8,"vibratoDepth":0.25,"breathBefore":false}]}.';
app.post("/api/compose", async (req, res) => {
  const body = req.body || {};
  const prompt = String(body.prompt || "").trim();
  const keySignature = String(body.keySignature || "C minor").slice(0, 32);
  const bpm = Math.min(200, Math.max(50, Number(body.bpm) || 104));
  const bars = Math.min(8, Math.max(2, Number(body.bars) || 4));
  const voiceStyle = String(body.voiceStyle || "pop lead").slice(0, 48);
  if (!prompt) {
    res.status(400).json({ error: "Please enter a short musical mood, theme, or lyric prompt." });
    return;
  }
  const totalBeats = bars * 4;
  const userPrompt = `Compose a ${bars}-bar (${totalBeats} beats) ${voiceStyle} vocal melody in ${keySignature} at ${bpm} BPM inspired by: "${prompt}". Return strictly JSON matching the requested schema.`;
  const wantsByok = Boolean(body.providerId && body.providerId !== "server-gemini");
  try {
    let parsed;
    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: "Unsupported AI provider." });
        return;
      }
      const modelId = String(body.modelId || "").trim();
      if (!modelId) {
        res.status(400).json({ error: "Please select a model for the chosen provider." });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings \u2192 API Keys.`
        });
        return;
      }
      const raw = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt: COMPOSE_SYSTEM_INSTRUCTION,
        userPrompt
      });
      parsed = extractJsonFromText(raw);
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or connect your own key in Settings \u2192 API Keys."
        });
        return;
      }
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: COMPOSE_SYSTEM_INSTRUCTION,
        input: userPrompt,
        generation_config: {
          thinking_level: "low"
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string", description: "Short 2-4 word clip title." },
              chords: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    symbol: { type: "string", description: "Chord symbol e.g. Am7, Fmaj7, C, G7." },
                    startBeat: { type: "number" },
                    durationBeats: { type: "number" }
                  },
                  required: ["symbol", "startBeat", "durationBeats"]
                }
              },
              notes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    pitch: { type: "integer", description: "MIDI note number between 53 and 79." },
                    startBeat: { type: "number", description: "Beat offset starting at 0." },
                    durationBeats: { type: "number", description: "Duration in beats (0.25 to 4)." },
                    lyric: { type: "string", description: 'Single singable syllable or "-" for melisma.' },
                    velocity: { type: "number", description: "0.45 to 1.0" },
                    vibratoDepth: { type: "number", description: "0.0 to 0.8" },
                    breathBefore: { type: "boolean" }
                  },
                  required: ["pitch", "startBeat", "durationBeats", "lyric"]
                }
              }
            },
            required: ["title", "chords", "notes"]
          }
        }
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response received from composition model." });
        return;
      }
      parsed = JSON.parse(raw);
    }
    if (!Array.isArray(parsed.notes) || parsed.notes.length === 0) {
      res.status(502).json({ error: "Composition did not return playable notes." });
      return;
    }
    res.json({
      title: String(parsed.title || "AI Phrase").slice(0, 40),
      chords: Array.isArray(parsed.chords) ? parsed.chords.slice(0, 32) : [],
      notes: parsed.notes.slice(0, 128)
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Composition request failed.";
    res.status(500).json({ error: message });
  }
});
var LYRICS_SYSTEM_INSTRUCTION = 'Write singable, poetic song lyrics split cleanly into individual syllables separated by spaces. Return ONLY a valid JSON object matching: {"fullLine":"readable lyric line","syllables":["syl","la","ble"]}.';
app.post("/api/lyrics", async (req, res) => {
  const body = req.body || {};
  const theme = String(body.theme || "night sky and quiet resilience").trim().slice(0, 200);
  const syllableCount = Math.min(64, Math.max(4, Number(body.syllableCount) || 12));
  const language = String(body.language || "English").slice(0, 32);
  const userPrompt = `Write ${language} lyrics about "${theme}" split into EXACTLY ${syllableCount} singable syllables.`;
  const wantsByok = Boolean(body.providerId && body.providerId !== "server-gemini");
  try {
    let parsed;
    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: "Unsupported AI provider." });
        return;
      }
      const modelId = String(body.modelId || "").trim();
      if (!modelId) {
        res.status(400).json({ error: "Please select a model for the chosen provider." });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings \u2192 API Keys.`
        });
        return;
      }
      const raw = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt: LYRICS_SYSTEM_INSTRUCTION,
        userPrompt
      });
      parsed = extractJsonFromText(raw);
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets, or connect your own key in Settings \u2192 API Keys."
        });
        return;
      }
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: LYRICS_SYSTEM_INSTRUCTION,
        input: userPrompt,
        generation_config: {
          thinking_level: "low"
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              fullLine: { type: "string" },
              syllables: {
                type: "array",
                items: { type: "string" }
              }
            },
            required: ["fullLine", "syllables"]
          }
        }
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "Empty response received from lyric model." });
        return;
      }
      parsed = JSON.parse(raw);
    }
    res.json({
      fullLine: String(parsed.fullLine || "").slice(0, 400),
      syllables: Array.isArray(parsed.syllables) ? parsed.syllables.map((s) => String(s).slice(0, 24)).slice(0, 128) : []
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lyric generation failed.";
    res.status(500).json({ error: message });
  }
});
app.post("/api/studio-sync/text", async (req, res) => {
  const body = req.body || {};
  const mode = body.mode === "style" ? "style" : body.mode === "lyrics" ? "lyrics" : body.mode === "toolkit" ? "toolkit" : null;
  if (!mode) {
    res.status(400).json({ error: 'Invalid mode. Expected "lyrics", "style", or "toolkit".' });
    return;
  }
  const prompt = String(body.prompt || "").trim().slice(0, 1200);
  const targetText = String(body.targetText || "").trim().slice(0, 6e3);
  if (!prompt && !targetText) {
    res.status(400).json({ error: "Enter a song theme, mood, or lyric text first." });
    return;
  }
  const keySignature = String(body.keySignature || "C minor").slice(0, 32);
  const bpm = Math.min(220, Math.max(40, Number(body.bpm) || 104));
  const durationSeconds = Math.min(240, Math.max(15, Number(body.durationSeconds) || 60));
  const language = String(body.language || "English").slice(0, 32);
  const styleContext = String(body.styleContext || "").trim().slice(0, 600);
  const task = String(body.task || "polish").trim().slice(0, 40);
  const toolkitPrompts = {
    hooks: {
      sys: 'You are a hit songwriter specializing in unforgettable hooks and choruses. Generate 4 distinct, singable hook variations (2-4 lines each) separated by blank lines with a short label like "Hook 1 \u2014 Anthemic:". Match the tempo and key energy. No preamble.',
      user: `Write 4 catchy ${language} hook/chorus variations at ${bpm} BPM in ${keySignature}. Theme/mood: ${prompt || "elevate the lyrics"}.${styleContext ? ` Style: ${styleContext}.` : ""}${targetText ? `

Current lyrics context:
${targetText}` : ""}`
    },
    wordplay: {
      sys: "You are a lyricist renowned for sharp wordplay, double entendres, vivid metaphors, internal rhymes, and sensory imagery. Give 6-8 punchy wordplay lines or clever flips tailored to the song context, each briefly tagged with the device used (e.g. [Metaphor], [Internal Rhyme], [Double Entendre], [Alliteration]). No preamble.",
      user: `Generate creative ${language} wordplay ideas for a track at ${bpm} BPM in ${keySignature}. Focus/word/direction: ${prompt || "fresh imagery and clever flips"}.${targetText ? `

Current lyrics:
${targetText}` : ""}`
    },
    rhymes: {
      sys: 'You are a songwriting rhyming coach. Provide contextual rhyme sets grouped under "Perfect Rhymes:", "Slant / Assonance:", "Multisyllabic / Mosaic:", and "Internal Rhyme Pairs:". Tailor every suggestion to fit the song mood and meaning. Output clean concise lists with no preamble.',
      user: `Find context-aware ${language} rhymes for: "${prompt}".${styleContext ? ` Style: ${styleContext}.` : ""}${targetText ? `

Song context:
${targetText}` : ""}`
    },
    polish: {
      sys: "You are a professional lyric doctor and producer. Rewrite and elevate the provided lyrics so they are sharper, more vivid, clich\xE9-free, tighter in meter, and effortless to sing at the target BPM. Preserve section tags like [Verse], [Chorus], [Bridge]. Output ONLY the polished lyrics with no preamble.",
      user: `Polish these ${language} lyrics for a ${bpm} BPM song in ${keySignature}. Direction: ${prompt || "tighten rhythm, cut clich\xE9s, strengthen rhymes and emotional imagery"}.

Lyrics:
${targetText || prompt}`
    },
    critique: {
      sys: "You are a candid A&R songwriter giving structured, actionable lyric feedback. Cover: Hook Strength, Rhyme Craft, Flow & Cadence at BPM, Imagery & Clich\xE9s, and 3 Specific Line Upgrades. Keep it concise, specific, and encouraging.",
      user: `Critique these ${language} lyrics for a ${bpm} BPM song in ${keySignature}.${styleContext ? ` Style: ${styleContext}.` : ""}

Lyrics:
${targetText || prompt}`
    },
    section: {
      sys: "You are a professional songwriter. Write ONE cohesive song section with its bracketed header (e.g. [Pre-Chorus], [Bridge], [Verse 2], [Outro]) that fits seamlessly with the existing lyrics, meter, and tempo. Output ONLY the section lyrics with no preamble.",
      user: `Write the requested ${language} song section at ${bpm} BPM in ${keySignature}. Request: ${prompt}.${styleContext ? ` Style: ${styleContext}.` : ""}${targetText ? `

Existing lyrics to match:
${targetText}` : ""}`
    }
  };
  const selectedToolkit = toolkitPrompts[task] || toolkitPrompts.polish;
  const systemPrompt = mode === "style" ? "You are a music producer writing concise, vivid style/arrangement prompts for AI music synthesis engines. Describe genre, vocal timbre, instrumentation, groove, mix character, and energy arc in 1-2 sentences (under 360 characters). Output ONLY the plain style prompt text with no quotes or preamble." : mode === "toolkit" ? selectedToolkit.sys : "You are a professional songwriter writing singable, rhythmic lyrics ready for vocal synthesis and AI music generation. Use clean section headers like [Verse], [Chorus], and [Bridge] with concise lines that match the tempo and mood. Output ONLY the lyrics with no preamble.";
  const userPrompt = mode === "style" ? `Write a style prompt for a ${durationSeconds}-second song in ${keySignature} at ${bpm} BPM (${language} vocal). Theme/mood: ${prompt}.` : mode === "toolkit" ? selectedToolkit.user : `Write ${language} song lyrics for a ${durationSeconds}-second track in ${keySignature} at ${bpm} BPM. Theme: ${prompt}.${styleContext ? ` Musical style: ${styleContext}.` : ""}`;
  const wantsByok = Boolean(body.providerId && body.providerId !== "server-gemini");
  try {
    let text = "";
    if (wantsByok) {
      if (!isByokProviderId(body.providerId)) {
        res.status(400).json({ error: "Unsupported AI provider." });
        return;
      }
      const modelId = String(body.modelId || "").trim();
      if (!modelId) {
        res.status(400).json({ error: "Please select a model for the chosen provider." });
        return;
      }
      const sessionId = extractBearerToken(req.headers.authorization);
      const entry = getByokKeyEntry(sessionId, body.providerId);
      if (!entry) {
        res.status(401).json({
          error: `No active API key connected for ${BYOK_PROVIDERS[body.providerId].name}. Add it in Settings \u2192 API Keys.`
        });
        return;
      }
      text = await generateWithByok({
        providerId: body.providerId,
        apiKey: entry.apiKey,
        modelId,
        systemPrompt,
        userPrompt
      });
    } else {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Connect a BYOK key in Settings or add a local model."
        });
        return;
      }
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        store: false,
        system_instruction: systemPrompt,
        input: userPrompt,
        generation_config: { thinking_level: "low" }
      });
      text = interaction.output_text?.trim() || "";
    }
    if (!text) {
      res.status(502).json({ error: "Model returned an empty response." });
      return;
    }
    res.json({ text: text.trim().slice(0, mode === "style" ? 1200 : 6e3) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Studio Sync generation failed.";
    res.status(500).json({ error: message });
  }
});
app.get("/api/byok/status", (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  res.json(serializeVaultStatus(sessionId));
});
app.post("/api/byok/connect", async (req, res) => {
  const body = req.body || {};
  if (!isByokProviderId(body.providerId)) {
    res.status(400).json({ error: "Unsupported provider selected." });
    return;
  }
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey || apiKey.length < 8 || apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
    res.status(400).json({ error: "Please enter a valid API key." });
    return;
  }
  try {
    const models = await fetchByokModels(body.providerId, apiKey);
    const existingSessionId = extractBearerToken(req.headers.authorization);
    const { sessionId } = setByokKeyEntry(existingSessionId, body.providerId, apiKey, models);
    res.json({
      sessionId,
      connectedProvider: body.providerId,
      ...serializeVaultStatus(sessionId)
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to verify provider API key.";
    res.status(401).json({ error: message });
  }
});
app.post("/api/byok/refresh", async (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  const vault = getByokVault(sessionId);
  if (!vault) {
    res.status(401).json({ error: "No active BYOK session found." });
    return;
  }
  const body = req.body || {};
  const targets = isByokProviderId(body.providerId) ? [body.providerId] : Array.from(vault.keys.keys());
  const errors = {};
  for (const pid of targets) {
    const entry = vault.keys.get(pid);
    if (!entry) continue;
    try {
      const models = await fetchByokModels(pid, entry.apiKey);
      entry.models = models;
      entry.lastError = void 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Refresh failed.";
      entry.lastError = msg;
      errors[pid] = msg;
    }
  }
  res.json({
    ...serializeVaultStatus(sessionId),
    errors
  });
});
app.post("/api/byok/disconnect", (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  const body = req.body || {};
  if (isByokProviderId(body.providerId)) {
    deleteByokKeyEntry(sessionId, body.providerId);
    res.json(serializeVaultStatus(sessionId));
    return;
  }
  deleteByokKeyEntry(sessionId);
  res.json(serializeVaultStatus(null));
});
app.get("/api/acemusic/catalog", (_req, res) => {
  res.json({
    models: ACE_STEP_XL_MODELS,
    providers: Object.values(ACEMUSIC_PROVIDERS)
  });
});
app.get("/api/acemusic/status", async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.json({
      connected: false,
      source: "none",
      providerId: "acemusic",
      baseUrl: ACEMUSIC_PROVIDERS.acemusic.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models: []
    });
    return;
  }
  try {
    const models = await fetchUpstreamModels(creds.baseUrl, creds.token);
    res.json({
      connected: true,
      source: creds.source,
      providerId: creds.providerId,
      baseUrl: creds.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to verify ACE Music account.";
    res.json({
      connected: false,
      source: creds.source,
      providerId: creds.providerId,
      baseUrl: creds.baseUrl,
      providers: Object.values(ACEMUSIC_PROVIDERS),
      models: [],
      error: message
    });
  }
});
app.post("/api/acemusic/connect", async (req, res) => {
  const body = req.body || {};
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || token.length < 6 || token.length > 512) {
    res.status(400).json({ error: "Please provide a valid acemusic.ai account API token." });
    return;
  }
  const provider = resolveProvider(body.providerId);
  try {
    const models = await fetchUpstreamModels(provider.baseUrl, token);
    const { sessionId } = createAceMusicSession(token, provider.id, provider.baseUrl);
    res.json({
      connected: true,
      sessionId,
      providerId: provider.id,
      baseUrl: provider.baseUrl,
      models
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not connect to acemusic.ai.";
    res.status(401).json({ error: message });
  }
});
app.post("/api/acemusic/disconnect", (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  deleteAceMusicSession(sessionId);
  res.json({ ok: true });
});
app.get("/api/acemusic/models", async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: "Connect your acemusic.ai account first to load online models." });
    return;
  }
  try {
    const models = await fetchUpstreamModels(creds.baseUrl, creds.token);
    res.json({ models, baseUrl: creds.baseUrl, providerId: creds.providerId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list online models.";
    res.status(500).json({ error: message });
  }
});
app.post("/api/acemusic/generate", async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: "Connect your ACE-Step API account before generating audio." });
    return;
  }
  const body = req.body || {};
  const prompt = String(body.prompt || "").trim();
  const lyrics = String(body.lyrics || "").trim();
  const instrumental = Boolean(body.instrumental);
  const model = String(body.model || "acestep-v15-xl-turbo").trim().slice(0, 120);
  if (!prompt && !lyrics && !instrumental) {
    res.status(400).json({ error: "Enter a style prompt or lyrics to generate with ACE-Step 1.5 XL." });
    return;
  }
  const payload = buildAceStepPayload(
    {
      model,
      prompt,
      lyrics,
      bpm: Number(body.bpm) || 104,
      keySignature: String(body.keySignature || "A minor"),
      durationSeconds: Number(body.durationSeconds) || 30,
      language: String(body.language || "en"),
      taskType: typeof body.taskType === "string" ? body.taskType : "text2music",
      inferenceSteps: Number(body.inferenceSteps),
      guidanceScale: Number(body.guidanceScale),
      shift: Number(body.shift),
      seed: Number(body.seed),
      thinking: body.thinking !== false,
      audioFormat: typeof body.audioFormat === "string" ? body.audioFormat : "wav",
      instrumental
    },
    creds.token
  );
  const cleanBase = creds.baseUrl.replace(/\/+$/, "").replace(/\/v1$/i, "");
  const candidateEndpoints = [`${cleanBase}/release_task`, `${cleanBase}/v1/music/generate`];
  let lastStatus = 500;
  let lastError = "Failed to submit generation task.";
  for (const endpoint of candidateEndpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15e3);
    try {
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.token}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (upstream.status === 404) {
        lastStatus = 404;
        lastError = `Endpoint ${endpoint} not found.`;
        continue;
      }
      const text = await upstream.text();
      let parsed = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        lastStatus = upstream.status || 500;
        lastError = `Unexpected non-JSON response from ${endpoint} (HTTP ${upstream.status}).`;
        continue;
      }
      if (!upstream.ok) {
        const errField = parsed.error;
        const msg = typeof errField === "object" && errField !== null && "message" in errField ? String(errField.message) : String(errField || parsed.message || `Generation request failed (HTTP ${upstream.status}).`);
        res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 500).json({ error: msg });
        return;
      }
      const dataObj = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
      const taskId = String(dataObj.task_id || dataObj.job_id || dataObj.id || "").trim();
      if (!taskId) {
        res.status(500).json({ error: "Upstream response did not include a task_id or job_id." });
        return;
      }
      res.json({
        taskId,
        status: "queued",
        model,
        inferenceSteps: payload.inference_steps,
        guidanceScale: payload.guidance_scale,
        shift: payload.shift,
        taskType: payload.task_type
      });
      return;
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : "Failed to submit generation task.";
    }
  }
  res.status(lastStatus >= 400 && lastStatus < 500 ? lastStatus : 500).json({ error: lastError });
});
app.post("/api/acemusic/task", async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: "Connect your ACE-Step API account first." });
    return;
  }
  const taskId = String(req.body?.taskId || "").trim().slice(0, 160);
  if (!taskId || /[\r\n?#\\]/.test(taskId)) {
    res.status(400).json({ error: "Missing or invalid taskId." });
    return;
  }
  const cleanBase = creds.baseUrl.replace(/\/+$/, "").replace(/\/v1$/i, "");
  const attempts = [
    () => fetch(`${cleanBase}/query_result`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ task_id_list: [taskId], ai_token: creds.token })
    }),
    () => fetch(`${cleanBase}/v1/jobs/${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        Accept: "application/json"
      }
    })
  ];
  let lastError = "Failed to query task status.";
  for (const run of attempts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      const upstream = await run();
      clearTimeout(timer);
      if (upstream.status === 404) {
        lastError = "Task endpoint returned 404.";
        continue;
      }
      const parsed = await upstream.json().catch(() => null);
      if (!upstream.ok || !parsed) {
        lastError = `Failed to poll task status (HTTP ${upstream.status}).`;
        continue;
      }
      res.json(normalizeTaskResult(taskId, parsed));
      return;
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : "Failed to query task status.";
    }
  }
  res.status(500).json({ error: lastError });
});
app.get("/api/acemusic/audio", async (req, res) => {
  const creds = resolveActiveCredentials(req.headers.authorization);
  if (!creds) {
    res.status(401).json({ error: "Authentication required to fetch generated audio." });
    return;
  }
  const rawUrl = String(req.query.url || "").trim();
  if (!isAllowedAudioUrl(rawUrl)) {
    res.status(400).json({ error: "Blocked audio URL outside allowed acemusic.ai / acedata.cloud domains." });
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2e4);
  try {
    const upstream = await fetch(rawUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${creds.token}` },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Failed to download audio (HTTP ${upstream.status}).` });
      return;
    }
    const contentType = upstream.headers.get("content-type") || "audio/mpeg";
    const arrayBuffer = await upstream.arrayBuffer();
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    clearTimeout(timer);
    const message = err instanceof Error ? err.message : "Failed to stream generated audio.";
    res.status(500).json({ error: message });
  }
});
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      appType: "spa"
    });
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest("/@vite/client");
        if (!transformed?.code) {
          next();
          return;
        }
        const patched = transformed.code.replace(
          "transport.connect(createHMRHandler(handleMessage));",
          "transport.connect = async () => {}; transport.disconnect = async () => {}; transport.send = async () => {}; transport.invoke = async () => undefined; /* HMR WebSocket disabled in Express middleware mode */"
        );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, HOST, () => {
    const displayHost = HOST === "0.0.0.0" ? "localhost" : HOST;
    console.log(`AIO Studio server listening on http://${displayHost}:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
