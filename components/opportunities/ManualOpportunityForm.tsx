/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { OpportunityProposalInput } from '../../lib/narrative/opportunityProposals';
import { ATELIER_BTN_PRIMARY } from '../ui/AtelierPrimitives';

interface ManualOpportunityFormProps {
  projectRevision: number;
  fieldClass: string;
  onCreate: (input: OpportunityProposalInput, expectedRevision: number) => void;
}

const ManualOpportunityForm: React.FC<ManualOpportunityFormProps> = ({
  projectRevision,
  fieldClass,
  onCreate,
}) => {
  const [description, setDescription] = useState('');
  const [sourceRefs, setSourceRefs] = useState('');
  const [rationale, setRationale] = useState('');
  const [benefit, setBenefit] = useState('');
  const [tradeOff, setTradeOff] = useState('');
  const [assumptions, setAssumptions] = useState('');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onCreate(
      {
        description,
        sourceRefs: sourceRefs.split('\n'),
        rationale,
        benefit,
        tradeOff,
        assumptions: assumptions.split('\n'),
        origin: 'user',
      },
      projectRevision
    );
    setDescription('');
    setSourceRefs('');
    setRationale('');
    setBenefit('');
    setTradeOff('');
    setAssumptions('');
  };

  return (
    <form onSubmit={submit} className="pcc-canon-surface space-y-2.5 rounded-xl p-3.5 text-pcc-ink dark:text-pcc-dark-ink">
      <h4 className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">Record a manual opportunity</h4>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Suggestion</span>
        <textarea required value={description} onChange={(event) => setDescription(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
          Source references <span className="text-pcc-muted dark:text-pcc-dark-muted">(one project ID or reference per line)</span>
        </span>
        <textarea value={sourceRefs} onChange={(event) => setSourceRefs(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Rationale</span>
        <textarea required value={rationale} onChange={(event) => setRationale(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Potential benefit</span>
        <textarea required value={benefit} onChange={(event) => setBenefit(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Trade-off</span>
        <textarea required value={tradeOff} onChange={(event) => setTradeOff(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
          Assumptions <span className="text-pcc-muted dark:text-pcc-dark-muted">(one per line)</span>
        </span>
        <textarea value={assumptions} onChange={(event) => setAssumptions(event.target.value)} className={fieldClass} rows={2} />
      </label>
      <button type="submit" className={ATELIER_BTN_PRIMARY}>
        Save as pending idea
      </button>
    </form>
  );
};

export default ManualOpportunityForm;
