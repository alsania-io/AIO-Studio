import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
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
  ModelModalityDirection,
  ModelModalityFilter,
  formatModalityIoText,
  formatModalityIoVerbose,
  formatModalityList,
  isModelCompatibleWithRole,
  matchesModelFilter,
  resolveModelModalities,
  summarizeAvailableModalities,
} from '../utils/modelModalities';
import { ModelFilterBar } from './ModelFilterBar';

interface SettingsModalProps {
  open: boolean;
  sessionId: string | null;
  vault: ByokVaultState;
  activeModel: ActiveAiModelSelection;
  projectBpm: number;
  projectKey: string;
  onClose: () => void;
  onSessionUpdate: (nextSessionId: string | null, nextVault: ByokVaultState) => void;
  onSelectActiveModel: (selection: ActiveAiModelSelection) => void;
  onOpenLinuxModal: () => void;
  onNotify: (msg: string) => void;
}

type SettingsTab = 'byok' | 'studio';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  sessionId,
  vault,
  activeModel,
  projectBpm,
  projectKey,
  onClose,
  onSessionUpdate,
  onSelectActiveModel,
  onOpenLinuxModal,
  onNotify,
}) => {
  const [tab, setTab] = useState<SettingsTab>('byok');
  const [selectedProviderId, setSelectedProviderId] = useState<ByokProviderId>('openai');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [refreshingProvider, setRefreshingProvider] = useState<ByokProviderId | 'all' | null>(null);
  const [expandedProvider, setExpandedProvider] = useState<ByokProviderId | null>(null);
  const [modelSearch, setModelSearch] = useState('');
  const [modelModality, setModelModality] = useState<ModelModalityFilter>('all');
  const [modelDirection, setModelDirection] = useState<ModelModalityDirection>('any');
  const [activeSelectQuery, setActiveSelectQuery] = useState('');
  const [activeSelectModality, setActiveSelectModality] = useState<ModelModalityFilter>('all');
  const [activeSelectDirection, setActiveSelectDirection] = useState<ModelModalityDirection>('any');
  const [providerQuery, setProviderQuery] = useState('');
  const [providerScope, setProviderScope] = useState<'all' | 'connected'>('all');
  const [error, setError] = useState<string | null>(null);

  const allSelections = useMemo(() => getAvailableModelSelections(vault, 'compose'), [vault]);

  const connectionMap = useMemo(() => {
    const map = new Map(vault.connections.map((c) => [c.providerId, c]));
    return map;
  }, [vault.connections]);

  const selectedProviderMeta =
    vault.providers.find((p) => p.id === selectedProviderId) || vault.providers[0] || null;
  const filteredProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    return [...vault.providers]
      .filter((p) => {
        if (providerScope === 'connected' && !connectionMap.has(p.id)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(connectionMap.has(b.id)) - Number(connectionMap.has(a.id)));
  }, [vault.providers, connectionMap, providerQuery, providerScope]);

  if (!open) return null;

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setError('Paste an API key to verify and connect.');
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const res = await fetch('/api/byok/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(sessionId ? { Authorization: `Bearer ${sessionId}` } : {}),
        },
        body: JSON.stringify({ providerId: selectedProviderId, apiKey: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not verify API key.');
        return;
      }

      const nextSessionId = typeof data.sessionId === 'string' ? data.sessionId : sessionId;
      const nextVault: ByokVaultState = {
        providers: Array.isArray(data.providers) ? data.providers : vault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      };

      onSessionUpdate(nextSessionId, nextVault);
      setApiKeyInput('');
      setShowKey(false);
      setExpandedProvider(selectedProviderId);

      // Automatically select the first compatible text-output model if nothing is configured yet
      const conn = nextVault.connections.find((c) => c.providerId === selectedProviderId);
      const pMeta = nextVault.providers.find((p) => p.id === selectedProviderId);
      const firstCompatible = conn?.models.find((m) =>
        isModelCompatibleWithRole(m, 'compose', {
          providerId: selectedProviderId,
          protocol: pMeta?.protocol,
        })
      );
      if (firstCompatible && (!vault.serverGeminiConfigured || activeModel.providerId === 'server-gemini')) {
        onSelectActiveModel({
          providerId: selectedProviderId,
          modelId: firstCompatible.id,
          label: `${pMeta?.name || selectedProviderId} · ${firstCompatible.name}`,
          inputModalities: firstCompatible.inputModalities,
          outputModalities: firstCompatible.outputModalities,
        });
      }

      onNotify(
        `Connected ${pMeta?.name || selectedProviderId} (${conn?.modelCount ?? 0} model(s) loaded).`
      );
    } catch {
      setError('Network error reaching server API route.');
    } finally {
      setConnecting(false);
    }
  };

  const handleRefresh = async (providerId?: ByokProviderId) => {
    if (!sessionId) return;
    setRefreshingProvider(providerId || 'all');
    setError(null);
    try {
      const res = await fetch('/api/byok/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionId}`,
        },
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not refresh models.');
        return;
      }
      const nextVault: ByokVaultState = {
        providers: Array.isArray(data.providers) ? data.providers : vault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      };
      onSessionUpdate(sessionId, nextVault);

      const errValues = Object.values((data.errors || {}) as Record<string, string>);
      if (errValues.length > 0) {
        setError(errValues[0]);
      } else {
        onNotify(providerId ? 'Refreshed provider model list.' : 'Refreshed all connected providers.');
      }
    } catch {
      setError('Failed to refresh model list.');
    } finally {
      setRefreshingProvider(null);
    }
  };

  const handleDisconnect = async (providerId?: ByokProviderId) => {
    if (!sessionId) return;
    setError(null);
    try {
      const res = await fetch('/api/byok/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionId}`,
        },
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not disconnect key.');
        return;
      }
      const nextVault: ByokVaultState = {
        providers: Array.isArray(data.providers) ? data.providers : vault.providers,
        connections: Array.isArray(data.connections) ? data.connections : [],
        serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
      };
      const hasAny = nextVault.connections.length > 0;
      onSessionUpdate(hasAny ? sessionId : null, nextVault);

      if (!providerId || activeModel.providerId === providerId) {
        const remaining = getAvailableModelSelections(nextVault);
        onSelectActiveModel(remaining[0] || SERVER_GEMINI_SELECTION);
      }
      if (expandedProvider === providerId) setExpandedProvider(null);
      onNotify(providerId ? `Disconnected ${providerId} key.` : 'Cleared all BYOK keys from session.');
    } catch {
      setError('Failed to disconnect key.');
    }
  };

  const activeValue = `${activeModel.providerId}::${activeModel.modelId}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#2C3546] bg-[#11151E] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252C3B] bg-[#141923] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Settings className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#E6E9EF]">Settings</h2>
              <p className="text-[11px] text-[#8B95A7]">
                Bring your own API keys (BYOK), choose active models, and configure studio preferences.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-md p-1.5 text-[#8B95A7] hover:bg-[#1E2534] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-[#252C3B] bg-[#10141D] px-5 py-2">
          <button
            onClick={() => setTab('byok')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'byok'
                ? 'bg-[#20293A] text-emerald-300'
                : 'text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            API Keys (BYOK)
            {vault.connections.length > 0 && (
              <span className="ml-1 font-mono text-[10px] text-emerald-400 tabular-nums">
                ({vault.connections.length})
              </span>
            )}
          </button>
          <button
            onClick={() => setTab('studio')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'studio'
                ? 'bg-[#20293A] text-emerald-300'
                : 'text-[#8B95A7] hover:text-[#E6E9EF]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Studio & Audio
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'byok' && (
            <>
              {/* Security & Session Boundary Note */}
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2.5 text-[11px] text-[#C5D6CF]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  Keys are verified and kept strictly in <strong className="text-[#E6E9EF]">server memory for your current session</strong>. They are never saved to browser storage, never returned to the client, and all requests proxy only to official HTTPS provider endpoints.
                </p>
              </div>

              {/* Active Default Model Selector */}
              <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#E6E9EF]">
                    Active Studio AI Model
                  </label>
                  <span className="font-mono text-[10px] text-[#8B95A7] tabular-nums">
                    {allSelections.length} available
                  </span>
                </div>
                {allSelections.length > 0 ? (() => {
                  const activeCriteria = {
                    query: activeSelectQuery,
                    modality: activeSelectModality,
                    direction: activeSelectDirection,
                  };
                  const activeSummary = summarizeAvailableModalities(allSelections, (s) => ({
                    providerId: (s as ActiveAiModelSelection).providerId === 'server-gemini'
                      ? 'gemini'
                      : (s as ActiveAiModelSelection).providerId,
                  }));
                  const autoMatches =
                    allSelections.length > 0 &&
                    matchesModelFilter(
                      {
                        id: AUTO_ROUTER_SELECTION.modelId,
                        name: `${AUTO_ROUTER_SELECTION.label} capability auto failover`,
                        providerName: 'Capability Router',
                        inputModalities: AUTO_ROUTER_SELECTION.inputModalities,
                        outputModalities: AUTO_ROUTER_SELECTION.outputModalities,
                      },
                      activeCriteria,
                      { providerId: 'auto' }
                    );
                  const serverMatches =
                    vault.serverGeminiConfigured &&
                    matchesModelFilter(
                      {
                        id: SERVER_GEMINI_SELECTION.modelId,
                        name: SERVER_GEMINI_SELECTION.label,
                        providerName: 'Built-in Server',
                        inputModalities: SERVER_GEMINI_SELECTION.inputModalities,
                        outputModalities: SERVER_GEMINI_SELECTION.outputModalities,
                      },
                      activeCriteria,
                      { providerId: 'gemini' }
                    );
                  const filteredConnections = vault.connections
                    .map((conn) => {
                      const meta = vault.providers.find((p) => p.id === conn.providerId);
                      const models = conn.models.filter(
                        (m) =>
                          isModelCompatibleWithRole(m, 'compose', {
                            providerId: conn.providerId,
                            protocol: meta?.protocol,
                          }) &&
                          matchesModelFilter(
                            { ...m, providerName: meta?.name || conn.providerId },
                            activeCriteria,
                            { providerId: conn.providerId, protocol: meta?.protocol }
                          )
                      );
                      return { conn, meta, models };
                    })
                    .filter((g) => g.models.length > 0);
                  const filteredCount =
                    (autoMatches ? 1 : 0) +
                    (serverMatches ? 1 : 0) +
                    filteredConnections.reduce((acc, g) => acc + g.models.length, 0);
                  const filteredHasActive =
                    (autoMatches &&
                      activeValue ===
                        `${AUTO_ROUTER_SELECTION.providerId}::${AUTO_ROUTER_SELECTION.modelId}`) ||
                    (serverMatches &&
                      activeValue ===
                        `${SERVER_GEMINI_SELECTION.providerId}::${SERVER_GEMINI_SELECTION.modelId}`) ||
                    filteredConnections.some((g) =>
                      g.models.some((m) => `${g.conn.providerId}::${m.id}` === activeValue)
                    );

                  return (
                    <>
                      {allSelections.length > 5 && (
                        <ModelFilterBar
                          compact
                          query={activeSelectQuery}
                          onQueryChange={setActiveSelectQuery}
                          modality={activeSelectModality}
                          onModalityChange={setActiveSelectModality}
                          direction={activeSelectDirection}
                          onDirectionChange={setActiveSelectDirection}
                          totalCount={allSelections.length}
                          filteredCount={filteredCount}
                          summary={activeSummary}
                          placeholder={`Filter ${allSelections.length} available models or formats…`}
                          ariaLabel="Filter active studio AI models"
                          onReset={() => {
                            setActiveSelectQuery('');
                            setActiveSelectModality('all');
                            setActiveSelectDirection('any');
                          }}
                        />
                      )}
                      <select
                        aria-label="Active Studio AI Model"
                        value={filteredCount === 0 ? '' : filteredHasActive ? activeValue : ''}
                        disabled={filteredCount === 0}
                        onChange={(e) => {
                          const found = allSelections.find(
                            (s) => `${s.providerId}::${s.modelId}` === e.target.value
                          );
                          if (found) onSelectActiveModel(found);
                        }}
                        className="w-full rounded-lg border border-[#283142] bg-[#0B0E14] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60 disabled:opacity-50"
                      >
                        {filteredCount === 0 ? (
                          <option value="">No models match filters</option>
                        ) : (
                          <>
                            {!filteredHasActive && (
                              <option value="" disabled>
                                {filteredCount} matching model{filteredCount === 1 ? '' : 's'} — select to switch…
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
                      <div className="font-mono text-[10px] text-[#8B95A7] tabular-nums">
                        {activeModel.providerId === 'auto'
                          ? 'Routes Text, Structured JSON & Reasoning across healthy connected providers (@alsania-io/ai-router)'
                          : formatModalityIoVerbose(
                              activeModel.inputModalities,
                              activeModel.outputModalities,
                              activeModel.modelId,
                              { providerId: activeModel.providerId === 'server-gemini' ? 'gemini' : activeModel.providerId }
                            )}
                      </div>
                    </>
                  );
                })() : (
                  <p className="text-[11px] text-[#8B95A7]">
                    Add a provider API key below to unlock live models for AI Melody Compose and AI Lyrics.
                  </p>
                )}
              </div>

              {/* Add / Update Provider Key Form */}
              <form
                onSubmit={handleConnect}
                className="rounded-lg border border-[#252C3B] bg-[#141923] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E6E9EF]">
                    Add or Update Provider Key
                  </span>
                  {selectedProviderMeta && (
                    <a
                      href={selectedProviderMeta.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-[10px] text-emerald-400 hover:underline"
                    >
                      Get {selectedProviderMeta.name} key
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    aria-label="AI Provider"
                    value={selectedProviderId}
                    onChange={(e) => {
                      setSelectedProviderId(e.target.value as ByokProviderId);
                      setError(null);
                    }}
                    className="rounded-md border border-[#283142] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60"
                  >
                    {vault.providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <div className="relative sm:col-span-2 flex gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={`Paste ${selectedProviderMeta?.name || ''} API key (${selectedProviderMeta?.keyHint || 'key'})`}
                        className="w-full rounded-md border border-[#283142] bg-[#0B0E14] py-2 pl-3 pr-9 font-mono text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7F8B9F] hover:text-white"
                      >
                        {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={connecting}
                      className="flex shrink-0 items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
                    >
                      {connecting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Verifying
                        </>
                      ) : (
                        'Connect'
                      )}
                    </button>
                  </div>
                </div>

                {selectedProviderMeta && (
                  <p className="text-[11px] text-[#7F8B9F]">
                    {selectedProviderMeta.description} · Endpoint:{' '}
                    <span className="font-mono text-[10px] text-[#9AA4B6]">
                      {selectedProviderMeta.baseUrl}
                    </span>
                  </p>
                )}

                {error && (
                  <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {error}
                  </div>
                )}
              </form>

              {/* Provider Catalog & Connected Models Browser */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#D5DAE3] tabular-nums">
                    Providers ({vault.providers.length})
                  </span>
                  {vault.connections.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRefresh()}
                        disabled={refreshingProvider !== null}
                        className="flex items-center gap-1 rounded border border-[#2C3546] bg-[#161C27] px-2 py-1 text-[10px] text-[#C5CCD8] hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${refreshingProvider === 'all' ? 'animate-spin' : ''}`}
                        />
                        Refresh All
                      </button>
                      <button
                        onClick={() => handleDisconnect()}
                        className="flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" />
                        Clear All
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667289]" />
                    <input
                      type="text"
                      value={providerQuery}
                      onChange={(e) => setProviderQuery(e.target.value)}
                      placeholder={`Filter ${vault.providers.length} official providers…`}
                      aria-label="Filter official providers"
                      className="w-full rounded-md border border-[#283142] bg-[#0B0E14] py-1.5 pl-8 pr-7 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60"
                    />
                    {providerQuery && (
                      <button
                        type="button"
                        onClick={() => setProviderQuery('')}
                        aria-label="Clear provider search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#7F8B9F] hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="inline-flex rounded-md border border-[#283142] bg-[#0B0E14] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setProviderScope('all')}
                      className={`rounded px-2 py-1 font-medium tabular-nums ${
                        providerScope === 'all' ? 'bg-[#1D2433] text-[#E6E9EF]' : 'text-[#8B95A7] hover:text-white'
                      }`}
                    >
                      All ({vault.providers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setProviderScope('connected')}
                      className={`rounded px-2 py-1 font-medium tabular-nums ${
                        providerScope === 'connected' ? 'bg-[#1D2433] text-[#E6E9EF]' : 'text-[#8B95A7] hover:text-white'
                      }`}
                    >
                      Connected ({vault.connections.length})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {filteredProviders.length === 0 && (
                    <p className="py-4 text-center text-xs text-[#8B95A7]">
                      No official providers match your filter.
                    </p>
                  )}
                  {filteredProviders.map((provider) => {
                    const conn = connectionMap.get(provider.id);
                    const isExpanded = expandedProvider === provider.id && Boolean(conn);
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
                              query: modelSearch,
                              modality: modelModality,
                              direction: modelDirection,
                            },
                            {
                              providerId: provider.id,
                              protocol: provider.protocol,
                            }
                          )
                        )
                      : [];

                    return (
                      <div
                        key={provider.id}
                        className={`rounded-lg border transition-colors ${
                          conn
                            ? 'border-emerald-500/35 bg-[#111918]'
                            : 'border-[#232A38] bg-[#131822]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {conn ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                            ) : (
                              <KeyRound className="h-4 w-4 shrink-0 text-[#667289]" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-[#E6E9EF]">
                                  {provider.name}
                                </span>
                                {conn && (
                                  <span className="font-mono text-[10px] text-emerald-300/90 tabular-nums">
                                    {conn.keyPreview} · {conn.modelCount} model(s)
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-[10px] text-[#8B95A7]">
                                {provider.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {conn ? (
                              <>
                                <button
                                  onClick={() => {
                                    setExpandedProvider(isExpanded ? null : provider.id);
                                    setModelSearch('');
                                    setModelModality('all');
                                    setModelDirection('any');
                                  }}
                                  className="rounded border border-[#2C3546] bg-[#161E2B] px-2 py-1 text-[10px] font-medium text-[#D5DAE3] hover:border-emerald-500/50 hover:text-white"
                                >
                                  {isExpanded ? 'Hide Models' : 'Browse Models'}
                                </button>
                                <button
                                  onClick={() => handleRefresh(provider.id)}
                                  disabled={refreshingProvider !== null}
                                  title="Refresh models"
                                  aria-label={`Refresh ${provider.name} models`}
                                  className="rounded border border-[#2C3546] bg-[#161E2B] p-1 text-[#9AA4B6] hover:text-white disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${refreshingProvider === provider.id ? 'animate-spin' : ''}`}
                                  />
                                </button>
                                <button
                                  onClick={() => handleDisconnect(provider.id)}
                                  title="Disconnect key"
                                  aria-label={`Disconnect ${provider.name}`}
                                  className="rounded border border-rose-500/35 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => {
                                  setSelectedProviderId(provider.id);
                                  setError(null);
                                }}
                                className="rounded border border-[#2C3546] bg-[#18202E] px-2.5 py-1 text-[10px] font-medium text-[#C5CCD8] hover:border-emerald-500/50 hover:text-white"
                              >
                                Add Key
                              </button>
                            )}
                          </div>
                        </div>

                        {isExpanded && conn && (
                          <div className="border-t border-[#202B2B] bg-[#0D1216] px-3.5 py-2.5 space-y-2.5">
                            <ModelFilterBar
                              compact
                              query={modelSearch}
                              onQueryChange={setModelSearch}
                              modality={modelModality}
                              onModalityChange={setModelModality}
                              direction={modelDirection}
                              onDirectionChange={setModelDirection}
                              totalCount={conn.modelCount}
                              filteredCount={filteredModels.length}
                              summary={providerSummary}
                              placeholder={`Search ${conn.modelCount} ${provider.name} models or formats (e.g. text->image, out:audio)…`}
                              ariaLabel={`Filter ${provider.name} models`}
                              onReset={() => {
                                setModelSearch('');
                                setModelModality('all');
                                setModelDirection('any');
                              }}
                            />
                            <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                              {filteredModels.map((m) => {
                                const isActive =
                                  activeModel.providerId === provider.id &&
                                  activeModel.modelId === m.id;
                                const isComposeCompatible = isModelCompatibleWithRole(m, 'compose', {
                                  providerId: provider.id,
                                  protocol: provider.protocol,
                                });
                                const resolvedMod = resolveModelModalities(
                                  m.inputModalities,
                                  m.outputModalities,
                                  m.id,
                                  { providerId: provider.id, protocol: provider.protocol }
                                );
                                const modText = formatModalityIoVerbose(
                                  resolvedMod.inputModalities,
                                  resolvedMod.outputModalities,
                                  m.id,
                                  { providerId: provider.id, protocol: provider.protocol }
                                );
                                if (!isComposeCompatible) {
                                  return (
                                    <div
                                      key={m.id}
                                      className="flex w-full items-center justify-between gap-2 rounded border border-transparent bg-[#0F141D] px-2.5 py-1.5 text-left text-[11px] text-[#7F8B9F]"
                                    >
                                      <div className="min-w-0">
                                        <div className="truncate font-medium text-[#9AA6BA]">{m.name}</div>
                                        <div className="truncate font-mono text-[9px] text-[#6E7A8F] tabular-nums">
                                          {m.name !== m.id ? `${m.id} · ` : ''}
                                          {modText}
                                          {m.contextLength ? ` · ${Math.round(m.contextLength / 1000)}k` : ''}
                                        </div>
                                      </div>
                                      <span className="shrink-0 font-mono text-[9px] text-[#6E7A8F] whitespace-nowrap">
                                        {formatModalityList(resolvedMod.outputModalities)} out only
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <button
                                    key={m.id}
                                    onClick={() => {
                                      onSelectActiveModel({
                                        providerId: provider.id,
                                        modelId: m.id,
                                        label: `${provider.name} · ${m.name}`,
                                        inputModalities: resolvedMod.inputModalities,
                                        outputModalities: resolvedMod.outputModalities,
                                      });
                                      onNotify(`Active AI model set to ${provider.name} · ${m.name}.`);
                                    }}
                                    className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                      isActive
                                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                                        : 'border-transparent bg-[#121822] text-[#C5CCD8] hover:border-[#2B3548] hover:text-white'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate font-medium">{m.name}</div>
                                      <div className="truncate font-mono text-[9px] text-[#7F8B9F] tabular-nums">
                                        {m.name !== m.id ? `${m.id} · ` : ''}
                                        {modText}
                                        {m.contextLength ? ` · ${Math.round(m.contextLength / 1000)}k` : ''}
                                      </div>
                                    </div>
                                    <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                                      {isActive ? 'Active' : 'Use'}
                                    </span>
                                  </button>
                                );
                              })}
                              {filteredModels.length === 0 && (
                                <div className="py-4 text-center space-y-2">
                                  <p className="text-[11px] text-[#7F8B9F]">
                                    No {provider.name} models match the current filters.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModelSearch('');
                                      setModelModality('all');
                                      setModelDirection('any');
                                    }}
                                    className="rounded border border-[#2C3546] bg-[#161E2B] px-2.5 py-1 text-[11px] text-[#E6E9EF] hover:border-emerald-500/50"
                                  >
                                    Reset filters
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'studio' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#252C3B] bg-[#141923] p-4 space-y-2">
                <div className="text-xs font-medium text-[#E6E9EF]">Current Session</div>
                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div className="rounded bg-[#0D1118] px-3 py-2">
                    <div className="text-[#7F8B9F]">Tempo</div>
                    <div className="font-mono text-[#E6E9EF] tabular-nums">{projectBpm} BPM</div>
                  </div>
                  <div className="rounded bg-[#0D1118] px-3 py-2">
                    <div className="text-[#7F8B9F]">Key Signature</div>
                    <div className="font-mono text-[#E6E9EF]">{projectKey}</div>
                  </div>
                  <div className="rounded bg-[#0D1118] px-3 py-2">
                    <div className="text-[#7F8B9F]">Audio Engine</div>
                    <div className="text-[#E6E9EF]">Web Audio API (Local PCM)</div>
                  </div>
                  <div className="rounded bg-[#0D1118] px-3 py-2">
                    <div className="text-[#7F8B9F]">Stem Separation</div>
                    <div className="text-[#E6E9EF]">Offline STFT Mid/Side + HPSS</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#252C3B] bg-[#141923] px-4 py-3">
                <div>
                  <div className="text-xs font-medium text-[#E6E9EF]">
                    Linux Desktop & Hardware MIDI
                  </div>
                  <div className="text-[10px] text-[#8B95A7]">
                    Configure PipeWire/ALSA Web MIDI controllers and XDG desktop launcher.
                  </div>
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onOpenLinuxModal();
                  }}
                  className="shrink-0 rounded-md border border-[#2C3546] bg-[#1A2130] px-3 py-1.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors"
                >
                  Open
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#252C3B] bg-[#141923] px-5 py-3">
          <button
            onClick={onClose}
            className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
