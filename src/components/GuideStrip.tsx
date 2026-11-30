import type { ReactNode } from 'react';
import type { GuideAction, GuideView } from '../app/guide';
import { Icon } from './Icons';

/** `**bold**` and `*italic*` in a guide sentence. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

/** The paragraphs, with consecutive "• " lines as one list. */
function paragraphs(lines: readonly string[]): ReactNode[] {
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('• ')) {
      out.push(
        <p key={i} className="guide-text">
          {inline(lines[i])}
        </p>,
      );
      continue;
    }
    const items: string[] = [];
    const first = i;
    while (i < lines.length && lines[i].startsWith('• ')) items.push(lines[i++].slice(2));
    i--;
    out.push(
      <ul key={first} className="guide-list">
        {items.map((item, j) => (
          <li key={j}>{inline(item)}</li>
        ))}
      </ul>,
    );
  }
  return out;
}

/**
 * The guided example's coach line: what to do or what it means, and its buttons. Sits above the workspace, outside
 * the panes that fold, so it is always in view. When a button is to be clicked, it shows a copy of that button
 * (which pulses on screen too), so you know what to look for.
 */
export function GuideStrip({ view, onAction }: { view: GuideView; onAction: (action: GuideAction) => void }) {
  return (
    <section className={`guide-strip${view.paused ? ' is-paused' : ''}`} aria-label="Guided example" aria-live="polite">
      <div className="guide-body">
        <p className="guide-title">
          <span className="guide-badge">Guide</span> {view.title}
        </p>
        {view.pointAt && (
          <p className="guide-callout">
            {view.pointAt === 'filters' ? (
              <>
                <span className="guide-callout-copy is-pill" aria-hidden="true">
                  <span className="data-pill-f">F</span> No filters ▾
                </span>
                Click this button, at the top of the screen.
              </>
            ) : (
              <>
                <span className="guide-callout-copy is-next" aria-hidden="true">
                  Next <Icon name="next" />
                </span>
                Press this button (or the → key).
              </>
            )}
          </p>
        )}
        {paragraphs(view.text)}
      </div>
      <div className="guide-actions">
        {view.actions.map((a) => (
          <button key={a.id} type="button" className={a.primary ? 'primary-button' : 'secondary-button'} onClick={() => onAction(a.id)}>
            {a.label}
          </button>
        ))}
      </div>
    </section>
  );
}
