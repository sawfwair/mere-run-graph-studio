import { readFileSync } from 'node:fs';

import { decodeArray, decodeCatalogEntry, decodeJsonObject, parseJsonValue } from './decode';
import { parseModelGuide } from './model-guide';
import type { CatalogEntry, JsonObject } from './types';

// Snapshots of what mere.run 1.0 really prints, so tests that use them cannot
// drift into describing an engine that does not exist. `pnpm engine:check` runs
// the same code against the engine installed on this computer.
function fixture(name: string): JsonObject {
  return decodeJsonObject(parseJsonValue(readFileSync(new URL(`../../contracts/fixtures/${name}`, import.meta.url), 'utf8')));
}

export const ENGINE_CATALOG: CatalogEntry[] = decodeArray(fixture('engine-1.0-catalog.json').nodes, decodeCatalogEntry);
export const ENGINE_GUIDE = parseModelGuide(fixture('engine-1.0-capabilities.json'));

/** A realistic, uneven set: several image models, no default one, and no sound-effect model. */
export const ENGINE_INSTALLED = [
  'image-ming-design-layer', 'image-cosmos3-super-t2i-4step', 'image-flux2-dev', 'image-flux3-klein', 'image-qwen-edit-2511',
  'music-separate-bs-roformer-viperx-1297', 'music-yue2', 'speech-asr-parakeet-tdt-0.6b-v3', 'speech-tts-drama-3',
  'speech-tts-qwen3-1.7b-voicedesign', 'text-chat-gemma4-26b-a4b-nvfp4', 'text-chat-gemma4-26b-a4b-nvfp4-acoustic-projector',
  'text-chat-lfm25-24b-a2b-bf16', 'vision-chat-qwen4-35b-4bit', 'video-ltx23-a2vid-mlx', 'video-ltx25-distilled-bf16', 'video-ltx25-full-bf16',
];

export function engineEntry(kind: string): CatalogEntry {
  const entry = ENGINE_CATALOG.find((item) => item.kind === kind);
  if (!entry) throw new Error(`No ${kind} in the engine catalog snapshot`);
  return entry;
}
