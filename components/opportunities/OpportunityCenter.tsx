import React, { useMemo } from 'react';
import type { OpportunityProposal } from '../../shared/narrativeTypes';
import type { CreativeProject } from '../../shared/types';
import type { OpportunityProposalStatus, OpportunityProposalInput } from '../../lib/narrative/opportunityProposals';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import AiOpportunityExplorer from './AiOpportunityExplorer';
import ManualOpportunityForm from './ManualOpportunityForm';
import OpportunityList from './OpportunityList';

import { ATELIER_INPUT } from '../ui/AtelierPrimitives';

interface OpportunityCenterProps {
  project?: CreativeProject;
  projectId: string;
  projectRevision: number;
  proposals: OpportunityProposal[];
  aiConfigured?: boolean;
  onCreate: (input: OpportunityProposalInput, expectedRevision: number) => void;
  onCreateBatch?: (inputs: OpportunityProposalInput[], expectedRevision: number) => void;
  onTransition: (id: string, status: OpportunityProposalStatus, expectedRevision: number) => void;
  onSendToChangeReview?: (proposal: OpportunityProposal) => void;
}

const fieldClass = `${ATELIER_INPUT} text-xs py-1.5`;

export default function OpportunityCenter({
  project,
  projectId,
  projectRevision,
  proposals,
  aiConfigured = false,
  onCreate,
  onCreateBatch,
  onTransition,
  onSendToChangeReview,
}: OpportunityCenterProps) {
  const ordered = useMemo(
    () =>
      proposals
        .filter((proposal) => proposal.projectId === projectId)
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)),
    [proposals, projectId]
  );

  const sections = useMemo(() => (project ? manuscriptSections(project) : []), [project]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-pcc-canvas p-4 space-y-4 dark:bg-pcc-dark-canvas">
      <header>
        <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
          Creative Opportunities
        </h3>
        <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          Optional story-improvement suggestions kept separate from diagnostics. Saving, staging, or accepting never changes your graph or manuscript until you explicitly send an idea to Change Review.
        </p>
      </header>

      {project && (
        <AiOpportunityExplorer
          key={project.id}
          project={project}
          projectRevision={projectRevision}
          sections={sections}
          existingProposals={ordered}
          aiConfigured={aiConfigured}
          fieldClass={fieldClass}
          onCreate={onCreate}
          onCreateBatch={onCreateBatch}
        />
      )}

      <ManualOpportunityForm
        key={projectId}
        projectRevision={projectRevision}
        fieldClass={fieldClass}
        onCreate={onCreate}
      />

      <OpportunityList
        ordered={ordered}
        projectRevision={projectRevision}
        onTransition={onTransition}
        onSendToChangeReview={onSendToChangeReview}
      />
    </div>
  );
}
