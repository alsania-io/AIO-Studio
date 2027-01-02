import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActiveAiModelSelection,
  AUTO_ROUTER_SELECTION,
  ByokProviderId,
  ByokVaultState,
  SERVER_GEMINI_SELECTION,
  getAvailableModelSelections,
} from '../types/byok';
import {
  ByokCustomProvider,
  DEFAULT_LOCAL_MUSIC_SETTINGS,
  DEFAULT_LOCAL_TEXT_SETTINGS,
  DiscoveredModelOption,
  LocalModelSettings,
  StudioSyncState,
  SyncCapability,
  SyncModelEntry,
  SyncProtocol,
  clampLocalSettings,
  getModelsForRole,
  inferProviderLabelFromUrl,
  normalizeBaseForAceStep,
  normalizeBaseForOpenAi,
  normalizeDiscoveredModels,
  providerTokenKey,
  sanitizeEndpointUrl,
} from '../types/studioSync';
import { generateId } from '../utils/music';
import {
  ModelModalityDirection,
  ModelModalityFilter,
  formatModalityIoText,
  formatModalityIoVerbose,
  formatModalityList,
  getCompatibleRoles,
  isModelCompatibleWithRole,
  matchesModelFilter,
  resolveModelModalities,
  summarizeAvailableModalities,
} from '../utils/modelModalities';
import { ModelFilterBar } from './ModelFilterBar';
import { RoleSkillsPanel } from './RoleSkillsPanel';
import { SettingsExtraPanels, SettingsExtraPanelsProps } from './SettingsExtraPanels';
import { SecretStorePanel, SecretStorePanelProps } from './SecretStorePanel';
import { HelpGuidePanel } from './HelpGuidePanel';
import { GuideActionLink } from '../data/projectGuide';
import { UpsertSecretInput } from '../types/secretStore';

interface SettingsPageProps {
  syncState: StudioSyncState;
  onUpdateSyncState: (patch: Partial<StudioSyncState>) => void;
  /** Runtime-only tokens mapped by entry id or `provider::<id>` — NEVER persisted to storage. */
  runtimeTokens: Record<string, string>;
  onSetRuntimeToken: (key: string, token: string) => void;
  byokSessionId: string | null;
  byokVault: ByokVaultState;
  activeAiModel: ActiveAiModelSelection;
  onSessionUpdate: (nextSessionId: string | null, nextVault: ByokVaultState) => void;
  onSelectActiveAiModel: (selection: ActiveAiModelSelection) => void;
  projectBpm: number;
  projectKey: string;
  onOpenLinuxModal: () => void;
  onOpenStudioSync: () => void;
  onBackToStudio: () => void;
  onNotify: (msg: string) => void;
  extraPanels: Omit<SettingsExtraPanelsProps, 'category' | 'searchQuery' | 'projectBpm' | 'projectKey' | 'onOpenLinuxModal'>;
  secretStore: Omit<SecretStorePanelProps, 'providers' | 'customProviders' | 'prefs' | 'onUpdatePrefs' | 'onNotify'> & {
    onQuickSaveSecret: (input: UpsertSecretInput) => Promise<void>;
  };
  onReplayTutorial?: () => void;
  onNavigateGuide?: (target: GuideActionLink['target']) => void;
  initialCategory?: 'models' | 'secrets' | 'workspace' | 'audio' | 'accounts' | 'data' | 'help';
}

const LOCAL_PROTOCOL_DEFAULTS: Record<Exclude<SyncProtocol, 'byok-proxy'>, string> = {
  'openai-compat': 'http://localhost:1234/v1',
  ollama: 'http://localhost:11434',
  'acestep-api': 'http://localhost:8001',
};

const CAP_LABELS: Record<SyncCapability, string> = {
  lyrics: 'Lyrics',
  style: 'Style',
  music: 'Music',
};

interface ProviderDropdownGroup {
  key: string;
  label: string;
  subtitle: string;
  kind: 'custom-byok' | 'vault-byok' | 'server-gemini';
  customProvider?: ByokCustomProvider;
  vaultProviderId?: SyncModelEntry['byokProviderId'];
  models: DiscoveredModelOption[];
  defaultCaps: SyncCapability[];
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  syncState,
  onUpdateSyncState,
  runtimeTokens,
  onSetRuntimeToken,
  byokSessionId,
  byokVault,
  activeAiModel,
  onSessionUpdate,
  onSelectActiveAiModel,
  projectBpm,
  projectKey,
  onOpenLinuxModal,
  onOpenStudioSync,
  onBackToStudio,
  onNotify,
  extraPanels,
  secretStore,
  onReplayTutorial,
  onNavigateGuide,
  initialCategory = 'models',
}) => {
  const [section, setSection] = useState<'models' | 'secrets' | 'workspace' | 'audio' | 'accounts' | 'data' | 'help'>(initialCategory);
  useEffect(() => {
    setSection(initialCategory);
  }, [initialCategory]);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [saveCustomKeyToStore, setSaveCustomKeyToStore] = useState(true);
  const [saveVaultKeyToStore, setSaveVaultKeyToStore] = useState(true);

  // --- Local setup state ---
  const [localProtocol, setLocalProtocol] = useState<Exclude<SyncProtocol, 'byok-proxy'>>('ollama');
  const [localEndpoint, setLocalEndpoint] = useState<string>(LOCAL_PROTOCOL_DEFAULTS.ollama);
  const [localModelId, setLocalModelId] = useState('');
  const [localDisplayName, setLocalDisplayName] = useState('');
  const [localCaps, setLocalCaps] = useState<SyncCapability[]>(['lyrics', 'style']);
  const [localSettings, setLocalSettings] = useState<LocalModelSettings>({
    ...DEFAULT_LOCAL_TEXT_SETTINGS,
  });
  const [localScanning, setLocalScanning] = useState(false);
  const [localScanError, setLocalScanError] = useState<string | null>(null);
  const [localDiscovered, setLocalDiscovered] = useState<DiscoveredModelOption[]>([]);
  const [localFormError, setLocalFormError] = useState<string | null>(null);

  // --- BYOK custom Base URL + API Key registration state ---
  const [byokBaseUrl, setByokBaseUrl] = useState('');
  const [byokApiKey, setByokApiKey] = useState('');
  const [byokProtocol, setByokProtocol] = useState<'openai-compat' | 'acestep-api'>('openai-compat');
  const [byokLabelInput, setByokLabelInput] = useState('');
  const [byokFetching, setByokFetching] = useState(false);
  const [byokError, setByokError] = useState<string | null>(null);
  const [refreshingProviderId, setRefreshingProviderId] = useState<string | null>(null);

  // Per-provider dropdown selections
  const [providerSelectedModel, setProviderSelectedModel] = useState<Record<string, string>>({});
  const [providerSelectedCaps, setProviderSelectedCaps] = useState<Record<string, SyncCapability[]>>({});

  // Roster inline settings drawer
  const [editingSettingsId, setEditingSettingsId] = useState<string | null>(null);

  // --- Official Provider Vault (server-memory session keys) ---
  const [vaultProviderId, setVaultProviderId] = useState<ByokProviderId>('openai');
  const [vaultKeyInput, setVaultKeyInput] = useState('');
  const [showVaultKey, setShowVaultKey] = useState(false);
  const [vaultConnecting, setVaultConnecting] = useState(false);
  const [vaultRefreshing, setVaultRefreshing] = useState<ByokProviderId | 'all' | null>(null);
  const [expandedVaultProvider, setExpandedVaultProvider] = useState<ByokProviderId | null>(null);
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultModality, setVaultModality] = useState<ModelModalityFilter>('all');
  const [vaultDirection, setVaultDirection] = useState<ModelModalityDirection>('any');
  const [vaultProviderQuery, setVaultProviderQuery] = useState('');
  const [vaultProviderScope, setVaultProviderScope] = useState<'all' | 'connected'>('all');
  const [vaultError, setVaultError] = useState<string | null>(null);

  // --- Connected Model Roster & Provider Dropdown Filters ---
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterModality, setRosterModality] = useState<ModelModalityFilter>('all');
  const [rosterDirection, setRosterDirection] = useState<ModelModalityDirection>('any');
  const [rosterSource, setRosterSource] = useState<'all' | 'local' | 'byok' | 'server-gemini'>('all');
  const [rosterCapability, setRosterCapability] = useState<'all' | SyncCapability>('all');

  const [providerGroupFilters, setProviderGroupFilters] = useState<
    Record<string, { query: string; modality: ModelModalityFilter; direction: ModelModalityDirection }>
  >({});

  const [localFilterQuery, setLocalFilterQuery] = useState('');
  const [localFilterModality, setLocalFilterModality] = useState<ModelModalityFilter>('all');
  const [localFilterDirection, setLocalFilterDirection] = useState<ModelModalityDirection>('any');

  const [composeRoleQuery, setComposeRoleQuery] = useState('');
  const [composeRoleModality, setComposeRoleModality] = useState<ModelModalityFilter>('all');

  const allVaultSelections = useMemo(
    () => getAvailableModelSelections(byokVault, 'compose'),
    [byokVault]
  );
  const connectionMap = useMemo(
    () => new Map(byokVault.connections.map((c) => [c.providerId, c])),
    [byokVault.connections]
  );
  const selectedVaultMeta =
    byokVault.providers.find((p) => p.id === vaultProviderId) || byokVault.providers[0] || null;
  const filteredVaultProviders = useMemo(() => {
    const q = vaultProviderQuery.trim().toLowerCase();
    return [...byokVault.providers]
      .filter((p) => {
        if (vaultProviderScope === 'connected' && !connectionMap.has(p.id)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(connectionMap.has(b.id)) - Number(connectionMap.has(a.id)));
  }, [byokVault.providers, connectionMap, vaultProviderQuery, vaultProviderScope]);

  const byokProviderGroups = useMemo<ProviderDropdownGroup[]>(() => {
    const groups: ProviderDropdownGroup[] = [];

    for (const cp of syncState.byokProviders) {
      groups.push({
        key: `custom:${cp.id}`,
        label: cp.label,
        subtitle: cp.baseUrl,
        kind: 'custom-byok',
        customProvider: cp,
        models: cp.models,
        defaultCaps: cp.protocol === 'acestep-api' ? ['music'] : ['lyrics', 'style'],
      });
    }

    const metaMap = new Map(byokVault.providers.map((p) => [p.id, p]));
    for (const conn of byokVault.connections) {
      const meta = metaMap.get(conn.providerId);
      groups.push({
        key: `vault:${conn.providerId}`,
        label: meta?.name || conn.providerId,
        subtitle: `Session vault · ${conn.keyPreview}`,
        kind: 'vault-byok',
        vaultProviderId: conn.providerId,
        models: conn.models.map((m) => {
          const mod = resolveModelModalities(m.inputModalities, m.outputModalities, m.id, {
            providerId: conn.providerId,
            protocol: meta?.protocol,
          });
          return {
            id: m.id,
            name: m.name,
            contextLength: m.contextLength,
            inputModalities: mod.inputModalities,
            outputModalities: mod.outputModalities,
          };
        }),
        defaultCaps: ['lyrics', 'style'],
      });
    }

    if (byokVault.serverGeminiConfigured) {
      groups.push({
        key: 'server:gemini',
        label: 'Server Gemini',
        subtitle: 'Server secret configured',
        kind: 'server-gemini',
        models: [
          {
            id: 'gemini-helium',
            name: 'gemini-helium',
            inputModalities: SERVER_GEMINI_SELECTION.inputModalities,
            outputModalities: SERVER_GEMINI_SELECTION.outputModalities,
          },
        ],
        defaultCaps: ['lyrics', 'style'],
      });
    }

    return groups;
  }, [syncState.byokProviders, byokVault]);

  const lyricsModels = useMemo(() => getModelsForRole(syncState.models, 'lyrics'), [syncState.models]);
  const styleModels = useMemo(() => getModelsForRole(syncState.models, 'style'), [syncState.models]);
  const musicModels = useMemo(() => getModelsForRole(syncState.models, 'music'), [syncState.models]);

  const rosterSummary = useMemo(
    () =>
      summarizeAvailableModalities(syncState.models, (m) => ({
        providerId: (m as SyncModelEntry).byokProviderId,
        protocol:
          (m as SyncModelEntry).protocol === 'acestep-api'
            ? 'acestep'
            : (m as SyncModelEntry).protocol,
      })),
    [syncState.models]
  );

  const filteredRosterModels = useMemo(() => {
    return syncState.models.filter((m) => {
      if (rosterSource !== 'all' && m.source !== rosterSource) return false;
      if (rosterCapability !== 'all' && !m.capabilities.includes(rosterCapability)) return false;
      return matchesModelFilter(
        m,
        {
          query: rosterSearch,
          modality: rosterModality,
          direction: rosterDirection,
        },
        {
          providerId: m.byokProviderId,
          protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
        }
      );
    });
  }, [syncState.models, rosterSource, rosterCapability, rosterSearch, rosterModality, rosterDirection]);

  const rosterFiltersActive =
    Boolean(rosterSearch.trim()) ||
    rosterModality !== 'all' ||
    rosterDirection !== 'any' ||
    rosterSource !== 'all' ||
    rosterCapability !== 'all';

  const resetRosterFilters = () => {
    setRosterSearch('');
    setRosterModality('all');
    setRosterDirection('any');
    setRosterSource('all');
    setRosterCapability('all');
  };

  const resolveRuntimeToken = (model: SyncModelEntry): string => {
    if (model.customProviderId) {
      return (runtimeTokens[providerTokenKey(model.customProviderId)] || runtimeTokens[model.id] || '').trim();
    }
    return (runtimeTokens[model.id] || '').trim();
  };

  const fetchModelsFromEndpoint = async (
    baseUrl: string,
    protocol: Exclude<SyncProtocol, 'byok-proxy'>,
    apiKey?: string
  ): Promise<DiscoveredModelOption[]> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

    const url =
      protocol === 'ollama'
        ? `${baseUrl}/api/tags`
        : protocol === 'acestep-api'
          ? `${normalizeBaseForAceStep(baseUrl)}/v1/models`
          : `${normalizeBaseForOpenAi(baseUrl)}/models`;

    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      window.clearTimeout(timer);
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Authentication rejected (HTTP ${res.status}). Check your API key.`);
      }
      if (!res.ok) {
        throw new Error(`Endpoint returned HTTP ${res.status} at ${url}.`);
      }
      const json = (await res.json()) as unknown;
      return normalizeDiscoveredModels(protocol, json);
    } catch (err: unknown) {
      window.clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Request timed out reaching ${url}.`);
      }
      throw err instanceof Error ? err : new Error(`Could not reach ${url}.`);
    }
  };

  // --- Local Server Actions ---
  const handleScanLocal = async () => {
    setLocalScanError(null);
    setLocalDiscovered([]);
    const clean = sanitizeEndpointUrl(localEndpoint);
    if (!clean) {
      setLocalScanError('Enter a valid http:// or https:// local server URL.');
      return;
    }

    setLocalScanning(true);
    try {
      const list = await fetchModelsFromEndpoint(clean, localProtocol);
      if (list.length === 0) {
        setLocalScanError('Server responded, but no models were listed. Enter a model ID below.');
        return;
      }
      setLocalDiscovered(list);
      setLocalModelId(list[0].id);
      if (!localDisplayName.trim()) setLocalDisplayName(list[0].name);
      const firstRoles = getCompatibleRoles(list[0], {
        protocol: localProtocol === 'acestep-api' ? 'acestep' : localProtocol,
      });
      if (firstRoles.length > 0) {
        setLocalCaps((prev) => {
          const valid = prev.filter((c) => firstRoles.includes(c));
          return valid.length > 0 ? valid : firstRoles.includes('music') ? ['music'] : ['lyrics', 'style'];
        });
      }
    } catch (err: unknown) {
      setLocalScanError(
        err instanceof Error
          ? `${err.message} Confirm the local server is running with CORS enabled.`
          : 'Could not reach local server.'
      );
    } finally {
      setLocalScanning(false);
    }
  };

  const handleAddLocalModel = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalFormError(null);

    const cleanUrl = sanitizeEndpointUrl(localEndpoint);
    if (!cleanUrl) {
      setLocalFormError('Enter a valid http:// or https:// endpoint URL.');
      return;
    }
    const cleanedModelId = localModelId.trim();
    if (!cleanedModelId) {
      setLocalFormError('Enter a model ID or scan your local server to pick one.');
      return;
    }
    if (localCaps.length === 0) {
      setLocalFormError('Select at least one capability (Lyrics, Style, or Music).');
      return;
    }

    const matchedLocal = localDiscovered.find((d) => d.id === cleanedModelId);
    const localModalities = resolveModelModalities(
      matchedLocal?.inputModalities,
      matchedLocal?.outputModalities,
      cleanedModelId,
      { protocol: localProtocol === 'acestep-api' ? 'acestep' : localProtocol }
    );
    const compatibleLocalCaps = getCompatibleRoles(
      {
        id: cleanedModelId,
        inputModalities: localModalities.inputModalities,
        outputModalities: localModalities.outputModalities,
      },
      { protocol: localProtocol === 'acestep-api' ? 'acestep' : localProtocol }
    );
    if (compatibleLocalCaps.length === 0) {
      setLocalFormError(
        `This model only outputs ${formatModalityList(localModalities.outputModalities)} and is not compatible with Lyrics, Style, or Music.`
      );
      return;
    }
    const effectiveLocalCaps = localCaps.filter((c) => compatibleLocalCaps.includes(c));
    if (effectiveLocalCaps.length === 0) {
      setLocalFormError('Select at least one compatible capability for this model.');
      return;
    }

    const entry: SyncModelEntry = {
      id: generateId('syncm'),
      name: localDisplayName.trim() || cleanedModelId,
      modelId: cleanedModelId,
      source: 'local',
      protocol: localProtocol,
      endpointUrl: cleanUrl,
      capabilities: effectiveLocalCaps,
      inputModalities: localModalities.inputModalities,
      outputModalities: localModalities.outputModalities,
      settings: clampLocalSettings(localSettings),
      addedAt: Date.now(),
    };

    const nextModels = [...syncState.models, entry];
    const patch: Partial<StudioSyncState> = { models: nextModels };
    if (entry.capabilities.includes('lyrics') && !syncState.activeLyricsModelId) {
      patch.activeLyricsModelId = entry.id;
    }
    if (entry.capabilities.includes('style') && !syncState.activeStyleModelId) {
      patch.activeStyleModelId = entry.id;
    }
    if (entry.capabilities.includes('music') && !syncState.activeMusicModelId) {
      patch.activeMusicModelId = entry.id;
    }
    onUpdateSyncState(patch);

    setLocalModelId('');
    setLocalDisplayName('');
    setLocalDiscovered([]);
    setLocalScanError(null);
    onNotify(`Added local model "${entry.name}".`);
  };

  // --- Custom BYOK Base URL + Key Actions ---
  const handleAddByokProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setByokError(null);

    const cleanUrl = sanitizeEndpointUrl(byokBaseUrl);
    if (!cleanUrl) {
      setByokError('Enter a valid provider Base URL (e.g. https://api.openai.com/v1).');
      return;
    }
    const key = byokApiKey.trim();
    if (!key) {
      setByokError('Enter your API key for this provider.');
      return;
    }

    setByokFetching(true);
    try {
      const models = await fetchModelsFromEndpoint(cleanUrl, byokProtocol, key);
      setByokApiKey('');

      if (models.length === 0) {
        setByokError('Connected, but the provider returned an empty model list.');
        return;
      }

      const id = generateId('byokp');
      const provider: ByokCustomProvider = {
        id,
        label: byokLabelInput.trim() || inferProviderLabelFromUrl(cleanUrl),
        baseUrl: cleanUrl,
        protocol: byokProtocol,
        models,
        addedAt: Date.now(),
      };

      onSetRuntimeToken(providerTokenKey(id), key);
      onUpdateSyncState({ byokProviders: [...syncState.byokProviders, provider] });
      if (secretStore.unlocked && saveCustomKeyToStore) {
        try {
          await secretStore.onQuickSaveSecret({
            name: `${provider.label} Key`,
            kind: 'custom-provider',
            customProviderId: id,
            baseUrl: cleanUrl,
            value: key,
          });
        } catch {
          onNotify(`Connected ${provider.label}, but could not save to Secret Store.`);
        }
      }
      setProviderSelectedModel((prev) => ({ ...prev, [`custom:${id}`]: models[0].id }));
      setProviderSelectedCaps((prev) => ({
        ...prev,
        [`custom:${id}`]: byokProtocol === 'acestep-api' ? ['music'] : ['lyrics', 'style'],
      }));
      setByokBaseUrl('');
      setByokLabelInput('');
      onNotify(
        secretStore.unlocked && saveCustomKeyToStore
          ? `Loaded ${models.length} model(s) from ${provider.label} and encrypted key in Secret Store.`
          : `Loaded ${models.length} model(s) from ${provider.label}.`
      );
    } catch (err: unknown) {
      setByokApiKey('');
      setByokError(
        err instanceof Error
          ? err.message
          : 'Could not reach provider endpoint. Check Base URL, API key, and browser CORS.'
      );
    } finally {
      setByokFetching(false);
    }
  };

  const handleRefreshCustomProvider = async (cp: ByokCustomProvider) => {
    const key = (runtimeTokens[providerTokenKey(cp.id)] || '').trim();
    if (!key) {
      setByokError(`Re-enter the session API key for ${cp.label} to refresh its models.`);
      return;
    }
    setRefreshingProviderId(cp.id);
    setByokError(null);
    try {
      const models = await fetchModelsFromEndpoint(cp.baseUrl, cp.protocol, key);
      if (models.length > 0) {
        onUpdateSyncState({
          byokProviders: syncState.byokProviders.map((p) => (p.id === cp.id ? { ...p, models } : p)),
        });
        onNotify(`Refreshed ${models.length} model(s) from ${cp.label}.`);
      }
    } catch (err: unknown) {
      setByokError(err instanceof Error ? err.message : `Failed to refresh ${cp.label}.`);
    } finally {
      setRefreshingProviderId(null);
    }
  };

  const handleRemoveCustomProvider = (id: string) => {
    onSetRuntimeToken(providerTokenKey(id), '');
    const nextProviders = syncState.byokProviders.filter((p) => p.id !== id);
    const nextModels = syncState.models.filter((m) => m.customProviderId !== id);
    const patch: Partial<StudioSyncState> = { byokProviders: nextProviders, models: nextModels };
    if (syncState.activeLyricsModelId && !getModelsForRole(nextModels, 'lyrics').some((m) => m.id === syncState.activeLyricsModelId)) {
      patch.activeLyricsModelId = getModelsForRole(nextModels, 'lyrics')[0]?.id || null;
    }
    if (syncState.activeStyleModelId && !getModelsForRole(nextModels, 'style').some((m) => m.id === syncState.activeStyleModelId)) {
      patch.activeStyleModelId = getModelsForRole(nextModels, 'style')[0]?.id || null;
    }
    if (syncState.activeMusicModelId && !getModelsForRole(nextModels, 'music').some((m) => m.id === syncState.activeMusicModelId)) {
      patch.activeMusicModelId = getModelsForRole(nextModels, 'music')[0]?.id || null;
    }
    onUpdateSyncState(patch);
  };

  const handleAddModelFromProviderGroup = (
    group: ProviderDropdownGroup,
    overrideSelectedId?: string
  ) => {
    const selectedId = overrideSelectedId || providerSelectedModel[group.key] || group.models[0]?.id;
    const modelObj = group.models.find((m) => m.id === selectedId) || group.models[0];
    if (!modelObj) return;
    const groupProto =
      group.customProvider?.protocol === 'acestep-api'
        ? 'acestep'
        : group.customProvider?.protocol;
    const resolvedGroupModalities = resolveModelModalities(
      modelObj.inputModalities,
      modelObj.outputModalities,
      modelObj.id,
      {
        providerId: group.vaultProviderId,
        protocol: groupProto,
      }
    );
    const compatibleGroupCaps = getCompatibleRoles(
      {
        id: modelObj.id,
        inputModalities: resolvedGroupModalities.inputModalities,
        outputModalities: resolvedGroupModalities.outputModalities,
      },
      {
        providerId: group.vaultProviderId,
        protocol: groupProto,
      }
    );
    if (compatibleGroupCaps.length === 0) {
      setByokError(
        `${modelObj.name} only outputs ${formatModalityList(resolvedGroupModalities.outputModalities)} and cannot be assigned to Lyrics, Style, or Music.`
      );
      return;
    }
    const rawCaps = providerSelectedCaps[group.key] || group.defaultCaps;
    const caps = rawCaps.filter((c) => compatibleGroupCaps.includes(c));
    if (caps.length === 0) {
      setByokError('Select at least one compatible capability before adding a model.');
      return;
    }

    let entry: SyncModelEntry;
    if (group.kind === 'custom-byok' && group.customProvider) {
      const cp = group.customProvider;
      entry = {
        id: generateId('syncm'),
        name: `${cp.label} · ${modelObj.name}`,
        modelId: modelObj.id,
        source: 'byok',
        protocol: cp.protocol,
        endpointUrl: cp.baseUrl,
        customProviderId: cp.id,
        requiresToken: true,
        capabilities: [...caps],
        inputModalities: resolvedGroupModalities.inputModalities,
        outputModalities: resolvedGroupModalities.outputModalities,
        settings:
          cp.protocol === 'acestep-api'
            ? { ...DEFAULT_LOCAL_MUSIC_SETTINGS }
            : { temperature: 0.75, topP: 0.9, maxTokens: 1024, seed: -1 },
        addedAt: Date.now(),
      };
    } else if (group.kind === 'vault-byok' && group.vaultProviderId) {
      entry = {
        id: generateId('syncm'),
        name: `${group.label} · ${modelObj.name}`,
        modelId: modelObj.id,
        source: 'byok',
        protocol: 'byok-proxy',
        byokProviderId: group.vaultProviderId,
        capabilities: [...caps],
        inputModalities: resolvedGroupModalities.inputModalities,
        outputModalities: resolvedGroupModalities.outputModalities,
        addedAt: Date.now(),
      };
    } else {
      entry = {
        id: generateId('syncm'),
        name: `Server Gemini · ${modelObj.name}`,
        modelId: modelObj.id,
        source: 'server-gemini',
        protocol: 'byok-proxy',
        capabilities: [...caps],
        inputModalities: resolvedGroupModalities.inputModalities,
        outputModalities: resolvedGroupModalities.outputModalities,
        addedAt: Date.now(),
      };
    }

    const nextModels = [...syncState.models, entry];
    const patch: Partial<StudioSyncState> = { models: nextModels };
    if (entry.capabilities.includes('lyrics') && !syncState.activeLyricsModelId) {
      patch.activeLyricsModelId = entry.id;
    }
    if (entry.capabilities.includes('style') && !syncState.activeStyleModelId) {
      patch.activeStyleModelId = entry.id;
    }
    if (entry.capabilities.includes('music') && !syncState.activeMusicModelId) {
      patch.activeMusicModelId = entry.id;
    }
    onUpdateSyncState(patch);
    onNotify(`Added "${entry.name}" to your model roster.`);
  };

  const handleRemoveModel = (id: string) => {
    const nextModels = syncState.models.filter((m) => m.id !== id);
    const patch: Partial<StudioSyncState> = { models: nextModels };
    if (syncState.activeLyricsModelId === id) {
      patch.activeLyricsModelId = getModelsForRole(nextModels, 'lyrics')[0]?.id || null;
    }
    if (syncState.activeStyleModelId === id) {
      patch.activeStyleModelId = getModelsForRole(nextModels, 'style')[0]?.id || null;
    }
    if (syncState.activeMusicModelId === id) {
      patch.activeMusicModelId = getModelsForRole(nextModels, 'music')[0]?.id || null;
    }
    onUpdateSyncState(patch);
    if (editingSettingsId === id) setEditingSettingsId(null);
  };

  const handleToggleModelCap = (id: string, cap: SyncCapability) => {
    onUpdateSyncState({
      models: syncState.models.map((m) => {
        if (m.id !== id) return m;
        const allowed = getCompatibleRoles(m, {
          providerId: m.byokProviderId,
          protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
        });
        if (!allowed.includes(cap)) return m;
        const has = m.capabilities.includes(cap);
        if (has && m.capabilities.length === 1) return m;
        return {
          ...m,
          capabilities: has ? m.capabilities.filter((c) => c !== cap) : [...m.capabilities, cap],
        };
      }),
    });
  };

  const handlePatchModelSettings = (id: string, patch: Partial<LocalModelSettings>) => {
    onUpdateSyncState({
      models: syncState.models.map((m) =>
        m.id === id ? { ...m, settings: { ...(m.settings || {}), ...patch } } : m
      ),
    });
  };

  // --- Official Provider Vault Actions (server memory proxy) ---
  const handleVaultConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = vaultKeyInput.trim();
    if (!trimmed) {
      setVaultError('Paste an API key to verify and connect.');
      return;
    }
    setVaultConnecting(true);
    setVaultError(null);
    try {
      const res = await fetch('/api/byok/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(byokSessionId ? { Authorization: `Bearer ${byokSessionId}` } : {}),
        },
        body: JSON.stringify({ providerId: vaultProviderId, apiKey: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVaultError(data.error || 'Could not verify API key.');
        return;
      }

      const nextSessionId = typeof data.sessionId === 'string' ? data.sessionId : byokSessionId;
      const nextVault: ByokVaultState = {
        providers: Array.isArray(data.providers) ? data.providers : byokVault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      };

      onSessionUpdate(nextSessionId, nextVault);
      if (secretStore.unlocked && saveVaultKeyToStore) {
        const pLabel = (Array.isArray(data.providers) ? data.providers : byokVault.providers).find(
          (p: { id: string; name: string }) => p.id === vaultProviderId
        )?.name;
        try {
          await secretStore.onQuickSaveSecret({
            name: `${pLabel || vaultProviderId} Key`,
            kind: 'byok-official',
            providerId: vaultProviderId,
            value: trimmed,
          });
        } catch {
          onNotify(`Connected ${pLabel || vaultProviderId}, but could not save to Secret Store.`);
        }
      }
      setVaultKeyInput('');
      setShowVaultKey(false);
      setExpandedVaultProvider(vaultProviderId);

      const conn = nextVault.connections.find((c) => c.providerId === vaultProviderId);
      const pMeta = nextVault.providers.find((p) => p.id === vaultProviderId);
      const firstCompatible = conn?.models.find((m) =>
        isModelCompatibleWithRole(m, 'compose', {
          providerId: vaultProviderId,
          protocol: pMeta?.protocol,
        })
      );
      if (firstCompatible && (!byokVault.serverGeminiConfigured || activeAiModel.providerId === 'server-gemini')) {
        onSelectActiveAiModel({
          providerId: vaultProviderId,
          modelId: firstCompatible.id,
          label: `${pMeta?.name || vaultProviderId} · ${firstCompatible.name}`,
          inputModalities: firstCompatible.inputModalities,
          outputModalities: firstCompatible.outputModalities,
        });
      }

      onNotify(
        secretStore.unlocked && saveVaultKeyToStore
          ? `Connected ${pMeta?.name || vaultProviderId} (${conn?.modelCount ?? 0} model(s)) and encrypted key in Secret Store.`
          : `Connected ${pMeta?.name || vaultProviderId} (${conn?.modelCount ?? 0} model(s) loaded).`
      );
    } catch {
      setVaultError('Network error reaching server API route.');
    } finally {
      setVaultConnecting(false);
    }
  };

  const handleVaultRefresh = async (providerId?: ByokProviderId) => {
    if (!byokSessionId) return;
    setVaultRefreshing(providerId || 'all');
    setVaultError(null);
    try {
      const res = await fetch('/api/byok/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${byokSessionId}`,
        },
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setVaultError(data.error || 'Could not refresh models.');
        return;
      }
      onSessionUpdate(byokSessionId, {
        providers: Array.isArray(data.providers) ? data.providers : byokVault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      });
      const errValues = Object.values((data.errors || {}) as Record<string, string>);
      if (errValues.length > 0) setVaultError(errValues[0]);
      else onNotify(providerId ? 'Refreshed provider model list.' : 'Refreshed all connected providers.');
    } catch {
      setVaultError('Failed to refresh model list.');
    } finally {
      setVaultRefreshing(null);
    }
  };

  const handleVaultDisconnect = async (providerId?: ByokProviderId) => {
    if (!byokSessionId) return;
    setVaultError(null);
    try {
      const res = await fetch('/api/byok/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${byokSessionId}`,
        },
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setVaultError(data.error || 'Could not disconnect key.');
        return;
      }
      const nextVault: ByokVaultState = {
        providers: Array.isArray(data.providers) ? data.providers : byokVault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      };
      onSessionUpdate(nextVault.connections.length > 0 ? byokSessionId : null, nextVault);
      if (!providerId || activeAiModel.providerId === providerId) {
        const remaining = getAvailableModelSelections(nextVault);
        onSelectActiveAiModel(remaining[0] || SERVER_GEMINI_SELECTION);
      }
      if (expandedVaultProvider === providerId) setExpandedVaultProvider(null);
      onNotify(providerId ? `Disconnected ${providerId} key.` : 'Cleared all BYOK vault keys from session.');
    } catch {
      setVaultError('Failed to disconnect key.');
    }
  };

  const renderSettingsGrid = (
    protocol: SyncProtocol,
    values: LocalModelSettings,
    onChange: (patch: Partial<LocalModelSettings>) => void,
    wide = false
  ) => {
    if (protocol === 'acestep-api') {
      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-[#9AA6BA]">
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Inference Steps</span>
            <input
              type="number"
              min={1}
              max={120}
              value={values.inferenceSteps ?? DEFAULT_LOCAL_MUSIC_SETTINGS.inferenceSteps}
              onChange={(e) => onChange({ inferenceSteps: Math.max(1, Math.min(120, Number(e.target.value) || 8)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Guidance (CFG)</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={15}
              value={values.guidanceScale ?? DEFAULT_LOCAL_MUSIC_SETTINGS.guidanceScale}
              onChange={(e) => onChange({ guidanceScale: Math.max(1, Math.min(15, Number(e.target.value) || 1)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Flow Shift</span>
            <input
              type="number"
              step={0.1}
              min={0.5}
              max={8}
              value={values.shift ?? DEFAULT_LOCAL_MUSIC_SETTINGS.shift}
              onChange={(e) => onChange({ shift: Math.max(0.5, Math.min(8, Number(e.target.value) || 3)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Seed (-1 random)</span>
            <input
              type="number"
              value={values.seed ?? -1}
              onChange={(e) => onChange({ seed: Math.round(Number(e.target.value)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
        </div>
      );
    }

    return (
      <div className="space-y-3 text-xs text-[#9AA6BA]">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#C5CCD8]">Temperature</span>
              <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                {(values.temperature ?? DEFAULT_LOCAL_TEXT_SETTINGS.temperature).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={values.temperature ?? DEFAULT_LOCAL_TEXT_SETTINGS.temperature}
              onChange={(e) => onChange({ temperature: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>
          <label className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#C5CCD8]">Top P</span>
              <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                {(values.topP ?? DEFAULT_LOCAL_TEXT_SETTINGS.topP).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={values.topP ?? DEFAULT_LOCAL_TEXT_SETTINGS.topP}
              onChange={(e) => onChange({ topP: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>
        </div>

        <div
          className={`grid grid-cols-2 gap-3 ${
            protocol === 'ollama'
              ? wide
                ? 'sm:grid-cols-3 lg:grid-cols-5'
                : 'sm:grid-cols-3'
              : 'sm:grid-cols-2'
          }`}
        >
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Max Tokens</span>
            <input
              type="number"
              min={64}
              max={16384}
              step={64}
              value={values.maxTokens ?? DEFAULT_LOCAL_TEXT_SETTINGS.maxTokens}
              onChange={(e) => onChange({ maxTokens: Math.max(64, Math.min(16384, Number(e.target.value) || 1024)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="block font-medium text-[#C5CCD8]">Seed</span>
            <input
              type="number"
              value={values.seed ?? -1}
              onChange={(e) => onChange({ seed: Math.round(Number(e.target.value)) })}
              className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
            />
          </label>
          {protocol === 'ollama' && (
            <>
              <label className="space-y-1">
                <span className="block font-medium text-[#C5CCD8]">Top K</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={values.topK ?? DEFAULT_LOCAL_TEXT_SETTINGS.topK}
                  onChange={(e) => onChange({ topK: Math.max(0, Math.min(200, Number(e.target.value) || 40)) })}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium text-[#C5CCD8]">Repeat Pen.</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.8}
                  max={2}
                  value={values.repeatPenalty ?? DEFAULT_LOCAL_TEXT_SETTINGS.repeatPenalty}
                  onChange={(e) => onChange({ repeatPenalty: Math.max(0.8, Math.min(2, Number(e.target.value) || 1.1)) })}
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="block font-medium text-[#C5CCD8]">Context</span>
                <input
                  type="number"
                  min={512}
                  max={131072}
                  step={512}
                  value={values.contextWindow ?? DEFAULT_LOCAL_TEXT_SETTINGS.contextWindow}
                  onChange={(e) =>
                    onChange({ contextWindow: Math.max(512, Math.min(131072, Number(e.target.value) || 4096)) })
                  }
                  className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 tabular-nums"
                />
              </label>
            </>
          )}
        </div>

        <label className="block space-y-1">
          <span className="block font-medium text-[#C5CCD8]">System Prompt Override (optional)</span>
          <textarea
            rows={2}
            value={values.systemPromptOverride || ''}
            onChange={(e) => onChange({ systemPromptOverride: e.target.value })}
            placeholder="Leave blank to use the built-in songwriting and lyric-toolkit prompts."
            className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
          />
        </label>
      </div>
    );
  };

  const activeVaultValue = `${activeAiModel.providerId}::${activeAiModel.modelId}`;

  const CATEGORIES: Array<{ id: 'models' | 'secrets' | 'workspace' | 'audio' | 'accounts' | 'data' | 'help'; label: string; keywords: string }> = [
    { id: 'models', label: 'Models & Providers', keywords: 'models providers ollama byok api key vault gemini lm studio vllm ace-step role skills' },
    { id: 'secrets', label: 'Secret Store', keywords: 'secret store vault api key passphrase encrypt decrypt backup lock credentials' },
    { id: 'workspace', label: 'Workspace & Projects', keywords: 'workspace projects startup home list grid sort sidebar reduced motion animation tutorial' },
    { id: 'audio', label: 'Audio & Hardware', keywords: 'audio hardware bpm key midi linux pipewire alsa desktop stem' },
    { id: 'accounts', label: 'Connected Accounts', keywords: 'accounts google drive oauth cloud picker' },
    { id: 'data', label: 'Data & Backups', keywords: 'data backups restore settings preferences secret store storage indexeddb persist quota migration legacy export import bundle folder sync drive cloud trash' },
    { id: 'help', label: 'Help & Guide', keywords: 'help guide docs documentation tutorial walkthrough how to lookup faq shortcuts melisma lyrics voices voicemix stems electron launcher mobile capacitor termux mcp' },
  ];

  const q = settingsSearch.trim().toLowerCase();
  const visibleCategories = q
    ? CATEGORIES.filter((c) => c.label.toLowerCase().includes(q) || c.keywords.includes(q))
    : CATEGORIES;
  const effectiveSection =
    q && visibleCategories.length > 0 && !visibleCategories.some((c) => c.id === section)
      ? visibleCategories[0].id
      : section;

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#0B0D11] text-[#E6E9EF] overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* Clean Single-Row Sub-Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222938] bg-[#10141D] px-4 sm:px-6 py-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-sm font-semibold tracking-tight text-[#E6E9EF] whitespace-nowrap">
            Settings
          </h1>
          <div className="hidden lg:flex items-center gap-2 text-xs text-[#8B95A7] font-mono tabular-nums truncate">
            <span>{projectBpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span>{projectKey}</span>
            <span aria-hidden="true">·</span>
            <span>{syncState.models.length} roster models</span>
            <span aria-hidden="true">·</span>
            <span>{byokVault.connections.length} vault keys</span>
          </div>
        </div>

        {/* Live Settings Search */}
        <div className="relative flex-1 min-w-[180px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6F7C92]" />
          <input
            type="search"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            placeholder="Search settings (ollama, backup, midi, drive…)"
            aria-label="Search settings"
            className="min-h-[40px] w-full rounded-lg border border-[#252C3B] bg-[#0B0D11] pl-8 pr-8 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
          />
          {settingsSearch && (
            <button
              type="button"
              onClick={() => setSettingsSearch('')}
              aria-label="Clear settings search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8B95A7] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenStudioSync}
            className="inline-flex min-h-[38px] items-center gap-1.5 text-xs text-[#9AA6BA] hover:text-emerald-400 transition-colors whitespace-nowrap px-2"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Write
          </button>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#161C28] px-3 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Studio
          </button>
        </div>
      </div>

      {/* Category Tabs Bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#1E2534] bg-[#0D1016] px-4 sm:px-6 py-2 shrink-0">
        {visibleCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSection(cat.id)}
            className={`min-h-[38px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              effectiveSection === cat.id
                ? 'bg-[#1D2534] text-emerald-300'
                : 'text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {q && visibleCategories.length === 0 ? (
          <div className="mx-auto max-w-md px-6 py-16 text-center space-y-3">
            <p className="text-sm font-medium text-[#E6E9EF]">
              No settings match &ldquo;{settingsSearch.trim()}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSettingsSearch('')}
              className="min-h-[44px] rounded-lg border border-[#2C3546] bg-[#171D28] px-4 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
            >
              Clear search
            </button>
          </div>
        ) : effectiveSection === 'models' ? (
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-7 space-y-9">
            {/* Security Boundary Notice + Secret Store Quick Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-4 py-3 text-xs text-[#C5D6CF]">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  Keys are never stored in plain browser storage. Keep them encrypted across reloads inside your{' '}
                  <strong className="text-emerald-200">Secret Store</strong> (AES-256-GCM), or leave them in temporary session memory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('secrets')}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
              >
                <Lock className="h-3.5 w-3.5" />
                {secretStore.unlocked
                  ? `Secret Store (${secretStore.entries.length} saved)`
                  : secretStore.envelope
                    ? `Unlock Secret Store (${secretStore.envelope.entryCount})`
                    : 'Set Up Secret Store'}
              </button>
            </div>

            {/* Row 1: Local Setup & BYOK Custom Base URL Providers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
              {/* Local Setup */}
              <form
                onSubmit={handleAddLocalModel}
                className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-5"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-[#E6E9EF]">Local Setup</h2>
                  </div>
                  <p className="text-xs text-[#8B95A7]">
                    Ollama, LM Studio, vLLM, llama.cpp, or ACE-Step API running on your machine.
                  </p>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#C5CCD8]">Runtime Protocol</span>
                    <select
                      value={localProtocol}
                      onChange={(e) => {
                        const next = e.target.value as Exclude<SyncProtocol, 'byok-proxy'>;
                        setLocalProtocol(next);
                        setLocalEndpoint(LOCAL_PROTOCOL_DEFAULTS[next]);
                        setLocalDiscovered([]);
                        setLocalScanError(null);
                        if (next === 'acestep-api') {
                          setLocalCaps(['music']);
                          setLocalSettings({ ...DEFAULT_LOCAL_MUSIC_SETTINGS });
                        } else {
                          setLocalCaps(['lyrics', 'style']);
                          setLocalSettings({ ...DEFAULT_LOCAL_TEXT_SETTINGS });
                        }
                      }}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                    >
                      <option value="ollama">Ollama (localhost:11434)</option>
                      <option value="openai-compat">OpenAI-Compatible (LM Studio, vLLM, llama.cpp)</option>
                      <option value="acestep-api">ACE-Step Music API (localhost:8001)</option>
                    </select>
                  </label>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#C5CCD8]">Server URL</span>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={localEndpoint}
                        onChange={(e) => setLocalEndpoint(e.target.value)}
                        placeholder={LOCAL_PROTOCOL_DEFAULTS[localProtocol]}
                        className="flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={localScanning}
                        onClick={handleScanLocal}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#2C3546] bg-[#18202E] px-3.5 py-2 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${localScanning ? 'animate-spin' : ''}`} />
                        Scan
                      </button>
                    </div>
                  </div>

                  {localScanError && (
                    <p className="text-xs text-amber-300 leading-relaxed">{localScanError}</p>
                  )}

                  {localDiscovered.length > 0 && (() => {
                    const localProto = localProtocol === 'acestep-api' ? 'acestep' : localProtocol;
                    const localSummary = summarizeAvailableModalities(localDiscovered, () => ({
                      protocol: localProto,
                    }));
                    const filteredLocalDiscovered = localDiscovered.filter((d) =>
                      matchesModelFilter(
                        d,
                        {
                          query: localFilterQuery,
                          modality: localFilterModality,
                          direction: localFilterDirection,
                        },
                        { protocol: localProto }
                      )
                    );
                    const effectiveLocalValue = filteredLocalDiscovered.some((d) => d.id === localModelId)
                      ? localModelId
                      : filteredLocalDiscovered[0]?.id || '';
                    const activeLocal =
                      filteredLocalDiscovered.find((d) => d.id === effectiveLocalValue) ||
                      filteredLocalDiscovered[0];

                    return (
                      <div className="space-y-2 rounded-lg border border-[#222938] bg-[#0E121B] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-emerald-300">
                            Installed Models ({localDiscovered.length})
                          </span>
                        </div>
                        {localDiscovered.length > 5 && (
                          <ModelFilterBar
                            compact
                            query={localFilterQuery}
                            onQueryChange={setLocalFilterQuery}
                            modality={localFilterModality}
                            onModalityChange={setLocalFilterModality}
                            direction={localFilterDirection}
                            onDirectionChange={setLocalFilterDirection}
                            totalCount={localDiscovered.length}
                            filteredCount={filteredLocalDiscovered.length}
                            summary={localSummary}
                            placeholder="Filter discovered local models…"
                            ariaLabel="Filter installed local models"
                            onReset={() => {
                              setLocalFilterQuery('');
                              setLocalFilterModality('all');
                              setLocalFilterDirection('any');
                            }}
                          />
                        )}
                        <select
                          aria-label="Installed local models"
                          value={effectiveLocalValue}
                          disabled={filteredLocalDiscovered.length === 0}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setLocalModelId(nextId);
                            const match = filteredLocalDiscovered.find((d) => d.id === nextId);
                            if (match) {
                              setLocalDisplayName(match.name);
                              const roles = getCompatibleRoles(match, { protocol: localProto });
                              if (roles.length > 0) {
                                setLocalCaps((prev) => {
                                  const valid = prev.filter((c) => roles.includes(c));
                                  return valid.length > 0
                                    ? valid
                                    : roles.includes('music')
                                      ? ['music']
                                      : ['lyrics', 'style'];
                                });
                              }
                            }
                          }}
                          className="w-full rounded-md border border-emerald-500/40 bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] outline-none disabled:opacity-50"
                        >
                          {filteredLocalDiscovered.length === 0 ? (
                            <option value="">No installed models match filters</option>
                          ) : (
                            filteredLocalDiscovered.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ·{' '}
                                {formatModalityIoText(d.inputModalities, d.outputModalities, d.id, {
                                  protocol: localProto,
                                })}
                              </option>
                            ))
                          )}
                        </select>
                        {activeLocal && (
                          <div className="font-mono text-[10px] text-[#8B95A7] tabular-nums">
                            {formatModalityIoVerbose(
                              activeLocal.inputModalities,
                              activeLocal.outputModalities,
                              activeLocal.id,
                              { protocol: localProto }
                            )}
                            {activeLocal.contextLength
                              ? ` · ${Math.round(activeLocal.contextLength / 1000)}k ctx`
                              : ''}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5 text-xs">
                      <span className="font-medium text-[#C5CCD8]">Model ID</span>
                      <input
                        type="text"
                        value={localModelId}
                        onChange={(e) => setLocalModelId(e.target.value)}
                        placeholder={localProtocol === 'acestep-api' ? 'acestep-v15-xl-turbo' : 'llama3.2:latest'}
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      />
                    </label>
                    <label className="space-y-1.5 text-xs">
                      <span className="font-medium text-[#C5CCD8]">Display Name (optional)</span>
                      <input
                        type="text"
                        value={localDisplayName}
                        onChange={(e) => setLocalDisplayName(e.target.value)}
                        placeholder="Friendly label"
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#C5CCD8]">Capabilities</span>
                    {(() => {
                      const localProto = localProtocol === 'acestep-api' ? 'acestep' : localProtocol;
                      const matchedLocal = localDiscovered.find((d) => d.id === localModelId.trim());
                      const draftMod = resolveModelModalities(
                        matchedLocal?.inputModalities,
                        matchedLocal?.outputModalities,
                        localModelId.trim(),
                        { protocol: localProto }
                      );
                      const allowedCaps = getCompatibleRoles(
                        {
                          id: localModelId.trim(),
                          inputModalities: draftMod.inputModalities,
                          outputModalities: draftMod.outputModalities,
                        },
                        { protocol: localProto }
                      );
                      if (allowedCaps.length === 0) {
                        return (
                          <p className="text-[11px] text-[#7F8B9F]">
                            This model only outputs {formatModalityList(draftMod.outputModalities)} and cannot be assigned to Lyrics, Style, or Music.
                          </p>
                        );
                      }
                      return (
                        <div className="flex flex-wrap gap-2">
                          {allowedCaps.map((cap) => {
                            const active = localCaps.includes(cap);
                            return (
                              <button
                                key={cap}
                                type="button"
                                onClick={() =>
                                  setLocalCaps((prev) =>
                                    prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
                                  )
                                }
                                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                  active
                                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                                    : 'border-[#2C3546] bg-[#0B0D11] text-[#8B95A7] hover:text-[#E6E9EF]'
                                }`}
                              >
                                {CAP_LABELS[cap]}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="border-t border-[#222938] pt-5 space-y-3">
                  <h3 className="text-xs font-semibold text-[#E6E9EF]">
                    {localProtocol === 'acestep-api' ? 'Audio Synthesis Settings' : 'Inference Parameters'}
                  </h3>
                  {renderSettingsGrid(localProtocol, localSettings, (patch) =>
                    setLocalSettings((prev) => ({ ...prev, ...patch }))
                  )}
                </div>

                {localFormError && <p className="text-xs text-rose-300">{localFormError}</p>}

                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Local Model
                </button>
              </form>

              {/* BYOK Base URL + API Key Providers */}
              <div className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-[#E6E9EF]">BYOK Endpoint Providers</h2>
                  </div>
                  <p className="text-xs text-[#8B95A7]">
                    Add any provider Base URL and API key to generate its available model dropdown.
                  </p>
                </div>

                <form onSubmit={handleAddByokProvider} className="space-y-3">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#C5CCD8]">Base URL</span>
                    <input
                      type="url"
                      value={byokBaseUrl}
                      onChange={(e) => setByokBaseUrl(e.target.value)}
                      placeholder="https://api.openai.com/v1 or https://openrouter.ai/api/v1"
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#C5CCD8]">API Key (session memory only)</span>
                    <input
                      type="password"
                      autoComplete="off"
                      value={byokApiKey}
                      onChange={(e) => setByokApiKey(e.target.value)}
                      placeholder="Paste provider API key…"
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5 text-xs">
                      <span className="font-medium text-[#C5CCD8]">Protocol</span>
                      <select
                        value={byokProtocol}
                        onChange={(e) => setByokProtocol(e.target.value as 'openai-compat' | 'acestep-api')}
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      >
                        <option value="openai-compat">OpenAI-Compatible</option>
                        <option value="acestep-api">ACE-Step Music API</option>
                      </select>
                    </label>
                    <label className="space-y-1.5 text-xs">
                      <span className="font-medium text-[#C5CCD8]">Provider Label (optional)</span>
                      <input
                        type="text"
                        value={byokLabelInput}
                        onChange={(e) => setByokLabelInput(e.target.value)}
                        placeholder="Auto-detected from URL"
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                      />
                    </label>
                  </div>

                  {secretStore.unlocked && (
                    <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveCustomKeyToStore}
                        onChange={(e) => setSaveCustomKeyToStore(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      Save encrypted to Secret Store
                    </label>
                  )}

                  {byokError && <p className="text-xs text-rose-300 leading-relaxed">{byokError}</p>}

                  <button
                    type="submit"
                    disabled={byokFetching}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
                  >
                    {byokFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                    {byokFetching ? 'Fetching Models…' : 'Connect & Fetch Models'}
                  </button>
                </form>

                <div className="border-t border-[#222938] pt-5 space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <h3 className="font-semibold text-[#E6E9EF]">Provider Model Dropdowns</h3>
                    <span className="font-mono text-[#8B95A7] tabular-nums">{byokProviderGroups.length} available</span>
                  </div>

                  {byokProviderGroups.length === 0 ? (
                    <p className="text-xs text-[#8B95A7] leading-relaxed">
                      Connect a Base URL above or add an official provider key below to populate selectable model dropdowns.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#222938]">
                      {byokProviderGroups.map((group) => {
                        const cp = group.customProvider;
                        const missingKey = cp ? !(runtimeTokens[providerTokenKey(cp.id)] || '').trim() : false;
                        const groupProto =
                          group.customProvider?.protocol === 'acestep-api'
                            ? 'acestep'
                            : group.customProvider?.protocol;
                        const gFilter = providerGroupFilters[group.key] || {
                          query: '',
                          modality: 'all' as ModelModalityFilter,
                          direction: 'any' as ModelModalityDirection,
                        };
                        const setGroupFilter = (
                          patch: Partial<{
                            query: string;
                            modality: ModelModalityFilter;
                            direction: ModelModalityDirection;
                          }>
                        ) =>
                          setProviderGroupFilters((prev) => ({
                            ...prev,
                            [group.key]: {
                              ...(prev[group.key] || { query: '', modality: 'all', direction: 'any' }),
                              ...patch,
                            },
                          }));
                        const groupSummary = summarizeAvailableModalities(group.models, () => ({
                          providerId: group.vaultProviderId,
                          protocol: groupProto,
                        }));
                        const filteredGroupModels = group.models.filter((m) =>
                          matchesModelFilter(m, gFilter, {
                            providerId: group.vaultProviderId,
                            protocol: groupProto,
                          })
                        );
                        const rawSelected = providerSelectedModel[group.key];
                        const selectedModel = filteredGroupModels.some((m) => m.id === rawSelected)
                          ? rawSelected
                          : filteredGroupModels[0]?.id || '';
                        const selectedCaps = providerSelectedCaps[group.key] || group.defaultCaps;

                        return (
                          <div key={group.key} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#E6E9EF] truncate">{group.label}</div>
                                <div className="flex items-center gap-1.5 text-[11px] text-[#8B95A7] truncate font-mono tabular-nums">
                                  <span className="truncate">{group.subtitle}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="shrink-0">{group.models.length} models</span>
                                </div>
                              </div>
                              {cp && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    title="Refresh model list"
                                    onClick={() => handleRefreshCustomProvider(cp)}
                                    disabled={refreshingProviderId === cp.id}
                                    className="rounded p-1.5 text-[#8B95A7] hover:bg-[#1B2230] hover:text-white"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${refreshingProviderId === cp.id ? 'animate-spin' : ''}`} />
                                  </button>
                                  <button
                                    type="button"
                                    title="Remove provider"
                                    onClick={() => handleRemoveCustomProvider(cp.id)}
                                    className="rounded p-1.5 text-[#8B95A7] hover:bg-rose-500/15 hover:text-rose-300"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {cp && missingKey && (
                              <input
                                type="password"
                                autoComplete="off"
                                value={runtimeTokens[providerTokenKey(cp.id)] || ''}
                                onChange={(e) => onSetRuntimeToken(providerTokenKey(cp.id), e.target.value)}
                                placeholder="Re-enter session API key (not saved)"
                                className="w-full rounded-md border border-amber-500/40 bg-[#0B0D11] px-2.5 py-1.5 text-xs text-[#E6E9EF] outline-none"
                              />
                            )}

                            {group.models.length > 5 && (
                              <ModelFilterBar
                                compact
                                query={gFilter.query}
                                onQueryChange={(q) => setGroupFilter({ query: q })}
                                modality={gFilter.modality}
                                onModalityChange={(mod) => setGroupFilter({ modality: mod })}
                                direction={gFilter.direction}
                                onDirectionChange={(dir) => setGroupFilter({ direction: dir })}
                                totalCount={group.models.length}
                                filteredCount={filteredGroupModels.length}
                                summary={groupSummary}
                                placeholder={`Filter ${group.label} models or formats…`}
                                ariaLabel={`Filter ${group.label} models`}
                                onReset={() =>
                                  setGroupFilter({ query: '', modality: 'all', direction: 'any' })
                                }
                              />
                            )}

                            <div className="flex gap-2">
                              <select
                                value={selectedModel}
                                disabled={filteredGroupModels.length === 0}
                                onChange={(e) =>
                                  setProviderSelectedModel((prev) => ({ ...prev, [group.key]: e.target.value }))
                                }
                                aria-label={`Select model from ${group.label}`}
                                className="min-w-0 flex-1 rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-1.5 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500 disabled:opacity-50"
                              >
                                {filteredGroupModels.length === 0 ? (
                                  <option value="">No models match filters</option>
                                ) : (
                                  filteredGroupModels.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} ·{' '}
                                      {formatModalityIoText(m.inputModalities, m.outputModalities, m.id, {
                                        providerId: group.vaultProviderId,
                                        protocol: groupProto,
                                      })}
                                    </option>
                                  ))
                                )}
                              </select>
                              <button
                                type="button"
                                disabled={filteredGroupModels.length === 0}
                                onClick={() => handleAddModelFromProviderGroup(group, selectedModel)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#1C2636] border border-[#2C3546] px-3 py-1.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/60 hover:text-white disabled:opacity-45 whitespace-nowrap shrink-0"
                              >
                                <Plus className="h-3.5 w-3.5 text-emerald-400" />
                                Add
                              </button>
                            </div>

                            {(() => {
                              const currentModelObj =
                                filteredGroupModels.find((m) => m.id === selectedModel) ||
                                filteredGroupModels[0];
                              if (!currentModelObj) return null;
                              const resolvedMod = resolveModelModalities(
                                currentModelObj.inputModalities,
                                currentModelObj.outputModalities,
                                currentModelObj.id,
                                {
                                  providerId: group.vaultProviderId,
                                  protocol: groupProto,
                                }
                              );
                              const allowedGroupCaps = getCompatibleRoles(
                                {
                                  id: currentModelObj.id,
                                  inputModalities: resolvedMod.inputModalities,
                                  outputModalities: resolvedMod.outputModalities,
                                },
                                {
                                  providerId: group.vaultProviderId,
                                  protocol: groupProto,
                                }
                              );
                              return (
                                <>
                                  <div className="font-mono text-[10px] text-[#8B95A7] tabular-nums truncate">
                                    {formatModalityIoVerbose(
                                      resolvedMod.inputModalities,
                                      resolvedMod.outputModalities,
                                      currentModelObj.id,
                                      {
                                        providerId: group.vaultProviderId,
                                        protocol: groupProto,
                                      }
                                    )}
                                    {currentModelObj.contextLength
                                      ? ` · ${Math.round(currentModelObj.contextLength / 1000)}k ctx`
                                      : ''}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {allowedGroupCaps.length === 0 ? (
                                      <span className="text-[11px] text-[#7F8B9F]">
                                        No compatible studio roles ({formatModalityList(resolvedMod.outputModalities)} out only)
                                      </span>
                                    ) : (
                                      allowedGroupCaps.map((cap) => {
                                        const active = selectedCaps.includes(cap);
                                        return (
                                          <button
                                            key={cap}
                                            type="button"
                                            onClick={() =>
                                              setProviderSelectedCaps((prev) => {
                                                const current = prev[group.key] || group.defaultCaps;
                                                const next = current.includes(cap)
                                                  ? current.filter((c) => c !== cap)
                                                  : [...current, cap];
                                                return { ...prev, [group.key]: next };
                                              })
                                            }
                                            className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                              active
                                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                                : 'border-[#252C3B] bg-[#0B0D11] text-[#7F8B9F] hover:text-[#D5DAE3]'
                                            }`}
                                          >
                                            {CAP_LABELS[cap]}
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Connected Model Roster & Role Assignments */}
            <section className="rounded-xl border border-[#252C3B] bg-[#121620] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222938] px-6 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#E6E9EF]">Connected Model Roster &amp; Active Roles</h2>
                  <p className="text-xs text-[#8B95A7]">
                    Assign which models power Studio Sync lyrics, lyric toolkit tools, style prompts, music generation, and timeline Compose.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#8B95A7] tabular-nums">
                  {syncState.models.length} model(s)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 border-b border-[#222938] bg-[#0F131C] px-6 py-4">
                {(
                  [
                    { label: 'Active Lyrics & Toolkit', key: 'activeLyricsModelId', list: lyricsModels, canAuto: true },
                    { label: 'Active Style Prompt Writer', key: 'activeStyleModelId', list: styleModels, canAuto: true },
                    { label: 'Active Music Generator', key: 'activeMusicModelId', list: musicModels, canAuto: true },
                  ] as const
                ).map(({ label, key, list, canAuto }) => {
                  const allowAuto =
                    canAuto && (key === 'activeMusicModelId' ? true : allVaultSelections.length > 0);
                  const currentVal =
                    syncState[key] === '__auto__' && allowAuto
                      ? '__auto__'
                      : list.some((m) => m.id === syncState[key])
                        ? syncState[key] || ''
                        : list[0]?.id || (allowAuto ? '__auto__' : '');
                  return (
                    <label key={key} className="space-y-1.5 text-xs">
                      <span className="block font-medium text-[#C5CCD8]">{label}</span>
                      <select
                        aria-label={label}
                        value={currentVal}
                        disabled={list.length === 0 && !allowAuto}
                        onChange={(e) => onUpdateSyncState({ [key]: e.target.value || null })}
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none disabled:opacity-45"
                      >
                        {list.length === 0 && !allowAuto ? (
                          <option value="">No model assigned</option>
                        ) : (
                          <>
                            {allowAuto && (
                              <option value="__auto__">Auto-Route by Capability</option>
                            )}
                            {list.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ·{' '}
                                {formatModalityIoText(m.inputModalities, m.outputModalities, m.modelId, {
                                  providerId: m.byokProviderId,
                                  protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                                })}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                      {key === 'activeMusicModelId' &&
                        currentVal === '__auto__' &&
                        list.length === 0 && (
                          <span className="block text-[10px] text-[#7F8B9F]">
                            Add a local or custom ACE-Step model below to route audio generation.
                          </span>
                        )}
                    </label>
                  );
                })}

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#C5CCD8]">Compose &amp; Clip Editor AI</span>
                    {allVaultSelections.length > 6 && (
                      <div className="flex items-center gap-1">
                        {(['all', 'text', 'image', 'audio'] as const).map((mod) => (
                          <button
                            key={mod}
                            type="button"
                            onClick={() => setComposeRoleModality(mod)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                              composeRoleModality === mod
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'text-[#7F8B9F] hover:text-[#E6E9EF]'
                            }`}
                          >
                            {mod === 'all' ? 'All' : mod.charAt(0).toUpperCase() + mod.slice(1)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {allVaultSelections.length > 6 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6F7C92]" />
                      <input
                        type="text"
                        value={composeRoleQuery}
                        onChange={(e) => setComposeRoleQuery(e.target.value)}
                        placeholder={`Filter ${allVaultSelections.length} models…`}
                        aria-label="Filter Compose and Clip Editor AI models"
                        className="w-full rounded-md border border-[#252E3E] bg-[#0B0D11] py-1 pl-6 pr-6 text-[11px] text-[#E6E9EF] outline-none focus:border-emerald-500/50"
                      />
                      {composeRoleQuery && (
                        <button
                          type="button"
                          onClick={() => setComposeRoleQuery('')}
                          aria-label="Clear Compose AI model filter"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#7F8B9F] hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                  {(() => {
                    const autoMatches =
                      allVaultSelections.length > 0 &&
                      matchesModelFilter(
                        {
                          id: AUTO_ROUTER_SELECTION.modelId,
                          name: `${AUTO_ROUTER_SELECTION.label} capability auto failover`,
                          providerName: 'Capability Router',
                          inputModalities: AUTO_ROUTER_SELECTION.inputModalities,
                          outputModalities: AUTO_ROUTER_SELECTION.outputModalities,
                        },
                        { query: composeRoleQuery, modality: composeRoleModality },
                        { providerId: 'auto' }
                      );
                    const serverMatches =
                      byokVault.serverGeminiConfigured &&
                      matchesModelFilter(
                        {
                          id: SERVER_GEMINI_SELECTION.modelId,
                          name: SERVER_GEMINI_SELECTION.label,
                          providerName: 'Built-in Server',
                          inputModalities: SERVER_GEMINI_SELECTION.inputModalities,
                          outputModalities: SERVER_GEMINI_SELECTION.outputModalities,
                        },
                        { query: composeRoleQuery, modality: composeRoleModality },
                        { providerId: 'gemini' }
                      );
                    const filteredConnections = byokVault.connections
                      .map((conn) => {
                        const meta = byokVault.providers.find((p) => p.id === conn.providerId);
                        const models = conn.models.filter(
                          (m) =>
                            isModelCompatibleWithRole(m, 'compose', {
                              providerId: conn.providerId,
                              protocol: meta?.protocol,
                            }) &&
                            matchesModelFilter(
                              {
                                ...m,
                                providerName: meta?.name || conn.providerId,
                              },
                              { query: composeRoleQuery, modality: composeRoleModality },
                              { providerId: conn.providerId, protocol: meta?.protocol }
                            )
                        );
                        return { conn, meta, models };
                      })
                      .filter((g) => g.models.length > 0);
                    const totalMatches =
                      (autoMatches ? 1 : 0) +
                      (serverMatches ? 1 : 0) +
                      filteredConnections.reduce((acc, g) => acc + g.models.length, 0);
                    const filteredHasActive =
                      (autoMatches &&
                        activeVaultValue ===
                          `${AUTO_ROUTER_SELECTION.providerId}::${AUTO_ROUTER_SELECTION.modelId}`) ||
                      (serverMatches &&
                        activeVaultValue ===
                          `${SERVER_GEMINI_SELECTION.providerId}::${SERVER_GEMINI_SELECTION.modelId}`) ||
                      filteredConnections.some((g) =>
                        g.models.some((m) => `${g.conn.providerId}::${m.id}` === activeVaultValue)
                      );

                    return (
                      <select
                        aria-label="Compose & Clip Editor AI"
                        value={
                          allVaultSelections.length === 0 || totalMatches === 0
                            ? ''
                            : filteredHasActive
                              ? activeVaultValue
                              : ''
                        }
                        disabled={allVaultSelections.length === 0 || totalMatches === 0}
                        onChange={(e) => {
                          const found = allVaultSelections.find(
                            (s) => `${s.providerId}::${s.modelId}` === e.target.value
                          );
                          if (found) onSelectActiveAiModel(found);
                        }}
                        className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none disabled:opacity-45"
                      >
                        {allVaultSelections.length === 0 ? (
                          <option value="">Add vault key below</option>
                        ) : totalMatches === 0 ? (
                          <option value="">No models match filters</option>
                        ) : (
                          <>
                            {!filteredHasActive && (
                              <option value="" disabled>
                                {totalMatches} matching model{totalMatches === 1 ? '' : 's'} — select to switch…
                              </option>
                            )}
                            {autoMatches && (
                              <optgroup label="Capability Router">
                                <option value={`${AUTO_ROUTER_SELECTION.providerId}::${AUTO_ROUTER_SELECTION.modelId}`}>
                                  {AUTO_ROUTER_SELECTION.label} · Auto Failover & Task Routing
                                </option>
                              </optgroup>
                            )}
                            {serverMatches && (
                              <optgroup label="Built-in Server">
                                <option value={`${SERVER_GEMINI_SELECTION.providerId}::${SERVER_GEMINI_SELECTION.modelId}`}>
                                  {SERVER_GEMINI_SELECTION.label} ·{' '}
                                  {formatModalityIoText(
                                    SERVER_GEMINI_SELECTION.inputModalities,
                                    SERVER_GEMINI_SELECTION.outputModalities,
                                    SERVER_GEMINI_SELECTION.modelId
                                  )}
                                </option>
                              </optgroup>
                            )}
                            {filteredConnections.map(({ conn, meta, models }) => (
                              <optgroup key={conn.providerId} label={`${meta?.name || conn.providerId} (${models.length})`}>
                                {models.map((m) => (
                                  <option key={`${conn.providerId}::${m.id}`} value={`${conn.providerId}::${m.id}`}>
                                    {m.name !== m.id ? `${m.name} (${m.id})` : m.id} ·{' '}
                                    {formatModalityIoText(m.inputModalities, m.outputModalities, m.id, {
                                      providerId: conn.providerId,
                                      protocol: meta?.protocol,
                                    })}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </>
                        )}
                      </select>
                    );
                  })()}
                </div>
              </div>

              {syncState.models.length > 0 && (
                <div className="border-b border-[#222938] bg-[#0D1119] px-6 py-3.5">
                  <ModelFilterBar
                    compact
                    query={rosterSearch}
                    onQueryChange={setRosterSearch}
                    modality={rosterModality}
                    onModalityChange={setRosterModality}
                    direction={rosterDirection}
                    onDirectionChange={setRosterDirection}
                    totalCount={syncState.models.length}
                    filteredCount={filteredRosterModels.length}
                    summary={rosterSummary}
                    placeholder="Filter roster by name, model ID, endpoint, or format (e.g. out:audio)…"
                    ariaLabel="Filter connected model roster"
                    hasActiveFilters={rosterFiltersActive}
                    onReset={resetRosterFilters}
                    extraFilters={
                      <div className="flex flex-wrap items-center gap-1.5 border-l border-[#252C3B] pl-2">
                        <select
                          aria-label="Filter roster by source"
                          value={rosterSource}
                          onChange={(e) =>
                            setRosterSource(e.target.value as 'all' | 'local' | 'byok' | 'server-gemini')
                          }
                          className="min-h-[30px] rounded-md border border-[#252C3B] bg-[#0B0D11] px-2 text-[11px] text-[#C5CCD8] outline-none focus:border-emerald-500/60"
                        >
                          <option value="all">All Sources</option>
                          <option value="local">Local</option>
                          <option value="byok">BYOK</option>
                          <option value="server-gemini">Server Gemini</option>
                        </select>
                        <select
                          aria-label="Filter roster by capability"
                          value={rosterCapability}
                          onChange={(e) =>
                            setRosterCapability(e.target.value as 'all' | SyncCapability)
                          }
                          className="min-h-[30px] rounded-md border border-[#252C3B] bg-[#0B0D11] px-2 text-[11px] text-[#C5CCD8] outline-none focus:border-emerald-500/60"
                        >
                          <option value="all">All Roles</option>
                          <option value="lyrics">Lyrics</option>
                          <option value="style">Style</option>
                          <option value="music">Music</option>
                        </select>
                      </div>
                    }
                  />
                </div>
              )}

              {syncState.models.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-[#8B95A7]">
                  No roster models added yet. Add a local model or connect a BYOK provider above.
                </div>
              ) : filteredRosterModels.length === 0 ? (
                <div className="px-6 py-10 text-center space-y-2.5 text-xs text-[#8B95A7]">
                  <p>No connected roster models match the current filters.</p>
                  <button
                    type="button"
                    onClick={resetRosterFilters}
                    className="min-h-[36px] rounded-md border border-[#2C3546] bg-[#161E2B] px-3.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#222938] text-[#8B95A7]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Model</th>
                        <th className="px-4 py-3 font-medium">Source</th>
                        <th className="px-4 py-3 font-medium">Capabilities</th>
                        <th className="px-4 py-3 font-medium text-right">Settings</th>
                        <th className="px-6 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222938]">
                      {filteredRosterModels.map((m) => {
                        const canTune = m.protocol !== 'byok-proxy';
                        const showTune = editingSettingsId === m.id;
                        const tokenActive = Boolean(resolveRuntimeToken(m));
                        const summary =
                          m.protocol === 'acestep-api'
                            ? `${m.settings?.inferenceSteps ?? DEFAULT_LOCAL_MUSIC_SETTINGS.inferenceSteps} steps · CFG ${(m.settings?.guidanceScale ?? DEFAULT_LOCAL_MUSIC_SETTINGS.guidanceScale).toFixed(1)}`
                            : canTune
                              ? `Temp ${(m.settings?.temperature ?? DEFAULT_LOCAL_TEXT_SETTINGS.temperature).toFixed(2)} · Top P ${(m.settings?.topP ?? DEFAULT_LOCAL_TEXT_SETTINGS.topP).toFixed(2)}`
                              : 'Managed by server';

                        return (
                          <React.Fragment key={m.id}>
                            <tr className="hover:bg-[#161B27] transition-colors">
                              <td className="px-6 py-3.5 align-middle">
                                <div className="font-medium text-[#E6E9EF]">{m.name}</div>
                                <div className="font-mono text-[11px] text-[#7F8B9F]">
                                  {m.modelId} ·{' '}
                                  <span className="text-[#9AA6BA]">
                                    {formatModalityIoVerbose(
                                      m.inputModalities,
                                      m.outputModalities,
                                      m.modelId,
                                      {
                                        providerId: m.byokProviderId,
                                        protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                                      }
                                    )}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-middle text-[#9AA6BA]">
                                <div>{m.source === 'server-gemini' ? 'Server Gemini' : m.source === 'local' ? 'Local' : 'BYOK'}</div>
                                {m.endpointUrl && (
                                  <div className="font-mono text-[10px] text-[#6E7A8F] truncate max-w-[220px]">
                                    {m.endpointUrl}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-middle">
                                <div className="flex items-center gap-1.5">
                                  {(() => {
                                    const allowedCaps = getCompatibleRoles(m, {
                                      providerId: m.byokProviderId,
                                      protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                                    });
                                    if (allowedCaps.length === 0) {
                                      const mod = resolveModelModalities(
                                        m.inputModalities,
                                        m.outputModalities,
                                        m.modelId,
                                        {
                                          providerId: m.byokProviderId,
                                          protocol: m.protocol === 'acestep-api' ? 'acestep' : m.protocol,
                                        }
                                      );
                                      return (
                                        <span className="text-[11px] text-[#6E7A8F]">
                                          {formatModalityList(mod.outputModalities)} out only
                                        </span>
                                      );
                                    }
                                    return allowedCaps.map((cap) => {
                                      const active = m.capabilities.includes(cap);
                                      return (
                                        <button
                                          key={cap}
                                          type="button"
                                          onClick={() => handleToggleModelCap(m.id, cap)}
                                          className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                            active
                                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                              : 'border-[#252C3B] bg-[#0B0D11] text-[#6E7A8F] hover:text-[#C5CCD8]'
                                          }`}
                                        >
                                          {CAP_LABELS[cap]}
                                        </button>
                                      );
                                    });
                                  })()}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-middle text-right font-mono text-[11px] text-[#9AA6BA] tabular-nums whitespace-nowrap">
                                {summary}
                              </td>
                              <td className="px-6 py-3.5 align-middle text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {canTune && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingSettingsId(showTune ? null : m.id)}
                                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                        showTune
                                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                                          : 'border-[#2C3546] bg-[#161C28] text-[#C5CCD8] hover:text-white'
                                      }`}
                                    >
                                      <SlidersHorizontal className="h-3 w-3" />
                                      Tune
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveModel(m.id)}
                                    title={`Remove ${m.name}`}
                                    aria-label={`Remove ${m.name}`}
                                    className="rounded-md p-1.5 text-[#8B95A7] hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {showTune && canTune && (
                              <tr className="bg-[#0F131C]">
                                <td colSpan={5} className="px-6 py-5 space-y-4">
                                  {renderSettingsGrid(
                                    m.protocol,
                                    m.settings || {},
                                    (patch) => handlePatchModelSettings(m.id, patch),
                                    true
                                  )}
                                  {m.requiresToken && !tokenActive && !m.customProviderId && (
                                    <label className="block max-w-md space-y-1 text-xs">
                                      <span className="font-medium text-amber-300">Re-enter session API key (not saved)</span>
                                      <input
                                        type="password"
                                        autoComplete="off"
                                        value={runtimeTokens[m.id] || ''}
                                        onChange={(e) => onSetRuntimeToken(m.id, e.target.value)}
                                        placeholder="Paste token for this session…"
                                        className="w-full rounded-md border border-amber-500/40 bg-[#0B0D11] px-3 py-1.5 text-xs text-[#E6E9EF] outline-none"
                                      />
                                    </label>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Row 2.5: Role Skills Viewer & Editor */}
            <RoleSkillsPanel
              syncState={syncState}
              activeAiModel={activeAiModel}
              onUpdateRoleSkills={(roleSkills) => onUpdateSyncState({ roleSkills })}
              onNotify={onNotify}
            />

            {/* Row 3: Official Server-Memory BYOK Provider Vault */}
            <section className="rounded-xl border border-[#252C3B] bg-[#121620] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[#E6E9EF]">Official Provider Key Vault</h2>
                  <p className="text-xs text-[#8B95A7]">
                    {byokVault.providers.length} official providers verified server-side in session memory with strict HTTPS allowlisting.
                  </p>
                </div>
                {byokVault.connections.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleVaultRefresh()}
                      disabled={vaultRefreshing !== null}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2C3546] bg-[#161C27] px-2.5 py-1.5 text-xs text-[#C5CCD8] hover:text-white disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${vaultRefreshing === 'all' ? 'animate-spin' : ''}`} />
                      Refresh All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVaultDisconnect()}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear All
                    </button>
                  </div>
                )}
              </div>

              <form onSubmit={handleVaultConnect} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <label className="md:col-span-3 space-y-1.5 text-xs">
                  <span className="font-medium text-[#C5CCD8]">Provider</span>
                  <select
                    value={vaultProviderId}
                    onChange={(e) => {
                      setVaultProviderId(e.target.value as ByokProviderId);
                      setVaultError(null);
                    }}
                    className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  >
                    {byokVault.providers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>

                <label className="md:col-span-7 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#C5CCD8]">API Key</span>
                    {selectedVaultMeta && (
                      <a
                        href={selectedVaultMeta.docsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
                      >
                        Get {selectedVaultMeta.name} key
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showVaultKey ? 'text' : 'password'}
                      value={vaultKeyInput}
                      onChange={(e) => setVaultKeyInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={`Paste ${selectedVaultMeta?.name || ''} API key (${selectedVaultMeta?.keyHint || 'key'})`}
                      className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] py-2 pl-3 pr-9 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowVaultKey((v) => !v)}
                      aria-label={showVaultKey ? 'Hide API key' : 'Show API key'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7F8B9F] hover:text-white"
                    >
                      {showVaultKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={vaultConnecting}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {vaultConnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {vaultConnecting ? 'Verifying' : 'Connect'}
                </button>
              </form>

              {secretStore.unlocked && (
                <label className="flex items-center gap-2 text-xs text-[#C5CCD8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveVaultKeyToStore}
                    onChange={(e) => setSaveVaultKeyToStore(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  Save encrypted to Secret Store so AIO Studio can reload this key after unlocking
                </label>
              )}

              {vaultError && <p className="text-xs text-rose-300">{vaultError}</p>}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#222938] pt-4">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667289]" />
                  <input
                    type="text"
                    value={vaultProviderQuery}
                    onChange={(e) => setVaultProviderQuery(e.target.value)}
                    placeholder={`Filter ${byokVault.providers.length} official providers…`}
                    aria-label="Filter official providers"
                    className="w-full rounded-md border border-[#2C3546] bg-[#0B0D11] py-1.5 pl-8 pr-8 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500"
                  />
                  {vaultProviderQuery && (
                    <button
                      type="button"
                      onClick={() => setVaultProviderQuery('')}
                      aria-label="Clear provider search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#7F8B9F] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div className="inline-flex rounded-md border border-[#2C3546] bg-[#0B0D11] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setVaultProviderScope('all')}
                    className={`rounded px-2.5 py-1 font-medium transition-colors tabular-nums ${
                      vaultProviderScope === 'all'
                        ? 'bg-[#1D2433] text-[#E6E9EF]'
                        : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                    }`}
                  >
                    All ({byokVault.providers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVaultProviderScope('connected')}
                    className={`rounded px-2.5 py-1 font-medium transition-colors tabular-nums ${
                      vaultProviderScope === 'connected'
                        ? 'bg-[#1D2433] text-[#E6E9EF]'
                        : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                    }`}
                  >
                    Connected ({byokVault.connections.length})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#222938] border-t border-[#222938]">
                {filteredVaultProviders.length === 0 && (
                  <p className="py-6 text-center text-xs text-[#8B95A7]">
                    No official providers match your filter.
                  </p>
                )}
                {filteredVaultProviders.map((provider) => {
                  const conn = connectionMap.get(provider.id);
                  const isExpanded = expandedVaultProvider === provider.id && Boolean(conn);
                  const providerSummary = conn
                    ? summarizeAvailableModalities(conn.models, () => ({
                        providerId: provider.id,
                        protocol: provider.protocol,
                      }))
                    : undefined;
                  const filteredModels = conn
                    ? conn.models.filter((m) =>
                        matchesModelFilter(
                          m,
                          {
                            query: vaultSearch,
                            modality: vaultModality,
                            direction: vaultDirection,
                          },
                          {
                            providerId: provider.id,
                            protocol: provider.protocol,
                          }
                        )
                      )
                    : [];

                  return (
                    <div key={provider.id} className="py-3.5 first:pt-4 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {conn ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                          ) : (
                            <KeyRound className="h-4 w-4 shrink-0 text-[#667289]" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#E6E9EF]">{provider.name}</span>
                              {conn && (
                                <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                                  {conn.keyPreview} · {conn.modelCount} model(s)
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[11px] text-[#8B95A7]">{provider.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {conn ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedVaultProvider(isExpanded ? null : provider.id);
                                  setVaultSearch('');
                                  setVaultModality('all');
                                  setVaultDirection('any');
                                }}
                                className="rounded-md border border-[#2C3546] bg-[#161E2B] px-2.5 py-1 text-[11px] font-medium text-[#D5DAE3] hover:border-emerald-500/50"
                              >
                                {isExpanded ? 'Hide Models' : 'Browse Models'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVaultRefresh(provider.id)}
                                disabled={vaultRefreshing !== null}
                                title="Refresh models"
                                className="rounded-md border border-[#2C3546] bg-[#161E2B] p-1.5 text-[#9AA4B6] hover:text-white disabled:opacity-50"
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${vaultRefreshing === provider.id ? 'animate-spin' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVaultDisconnect(provider.id)}
                                title="Disconnect key"
                                className="rounded-md border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setVaultProviderId(provider.id);
                                setVaultError(null);
                              }}
                              className="rounded-md border border-[#2C3546] bg-[#18202E] px-2.5 py-1 text-[11px] font-medium text-[#C5CCD8] hover:border-emerald-500/50 hover:text-white"
                            >
                              Add Key
                            </button>
                          )}
                        </div>
                      </div>

                      {isExpanded && conn && (
                        <div className="space-y-2.5 sm:pl-6 pt-1">
                          <ModelFilterBar
                            query={vaultSearch}
                            onQueryChange={setVaultSearch}
                            modality={vaultModality}
                            onModalityChange={setVaultModality}
                            direction={vaultDirection}
                            onDirectionChange={setVaultDirection}
                            totalCount={conn.modelCount}
                            filteredCount={filteredModels.length}
                            summary={providerSummary}
                            placeholder={`Search ${conn.modelCount} ${provider.name} models or formats (e.g. text->image, out:audio)…`}
                            ariaLabel={`Filter ${provider.name} models`}
                            onReset={() => {
                              setVaultSearch('');
                              setVaultModality('all');
                              setVaultDirection('any');
                            }}
                          />
                          {filteredModels.length === 0 ? (
                            <div className="rounded-lg border border-[#222938] bg-[#0B0D11] px-4 py-6 text-center space-y-2">
                              <p className="text-xs text-[#8B95A7]">
                                No {provider.name} models match the current filters.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setVaultSearch('');
                                  setVaultModality('all');
                                  setVaultDirection('any');
                                }}
                                className="min-h-[34px] rounded-md border border-[#2C3546] bg-[#161E2B] px-3 text-[11px] font-medium text-[#E6E9EF] hover:border-emerald-500/50"
                              >
                                Reset filters
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-64 overflow-y-auto pr-1">
                              {filteredModels.map((m) => {
                                const isActive =
                                  activeAiModel.providerId === provider.id && activeAiModel.modelId === m.id;
                                const modText = formatModalityIoVerbose(
                                  m.inputModalities,
                                  m.outputModalities,
                                  m.id,
                                  { providerId: provider.id, protocol: provider.protocol }
                                );
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                      onSelectActiveAiModel({
                                        providerId: provider.id,
                                        modelId: m.id,
                                        label: `${provider.name} · ${m.name}`,
                                        inputModalities: m.inputModalities,
                                        outputModalities: m.outputModalities,
                                      });
                                      onNotify(`Active Compose AI model set to ${provider.name} · ${m.name}.`);
                                    }}
                                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-[11px] transition-colors ${
                                      isActive
                                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                                        : 'border-[#222938] bg-[#0B0D11] text-[#C5CCD8] hover:border-[#2C3546] hover:text-white'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate font-mono">{m.name}</div>
                                      <div className="truncate font-mono text-[9px] text-[#7F8B9F] tabular-nums">
                                        {modText}
                                        {m.contextLength ? ` · ${Math.round(m.contextLength / 1000)}k` : ''}
                                      </div>
                                    </div>
                                    <span className="shrink-0 text-[10px] text-emerald-400">
                                      {isActive ? 'Active' : 'Use'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : effectiveSection === 'secrets' ? (
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-7 space-y-5">
            <SecretStorePanel
              envelope={secretStore.envelope}
              unlocked={secretStore.unlocked}
              entries={secretStore.entries}
              loading={secretStore.loading}
              applying={secretStore.applying}
              providers={byokVault.providers}
              customProviders={syncState.byokProviders}
              prefs={extraPanels.prefs}
              onUpdatePrefs={extraPanels.onUpdatePrefs}
              onCreateVault={secretStore.onCreateVault}
              onUnlockVault={secretStore.onUnlockVault}
              onLockVault={secretStore.onLockVault}
              onSaveSecret={secretStore.onSaveSecret}
              onDeleteSecret={secretStore.onDeleteSecret}
              onApplyAllSecrets={secretStore.onApplyAllSecrets}
              onApplySecret={secretStore.onApplySecret}
              onChangePassphrase={secretStore.onChangePassphrase}
              onExportEncryptedBackup={secretStore.onExportEncryptedBackup}
              onImportEncryptedBackup={secretStore.onImportEncryptedBackup}
              onDeleteVault={secretStore.onDeleteVault}
              onNotify={onNotify}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#252C3B] bg-[#121620] px-5 py-4 text-xs">
              <p className="text-[#9AA6BA]">
                Want to back up <strong className="text-[#E6E9EF]">all user settings together</strong> (workspace, models, Write drafts, and your encrypted Secret Store)?
              </p>
              <button
                type="button"
                onClick={() => setSection('data')}
                className="min-h-[38px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
              >
                Open Settings Backup
              </button>
            </div>
          </div>
        ) : effectiveSection === 'help' ? (
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-7">
            <HelpGuidePanel
              globalSearchQuery={settingsSearch}
              prefs={extraPanels.prefs}
              onUpdatePrefs={extraPanels.onUpdatePrefs}
              onReplayTutorial={() => onReplayTutorial?.()}
              onNavigate={(target) => {
                if (target.kind === 'settings') {
                  setSection(target.category);
                  return;
                }
                onNavigateGuide?.(target);
              }}
            />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-7">
            <SettingsExtraPanels
              {...extraPanels}
              category={effectiveSection}
              searchQuery={settingsSearch}
              projectBpm={projectBpm}
              projectKey={projectKey}
              onOpenLinuxModal={onOpenLinuxModal}
            />
          </div>
        )}
      </div>
    </div>
  );
};
