/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { NarrativeRecords } from '../../../shared/narrativeTypes';
import {
  ATELIER_BTN_SECONDARY,
  AtelierAsyncBanner,
} from '../../ui/AtelierPrimitives';

interface EvidenceAuditSectionProps {
  revision: number;
  sources: NarrativeRecords['sources'];
  proposals: NonNullable<NarrativeRecords['proposals']>;
  claims: NarrativeRecords['claims'];
  issuesCount: number;
  audit: NarrativeRecords['audit'];
  exportReport: (format: 'json' | 'md') => void;
}

export const EvidenceAuditSection: React.FC<EvidenceAuditSectionProps> = ({
  revision,
  sources,
  proposals,
  claims,
  issuesCount,
  audit,
  exportReport,
}) => (
  <section className="pcc-canon-surface space-y-3 rounded-xl p-4">
    <h2 className="text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">Evidence &amp; Audit</h2>
    <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
      Revision {revision} · {sources.length} sources · {claims.length} evidence claims · {issuesCount} registered issues
    </p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => exportReport('json')}>
        Export report (.json)
      </button>
      <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => exportReport('md')}>
        Export report (.md)
      </button>
    </div>
    {sources.map((source) => (
      <details key={source.id} className="border-t border-pcc-line pt-3 dark:border-pcc-dark-line">
        <summary className="cursor-pointer font-medium text-pcc-ink dark:text-pcc-dark-ink">
          Source: {source.filename ?? source.id} · {source.retention === 'original-and-extracted' ? 'original file retained' : 'extracted text only'}
        </summary>
        <dl className="grid gap-2 py-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">Type</dt>
            <dd className="text-pcc-ink dark:text-pcc-dark-ink">{source.mediaType ?? 'Unknown'}</dd>
          </div>
          <div>
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">Original byte length</dt>
            <dd className="text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">{source.byteLength?.toLocaleString() ?? 'Unknown'}</dd>
          </div>
          <div className="break-all">
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">SHA-256</dt>
            <dd className="font-mono text-xs text-pcc-ink dark:text-pcc-dark-ink">{source.digest}</dd>
          </div>
          <div>
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">Parser version</dt>
            <dd className="text-pcc-ink dark:text-pcc-dark-ink">{source.parserVersion ?? 'Unknown'}</dd>
          </div>
          <div>
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">Extracted characters</dt>
            <dd className="text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">{source.text.length.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="font-medium text-pcc-muted dark:text-pcc-dark-muted">Original bytes</dt>
            <dd className="text-pcc-ink dark:text-pcc-dark-ink">{source.originalBytesBase64 ? 'Included in project and full backup' : 'Not included; extracted text and evidence retained'}</dd>
          </div>
        </dl>
        {source.analysisCoverage && (
          <div className="space-y-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
            <p>Analysis {source.analysisCoverage.complete ? 'complete' : 'incomplete'} · {source.analysisCoverage.scope} scope · {source.analysisCoverage.processedSpans.length} processed ranges · {source.analysisCoverage.failedSegments} unprocessed or failed segments · {source.analysisCoverage.calls} calls</p>
            <p>Categories: {source.analysisCoverage.categories.join(', ') || 'none'}</p>
            {source.analysisCoverage.instruction && <p>Import guidance: {source.analysisCoverage.instruction}</p>}
          </div>
        )}
        {source.blocks.length > 0 && (
          <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
            {source.blocks.length} source blocks · {source.blocks.filter((block) => block.kind === 'heading').length} headings preserved with offsets
          </p>
        )}
      </details>
    ))}
    {proposals.length > 0 && (
      <section aria-labelledby="import-proposals-heading" className="space-y-3 border-t border-pcc-line pt-3 dark:border-pcc-dark-line">
        <h3 id="import-proposals-heading" className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Imported findings and proposals ({proposals.length})
        </h3>
        <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
          Confirmed proposals were accepted during import. Pending and rejected items remain in this record for review.
        </p>
        {proposals.filter((proposal) => proposal.category === 'other').length > 0 && (
          <AtelierAsyncBanner
            tone="belief"
            phaseLabel={`${proposals.filter((proposal) => proposal.category === 'other').length} unclassified findings retained for review. This does not assert semantic completeness.`}
          />
        )}
        {proposals.map((proposal) => (
          <article key={proposal.id} className="space-y-1.5 rounded-lg border border-pcc-line bg-pcc-canvas/50 p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
            <h4 className="font-medium text-pcc-ink dark:text-pcc-dark-ink">
              {proposal.label} · {proposal.kind} · {proposal.category} · {proposal.epistemicKind ?? 'epistemic class unknown'} · {proposal.approval}
            </h4>
            {proposal.detail && <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">{proposal.detail}</p>}
            <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">{proposal.rationale}</p>
            <blockquote className="pcc-reference-surface pcc-editorial whitespace-pre-wrap break-words rounded-md p-2.5 text-sm">
              {proposal.evidence.excerpt}
              <span className="mt-1 block font-sans text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                Characters {proposal.evidence.start}–{proposal.evidence.end} · {proposal.evidence.sourceId.slice(0, 8)} · {proposal.evidence.version}
              </span>
            </blockquote>
          </article>
        ))}
      </section>
    )}
    {claims.map((claim) => (
      <details key={claim.id} className="border-t border-pcc-line pt-2 dark:border-pcc-dark-line">
        <summary className="cursor-pointer font-medium text-pcc-ink dark:text-pcc-dark-ink">
          {claim.targetId} · {claim.approval} · {claim.freshness}
        </summary>
        <p className="mt-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary">{claim.rationale}</p>
        {claim.anchors.map((anchor, index) => (
          <blockquote className="pcc-reference-surface pcc-editorial mt-2 whitespace-pre-wrap break-words rounded-md p-2.5 text-sm" key={index}>
            {anchor.excerpt}
            <span className="mt-1 block font-sans text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
              Characters {anchor.start}–{anchor.end} · {anchor.sourceId.slice(0, 8)} · {anchor.version}
            </span>
          </blockquote>
        ))}
      </details>
    ))}
    {audit.length === 0 && <p className="text-sm text-pcc-muted dark:text-pcc-dark-muted">No manuscript audit entries yet.</p>}
    <ol className="space-y-2">
      {audit.slice().reverse().map((event) => (
        <li key={event.id} className="break-words border-t border-pcc-line pt-2 dark:border-pcc-dark-line">
          <details>
            <summary className="cursor-pointer text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink pcc-tabular">
              {event.reason} · r{event.baseRevision} → r{event.resultRevision}
            </summary>
            <p className="mt-1 text-sm text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
              {new Date(event.time).toLocaleString()} · {event.before ?? 'No manuscript'} → {event.after ?? 'No manuscript'}
            </p>
            {event.artifact && (
              <blockquote className="pcc-reference-surface pcc-editorial mt-2 whitespace-pre-wrap rounded-md p-2.5 text-sm">
                {event.artifact.excerpt}
              </blockquote>
            )}
          </details>
        </li>
      ))}
    </ol>
  </section>
);
