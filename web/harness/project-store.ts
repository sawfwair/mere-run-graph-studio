import type { StudioRuntime } from '../src/runtime';
import type { ProjectSummary, StudioDocument } from '../src/types';

const DAY = 86_400_000;

/** Saved workflows kept in memory, so saving, opening, and replacing can be exercised. */
export function projectStore(sample: StudioDocument): Pick<StudioRuntime, 'projects' | 'loadProject' | 'saveProject' | 'importProject'> {
  const files = new Map<string, StudioDocument & { modified: number }>();
  const add = (path: string, name: string, age: number) => files.set(path, {
    ...structuredClone(sample), graph: { ...structuredClone(sample.graph), name }, modified: Date.now() - age,
  });
  add('workflows/lamp-campaign', 'Lamp campaign', 0.2 * DAY);
  add('workflows/harbour-loop', 'Harbour loop', 2 * DAY);
  add('workflows/packaging-tests', 'Packaging tests', 9 * DAY);
  const summary = (path: string, { graph, modified }: { graph: StudioDocument['graph']; modified: number }): ProjectSummary => ({
    path, name: graph.name, modified_at: new Date(modified).toISOString(),
  });
  return {
    projects: async () => ({ projects: [...files].map(([path, file]) => summary(path, file)) }),
    loadProject: async (path) => {
      const file = files.get(path);
      if (!file) throw new Error(`No workflow at ${path}`);
      const { graph, inputs, sidecar } = structuredClone(file);
      return { path, graph, inputs, sidecar };
    },
    saveProject: async ({ path, graph, inputs, sidecar }) => {
      files.set(path, { ...structuredClone({ graph, inputs, sidecar }), modified: Date.now() });
      return { status: 'ok', path };
    },
    importProject: async () => structuredClone(sample),
  };
}
