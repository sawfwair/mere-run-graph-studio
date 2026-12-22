import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Tauri matches arguments by name at run time, so a wrong name compiles on both
// sides and then fails every time the command is used.
describe('desktop commands', () => {
  const declared = [...read('../../src-tauri/src/commands.rs').matchAll(/value_command!\((\w+), \w+(?:, (value|text))?\)/g)]
    .map(([, name, argument]) => ({ name, sends: argument === 'text' ? 'value' : argument === 'value' ? 'request' : null }));
  const calls = new Map([...read('./runtime.ts').matchAll(/invoke(?:Decoded)?\('(\w+)'([\s\S]*?)\);\n  }/g)].map(([, name, rest]) => [name, rest]));

  it('finds both sides', () => {
    expect(declared.length).toBeGreaterThan(25);
    expect(declared.filter(({ name }) => !calls.has(name)).map(({ name }) => name)).toEqual([]);
  });

  it.each(declared.filter((command) => command.sends))('$name receives $sends', ({ name, sends }) => {
    expect(calls.get(name)).toMatch(new RegExp(`\\{\\s*${sends}\\b`));
  });
});
