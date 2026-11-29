import React from 'react';

interface IconProps {
  className?: string;
}

const SvgIcon: React.FC<IconProps & { children: React.ReactNode }> = ({
  className = 'h-4 w-4',
  children,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {children}
  </svg>
);

export const Activity: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></SvgIcon>
);
export const AlertTriangle: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></SvgIcon>
);
export const Archive: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="21 8 21 21 3 21 3 8" /><rect x="1" y="3" width="22" height="5" /><line x1="10" y1="12" x2="14" y2="12" /></SvgIcon>
);
export const ArrowRightLeft: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="17 2 21 6 17 10" /><line x1="3" y1="6" x2="21" y2="6" /><polyline points="7 22 3 18 7 14" /><line x1="21" y1="18" x2="3" y2="18" /></SvgIcon>
);
export const BookOpen: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></SvgIcon>
);
export const Compass: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></SvgIcon>
);
export const Dna: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M4 4c4 4 12 4 16 0" /><path d="M4 20c4-4 12-4 16 0" /><path d="M6 8c3 3 9 3 12 0" /><path d="M6 16c3-3 9-3 12 0" /></SvgIcon>
);
export const Download: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></SvgIcon>
);
export const Eye: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></SvgIcon>
);
export const Flame: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M12 2c1 4 6 6 6 12a6 6 0 1 1-12 0c0-3 2-5 3-7 0 2 1 3 3 3 0-3 0-6 0-8z" /></SvgIcon>
);
export const FlaskConical: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M10 2v7.31L4.8 18.6A2 2 0 0 0 6.53 21.5h10.94a2 2 0 0 0 1.73-2.9L14 9.31V2" /><line x1="8.5" y1="2" x2="15.5" y2="2" /><line x1="7" y1="15" x2="17" y2="15" /></SvgIcon>
);
export const FolderGit2: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z" /><circle cx="12" cy="13" r="2" /><path d="M14 13h3" /><path d="M7 13h3" /></SvgIcon>
);
export const GitBranch: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><line x1="6" y1="3" x2="6" y2="15" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M18 9a9 9 0 0 1-9 9" /></SvgIcon>
);
export const GitCompare: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="18" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M13 6h3a2 2 0 0 1 2 2v7" /><path d="M11 18H8a2 2 0 0 1-2-2V9" /></SvgIcon>
);
export const GitFork: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="12" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><circle cx="18" cy="6" r="3" /><path d="M18 9v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9" /><line x1="12" y1="12" x2="12" y2="15" /></SvgIcon>
);
export const GitMerge: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="18" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M6 21V9a9 9 0 0 0 9 9" /></SvgIcon>
);
export const History: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><polyline points="3 3 3 8 8 8" /><polyline points="12 7 12 12 16 14" /></SvgIcon>
);
export const KeyRound: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="7.5" cy="15.5" r="4.5" /><path d="m21 2-9.6 9.6" /><path d="m15.5 7.5 3 3L22 7l-3-3" /></SvgIcon>
);
export const Layers: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></SvgIcon>
);
export const Link2: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M9 17H7A5 5 0 0 1 7 7h2" /><path d="M15 7h2a5 5 0 1 1 0 10h-2" /><line x1="8" y1="12" x2="16" y2="12" /></SvgIcon>
);
export const Lock: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></SvgIcon>
);
export const LockOpen: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></SvgIcon>
);
export const Plus: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></SvgIcon>
);
export const RefreshCw: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></SvgIcon>
);
export const RotateCcw: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></SvgIcon>
);
export const Search: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></SvgIcon>
);
export const ShieldAlert: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></SvgIcon>
);
export const Sparkles: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" /><path d="M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9L5 17z" /></SvgIcon>
);
export const Sprout: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M7 20h10" /><path d="M10 20c5.5-2.5.8-6.4 3-10" /><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z" /><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z" /></SvgIcon>
);
export const Trash2: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></SvgIcon>
);
export const Upload: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></SvgIcon>
);
export const XCircle: React.FC<IconProps> = (p) => (
  <SvgIcon {...p}><circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" /></SvgIcon>
);
