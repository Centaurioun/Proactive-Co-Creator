/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  proseFontStack,
  readBrowserCompanionState,
  readBrowserDisclosurePreference,
  readProseTypographyPreference,
  writeBrowserCompanionState,
  writeBrowserDisclosurePreference,
  writeProseTypographyPreference,
  type CompanionPaneState,
  type ProseTypographyPreference,
  type WorkspaceDisclosureMode,
} from '../workspacePreference';

export function useWorkspacePreferences() {
  const [disclosureMode, setDisclosureMode] = useState<WorkspaceDisclosureMode>(
    readBrowserDisclosurePreference
  );
  const [companionState, setCompanionState] = useState<CompanionPaneState>(
    readBrowserCompanionState
  );
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [prosePreference, setProsePreference] = useState<ProseTypographyPreference>(
    readProseTypographyPreference
  );
  const [companionSwapped, setCompanionSwapped] = useState<boolean>(false);
  const [showCommandPalette, setShowCommandPalette] = useState<boolean>(false);

  useEffect(() => {
    writeBrowserDisclosurePreference(disclosureMode);
  }, [disclosureMode]);

  useEffect(() => {
    writeBrowserCompanionState(companionState);
  }, [companionState]);

  useEffect(() => {
    writeProseTypographyPreference(prosePreference);
  }, [prosePreference]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    document.body.style.backgroundColor = isDarkMode ? '#151717' : '#f5f2ea';
  }, [isDarkMode]);

  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const proseCssVariables = useMemo(
    () =>
      ({
        '--pcc-prose-font': proseFontStack(prosePreference.font),
        '--pcc-prose-size': `${prosePreference.fontSizePx}px`,
        '--pcc-prose-lh': String(prosePreference.lineHeight),
        '--pcc-prose-measure': `${prosePreference.measureCh}ch`,
      }) as React.CSSProperties,
    [prosePreference]
  );

  return {
    disclosureMode,
    setDisclosureMode,
    companionState,
    setCompanionState,
    isDarkMode,
    setIsDarkMode,
    prosePreference,
    setProsePreference,
    companionSwapped,
    setCompanionSwapped,
    showCommandPalette,
    setShowCommandPalette,
    proseCssVariables,
  };
}
