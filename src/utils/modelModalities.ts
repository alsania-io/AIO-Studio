export type ModelModality = 'text' | 'image' | 'audio' | 'video';

export interface ModelModalitySpec {
  inputModalities: ModelModality[];
  outputModalities: ModelModality[];
}

export interface ModalityDetectionContext {
  providerId?: string;
  protocol?: string;
  supportedTasks?: string[];
  description?: string;
}

const VALID_MODALITIES: ReadonlySet<ModelModality> = new Set([
  'text',
  'image',
  'audio',
  'video',
]);

const MODALITY_ORDER: Record<ModelModality, number> = {
  text: 0,
  image: 1,
  audio: 2,
  video: 3,
};

const MODALITY_LABELS: Record<ModelModality, string> = {
  text: 'Text',
  image: 'Image',
  audio: 'Audio',
  video: 'Video',
};

function normalizeModalityToken(raw: unknown): ModelModality | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim().toLowerCase();
  if (!token) return null;

  if (VALID_MODALITIES.has(token as ModelModality)) {
    return token as ModelModality;
  }
  if (token === 'vision' || token === 'images' || token === 'img' || token === 'image_url') {
    return 'image';
  }
  if (
    token === 'speech' ||
    token === 'voice' ||
    token === 'tts' ||
    token === 'stt' ||
    token === 'music' ||
    token === 'sound' ||
    token === 'audio_url'
  ) {
    return 'audio';
  }
  if (token === 'vid' || token === 'videos' || token === 'video_url') {
    return 'video';
  }
  if (
    token === 'chat' ||
    token === 'completion' ||
    token === 'code' ||
    token === 'reasoning' ||
    token === 'json' ||
    token === 'file'
  ) {
    return 'text';
  }
  return null;
}

export function sanitizeModalityList(
  raw: unknown,
  fallback: readonly ModelModality[] = ['text'],
): ModelModality[] {
  const collected = new Set<ModelModality>();

  const pushToken = (val: unknown) => {
    const parsed = normalizeModalityToken(val);
    if (parsed) collected.add(parsed);
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      pushToken(item);
    }
  } else if (typeof raw === 'string') {
    for (const part of raw.split(/[+,|/\s]+/)) {
      pushToken(part);
    }
  }

  if (collected.size === 0) {
    return [...fallback];
  }

  return Array.from(collected).sort((a, b) => MODALITY_ORDER[a] - MODALITY_ORDER[b]);
}

function parseArrowModalityString(raw: unknown): Partial<ModelModalitySpec> {
  if (typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const arrowMatch = trimmed.split(/->|=>|→/);
  if (arrowMatch.length >= 2) {
    const inputList = sanitizeModalityList(arrowMatch[0], []);
    const outputList = sanitizeModalityList(arrowMatch[1], []);
    return {
      inputModalities: inputList.length > 0 ? inputList : undefined,
      outputModalities: outputList.length > 0 ? outputList : undefined,
    };
  }

  const single = sanitizeModalityList(trimmed, []);
  return single.length > 0 ? { inputModalities: single } : {};
}

function hasAnyPattern(haystack: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(haystack));
}

export function inferModelModalities(
  modelId: string,
  descriptionOrName?: string,
  context?: ModalityDetectionContext,
): ModelModalitySpec {
  const id = (modelId || '').toLowerCase();
  const extra = `${descriptionOrName || ''} ${context?.description || ''}`.toLowerCase();
  const combined = `${id} ${extra}`.trim();
  const provider = (context?.providerId || '').toLowerCase();

  // Video generation models
  if (
    hasAnyPattern(combined, [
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
      /\btext[-_ ]to[-_ ]video\b/,
    ])
  ) {
    return {
      inputModalities: combined.includes('image') || combined.includes('i2v') ? ['text', 'image'] : ['text'],
      outputModalities: ['video'],
    };
  }

  // ACE-Step / dedicated music & audio models
  if (
    context?.protocol === 'acestep' ||
    hasAnyPattern(combined, [/\bacestep\b/, /ace[-_ ]?step/, /\blyria\b/, /\bsuno\b/, /\budio\b/, /\bmusicgen\b/])
  ) {
    const tasks = (context?.supportedTasks || []).map((t) => t.toLowerCase());
    const acceptsAudio =
      id.includes('base') ||
      tasks.some((t) => t.includes('cover') || t.includes('repaint') || t.includes('extract') || t.includes('lego'));
    return {
      inputModalities: acceptsAudio ? ['text', 'audio'] : ['text'],
      outputModalities: ['audio'],
    };
  }

  // Dedicated TTS / Speech synthesis models
  if (
    hasAnyPattern(combined, [
      /\btts\b/,
      /[-_ ]tts/,
      /tts[-_ ]/,
      /\beleven/,
      /\bplayai[-_ ]tts/,
      /\bchatterbox\b/,
      /\bkokoro\b/,
      /\borpheus\b/,
    ])
  ) {
    return {
      inputModalities: ['text'],
      outputModalities: ['audio'],
    };
  }

  // Dedicated STT / Transcription models
  if (hasAnyPattern(combined, [/\bwhisper\b/, /\btranscribe\b/, /\basr\b/, /\bspeech[-_ ]to[-_ ]text\b/])) {
    return {
      inputModalities: ['audio'],
      outputModalities: ['text'],
    };
  }

  // Dedicated image generation models
  if (
    hasAnyPattern(combined, [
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
      /text[-_ ]to[-_ ]image/,
    ])
  ) {
    const acceptsImage =
      combined.includes('edit') ||
      combined.includes('inpaint') ||
      combined.includes('img2img') ||
      combined.includes('kontext');
    return {
      inputModalities: acceptsImage ? ['text', 'image'] : ['text'],
      outputModalities: ['image'],
    };
  }

  // Native omni / realtime audio+vision models
  if (
    hasAnyPattern(combined, [
      /realtime/,
      /[-_ ]omni/,
      /qwen[\d.]*[-_ ]?omni/,
      /gpt[-_ ]?4o[-_ ]?(mini[-_ ]?)?(audio|realtime)/,
      /gemini[-_ ]?live/,
      /native[-_ ]audio/,
    ])
  ) {
    return {
      inputModalities: ['text', 'image', 'audio'],
      outputModalities: ['text', 'audio'],
    };
  }

  // Gemini image-output models (e.g. gemini-2.0-flash-exp-image-generation, gemini-2.5-flash-image, nano-banana)
  if (
    (id.includes('gemini') && id.includes('image')) ||
    id.includes('nano-banana')
  ) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text', 'image'],
    };
  }

  // Google Gemini multimodal family (1.5+, 2.0+, 2.5+, 3+, 4+, helium/hydrogen/etc.)
  if (
    provider === 'gemini' ||
    hasAnyPattern(id, [
      /^gemini[-_ ]?(1\.5|2|2\.5|3|4|flash|pro|ultra|exp|latest|helium|hydrogen)/,
      /\bgemini[-_ ]?(1\.5|2|2\.5|3|4)\b/,
    ])
  ) {
    // Gemini 1.0 pro (without vision) was text-only
    if (/gemini[-_ ]?1\.0[-_ ]?pro(?!.*vision)/.test(id)) {
      return { inputModalities: ['text'], outputModalities: ['text'] };
    }
    if (/gemma[-_ ]?3/.test(id)) {
      return { inputModalities: ['text', 'image'], outputModalities: ['text'] };
    }
    if (/gemma/.test(id)) {
      return { inputModalities: ['text'], outputModalities: ['text'] };
    }
    return {
      inputModalities: ['text', 'image', 'audio', 'video'],
      outputModalities: ['text'],
    };
  }

  // OpenAI multimodal models
  if (
    hasAnyPattern(id, [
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
      /\bchatgpt[-_ ]?4o\b/,
    ])
  ) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text'],
    };
  }

  // Anthropic Claude 3 / 3.5 / 3.7 / 4 multimodal family
  if (hasAnyPattern(id, [/claude[-_ ]?(3|4|sonnet[-_ ]?4|opus[-_ ]?4|haiku[-_ ]?4)/])) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text'],
    };
  }

  // Mistral Pixtral & Voxtral & Ministral vision
  if (hasAnyPattern(id, [/\bvoxtral\b/])) {
    return {
      inputModalities: ['text', 'audio'],
      outputModalities: ['text'],
    };
  }
  if (hasAnyPattern(id, [/\bpixtral\b/, /mistral[-_ ]?(small|medium|large)[-_ ]?(3|25)/])) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text'],
    };
  }

  // xAI Grok vision & 3/4 models
  if (hasAnyPattern(id, [/grok[-_ ]?(2[-_ ]?vision|vision|3|4)/])) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text'],
    };
  }

  // Llama 3.2 vision & Llama 4 & open-weight VL models
  if (
    hasAnyPattern(combined, [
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
      /kimi[-_ ]?vl/,
    ])
  ) {
    return {
      inputModalities: ['text', 'image'],
      outputModalities: ['text'],
    };
  }

  // Default: text -> text
  return {
    inputModalities: ['text'],
    outputModalities: ['text'],
  };
}

export function extractModalitiesFromPayload(
  rawItem: unknown,
  context?: ModalityDetectionContext,
): ModelModalitySpec {
  const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
  const modelId = String(item.id || item.name || item.model || '');
  const description = String(item.description || item.displayName || '');

  const arch = (item.architecture && typeof item.architecture === 'object'
    ? item.architecture
    : {}) as Record<string, unknown>;
  const details = (item.details && typeof item.details === 'object'
    ? item.details
    : {}) as Record<string, unknown>;

  let explicitInputs: ModelModality[] | undefined;
  let explicitOutputs: ModelModality[] | undefined;

  // 1. OpenRouter / HuggingFace / modern OpenAI-compat explicit arrays
  const rawIn =
    arch.input_modalities ??
    arch.inputModalities ??
    item.input_modalities ??
    item.inputModalities;
  if (Array.isArray(rawIn) || typeof rawIn === 'string') {
    const parsed = sanitizeModalityList(rawIn, []);
    if (parsed.length > 0) explicitInputs = parsed;
  }

  const rawOut =
    arch.output_modalities ??
    arch.outputModalities ??
    item.output_modalities ??
    item.outputModalities;
  if (Array.isArray(rawOut) || typeof rawOut === 'string') {
    const parsed = sanitizeModalityList(rawOut, []);
    if (parsed.length > 0) explicitOutputs = parsed;
  }

  // 2. Arrow string e.g. architecture.modality: "text+image->text"
  if (!explicitInputs || !explicitOutputs) {
    const arrowSpec = parseArrowModalityString(arch.modality ?? item.modality);
    if (!explicitInputs && arrowSpec.inputModalities) {
      explicitInputs = arrowSpec.inputModalities;
    }
    if (!explicitOutputs && arrowSpec.outputModalities) {
      explicitOutputs = arrowSpec.outputModalities;
    }
  }

  // 3. Generic modalities array (e.g. OpenAI realtime/omni or custom endpoints)
  if (!explicitInputs && Array.isArray(item.modalities)) {
    const parsed = sanitizeModalityList(item.modalities, []);
    if (parsed.length > 0) {
      explicitInputs = parsed;
      if (!explicitOutputs) explicitOutputs = parsed;
    }
  }

  // 4. Ollama capabilities / details.families (clip, mllama, gemma3, qwen25vl, etc.)
  const ollamaFamilies = Array.isArray(details.families)
    ? details.families.map((f) => String(f).toLowerCase())
    : typeof details.family === 'string'
      ? [details.family.toLowerCase()]
      : [];
  const ollamaCapabilities = Array.isArray(item.capabilities)
    ? item.capabilities.map((c) => String(c).toLowerCase())
    : [];

  if (!explicitInputs && (ollamaCapabilities.includes('vision') ||
      ollamaFamilies.some((f) =>
        ['clip', 'mllama', 'gemma3', 'qwen25vl', 'qwen2vl', 'llama4', 'vision'].includes(f),
      ))) {
    explicitInputs = ['text', 'image'];
  }

  // 5. Together AI / custom `type` field
  const rawType = typeof item.type === 'string' ? item.type.toLowerCase() : '';
  if (!explicitOutputs && rawType) {
    if (rawType === 'image') {
      explicitInputs = explicitInputs ?? ['text'];
      explicitOutputs = ['image'];
    } else if (rawType === 'audio') {
      explicitInputs = explicitInputs ?? ['text'];
      explicitOutputs = ['audio'];
    } else if (rawType === 'video') {
      explicitInputs = explicitInputs ?? ['text'];
      explicitOutputs = ['video'];
    }
  }

  // 6. Gemini `supportedGenerationMethods`
  const gemMethods = Array.isArray(item.supportedGenerationMethods)
    ? item.supportedGenerationMethods.map((m) => String(m))
    : [];
  if (gemMethods.length > 0) {
    if (gemMethods.includes('bidiGenerateContent') && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ['text', 'image', 'audio'];
      explicitOutputs = ['text', 'audio'];
    } else if (gemMethods.includes('predictLongRunning') && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ['text', 'image'];
      explicitOutputs = ['video'];
    } else if (gemMethods.includes('predict') && !gemMethods.includes('generateContent') && !explicitOutputs) {
      explicitInputs = explicitInputs ?? ['text'];
      explicitOutputs = ['image'];
    }
  }

  const inferred = inferModelModalities(modelId, description, {
    ...context,
    supportedTasks: Array.isArray(item.supportedTasks)
      ? item.supportedTasks.map((t) => String(t))
      : context?.supportedTasks,
  });

  return {
    inputModalities: explicitInputs && explicitInputs.length > 0 ? explicitInputs : inferred.inputModalities,
    outputModalities: explicitOutputs && explicitOutputs.length > 0 ? explicitOutputs : inferred.outputModalities,
  };
}

export function resolveModelModalities(
  inputModalities: unknown,
  outputModalities: unknown,
  modelId: string,
  context?: ModalityDetectionContext,
): ModelModalitySpec {
  const hasIn = Array.isArray(inputModalities) && inputModalities.length > 0;
  const hasOut = Array.isArray(outputModalities) && outputModalities.length > 0;
  if (hasIn && hasOut) {
    return {
      inputModalities: sanitizeModalityList(inputModalities),
      outputModalities: sanitizeModalityList(outputModalities),
    };
  }
  const inferred = inferModelModalities(modelId, context?.description, context);
  return {
    inputModalities: hasIn ? sanitizeModalityList(inputModalities) : inferred.inputModalities,
    outputModalities: hasOut ? sanitizeModalityList(outputModalities) : inferred.outputModalities,
  };
}

export function formatModalityLabel(modality: ModelModality): string {
  return MODALITY_LABELS[modality] ?? 'Text';
}

export function formatModalityList(modalities: readonly ModelModality[], separator = ', '): string {
  const list = modalities.length > 0 ? modalities : (['text'] as const);
  return list.map(formatModalityLabel).join(separator);
}

/**
 * Compact one-line indicator suitable for <option> labels and dense headers:
 * e.g. "Text + Image → Text"
 */
export function formatModalityIoText(
  inputModalities?: readonly ModelModality[],
  outputModalities?: readonly ModelModality[],
  modelId?: string,
  context?: ModalityDetectionContext,
): string {
  const resolved = resolveModelModalities(inputModalities, outputModalities, modelId || '', context);
  return `${formatModalityList(resolved.inputModalities, ' + ')} → ${formatModalityList(resolved.outputModalities, ' + ')}`;
}

/**
 * Explicit In/Out indicator suitable for model cards, rosters, and detail rows:
 * e.g. "In: Text, Image · Out: Text"
 */
export function formatModalityIoVerbose(
  inputModalities?: readonly ModelModality[],
  outputModalities?: readonly ModelModality[],
  modelId?: string,
  context?: ModalityDetectionContext,
): string {
  const resolved = resolveModelModalities(inputModalities, outputModalities, modelId || '', context);
  return `In: ${formatModalityList(resolved.inputModalities)} · Out: ${formatModalityList(resolved.outputModalities)}`;
}

export function matchesModalitySearch(
  inputModalities: readonly ModelModality[] | undefined,
  outputModalities: readonly ModelModality[] | undefined,
  query: string,
  modelId = '',
  context?: ModalityDetectionContext,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const resolved = resolveModelModalities(inputModalities, outputModalities, modelId, context);
  const terms = [
    ...resolved.inputModalities,
    ...resolved.outputModalities,
    ...resolved.inputModalities.map((m) => `in:${m}`),
    ...resolved.outputModalities.map((m) => `out:${m}`),
  ];
  return terms.some((t) => t.includes(q));
}

export type ModelModalityFilter = 'all' | ModelModality;
export type ModelModalityDirection = 'any' | 'input' | 'output';

export interface ModelFilterCriteria {
  query?: string;
  modality?: ModelModalityFilter;
  direction?: ModelModalityDirection;
}

export interface FilterableModelLike {
  id?: string;
  modelId?: string;
  name?: string;
  description?: string;
  providerName?: string;
  endpointUrl?: string;
  inputModalities?: readonly ModelModality[];
  outputModalities?: readonly ModelModality[];
}

export const ALL_MODALITIES: readonly ModelModality[] = ['text', 'image', 'audio', 'video'];

function matchesQueryToken(
  token: string,
  searchableText: string,
  resolved: ModelModalitySpec,
): boolean {
  if (!token) return true;

  // Arrow syntax: e.g. "text->image", "->audio", "image->text"
  if (/->|=>|→/.test(token)) {
    const [rawLeft = '', rawRight = ''] = token.split(/->|=>|→/);
    const reqIn = rawLeft ? sanitizeModalityList(rawLeft, []) : [];
    const reqOut = rawRight ? sanitizeModalityList(rawRight, []) : [];
    if (rawLeft && reqIn.length === 0) return false;
    if (rawRight && reqOut.length === 0) return false;
    const inOk = reqIn.every((m) => resolved.inputModalities.includes(m));
    const outOk = reqOut.every((m) => resolved.outputModalities.includes(m));
    return inOk && outOk;
  }

  // Prefixed syntax: "in:image", "input:audio", "out:image", "output:audio"
  if (token.startsWith('in:') || token.startsWith('input:')) {
    const val = token.replace(/^(?:in|input):/, '');
    if (!val) return true;
    const normalized = normalizeModalityToken(val);
    return resolved.inputModalities.some((m) => m === normalized || m.includes(val));
  }
  if (token.startsWith('out:') || token.startsWith('output:')) {
    const val = token.replace(/^(?:out|output):/, '');
    if (!val) return true;
    const normalized = normalizeModalityToken(val);
    return resolved.outputModalities.some((m) => m === normalized || m.includes(val));
  }

  if (searchableText.includes(token)) return true;

  const normalized = normalizeModalityToken(token);
  if (
    normalized &&
    (resolved.inputModalities.includes(normalized) || resolved.outputModalities.includes(normalized))
  ) {
    return true;
  }

  return (
    resolved.inputModalities.some((m) => m.includes(token)) ||
    resolved.outputModalities.some((m) => m.includes(token))
  );
}

export function matchesModelFilter(
  model: FilterableModelLike,
  criteria: ModelFilterCriteria,
  context?: ModalityDetectionContext,
): boolean {
  const effectiveId = model.modelId || model.id || '';
  const resolved = resolveModelModalities(
    model.inputModalities,
    model.outputModalities,
    effectiveId,
    context,
  );

  const modality = criteria.modality ?? 'all';
  const direction = criteria.direction ?? 'any';

  if (modality !== 'all') {
    if (direction === 'input' && !resolved.inputModalities.includes(modality)) {
      return false;
    }
    if (direction === 'output' && !resolved.outputModalities.includes(modality)) {
      return false;
    }
    if (
      direction === 'any' &&
      !resolved.inputModalities.includes(modality) &&
      !resolved.outputModalities.includes(modality)
    ) {
      return false;
    }
  }

  const rawQuery = (criteria.query || '').trim().toLowerCase();
  if (!rawQuery) return true;

  const searchableText = [
    model.id,
    model.modelId,
    model.name,
    model.description,
    model.providerName,
    model.endpointUrl,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const tokens = rawQuery.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => matchesQueryToken(tok, searchableText, resolved));
}

export interface ModalitySummary {
  total: number;
  counts: Record<ModelModality, number>;
}

export function summarizeAvailableModalities<T extends FilterableModelLike>(
  models: readonly T[],
  getContext?: (model: T) => ModalityDetectionContext | undefined,
): ModalitySummary {
  const counts: Record<ModelModality, number> = {
    text: 0,
    image: 0,
    audio: 0,
    video: 0,
  };

  for (const model of models) {
    const ctx = getContext ? getContext(model) : undefined;
    const resolved = resolveModelModalities(
      model.inputModalities,
      model.outputModalities,
      model.modelId || model.id || '',
      ctx,
    );
    const seen = new Set<ModelModality>([
      ...resolved.inputModalities,
      ...resolved.outputModalities,
    ]);
    for (const m of seen) {
      counts[m] += 1;
    }
  }

  return { total: models.length, counts };
}

export type ModelRole = 'lyrics' | 'style' | 'music' | 'compose';
export type SyncRole = 'lyrics' | 'style' | 'music';

export function getRequiredOutputModalityForRole(role: ModelRole): ModelModality {
  return role === 'music' ? 'audio' : 'text';
}

export function isModelCompatibleWithRole(
  model: FilterableModelLike,
  role: ModelRole,
  context?: ModalityDetectionContext,
): boolean {
  const effectiveId = model.modelId || model.id || '';
  const resolved = resolveModelModalities(
    model.inputModalities,
    model.outputModalities,
    effectiveId,
    context,
  );
  const required = getRequiredOutputModalityForRole(role);
  return resolved.outputModalities.includes(required);
}

export function getCompatibleRoles(
  model: FilterableModelLike,
  context?: ModalityDetectionContext,
): SyncRole[] {
  const roles: SyncRole[] = [];
  if (isModelCompatibleWithRole(model, 'lyrics', context)) {
    roles.push('lyrics', 'style');
  }
  if (isModelCompatibleWithRole(model, 'music', context)) {
    roles.push('music');
  }
  return roles;
}


