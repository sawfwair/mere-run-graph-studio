import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { appFields, variationCandidates } from './app-mode';
import { ENGINE_CATALOG, ENGINE_GUIDE, ENGINE_INSTALLED } from './engine-fixture.test-support';
import { GALLERY, availableExamples, buildExample, madeIn } from './gallery';
import { withSuggestedModels } from './model-guide';
import { readinessIssues } from './readiness';

const catalog = withSuggestedModels(ENGINE_CATALOG, ENGINE_INSTALLED, ENGINE_GUIDE, {});
const publicFile = (src: string) => new URL(`../public${src}`, import.meta.url);

describe('gallery', () => {
  it.each(GALLERY)('$id is ready to run on installed models, with its words in the form', (example) => {
    const document = buildExample(example, catalog);
    if (!document) throw new Error('The engine cannot run this example');
    expect(readinessIssues(document, catalog, ENGINE_INSTALLED, ENGINE_GUIDE)).toEqual([]);
    expect(appFields(document.graph, document.sidecar).filter((field) => /prompt|text/.test(field.name))).toHaveLength(example.steps.length);
    expect(Object.keys(document.graph.outputs).length).toBeGreaterThan(0);
  });

  it.each(GALLERY)('$id ships the result it shows and says how it was made', (example) => {
    const files = example.media.flatMap((media) => (media.type === 'video' ? [media.src, media.poster] : [media.src]));
    expect(files.filter((src) => !existsSync(publicFile(src)))).toEqual([]);
    // Small enough to load at once and to keep in the repository.
    expect(files.filter((src) => statSync(publicFile(src)).size > 900_000)).toEqual([]);
    expect(example.made.models.filter((id) => !ENGINE_GUIDE.profiles.has(id))).toEqual([]);
    expect(example.made.models).toHaveLength(example.steps.length);
    expect(example.made.seconds).toBeGreaterThan(0);
  });

  it('offers variations on a picture through its seed', () => {
    const teapot = GALLERY.filter((example) => example.id === 'teapot').map((example) => buildExample(example, catalog))[0];
    if (!teapot) throw new Error('No teapot example');
    expect(teapot.inputs.seed).toBe(7);
    expect(variationCandidates(teapot.graph)[0]?.kind).toBe('seed');
  });

  it('leaves out what this engine cannot run', () => {
    const silent = catalog.filter((entry) => entry.kind !== 'speech.synthesize');
    expect(availableExamples(silent).map((example) => example.id)).toEqual(['paper-boat', 'teapot', 'funicular', 'city-rain']);
    expect(availableExamples([])).toEqual([]);
  });

  it('says how long it took the way people do', () => {
    expect([2, 22, 58, 100, 459].map(madeIn)).toEqual(['5 seconds', '20 seconds', 'a minute', '2 minutes', '8 minutes']);
  });
});
