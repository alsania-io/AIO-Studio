import {
  isModelCompatibleWithRole,
  resolveModelModalities,
  type ModelModality,
  type ModelRole,
} from '../utils/modelModalities';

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

export interface ByokProviderMeta {
  id: ByokProviderId;
  name: string;
  protocol: 'openai' | 'anthropic' | 'gemini';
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

export interface ByokConnectionSummary {
  providerId: ByokProviderId;
  keyPreview: string;
  modelCount: number;
  models: ByokModelInfo[];
  connectedAt: number;
}

export interface ByokVaultState {
  providers: ByokProviderMeta[];
  connections: ByokConnectionSummary[];
  serverGeminiConfigured: boolean;
}

export interface ActiveAiModelSelection {
  /** 'auto', 'server-gemini', or one of ByokProviderId */
  providerId: 'auto' | 'server-gemini' | ByokProviderId;
  modelId: string;
  label: string;
  inputModalities?: ModelModality[];
  outputModalities?: ModelModality[];
}

export const AUTO_ROUTER_SELECTION: ActiveAiModelSelection = {
  providerId: 'auto',
  modelId: 'auto',
  label: 'Auto-Route by Capability',
  inputModalities: ['text', 'image', 'audio', 'video'],
  outputModalities: ['text'],
};

export const SERVER_GEMINI_SELECTION: ActiveAiModelSelection = {
  providerId: 'server-gemini',
  modelId: 'gemini-helium',
  label: 'Server Gemini (Default)',
  inputModalities: ['text', 'image', 'audio', 'video'],
  outputModalities: ['text'],
};

export function getAvailableModelSelections(
  vault: ByokVaultState,
  role: ModelRole = 'compose'
): ActiveAiModelSelection[] {
  const metaMap = new Map(vault.providers.map((p) => [p.id, p]));
  const providerSelections: ActiveAiModelSelection[] = [];

  if (
    vault.serverGeminiConfigured &&
    isModelCompatibleWithRole(
      {
        id: SERVER_GEMINI_SELECTION.modelId,
        inputModalities: SERVER_GEMINI_SELECTION.inputModalities,
        outputModalities: SERVER_GEMINI_SELECTION.outputModalities,
      },
      role,
      { providerId: 'gemini' }
    )
  ) {
    providerSelections.push(SERVER_GEMINI_SELECTION);
  }

  for (const conn of vault.connections) {
    const meta = metaMap.get(conn.providerId);
    const providerName = meta?.name || conn.providerId;
    for (const m of conn.models) {
      const modalities = resolveModelModalities(m.inputModalities, m.outputModalities, m.id, {
        providerId: conn.providerId,
        protocol: meta?.protocol,
      });
      if (
        !isModelCompatibleWithRole(
          {
            id: m.id,
            inputModalities: modalities.inputModalities,
            outputModalities: modalities.outputModalities,
          },
          role,
          { providerId: conn.providerId, protocol: meta?.protocol }
        )
      ) {
        continue;
      }
      providerSelections.push({
        providerId: conn.providerId,
        modelId: m.id,
        label: `${providerName} · ${m.name}`,
        inputModalities: modalities.inputModalities,
        outputModalities: modalities.outputModalities,
      });
    }
  }

  if (providerSelections.length === 0) {
    return [];
  }

  return [
    ...(isModelCompatibleWithRole(
      {
        id: AUTO_ROUTER_SELECTION.modelId,
        inputModalities: AUTO_ROUTER_SELECTION.inputModalities,
        outputModalities: AUTO_ROUTER_SELECTION.outputModalities,
      },
      role,
      { providerId: 'auto' }
    )
      ? [AUTO_ROUTER_SELECTION]
      : []),
    ...providerSelections,
  ];
}
