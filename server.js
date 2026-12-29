// server.ts
import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// server/acemusic.ts
import crypto from "node:crypto";

// src/utils/modelModalities.ts
var VALID_MODALITIES = /* @__PURE__ */ new Set([
  "text",
  "image",
  "audio",
  "video"
]);
var MODALITY_ORDER = {
  text: 0,
  image: 1,
  audio: 2,
  video: 3
};
function normalizeModalityToken(raw) {
  if (typeof raw !== "string") return null;
  const token = raw.trim().toLowerCase();
  if (!token) return null;
  if (VALID_MODALITIES.has(token)) {
    return token;
  }
  if (token === "vision" || token === "images" || token === "img" || token === "image_url") {
    return "image";
  }
  if (token === "speech" || token === "voice" || token === "tts" || token === "stt" || token === "music" || token === "sound" || token === "audio_url") {
    return "audio";
  }
  if (token === "vid" || token === "videos" || token === "video_url") {
    return "video";
  }
  if (token === "chat" || token === "completion" || token === "code" || token === "reasoning" || token === "json" || token === "file") {
    return "text";
  }
  return null;
}
function sanitizeModalityList(raw, fallback = ["text"]) {
  const collected = /* @__PURE__ */ new Set();
  const pushToken = (val) => {
    const parsed = normalizeModalityToken(val);
    if (parsed) collected.add(parsed);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      pushToken(item);
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(/[+,|/\s]+/)) {
      pushToken(part);
    }
  }
  if (collected.size === 0) {
    return [...fallback];
  }
  return Array.from(collected).sort((a, b) => MODALITY_ORDER[a] - MODALITY_ORDER[b]);
}
function parseArrowModalityString(raw) {
  if (typeof raw !== "string") return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const arrowMatch = trimmed.split(/->|=>|→/);
  if (arrowMatch.length >= 2) {
    const inputList = sanitizeModalityList(arrowMatch[0], []);
    const outputList = sanitizeModalityList(arrowMatch[1], []);
    return {
      inputModalities: inputList.length > 0 ? inputList : void 0,
      outputModalities: outputList.length > 0 ? outputList : void 0
    };
  }
  const single = sanitizeModalityList(trimmed, []);
  return single.length > 0 ? { inputModalities: single } : {};
}
function hasAnyPattern(haystack, patterns) {
  return patterns.some((re) => re.test(haystack));
}
function inferModelModalities(modelId, descriptionOrName, context) {
  const id = (modelId || "").toLowerCase();
  const extra = `${descriptionOrName || ""} ${context?.description || ""}`.toLowerCase();
  const combined = `${id} ${extra}`.trim();
  const provider = (context?.providerId || "").toLowerCase();
  if (hasAnyPattern(combined, [
    /\bveo\b/,
    /veo[-_ ]?\d/,
    /\bsora\b/,
    /sora[-_ ]?\d/,
    /\brunway\b/,
    /\bkling\b/,
    /\bluma[-_ ]?(ray|dream)/,
    /\bpika\b/,
    /\bminimax[-_ ]?video/,
    /\bhunyuan[-_ ]?video/,
    /\bwan[-_ ]?2/,
    /\btext[-_ ]to[-_ ]video\b/
  ])) {
    return {
      inputModalities: combined.includes("image") || combined.includes("i2v") ? ["text", "image"] : ["text"],
      outputModalities: ["video"]
    };
  }
  if (context?.protocol === "acestep" || hasAnyPattern(combined, [/\bacestep\b/, /ace[-_ ]?step/, /\blyria\b/, /\bsuno\b/, /\budio\b/, /\bmusicgen\b/])) {
    const tasks = (context?.supportedTasks || []).map((t) => t.toLowerCase());
    const acceptsAudio = id.includes("base") || tasks.some((t) => t.includes("cover") || t.includes("repaint") || t.includes("extract") || t.includes("lego"));
    return {
      inputModalities: acceptsAudio ? ["text", "audio"] : ["text"],
      outputModalities: ["audio"]
    };
  }
  if (hasAnyPattern(combined, [
    /\btts\b/,
    /[-_ ]tts/,
    /tts[-_ ]/,
    /\beleven/,
    /\bplayai[-_ ]tts/,
    /\bchatterbox\b/,
    /\bkokoro\b/,
    /\borpheus\b/
  ])) {
    return {
      inputModalities: ["text"],
      outputModalities: ["audio"]
    };
  }
  if (hasAnyPattern(combined, [/\bwhisper\b/, /\btranscribe\b/, /\basr\b/, /\bspeech[-_ ]to[-_ ]text\b/])) {
    return {
      inputModalities: ["audio"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(combined, [
    /\bimagen\b/,
    /dall[-_ ]?e/,
    /\bgpt[-_ ]?image\b/,
    /grok[-_ ]?2[-_ ]?image/,
    /grok[-_ ]?image/,
    /\bflux\b/,
    /stable[-_ ]?diffusion/,
    /\bsdxl\b/,
    /\bsd[-_ ]?3/,
    /\bmidjourney\b/,
    /\bideogram\b/,
    /\brecraft\b/,
    /\bkandinsky\b/,
    /\bplayground[-_ ]v/,
    /[-_ ]image[-_ ]gen/,
    /text[-_ ]to[-_ ]image/
  ])) {
    const acceptsImage = combined.includes("edit") || combined.includes("inpaint") || combined.includes("img2img") || combined.includes("kontext");
    return {
      inputModalities: acceptsImage ? ["text", "image"] : ["text"],
      outputModalities: ["image"]
    };
  }
  if (hasAnyPattern(combined, [
    /realtime/,
    /[-_ ]omni/,
    /qwen[\d.]*[-_ ]?omni/,
    /gpt[-_ ]?4o[-_ ]?(mini[-_ ]?)?(audio|realtime)/,
    /gemini[-_ ]?live/,
    /native[-_ ]audio/
  ])) {
    return {
      inputModalities: ["text", "image", "audio"],
      outputModalities: ["text", "audio"]
    };
  }
  if (id.includes("gemini") && id.includes("image") || id.includes("nano-banana")) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text", "image"]
    };
  }
  if (provider === "gemini" || hasAnyPattern(id, [
    /^gemini[-_ ]?(1\.5|2|2\.5|3|4|flash|pro|ultra|exp|latest|helium|hydrogen)/,
    /\bgemini[-_ ]?(1\.5|2|2\.5|3|4)\b/
  ])) {
    if (/gemini[-_ ]?1\.0[-_ ]?pro(?!.*vision)/.test(id)) {
      return { inputModalities: ["text"], outputModalities: ["text"] };
    }
    if (/gemma[-_ ]?3/.test(id)) {
      return { inputModalities: ["text", "image"], outputModalities: ["text"] };
    }
    if (/gemma/.test(id)) {
      return { inputModalities: ["text"], outputModalities: ["text"] };
    }
    return {
      inputModalities: ["text", "image", "audio", "video"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(id, [
    /\bgpt[-_ ]?4o\b/,
    /gpt[-_ ]?4o[-_ ]/,
    /\bgpt[-_ ]?4\.1\b/,
    /gpt[-_ ]?4\.1[-_ ]/,
    /\bgpt[-_ ]?4\.5\b/,
    /\bgpt[-_ ]?5\b/,
    /gpt[-_ ]?5[-_ .]/,
    /\bgpt[-_ ]?4[-_ ]?(turbo|vision)/,
    /\bo1(?!.*mini)\b/,
    /\bo3\b/,
    /o3[-_ ]/,
    /\bo4[-_ ]?mini/,
    /\bchatgpt[-_ ]?4o\b/
  ])) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(id, [/claude[-_ ]?(3|4|sonnet[-_ ]?4|opus[-_ ]?4|haiku[-_ ]?4)/])) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(id, [/\bvoxtral\b/])) {
    return {
      inputModalities: ["text", "audio"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(id, [/\bpixtral\b/, /mistral[-_ ]?(small|medium|large)[-_ ]?(3|25)/])) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(id, [/grok[-_ ]?(2[-_ ]?vision|vision|3|4)/])) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text"]
    };
  }
  if (hasAnyPattern(combined, [
    /llama[-_ ]?4/,
    /llama[-_ ]?3\.2[-_ ]?\d+b[-_ ]?vision/,
    /mllama/,
    /\bllava\b/,
    /\bmoondream\b/,
    /\bminicpm[-_ ]?v\b/,
    /\binternvl\b/,
    /\bqwen[\d.]*[-_ ]?vl\b/,
    /[-_ ]vl[-_ :\d]/,
    /[-_ ]vl$/,
    /\bvision\b/,
    /\bmultimodal\b/,
    /gemma[-_ ]?3/,
    /molmo/,
    /granite[-_ ]?vision/,
    /phi[-_ ]?(3\.5|4)[-_ ]?vision/,
    /kimi[-_ ]?vl/
  ])) {
    return {
      inputModalities: ["text", "image"],
      outputModalities: ["text"]
    };
  }
  return {
    inputModalities: ["text"],
    outputModalities: ["text"]
  };
}
function extractModalitiesFromPayload(rawItem, context) {
  const item = rawItem && typeof rawItem === "object" ? rawItem : {};
  const modelId = String(item.id || item.name || item.model || "");
  const description = String(item.description || item.displayName || "");
  const arch = item.architecture && typeof item.architecture === "object" ? item.architecture : {};
  const details = item.details && typeof item.details === "object" ? item.details : {};
  let explicitInputs;
  let explicitOutputs;
  const rawIn = arch.input_modalities ?? arch.inputModalities ?? item.input_modalities ?? item.inputModalities;
  if (Array.isArray(rawIn) || typeof rawIn === "string") {
    const parsed = sanitizeModalityList(rawIn, []);
    if (parsed.length > 0) explicitInputs = parsed;
  }
  const rawOut = arch.output_modalities ?? arch.outputModalities ?? item.output_modalities ?? item.outputModalities;
  if (Array.isArray(rawOut) || typeof rawOut === "string") {
    const parsed = sanitizeModalityList(rawOut, []);
    if (parsed.length > 0) explicitOutputs = parsed;
  }
  if (!explicitInputs || !explicitOutputs) {
    const arrowSpec = parseArrowModalityString(arch.modality ?? item.modality);
    if (!explicitInputs && arrowSpec.inputModalities) {
      explicitInputs = arrowSpec.inputModalities;
    }
    if (!explicitOutputs && arrowSpec.outputModalities) {
      explicitOutputs = arrowSpec.outputModalities;
    }
  }
  if (!explicitInputs && Array.isArray(item.modalities)) {
    const parsed = sanitizeModalityList(item.modalities, []);
    if (parsed.length > 0) {
      explicitInputs = parsed;
      if (!explicitOutputs) explicitOutputs = parsed;
    }
  }
  const ollamaFamilies = Array.isArray(details.families) ? details.families.map((f) => String(f).toLowerCase()) : typeof details.family === "string" ? [details.family.toLowerCase()] : [];
  const ollamaCapabilities = Array.isArray(item.capabilities) ? item.capabilities.map((c) => String(c).toLowerCase()) : [];
  if (!explicitInputs && (ollamaCapabilities.includes("vision") || ollamaFamilies.some(
    (f) => ["clip", "mllama", "gemma3", "qwen25vl", "qwen2vl", "llama4", "vision"].includes(f)
  ))) {
    explicitInputs = ["text", "image"];
  }
  const rawType = typeof item.type === "string" ? item.type.toLowerCase() : "";
  if (!explicitOutputs && rawType) {
    if (rawType === "image") {
      explicitInputs = explicitInputs ?? ["text"];
      explicitOutputs = ["image"];
    } else if (rawType === "audio") {
      explicitInputs = explicitInputs ?? ["text"];
      explicitOutputs = ["audio"];
    } else if (rawType === "video") {
      explicitInputs = explicitInputs ?? ["text"];
      explicitOutputs = ["video"];
    }
  }
  const gemMethods = Array.isArray(item.supportedGenerationMethods) ? item.supportedGenerationMethods.map((m) => String(m)) : [];
  if (gemMethods.length > 0) {
    if (gemMethods.includes("bidiGenerateContent") && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ["text", "image", "audio"];
      explicitOutputs = ["text", "audio"];
    } else if (gemMethods.includes("predictLongRunning") && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ["text", "image"];
      explicitOutputs = ["video"];
    } else if (gemMethods.includes("predict") && !gemMethods.includes("generateContent") && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ["text"];
      explicitOutputs = ["image"];
    }
  }
  const inferred = inferModelModalities(modelId, description, {
    ...context,
    supportedTasks: Array.isArray(item.supportedTasks) ? item.supportedTasks.map((t) => String(t)) : context?.supportedTasks
  });
  return {
    inputModalities: explicitInputs && explicitInputs.length > 0 ? explicitInputs : inferred.inputModalities,
    outputModalities: explicitOutputs && explicitOutputs.length > 0 ? explicitOutputs : inferred.outputModalities
  };
}
function resolveModelModalities(inputModalities, outputModalities, modelId, context) {
  const hasIn = Array.isArray(inputModalities) && inputModalities.length > 0;
  const hasOut = Array.isArray(outputModalities) && outputModalities.length > 0;
  if (hasIn && hasOut) {
    return {
      inputModalities: sanitizeModalityList(inputModalities),
      outputModalities: sanitizeModalityList(outputModalities)
    };
  }
  const inferred = inferModelModalities(modelId, context?.description, context);
  return {
    inputModalities: hasIn ? sanitizeModalityList(inputModalities) : inferred.inputModalities,
    outputModalities: hasOut ? sanitizeModalityList(outputModalities) : inferred.outputModalities
  };
}

// server/acemusic.ts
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
    capabilities: ["Text-to-Music", "Lyrics", "8-Step Fast"],
    inputModalities: ["text"],
    outputModalities: ["audio"]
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
    capabilities: ["Text-to-Music", "Lyrics", "Studio CFG"],
    inputModalities: ["text"],
    outputModalities: ["audio"]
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
    capabilities: ["Text-to-Music", "Cover", "Repaint", "Extract"],
    inputModalities: ["text", "audio"],
    outputModalities: ["audio"]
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
      const id2 = item.trim();
      const modalities2 = extractModalitiesFromPayload({ id: id2 }, { protocol: "acestep" });
      models.push({
        id: id2,
        name: id2,
        description: "Online ACE Music model",
        capabilities: ["Text-to-Music", "Lyrics"],
        inputModalities: modalities2.inputModalities,
        outputModalities: modalities2.outputModalities
      });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const m = item;
    const id = String(m.id || m.model || m.name || "").trim();
    if (!id) continue;
    const caps = Array.isArray(m.capabilities) ? m.capabilities.map(String).slice(0, 6) : ["Text-to-Music", "Lyrics"];
    const modalities = extractModalitiesFromPayload(
      { ...m, id },
      { protocol: "acestep", supportedTasks: caps }
    );
    models.push({
      id,
      name: String(m.name || m.display_name || id).trim(),
      description: String(m.description || "Online ACE Music generation model").slice(0, 180),
      maxDurationSec: typeof m.max_duration === "number" ? m.max_duration : void 0,
      capabilities: caps,
      inputModalities: modalities.inputModalities,
      outputModalities: modalities.outputModalities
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

// server.ts
import { ProviderError as ProviderError2 } from "@alsania-io/ai-router";

// server/aiRouter.ts
import {
  AdaptiveHealthStrategy,
  BaseProvider,
  CapabilityRouter,
  CircuitBreaker,
  EventBus,
  MemoryConfigurationSource,
  MetricsTracker,
  NoProviderAvailableError,
  ProviderError,
  QuotaTracker,
  Registry
} from "@alsania-io/ai-router";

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
  const protocol = BYOK_PROVIDERS[providerId]?.protocol;
  const pushModel = (idRaw, nameRaw, contextLength, rawItem) => {
    const id = idRaw.trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    const modalities = rawItem && typeof rawItem === "object" ? extractModalitiesFromPayload(
      { ...rawItem, id },
      { providerId, protocol }
    ) : inferModelModalities(id, nameRaw, { providerId, protocol });
    models.push({
      id,
      name: (nameRaw || id).trim(),
      providerId,
      contextLength,
      inputModalities: modalities.inputModalities,
      outputModalities: modalities.outputModalities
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
        typeof m.inputTokenLimit === "number" ? m.inputTokenLimit : void 0,
        m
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
      pushModel(id, label, ctxLen, m);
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
  const expectJson = params.expectJson !== false;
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
            ...expectJson ? { responseMimeType: "application/json" } : {},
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
    let res = await callOpenAi(expectJson);
    if (expectJson && res.status === 400) {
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

// server/aiRouter.ts
var REASONING_MODEL_RE = /(^o[134]($|[-_])|deepseek[-_ ]?r1|reasoner|thinking|gemini[-_ ]?(2\.5[-_ ]?pro|helium|hydrogen|3)|claude[-_ ]?(3\.[57]|4)|gpt[-_ ]?(4\.1|4\.5|4o|5)|grok[-_ ]?[34]|qwen.*qwq)/i;
var CODE_MODEL_RE = /(coder|codestral|devstral|starcoder|code[-_ ]?llama)/i;
var NON_JSON_STRICT_RE = /(^o1[-_ ]?mini|^o1[-_ ]?preview|gemma[-_ ]?1)/i;
var NON_CHAT_AUTO_RE = /(realtime|audio[-_ ]?preview|transcribe|guard|moderation|embed|rerank|search[-_ ]?preview|computer[-_ ]?use|deep[-_ ]?research)/i;
var PREFERRED_AUTO_MODEL_PRIORITY = [
  "gemini-helium",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gpt-4o-mini",
  "gpt-4.1-mini",
  "gpt-4o",
  "claude-sonnet-4",
  "claude-3-7-sonnet",
  "claude-3-5-sonnet",
  "claude-3-5-haiku",
  "llama-3.3-70b",
  "deepseek-chat",
  "mistral-small",
  "grok-3-mini",
  "acestep-v15-xl-turbo",
  "acestep-v15-xl-sft",
  "acestep-v15-xl-base"
];
function modelPriorityScore(modelId) {
  const lower = modelId.toLowerCase();
  const idx = PREFERRED_AUTO_MODEL_PRIORITY.findIndex((p) => lower.includes(p));
  return idx === -1 ? 999 : idx;
}
function extractHttpStatusFromError(err) {
  if (err instanceof ProviderError) return err.status;
  if (!(err instanceof Error)) return null;
  const match = err.message.match(/HTTP\s+(\d{3})/i);
  return match ? Number(match[1]) : null;
}
function inferRouterCapabilities(modelId, options) {
  const resolved = resolveModelModalities(
    options?.inputModalities,
    options?.outputModalities,
    modelId,
    {
      providerId: options?.providerId,
      protocol: options?.protocol
    }
  );
  const caps = /* @__PURE__ */ new Set();
  const outputsText = resolved.outputModalities.includes("text");
  const acceptsText = resolved.inputModalities.includes("text");
  if (outputsText && acceptsText && !NON_CHAT_AUTO_RE.test(modelId)) {
    caps.add("text");
    if (!NON_JSON_STRICT_RE.test(modelId)) {
      caps.add("structured_output");
    }
  }
  if (resolved.inputModalities.includes("image")) {
    caps.add("vision");
  }
  if (resolved.inputModalities.includes("audio") && outputsText) {
    caps.add("speech_to_text");
  }
  if (resolved.outputModalities.includes("audio")) {
    caps.add("text_to_speech");
  }
  if (resolved.outputModalities.includes("image")) {
    caps.add("image_gen");
  }
  if (outputsText && REASONING_MODEL_RE.test(modelId)) {
    caps.add("reasoning");
  }
  if (outputsText && CODE_MODEL_RE.test(modelId)) {
    caps.add("code");
  }
  return Array.from(caps);
}
function capabilitiesForTask(mode, subtask) {
  switch (mode) {
    case "compose":
    case "lyrics-json":
      return ["text", "structured_output"];
    case "toolkit":
      if (subtask === "critique" || subtask === "wordplay" || subtask === "polish") {
        return ["text", "reasoning"];
      }
      return ["text"];
    case "style":
    case "lyrics-text":
    default:
      return ["text"];
  }
}
function capabilitiesForMusicTask(taskType) {
  if (taskType === "cover" || taskType === "repaint" || taskType === "extract") {
    return ["text_to_speech", "speech_to_text"];
  }
  return ["text_to_speech"];
}
var ServerGeminiRouterAdapter = class extends BaseProvider {
  static {
    this.providerId = "server-gemini";
  }
  constructor(getAiClient2) {
    const config = {
      id: "server-gemini",
      name: "Server Gemini",
      base_url: "https://generativelanguage.googleapis.com",
      auth: "api_key",
      limit_scope: "account",
      openai_compatible: false,
      confidence: "live_console",
      models: [
        {
          id: "gemini-helium",
          capabilities: ["text", "structured_output", "reasoning", "vision"],
          context_window: 1e6,
          limits: { rpm: 60, rpd: 1500 }
        }
      ]
    };
    super(config);
    this.getAiClient = getAiClient2;
  }
  async invoke(request, model) {
    const ai = this.getAiClient();
    if (!ai) {
      throw new ProviderError("GEMINI_API_KEY is not configured on the server.", 401);
    }
    const payload = request.payload || {};
    try {
      const interaction = await ai.interactions.create({
        model: model.id,
        store: false,
        system_instruction: payload.systemPrompt,
        input: payload.userPrompt,
        generation_config: {
          thinking_level: "low"
        },
        ...payload.jsonSchema ? {
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: payload.jsonSchema
          }
        } : {}
      });
      const text = interaction.output_text?.trim() || "";
      if (!text) {
        throw new ProviderError("Empty response received from Server Gemini.", 502);
      }
      return {
        servedBy: { provider: this.config.id, model: model.id },
        data: { text }
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const status = extractHttpStatusFromError(err) || 500;
      const message = err instanceof Error ? err.message : "Server Gemini request failed.";
      throw new ProviderError(message, status);
    }
  }
};
var ByokVaultRouterAdapter = class extends BaseProvider {
  constructor(providerId, apiKey, models, preferredModel) {
    const meta = BYOK_PROVIDERS[providerId];
    const selectedModels = selectRepresentativeModels(models, preferredModel, providerId, meta.protocol);
    const config = {
      id: providerId,
      name: meta.name,
      base_url: meta.baseUrl,
      auth: "api_key",
      limit_scope: "account",
      openai_compatible: meta.protocol === "openai",
      confidence: "official",
      models: selectedModels
    };
    super(config);
    this.providerIdValue = providerId;
    this.apiKeyValue = apiKey;
  }
  async invoke(request, model) {
    const payload = request.payload || {};
    try {
      const text = await generateWithByok({
        providerId: this.providerIdValue,
        apiKey: this.apiKeyValue,
        modelId: model.id,
        systemPrompt: payload.systemPrompt,
        userPrompt: payload.userPrompt,
        expectJson: payload.expectJson ?? true
      });
      return {
        servedBy: { provider: this.config.id, model: model.id },
        data: { text }
      };
    } catch (err) {
      const status = extractHttpStatusFromError(err) || 500;
      const message = err instanceof Error ? err.message : `Request to ${this.config.name} failed.`;
      throw new ProviderError(message, status, status === 429 ? 5e3 : void 0);
    }
  }
  translateError(err) {
    return super.translateError(err);
  }
};
var AceMusicSessionRouterAdapter = class extends BaseProvider {
  constructor(providerId, baseUrl, token, extraModelIds = []) {
    const cleanBase = baseUrl.replace(/\/+$/, "").replace(/\/v1$/i, "");
    const seen = /* @__PURE__ */ new Set();
    const models = [];
    const addMusicModel = (id, supportsBaseTasks) => {
      const trimmed = id.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      const isBase = supportsBaseTasks || /base/i.test(trimmed);
      models.push({
        id: trimmed,
        capabilities: isBase ? ["text_to_speech", "speech_to_text"] : ["text_to_speech"],
        limits: { rpm: 30, rpd: 500 }
      });
    };
    for (const m of ACE_STEP_XL_MODELS) {
      addMusicModel(
        m.id,
        Boolean(m.supportedTasks?.some((t) => t === "cover" || t === "repaint" || t === "extract"))
      );
    }
    for (const id of extraModelIds) {
      addMusicModel(id, false);
    }
    const config = {
      id: providerId,
      name: ACEMUSIC_PROVIDERS[providerId]?.label || "ACE Music",
      base_url: cleanBase,
      auth: "bearer",
      limit_scope: "account",
      openai_compatible: false,
      confidence: "official",
      models
    };
    super(config);
    this.baseUrlValue = cleanBase;
    this.tokenValue = token;
  }
  async invoke(request, model) {
    const p = request.payload;
    const payload = buildAceStepPayload(
      {
        model: model.id,
        prompt: p.prompt,
        lyrics: p.lyrics,
        bpm: p.bpm,
        keySignature: p.keySignature,
        durationSeconds: p.durationSeconds,
        language: p.language,
        taskType: p.taskType,
        inferenceSteps: p.inferenceSteps,
        guidanceScale: p.guidanceScale,
        shift: p.shift,
        seed: p.seed,
        thinking: p.thinking,
        audioFormat: p.audioFormat,
        instrumental: p.instrumental
      },
      this.tokenValue
    );
    const candidateEndpoints = [`${this.baseUrlValue}/release_task`, `${this.baseUrlValue}/v1/music/generate`];
    let lastStatus = 500;
    let lastError = "Failed to submit generation task.";
    for (const endpoint of candidateEndpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15e3);
      try {
        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.tokenValue}`,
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
          throw new ProviderError(
            msg,
            upstream.status,
            upstream.status === 429 ? 5e3 : void 0
          );
        }
        const dataObj = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
        const taskId = String(dataObj.task_id || dataObj.job_id || dataObj.id || "").trim();
        if (!taskId) {
          throw new ProviderError("Upstream response did not include a task_id or job_id.", 502);
        }
        return {
          servedBy: { provider: this.config.id, model: model.id },
          data: {
            taskId,
            inferenceSteps: payload.inference_steps,
            guidanceScale: payload.guidance_scale,
            shift: payload.shift,
            taskType: payload.task_type
          }
        };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof ProviderError) throw err;
        lastError = err instanceof Error ? err.message : "Failed to submit generation task.";
      }
    }
    throw new ProviderError(lastError, lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502);
  }
};
function selectRepresentativeModels(models, preferredModel, providerId, protocol) {
  const ranked = [...models].sort((a, b) => {
    if (preferredModel && a.id === preferredModel) return -1;
    if (preferredModel && b.id === preferredModel) return 1;
    return modelPriorityScore(a.id) - modelPriorityScore(b.id) || a.id.localeCompare(b.id);
  });
  const limit = preferredModel ? 12 : 6;
  return ranked.slice(0, limit).map((m) => ({
    id: m.id,
    capabilities: inferRouterCapabilities(m.id, {
      inputModalities: m.inputModalities,
      outputModalities: m.outputModalities,
      providerId,
      protocol
    }),
    context_window: m.contextLength,
    limits: { rpm: 30, rpd: 1e3 }
  }));
}
var StudioRoutingStrategy = class extends AdaptiveHealthStrategy {
  rank(candidates, request, context) {
    const scoreCandidate = (c) => {
      let score = 0;
      if (request.preferredProvider && request.preferredModel) {
        if (c.adapter.config.id === request.preferredProvider && c.model.id === request.preferredModel) {
          score += 1e3;
        }
      } else if (request.preferredProvider && c.adapter.config.id === request.preferredProvider) {
        score += 500;
      }
      const confidenceWeight = {
        live_console: 40,
        official: 30,
        official_dynamic: 20,
        unverified: 10
      };
      score += confidenceWeight[c.adapter.config.confidence] ?? 0;
      if (context.metricsTracker) {
        const m = context.metricsTracker.getMetrics(c.adapter.config.id);
        if (!m.isHealthy) score -= 50;
        if (m.successRate < 0.8) score -= 20;
        if (m.avgLatencyMs > 2e3) score -= 10;
      }
      return score;
    };
    return [...candidates].sort((a, b) => {
      const scoreDiff = scoreCandidate(b) - scoreCandidate(a);
      if (scoreDiff !== 0) return scoreDiff;
      const prioDiff = modelPriorityScore(a.model.id) - modelPriorityScore(b.model.id);
      if (prioDiff !== 0) return prioDiff;
      return a.adapter.config.id.localeCompare(b.adapter.config.id) || a.model.id.localeCompare(b.model.id);
    });
  }
};
var StudioAiRouterEngine = class {
  constructor(getGeminiClient, extraAdaptersFactory) {
    this.quota = new QuotaTracker();
    this.breaker = new CircuitBreaker(3, 5e3, 6e4);
    this.metrics = new MetricsTracker();
    this.eventBus = new EventBus();
    this.strategy = new StudioRoutingStrategy();
    this.getGeminiClient = getGeminiClient;
    this.extraAdaptersFactory = extraAdaptersFactory;
  }
  buildRegistry(options) {
    const registry = new Registry(new MemoryConfigurationSource({ providers: [] }));
    const allowProvider = (id) => !options.strictPinProvider || options.strictPinProvider === id;
    if (this.getGeminiClient() && allowProvider("server-gemini")) {
      registry.registerAdapter(new ServerGeminiRouterAdapter(this.getGeminiClient));
    }
    const vault = getByokVault(options.sessionId);
    if (vault) {
      for (const [providerId, stored] of vault.keys.entries()) {
        if (!allowProvider(providerId) || stored.models.length === 0) continue;
        const pinModel = options.preferredProvider === providerId ? options.preferredModel : void 0;
        registry.registerAdapter(
          new ByokVaultRouterAdapter(providerId, stored.apiKey, stored.models, pinModel)
        );
      }
    }
    if (this.extraAdaptersFactory) {
      for (const adapter of this.extraAdaptersFactory()) {
        if (allowProvider(adapter.config.id)) {
          registry.registerAdapter(adapter);
        }
      }
    }
    return registry;
  }
  getStatus(sessionId) {
    const registry = this.buildRegistry({ sessionId });
    const allCaps = /* @__PURE__ */ new Set();
    const providersAvailable = registry.getAllAdapters().map((adapter) => {
      const caps = /* @__PURE__ */ new Set();
      for (const m of adapter.config.models) {
        for (const c of m.capabilities) {
          caps.add(c);
          allCaps.add(c);
        }
      }
      const mStats = this.metrics.getMetrics(adapter.config.id);
      const circuit = this.breaker.getStatus(adapter.config.id);
      return {
        id: adapter.config.id,
        name: adapter.config.name,
        modelCount: adapter.config.models.length,
        capabilities: Array.from(caps),
        healthy: mStats.isHealthy && !circuit.isOpen,
        circuitOpen: circuit.isOpen,
        avgLatencyMs: Math.round(mStats.avgLatencyMs),
        successRate: Number(mStats.successRate.toFixed(2))
      };
    });
    return {
      package: "@alsania-io/ai-router",
      providersAvailable,
      capabilitiesSupported: Array.from(allCaps)
    };
  }
  async routeTask(params) {
    const normalizedProvider = (params.preferredProvider || "").trim();
    const isAuto = !normalizedProvider || normalizedProvider === "auto";
    const normalizedModel = params.preferredModel && params.preferredModel !== "auto" ? params.preferredModel.trim() : void 0;
    if (!isAuto && normalizedProvider !== "server-gemini" && !isByokProviderId(normalizedProvider)) {
      throw new ProviderError("Unsupported AI provider.", 400);
    }
    if (!isAuto && normalizedProvider !== "server-gemini") {
      const vault = getByokVault(params.sessionId);
      if (!vault?.keys.get(normalizedProvider)) {
        const name = BYOK_PROVIDERS[normalizedProvider]?.name || normalizedProvider;
        throw new ProviderError(
          `No active API key connected for ${name}. Add it in Settings \u2192 API Keys, or switch model to Auto-Route.`,
          401
        );
      }
      if (!normalizedModel && params.allowFailover === false) {
        throw new ProviderError("Please select a model for the chosen provider.", 400);
      }
    }
    const strictPin = !isAuto && params.allowFailover === false;
    const registry = this.buildRegistry({
      sessionId: params.sessionId,
      preferredProvider: isAuto ? void 0 : normalizedProvider,
      preferredModel: normalizedModel,
      strictPinProvider: strictPin ? normalizedProvider : void 0
    });
    if (registry.getAllAdapters().length === 0) {
      throw new ProviderError(
        "No AI providers are connected. Configure GEMINI_API_KEY on the server or connect a key in Settings \u2192 API Keys.",
        503
      );
    }
    let targetCapabilities = [...params.capabilities];
    if (targetCapabilities.includes("reasoning") && registry.getCandidates(targetCapabilities).length === 0) {
      targetCapabilities = targetCapabilities.filter((c) => c !== "reasoning");
    }
    if (strictPin && normalizedModel) {
      const adapter = registry.getAdapter(normalizedProvider);
      if (adapter && !adapter.config.models.some((m) => m.id === normalizedModel)) {
        adapter.config.models.unshift({
          id: normalizedModel,
          capabilities: targetCapabilities.length > 0 ? targetCapabilities : ["text"]
        });
      }
    }
    let lastUpstreamError = null;
    const requestBus = new EventBus();
    requestBus.on("request:start", (ev) => this.eventBus.emit("request:start", ev));
    requestBus.on("request:success", (ev) => this.eventBus.emit("request:success", ev));
    requestBus.on(
      "provider:rate_limited",
      (ev) => this.eventBus.emit("provider:rate_limited", ev)
    );
    requestBus.on("request:fallback", (ev) => {
      lastUpstreamError = `${ev.attemptedProvider}/${ev.attemptedModel}: ${ev.error}`;
      this.eventBus.emit("request:fallback", ev);
    });
    const router = new CapabilityRouter(
      registry,
      this.quota,
      this.breaker,
      this.metrics,
      requestBus,
      this.strategy
    );
    const request = {
      capabilities: targetCapabilities.length > 0 ? targetCapabilities : ["text"],
      payload: {
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        expectJson: params.expectJson,
        jsonSchema: params.jsonSchema
      },
      preferredProvider: isAuto ? void 0 : normalizedProvider,
      preferredModel: normalizedModel,
      timeoutMs: params.timeoutMs ?? 28e3
    };
    try {
      const response = await router.route(request);
      return {
        text: response.data.text,
        servedBy: response.servedBy,
        routedCapabilities: request.capabilities,
        autoRouted: isAuto
      };
    } catch (err) {
      if (err instanceof NoProviderAvailableError) {
        if (lastUpstreamError) {
          throw new ProviderError(`All capable AI providers failed (${lastUpstreamError})`, 502);
        }
        throw new ProviderError(
          `No connected model supports required capabilities (${err.capabilities.join(", ")}).`,
          503
        );
      }
      throw err;
    }
  }
  async routeMusicTask(params) {
    const creds = resolveActiveCredentials(params.authHeader);
    if (!creds) {
      throw new ProviderError("Connect your ACE-Step API account before generating audio.", 401);
    }
    const rawPreferred = (params.preferredModel || "").trim();
    const isAuto = !rawPreferred || rawPreferred === "auto" || rawPreferred === "__auto__";
    const registry = new Registry(new MemoryConfigurationSource({ providers: [] }));
    const adapter = new AceMusicSessionRouterAdapter(
      creds.providerId,
      creds.baseUrl,
      creds.token,
      !isAuto ? [rawPreferred] : []
    );
    registry.registerAdapter(adapter);
    let targetCapabilities = capabilitiesForMusicTask(params.payload.taskType);
    if (targetCapabilities.includes("speech_to_text") && registry.getCandidates(targetCapabilities).length === 0) {
      targetCapabilities = ["text_to_speech"];
    }
    let lastUpstreamError = null;
    const requestBus = new EventBus();
    requestBus.on("request:start", (ev) => this.eventBus.emit("request:start", ev));
    requestBus.on("request:success", (ev) => this.eventBus.emit("request:success", ev));
    requestBus.on("provider:rate_limited", (ev) => this.eventBus.emit("provider:rate_limited", ev));
    requestBus.on("request:fallback", (ev) => {
      lastUpstreamError = `${ev.attemptedProvider}/${ev.attemptedModel}: ${ev.error}`;
      this.eventBus.emit("request:fallback", ev);
    });
    const router = new CapabilityRouter(
      registry,
      this.quota,
      this.breaker,
      this.metrics,
      requestBus,
      this.strategy
    );
    const request = {
      capabilities: targetCapabilities,
      payload: params.payload,
      preferredProvider: creds.providerId,
      preferredModel: isAuto ? void 0 : rawPreferred,
      timeoutMs: 2e4
    };
    try {
      const response = await router.route(request);
      return {
        ...response.data,
        servedBy: response.servedBy,
        routedCapabilities: targetCapabilities,
        autoRouted: isAuto
      };
    } catch (err) {
      if (err instanceof NoProviderAvailableError) {
        if (lastUpstreamError) {
          throw new ProviderError(`Music generation failed (${lastUpstreamError})`, 502);
        }
        throw new ProviderError(
          `No connected music model supports required capabilities (${err.capabilities.join(", ")}).`,
          503
        );
      }
      throw err;
    }
  }
};

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var HOST = process.env.HOST || "0.0.0.0";
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
var aiRouter = new StudioAiRouterEngine(getAiClient);
var app = express();
app.use(express.json({ limit: "2mb" }));
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    runtime: "node-express",
    aiRouter: "@alsania-io/ai-router"
  });
});
app.get("/api/ai-router/status", (req, res) => {
  const sessionId = extractBearerToken(req.headers.authorization);
  res.json(aiRouter.getStatus(sessionId));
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
  const sessionId = extractBearerToken(req.headers.authorization);
  const preferredProvider = typeof body.providerId === "string" && body.providerId.trim() ? body.providerId.trim() : "auto";
  const preferredModel = typeof body.modelId === "string" && body.modelId.trim() ? body.modelId.trim() : "auto";
  const allowFailover = preferredProvider === "auto";
  const composeSchema = {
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
  };
  try {
    const routed = await aiRouter.routeTask({
      capabilities: capabilitiesForTask("compose"),
      systemPrompt: COMPOSE_SYSTEM_INSTRUCTION,
      userPrompt,
      expectJson: true,
      jsonSchema: composeSchema,
      sessionId,
      preferredProvider,
      preferredModel,
      allowFailover
    });
    const parsed = extractJsonFromText(routed.text);
    if (!Array.isArray(parsed.notes) || parsed.notes.length === 0) {
      res.status(502).json({ error: "Composition did not return playable notes." });
      return;
    }
    res.json({
      title: String(parsed.title || "AI Phrase").slice(0, 40),
      chords: Array.isArray(parsed.chords) ? parsed.chords.slice(0, 32) : [],
      notes: parsed.notes.slice(0, 128),
      servedBy: routed.servedBy,
      routedCapabilities: routed.routedCapabilities
    });
  } catch (err) {
    const status = err instanceof ProviderError2 && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = err instanceof Error ? err.message : "Composition request failed.";
    res.status(status).json({ error: message });
  }
});
var LYRICS_SYSTEM_INSTRUCTION = 'Write singable, poetic song lyrics split cleanly into individual syllables separated by spaces. Return ONLY a valid JSON object matching: {"fullLine":"readable lyric line","syllables":["syl","la","ble"]}.';
app.post("/api/lyrics", async (req, res) => {
  const body = req.body || {};
  const theme = String(body.theme || "night sky and quiet resilience").trim().slice(0, 200);
  const syllableCount = Math.min(64, Math.max(4, Number(body.syllableCount) || 12));
  const language = String(body.language || "English").slice(0, 32);
  const userPrompt = `Write ${language} lyrics about "${theme}" split into EXACTLY ${syllableCount} singable syllables.`;
  const sessionId = extractBearerToken(req.headers.authorization);
  const preferredProvider = typeof body.providerId === "string" && body.providerId.trim() ? body.providerId.trim() : "auto";
  const preferredModel = typeof body.modelId === "string" && body.modelId.trim() ? body.modelId.trim() : "auto";
  const allowFailover = preferredProvider === "auto";
  const lyricsSchema = {
    type: "object",
    properties: {
      fullLine: { type: "string" },
      syllables: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: ["fullLine", "syllables"]
  };
  try {
    const routed = await aiRouter.routeTask({
      capabilities: capabilitiesForTask("lyrics-json"),
      systemPrompt: LYRICS_SYSTEM_INSTRUCTION,
      userPrompt,
      expectJson: true,
      jsonSchema: lyricsSchema,
      sessionId,
      preferredProvider,
      preferredModel,
      allowFailover
    });
    const parsed = extractJsonFromText(routed.text);
    res.json({
      fullLine: String(parsed.fullLine || "").slice(0, 400),
      syllables: Array.isArray(parsed.syllables) ? parsed.syllables.map((s) => String(s).slice(0, 24)).slice(0, 128) : [],
      servedBy: routed.servedBy,
      routedCapabilities: routed.routedCapabilities
    });
  } catch (err) {
    const status = err instanceof ProviderError2 && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = err instanceof Error ? err.message : "Lyric generation failed.";
    res.status(status).json({ error: message });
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
  const sessionId = extractBearerToken(req.headers.authorization);
  const preferredProvider = typeof body.providerId === "string" && body.providerId.trim() ? body.providerId.trim() : "auto";
  const preferredModel = typeof body.modelId === "string" && body.modelId.trim() ? body.modelId.trim() : "auto";
  const allowFailover = preferredProvider === "auto";
  try {
    const routed = await aiRouter.routeTask({
      capabilities: capabilitiesForTask(
        mode === "toolkit" ? "toolkit" : mode === "style" ? "style" : "lyrics-text",
        task
      ),
      systemPrompt,
      userPrompt,
      expectJson: false,
      sessionId,
      preferredProvider,
      preferredModel,
      allowFailover
    });
    const text = routed.text.trim();
    if (!text) {
      res.status(502).json({ error: "Model returned an empty response." });
      return;
    }
    res.json({
      text: text.slice(0, mode === "style" ? 1200 : 6e3),
      servedBy: routed.servedBy,
      routedCapabilities: routed.routedCapabilities
    });
  } catch (err) {
    const status = err instanceof ProviderError2 && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = err instanceof Error ? err.message : "Studio Sync generation failed.";
    res.status(status).json({ error: message });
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
  const body = req.body || {};
  const prompt = String(body.prompt || "").trim();
  const lyrics = String(body.lyrics || "").trim();
  const instrumental = Boolean(body.instrumental);
  const rawModel = typeof body.model === "string" ? body.model.trim().slice(0, 120) : "auto";
  if (!prompt && !lyrics && !instrumental) {
    res.status(400).json({ error: "Enter a style prompt or lyrics to generate with ACE-Step 1.5 XL." });
    return;
  }
  try {
    const routed = await aiRouter.routeMusicTask({
      authHeader: req.headers.authorization,
      preferredModel: rawModel || "auto",
      payload: {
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
      }
    });
    res.json({
      taskId: routed.taskId,
      status: "queued",
      model: routed.servedBy.model,
      servedBy: routed.servedBy,
      routedCapabilities: routed.routedCapabilities,
      autoRouted: routed.autoRouted,
      inferenceSteps: routed.inferenceSteps,
      guidanceScale: routed.guidanceScale,
      shift: routed.shift,
      taskType: routed.taskType
    });
  } catch (err) {
    const status = err instanceof ProviderError2 && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = err instanceof Error ? err.message : "Failed to submit generation task.";
    res.status(status).json({ error: message });
  }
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
