import { describe, expect, it } from 'vitest';

import { ENGINE_CATALOG, ENGINE_GUIDE as guide, ENGINE_INSTALLED as INSTALLED, engineEntry as node } from './engine-fixture.test-support';
import { addCatalogNode, createGraph, createSidecar } from './graph';
import { EMPTY_GUIDE, isInstalled, modelTitle, pickDownload, pickInstalled, suitableModels, withSuggestedModels } from './model-guide';

describe('suitable models', () => {
  it('offers only models that run the node', () => {
    expect(suitableModels(node('music.generate'), INSTALLED, guide)).toEqual(['music-yue2']);
    expect(suitableModels(node('music.separate'), INSTALLED, guide)).toEqual(['music-separate-bs-roformer-viperx-1297']);
    expect(suitableModels(node('speech.synthesize'), INSTALLED, guide)).toEqual(['speech-tts-qwen3-1.7b-voicedesign', 'speech-tts-drama-3']);
    expect(suitableModels(node('speech.transcribe'), INSTALLED, guide)).toEqual(['speech-asr-parakeet-tdt-0.6b-v3']);
    expect(suitableModels(node('sfx.generate'), INSTALLED, guide)).toEqual([]);
  });

  it('leaves out companion files and design tools that share a prefix', () => {
    expect(suitableModels(node('text.generate'), INSTALLED, guide)).not.toContain('text-chat-gemma4-26b-a4b-nvfp4-acoustic-projector');
    expect(suitableModels(node('image.generate'), INSTALLED, guide)).not.toContain('image-ming-design-layer');
  });

  it('describes images only with models that can see them', () => {
    expect(suitableModels(node('image.describe'), INSTALLED, guide)).toEqual(['vision-chat-qwen4-35b-4bit']);
  });

  it('falls back to model names on an engine that does not publish capabilities', () => {
    expect(suitableModels(node('image.generate'), INSTALLED, EMPTY_GUIDE)).toEqual(expect.arrayContaining(['image-flux3-klein']));
    expect(suitableModels(node('image.generate'), INSTALLED, EMPTY_GUIDE)).not.toContain('music-yue2');
    expect(suitableModels(node('sfx.generate'), INSTALLED, EMPTY_GUIDE)).toEqual([]);
  });
});

describe('choosing a model', () => {
  it('starts from an installed model that needs only a description', () => {
    expect(pickInstalled(node('image.generate'), INSTALLED, guide)).toBe('image-flux3-klein');
    expect(pickInstalled(node('video.generate'), INSTALLED, guide)).toBe('video-ltx25-distilled-bf16');
    expect(pickInstalled(node('speech.synthesize'), INSTALLED, guide)).toBe('speech-tts-qwen3-1.7b-voicedesign');
    expect(pickInstalled(node('text.generate'), INSTALLED, guide)).toBe('text-chat-gemma4-26b-a4b-nvfp4');
  });

  it('never starts from an image editor', () => {
    expect(pickInstalled(node('image.generate'), ['image-qwen-edit-2511'], guide)).toBeNull();
  });

  it('keeps the model someone chose last time while it is installed', () => {
    expect(pickInstalled(node('image.generate'), INSTALLED, guide, 'image-flux2-dev')).toBe('image-flux2-dev');
    expect(pickInstalled(node('image.generate'), INSTALLED, guide, 'image-flux2-klein-4b-4bit')).toBe('image-flux3-klein');
  });

  it('suggests a recommended or small download that fits this computer', () => {
    expect(pickDownload(node('image.generate'), guide)?.id).toBe('image-flux2-klein-4b-4bit');
    expect(pickDownload(node('sfx.generate'), guide)?.id).toMatch(/^sfx-woosh/);
    expect(pickDownload(node('music.generate'), guide)?.id).toBe('music-acestep-1.5-turbo');
    expect(pickDownload(node('video.generate'), { ...guide, memoryGB: 16 })).toBeNull();
  });

  it('uses readable titles', () => {
    expect(modelTitle(guide, 'image-flux3-klein')).toBe('FLUX 3 Klein');
    expect(modelTitle(guide, 'image-flux2-klein-4b-4bit')).toBe('FLUX.2 Klein 4B 4-bit');
    expect(modelTitle(guide, 'my-own-model')).toBe('my-own-model');
  });
});

describe('renamed models', () => {
  it('finds a model saved under its earlier name', () => {
    expect(isInstalled(guide, 'text-chat-gemma4-turbo', INSTALLED)).toBe(true);
    expect(isInstalled(guide, 'image-klein-nano', INSTALLED)).toBe(false);
    expect(modelTitle(guide, 'image-klein-nano')).toBe(modelTitle(guide, 'image-flux2-klein-4b-4bit'));
    expect(pickInstalled(node('speech.synthesize'), INSTALLED, guide, 'speech-tts-qwen3-nano')).toBe('speech-tts-qwen3-1.7b-voicedesign');
  });
});

describe('suggested models', () => {
  const modelOf = (kind: string, installed: string[] | null, preferences = {}) => {
    const entry = withSuggestedModels(ENGINE_CATALOG, installed, guide, preferences).find((item) => item.kind === kind);
    return entry && addCatalogNode(createGraph(), createSidecar(), entry).graph.nodes[0].arguments.model;
  };

  it('gives every new node a model that is installed', () => {
    expect(modelOf('image.generate', INSTALLED)).toBe('image-flux3-klein');
    expect(modelOf('text.enhance', INSTALLED)).toBe('text-chat-gemma4-26b-a4b-nvfp4');
    expect(modelOf('image.generate', INSTALLED, { 'image.generate': 'image-flux2-dev' })).toBe('image-flux2-dev');
  });

  it('leaves the model alone when none fits or the installed set is unknown', () => {
    expect(modelOf('sfx.generate', INSTALLED)).toBeUndefined();
    expect(modelOf('image.generate', null)).toBeUndefined();
  });
});
