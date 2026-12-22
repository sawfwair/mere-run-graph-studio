import { describe, expect, it } from 'vitest';

import { addCatalogNode, addEditorNote, createGraph, createSidecar } from './graph';
import {
  isBlankDocument,
  matchingProjects,
  normalizeProjectPath,
  projectAtPath,
  projectSlug,
  recentProjects,
  suggestedProjectPath,
} from './project-paths';
import type { CatalogEntry, ProjectSummary } from './types';

const project = (path: string, modified = '2026-01-01T00:00:00Z'): ProjectSummary => ({
  path, name: path.split('/').at(-1) ?? path, modified_at: modified,
});

describe('project paths', () => {
  it('names files after the workflow', () => {
    expect(projectSlug('Product Hero Shots!')).toBe('product-hero-shots');
    expect(projectSlug('***')).toBe('workflow');
  });

  it('normalizes the spellings that reach the same file', () => {
    expect(normalizeProjectPath('  ./workflows//hero/ ')).toBe('workflows/hero');
    expect(normalizeProjectPath('workflows\\hero.workflow.json')).toBe('workflows/hero');
  });

  it('never suggests a path that is already taken', () => {
    const projects = [project('workflows/untitled-workflow'), project('workflows/untitled-workflow-2')];
    expect(suggestedProjectPath('Untitled workflow', [])).toBe('workflows/untitled-workflow');
    expect(suggestedProjectPath('Untitled workflow', projects)).toBe('workflows/untitled-workflow-3');
  });

  it('reports the project a save would replace, ignoring case and spelling', () => {
    const projects = [project('workflows/hero')];
    expect(projectAtPath('./workflows/Hero.workflow.json', projects)?.path).toBe('workflows/hero');
    expect(projectAtPath('workflows/hero-2', projects)).toBeNull();
  });

  it('orders by most recent and filters on every word', () => {
    const projects = [
      project('workflows/red-fox', '2026-01-01T00:00:00Z'),
      project('workflows/blue-fox', '2026-03-01T00:00:00Z'),
      project('clips/red-car', '2026-02-01T00:00:00Z'),
    ];
    expect(recentProjects(projects, 2).map((item) => item.name)).toEqual(['blue-fox', 'red-car']);
    expect(matchingProjects(projects, 'red work').map((item) => item.name)).toEqual(['red-fox']);
    expect(matchingProjects(projects, '')).toHaveLength(3);
  });
});

describe('isBlankDocument', () => {
  const blank = { graph: createGraph(), inputs: {}, sidecar: createSidecar() };
  const entry: CatalogEntry = { kind: 'image.generate', title: 'Generate image', inputs: [], outputs: [] };

  it('is true only when nothing would be lost', () => {
    expect(isBlankDocument(blank)).toBe(true);
    expect(isBlankDocument({ ...blank, ...addCatalogNode(blank.graph, blank.sidecar, entry) })).toBe(false);
    expect(isBlankDocument({ ...blank, sidecar: addEditorNote(blank.sidecar).sidecar })).toBe(false);
    expect(isBlankDocument({ ...blank, graph: { ...blank.graph, inputs: { prompt: { type: 'string' } } } })).toBe(false);
  });
});
