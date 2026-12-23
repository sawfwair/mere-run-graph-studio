import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'web',
  test: {
    environment: 'node',
    coverage: {
      include: [
        'src/app-mode.ts',
        'src/cloud-contract.ts',
        'src/canvas-execution.ts',
        'src/clipboard.ts',
        'src/connections.ts',
        'src/decode.ts',
        'src/document-edits.ts',
        'src/edit-merging.ts',
        'src/graph.ts',
        'src/media.ts',
        'src/model-install.ts',
        'src/model-guide.ts',
        'src/model-places.ts',
        'src/models.ts',
        'src/node-data.ts',
        'src/placement.ts',
        'src/platform.ts',
        'src/program.ts',
        'src/project-paths.ts',
        'src/readiness.ts',
        'src/run-preview.ts',
        'src/run-progress.ts',
        'src/shortcuts.ts',
        'src/starters.ts',
        'src/ui.ts',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 75,
        branches: 60,
      },
    },
  },
});
