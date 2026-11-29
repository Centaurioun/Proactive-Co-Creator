import React from 'react';

export type AtelierSurfaceKind = 'canonical' | 'reference' | 'draft';

export type AtelierStatusTone = 'canon' | 'belief' | 'inference' | 'danger' | 'neutral' | 'action';

export const SURFACE_LABELS: Record<AtelierSurfaceKind, { label: string; glyph: string; className: string }> = {
  canonical: {
    label: 'Accepted Canon',
    glyph: '●',
    className: 'pcc-canon-surface rounded-xl',
  },
  reference: {
    label: 'Read-Only Reference',
    glyph: '◌',
    className: 'pcc-reference-surface rounded-xl',
  },
  draft: {
    label: 'Draft — Not Canonical',
    glyph: '◐',
    className: 'pcc-draft-surface rounded-xl',
  },
};

export const STATUS_TONE_META: Record<
  AtelierStatusTone,
  { glyph: string; className: string; defaultLabel: string }
> = {
  canon: {
    glyph: '●',
    defaultLabel: 'Canonical',
    className:
      'border border-[color:var(--accent-canon)]/35 bg-[var(--accent-canon-tint)] text-[var(--accent-canon)]',
  },
  belief: {
    glyph: '◐',
    defaultLabel: 'Warning / Stale',
    className:
      'border border-[color:var(--accent-belief)]/35 bg-[var(--accent-belief-tint)] text-[var(--accent-belief)]',
  },
  inference: {
    glyph: '◌',
    defaultLabel: 'AI / Inference',
    className:
      'border border-[color:var(--accent-inference)]/35 bg-[var(--accent-inference-tint)] text-[var(--accent-inference)]',
  },
  danger: {
    glyph: '◆',
    defaultLabel: 'Conflict / Critical',
    className:
      'border border-[color:var(--accent-danger)]/40 bg-[var(--accent-danger-tint)] text-[var(--accent-danger)]',
  },
  action: {
    glyph: '▸',
    defaultLabel: 'Active',
    className:
      'border border-[color:var(--accent-primary)]/40 bg-[var(--accent-primary-tint)] text-[var(--accent-primary)]',
  },
  neutral: {
    glyph: '○',
    defaultLabel: 'Neutral',
    className:
      'border border-[color:var(--border-hairline)] bg-[var(--bg-mat)] text-[var(--text-secondary)]',
  },
};

/* Reusable Accessible Control Tokens — Atelier Linen & Indigo Hybrid */
export const ATELIER_BTN_PRIMARY =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-pcc-action bg-pcc-action px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-pcc-action-contrast transition-colors hover:border-pcc-action-hover hover:bg-pcc-action-hover disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:border-pcc-dark-action-hover dark:hover:bg-pcc-dark-action-hover dark:focus-visible:ring-pcc-dark-focus';

export const ATELIER_BTN_SECONDARY =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-pcc-control bg-pcc-surface px-3 py-1.5 text-xs sm:text-sm font-medium text-pcc-ink transition-colors hover:bg-pcc-mat disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat dark:focus-visible:ring-pcc-dark-focus';

export const ATELIER_BTN_QUIET =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 py-1.5 text-xs sm:text-sm font-medium text-pcc-secondary transition-colors hover:border-pcc-line hover:bg-pcc-mat hover:text-pcc-ink disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:border-pcc-dark-line dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink dark:focus-visible:ring-pcc-dark-focus';

export const ATELIER_BTN_DANGER =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-pcc-danger-ink/45 bg-pcc-danger px-3 py-1.5 text-xs sm:text-sm font-semibold text-pcc-danger-ink transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-danger-ink/45 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink';

export const ATELIER_INPUT =
  'w-full rounded-md border border-pcc-control bg-pcc-surface px-3 py-2 text-sm text-pcc-ink placeholder:text-pcc-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus disabled:opacity-50 dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:placeholder:text-pcc-dark-muted dark:focus-visible:ring-pcc-dark-focus';

export const ATELIER_SELECT =
  'min-h-9 rounded-md border border-pcc-control bg-pcc-surface px-2.5 py-1.5 text-xs sm:text-sm font-medium text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus disabled:opacity-50 dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:focus-visible:ring-pcc-dark-focus';

export const ATELIER_SEGMENT_GROUP =
  'inline-flex flex-wrap items-center gap-1 rounded-lg border border-pcc-line bg-pcc-mat p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat';

export const ATELIER_SEGMENT_TAB = (active: boolean) =>
  `min-h-8 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
    active
      ? 'bg-pcc-surface text-pcc-action shadow-xs dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
      : 'text-pcc-secondary hover:text-pcc-ink dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink'
  }`;

export const AtelierStatusBadge: React.FC<{
  tone?: AtelierStatusTone;
  label: string;
  hideGlyph?: boolean;
  className?: string;
}> = ({ tone = 'neutral', label, hideGlyph = false, className = '' }) => {
  const meta = STATUS_TONE_META[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold leading-tight ${meta.className} ${className}`}
    >
      {!hideGlyph && <span aria-hidden="true">{meta.glyph}</span>}
      <span>{label}</span>
    </span>
  );
};

export const AtelierSurfacePanel: React.FC<{
  kind: AtelierSurfaceKind;
  surfaceLabel?: string;
  showSurfaceLabel?: boolean;
  className?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}> = ({
  kind,
  surfaceLabel,
  showSurfaceLabel = false,
  className = '',
  children,
  'data-testid': dataTestId,
}) => {
  const meta = SURFACE_LABELS[kind];
  const resolvedLabel = surfaceLabel ?? meta.label;
  return (
    <div
      data-surface-kind={kind}
      data-testid={dataTestId}
      className={`${meta.className} ${className}`}
    >
      {showSurfaceLabel && (
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-pcc-line/70 pb-1.5 text-[11px] font-semibold text-pcc-secondary dark:border-pcc-dark-line/70 dark:text-pcc-dark-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true">{meta.glyph}</span>
            <span>{resolvedLabel}</span>
          </span>
        </div>
      )}
      {children}
    </div>
  );
};

export const AtelierEmptyState: React.FC<{
  title: string;
  description: string;
  actions?: React.ReactNode;
  surface?: AtelierSurfaceKind;
  className?: string;
}> = ({ title, description, actions, surface = 'canonical', className = '' }) => (
  <AtelierSurfacePanel kind={surface} className={`p-5 ${className}`}>
    <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
      {title}
    </h3>
    <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
      {description}
    </p>
    {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
  </AtelierSurfacePanel>
);

export const AtelierAsyncBanner: React.FC<{
  phaseLabel: string;
  detail?: string;
  tone?: AtelierStatusTone;
  actions?: React.ReactNode;
  role?: 'status' | 'alert';
  className?: string;
}> = ({ phaseLabel, detail, tone = 'action', actions, role = 'status', className = '' }) => {
  const meta = STATUS_TONE_META[tone];
  return (
    <div
      role={role}
      aria-live={role === 'alert' ? 'assertive' : 'polite'}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${meta.className} ${className}`}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5 font-semibold">
          <span aria-hidden="true">{meta.glyph}</span>
          <span>{phaseLabel}</span>
        </div>
        {detail && <p className="text-[11px] opacity-90">{detail}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
};
