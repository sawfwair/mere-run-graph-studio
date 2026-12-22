import { describe, expect, it } from 'vitest';

import { askRequest, parseReply, proposeChanges } from '../src/ask';
import { decodeArray, decodeCatalogEntry } from '../src/decode';
import { parseModelGuide, withSuggestedModels } from '../src/model-guide';
import { parseLocalModelInventory } from '../src/models';
import { readinessIssues } from '../src/readiness';
import { buildStarter, starterGoals } from '../src/starters';
import { ENGINE, engine, engineJson } from './engine';

// Asks a real text model for changes: MERE_STUDIO_ASK=<installed text model> pnpm engine:check
const MODEL = process.env.MERE_STUDIO_ASK ?? '';

const REQUESTS: [string, string, (kinds: string[], inputs: string) => boolean][] = [
  ['image', 'Make it moodier, then animate it', (kinds, inputs) => kinds.join() === 'image.generate,video.generate' && !inputs.includes('"A lighthouse at noon"')],
  ['image', 'Make it a wide banner', (kinds) => kinds.join() === 'image.generate'],
  ['image-video', 'I only want the picture', (kinds) => kinds.join() === 'image.generate'],
  ['music', 'Make it a minute long and more upbeat', (kinds, inputs) => kinds.join() === 'music.generate' && inputs.includes('60')],
  ['image', 'Order me a pizza', (kinds) => kinds.join() === 'image.generate'],
];

describe.skipIf(!ENGINE || !MODEL)('changing a workflow by asking', () => {
  it.each(REQUESTS)('%s: %s', async (id, instruction, holds) => {
    const [catalogDocument, capabilities, inventory] = await Promise.all([
      engineJson('graph', 'catalog'), engineJson('model', 'capabilities', '--all'), engineJson('model', 'list'),
    ]);
    const guide = parseModelGuide(capabilities);
    const installed = parseLocalModelInventory(inventory);
    const catalog = withSuggestedModels(decodeArray(catalogDocument.nodes, decodeCatalogEntry), installed, guide, {});
    const goal = starterGoals(catalog).find((candidate) => candidate.id === id);
    if (!goal) throw new Error(`No ${id} option on the start screen`);
    const document = buildStarter(goal, 'A lighthouse at noon');
    const context = { catalog, installed, guide };
    const request = askRequest(document, instruction, context);
    const started = Date.now();
    const { code, stdout, stderr } = await engine('text', 'chat', '--model', MODEL, '--require-installed', '--quiet', '--no-thinking',
      '--temperature', '0.2', '--max-tokens', '1200', '--system', request.system, '--prompt', request.prompt);
    expect(code === 0 ? 'answered' : stderr.slice(-2000)).toBe('answered');
    const reply = parseReply(stdout);
    process.stderr.write(`\n${instruction}: ${Math.round((Date.now() - started) / 1000)} s, system ${request.system.length} characters\n${stdout.trim()}\n`);
    if (!reply) throw new Error('The reply was not JSON');
    const proposal = proposeChanges(document, reply, context);
    process.stderr.write(`${JSON.stringify({ changes: proposal.changes.map((change) => change.title), skipped: proposal.skipped })}\n`);
    expect(proposal.skipped).toEqual([]);
    expect(holds(proposal.document.graph.nodes.map((node) => node.kind), JSON.stringify([proposal.document.inputs, proposal.document.graph.nodes]))).toBe(true);
    expect(readinessIssues(proposal.document, catalog, installed, guide)).toEqual([]);
  }, 300_000);
});
