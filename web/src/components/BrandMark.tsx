import type { ReactElement } from 'react';

/** The routed M, drawn in the theme's own colors. */
export function BrandMark({ size = 28 }: { size?: number }): ReactElement {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <rect width="256" height="256" rx="60" fill="var(--accent)" />
      <path d="M71 180V76L128 129L185 76V180" fill="none" stroke="var(--on-accent)" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
      <g fill="var(--accent)" stroke="var(--on-accent)" strokeWidth="10">
        <circle cx="71" cy="76" r="18" /><circle cx="71" cy="180" r="18" /><circle cx="185" cy="180" r="18" />
      </g>
    </svg>
  );
}
