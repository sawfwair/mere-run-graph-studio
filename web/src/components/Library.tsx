import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  Box,
  Braces,
  Cpu,
  FileInput,
  GripVertical,
  Image,
  LayoutTemplate,
  Bookmark,
  Trash2,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScanSearch,
  Search,
  Sparkles,
  Type,
  Upload,
  Video,
} from 'lucide-react';

import { catalogKey, providerId } from '../graph';
import { categoryKey, categoryTitle, friendlyType, type CategoryKey, type StudioMode } from '../ui';
import { NODE_DRAG_TYPE, PRESET_DRAG_TYPE } from './GraphCanvas';
import type { SavedPreset } from '../presets';
import type { CatalogEntry, TemplateEntry, WorkflowGraph } from '../types';
import { NetworkBadge } from './NetworkBadge';

interface LibraryProps {
  catalog: CatalogEntry[];
  graph: WorkflowGraph;
  templates: TemplateEntry[];
  presets: SavedPreset[];
  workflowToolsAvailable: boolean;
  mode: StudioMode;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onAddNode: (entry: CatalogEntry) => void;
  onAddInput: () => void;
  onSelectInput: (name: string) => void;
  onLoadTemplate: (templateId: string) => void;
  onImportComfy: () => void;
  onPublishTemplate: () => void;
  onAddPreset: (preset: SavedPreset) => void;
  onRemovePreset: (id: string) => void;
}

const categoryIcons = {
  values: Braces,
  text: Type,
  audio: Music,
  dataset: ScanSearch,
  image: Image,
  model: Cpu,
  video: Video,
  other: Sparkles,
} satisfies Record<CategoryKey, typeof Box>;
// What people come to make first, then what supports it.
const categoryOrder: CategoryKey[] = ['image', 'video', 'audio', 'text', 'values', 'model', 'dataset', 'other'];

type LibraryTab = 'nodes' | 'inputs' | 'templates' | 'saved';

function libraryTabs(mode: StudioMode): { id: LibraryTab; label: string }[] {
  const first: LibraryTab[] = mode === 'easy' ? ['templates', 'nodes', 'inputs'] : ['nodes', 'inputs', 'templates'];
  return [...first, 'saved' as const].map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) }));
}

function SavedPresets({ presets, onAddPreset, onRemovePreset }: Pick<LibraryProps, 'presets' | 'onAddPreset' | 'onRemovePreset'>): ReactElement {
  return <div className="library-body">
    <div className="panel-heading"><strong>Saved presets</strong><small>{presets.length}</small></div>
    <div className="template-list">
      {presets.map((preset) => <div className="saved-preset" key={preset.id}>
        <button draggable onDragStart={(event) => {
          event.dataTransfer.setData(PRESET_DRAG_TYPE, preset.id);
          event.dataTransfer.effectAllowed = 'copy';
        }} onClick={() => onAddPreset(preset)} title="Add or drag this preset onto the canvas">
          <span className="template-icon"><Bookmark size={15} /></span>
          <span className="catalog-copy"><strong>{preset.title}</strong><small>{preset.nodes.length} nodes</small></span>
        </button>
        <button className="icon-button small" onClick={() => onRemovePreset(preset.id)} title={`Remove ${preset.title}`} aria-label={`Remove ${preset.title}`}><Trash2 size={13} /></button>
      </div>)}
      {!presets.length ? <div className="empty-state">Select nodes on the canvas, then choose Save preset to reuse them in other workflows.</div> : null}
    </div>
  </div>;
}

function libraryTab(picked: LibraryTab | null, mode: StudioMode, hasTemplates: boolean): LibraryTab {
  if (picked) return picked;
  return mode === 'easy' && hasTemplates ? 'templates' : 'nodes';
}

function focusInput(input: HTMLInputElement | null): void {
  input?.focus();
}

function searchVisible(collapsed: boolean, tab: LibraryTab): boolean {
  return !collapsed && tab === 'nodes';
}

export function Library({
  catalog,
  graph,
  templates,
  presets,
  workflowToolsAvailable,
  mode,
  collapsed,
  onCollapsedChange,
  onAddNode,
  onAddInput,
  onSelectInput,
  onLoadTemplate,
  onImportComfy,
  onPublishTemplate,
  onAddPreset,
  onRemovePreset,
}: LibraryProps): ReactElement {
  // Until the user picks a tab, follow the mode: Easy opens on templates when
  // there are any, Pro on nodes.
  const [pickedTab, setPickedTab] = useState<LibraryTab | null>(null);
  const tab = libraryTab(pickedTab, mode, templates.length > 0);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>('all');
  const searchInput = useRef<HTMLInputElement>(null);
  const focusSearchIntent = useRef(false);

  // When search is opened from the collapsed rail, focus the field once the
  // panel has expanded onto the Nodes tab.
  useEffect(() => {
    if (focusSearchIntent.current && searchVisible(collapsed, tab)) {
      focusSearchIntent.current = false;
      focusInput(searchInput.current);
    }
  }, [collapsed, tab]);

  const openSearch = () => {
    pickTab('nodes');
    onCollapsedChange(false);
    // Already showing the search field: no tab or rail change will re-run the
    // focus effect, so focus it now.
    if (searchVisible(collapsed, tab)) focusInput(searchInput.current);
    else focusSearchIntent.current = true;
  };

  const pickTab = (next: LibraryTab) => setPickedTab(next);

  const groups = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = catalog.filter((entry) =>
      [entry.kind, entry.title, entry.description, entry.category, providerId(entry)].some((value) =>
        String(value ?? '').toLowerCase().includes(normalized),
      ),
    );
    return filtered.reduce((result, entry) => {
      const category = categoryKey(entry.category);
      const entries = result.get(category) ?? [];
      entries.push(entry);
      result.set(category, entries);
      return result;
    }, new Map<CategoryKey, CatalogEntry[]>());
  }, [catalog, query]);

  const tabIcons: Record<LibraryTab, typeof Box> = { templates: LayoutTemplate, nodes: Box, inputs: FileInput, saved: Bookmark };
  const tabs = libraryTabs(mode);

  if (collapsed) {
    return (
      <aside className="library-rail" aria-label="Library">
        <button className="rail-btn" title="Expand library" aria-label="Expand library" onClick={() => onCollapsedChange(false)}>
          <PanelLeftOpen size={17} />
        </button>
        <span className="rail-divider" />
        <button className="rail-btn" title="Search nodes" aria-label="Search nodes" onClick={openSearch}>
          <Search size={17} />
        </button>
        {tabs.map((item) => {
          const Icon = tabIcons[item.id];
          return (
            <button
              key={item.id}
              className={`rail-btn ${tab === item.id ? 'active' : ''}`}
              title={item.label}
              aria-label={`Open ${item.label}`}
              onClick={() => { pickTab(item.id); onCollapsedChange(false); }}
            >
              <Icon size={17} />
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="library-panel" aria-label="Library">
      <div className="library-intro"><span className="workspace-eyebrow">Workflow components</span><h2>Node library</h2><p>Add nodes to build your workflow.</p></div>
      <div className="panel-tabs" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? 'active' : ''}
            onClick={() => pickTab(item.id)}
          >
            {item.label}
          </button>
        ))}
        <button className="panel-collapse" title="Collapse library" aria-label="Collapse library" onClick={() => onCollapsedChange(true)}>
          <PanelLeftClose size={15} />
        </button>
      </div>
      {tab === 'nodes' ? (
        <div className="library-body">
          <label className="search-field">
            <Search size={14} />
            <input ref={searchInput} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search nodes" aria-label="Search nodes" />
          </label>
          <div className="category-filters" role="group" aria-label="Filter nodes by category">
            <button aria-pressed={categoryFilter === 'all'} onClick={() => setCategoryFilter('all')}>All nodes</button>
            {categoryOrder.filter((category) => catalog.some((entry) => categoryKey(entry.category) === category)).map((category) => (
              <button key={category} aria-pressed={categoryFilter === category} onClick={() => setCategoryFilter(category)}>{categoryTitle(category)}</button>
            ))}
          </div>
          <div className="catalog-list">
            {[...groups.entries()].filter(([category]) => categoryFilter === 'all' || categoryFilter === category)
              .sort(([left], [right]) => categoryOrder.indexOf(left) - categoryOrder.indexOf(right))
              .map(([category, entries]) => {
                const Icon = categoryIcons[category];
                return (
                  <section className={`catalog-group cat-${category}`} key={category}>
                    <h3>
                      <span>{categoryTitle(category)}</span>
                      <small>{entries.length}</small>
                    </h3>
                    {entries.map((entry) => (
                      <button
                        className={`catalog-item ${mode === 'easy' ? 'roomy' : ''}`}
                        key={catalogKey(entry)}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData(NODE_DRAG_TYPE, catalogKey(entry));
                          event.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => onAddNode(entry)}
                        title={mode === 'easy' ? 'To add this node, select it or drag it onto the canvas' : entry.kind}
                      >
                        <span className="catalog-icon"><Icon size={15} strokeWidth={1.9} /></span>
                        <span className="catalog-copy">
                          <strong>{entry.title}</strong>
                          <NetworkBadge entry={entry} />
                          {mode === 'easy' ? (
                            entry.description ? <small className="clamp">{entry.description}</small> : null
                          ) : (
                            <small>
                              {entry.kind}
                              {providerId(entry) !== 'mere.run' ? <em className="provider-chip">{providerId(entry)}</em> : null}
                            </small>
                          )}
                        </span>
                        <span className="catalog-actions">
                          <GripVertical size={13} className="drag-hint" />
                          <Plus size={14} className="add-hint" />
                        </span>
                      </button>
                    ))}
                  </section>
                );
              })}
            {!catalog.length ? <div className="empty-state"><Cpu size={18} /> Catalog unavailable</div> : null}
            {catalog.length && ![...groups.entries()].some(([category, entries]) => entries.length && (categoryFilter === 'all' || categoryFilter === category)) ? (
              <div className="empty-state">No matching nodes. Try another search or category.</div>
            ) : null}
          </div>
        </div>
      ) : tab === 'inputs' ? (
        <div className="library-body">
          <div className="panel-heading">
            <strong>Workflow inputs</strong>
            <button className="icon-button small" onClick={onAddInput} title="Add input" aria-label="Add input"><Plus size={15} /></button>
          </div>
          <div className="input-list">
            {Object.entries(graph.inputs).map(([name, definition]) => (
              <button className="input-item" key={name} onClick={() => onSelectInput(name)}>
                <Box size={14} />
                <span className="catalog-copy">
                  <strong>{name}</strong>
                  <small>{mode === 'easy' ? friendlyType(definition.type) : definition.type}</small>
                </span>
                {definition.required ? <em className="required-chip">required</em> : null}
              </button>
            ))}
            {!Object.keys(graph.inputs).length ? (
              <div className="empty-state">
                {mode === 'easy'
                  ? <>Workflow inputs provide values when you run the workflow. To create an input, select <strong>Add input</strong>.</>
                  : 'No graph inputs'}
              </div>
            ) : null}
          </div>
        </div>
      ) : tab === 'saved' ? (
        <SavedPresets presets={presets} onAddPreset={onAddPreset} onRemovePreset={onRemovePreset} />
      ) : (
        <div className="library-body">
          <div className="panel-heading">
            <strong>{mode === 'easy' ? 'Choose a template' : 'Workflow templates'}</strong>
            <span className="panel-actions">
              {mode === 'pro' ? (
                <button
                  className="icon-button small"
                  onClick={onPublishTemplate}
                  disabled={!workflowToolsAvailable || !graph.nodes.length}
                  title="Publish workflow template"
                  aria-label="Publish workflow template"
                ><Upload size={15} /></button>
              ) : null}
              <button
                className="icon-button small"
                onClick={onImportComfy}
                disabled={!workflowToolsAvailable}
                title="Import ComfyUI workflow"
                aria-label="Import ComfyUI workflow"
              ><FileInput size={15} /></button>
            </span>
          </div>
          <div className="template-list">
            {templates.map((template) => (
              <button key={template.id} onClick={() => onLoadTemplate(template.id)}>
                <span className="template-icon"><LayoutTemplate size={15} /></span>
                <span className="catalog-copy">
                  <strong>{template.title}</strong>
                  <small className="clamp">{template.description}</small>
                  {template.tags.length ? (
                    <span className="tag-row">
                      {template.tags.slice(0, 3).map((tag) => <em key={tag}>{tag}</em>)}
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
            {!workflowToolsAvailable ? <div className="empty-state">Templates and ComfyUI import are unavailable in this environment.</div> : null}
            {workflowToolsAvailable && !templates.length ? <div className="empty-state">No templates</div> : null}
          </div>
        </div>
      )}
    </aside>
  );
}
