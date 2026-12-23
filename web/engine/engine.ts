import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmdirSync, writeFileSync } from 'node:fs';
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

function runEngine(args: string[], env: Record<string, string> = {}): Promise<EngineOutput> {
  if (!ENGINE) throw new Error('mere.run is not installed');
  const path = ENGINE;
  return new Promise((resolve) => {
    execFile(path, args, { maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...env } }, (failure, stdout, stderr) => {
      const code = failure ? (typeof failure.code === 'number' ? failure.code : 1) : 0;
      resolve({ code, stdout, stderr });
    });
  });
}

export const engine = (...args: string[]): Promise<EngineOutput> => runEngine(args);

/** One command's JSON, with extra environment variables for that command only. */
export async function engineJsonWith(env: Record<string, string>, ...args: string[]): Promise<JsonObject> {
  const { code, stdout, stderr } = await runEngine([...args, '--json'], env);
  if (code !== 0) throw new Error(`mere.run ${args.join(' ')} exited ${code}: ${stderr}`);
  return decodeJsonObject(JSON.parse(stdout));
}

export const engineJson = (...args: string[]): Promise<JsonObject> => engineJsonWith({}, ...args);

/** Runs a check against an empty folder nobody can open, and removes it afterwards. */
export async function withLockedFolder<Result>(check: (folder: string) => Promise<Result>): Promise<Result> {
  const folder = mkdtempSync(join(tmpdir(), 'mere-studio-locked-'));
  chmodSync(folder, 0o000);
  try {
    return await check(folder);
  } finally {
    chmodSync(folder, 0o700);
    rmdirSync(folder);
  }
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
