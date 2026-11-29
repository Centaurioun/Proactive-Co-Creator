/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ProviderHubStatus } from '../../server/providers/contracts';

export type ChatGptOAuthPhase =
  | 'idle'
  | 'waiting-authorization'
  | 'loading-models'
  | 'ready'
  | 'catalog-unavailable'
  | 'timed-out';

export interface ChatGptOAuthState {
  phase: ChatGptOAuthPhase;
  message: string;
  error?: string;
}

export interface OAuthCoordinationMessage {
  senderId: string;
  phase: ChatGptOAuthPhase;
  message: string;
  error?: string;
}

export interface OAuthCoordinationBus {
  publish: (msg: OAuthCoordinationMessage) => void;
  subscribe: (listener: (msg: OAuthCoordinationMessage) => void) => () => void;
}

export const OAUTH_COORDINATION_CHANNEL_NAME = 'pcc:chatgpt-oauth-coordination';

export interface OAuthPollingControllerDeps {
  fetchStatus: () => Promise<ProviderHubStatus>;
  refreshChatGptCatalog: () => Promise<{ ok: boolean; modelCount?: number; error?: string }>;
  onStateChange: (state: ChatGptOAuthState) => void;
  onStatusObserved?: (status: ProviderHubStatus) => void;
  pollIntervalMs?: number;
  maxDurationMs?: number;
  now?: () => number;
  setIntervalFn?: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearIntervalFn?: (handle: ReturnType<typeof setInterval>) => void;
  coordinationBus?: OAuthCoordinationBus;
}

export interface OAuthPollingController {
  start: () => void;
  triggerCheck: () => Promise<void>;
  cancel: () => void;
  dispose: () => void;
  getState: () => ChatGptOAuthState;
}

export function createChatGptOAuthPollingController(
  deps: OAuthPollingControllerDeps
): OAuthPollingController {
  const pollIntervalMs = deps.pollIntervalMs ?? 2_000;
  const maxDurationMs = deps.maxDurationMs ?? 120_000;
  const now = deps.now ?? (() => Date.now());
  const setIntervalFn = deps.setIntervalFn ?? ((fn, ms) => globalThis.setInterval(fn, ms));
  const clearIntervalFn = deps.clearIntervalFn ?? ((handle) => globalThis.clearInterval(handle));
  const senderId = `oauth-tab-${Math.random().toString(36).slice(2, 10)}`;

  let epoch = 0;
  let startedAt = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let checkInFlight = false;
  let disposed = false;
  let state: ChatGptOAuthState = { phase: 'idle', message: '' };
  let activeBroadcastChannel: BroadcastChannel | null = null;
  let unsubscribeBus: (() => void) | null = null;

  const closeCoordination = () => {
    if (unsubscribeBus) {
      unsubscribeBus();
      unsubscribeBus = null;
    }
    if (activeBroadcastChannel) {
      try {
        activeBroadcastChannel.close();
      } catch {
        // ignore close errors
      }
      activeBroadcastChannel = null;
    }
  };

  const stopTimer = () => {
    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }
  };

  const broadcastPhase = (next: ChatGptOAuthState) => {
    const msg: OAuthCoordinationMessage = {
      senderId,
      phase: next.phase,
      message: next.message,
      ...(next.error ? { error: next.error } : {}),
    };
    if (deps.coordinationBus) {
      deps.coordinationBus.publish(msg);
      return;
    }
    if (activeBroadcastChannel) {
      try {
        activeBroadcastChannel.postMessage(msg);
      } catch {
        // ignore broadcast errors
      }
    }
  };

  const publish = (next: ChatGptOAuthState, broadcast = false) => {
    if (disposed) return;
    state = next;
    deps.onStateChange(next);
    if (broadcast) {
      broadcastPhase(next);
    }
  };

  const handleSiblingMessage = (msg: OAuthCoordinationMessage) => {
    if (disposed || msg.senderId === senderId) return;
    if (state.phase !== 'waiting-authorization' && state.phase !== 'loading-models') {
      return;
    }
    if (msg.phase === 'loading-models') {
      // A sibling tab claimed the single catalog refresh; stop redundant status polling in this tab.
      stopTimer();
      epoch += 1;
      checkInFlight = false;
      publish({ phase: 'loading-models', message: msg.message }, false);
    } else if (
      msg.phase === 'ready' ||
      msg.phase === 'catalog-unavailable' ||
      msg.phase === 'idle'
    ) {
      stopTimer();
      epoch += 1;
      checkInFlight = false;
      publish(
        {
          phase: msg.phase,
          message: msg.message,
          ...(msg.error ? { error: msg.error } : {}),
        },
        false
      );
      closeCoordination();
    }
  };

  const openCoordination = () => {
    closeCoordination();
    if (deps.coordinationBus) {
      unsubscribeBus = deps.coordinationBus.subscribe(handleSiblingMessage);
      return;
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(OAUTH_COORDINATION_CHANNEL_NAME);
        (ch as unknown as { unref?: () => void }).unref?.();
        ch.onmessage = (ev: MessageEvent<OAuthCoordinationMessage>) => {
          if (ev?.data && typeof ev.data === 'object') {
            handleSiblingMessage(ev.data);
          }
        };
        activeBroadcastChannel = ch;
      } catch {
        activeBroadcastChannel = null;
      }
    }
  };

  const triggerCheck = async (): Promise<void> => {
    if (disposed || state.phase !== 'waiting-authorization' || checkInFlight) {
      return;
    }

    const activeEpoch = epoch;
    if (now() - startedAt >= maxDurationMs) {
      stopTimer();
      publish({
        phase: 'timed-out',
        message:
          'Still waiting for authorization. Finish signing in within the opened tab, then click Check status.',
      });
      closeCoordination();
      return;
    }

    checkInFlight = true;
    try {
      const hubStatus = await deps.fetchStatus();
      if (disposed || activeEpoch !== epoch) return;

      deps.onStatusObserved?.(hubStatus);
      const chatGptConn = hubStatus.connections.find((c) => c.id === 'chatgpt-plan');
      if (chatGptConn?.state !== 'connected') {
        if (now() - startedAt >= maxDurationMs) {
          stopTimer();
          publish({
            phase: 'timed-out',
            message:
              'Still waiting for authorization. Finish signing in within the opened tab, then click Check status.',
          });
          closeCoordination();
        }
        return;
      }

      // Server verified connected: stop polling and perform exactly ONE targeted catalog refresh.
      stopTimer();
      publish(
        {
          phase: 'loading-models',
          message: 'ChatGPT connected. Loading your account’s available models…',
        },
        true
      );

      const catalogResult = await deps.refreshChatGptCatalog();
      if (disposed || activeEpoch !== epoch) return;

      if (catalogResult.ok) {
        const count = catalogResult.modelCount ?? 0;
        publish(
          {
            phase: 'ready',
            message:
              count > 0
                ? `ChatGPT connected and ready (${count} verified model${count === 1 ? '' : 's'} loaded).`
                : 'ChatGPT connected and ready. No eligible text models were listed for this account.',
          },
          true
        );
      } else {
        publish(
          {
            phase: 'catalog-unavailable',
            message:
              'ChatGPT is connected, but the model catalog could not be loaded. Use Retry Catalog below.',
            error: catalogResult.error,
          },
          true
        );
      }
      closeCoordination();
    } catch {
      // Transient status poll error while waiting: keep bounded polling until deadline.
      if (!disposed && activeEpoch === epoch && now() - startedAt >= maxDurationMs) {
        stopTimer();
        publish({
          phase: 'timed-out',
          message:
            'Still waiting for authorization. Check the local server connection and click Check status.',
        });
        closeCoordination();
      }
    } finally {
      checkInFlight = false;
    }
  };

  const start = () => {
    if (disposed) return;
    stopTimer();
    openCoordination();
    epoch += 1;
    startedAt = now();
    checkInFlight = false;
    publish({
      phase: 'waiting-authorization',
      message:
        'Waiting for authorization in the opened tab. This screen will update automatically once sign-in finishes.',
    });
    timer = setIntervalFn(() => {
      void triggerCheck();
    }, pollIntervalMs);
  };

  const cancel = () => {
    stopTimer();
    epoch += 1;
    checkInFlight = false;
    publish({ phase: 'idle', message: '' }, true);
    closeCoordination();
  };

  const dispose = () => {
    disposed = true;
    stopTimer();
    closeCoordination();
    epoch += 1;
    checkInFlight = false;
  };

  return {
    start,
    triggerCheck,
    cancel,
    dispose,
    getState: () => state,
  };
}
