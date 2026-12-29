import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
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
  ByokProviderId,
  ByokVaultState,
  SERVER_GEMINI_SELECTION,
  getAvailableModelSelections,
} from '../types/byok';

interface SettingsModalProps {
  open: boolean;
  sessionId: string | null;
  vault: ByokVaultState;
  activeModel: ActiveAiModelSelection;
  aceMusicConnected: boolean;
  aceMusicModelCount: number;
  projectBpm: number;
  projectKey: string;
  onClose: () => void;
  onSessionUpdate: (nextSessionId: string | null, nextVault: ByokVaultState) => void;
  onSelectActiveModel: (selection: ActiveAiModelSelection) => void;
  onOpenAceMusic: () => void;
  onOpenLinuxModal: () => void;
  onNotify: (msg: string) => void;
}

type SettingsTab = 'byok' | 'studio';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  sessionId,
  vault,
  activeModel,
  aceMusicConnected,
  aceMusicModelCount,
  projectBpm,
  projectKey,
  onClose,
  onSessionUpdate,
  onSelectActiveModel,
  onOpenAceMusic,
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
  const [error, setError] = useState<string | null>(null);

  const allSelections = useMemo(() => getAvailableModelSelections(vault), [vault]);

  const connectionMap = useMemo(() => {
    const map = new Map(vault.connections.map((c) => [c.providerId, c]));
    return map;
  }, [vault.connections]);

  const selectedProviderMeta =
    vault.providers.find((p) => p.id === selectedProviderId) || vault.providers[0] || null;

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

      // Automatically select the first model if nothing is configured yet
      const conn = nextVault.connections.find((c) => c.providerId === selectedProviderId);
      const pMeta = nextVault.providers.find((p) => p.id === selectedProviderId);
      if (conn && conn.models.length > 0 && (!vault.serverGeminiConfigured || activeModel.providerId === 'server-gemini')) {
        onSelectActiveModel({
          providerId: selectedProviderId,
          modelId: conn.models[0].id,
          label: `${pMeta?.name || selectedProviderId} · ${conn.models[0].name}`,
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
                {allSelections.length > 0 ? (
                  <select
                    aria-label="Active Studio AI Model"
                    value={activeValue}
                    onChange={(e) => {
                      const found = allSelections.find(
                        (s) => `${s.providerId}::${s.modelId}` === e.target.value
                      );
                      if (found) onSelectActiveModel(found);
                    }}
                    className="w-full rounded-lg border border-[#283142] bg-[#0B0E14] px-3 py-2 text-xs text-[#E6E9EF] outline-none focus:border-emerald-500/60"
                  >
                    {vault.serverGeminiConfigured && (
                      <optgroup label="Built-in Server">
                        <option value={`${SERVER_GEMINI_SELECTION.providerId}::${SERVER_GEMINI_SELECTION.modelId}`}>
                          {SERVER_GEMINI_SELECTION.label}
                        </option>
                      </optgroup>
                    )}
                    {vault.connections.map((conn) => {
                      const meta = vault.providers.find((p) => p.id === conn.providerId);
                      return (
                        <optgroup key={conn.providerId} label={`${meta?.name || conn.providerId} (${conn.modelCount})`}>
                          {conn.models.map((m) => (
                            <option key={`${conn.providerId}::${m.id}`} value={`${conn.providerId}::${m.id}`}>
                              {m.name !== m.id ? `${m.name} (${m.id})` : m.id}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                ) : (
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
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D5DAE3]">Providers</span>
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

                <div className="grid grid-cols-1 gap-2">
                  {vault.providers.map((provider) => {
                    const conn = connectionMap.get(provider.id);
                    const isExpanded = expandedProvider === provider.id && Boolean(conn);
                    const filteredModels = conn
                      ? conn.models.filter((m) => {
                          const q = modelSearch.trim().toLowerCase();
                          if (!q) return true;
                          return m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
                        })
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
                          <div className="border-t border-[#202B2B] bg-[#0D1216] px-3.5 py-2.5 space-y-2">
                            <div className="relative">
                              <Search className="absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6F7C92]" />
                              <input
                                type="text"
                                value={modelSearch}
                                onChange={(e) => setModelSearch(e.target.value)}
                                placeholder={`Search ${conn.modelCount} ${provider.name} models…`}
                                className="w-full rounded border border-[#252E3E] bg-[#090C11] py-1.5 pl-8 pr-3 text-[11px] text-[#E6E9EF] outline-none focus:border-emerald-500/50"
                              />
                            </div>
                            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                              {filteredModels.map((m) => {
                                const isActive =
                                  activeModel.providerId === provider.id &&
                                  activeModel.modelId === m.id;
                                return (
                                  <button
                                    key={m.id}
                                    onClick={() => {
                                      onSelectActiveModel({
                                        providerId: provider.id,
                                        modelId: m.id,
                                        label: `${provider.name} · ${m.name}`,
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
                                      {m.name !== m.id && (
                                        <div className="truncate font-mono text-[9px] text-[#7F8B9F]">
                                          {m.id}
                                        </div>
                                      )}
                                    </div>
                                    <span className="shrink-0 font-mono text-[10px] text-emerald-400">
                                      {isActive ? 'Active' : 'Use'}
                                    </span>
                                  </button>
                                );
                              })}
                              {filteredModels.length === 0 && (
                                <p className="py-3 text-center text-[11px] text-[#7F8B9F]">
                                  No models match “{modelSearch}”.
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Audio Model Provider Shortcut (ACE Music) */}
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#252C3B] bg-[#141923] px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Cloud className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#E6E9EF]">
                      Audio Generation Account (ACE Music / Ace Data Cloud)
                    </div>
                    <div className="text-[10px] text-[#8B95A7]">
                      {aceMusicConnected
                        ? `Connected · ${aceMusicModelCount} audio model(s) loaded`
                        : 'Link your ACE-Step compatible API token for cloud audio generation'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onOpenAceMusic();
                  }}
                  className="shrink-0 rounded-md border border-[#2C3546] bg-[#1A2130] px-3 py-1.5 text-xs font-medium text-[#E6E9EF] hover:border-emerald-500/50 transition-colors"
                >
                  {aceMusicConnected ? 'Manage' : 'Connect'}
                </button>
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
