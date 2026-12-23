import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { decodeArray, decodeCatalogEntry, recordValue, stringValue } from '../src/decode';
import { GALLERY, buildExample } from '../src/gallery';
import { currentModelId, isInstalled, parseModelGuide } from '../src/model-guide';
import { MODEL_FIELD, parseLocalModelInventory } from '../src/models';
import { ENGINE, engine, engineJson, onDisk } from './engine';

// Makes gallery results again, exactly as the app would run them:
//   MERE_STUDIO_GALLERY=teapot,poster MERE_STUDIO_GALLERY_OUT=/tmp/gallery pnpm engine:check gallery
// It uses the models the gallery names, never downloads one, and prints how long each took.
const REQUESTED = (process.env.MERE_STUDIO_GALLERY ?? '').split(',').filter(Boolean);
const OUT = process.env.MERE_STUDIO_GALLERY_OUT ?? '';

describe.skipIf(!ENGINE || !REQUESTED.length || !OUT)('gallery', () => {
  it.each(GALLERY.filter((example) => REQUESTED.includes(example.id)))('makes $id', async (example) => {
    const [catalogDocument, capabilities, inventory] = await Promise.all([
      engineJson('graph', 'catalog'), engineJson('model', 'capabilities', '--all'), engineJson('model', 'list'),
    ]);
    const guide = parseModelGuide(capabilities);
    const installed = (parseLocalModelInventory(inventory) ?? []);
    const document = buildExample(example, decodeArray(catalogDocument.nodes, decodeCatalogEntry));
    if (!document) throw new Error('This engine cannot run the whole example');
    expect(example.made.models.filter((id) => !isInstalled(guide, id, installed))).toEqual([]);
    document.graph.nodes.forEach((node, index) => { node.arguments[MODEL_FIELD] = currentModelId(guide, example.made.models[index]); });

    const workflow = onDisk(document);
    const run = join(workflow.directory, 'run');
    const { code, stderr } = await engine('graph', 'run', workflow.graph, ...workflow.options, '--run-dir', run, '--json');
    expect(code === 0 ? 'finished' : stderr.slice(-2000)).toBe('finished');
    const times = readFileSync(join(run, 'events.jsonl'), 'utf8').trim().split('\n')
      .map((line) => Date.parse(stringValue(recordValue(JSON.parse(line)).created_at)));
    mkdirSync(join(OUT, example.id), { recursive: true });
    for (const node of readdirSync(join(run, 'nodes'))) {
      const artifacts = join(run, 'nodes', node, 'artifacts');
      for (const name of readdirSync(artifacts)) copyFileSync(join(artifacts, name), join(OUT, example.id, `${node}-${name}`));
    }
    process.stderr.write(`\n${example.id}: ${Math.round((Math.max(...times) - Math.min(...times)) / 1000)} seconds\n`);
  }, 1_800_000);
});
