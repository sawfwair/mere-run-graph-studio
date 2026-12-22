import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { decodeJsonObject } from '../src/decode';
import type { JsonObject, StudioDocument } from '../src/types';

const LOCATIONS = process.env.MERE_RUN ? [process.env.MERE_RUN] : [
  '/Applications/MereRun.app/Contents/Helpers/mere.run',
  join(process.env.HOME ?? '', 'Applications/MereRun.app/Contents/Helpers/mere.run'),
];

/** The engine to check: `MERE_RUN` when set, else the installed app's. */
export const ENGINE = LOCATIONS.find((path) => existsSync(path)) ?? null;

export interface EngineOutput { code: number; stdout: string; stderr: string }

export function engine(...args: string[]): Promise<EngineOutput> {
  if (!ENGINE) throw new Error('mere.run is not installed');
  const path = ENGINE;
  return new Promise((resolve) => {
    execFile(path, args, { maxBuffer: 64 * 1024 * 1024 }, (failure, stdout, stderr) => {
      const code = failure ? (typeof failure.code === 'number' ? failure.code : 1) : 0;
      resolve({ code, stdout, stderr });
    });
  });
}

export async function engineJson(...args: string[]): Promise<JsonObject> {
  const { code, stdout, stderr } = await engine(...args, '--json');
  if (code !== 0) throw new Error(`mere.run ${args.join(' ')} exited ${code}: ${stderr}`);
  return decodeJsonObject(JSON.parse(stdout));
}

/** Writes a workflow the way the desktop app does and returns the arguments that name it. */
export function onDisk({ graph, inputs }: Pick<StudioDocument, 'graph' | 'inputs'>): { directory: string; graph: string; options: string[] } {
  const directory = mkdtempSync(join(tmpdir(), 'mere-studio-engine-'));
  const graphPath = join(directory, 'graph.json');
  const inputsPath = join(directory, 'inputs.json');
  writeFileSync(graphPath, JSON.stringify(graph));
  writeFileSync(inputsPath, JSON.stringify(inputs));
  return { directory, graph: graphPath, options: ['--inputs-json', inputsPath] };
}
