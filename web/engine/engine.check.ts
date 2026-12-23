import { beforeAll, describe, expect, it } from 'vitest';

import { decodeArray, decodeCatalogEntry, decodeJsonObject } from '../src/decode';
import { ENGINE_CATALOG } from '../src/engine-fixture.test-support';
import { GALLERY, buildExample } from '../src/gallery';
import { parseModelGuide, pickDownload, pickInstalled, withSuggestedModels, type ModelGuide } from '../src/model-guide';
import { summarizeModelPreflight } from '../src/model-install';
import { parseUnreadPlaces } from '../src/model-places';
import { parseLocalModelInventory } from '../src/models';
import { readinessIssues } from '../src/readiness';
import { buildStarter, starterGoals, type StarterGoal } from '../src/starters';
import type { CatalogEntry, StudioDocument } from '../src/types';
import { ENGINE, engine, engineJson, engineJsonWith, onDisk, withLockedFolder } from './engine';

// Nothing here downloads a model or generates anything: every command either
// reads the engine's state or plans a run without starting it.
describe.skipIf(!ENGINE)(`mere.run at ${ENGINE ?? 'no known location'}`, () => {
  let catalog: CatalogEntry[] = [];
  let guide: ModelGuide;
  let installed: string[] = [];
  let goals: StarterGoal[] = [];

  beforeAll(async () => {
    const [catalogDocument, capabilities, inventory] = await Promise.all([
      engineJson('graph', 'catalog'), engineJson('model', 'capabilities', '--all'), engineJson('model', 'list'),
    ]);
    guide = parseModelGuide(capabilities);
    installed = parseLocalModelInventory(inventory) ?? [];
    catalog = withSuggestedModels(decodeArray(catalogDocument.nodes, decodeCatalogEntry), installed, guide, {});
    goals = starterGoals(catalog);
  });

  it('describes its nodes and models in a form the app understands', () => {
    expect(catalog.length).toBeGreaterThan(20);
    expect(guide.profiles.size).toBeGreaterThan(20);
    expect(goals.map((goal) => goal.id)).toEqual(['image', 'video', 'image-video', 'music', 'speech', 'sfx']);
    const known = new Set(ENGINE_CATALOG.map((entry) => entry.kind));
    const unknown = catalog.filter((entry) => !entry.provider && !known.has(entry.kind)).map((entry) => entry.kind);
    // A failure here means contracts/fixtures is behind this engine: refresh the snapshot.
    expect(unknown).toEqual([]);
  });

  it('offers a model for every step on the start screen', () => {
    const steps = goals.flatMap((goal) => goal.steps);
    const without = steps.filter((entry) => !pickInstalled(entry, installed, guide) && !pickDownload(entry, guide));
    expect(without.map((entry) => entry.kind)).toEqual([]);
  });

  it('names a models folder it cannot read, and still lists what is missing', async () => {
    const { folder, inventory } = await withLockedFolder(async (locked) => ({
      folder: locked, inventory: await engineJsonWith({ MERERUN_MODELS_DIR: locked }, 'model', 'list'),
    }));
    const unread = parseUnreadPlaces(inventory).filter((place) => place.path.endsWith(folder.split('/').at(-1) ?? folder));
    expect(unread.map((place) => place.problem)).toEqual(['denied']);
    expect(parseLocalModelInventory(inventory)).not.toBeNull();
  });

  /** What the engine says about running a workflow. Without its models it is only asked about the shape. */
  const verdict = async (document: StudioDocument) => {
    const workflow = onDisk(document);
    const ready = !readinessIssues(document, catalog, installed, guide).length;
    const results = await Promise.all([
      engine('graph', 'validate', workflow.graph, ...workflow.options, '--json'),
      ...(ready ? [engine('graph', 'preflight', workflow.graph, ...workflow.options, '--json')] : []),
    ]);
    return results.filter(({ code }) => code !== 0).map(({ stdout, stderr }) => stdout + stderr).join('\n') || 'accepted';
  };

  it('accepts what every start screen option creates', async () => {
    const results = await Promise.all(goals.map(async (goal) => ({ goal: goal.id, engine: await verdict(buildStarter(goal, 'A quiet harbour at dawn')) })));
    expect(results).toEqual(goals.map((goal) => ({ goal: goal.id, engine: 'accepted' })));
  });

  it('accepts every example in the gallery', async () => {
    const results = await Promise.all(GALLERY.map(async (example) => {
      const document = buildExample(example, catalog);
      return { example: example.id, engine: document ? await verdict(document) : 'missing nodes' };
    }));
    expect(results).toEqual(GALLERY.map((example) => ({ example: example.id, engine: 'accepted' })));
  });

  it('previews a download the install sheet can act on', async () => {
    const missing = goals.flatMap((goal) => goal.steps)
      .map((entry) => (pickInstalled(entry, installed, guide) ? null : pickDownload(entry, guide)))
      .filter((profile) => profile !== null);
    const previews = await Promise.all([...new Set(missing.map((profile) => profile.id))].map(async (id) => {
      const { stdout, stderr, code } = await engine('model', 'pull', id, '--preflight', '--json');
      return summarizeModelPreflight(id, { exit_code: code, result: decodeJsonObject(JSON.parse(stdout)), stdout, stderr });
    }));
    for (const preview of previews) expect(preview).toMatchObject({ installed: false, blocked: false, blockers: [] });
  });
});

if (!ENGINE) console.warn('mere.run was not found. Install it or set MERE_RUN to its path to check against a real engine.');
