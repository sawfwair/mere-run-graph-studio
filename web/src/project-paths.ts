import type { ProjectSummary, StudioDocument } from './types';

// Saving writes to a workspace-relative path and replaces whatever is there.
// These helpers keep that from ever happening by accident: suggestions avoid
// taken paths, and the save dialog can name the project it would replace.

const PROJECT_FOLDER = 'workflows';
const PROJECT_SUFFIX = '.workflow.json';

export function projectSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workflow';
}

/** The form paths take in the project list: forward slashes, no `./`, no file suffix. */
export function normalizeProjectPath(path: string): string {
  const flat = path.trim().replaceAll('\\', '/').replace(/\/{2,}/g, '/').replace(/^(\.\/)+/, '').replace(/\/$/, '');
  return flat.endsWith(PROJECT_SUFFIX) ? flat.slice(0, -PROJECT_SUFFIX.length) : flat;
}

// Workspaces usually sit on case-insensitive disks, where `Hero` replaces `hero`.
const comparable = (path: string): string => normalizeProjectPath(path).toLowerCase();

/** The saved project a write to `path` would replace, if any. */
export function projectAtPath(path: string, projects: readonly ProjectSummary[]): ProjectSummary | null {
  const wanted = comparable(path);
  return projects.find((project) => comparable(project.path) === wanted) ?? null;
}

/** A path named after the workflow that no saved project uses yet. */
export function suggestedProjectPath(name: string, projects: readonly ProjectSummary[]): string {
  const base = `${PROJECT_FOLDER}/${projectSlug(name)}`;
  if (!projectAtPath(base, projects)) return base;
  let index = 2;
  while (projectAtPath(`${base}-${index}`, projects)) index += 1;
  return `${base}-${index}`;
}

export function recentProjects(projects: readonly ProjectSummary[], limit = 5): ProjectSummary[] {
  return [...projects].sort((left, right) => right.modified_at.localeCompare(left.modified_at)).slice(0, limit);
}

export function matchingProjects(projects: readonly ProjectSummary[], query: string): ProjectSummary[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const recent = recentProjects(projects, projects.length);
  if (!tokens.length) return recent;
  return recent.filter((project) => {
    const haystack = `${project.name} ${project.path}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

const isEmpty = (value: object | undefined): boolean => !value || !Object.keys(value).length;

/** Nothing on the canvas and nothing to lose, so replacing it needs no question. */
export function isBlankDocument(document: StudioDocument): boolean {
  const { graph, sidecar, program } = document;
  return !program && !graph.nodes.length
    && [graph.inputs, graph.outputs, sidecar.notes, sidecar.groups].every(isEmpty)
    && !sidecar.board?.length;
}
