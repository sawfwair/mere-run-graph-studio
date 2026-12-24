import type { ReactElement } from 'react';

/** The cable car mark, drawn in the theme's own colors. */
export function BrandMark({ size = 28 }: { size?: number }): ReactElement {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <rect width="256" height="256" rx="58" fill="var(--accent)" />
      <g fill="var(--on-accent)" stroke="var(--on-accent)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M42 188L77 72L128 112L179 72L214 188" fill="none" strokeWidth="21" />
        <path d="M128 112V144" strokeWidth="10" />
        <g stroke="none">
          <circle cx="42" cy="188" r="19" /><circle cx="214" cy="188" r="19" />
          <rect x="95" y="138" width="66" height="56" rx="15" />
        </g>
      </g>
      <path d="M106 152H122V168H106ZM134 152H150V168H134Z" fill="var(--accent)" stroke="var(--accent)" strokeWidth="4" strokeLinejoin="round" />
    </svg>
  );
}
