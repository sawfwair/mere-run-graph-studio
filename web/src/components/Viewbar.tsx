import type { ReactElement } from 'react';
import { AppWindow, CloudCog, Columns2, FileJson2, Frame, LibraryBig, Play, Search, SlidersHorizontal, Sparkles, Workflow } from 'lucide-react';

import { shortcutLabel } from '../platform';
import { viewAvailableInMode, type StudioMode, type StudioView } from '../ui';

const VIEWS: { view: StudioView; label: string; title: string; icon: typeof Play; className?: string }[] = [
  { view: 'app', label: 'App', title: 'App: a form with results (0)', icon: AppWindow, className: 'app-tab' },
  { view: 'canvas', label: 'Canvas', title: 'Canvas (1)', icon: Workflow },
  { view: 'board', label: 'Board', title: 'Comparison board', icon: Columns2 },
  { view: 'program', label: 'Program', title: 'Program (2)', icon: Frame },
  { view: 'json', label: 'JSON', title: 'Graph JSON (3)', icon: FileJson2 },
  { view: 'prepare', label: 'Prepare', title: 'Prepare (4)', icon: CloudCog },
  { view: 'runs', label: 'Runs', title: 'Runs (5)', icon: Play },
  // The side panels become views of their own when there is no room beside the canvas.
  { view: 'catalog', label: 'Library', title: 'Library', icon: LibraryBig, className: 'mobile-catalog-tab' },
  { view: 'inspector', label: 'Inspect', title: 'Inspector', icon: SlidersHorizontal, className: 'compact-inspector-tab' },
];

export function Viewbar({ view, mode, boardCount, canAsk, askOpen, onView, onSearch, onAsk }: {
  view: StudioView;
  mode: StudioMode;
  boardCount: number;
  canAsk: boolean;
  askOpen: boolean;
  onView: (view: StudioView) => void;
  onSearch: () => void;
  onAsk: () => void;
}): ReactElement {
  return (
    <div className="viewbar">
      <div className="segmented" role="tablist" aria-label="Views">
        {VIEWS.filter((item) => viewAvailableInMode(item.view, mode)).map(({ view: target, label, title, icon: Icon, className = '' }) => (
          <button key={target} role="tab" aria-selected={view === target} title={title} className={`${className}${view === target ? ' active' : ''}`.trim()} onClick={() => onView(target)}>
            <Icon size={14} /> {label}{target === 'board' && boardCount ? ` ${boardCount}` : ''}
          </button>
        ))}
      </div>
      <div className="viewbar-tools">
        <button className="palette-hint" onClick={onSearch} title={`Search actions, nodes, and templates (${shortcutLabel('mod+k')})`}><Search size={13} /><span>Search</span><kbd>{shortcutLabel('mod+k')}</kbd></button>
        {canAsk ? <button className="ask-button" aria-label="Ask for a change" aria-expanded={askOpen} onClick={onAsk} title={`Ask for a change (${shortcutLabel('mod+j')})`}><Sparkles size={14} /><span>Ask</span></button> : null}
      </div>
    </div>
  );
}
