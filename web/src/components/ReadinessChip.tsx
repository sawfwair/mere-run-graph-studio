import { useCallback, useState, type ReactElement } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, CircleAlert } from 'lucide-react';

import type { ReadinessIssue } from '../readiness';
import { MenuList } from './Menu';

/** The next thing to do before this workflow can run, one click from doing it. */
export function ReadinessChip({ issues, health, onSelect }: {
  /** Null until the runtime has said what each node needs. */
  issues: ReadinessIssue[] | null;
  health: 'connecting' | 'ready' | 'error';
  onSelect: (issue: ReadinessIssue) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!issues) {
    return <span className="readiness" role="status">{health === 'connecting' ? 'Checking this workflow' : 'Connect to mere.run to check this workflow'}</span>;
  }
  const [first] = issues;
  if (!first) return <span className="readiness ready" role="status"><CheckCircle2 size={14} /> Ready to run</span>;

  const several = issues.length > 1;
  return (
    <div className="menu-anchor readiness-anchor">
      <button className={`readiness ${first.severity}`} onClick={() => (several ? setOpen((current) => !current) : onSelect(first))}
        aria-haspopup={several ? 'menu' : undefined} aria-expanded={several ? open : undefined}>
        {first.severity === 'blocker' ? <CircleAlert size={14} /> : <AlertTriangle size={14} />}
        <span>{first.title}</span>
        {several ? <><b>+{issues.length - 1}</b><ChevronDown size={12} /></> : <ArrowRight size={12} />}
      </button>
      {open && several ? (
        <MenuList label="Left to finish" className="readiness-menu" onClose={close} items={issues.map((issue) => ({
          id: issue.id,
          label: issue.title,
          icon: issue.severity === 'blocker' ? <CircleAlert size={14} className="issue-blocker" /> : <AlertTriangle size={14} className="issue-warning" />,
          run: () => onSelect(issue),
        }))} />
      ) : null}
    </div>
  );
}
