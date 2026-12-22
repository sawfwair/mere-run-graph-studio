import catalogText from '../../contracts/fixtures/engine-1.0-catalog.json?raw';
import capabilitiesText from '../../contracts/fixtures/engine-1.0-capabilities.json?raw';
import { decodeArray, decodeCatalogEntry, decodeJsonObject } from '../src/decode';
import type { CatalogEntry, JsonObject } from '../src/types';

// The harness shows what mere.run 1.0 really offers, so a screen that depends on
// a node or model the engine does not have fails here instead of on a real Mac.
export const ENGINE_NODES: CatalogEntry[] = decodeArray(decodeJsonObject(JSON.parse(catalogText)).nodes, decodeCatalogEntry);
export const ENGINE_CAPABILITIES: JsonObject = decodeJsonObject(JSON.parse(capabilitiesText));

/** Several image models but not the engine's default one, and no sound-effect model. */
export const INSTALLED_MODELS = [
  'image-flux3-klein', 'image-flux2-dev', 'image-qwen-edit-2511', 'video-ltx25-distilled-bf16', 'video-ltx23-av-mlx',
  'music-yue2', 'speech-tts-qwen3-1.7b-voicedesign', 'speech-tts-drama-3', 'speech-asr-parakeet-tdt-0.6b-v3',
  'text-chat-gemma4-26b-a4b-nvfp4', 'vision-chat-qwen4-35b-4bit',
];
