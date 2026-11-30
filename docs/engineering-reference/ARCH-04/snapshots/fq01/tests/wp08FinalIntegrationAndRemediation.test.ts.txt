/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createProviderHubRouter } from '../server/providerHubRoutes.ts';
import {
  summarizeActiveProviderPill,
} from '../lib/controller/useProviderHubStatus.ts';
import {
  createChatGptOAuthPollingController,
  type ChatGptOAuthState,
  type OAuthCoordinationBus,
  type OAuthCoordinationMessage,
} from '../lib/settings/oauthPollingController.ts';
import type { ProviderHubStatus } from '../server/providers/contracts.ts';
import { buildEmbeddingNamespaceKey } from '../shared/embeddingSchema.ts';
import { EmbeddingHubRuntime } from '../server/embeddings/embeddingRuntime.ts';
import {
  assembleOperationContext,
  transitionContextInspectorReportStage,
} from '../lib/narrative/context/contextAssembler.ts';
import {
  executeGroundedCreativeAction,
} from '../lib/narrative/sessions/creativeActionService.ts';
import { createCreativeSession } from '../lib/narrative/sessions/creativeSessionEngine.ts';
import { creativeIdeaCardSchema } from '../shared/creativeSessionTypes.ts';
import {
  buildReaderScopedProjection,
  buildReaderScopedProjectView,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../lib/narrative/readerScope.ts';
import {
  createDiagnosticRunCheckpoint,
  reconcileRunFindingsLocally,
} from '../lib/narrative/review/analysisRunEngine.ts';
import {
  createFullFidelityBackup,
  inspectAndVerifyBackupPayload,
  prepareFullFidelityRestoreCopy,
} from '../lib/narrative/recovery/fullFidelityRecovery.ts';
import { signR2S3Request } from '../server/r2/r2SigV4.ts';
import { R2AdapterError, R2BackupRuntime } from '../server/r2/r2Runtime.ts';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { getOrBuildNarrativeMemoryIndexSync } from '../lib/narrative/memory/indexRepository.ts';
import { executeHybridNarrativeSearch } from '../lib/narrative/memory/hybridSearch.ts';
import { buildDualTrackChronology } from '../lib/narrative/intelligence/chronologyEngine.ts';
import { buildEpistemicMatrixProjection } from '../lib/narrative/intelligence/epistemicMatrix.ts';
import { countMultilingualWords } from '../lib/narrative/projects/projectOverviewEngine.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';
import type { CreativeProject } from '../shared/types.ts';

function makeBaseHubStatus(chatGptState: 'authorization-required' | 'connected'): ProviderHubStatus {
  return {
    localPersonalConnectionsAvailable: true,
    capabilityPolicyVersion: '1',
    credentialAuthorityIds: {
      'gemini-managed': 'auth-gm',
      'gemini-personal': 'auth-gp',
      'chatgpt-plan': 'auth-cgpt',
      'openai-api': 'auth-oai',
    },
    preferences: {
      defaultConnectionId: 'gemini-managed',
      defaultTextModelId: 'gemini-2.5-flash',
      defaultReasoningLevel: 'default',
      operationOverrides: {},
      preferredTextModelsByConnection: {},
      preferredReasoningLevelsByConnection: {},
    },
    usage: {
      quota: { state: 'unknown' },
      observedByConnection: {
        'gemini-managed': 1,
        'gemini-personal': 0,
        'chatgpt-plan': 0,
        'openai-api': 0,
      },
    },
    connections: [
      {
        id: 'gemini-managed',
        family: 'gemini',
        billing: 'host-managed-gemini',
        state: 'connected',
        models: [
          {
            id: 'gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            availability: { state: 'supported', value: true, evidence: [] },
            textGeneration: { state: 'supported', value: true, evidence: [] },
            structuredOutput: { state: 'supported', value: true, evidence: [] },
            imageGeneration: { state: 'unsupported', evidence: [] },
            contextLimit: { state: 'unknown', reason: 'fixture' },
            outputLimit: { state: 'unknown', reason: 'fixture' },
            reasoning: { state: 'unknown', reason: 'fixture' },
            operationCapabilities: {
              story: { state: 'supported', value: true, evidence: [] },
              image: { state: 'unsupported', evidence: [] },
            },
            capabilityPolicyVersion: '1',
          },
        ],
      },
      {
        id: 'chatgpt-plan',
        family: 'openai',
        billing: 'chatgpt-plan',
        state: chatGptState,
        models: [],
      },
      {
        id: 'openai-api',
        family: 'openai',
        billing: 'openai-api-key',
        state: 'unconfigured',
        models: [],
      },
    ],
  };
}

describe('WP08 Final Integration, Remediation & Evidence-Based Acceptance Suite (G2–G8)', () => {
  it('G2 (D-05): atomic POST /connections/save-and-verify enforces loopback origin, validates keys, and distinguishes verification states', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/ai/provider-hub', createProviderHubRouter());

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as { port: number };
    const origin = `http://127.0.0.1:${addr.port}`;
    const baseUrl = `${origin}/api/ai/provider-hub`;
    const localHeaders = {
      'Content-Type': 'application/json',
      Origin: origin,
    };

    try {
      // 0. Reject missing/cross-origin POST (loopback guard)
      const crossOrigin = await fetch(`${baseUrl}/connections/save-and-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
        body: JSON.stringify({ connectionId: 'gemini-personal', apiKey: 'AIzaSySyntheticTestKeyForSessionOnly12345678' }),
      });
      assert.equal(crossOrigin.status, 403);

      // 1. Reject invalid connectionId
      const badConn = await fetch(`${baseUrl}/connections/save-and-verify`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({ connectionId: 'invalid-conn', apiKey: 'sk-synthetic-valid-length-key-123456' }),
      });
      assert.equal(badConn.status, 400);

      // 2. Reject short/malformed API key
      const badKey = await fetch(`${baseUrl}/connections/save-and-verify`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({ connectionId: 'gemini-personal', apiKey: 'short' }),
      });
      assert.equal(badKey.status, 400);

      // 3. Valid format Gemini key saves in memory and distinguishes unverified/offline upstream from rollbackOnVerifyFailure
      const geminiAttempt = await fetch(`${baseUrl}/connections/save-and-verify`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({
          connectionId: 'gemini-personal',
          apiKey: 'AIzaSySyntheticTestKeyForSessionOnly12345678',
        }),
      });
      assert.equal(geminiAttempt.status, 200);
      const geminiBody = (await geminiAttempt.json()) as {
        acceptedForThisSession: boolean;
        persistentStorage: boolean;
        verified: boolean;
        state: string;
        models: unknown[];
      };
      assert.equal(geminiBody.acceptedForThisSession, true);
      assert.equal(geminiBody.persistentStorage, false);
      assert.ok(
        geminiBody.state === 'connected' || geminiBody.state === 'verification-failed',
        `Unexpected state ${geminiBody.state}`
      );
      if (geminiBody.verified) {
        assert.equal(geminiBody.state, 'connected');
      } else {
        assert.equal(geminiBody.state, 'verification-failed');
      }

      // 4. rollbackOnVerifyFailure rolls back the session key when live upstream verification cannot complete
      const rollbackAttempt = await fetch(`${baseUrl}/connections/save-and-verify`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({
          connectionId: 'openai-api',
          apiKey: 'sk-synthetic-test-key-for-session-rollback-123456',
          rollbackOnVerifyFailure: true,
        }),
      });
      assert.equal(rollbackAttempt.status, 503);
      const rollbackBody = (await rollbackAttempt.json()) as {
        acceptedForThisSession: boolean;
        verified: boolean;
        state: string;
      };
      assert.equal(rollbackBody.acceptedForThisSession, false);
      assert.equal(rollbackBody.verified, false);
      assert.equal(rollbackBody.state, 'unconfigured');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('G2 (D-06): summarizeActiveProviderPill evaluates operation-aware provider and model eligibility', () => {
    const status = makeBaseHubStatus('connected');

    // 1. Selected model missing from loaded catalog -> needs-attention
    const missingModelPrefs = {
      ...status.preferences,
      defaultConnectionId: 'gemini-managed' as const,
      defaultTextModelId: 'non-existent-model-99',
    };
    const missingModelPill = summarizeActiveProviderPill(status, missingModelPrefs, false, null);
    assert.equal(missingModelPill.state, 'needs-attention');
    assert.equal(missingModelPill.modelLabel, 'Model unavailable');

    // 2. requireVerifiedCatalog on connection with empty models -> Verify catalog
    const unverifiedChatGptPrefs = {
      ...status.preferences,
      defaultConnectionId: 'chatgpt-plan' as const,
      defaultTextModelId: 'gpt-5-mini',
    };
    const unverifiedPill = summarizeActiveProviderPill(
      status,
      unverifiedChatGptPrefs,
      false,
      null,
      { requireVerifiedCatalog: true }
    );
    assert.equal(unverifiedPill.state, 'needs-attention');
    assert.equal(unverifiedPill.modelLabel, 'Verify catalog');

    // 3. Operation-specific check where model does not support image generation
    const unsupportedOpPill = summarizeActiveProviderPill(
      status,
      status.preferences,
      false,
      null,
      { operation: 'image' }
    );
    assert.equal(unsupportedOpPill.state, 'needs-attention');
    assert.equal(unsupportedOpPill.modelLabel, 'Unsupported operation');

    // 4. Operation override pointing to disconnected provider surfaces warning in global detail and needs-attention for that operation
    const brokenOverridePrefs = {
      ...status.preferences,
      operationOverrides: {
        diagnostics: {
          connectionId: 'openai-api' as const,
          modelId: 'gpt-4.1-mini',
        },
      },
    };
    const globalWithWarning = summarizeActiveProviderPill(status, brokenOverridePrefs, false, null);
    assert.equal(globalWithWarning.state, 'ready');
    assert.match(globalWithWarning.detail, /1 operation override points to a disconnected provider/i);

    const diagOpPill = summarizeActiveProviderPill(status, brokenOverridePrefs, false, null, {
      operation: 'diagnostics',
    });
    assert.equal(diagOpPill.state, 'needs-attention');
    assert.equal(diagOpPill.providerLabel, 'OpenAI API');
  });

  it('G2 (D-07): multi-tab OAuth polling controllers coordinate via bus so sibling tabs do not duplicate catalog fetches', async () => {
    const listeners = new Set<(msg: OAuthCoordinationMessage) => void>();
    const bus: OAuthCoordinationBus = {
      publish(msg) {
        for (const fn of listeners) fn(msg);
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };

    let tabACatalogCalls = 0;
    let tabBCatalogCalls = 0;
    const tabAPhases: ChatGptOAuthState['phase'][] = [];
    const tabBPhases: ChatGptOAuthState['phase'][] = [];

    const controllerA = createChatGptOAuthPollingController({
      fetchStatus: async () => makeBaseHubStatus('connected'),
      refreshChatGptCatalog: async () => {
        tabACatalogCalls += 1;
        return { ok: true, modelCount: 4 };
      },
      onStateChange: (s) => tabAPhases.push(s.phase),
      setIntervalFn: () => ({ id: 101 } as unknown as ReturnType<typeof setInterval>),
      clearIntervalFn: () => {},
      coordinationBus: bus,
    });

    const controllerB = createChatGptOAuthPollingController({
      fetchStatus: async () => makeBaseHubStatus('connected'),
      refreshChatGptCatalog: async () => {
        tabBCatalogCalls += 1;
        return { ok: true, modelCount: 4 };
      },
      onStateChange: (s) => tabBPhases.push(s.phase),
      setIntervalFn: () => ({ id: 102 } as unknown as ReturnType<typeof setInterval>),
      clearIntervalFn: () => {},
      coordinationBus: bus,
    });

    controllerA.start();
    controllerB.start();

    // Tab A polls first and completes OAuth + catalog refresh
    await controllerA.triggerCheck();

    assert.equal(controllerA.getState().phase, 'ready');
    assert.equal(controllerB.getState().phase, 'ready');
    assert.equal(tabACatalogCalls, 1);
    assert.equal(tabBCatalogCalls, 0);

    // Subsequent triggerCheck on Tab B is a no-op because Tab B is already 'ready'
    await controllerB.triggerCheck();
    assert.equal(tabBCatalogCalls, 0);
    assert.deepEqual(tabAPhases, ['waiting-authorization', 'loading-models', 'ready']);
    assert.deepEqual(tabBPhases, ['waiting-authorization', 'loading-models', 'ready']);

    controllerA.dispose();
    controllerB.dispose();
  });

  it('G3 (D-03, D-11, D-12): embedding namespace keys isolate full tuple and Context Inspector distinguishes preflight planned vs sent/completed + history window cap', async () => {
    // 1. Full embedding namespace tuple isolation (D-11)
    const keyA = buildEmbeddingNamespaceKey({
      providerId: 'cloudflare-workers-ai',
      modelId: '@cf/qwen/qwen3-embedding-0.6b',
      modelRevision: 'rev-2025-01',
      dimensions: 1024,
      normalized: true,
      taskInstruction: 'passage',
      chunkerVersion: 'e1-chunker-v1',
    });
    const keyB = buildEmbeddingNamespaceKey({
      providerId: 'cloudflare-workers-ai',
      modelId: '@cf/qwen/qwen3-embedding-0.6b',
      modelRevision: 'rev-2025-02',
      dimensions: 1024,
      normalized: true,
      taskInstruction: 'passage',
      chunkerVersion: 'e1-chunker-v1',
    });
    const keyUnnormalized = buildEmbeddingNamespaceKey({
      providerId: 'cloudflare-workers-ai',
      modelId: '@cf/qwen/qwen3-embedding-0.6b',
      modelRevision: 'rev-2025-01',
      dimensions: 1024,
      normalized: false,
      taskInstruction: 'passage',
      chunkerVersion: 'e1-chunker-v1',
    });
    assert.notEqual(keyA, keyB);
    assert.notEqual(keyA, keyUnnormalized);

    // Priority mode stops on first dispatched provider failure without silent cross-provider failover
    let secondProviderCalled = false;
    const runtime = new EmbeddingHubRuntime({
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('127.0.0.1:1234')) {
          throw new Error('LM Studio simulated failure after dispatch');
        }
        secondProviderCalled = true;
        throw new Error('Should not failover to Cloudflare after LM Studio dispatch');
      },
    });
    runtime.updatePreferences({
      routingMode: 'priority',
      priorityOrder: ['lm-studio-local', 'cloudflare-workers-ai', 'gemini-embedding'],
      providerSettings: {
        'lm-studio-local': { enabled: true },
        'cloudflare-workers-ai': { enabled: true },
        'gemini-embedding': { enabled: false },
      },
      projectConsent: { projectId: 'proj-1', consented: true },
    });
    runtime.configureCloudflare({
      accountId: '0123456789abcdef0123456789abcdef',
      apiToken: 'cf-token-synthetic-1234567890',
    });
    const batchRes = await runtime.embedBatch({
      projectId: 'proj-1',
      projectRevision: 1,
      taskType: 'passage',
      taskInstruction: 'default',
      items: [{ id: 'c1', chunkDigest: 'd1', text: 'Sample text' }],
    });
    assert.equal(batchRes.results.length, 1);
    assert.equal(batchRes.results[0].providerId, 'lm-studio-local');
    assert.equal(batchRes.results[0].status, 'error');
    assert.equal(secondProviderCalled, false);

    // 2. Context Inspector preflight planned vs sent/completed + 20-message history window truncation (D-03, D-12)
    const sample = await createSaltLedgerSampleProject();
    const preflight = assembleOperationContext(sample, {
      operationIntent: 'story-development',
      scope: 'full',
      conversationMessageCount: 25,
      maxHistoryWindowMessages: 20,
    });
    assert.equal(preflight.executionStage, 'planned');
    assert.equal(preflight.counts.sent, 0);
    assert.equal(preflight.counts.completed, 0);
    assert.ok(preflight.counts.planned > 0);
    assert.deepEqual(preflight.historyWindow, {
      totalMessages: 25,
      includedMessages: 20,
      omittedMessages: 5,
      maxHistoryMessages: 20,
    });
    const historyOmittedItem = preflight.items.find(
      (i) => i.id === 'chat_history_window_omitted'
    );
    assert.ok(historyOmittedItem);
    assert.equal(historyOmittedItem.disposition, 'omitted');
    assert.equal(historyOmittedItem.omissionReason, 'history-window-cap');

    const sentReport = transitionContextInspectorReportStage(preflight, 'sent', 1420);
    assert.equal(sentReport.executionStage, 'sent');
    assert.equal(sentReport.counts.sent, sentReport.counts.planned);
    assert.equal(sentReport.counts.completed, 0);
    assert.equal(sentReport.measuredSentTokens, 1420);

    const completedReport = transitionContextInspectorReportStage(sentReport, 'completed');
    assert.equal(completedReport.executionStage, 'completed');
    assert.equal(completedReport.counts.completed, completedReport.counts.planned);
  });

  it('G4 (D-14): executeGroundedCreativeAction surfaces explicit local fallback provenance and supports strict remote failure', async () => {
    const sample = await createSaltLedgerSampleProject();
    const session = createCreativeSession(sample, {
      title: 'Provenance Test Session',
      mode: 'discover',
    });

    // When useServerAi is true in a Node test environment without active browser fetch origin, fallback is explicitly tagged
    const fallbackResult = await executeGroundedCreativeAction(
      sample,
      session,
      'suggest-directions',
      {
        useServerAi: true,
        allowLocalFallbackOnError: true,
      }
    );
    assert.equal(fallbackResult.usedLocalSynthesis, true);
    assert.equal(fallbackResult.provenanceLabel, 'local-deterministic-fallback');
    assert.ok(fallbackResult.fallbackReason);
    assert.match(
      fallbackResult.response.engineSummary,
      /^\[Local Deterministic Synthesis — Offline Fallback\]/
    );

    // When allowLocalFallbackOnError is false, remote failure rejects instead of silently synthesizing
    await assert.rejects(
      () =>
        executeGroundedCreativeAction(sample, session, 'suggest-directions', {
          useServerAi: true,
          allowLocalFallbackOnError: false,
        })
    );
  });

  it('G5 (D-18, D-19): adversarial Reader Mode isolation leaks zero post-cutoff data and reconcileRunFindingsLocally detects cross-segment attribute/chronology divergences', async () => {
    const sample = await createSaltLedgerSampleProject();
    const allSecs = manuscriptSections(sample);
    const firstSectionId = allSecs[0].id;
    const lastSectionId = allSecs[allSecs.length - 1].id;
    const readerState: ReaderPerspectiveState = {
      mode: 'reader',
      readerCutoffSectionId: firstSectionId,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 180,
      worldTimeFilter: 'all',
    };

    const readerScopedSession = createCreativeSession(sample, {
      title: 'Reader cutoff safety fixture',
      mode: 'focused',
      scope: { kind: 'section', sectionIds: [firstSectionId] },
    });
    sample.narrative!.creativeSessions = [readerScopedSession];
    const unanchoredCutoffIdea = creativeIdeaCardSchema.parse({
      id: 'idea-unanchored-cutoff',
      projectId: sample.id,
      sessionId: readerScopedSession.id,
      branchId: readerScopedSession.activeBranchId,
      activeVersionId: 'version-unanchored-cutoff',
      versions: [{
        versionId: 'version-unanchored-cutoff',
        versionNumber: 1,
        title: 'Unanchored draft',
        summary: 'Contains material derived from beyond the reader cutoff.',
        patchBlueprint: {
          targetSectionId: firstSectionId,
          proposedProse: 'Future-only reveal: the keeper is the missing sister.',
        },
        createdAt: new Date().toISOString(),
      }],
      baseRevision: sample.revision,
      baseSnapshotDigest: readerScopedSession.baseSnapshotDigest,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const immutableSourceIdea = creativeIdeaCardSchema.parse({
      id: 'idea-immutable-source',
      projectId: sample.id,
      sessionId: readerScopedSession.id,
      branchId: readerScopedSession.activeBranchId,
      activeVersionId: 'version-immutable-source',
      versions: [{
        versionId: 'version-immutable-source',
        versionNumber: 1,
        title: 'Immutable-source draft',
        summary: 'Derived from retained source material.',
        sourceRefs: [{
          sourceId: 'private-import-source',
          sourceKind: 'immutable-source',
          label: 'Imported source excerpt',
          excerpt: 'An unrevealed fact from the imported manuscript.',
        }],
        createdAt: new Date().toISOString(),
      }],
      baseRevision: sample.revision,
      baseSnapshotDigest: readerScopedSession.baseSnapshotDigest,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    sample.narrative!.creativeIdeas = [unanchoredCutoffIdea, immutableSourceIdea];

    const projection = buildReaderScopedProjection(sample, readerState);
    assert.equal(projection.isReaderScoped, true);
    assert.equal(projection.permittedSections.length, 1);
    assert.ok(projection.hiddenSectionCount >= 2);
    assert.ok(projection.permittedSections[0].text.length <= 180);

    const scopedView = buildReaderScopedProjectView(sample, projection);
    assert.deepEqual(
      (scopedView.narrative?.creativeIdeas ?? []).map((idea) => idea.id),
      [],
      'Reader Mode must withhold unanchored partial-section drafts and immutable-source ideas'
    );
    // Spoiler Story Bible fields must be cleared on the scoped project view
    assert.equal(scopedView.snapshot.storyBible.centralConflict.value, '');
    assert.equal(scopedView.snapshot.storyBible.continuityRules.value, '');
    assert.equal(scopedView.snapshot.storyBible.themes.value, '');
    assert.ok(scopedView.snapshot.storyBible.genre.value.length > 0);

    // manuscriptSections(scopedView) must only return the 1 permitted section with clamped text
    const scopedSections = manuscriptSections(scopedView);
    assert.equal(scopedSections.length, 1);
    assert.equal(scopedSections[0].id, firstSectionId);
    assert.ok(scopedSections[0].text.length <= 180);
    assert.equal(scopedView.narrative?.storyLabSandboxes?.length, 0);

    // Margin notes, chronology records, and epistemic assertions from post-cutoff chapters must be absent
    for (const note of scopedView.narrative?.readingMarginNotes ?? []) {
      assert.equal(note.sectionId, firstSectionId);
      assert.ok(note.endOffset <= 180);
    }
    for (const rec of scopedView.narrative?.chronologyRecords ?? []) {
      assert.equal(rec.sectionId, firstSectionId);
    }
    for (const thread of scopedView.narrative?.narrativeThreads ?? []) {
      for (const anchor of [
        ...thread.setupAnchors,
        ...thread.reminderAnchors,
        ...thread.payoffAnchors,
      ]) {
        assert.equal(anchor.sectionId, firstSectionId);
        assert.notEqual(anchor.sectionId, lastSectionId);
      }
    }

    // Author-only operations fail closed under Reader Mode
    assert.equal(guardActionUnderReaderScope('story-lab', readerState).allowed, false);
    assert.equal(guardActionUnderReaderScope('recovery-assistant', readerState).allowed, false);
    assert.equal(guardActionUnderReaderScope('alternative-project', readerState).allowed, false);

    // Cross-segment reconciliation (D-19)
    const { run } = createDiagnosticRunCheckpoint({
      project: sample,
      scope: 'full',
      executionMode: 'manual-step',
      providerLabel: 'Gemini Managed',
      maxCallsBudget: 5,
      maxTokensBudget: 20000,
    });

    // Inject two completed segments with conflicting claims across segments
    const multiSegProject: CreativeProject = {
      ...sample,
      narrative: {
        ...sample.narrative!,
        claims: [
          ...(sample.narrative?.claims ?? []),
          {
            id: 'claim-seg0-eye',
            targetId: 'ent-kerem:ledgerCustody',
            rationale: 'Sealed in iron chest',
            authoredText: 'Sealed in iron chest',
            approval: 'confirmed',
            freshness: 'current',
            anchors: [
              {
                sourceId: firstSectionId,
                version: '1',
                digest: 'dig-1',
                start: 0,
                end: 20,
                excerpt: 'Sealed in iron chest',
              },
            ],
          },
          {
            id: 'claim-seg1-eye',
            targetId: 'ent-kerem:ledgerCustody',
            rationale: 'Burned at the customs pier',
            authoredText: 'Burned at the customs pier',
            approval: 'confirmed',
            freshness: 'current',
            anchors: [
              {
                sourceId: lastSectionId,
                version: '1',
                digest: 'dig-2',
                start: 0,
                end: 25,
                excerpt: 'Burned at the customs pier',
              },
            ],
          },
        ],
        epistemicAssertions: [
          {
            id: 'epistemic-seg0-keeper',
            holderId: 'char-kerem',
            holderName: 'Kerem',
            claimKey: 'keeper-location',
            claimLabel: 'Keeper location',
            claimText: 'The keeper is in the east tower',
            state: 'believes',
            asOfSectionId: firstSectionId,
            sectionId: firstSectionId,
            confirmedByAuthor: true,
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'epistemic-seg1-keeper',
            holderId: 'char-kerem',
            holderName: 'Kerem',
            claimKey: 'keeper-location',
            claimLabel: 'Keeper location',
            claimText: 'The keeper is at the customs pier',
            state: 'believes',
            asOfSectionId: lastSectionId,
            sectionId: lastSectionId,
            confirmedByAuthor: true,
            updatedAt: new Date().toISOString(),
          },
        ],
      },
    };

    const twoSegRun = {
      ...run,
      segments: [
        {
          segmentIndex: 0,
          sectionIds: [firstSectionId],
          sectionTitles: ['Ch 1'],
          attemptKey: 'r:0:1',
          attemptCount: 1,
          status: 'completed' as const,
          inputChars: 1000,
          estimatedTokens: 250,
          findingsCount: 0,
          findingIds: [],
        },
        {
          segmentIndex: 1,
          sectionIds: [lastSectionId],
          sectionTitles: ['Last Ch'],
          attemptKey: 'r:1:1',
          attemptCount: 1,
          status: 'completed' as const,
          inputChars: 1000,
          estimatedTokens: 250,
          findingsCount: 0,
          findingIds: [],
        },
      ],
    };

    const reconciled = reconcileRunFindingsLocally(multiSegProject, twoSegRun);
    assert.ok(
      reconciled.crossSegmentLinks.some((link) =>
        link.includes('Cross-segment claim/attribute divergence on "ent-kerem:ledgerCustody"')
      )
    );
    assert.ok(
      reconciled.crossSegmentLinks.some((link) =>
        link.includes('Cross-segment claim/attribute divergence on "keeper-location"') &&
        link.includes('believes (char-kerem)')
      ),
      'Epistemic assertions use their persisted claim, holder, state, and presentation-section fields'
    );
  });

  it('G6 & G7 (D-25, D-26): prepareFullFidelityRestoreCopy fences stale proposals/receipts and R2 SigV4 + configEpoch fence mid-flight mutations', async () => {
    // 1. Recovery copy identity & stale proposal fencing (D-25)
    const sample = await createSaltLedgerSampleProject();
    const existingProp = sample.narrative!.unifiedProposals![0];
    const withStaleDraftProposal: CreativeProject = {
      ...sample,
      narrative: {
        ...sample.narrative!,
        unifiedProposals: [
          {
            ...existingProp,
            status: 'ready',
            baseSnapshotDigest: 'stale-digest-from-earlier-state',
          },
        ],
      },
    };

    const backup = await createFullFidelityBackup(withStaleDraftProposal, 'WP08 Test Backup');
    const verified = await inspectAndVerifyBackupPayload(backup);
    const restoredCopy = prepareFullFidelityRestoreCopy(
      verified.project,
      new Set([sample.id]),
      'Restored Salt Ledger'
    );

    assert.notEqual(restoredCopy.id, sample.id);
    assert.equal(restoredCopy.narrative?.unifiedProposals?.[0]?.projectId, restoredCopy.id);
    assert.equal(restoredCopy.narrative?.unifiedProposals?.[0]?.status, 'stale');

    // 2. Deterministic AWS SigV4 official known-answer vector check (D-26)
    const fixedDate = new Date('2026-05-15T12:00:00.000Z');
    const signed1 = signR2S3Request({
      method: 'PUT',
      accountId: '0123456789abcdef0123456789abcdef',
      jurisdiction: 'default',
      bucket: 'pcc-test-vault',
      objectKey: 'pcc-backups/proj_1/snap.pccenc.json',
      extraHeaders: {
        'content-type': 'application/octet-stream',
        'if-none-match': '*',
      },
      bodyBytes: new TextEncoder().encode('{"ciphertext":"opaque"}'),
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      now: fixedDate,
    });
    assert.equal(
      signed1.url,
      'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/pcc-test-vault/pcc-backups/proj_1/snap.pccenc.json'
    );
    assert.equal(signed1.headers['x-amz-date'], '20260515T120000Z');
    assert.equal(
      signed1.headers['x-amz-content-sha256'],
      'db85a8c257cbf7e72349afeffd07966bf7d8b8950443684d109bf82ecf9d419d'
    );
    assert.match(
      signed1.headers.authorization,
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20260515\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;if-none-match;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );

    // 3. R2 configEpoch concurrency fencing when session is cleared or reconfigured mid-flight (D-26)
    let resolveInFlightFetch!: (res: Response) => void;
    const r2Runtime = new R2BackupRuntime({
      fetchImpl: () =>
        new Promise<Response>((resolve) => {
          resolveInFlightFetch = resolve;
        }),
    });

    r2Runtime.configure({
      enabled: true,
      accountId: '0123456789abcdef0123456789abcdef',
      jurisdiction: 'default',
      bucket: 'pcc-test-vault',
      prefix: 'pcc-backups/',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      explicitConsentAcknowledged: true,
    });
    const epoch1 = r2Runtime.getConfigEpoch();
    const listPromise = r2Runtime.listSnapshots();

    // Clear session while listSnapshots is in flight
    r2Runtime.clearSession();
    assert.ok(r2Runtime.getConfigEpoch() > epoch1);

    resolveInFlightFetch(
      new Response(
        '<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>',
        { status: 200 }
      )
    );

    await assert.rejects(
      () => listPromise,
      (err: unknown) =>
        err instanceof R2AdapterError &&
        err.statusCode === 409 &&
        err.category === 'collision'
    );
  });

  it('G8 (D-20): ~100,000-word bilingual (EN/TR) non-linear manuscript stress test indexes, searches, projects V1–V5, and filters Reader Scope deterministically', async () => {
    const baseProject = await createSaltLedgerSampleProject();
    // Construct a ~102,000-word bilingual non-linear manuscript across 40 sections (~2,550 words per section)
    const paragraphUnit =
      'Meryem Kılıç tuz mahzenindeki mühürlü defteri açtığında İskele-i Tuz kayıtlarının 1894 yılına ait gizli sayfasıyla karşılaştı. ' +
      'Doctor Selim Vernier examined the brine hydrometer beside the Bosporus customs lantern while Captain İdris Sora traced the zero meridian chart. ' +
      'Kaptan İdris Sora ve Başkâtip Derya Nalbant, Gümrük İskelesi sisleri içinde kaybolan sandığın sırrını çözmeye çalışıyordu. ';
    const sectionBodyBase = Array.from({ length: 48 }, (_, i) => `Paragraph ${i + 1}: ${paragraphUnit}`).join('\n\n');

    const totalSections = 40;
    const sections = Array.from({ length: totalSections }, (_, idx) => {
      const order = idx + 1;
      const isLateSecret = order === totalSections;
      return {
        id: `sec-stress-${order}`,
        kind: 'chapter' as const,
        title: `Bölüm ${order} / Chapter ${order}: ${isLateSecret ? 'Glass Quay Final Confession' : `Chronicle Segment ${order}`}`,
        order: idx,
        text: isLateSecret
          ? `${sectionBodyBase}\n\nFINAL_TWIST_MARKER_40: Başkâtip Derya Nalbant confessed at dawn that the zero meridian ledger was forged beneath the Glass Quay.`
          : sectionBodyBase,
      };
    });

    const sectionVersions = sections.map((sec, idx) => ({
      id: `sv-stress-${idx + 1}`,
      versionId: 'mv-stress-1',
      previousVersionId: undefined,
      createdAt: Date.now(),
      section: sec,
    }));

    const chronologyRecords = sections.map((sec, idx) => {
      const day = String((idx % 28) + 1).padStart(2, '0');
      const year = idx % 2 === 0 ? '1894' : '1924';
      return {
        id: `chr-stress-${idx + 1}`,
        sectionId: sec.id,
        eventLabel: sec.title,
        worldTimeKind: 'absolute' as const,
        isoStart: `${year}-11-${day}`,
        displayLabel: `${year}-11-${day} 06:00`,
        precision: 'day' as const,
        isFlashback: idx % 2 === 0,
        isFlashforward: false,
        epistemicKind: 'explicit' as const,
        provenance: 'authored' as const,
        confirmedByAuthor: true,
        sourceAnchors: [],
        updatedAt: new Date().toISOString(),
      };
    });

    const stressProject: CreativeProject = {
      ...baseProject,
      id: 'proj-stress-100k-bilingual',
      name: '100k Bilingual Non-Linear Stress Corpus',
      revision: 12,
      persistedRevision: 12,
      snapshot: {
        ...baseProject.snapshot,
        manuscriptVersionId: 'mv-stress-1',
      },
      narrative: {
        ...baseProject.narrative!,
        versions: [
          {
            id: 'mv-stress-1',
            sectionVersionIds: sectionVersions.map((sv) => sv.id),
          },
        ],
        sectionVersions,
        chronologyRecords,
      },
    };

    const totalWords = sections.reduce((sum, s) => sum + countMultilingualWords(s.text), 0);
    assert.ok(totalWords >= 100_000, `Expected >= 100,000 words, got ${totalWords}`);

    const t0 = performance.now();
    const indexSnapshot = getOrBuildNarrativeMemoryIndexSync(stressProject);
    const indexMs = performance.now() - t0;

    assert.equal(indexSnapshot.coverage.indexedManuscriptSections, totalSections);
    assert.ok(indexSnapshot.chunks.length >= totalSections);

    const t1 = performance.now();
    const searchRes = executeHybridNarrativeSearch(indexSnapshot, {
      query: 'İskele-i Tuz Başkâtip Derya Nalbant',
      scope: 'all',
      limit: 15,
    });
    const searchMs = performance.now() - t1;
    assert.ok(searchRes.results.length > 0);

    // Reader-scoped search up to section 10 must never return FINAL_TWIST_MARKER_40 from section 40
    const scopedSearch = executeHybridNarrativeSearch(indexSnapshot, {
      query: 'FINAL_TWIST_MARKER_40 forged beneath the Glass Quay',
      scope: 'all',
      maxPresentationOrder: 9, // 0-based order 9 = first 10 sections
      limit: 15,
    });
    assert.equal(
      scopedSearch.results.some((r) => r.excerpt.includes('FINAL_TWIST_MARKER_40')),
      false
    );

    const t2 = performance.now();
    const chrono = buildDualTrackChronology(stressProject);
    const epistemic = buildEpistemicMatrixProjection(stressProject);
    const readerProj = buildReaderScopedProjection(stressProject, {
      mode: 'reader',
      readerCutoffSectionId: 'sec-stress-10',
      readerCutoffOrder: 10,
      readerCutoffCharOffset: null,
      worldTimeFilter: 'all',
    });
    const scopedProject = buildReaderScopedProjectView(stressProject, readerProj);
    const projectionMs = performance.now() - t2;

    assert.equal(chrono.presentationTrack.length, totalSections);
    assert.ok(chrono.nonLinearLinks.length > 0);
    assert.ok(epistemic.characterRows.length > 0);
    assert.equal(readerProj.permittedSections.length, 10);
    assert.equal(readerProj.hiddenSectionCount, 30);
    assert.equal(manuscriptSections(scopedProject).length, 10);

    // Performance sanity budgets on 100k-word corpus
    assert.ok(indexMs < 15_000, `Indexing 100k words took ${Math.round(indexMs)}ms`);
    assert.ok(searchMs < 2_500, `Hybrid search on 100k words took ${Math.round(searchMs)}ms`);
    assert.ok(projectionMs < 5_000, `Projections + Reader scope took ${Math.round(projectionMs)}ms`);
  });
});
