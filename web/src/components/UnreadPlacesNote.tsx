import { useState, type ReactElement } from 'react';
import { AlertTriangle } from 'lucide-react';

import { describeUnreadPlaces, type UnreadPlace } from '../model-places';

/** Explains why installed models may be missing, wherever a download is about to be offered. */
export function UnreadPlacesNote({ places, onCheckAgain }: { places: readonly UnreadPlace[]; onCheckAgain: () => Promise<void> }): ReactElement | null {
  const [checking, setChecking] = useState(false);
  if (!places.length) return null;
  const { summary, advice } = describeUnreadPlaces(places);
  const check = () => {
    setChecking(true);
    void onCheckAgain().finally(() => setChecking(false));
  };
  return (
    <div className="unread-places" role="status">
      <AlertTriangle size={14} />
      <p><strong>{summary}</strong> {advice}</p>
      <button className="command-button" type="button" disabled={checking} onClick={check}>{checking ? 'Checking' : 'Check again'}</button>
    </div>
  );
}
