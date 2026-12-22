import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { decodeArray, decodeCatalogEntry, decodeJsonObject } from '../src/decode';
import { parseModelGuide, withSuggestedModels } from '../src/model-guide';
import { parseLocalModelInventory } from '../src/models';
import { readinessIssues } from '../src/readiness';
import { buildStarter, starterGoals } from '../src/starters';
import { ENGINE, engine, engineJson, onDisk } from './engine';

// Real generation takes minutes and most of the machine, so it only runs when
// asked for by name: MERE_STUDIO_GENERATE=image,speech pnpm engine:check
const REQUESTED = (process.env.MERE_STUDIO_GENERATE ?? '').split(',').filter(Boolean);
const PROMPT = process.env.MERE_STUDIO_PROMPT ?? 'A paper boat drifting across a still lake at dawn';

describe.skipIf(!ENGINE || !REQUESTED.length)('real generation', () => {
  it.each(REQUESTED)('makes %s from one sentence', async (id) => {
    const [catalogDocument, capabilities, inventory] = await Promise.all([
      engineJson('graph', 'catalog'), engineJson('model', 'capabilities', '--all'), engineJson('model', 'list'),
    ]);
    const guide = parseModelGuide(capabilities);
    const installed = parseLocalModelInventory(inventory);
    const catalog = withSuggestedModels(decodeArray(catalogDocument.nodes, decodeCatalogEntry), installed, guide, {});
    const goal = starterGoals(catalog).find((candidate) => candidate.id === id);
    if (!goal) throw new Error(`No ${id} option on the start screen`);
    const document = buildStarter(goal, PROMPT);
    // Never start a run that would download a model on the way.
    expect(readinessIssues(document, catalog, installed, guide)).toEqual([]);

    const workflow = onDisk(document);
    const run = join(workflow.directory, 'run');
    const started = Date.now();
    const { code, stderr } = await engine('graph', 'run', workflow.graph, ...workflow.options, '--run-dir', run, '--json');
    const events = readFileSync(join(run, 'events.jsonl'), 'utf8').trim().split('\n').map((line) => decodeJsonObject(JSON.parse(line)));
    const progress = events.filter((event) => event.type === 'node_progress');
    process.stderr.write(`\n${id}: ${Math.round((Date.now() - started) / 1000)} s, ${progress.length} progress updates, ${run}`);
    expect(code === 0 ? 'finished' : stderr.slice(-2000)).toBe('finished');
    const outputs = readdirSync(join(run, 'outputs')).map((name) => statSync(join(run, 'outputs', name)).size);
    expect(outputs.length).toBeGreaterThan(0);
    expect(Math.min(...outputs)).toBeGreaterThan(1000);
  }, 1_800_000);
});
