import { resolveModelModalities, type ModelModality } from '../utils/modelModalities';

export type ByokProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'mistral'
  | 'deepseek'
  | 'together'
  | 'xai';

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
  vault: ByokVaultState
): ActiveAiModelSelection[] {
  const list: ActiveAiModelSelection[] = [];
  if (vault.serverGeminiConfigured || vault.connections.length > 0) {
    list.push(AUTO_ROUTER_SELECTION);
  }
  if (vault.serverGeminiConfigured) {
    list.push(SERVER_GEMINI_SELECTION);
  }
  const metaMap = new Map(vault.providers.map((p) => [p.id, p]));
  for (const conn of vault.connections) {
    const meta = metaMap.get(conn.providerId);
    const providerName = meta?.name || conn.providerId;
    for (const m of conn.models) {
      const modalities = resolveModelModalities(m.inputModalities, m.outputModalities, m.id, {
        providerId: conn.providerId,
        protocol: meta?.protocol,
      });
      list.push({
        providerId: conn.providerId,
        modelId: m.id,
        label: `${providerName} · ${m.name}`,
        inputModalities: modalities.inputModalities,
        outputModalities: modalities.outputModalities,
      });
    }
  }
  return list;
}
