import { reportFilterNote, DIFF_MEANING, DIFF_SYMBOL, type DiffLine } from '../engine/context/stepParts';
import type { RowChoice } from '../engine/context/stepQuery';
import { findNode, type AstNode } from '../engine/parser/ast';
import { useRelationships } from './relationshipContext';
import { useReportFilters } from './reportFiltersContext';
import { rowText } from './valueFormat';

/**
 * "What changes": one line per change (+ added, ⇄ replaces, − removed, ↻ row, ⇆ relationship, ? not
 * checked), each with a short note and a link to its code, then a key to the symbols used. Shared by the
 * Step tab and the Selected part tab. Where the report's filters or a picked row are known, the line names them.
 */
export function DiffList({
  lines,
  root,
  onShowInCode,
  rowFor,
}: {
  lines: readonly DiffLine[];
  root: AstNode | null;
  /** "show in code": points at that part of the code, staying on this step. */
  onShowInCode: (node: AstNode) => void;
  /** The row picked in each loop (by the loop's node id), when connected. */
  rowFor?: (iteratorNodeId: number) => RowChoice | undefined;
}) {
  const filters = useReportFilters();
  const model = useRelationships();
  const kinds = [...new Set(lines.map((d) => d.kind))];
  return (
    <div className="step-diff">
      <p className="step-subheading">What changes</p>
      {lines.length === 0 ? (
        <p className="diff-none">· Nothing: the filters stay as they are.</p>
      ) : (
        <ul className="diff">
          {lines.map((line, i) => {
            const row = line.kind === 'row' && line.iteratorNodeId !== undefined ? rowFor?.(line.iteratorNodeId) : undefined;
            return (
              <li key={i} className={`diff-${line.kind}`}>
                <span className="diff-symbol" title={DIFF_MEANING[line.kind]} aria-label={DIFF_MEANING[line.kind]}>
                  {DIFF_SYMBOL[line.kind]}
                </span>
                <code>{line.text}</code>
                <span className="diff-note">
                  {line.note}
                  {row && `; here ${rowText(row)}`}
                  {reportFilterNote(line, filters, model)}
                  {line.nodeId !== null && findNode(root, line.nodeId) && (
                    <>
                      {' '}
                      <button type="button" className="link-button diff-link" onClick={() => onShowInCode(findNode(root, line.nodeId!)!)}>
                        show in code
                      </button>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {kinds.length > 0 && (
        <p className="diff-key">
          {kinds.map((k) => (
            <span key={k}>
              <b>{DIFF_SYMBOL[k]}</b> {DIFF_MEANING[k].replace(/ \(.*\)$/, '').toLowerCase()}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
