import type { CatalogEntry } from '../types';
import type { ReactElement } from 'react';
import { networkRequirement } from '../network';

/** Says where a node does its work, once its provider has declared it. */
export function NetworkBadge({ entry }: { entry?: CatalogEntry }): ReactElement | null {
  const requirement = networkRequirement(entry);
  if (requirement.state === 'unknown') return null;
  return <small className={`network-badge ${requirement.state}`} title={requirement.detail}>{requirement.label}</small>;
}
