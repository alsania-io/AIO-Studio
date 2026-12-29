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
  /** 'server-gemini' or one of ByokProviderId */
  providerId: 'server-gemini' | ByokProviderId;
  modelId: string;
  label: string;
}

export const SERVER_GEMINI_SELECTION: ActiveAiModelSelection = {
  providerId: 'server-gemini',
  modelId: 'gemini-helium',
  label: 'Server Gemini (Default)',
};

export function getAvailableModelSelections(
  vault: ByokVaultState
): ActiveAiModelSelection[] {
  const list: ActiveAiModelSelection[] = [];
  if (vault.serverGeminiConfigured) {
    list.push(SERVER_GEMINI_SELECTION);
  }
  const metaMap = new Map(vault.providers.map((p) => [p.id, p]));
  for (const conn of vault.connections) {
    const meta = metaMap.get(conn.providerId);
    const providerName = meta?.name || conn.providerId;
    for (const m of conn.models) {
      list.push({
        providerId: conn.providerId,
        modelId: m.id,
        label: `${providerName} · ${m.name}`,
      });
    }
  }
  return list;
}
