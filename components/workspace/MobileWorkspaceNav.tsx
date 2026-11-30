/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { MobileWorkspaceTab } from '../../lib/controller/useWorkspaceNavigation';

export interface MobileWorkspaceNavProps {
  mobileTab: MobileWorkspaceTab;
  pendingDecisionCount: number;
  onSelectMobileTab: (tab: MobileWorkspaceTab) => void;
}

export const MobileWorkspaceNav: React.FC<MobileWorkspaceNavProps> = ({
  mobileTab,
  pendingDecisionCount,
  onSelectMobileTab,
}) => {
  const tabs: ReadonlyArray<readonly [MobileWorkspaceTab, string]> = [
    ['decisions', `Inbox (${pendingDecisionCount})`],
    ['graph', 'Belief Graph'],
    ['inspector', 'Inspector'],
    ['output', 'Output'],
  ];

  return (
    <nav
      aria-label="Mobile workspace panels"
      className="shrink-0 border-t border-pcc-line bg-pcc-surface px-2 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface xl:hidden"
    >
      <div className="grid grid-cols-4 gap-1">
        {tabs.map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => onSelectMobileTab(tabKey)}
            aria-current={mobileTab === tabKey ? 'page' : undefined}
            className={`min-h-11 rounded-md px-1 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
              mobileTab === tabKey
                ? 'bg-pcc-canvas text-pcc-action dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink'
                : 'text-pcc-muted dark:text-pcc-dark-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
};
