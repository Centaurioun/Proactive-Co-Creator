import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  invalidateAiProviderRequests,
  invalidateAiProviderRequestsForPreferenceChange,
  PROVIDER_PREFERENCES_STORAGE_KEY,
} from '../../services/apiClient';
import {
  buildDefaultConnectionPreferences,
  catalogPhasesForStatusRefresh,
  isCatalogSelectable,
  isModelSupportedForOperation,
  type CatalogRefreshPhase,
} from '../../lib/providerCatalogView';
import {
  createChatGptOAuthPollingController,
  type ChatGptOAuthState,
  type OAuthPollingController,
} from '../../lib/settings/oauthPollingController';
import {
  summarizeActiveProviderPill,
} from '../../lib/controller/useProviderHubStatus';
import type { AiOperation } from '../../server/aiBudget';
import type {
  AiConnectionId,
  AiModelDescriptor,
  AiReasoningLevel,
  ChatGptAuthorizeResponse,
  ChatGptDisconnectResponse,
  ProviderHubStatus,
  ProviderModelsResponse,
  ProviderPreferences,
} from '../../server/providers/contracts';
import { CONNECTION_LABELS, ConnectionCard, SETTINGS_BUTTON_CLASS } from './ConnectionCard';
import { ModelPreferencesSection } from './ModelPreferencesSection';
import { OperationOverridesSection } from './OperationOverridesSection';
import { EmbeddingsSearchSettingsTab } from './EmbeddingsSearchSettingsTab';
import type { CreativeProject } from '../../shared/types';
import {
  formatOperationProgress,
  type OperationActivityRecord,
} from '../../lib/controller/useOperationActivity';
import {
  ATELIER_BTN_QUIET,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

const BASE = '/api/ai/provider-hub';
const VALID_CONNECTION_IDS = new Set<AiConnectionId>(['gemini-managed', 'gemini-personal', 'chatgpt-plan', 'openai-api']);

export type AiSettingsTabId = 'overview' | 'models' | 'overrides' | 'embeddings' | 'usage';

export const AI_SETTINGS_TABS: ReadonlyArray<{ id: AiSettingsTabId; label: string }> = [
  { id: 'overview', label: 'Overview & Connections' },
  { id: 'models', label: 'Models & Defaults' },
  { id: 'overrides', label: 'Operation Overrides' },
  { id: 'embeddings', label: 'Embeddings & Search' },
  { id: 'usage', label: 'Usage & Limits' },
];

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const payload = await response.json() as { error?: { message?: string }; message?: string };
      detail = payload.error?.message ?? payload.message ?? detail;
    } catch { /* keep the safe status-only message */ }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

function readLocalStoredPreferences(fallback: ProviderPreferences): ProviderPreferences {
  const raw = window.localStorage.getItem(PROVIDER_PREFERENCES_STORAGE_KEY);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as ProviderPreferences;
    if (!parsed || !VALID_CONNECTION_IDS.has(parsed.defaultConnectionId)) {
      throw new Error('Stored AI preferences are invalid.');
    }
    return parsed;
  } catch {
    throw new Error('Stored AI preferences are invalid. Open AI Settings and choose a valid connection before using AI.');
  }
}

export interface AiConnectionsPanelProps {
  project?: CreativeProject | null;
  operationHistory?: readonly OperationActivityRecord[];
  onDismissOperation?: (operationId: string) => void;
}

export default function AiConnectionsPanel({
  project,
  operationHistory = [],
  onDismissOperation,
}: AiConnectionsPanelProps) {
  const [activeTab, setActiveTab] = useState<AiSettingsTabId>('overview');
  const [status, setStatus] = useState<ProviderHubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [openAiApiKey, setOpenAiApiKeyInput] = useState('');
  const [preferences, setPreferences] = useState<ProviderPreferences | null>(null);
  const [catalogPhases, setCatalogPhases] = useState<Partial<Record<AiConnectionId, CatalogRefreshPhase>>>({});
  const [oauthState, setOAuthState] = useState<ChatGptOAuthState>({ phase: 'idle', message: '' });

  const statusRef = useRef<ProviderHubStatus | null>(null);
  const catalogPhasesRef = useRef<Partial<Record<AiConnectionId, CatalogRefreshPhase>>>({});
  const statusEpoch = useRef(0);
  const catalogEpochs = useRef(new Map<AiConnectionId, number>());
  const busyCountRef = useRef(0);
  const oauthControllerRef = useRef<OAuthPollingController | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const beginBusy = useCallback(() => {
    busyCountRef.current += 1;
    setBusy(true);
  }, []);

  const endBusy = useCallback(() => {
    busyCountRef.current = Math.max(0, busyCountRef.current - 1);
    setBusy(busyCountRef.current > 0);
  }, []);

  const updateCatalogPhases = useCallback((
    updater:
      | Partial<Record<AiConnectionId, CatalogRefreshPhase>>
      | ((prev: Partial<Record<AiConnectionId, CatalogRefreshPhase>>) => Partial<Record<AiConnectionId, CatalogRefreshPhase>>),
  ) => {
    setCatalogPhases(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      catalogPhasesRef.current = next;
      return next;
    });
  }, []);

  const publishStatus = useCallback((next: ProviderHubStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const refresh = useCallback(async (preserveFreshPhases = false) => {
    const requestEpoch = ++statusEpoch.current;
    for (const id of catalogEpochs.current.keys()) {
      catalogEpochs.current.set(id, (catalogEpochs.current.get(id) ?? 0) + 1);
    }
    const cachedStatus = statusRef.current;
    if (cachedStatus) {
      updateCatalogPhases(catalogPhasesForStatusRefresh(cachedStatus.connections, catalogPhasesRef.current, preserveFreshPhases));
    }
    setLoading(true);
    setError('');
    try {
      const next = await requestJson<ProviderHubStatus>('/status');
      if (requestEpoch !== statusEpoch.current) return;
      publishStatus(next);
      if (!cachedStatus || preserveFreshPhases) {
        updateCatalogPhases(catalogPhasesForStatusRefresh(next.connections, catalogPhasesRef.current, preserveFreshPhases));
      }
      setPreferences(readLocalStoredPreferences(next.preferences));
      window.dispatchEvent(new Event('pcc:ai-preferences-changed'));
    } catch (cause) {
      if (requestEpoch === statusEpoch.current) {
        setError(cause instanceof Error ? cause.message : 'Could not load AI connection status.');
      }
    } finally {
      if (requestEpoch === statusEpoch.current) setLoading(false);
    }
  }, [publishStatus, updateCatalogPhases]);

  useEffect(() => { void Promise.resolve().then(() => refresh(false)); }, [refresh]);

  const connections = useMemo(() => status?.connections ?? [], [status?.connections]);

  const refreshModels = useCallback(async (connectionId: AiConnectionId): Promise<AiModelDescriptor[]> => {
    const requestStatusEpoch = statusEpoch.current;
    const requestEpoch = (catalogEpochs.current.get(connectionId) ?? 0) + 1;
    catalogEpochs.current.set(connectionId, requestEpoch);
    updateCatalogPhases(current => ({ ...current, [connectionId]: 'loading' }));
    beginBusy();
    setError('');
    try {
      const result = await requestJson<ProviderModelsResponse>(`/models?connectionId=${encodeURIComponent(connectionId)}`);
      if (requestStatusEpoch !== statusEpoch.current || catalogEpochs.current.get(connectionId) !== requestEpoch) return [];
      const currentStatus = statusRef.current;
      const target = currentStatus?.connections.find(item => item.id === connectionId);
      if (!currentStatus || !target || !['available', 'connected'].includes(target.state)) return [];
      publishStatus({
        ...currentStatus,
        connections: currentStatus.connections.map(item => item.id === connectionId
          ? { ...item, models: result.models, state: 'connected' }
          : item),
      });
      updateCatalogPhases(current => ({ ...current, [connectionId]: 'fresh' }));
      window.dispatchEvent(new Event('pcc:ai-preferences-changed'));
      return result.models;
    } catch (cause) {
      if (requestStatusEpoch !== statusEpoch.current || catalogEpochs.current.get(connectionId) !== requestEpoch) return [];
      updateCatalogPhases(current => ({ ...current, [connectionId]: 'failed' }));
      setError(cause instanceof Error ? cause.message : 'Could not load models.');
      return [];
    } finally {
      endBusy();
    }
  }, [beginBusy, endBusy, publishStatus, updateCatalogPhases]);

  const refreshModelsRef = useRef(refreshModels);
  useEffect(() => {
    refreshModelsRef.current = refreshModels;
  }, [refreshModels]);

  // Seamless ChatGPT OAuth polling + single targeted catalog load controller.
  useEffect(() => {
    const controller = createChatGptOAuthPollingController({
      fetchStatus: () => requestJson<ProviderHubStatus>('/status'),
      onStatusObserved: (observed) => {
        publishStatus(observed);
        try {
          setPreferences(readLocalStoredPreferences(observed.preferences));
        } catch {
          setPreferences(observed.preferences);
        }
        window.dispatchEvent(new Event('pcc:ai-preferences-changed'));
      },
      refreshChatGptCatalog: async () => {
        try {
          const models = await refreshModelsRef.current('chatgpt-plan');
          const phase = catalogPhasesRef.current['chatgpt-plan'];
          if (phase === 'failed') {
            return { ok: false, error: 'Model catalog request failed.' };
          }
          return { ok: true, modelCount: models.length };
        } catch (cause) {
          return {
            ok: false,
            error: cause instanceof Error ? cause.message : 'Could not load ChatGPT models.',
          };
        }
      },
      onStateChange: (next) => {
        setOAuthState(next);
        if (next.phase === 'ready') {
          setMessage(next.message);
        }
      },
    });
    oauthControllerRef.current = controller;

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'hidden') return;
      void controller.triggerCheck();
    };
    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);

    return () => {
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      controller.dispose();
      oauthControllerRef.current = null;
    };
  }, [publishStatus]);

  async function savePreferences(next: ProviderPreferences) {
    beginBusy();
    setError('');
    setMessage('');
    try {
      const previousRaw = window.localStorage.getItem(PROVIDER_PREFERENCES_STORAGE_KEY);
      await requestJson('/preferences', { method: 'PUT', body: JSON.stringify({ preferences: next }) });
      const nextRaw = JSON.stringify(next);
      window.localStorage.setItem(PROVIDER_PREFERENCES_STORAGE_KEY, nextRaw);
      invalidateAiProviderRequestsForPreferenceChange(previousRaw, nextRaw);
      setPreferences(next);
      window.dispatchEvent(new Event('pcc:ai-preferences-changed'));
      setMessage('AI preferences saved.');
      await refresh(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save AI preferences.');
    } finally {
      endBusy();
    }
  }

  async function changeDefaultConnection(connectionId: AiConnectionId) {
    const models = await refreshModels(connectionId);
    if (!preferences) return;
    const next = buildDefaultConnectionPreferences(connectionId, models, preferences);
    if (!next.ok) {
      setError(next.error);
      return;
    }
    await savePreferences(next.preferences);
  }

  async function submitSessionKeyAndVerify(params: {
    connectionId: AiConnectionId;
    path: string;
    keyValue: string;
    clearInput: () => void;
    label: string;
    fallbackError: string;
  }) {
    if (!params.keyValue.trim()) return;
    beginBusy();
    setError('');
    setMessage('');
    try {
      const atomicResult = await requestJson<{
        acceptedForThisSession: boolean;
        verified: boolean;
        state: string;
        models: AiModelDescriptor[];
        error?: { message?: string };
      }>('/connections/save-and-verify', {
        method: 'POST',
        body: JSON.stringify({
          connectionId: params.connectionId,
          apiKey: params.keyValue,
        }),
      });
      invalidateAiProviderRequests();
      params.clearInput();
      await refresh(false);
      if (atomicResult.verified) {
        const currentStatus = statusRef.current;
        if (currentStatus) {
          publishStatus({
            ...currentStatus,
            connections: currentStatus.connections.map((item) =>
              item.id === params.connectionId
                ? { ...item, models: atomicResult.models, state: 'connected' }
                : item
            ),
          });
        }
        updateCatalogPhases((current) => ({ ...current, [params.connectionId]: 'fresh' }));
        window.dispatchEvent(new Event('pcc:ai-preferences-changed'));
        setMessage(
          `${params.label} saved for this session and verified via metadata-only catalog lookup (${atomicResult.models.length} model${atomicResult.models.length === 1 ? '' : 's'} listed; no inference call was made).`
        );
      } else {
        updateCatalogPhases((current) => ({ ...current, [params.connectionId]: 'failed' }));
        setMessage(
          `${params.label} saved for this session, but the metadata catalog lookup failed${atomicResult.error?.message ? ` (${atomicResult.error.message})` : ''}. Check the key or retry Refresh model catalog.`
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : params.fallbackError);
    } finally {
      endBusy();
    }
  }

  async function clearSessionKey(path: string, successMessage: string, fallbackError: string) {
    beginBusy();
    setError('');
    setMessage('');
    try {
      await requestJson(path, { method: 'DELETE' });
      invalidateAiProviderRequests();
      setMessage(successMessage);
      await refresh(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallbackError);
    } finally {
      endBusy();
    }
  }

  async function authorizeChatGpt() {
    beginBusy();
    setError('');
    setMessage('');
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      if (!popup) throw new Error('The browser blocked the authorization window. Allow a pop-up for this local PCC page and try again.');
      const result = await requestJson<ChatGptAuthorizeResponse>('/chatgpt/authorize', { method: 'POST' });
      const authorizationUrl = new URL(result.authorizationUrl, window.location.href);
      if (authorizationUrl.protocol !== 'https:' || authorizationUrl.origin !== 'https://auth.openai.com') {
        throw new Error('The authorization URL was not secure.');
      }
      popup.location.href = authorizationUrl.href;
      oauthControllerRef.current?.start();
    } catch (cause) {
      popup?.close();
      oauthControllerRef.current?.cancel();
      setError(cause instanceof Error ? cause.message : 'Could not start ChatGPT authorization.');
    } finally {
      endBusy();
    }
  }

  async function disconnectChatGpt() {
    oauthControllerRef.current?.cancel();
    beginBusy();
    setError('');
    setMessage('');
    invalidateAiProviderRequests();
    try {
      const result = await requestJson<ChatGptDisconnectResponse>('/chatgpt/disconnect', { method: 'POST' });
      const notices: Record<ChatGptDisconnectResponse['remoteRevocation'], string> = {
        acknowledged: 'ChatGPT disconnected from PCC. OpenAI confirmed revocation of the renewable session token; this does not remove the entire app authorization from your ChatGPT account.',
        'not-confirmed': 'ChatGPT disconnected from PCC. Remote revocation could not be confirmed. To remove any remaining app authorization, review connected apps in ChatGPT Settings.',
        'endpoint-unavailable': 'ChatGPT disconnected from PCC. To remove remaining account access, review connected apps in ChatGPT Settings.',
        'not-connected': 'ChatGPT is not connected.',
      };
      setMessage(notices[result.remoteRevocation]);
      await refresh(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not disconnect ChatGPT.');
    } finally {
      endBusy();
    }
  }

  async function changeOverride(operation: string, connectionId: AiConnectionId) {
    if (!preferences) return;
    const models = await refreshModels(connectionId);
    const preferredModelId = connectionId === 'chatgpt-plan'
      ? preferences.preferredTextModelsByConnection?.['chatgpt-plan']
      : undefined;
    const isSupported = (item: AiModelDescriptor) => {
      const opCap = item.operationCapabilities[operation as AiOperation];
      return item.availability.state === 'supported' &&
        (operation === 'image' ? item.imageGeneration.state === 'supported' : item.textGeneration.state === 'supported') &&
        opCap?.state === 'supported' &&
        opCap.value === true;
    };
    const model = (preferredModelId ? models.find(item => item.id === preferredModelId && isSupported(item)) : undefined)
      ?? models.find(isSupported);
    if (!model) {
      setError(`No verified ${operation === 'image' ? 'image' : 'text'} model is available for this connection. Refresh its catalog and try again.`);
      return;
    }
    const operationOverrides = {
      ...preferences.operationOverrides,
      [operation]: { connectionId, modelId: model.id, reasoningLevel: 'default' as AiReasoningLevel },
    };
    await savePreferences({ ...preferences, operationOverrides });
  }

  async function clearOverride(operation: string) {
    if (!preferences?.operationOverrides?.[operation]) return;
    const operationOverrides = { ...preferences.operationOverrides };
    delete operationOverrides[operation];
    await savePreferences({ ...preferences, operationOverrides });
  }

  async function selectOverrideModel(operation: string, modelId: string) {
    const current = preferences?.operationOverrides?.[operation];
    if (!preferences || !current) return;
    const connection = status?.connections.find(item => item.id === current.connectionId);
    const model = connection?.models.find(item => item.id === modelId);
    if (!connection || !isCatalogSelectable(connection.state, catalogPhases[current.connectionId])) {
      setError('Refresh this connection’s model catalog successfully before selecting from it.');
      return;
    }
    const preferredChatGptReasoning = preferences.preferredReasoningLevelsByConnection?.['chatgpt-plan'];
    if (!isModelSupportedForOperation(operation, current.connectionId, model, preferredChatGptReasoning)) {
      setError('This exact model is not verified for the selected operation. Refresh the account catalog and choose another model.');
      return;
    }
    const operationOverrides = {
      ...preferences.operationOverrides,
      [operation]: { connectionId: current.connectionId, modelId, reasoningLevel: 'default' as AiReasoningLevel },
    };
    await savePreferences({ ...preferences, operationOverrides });
  }

  async function selectOverrideReasoning(operation: string, reasoningLevel: AiReasoningLevel) {
    const current = preferences?.operationOverrides?.[operation];
    if (!preferences || !current) return;
    const operationOverrides = { ...preferences.operationOverrides, [operation]: { ...current, reasoningLevel } };
    await savePreferences({ ...preferences, operationOverrides });
  }

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % AI_SETTINGS_TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + AI_SETTINGS_TABS.length) % AI_SETTINGS_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = AI_SETTINGS_TABS.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(AI_SETTINGS_TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  const activeSummary = useMemo(
    () => summarizeActiveProviderPill(status, preferences, loading, error || null),
    [status, preferences, loading, error]
  );

  return (
    <section aria-labelledby="ai-connections-heading" className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ai-connections-heading" className="font-display text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            AI connections &amp; routing
          </h2>
          <p className="mt-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
            Manage provider connections, active models, per-operation routing, and usage transparency.
          </p>
        </div>
        <div
          className="inline-flex items-center gap-2 rounded-lg border border-pcc-line bg-pcc-canvas px-3 py-1.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
          aria-label="Current active AI routing summary"
        >
          <AtelierStatusBadge
            tone={
              activeSummary.state === 'ready'
                ? 'canon'
                : activeSummary.state === 'needs-attention'
                  ? 'belief'
                  : activeSummary.state === 'offline'
                    ? 'danger'
                    : 'neutral'
            }
            label={activeSummary.providerLabel}
          />
          <span className="text-pcc-muted dark:text-pcc-dark-muted">· {activeSummary.modelLabel}</span>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="AI settings sections"
        className={`${ATELIER_SEGMENT_GROUP} w-full`}
      >
        {AI_SETTINGS_TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              id={`ai-settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`ai-settings-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`${ATELIER_SEGMENT_TAB(isSelected)} min-h-9 sm:text-sm`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={error} />
      )}
      {message && (
        <AtelierAsyncBanner tone="canon" phaseLabel={message} />
      )}
      {oauthState.phase !== 'idle' && (
        <div data-oauth-phase={oauthState.phase}>
          <AtelierAsyncBanner
            tone="action"
            phaseLabel={oauthState.message}
            actions={
              <>
                {oauthState.phase === 'waiting-authorization' && (
                  <>
                    <button
                      type="button"
                      className={SETTINGS_BUTTON_CLASS}
                      onClick={() => void oauthControllerRef.current?.triggerCheck()}
                    >
                      Check status now
                    </button>
                    <button
                      type="button"
                      className={SETTINGS_BUTTON_CLASS}
                      onClick={() => oauthControllerRef.current?.cancel()}
                    >
                      Stop waiting
                    </button>
                  </>
                )}
                {oauthState.phase === 'timed-out' && (
                  <button
                    type="button"
                    className={SETTINGS_BUTTON_CLASS}
                    onClick={() => void refresh(false)}
                  >
                    Check status
                  </button>
                )}
                {oauthState.phase === 'catalog-unavailable' && (
                  <button
                    type="button"
                    className={SETTINGS_BUTTON_CLASS}
                    disabled={busy}
                    onClick={() => {
                      void refreshModels('chatgpt-plan').then((models) => {
                        if (catalogPhasesRef.current['chatgpt-plan'] === 'fresh') {
                          setOAuthState({
                            phase: 'ready',
                            message: `ChatGPT connected and ready (${models.length} verified model${models.length === 1 ? '' : 's'} loaded).`,
                          });
                        }
                      });
                    }}
                  >
                    Retry Catalog
                  </button>
                )}
              </>
            }
          />
        </div>
      )}
      {loading && (
        <p role="status" aria-live="polite" className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
          Loading connection status…
        </p>
      )}

      {status && (
        <>
          <div
            id="ai-settings-panel-overview"
            role="tabpanel"
            aria-labelledby="ai-settings-tab-overview"
            hidden={activeTab !== 'overview'}
            className="space-y-3"
          >
            <div className="pcc-reference-surface rounded-lg p-3 text-xs">
              <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Active Routing</p>
              <p className="mt-1 text-pcc-secondary dark:text-pcc-dark-secondary">{activeSummary.detail}</p>
            </div>

            {!status.localPersonalConnectionsAvailable && (
              <AtelierAsyncBanner
                tone="belief"
                phaseLabel="Personal provider connections are unavailable in this environment."
              />
            )}

            <section aria-labelledby="connection-list-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 id="connection-list-heading" className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Available connections
                </h3>
                <button
                  type="button"
                  className={SETTINGS_BUTTON_CLASS}
                  disabled={loading || busy}
                  onClick={() => void refresh(false)}
                >
                  Refresh status
                </button>
              </div>
              {connections.map(connection => (
                <ConnectionCard
                  key={connection.id}
                  connection={connection}
                  selected={preferences?.defaultConnectionId === connection.id}
                  observedCount={status.usage.observedByConnection[connection.id]}
                  catalogPhase={catalogPhases[connection.id]}
                  localPersonalConnectionsAvailable={status.localPersonalConnectionsAvailable}
                  loading={loading}
                  busy={busy}
                  geminiKeyInput={apiKey}
                  openAiKeyInput={openAiApiKey}
                  onGeminiKeyInputChange={setApiKey}
                  onOpenAiKeyInputChange={setOpenAiApiKeyInput}
                  onRefreshModels={(id) => void refreshModels(id)}
                  onSaveGeminiKey={(event) => {
                    event.preventDefault();
                    void submitSessionKeyAndVerify({
                      connectionId: 'gemini-personal',
                      path: '/gemini-key',
                      keyValue: apiKey,
                      clearInput: () => setApiKey(''),
                      label: 'Gemini API key',
                      fallbackError: 'Could not save the Gemini key.',
                    });
                  }}
                  onRemoveGeminiKey={() => void clearSessionKey('/gemini-key', 'Gemini key removed.', 'Could not remove the Gemini key.')}
                  onSaveOpenAiKey={(event) => {
                    event.preventDefault();
                    void submitSessionKeyAndVerify({
                      connectionId: 'openai-api',
                      path: '/openai-api-key',
                      keyValue: openAiApiKey,
                      clearInput: () => setOpenAiApiKeyInput(''),
                      label: 'OpenAI API key',
                      fallbackError: 'Could not save the OpenAI API key.',
                    });
                  }}
                  onRemoveOpenAiKey={() => void clearSessionKey('/openai-api-key', 'OpenAI API key removed from this server session.', 'Could not remove the OpenAI API key.')}
                  onAuthorizeChatGpt={() => void authorizeChatGpt()}
                  onDisconnectChatGpt={() => void disconnectChatGpt()}
                />
              ))}
            </section>
          </div>

          <div
            id="ai-settings-panel-models"
            role="tabpanel"
            aria-labelledby="ai-settings-tab-models"
            hidden={activeTab !== 'models'}
            className="pcc-canon-surface space-y-3 rounded-xl p-4"
          >
            <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Models &amp; defaults</h3>
            {preferences && (
              <ModelPreferencesSection
                connections={connections}
                preferences={preferences}
                catalogPhases={catalogPhases}
                busy={busy}
                onChangeDefaultConnection={(id) => void changeDefaultConnection(id)}
                onSavePreferences={(next) => void savePreferences(next)}
                onSaveChatGptModelPreference={(modelId) => {
                  if (!modelId) return;
                  void savePreferences({
                    ...preferences,
                    preferredTextModelsByConnection: { ...preferences.preferredTextModelsByConnection, 'chatgpt-plan': modelId },
                    preferredReasoningLevelsByConnection: { ...preferences.preferredReasoningLevelsByConnection, 'chatgpt-plan': 'default' },
                  });
                }}
                onSaveChatGptReasoningPreference={(level) => void savePreferences({
                  ...preferences,
                  preferredReasoningLevelsByConnection: { ...preferences.preferredReasoningLevelsByConnection, 'chatgpt-plan': level },
                })}
              />
            )}
            <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Models are available only when listed by the selected account. Advanced capabilities are enabled only when supported by documented evidence.
            </p>
          </div>

          <div
            id="ai-settings-panel-overrides"
            role="tabpanel"
            aria-labelledby="ai-settings-tab-overrides"
            hidden={activeTab !== 'overrides'}
            className="pcc-canon-surface space-y-3 rounded-xl p-4"
          >
            <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Operation overrides</h3>
            <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Route individual writing, analysis, sync, or diagnostic operations to a specific verified connection and model without changing your global default.
            </p>
            {preferences && (
              <OperationOverridesSection
                connections={connections}
                preferences={preferences}
                catalogPhases={catalogPhases}
                busy={busy}
                onChangeOverride={(operation, connectionId) => void changeOverride(operation, connectionId)}
                onClearOverride={(operation) => void clearOverride(operation)}
                onSelectOverrideModel={(operation, modelId) => void selectOverrideModel(operation, modelId)}
                onSelectOverrideReasoning={(operation, level) => void selectOverrideReasoning(operation, level)}
              />
            )}
          </div>

          <div
            hidden={activeTab !== 'embeddings'}
          >
            <EmbeddingsSearchSettingsTab project={project} />
          </div>

          <div
            id="ai-settings-panel-usage"
            role="tabpanel"
            aria-labelledby="ai-settings-tab-usage"
            hidden={activeTab !== 'usage'}
            className="pcc-canon-surface space-y-4 rounded-xl p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="usage-heading" className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Usage &amp; limits
              </h3>
              <button
                type="button"
                className={SETTINGS_BUTTON_CLASS}
                disabled={loading || busy}
                onClick={() => void refresh(false)}
              >
                Refresh status
              </button>
            </div>

            <div className="pcc-reference-surface rounded-lg p-3 text-sm">
              {status.usage.quota.state === 'known' ? (
                <p className="text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">
                  Remaining quota:{' '}
                  {typeof status.usage.quota.remaining === 'number'
                    ? status.usage.quota.remaining
                    : 'Not reported'}
                  {status.usage.quota.resetsAt
                    ? ` · resets ${new Date(status.usage.quota.resetsAt).toLocaleString()}`
                    : ''}
                </p>
              ) : (
                <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
                  Quota is unknown. External provider account limits are not directly exposed to this app.
                </p>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                Observed requests this server session
              </h4>
              <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                {connections.map((conn) => (
                  <div
                    key={conn.id}
                    className="flex items-center justify-between rounded-lg border border-pcc-line bg-pcc-canvas/55 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/55"
                  >
                    <dt className="font-medium text-pcc-ink dark:text-pcc-dark-ink">
                      {CONNECTION_LABELS[conn.id]}
                    </dt>
                    <dd className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                      {typeof status.usage.observedByConnection[conn.id] === 'number'
                        ? status.usage.observedByConnection[conn.id]
                        : 0}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="space-y-2 border-t border-pcc-line pt-3 dark:border-pcc-dark-line" data-testid="operation-center-history">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                Unified Operation Center History
              </h4>
              {operationHistory.length > 0 ? (
                <ul className="space-y-1.5 text-xs">
                  {operationHistory.slice(0, 10).map((op) => (
                    <li
                      key={op.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/55 px-3 py-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/55"
                    >
                      <div className="min-w-0">
                        <AtelierStatusBadge tone="neutral" label={op.category ?? 'ai'} className="mr-1.5 uppercase" />
                        <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">{op.label}</span>
                        <span className="ml-2 text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                          {formatOperationProgress(op)}
                        </span>
                        {op.recoveryHint && (
                          <p className="mt-0.5 text-[11px] font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                            {op.recoveryHint}
                          </p>
                        )}
                      </div>
                      {onDismissOperation && (
                        <button
                          type="button"
                          onClick={() => onDismissOperation(op.id)}
                          className={`${ATELIER_BTN_QUIET} min-h-7 px-2 py-0.5 text-[11px]`}
                        >
                          Dismiss
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  No recent AI, indexing, backup, or R2 operations recorded in this browser session yet.
                </p>
              )}
            </div>

            <p className="text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
              All AI operations enforce server-side concurrency limits and token budgets before calling any provider. ChatGPT plan requests run single-attempt only with no automatic retry and no cross-provider billing fallback.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
