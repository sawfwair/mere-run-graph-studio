import { isApplePlatform } from './platform';
import type { JsonObject, JsonValue } from './types';

// mere.run can keep models in several places, such as external drives. When it
// can't look in one, its list leaves those models out and names the place.
// Without saying so, the editor would offer to download models that are there.

export interface UnreadPlace {
  path: string;
  problem: 'denied' | 'unresponsive';
}

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** The places a `mere.run model list --json` document says it could not read. */
export function parseUnreadPlaces(document: JsonValue | undefined): UnreadPlace[] {
  if (!isObject(document) || !isObject(document.inventory) || !Array.isArray(document.inventory.locationIssues)) return [];
  return document.inventory.locationIssues.flatMap((issue) => (
    isObject(issue) && typeof issue.path === 'string'
      ? [{ path: issue.path, problem: issue.problem === 'denied' ? 'denied' as const : 'unresponsive' as const }]
      : []
  ));
}

/** The drive's name for a folder on an external drive, else the folder itself. */
function placeName(path: string): string {
  return /^\/Volumes\/([^/]+)/.exec(path)?.[1] ?? path;
}

function listNames(names: string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(shown);
}

/** What went wrong and what to do about it, in words for the person at the computer. */
export function describeUnreadPlaces(places: readonly UnreadPlace[], apple = isApplePlatform()): { summary: string; advice: string } {
  const names = [...new Set(places.map((place) => placeName(place.path)))];
  const advice = {
    denied: apple
      ? 'To allow access, open System Settings > Privacy & Security > Files & Folders.'
      : 'Make sure your account can open that location.',
    unresponsive: apple
      ? 'Make sure the drive is connected, and answer any macOS message that asks for access.'
      : 'Make sure the drive is connected.',
  };
  return {
    summary: `Graph Studio can’t read ${listNames(names)}, so models you keep there don’t show up.`,
    advice: (['denied', 'unresponsive'] as const).filter((problem) => places.some((place) => place.problem === problem))
      .map((problem) => advice[problem]).join(' '),
  };
}
