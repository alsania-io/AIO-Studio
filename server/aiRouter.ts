import { GoogleGenAI } from '@google/genai';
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
  Registry,
  type Capability,
  type ProviderConfig,
  type ProviderModel,
  type TranslatedError,
  type UnifiedRequest,
  type UnifiedResponse,
} from '@alsania-io/ai-router';
import {
  BYOK_PROVIDERS,
  generateWithByok,
  getByokVault,
  isByokProviderId,
  type ByokModelInfo,
  type ByokProviderId,
} from './byok.js';
import { resolveModelModalities, type ModelModality } from '../src/utils/modelModalities.js';
import {
  ACE_STEP_XL_MODELS,
  ACEMUSIC_PROVIDERS,
  buildAceStepPayload,
  resolveActiveCredentials,
  type AceStepAudioFormat,
  type AceStepTaskType,
} from './acemusic.js';

export type TaskCapabilityPreset = 'compose' | 'lyrics-json' | 'lyrics-text' | 'style' | 'toolkit';

const REASONING_MODEL_RE =
  /(^o[134]($|[-_])|deepseek[-_ ]?r1|reasoner|thinking|gemini[-_ ]?(2\.5[-_ ]?pro|helium|hydrogen|3)|claude[-_ ]?(3\.[57]|4)|gpt[-_ ]?(4\.1|4\.5|4o|5)|grok[-_ ]?[34]|qwen.*qwq)/i;
const CODE_MODEL_RE = /(coder|codestral|devstral|starcoder|code[-_ ]?llama)/i;
const NON_JSON_STRICT_RE = /(^o1[-_ ]?mini|^o1[-_ ]?preview|gemma[-_ ]?1)/i;
const NON_CHAT_AUTO_RE = /(realtime|audio[-_ ]?preview|transcribe|guard|moderation|embed|rerank|search[-_ ]?preview|computer[-_ ]?use|deep[-_ ]?research)/i;

const PREFERRED_AUTO_MODEL_PRIORITY = [
  'gemini-helium',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gpt-4o-mini',
  'gpt-4.1-mini',
  'gpt-4o',
  'claude-sonnet-4',
  'claude-3-7-sonnet',
  'claude-3-5-sonnet',
  'claude-3-5-haiku',
  'llama-3.3-70b',
  'deepseek-chat',
  'mistral-small',
  'grok-3-mini',
  'acestep-v15-xl-turbo',
  'acestep-v15-xl-sft',
  'acestep-v15-xl-base',
];

function modelPriorityScore(modelId: string): number {
  const lower = modelId.toLowerCase();
  const idx = PREFERRED_AUTO_MODEL_PRIORITY.findIndex((p) => lower.includes(p));
  return idx === -1 ? 999 : idx;
}

function extractHttpStatusFromError(err: unknown): number | null {
  if (err instanceof ProviderError) return err.status;
  if (!(err instanceof Error)) return null;
  const match = err.message.match(/HTTP\s+(\d{3})/i);
  return match ? Number(match[1]) : null;
}

export function inferRouterCapabilities(
  modelId: string,
  options?: {
    inputModalities?: readonly ModelModality[];
    outputModalities?: readonly ModelModality[];
    providerId?: string;
    protocol?: string;
  }
): Capability[] {
  const resolved = resolveModelModalities(
    options?.inputModalities,
    options?.outputModalities,
    modelId,
    {
      providerId: options?.providerId,
      protocol: options?.protocol,
    }
  );

  const caps = new Set<Capability>();
  const outputsText = resolved.outputModalities.includes('text');
  const acceptsText = resolved.inputModalities.includes('text');

  if (outputsText && acceptsText && !NON_CHAT_AUTO_RE.test(modelId)) {
    caps.add('text');
    if (!NON_JSON_STRICT_RE.test(modelId)) {
      caps.add('structured_output');
    }
  }
  if (resolved.inputModalities.includes('image')) {
    caps.add('vision');
  }
  if (resolved.inputModalities.includes('audio') && outputsText) {
    caps.add('speech_to_text');
  }
  if (resolved.outputModalities.includes('audio')) {
    caps.add('text_to_speech');
  }
  if (resolved.outputModalities.includes('image')) {
    caps.add('image_gen');
  }
  if (outputsText && REASONING_MODEL_RE.test(modelId)) {
    caps.add('reasoning');
  }
  if (outputsText && CODE_MODEL_RE.test(modelId)) {
    caps.add('code');
  }

  return Array.from(caps);
}

export function capabilitiesForTask(
  mode: TaskCapabilityPreset,
  subtask?: string
): Capability[] {
  switch (mode) {
    case 'compose':
    case 'lyrics-json':
      return ['text', 'structured_output'];
    case 'toolkit':
      if (subtask === 'critique' || subtask === 'wordplay' || subtask === 'polish') {
        return ['text', 'reasoning'];
      }
      return ['text'];
    case 'style':
    case 'lyrics-text':
    default:
      return ['text'];
  }
}

export function capabilitiesForMusicTask(taskType?: AceStepTaskType): Capability[] {
  if (taskType === 'cover' || taskType === 'repaint' || taskType === 'extract') {
    return ['text_to_speech', 'speech_to_text'];
  }
  return ['text_to_speech'];
}

export interface RouterInvocationPayload {
  systemPrompt: string;
  userPrompt: string;
  expectJson?: boolean;
  jsonSchema?: Record<string, unknown>;
}

export interface RouterInvocationResultData {
  text: string;
}

class ServerGeminiRouterAdapter extends BaseProvider {
  static readonly providerId = 'server-gemini';
  private readonly getAiClient: () => GoogleGenAI | null;

  constructor(getAiClient: () => GoogleGenAI | null) {
    const config: ProviderConfig = {
      id: 'server-gemini',
      name: 'Server Gemini',
      base_url: 'https://generativelanguage.googleapis.com',
      auth: 'api_key',
      limit_scope: 'account',
      openai_compatible: false,
      confidence: 'live_console',
      models: [
        {
          id: 'gemini-helium',
          capabilities: ['text', 'structured_output', 'reasoning', 'vision'],
          context_window: 1_000_000,
          limits: { rpm: 60, rpd: 1500 },
        },
      ],
    };
    super(config);
    this.getAiClient = getAiClient;
  }

  async invoke(
    request: UnifiedRequest,
    model: ProviderModel
  ): Promise<UnifiedResponse<RouterInvocationResultData>> {
    const ai = this.getAiClient();
    if (!ai) {
      throw new ProviderError('GEMINI_API_KEY is not configured on the server.', 401);
    }

    const payload = (request.payload || {}) as RouterInvocationPayload;
    try {
      const interaction = await ai.interactions.create({
        model: model.id,
        store: false,
        system_instruction: payload.systemPrompt,
        input: payload.userPrompt,
        generation_config: {
          thinking_level: 'low',
        },
        ...(payload.jsonSchema
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json',
                schema: payload.jsonSchema,
              },
            }
          : {}),
      });

      const text = interaction.output_text?.trim() || '';
      if (!text) {
        throw new ProviderError('Empty response received from Server Gemini.', 502);
      }

      return {
        servedBy: { provider: this.config.id, model: model.id },
        data: { text },
      };
    } catch (err: unknown) {
      if (err instanceof ProviderError) throw err;
      const status = extractHttpStatusFromError(err) || 500;
      const message = err instanceof Error ? err.message : 'Server Gemini request failed.';
      throw new ProviderError(message, status);
    }
  }
}

class ByokVaultRouterAdapter extends BaseProvider {
  private readonly providerIdValue: ByokProviderId;
  private readonly apiKeyValue: string;

  constructor(
    providerId: ByokProviderId,
    apiKey: string,
    models: ByokModelInfo[],
    preferredModel?: string
  ) {
    const meta = BYOK_PROVIDERS[providerId];
    const selectedModels = selectRepresentativeModels(models, preferredModel, providerId, meta.protocol);

    const config: ProviderConfig = {
      id: providerId,
      name: meta.name,
      base_url: meta.baseUrl,
      auth: 'api_key',
      limit_scope: 'account',
      openai_compatible: meta.protocol === 'openai',
      confidence: 'official',
      models: selectedModels,
    };
    super(config);
    this.providerIdValue = providerId;
    this.apiKeyValue = apiKey;
  }

  async invoke(
    request: UnifiedRequest,
    model: ProviderModel
  ): Promise<UnifiedResponse<RouterInvocationResultData>> {
    const payload = (request.payload || {}) as RouterInvocationPayload;
    try {
      const text = await generateWithByok({
        providerId: this.providerIdValue,
        apiKey: this.apiKeyValue,
        modelId: model.id,
        systemPrompt: payload.systemPrompt,
        userPrompt: payload.userPrompt,
        expectJson: payload.expectJson ?? true,
      });

      return {
        servedBy: { provider: this.config.id, model: model.id },
        data: { text },
      };
    } catch (err: unknown) {
      const status = extractHttpStatusFromError(err) || 500;
      const message = err instanceof Error ? err.message : `Request to ${this.config.name} failed.`;
      throw new ProviderError(message, status, status === 429 ? 5000 : undefined);
    }
  }

  translateError(err: unknown): TranslatedError {
    return super.translateError(err);
  }
}

export interface MusicRouterPayload {
  prompt: string;
  lyrics: string;
  bpm: number;
  keySignature: string;
  durationSeconds: number;
  language: string;
  taskType: AceStepTaskType;
  inferenceSteps?: number;
  guidanceScale?: number;
  shift?: number;
  seed?: number;
  thinking: boolean;
  audioFormat: AceStepAudioFormat;
  instrumental: boolean;
}

export interface MusicRouterResultData {
  taskId: string;
  inferenceSteps: number;
  guidanceScale: number;
  shift: number;
  taskType: AceStepTaskType;
}

class AceMusicSessionRouterAdapter extends BaseProvider {
  private readonly baseUrlValue: string;
  private readonly tokenValue: string;

  constructor(providerId: string, baseUrl: string, token: string, extraModelIds: string[] = []) {
    const cleanBase = baseUrl.replace(/\/+$/, '').replace(/\/v1$/i, '');
    const seen = new Set<string>();
    const models: ProviderModel[] = [];

    const addMusicModel = (id: string, supportsBaseTasks: boolean) => {
      const trimmed = id.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      const isBase = supportsBaseTasks || /base/i.test(trimmed);
      models.push({
        id: trimmed,
        capabilities: isBase ? ['text_to_speech', 'speech_to_text'] : ['text_to_speech'],
        limits: { rpm: 30, rpd: 500 },
      });
    };

    for (const m of ACE_STEP_XL_MODELS) {
      addMusicModel(
        m.id,
        Boolean(m.supportedTasks?.some((t) => t === 'cover' || t === 'repaint' || t === 'extract'))
      );
    }
    for (const id of extraModelIds) {
      addMusicModel(id, false);
    }

    const config: ProviderConfig = {
      id: providerId,
      name: ACEMUSIC_PROVIDERS[providerId as keyof typeof ACEMUSIC_PROVIDERS]?.label || 'ACE Music',
      base_url: cleanBase,
      auth: 'bearer',
      limit_scope: 'account',
      openai_compatible: false,
      confidence: 'official',
      models,
    };
    super(config);
    this.baseUrlValue = cleanBase;
    this.tokenValue = token;
  }

  async invoke(
    request: UnifiedRequest,
    model: ProviderModel
  ): Promise<UnifiedResponse<MusicRouterResultData>> {
    const p = request.payload as MusicRouterPayload;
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
        instrumental: p.instrumental,
      },
      this.tokenValue
    );

    const candidateEndpoints = [`${this.baseUrlValue}/release_task`, `${this.baseUrlValue}/v1/music/generate`];
    let lastStatus = 500;
    let lastError = 'Failed to submit generation task.';

    for (const endpoint of candidateEndpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.tokenValue}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (upstream.status === 404) {
          lastStatus = 404;
          lastError = `Endpoint ${endpoint} not found.`;
          continue;
        }

        const text = await upstream.text();
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          lastStatus = upstream.status || 500;
          lastError = `Unexpected non-JSON response from ${endpoint} (HTTP ${upstream.status}).`;
          continue;
        }

        if (!upstream.ok) {
          const errField = parsed.error;
          const msg =
            typeof errField === 'object' && errField !== null && 'message' in errField
              ? String((errField as { message?: unknown }).message)
              : String(errField || parsed.message || `Generation request failed (HTTP ${upstream.status}).`);
          throw new ProviderError(
            msg,
            upstream.status,
            upstream.status === 429 ? 5000 : undefined
          );
        }

        const dataObj = (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<string, unknown>;
        const taskId = String(dataObj.task_id || dataObj.job_id || dataObj.id || '').trim();
        if (!taskId) {
          throw new ProviderError('Upstream response did not include a task_id or job_id.', 502);
        }

        return {
          servedBy: { provider: this.config.id, model: model.id },
          data: {
            taskId,
            inferenceSteps: Number(payload.inference_steps) || p.inferenceSteps || 8,
            guidanceScale: Number(payload.guidance_scale) || p.guidanceScale || 1.0,
            shift: Number(payload.shift) || p.shift || 3.0,
            taskType:
              typeof payload.task_type === 'string'
                ? (payload.task_type as AceStepTaskType)
                : p.taskType,
          },
        };
      } catch (err: unknown) {
        clearTimeout(timer);
        if (err instanceof ProviderError) throw err;
        lastError = err instanceof Error ? err.message : 'Failed to submit generation task.';
      }
    }

    throw new ProviderError(lastError, lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502);
  }
}

function selectRepresentativeModels(
  models: ByokModelInfo[],
  preferredModel: string | undefined,
  providerId: ByokProviderId,
  protocol: string
): ProviderModel[] {
  const ranked = [...models].sort((a, b) => {
    if (preferredModel && a.id === preferredModel) return -1;
    if (preferredModel && b.id === preferredModel) return 1;
    return modelPriorityScore(a.id) - modelPriorityScore(b.id) || a.id.localeCompare(b.id);
  });

  // Bound per-provider router pool cleanly while always keeping pinned model & top chat models
  const limit = preferredModel ? 12 : 6;
  return ranked.slice(0, limit).map((m) => ({
    id: m.id,
    capabilities: inferRouterCapabilities(m.id, {
      inputModalities: m.inputModalities,
      outputModalities: m.outputModalities,
      providerId,
      protocol,
    }),
    context_window: m.contextLength,
    limits: { rpm: 30, rpd: 1000 },
  }));
}

export class StudioRoutingStrategy extends AdaptiveHealthStrategy {
  override rank(
    candidates: Array<{ adapter: BaseProvider; model: ProviderModel }>,
    request: UnifiedRequest,
    context: { metricsTracker?: MetricsTracker }
  ): Array<{ adapter: BaseProvider; model: ProviderModel }> {
    const scoreCandidate = (c: { adapter: BaseProvider; model: ProviderModel }) => {
      let score = 0;
      if (request.preferredProvider && request.preferredModel) {
        if (
          c.adapter.config.id === request.preferredProvider &&
          c.model.id === request.preferredModel
        ) {
          score += 1000;
        }
      } else if (request.preferredProvider && c.adapter.config.id === request.preferredProvider) {
        score += 500;
      }

      const confidenceWeight: Record<string, number> = {
        live_console: 40,
        official: 30,
        official_dynamic: 20,
        unverified: 10,
      };
      score += confidenceWeight[c.adapter.config.confidence] ?? 0;

      if (context.metricsTracker) {
        const m = context.metricsTracker.getMetrics(c.adapter.config.id);
        if (!m.isHealthy) score -= 50;
        if (m.successRate < 0.8) score -= 20;
        if (m.avgLatencyMs > 2000) score -= 10;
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
}

export interface RouteAiTaskParams {
  capabilities: Capability[];
  systemPrompt: string;
  userPrompt: string;
  expectJson?: boolean;
  jsonSchema?: Record<string, unknown>;
  sessionId?: string | null;
  preferredProvider?: string;
  preferredModel?: string;
  allowFailover?: boolean;
  timeoutMs?: number;
}

export interface RouteAiTaskResult {
  text: string;
  servedBy: {
    provider: string;
    model: string;
  };
  routedCapabilities: Capability[];
  autoRouted: boolean;
}

export interface AiRouterStatusSnapshot {
  package: '@alsania-io/ai-router';
  providersAvailable: Array<{
    id: string;
    name: string;
    modelCount: number;
    capabilities: Capability[];
    healthy: boolean;
    circuitOpen: boolean;
    avgLatencyMs: number;
    successRate: number;
  }>;
  capabilitiesSupported: Capability[];
}

export class StudioAiRouterEngine {
  readonly quota = new QuotaTracker();
  readonly breaker = new CircuitBreaker(3, 5000, 60000);
  readonly metrics = new MetricsTracker();
  readonly eventBus = new EventBus();
  readonly strategy = new StudioRoutingStrategy();

  private readonly getGeminiClient: () => GoogleGenAI | null;
  private readonly extraAdaptersFactory?: () => BaseProvider[];

  constructor(
    getGeminiClient: () => GoogleGenAI | null,
    extraAdaptersFactory?: () => BaseProvider[]
  ) {
    this.getGeminiClient = getGeminiClient;
    this.extraAdaptersFactory = extraAdaptersFactory;
  }

  buildRegistry(options: {
    sessionId?: string | null;
    preferredProvider?: string;
    preferredModel?: string;
    strictPinProvider?: string;
  }): Registry {
    const registry = new Registry(new MemoryConfigurationSource({ providers: [] }));

    const allowProvider = (id: string) =>
      !options.strictPinProvider || options.strictPinProvider === id;

    if (this.getGeminiClient() && allowProvider('server-gemini')) {
      registry.registerAdapter(new ServerGeminiRouterAdapter(this.getGeminiClient));
    }

    const vault = getByokVault(options.sessionId);
    if (vault) {
      for (const [providerId, stored] of vault.keys.entries()) {
        if (!allowProvider(providerId) || stored.models.length === 0) continue;
        const pinModel =
          options.preferredProvider === providerId ? options.preferredModel : undefined;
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

  getStatus(sessionId?: string | null): AiRouterStatusSnapshot {
    const registry = this.buildRegistry({ sessionId });
    const allCaps = new Set<Capability>();
    const providersAvailable = registry.getAllAdapters().map((adapter) => {
      const caps = new Set<Capability>();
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
        successRate: Number(mStats.successRate.toFixed(2)),
      };
    });

    return {
      package: '@alsania-io/ai-router',
      providersAvailable,
      capabilitiesSupported: Array.from(allCaps),
    };
  }

  async routeTask(params: RouteAiTaskParams): Promise<RouteAiTaskResult> {
    const normalizedProvider = (params.preferredProvider || '').trim();
    const isAuto = !normalizedProvider || normalizedProvider === 'auto';
    const normalizedModel =
      params.preferredModel && params.preferredModel !== 'auto'
        ? params.preferredModel.trim()
        : undefined;

    if (!isAuto && normalizedProvider !== 'server-gemini' && !isByokProviderId(normalizedProvider)) {
      throw new ProviderError('Unsupported AI provider.', 400);
    }

    if (!isAuto && normalizedProvider !== 'server-gemini') {
      const vault = getByokVault(params.sessionId);
      if (!vault?.keys.get(normalizedProvider as ByokProviderId)) {
        const name = BYOK_PROVIDERS[normalizedProvider as ByokProviderId]?.name || normalizedProvider;
        throw new ProviderError(
          `No active API key connected for ${name}. Add it in Settings → API Keys, or switch model to Auto-Route.`,
          401
        );
      }
      if (!normalizedModel && params.allowFailover === false) {
        throw new ProviderError('Please select a model for the chosen provider.', 400);
      }
    }

    const strictPin = !isAuto && params.allowFailover === false;
    const registry = this.buildRegistry({
      sessionId: params.sessionId,
      preferredProvider: isAuto ? undefined : normalizedProvider,
      preferredModel: normalizedModel,
      strictPinProvider: strictPin ? normalizedProvider : undefined,
    });

    if (registry.getAllAdapters().length === 0) {
      throw new ProviderError(
        'No AI providers are connected. Configure GEMINI_API_KEY on the server or connect a key in Settings → API Keys.',
        503
      );
    }

    // If caller requested ['text', 'reasoning'] (e.g. toolkit) and no reasoning-tagged model exists,
    // gracefully broaden to ['text'] rather than failing unnecessarily.
    let targetCapabilities = [...params.capabilities];
    if (
      targetCapabilities.includes('reasoning') &&
      registry.getCandidates(targetCapabilities).length === 0
    ) {
      targetCapabilities = targetCapabilities.filter((c) => c !== 'reasoning');
    }

    // When a specific model is pinned strictly without failover, ensure its declared capabilities
    // allow dispatching even if the user explicitly chose a lesser-tagged chat model.
    if (strictPin && normalizedModel) {
      const adapter = registry.getAdapter(normalizedProvider);
      if (adapter && !adapter.config.models.some((m) => m.id === normalizedModel)) {
        adapter.config.models.unshift({
          id: normalizedModel,
          capabilities: targetCapabilities.length > 0 ? targetCapabilities : ['text'],
        });
      }
    }

    let lastUpstreamError: string | null = null;
    const requestBus = new EventBus();
    requestBus.on('request:start', (ev) => this.eventBus.emit('request:start', ev));
    requestBus.on('request:success', (ev) => this.eventBus.emit('request:success', ev));
    requestBus.on('provider:rate_limited', (ev) =>
      this.eventBus.emit('provider:rate_limited', ev)
    );
    requestBus.on('request:fallback', (ev) => {
      lastUpstreamError = `${ev.attemptedProvider}/${ev.attemptedModel}: ${ev.error}`;
      this.eventBus.emit('request:fallback', ev);
    });

    const router = new CapabilityRouter(
      registry,
      this.quota,
      this.breaker,
      this.metrics,
      requestBus,
      this.strategy
    );

    const request: UnifiedRequest = {
      capabilities: targetCapabilities.length > 0 ? targetCapabilities : ['text'],
      payload: {
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        expectJson: params.expectJson,
        jsonSchema: params.jsonSchema,
      } satisfies RouterInvocationPayload,
      preferredProvider: isAuto ? undefined : normalizedProvider,
      preferredModel: normalizedModel,
      timeoutMs: params.timeoutMs ?? 28_000,
    };

    try {
      const response = (await router.route(request)) as UnifiedResponse<RouterInvocationResultData>;
      return {
        text: response.data.text,
        servedBy: response.servedBy,
        routedCapabilities: request.capabilities,
        autoRouted: isAuto,
      };
    } catch (err: unknown) {
      if (err instanceof NoProviderAvailableError) {
        if (lastUpstreamError) {
          throw new ProviderError(`All capable AI providers failed (${lastUpstreamError})`, 502);
        }
        throw new ProviderError(
          `No connected model supports required capabilities (${err.capabilities.join(', ')}).`,
          503
        );
      }
      throw err;
    }
  }

  async routeMusicTask(params: {
    authHeader?: string;
    preferredModel?: string;
    payload: MusicRouterPayload;
  }): Promise<{
    taskId: string;
    inferenceSteps: number;
    guidanceScale: number;
    shift: number;
    taskType: AceStepTaskType;
    servedBy: { provider: string; model: string };
    routedCapabilities: Capability[];
    autoRouted: boolean;
  }> {
    const creds = resolveActiveCredentials(params.authHeader);
    if (!creds) {
      throw new ProviderError('Connect your ACE-Step API account before generating audio.', 401);
    }

    const rawPreferred = (params.preferredModel || '').trim();
    const isAuto = !rawPreferred || rawPreferred === 'auto' || rawPreferred === '__auto__';

    const registry = new Registry(new MemoryConfigurationSource({ providers: [] }));
    const adapter = new AceMusicSessionRouterAdapter(
      creds.providerId,
      creds.baseUrl,
      creds.token,
      !isAuto ? [rawPreferred] : []
    );
    registry.registerAdapter(adapter);

    let targetCapabilities = capabilitiesForMusicTask(params.payload.taskType);
    if (
      targetCapabilities.includes('speech_to_text') &&
      registry.getCandidates(targetCapabilities).length === 0
    ) {
      targetCapabilities = ['text_to_speech'];
    }

    let lastUpstreamError: string | null = null;
    const requestBus = new EventBus();
    requestBus.on('request:start', (ev) => this.eventBus.emit('request:start', ev));
    requestBus.on('request:success', (ev) => this.eventBus.emit('request:success', ev));
    requestBus.on('provider:rate_limited', (ev) => this.eventBus.emit('provider:rate_limited', ev));
    requestBus.on('request:fallback', (ev) => {
      lastUpstreamError = `${ev.attemptedProvider}/${ev.attemptedModel}: ${ev.error}`;
      this.eventBus.emit('request:fallback', ev);
    });

    const router = new CapabilityRouter(
      registry,
      this.quota,
      this.breaker,
      this.metrics,
      requestBus,
      this.strategy
    );

    const request: UnifiedRequest = {
      capabilities: targetCapabilities,
      payload: params.payload,
      preferredProvider: creds.providerId,
      preferredModel: isAuto ? undefined : rawPreferred,
      timeoutMs: 20_000,
    };

    try {
      const response = (await router.route(request)) as UnifiedResponse<MusicRouterResultData>;
      return {
        ...response.data,
        servedBy: response.servedBy,
        routedCapabilities: targetCapabilities,
        autoRouted: isAuto,
      };
    } catch (err: unknown) {
      if (err instanceof NoProviderAvailableError) {
        if (lastUpstreamError) {
          throw new ProviderError(`Music generation failed (${lastUpstreamError})`, 502);
        }
        throw new ProviderError(
          `No connected music model supports required capabilities (${err.capabilities.join(', ')}).`,
          503
        );
      }
      throw err;
    }
  }
}
