import { createContext, useCallback, useContext, useState } from 'react';

import { parseJsonValue } from './decode';
import { EMPTY_GUIDE, type ModelGuide, type ModelPreferences } from './model-guide';

/** What the engine says each model can do, for every picker on the page. */
export const ModelGuideContext = createContext<ModelGuide>(EMPTY_GUIDE);

export function useModelGuide(): ModelGuide {
  return useContext(ModelGuideContext);
}

const STORAGE_KEY = 'mere-studio-models';

export function readPreferences(raw: string | null): ModelPreferences {
  try {
    const value = parseJsonValue(raw ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch {
    return {};
  }
}

function load(): ModelPreferences {
  try { return readPreferences(window.localStorage.getItem(STORAGE_KEY)); } catch { return {}; }
}

/** The models someone last chose, by node kind, so the next workflow starts from them. */
export function useModelPreferences(): { preferences: ModelPreferences; preferModel: (kind: string, model: string) => void } {
  const [preferences, setPreferences] = useState(load);
  const preferModel = useCallback((kind: string, model: string) => {
    setPreferences((current) => {
      if (current[kind] === model) return current;
      const next = { ...current, [kind]: model };
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  }, []);
  return { preferences, preferModel };
}
