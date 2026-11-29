/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { HydrationWriteGate } from '../../lib/projectController';
import type { CreativeProject } from '../../shared/types';
import { triggerProjectBackupDownload } from '../../lib/workspace/projectExports';

export interface StorageConflictAlert {
  type: 'conflict' | 'quota' | 'error';
  message: string;
  projectId: string;
  conflictingProject?: CreativeProject;
}

export interface StorageAlertBannerProps {
  storageAlert: StorageConflictAlert | null;
  hydrationGate: HydrationWriteGate;
  statusNotification: string | null;
  onReloadFromStorage: (prefer?: 'prefer-idb') => void;
  onForceOverwriteStorage: () => void;
  onExportBackupJson: () => void;
  onDismissStorageAlert: () => void;
  onDismissStatusNotification: () => void;
  canUndo?: boolean;
  undoLabel?: string;
  onUndo?: () => void;
}

const StorageAlertBanner: React.FC<StorageAlertBannerProps> = ({
  storageAlert,
  hydrationGate,
  statusNotification,
  onReloadFromStorage,
  onForceOverwriteStorage,
  onExportBackupJson,
  onDismissStorageAlert,
  onDismissStatusNotification,
  canUndo = false,
  undoLabel,
  onUndo,
}) => {
  const dismissStatusRef = React.useRef(onDismissStatusNotification);

  React.useEffect(() => {
    dismissStatusRef.current = onDismissStatusNotification;
  }, [onDismissStatusNotification]);

  React.useEffect(() => {
    if (!statusNotification) return;
    const timeout = window.setTimeout(() => dismissStatusRef.current(), 8_000);
    return () => window.clearTimeout(timeout);
  }, [statusNotification]);

  const visibleStorageAlert = hydrationGate === 'pending' ? null : storageAlert;

  return (
    <>
      {visibleStorageAlert && (
        <div
          role="alert"
          aria-label="Storage conflict or quota alert"
          className="z-40 flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b border-pcc-stale-ink/35 bg-pcc-stale px-4 py-2.5 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
        >
          <span className="font-medium">
            <span aria-hidden="true" className="mr-1.5">◐</span>
            {visibleStorageAlert.message}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {visibleStorageAlert.type === 'conflict' && (
              <>
                <button
                  type="button"
                  onClick={() => onReloadFromStorage('prefer-idb')}
                  className="rounded-md bg-pcc-action px-2.5 py-1 font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
                >
                  Reload Latest from Storage
                </button>
                <button
                  type="button"
                  onClick={onForceOverwriteStorage}
                  className="rounded-md border border-pcc-control bg-pcc-surface px-2.5 py-1 font-semibold text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
                >
                  Keep My Version (Overwrite)
                </button>
              </>
            )}
            {visibleStorageAlert.type === 'error' && hydrationGate === 'blocked-read-error' && (
              <button
                type="button"
                onClick={() => onReloadFromStorage()}
                className="rounded-md bg-pcc-action px-2.5 py-1 font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
              >
                Retry Storage Read
              </button>
            )}
            <button
              type="button"
              onClick={onExportBackupJson}
              className="rounded-md border border-pcc-control bg-pcc-surface px-2.5 py-1 font-medium text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
            >
              Export Backup JSON
            </button>
            {visibleStorageAlert.conflictingProject && (
              <button
                type="button"
                onClick={() => {
                  const conflictProj = visibleStorageAlert.conflictingProject!;
                  triggerProjectBackupDownload(
                    conflictProj,
                    `r${conflictProj.revision}-stored-copy`
                  );
                }}
                className="rounded-md border border-pcc-control bg-pcc-surface px-2.5 py-1 font-medium text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat"
              >
                Export Stored Copy
              </button>
            )}
            <button
              type="button"
              onClick={onDismissStorageAlert}
              className="px-1.5 py-1 font-medium underline-offset-2 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {statusNotification && (
        <div
          className="pointer-events-auto fixed bottom-20 left-3 right-3 z-[1850] xl:left-auto xl:right-4 xl:w-full xl:max-w-md"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3 rounded-lg border border-pcc-control bg-pcc-surface px-4 py-2.5 text-xs text-pcc-ink shadow-lg dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink">
            <span className="font-medium">{statusNotification}</span>
            <div className="flex shrink-0 items-center gap-1">
              {canUndo && onUndo && (
                <button
                  type="button"
                  onClick={() => {
                    onUndo();
                    onDismissStatusNotification();
                  }}
                  title={undoLabel ? `Undo: ${undoLabel}` : 'Undo last change'}
                  className="min-h-9 rounded-md border border-pcc-control bg-pcc-mat px-2.5 py-1 text-xs font-semibold text-pcc-ink hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-mat dark:text-pcc-dark-ink"
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={onDismissStatusNotification}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-ink"
                aria-label="Dismiss status notification"
              >
                &times;
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default StorageAlertBanner;
