# Component map

- `GraphCanvas`: translates graph plus sidecar state to XYFlow nodes and edges.
- `WorkflowNode`, `GraphInputNode`, `GraphOutputNode`: canvas document nodes.
- `Inspector`: selected graph/input/output/editor-item editing.
- `Library`: catalog, templates, and graph-input discovery.
- `Topbar`, `WorkflowTitle`, `Menu`: file, history, run, and mode controls.
- `StartScreen`: prompt, goals, recent workflows, and templates for a new workflow.
- `FileDialogs`: the save, open, and unsaved-changes dialogs, built on `ModalDialog`.
- `CanvasMenu`, `ReadinessChip`: right-click actions and what a run still needs.
- `AppView`: run-only form and variations.
- `AppResults`: run progress, failures, and the output gallery.
- `RunsView`: run history, node evidence, and artifacts.
- `ProgramView`, `PrepareView`: advanced compiler and preflight surfaces.
- `DesktopSetup`, `DesktopTools`, `CloudLanding`: environment-specific entry surfaces.
  `DesktopSetup` is a page on first run and a dialog over the editor afterward.

Components receive typed values and callbacks. They do not fetch, invoke Tauri,
parse JSON, persist documents, or invent graph semantics. Keep state local only
when it is transient presentation state; document state flows through `App.tsx`.
