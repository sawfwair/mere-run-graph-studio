import { useEffect, useRef } from 'react';

import { NEXT_LOOKS, type UnreadPlace } from './model-places';

/**
 * Looks again by itself while mere.run can't read a place, so the warning leaves
 * once it can. Someone coming back to the window may have just allowed access or
 * connected a drive. An unanswered macOS message can be answered without leaving
 * the window, so a place that hasn't responded is also checked for a short while.
 */
export function useRecheckPlaces(places: readonly UnreadPlace[], look: () => Promise<void>): void {
  const latest = useRef(look);
  useEffect(() => { latest.current = look; });
  const unread = places.length > 0;
  const waiting = places.some((place) => place.problem === 'unresponsive');
  useEffect(() => {
    if (!unread) return undefined;
    let live = true;
    let looking = false;
    let looks = 0;
    let timer: number | undefined;
    const lookAgain = async () => {
      if (looking) return;
      looking = true;
      window.clearTimeout(timer);
      await latest.current();
      looking = false;
      if (live) lookLater();
    };
    const lookLater = () => {
      if (!waiting || looks >= NEXT_LOOKS.length) return;
      timer = window.setTimeout(() => void lookAgain(), NEXT_LOOKS[looks]);
      looks += 1;
    };
    const returned = () => {
      looks = 0;
      void lookAgain();
    };
    lookLater();
    window.addEventListener('focus', returned);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.removeEventListener('focus', returned);
    };
  }, [unread, waiting]);
}
