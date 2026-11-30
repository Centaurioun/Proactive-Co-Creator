/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  createAiTicketAuthority,
  type AiTicketAuthority,
  type InFlightTicketsMap,
} from '../projectController';
import type { GenerationMode } from '../../shared/types';

export function useAiTicketState() {
  const [inFlightTickets, setInFlightTickets] = useState<InFlightTicketsMap>({});
  const [cancelRequestedTicketKeys, setCancelRequestedTicketKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [aiTicketAuthority] = useState<AiTicketAuthority>(() =>
    createAiTicketAuthority((nextTickets) => {
      setInFlightTickets(nextTickets);
      setCancelRequestedTicketKeys((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set(prev);
        for (const key of prev) {
          if (!(key in nextTickets)) {
            next.delete(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    })
  );
  const aiTicketAuthorityRef = useRef<AiTicketAuthority>(aiTicketAuthority);
  const [analysisErrors, setAnalysisErrors] = useState<Record<string, string | null>>({});
  const [clarificationErrors, setClarificationErrors] = useState<Record<string, string | null>>({});
  const [galleryErrors, setGalleryErrors] = useState<
    Record<string, Record<GenerationMode, string | null>>
  >({});

  useEffect(
    () => () => {
      aiTicketAuthorityRef.current?.invalidateAll();
    },
    []
  );

  return {
    inFlightTickets,
    cancelRequestedTicketKeys,
    setCancelRequestedTicketKeys,
    aiTicketAuthorityRef,
    analysisErrors,
    setAnalysisErrors,
    clarificationErrors,
    setClarificationErrors,
    galleryErrors,
    setGalleryErrors,
  };
}
