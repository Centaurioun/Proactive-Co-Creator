/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cancelOperationTicket } from './aiTicketCoordinator';
import {
  deriveTicketOperationActivities,
  filterOperationsForReaderScope,
  mergeReportedOperationActivity,
  persistOperationCenterHistory,
  restoreOperationCenterHistoryOnLaunch,
  type OperationActivityRecord,
  type OperationReportPayload,
  type ProjectActivityPayload,
} from './useOperationActivity';
import {
  isProjectActionLoading,
  type AiTicketAuthority,
  type InFlightTicketsMap,
} from '../projectController';
import { appendProjectLocalActivity } from '../workspacePreference';
import type { CreativeProject } from '../../shared/types';

export interface UseWorkspaceOperationsParams {
  activeProject: CreativeProject;
  activeProjectRef: React.MutableRefObject<CreativeProject>;
  inFlightTickets: InFlightTicketsMap;
  cancelRequestedTicketKeys: Set<string>;
  setCancelRequestedTicketKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  aiTicketAuthorityRef: React.MutableRefObject<AiTicketAuthority>;
  isReaderMode: boolean;
  setStatusNotification: (message: string | null) => void;
}

export function useWorkspaceOperations({
  activeProject,
  activeProjectRef,
  inFlightTickets,
  cancelRequestedTicketKeys,
  setCancelRequestedTicketKeys,
  aiTicketAuthorityRef,
  isReaderMode,
  setStatusNotification,
}: UseWorkspaceOperationsParams) {
  const [recordedOperations, setRecordedOperations] = useState<OperationActivityRecord[]>(() =>
    restoreOperationCenterHistoryOnLaunch()
  );

  useEffect(() => {
    persistOperationCenterHistory(recordedOperations);
  }, [recordedOperations]);

  const handleReportOperation = useCallback((op: OperationReportPayload) => {
    const now = Date.now();
    setRecordedOperations((prev) => {
      const existing = prev.find((item) => item.id === op.id && item.projectId === op.projectId);
      const nextRecord = mergeReportedOperationActivity(op, existing, now);
      return [
        nextRecord,
        ...prev.filter((item) => item.id !== op.id || item.projectId !== op.projectId),
      ].slice(0, 30);
    });
  }, []);

  const handleDismissOperation = useCallback((operationId: string) => {
    setRecordedOperations((prev) => prev.filter((item) => item.id !== operationId));
  }, []);

  const handleRecordProjectActivity = useCallback((activity: ProjectActivityPayload) => {
    appendProjectLocalActivity({
      projectId: activity.projectId,
      eventType: 'backup-created',
      summary: activity.summary,
      revision: activity.revision,
    });
  }, []);

  const ticketOperations = useMemo(
    () =>
      deriveTicketOperationActivities(
        inFlightTickets,
        activeProject.id,
        activeProject.revision,
        new Map(),
        cancelRequestedTicketKeys,
        0
      ),
    [inFlightTickets, activeProject.id, activeProject.revision, cancelRequestedTicketKeys]
  );

  const activeOperations = useMemo(() => {
    const projectRecorded = recordedOperations.filter(
      (op) =>
        op.projectId === activeProject.id &&
        (op.phase === 'running' ||
          op.phase === 'waiting' ||
          op.phase === 'interrupted' ||
          op.phase === 'uncertain' ||
          op.phase === 'failed')
    );
    return filterOperationsForReaderScope([...ticketOperations, ...projectRecorded], isReaderMode);
  }, [ticketOperations, recordedOperations, activeProject.id, isReaderMode]);

  const allOperationHistory = useMemo(
    () => filterOperationsForReaderScope([...ticketOperations, ...recordedOperations], isReaderMode),
    [ticketOperations, recordedOperations, isReaderMode]
  );

  const handleCancelActiveOperation = useCallback(
    (operationId: string) => {
      const authority = aiTicketAuthorityRef.current;
      if (!authority || !cancelOperationTicket(authority, operationId, activeProjectRef.current.id)) {
        setStatusNotification('That AI operation is no longer active.');
        return;
      }
      setCancelRequestedTicketKeys((prev) => {
        const next = new Set(prev);
        next.delete(operationId);
        return next;
      });
      setStatusNotification('Cancel requested for active AI operation.');
    },
    [activeProjectRef, aiTicketAuthorityRef, setCancelRequestedTicketKeys, setStatusNotification]
  );

  const isGraphLoading = isProjectActionLoading(inFlightTickets, activeProject.id, 'analyze');
  const isClarificationsLoading =
    isGraphLoading || isProjectActionLoading(inFlightTickets, activeProject.id, 'clarify');
  const isBatchLoading = isProjectActionLoading(inFlightTickets, activeProject.id, 'batch');
  const isGenerating = isProjectActionLoading(inFlightTickets, activeProject.id, 'generate');
  const isPolishingPrompt = isProjectActionLoading(inFlightTickets, activeProject.id, 'polish');

  return {
    activeOperations,
    allOperationHistory,
    handleReportOperation,
    handleDismissOperation,
    handleRecordProjectActivity,
    handleCancelActiveOperation,
    isGraphLoading,
    isClarificationsLoading,
    isBatchLoading,
    isGenerating,
    isPolishingPrompt,
  };
}
