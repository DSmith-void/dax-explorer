/**
 * Report filters: a concrete stand-in for "F", the filters coming from the report.
 *
 * Symbolically, F is unknown. To calculate real values, the user chooses a place in the report:
 * filters typed in by hand, or the filters of a visual (from its query). This module holds that
 * choice as structured data, turns it into DAX, and works out which of these filters a step removes.
 */
import { columnText } from './describe';
import type { AstNode } from '../parser/ast';
import type { ColumnName, FilterTarget, Removal } from './model';
import { expandedCovers, type RelationshipModel } from './relationships';

/** A value a column can be filtered to. `null` is BLANK; dates are ISO strings ("2024-01-31" or "2024-01-31T08:00:00"). */
/** Infinity and "not a number" (0/0), which JSON can't write as numbers. */
export type SpecialNumber = { number: 'Infinity' | '-Infinity' | 'NaN' };

export type FilterValue = string | number | boolean | null | { date: string } | SpecialNumber;

export const isSpecialNumber = (value: unknown): value is SpecialNumber =>
  typeof value === 'object' && value !== null && 'number' in value;

export type ReportFilter =
  /** The column is limited to these values (one value: "= value"). */
  | { kind: 'values'; column: ColumnName; values: FilterValue[]; source?: ReportFilterSource }
  /**
   * A filter table taken as-is from a visual's query (for example a "Top 5" or a date range).
   * `dax` is a table expression; `columns` are the columns it filters.
   */
  | { kind: 'table'; columns: ColumnName[]; dax: string; description: string; source?: ReportFilterSource };

/**
 * Where a report filter comes from, when it was taken from a visual: one of the visual's own rows or
 * columns ("Use this row"), or a filter from outside the visual (a slicer, the filter pane). Unknown for
 * filters typed in by hand. ALLSELECTED treats the two differently.
 */
export type ReportFilterSource = 'visual-row' | 'visual-filter';

/** Does an ALLSELECTED removal cover this column? */
export function visualRemovalCovers(removal: Extract<Removal, { kind: 'visual' }>, column: ColumnName): boolean {
  if (removal.columns) return removal.columns.some((c) => sameColumn(c, column));
  if (removal.table !== null) return same(removal.table, column.table);
  return true;
}

/** How a report filter stands at some step. */
export type ReportFilterStatus = 'applies' | 'removed' | 'maybe-removed';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const sameColumn = (a: ColumnName, b: ColumnName) => same(a.table, b.table) && same(a.column, b.column);

/** A column reference that is always valid DAX: 'Table'[Column], with quotes and brackets escaped. */
export function columnDax(column: ColumnName): string {
  if (column.table === '') throw new Error(`Report filters need a table name: [${column.column}]`);
  return `'${column.table.replace(/'/g, "''")}'[${column.column.replace(/]/g, ']]')}]`;
}

/** A DAX literal for a filter value. */
export function daxLiteral(value: FilterValue): string {
  if (value === null) return 'BLANK()';
  if (typeof value === 'boolean') return value ? 'TRUE()' : 'FALSE()';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Not a usable number: ${value}`);
    return String(value);
  }
  if (typeof value === 'string') return `"${value.replace(/"/g, '""')}"`;
  if (isSpecialNumber(value)) return value.number === 'Infinity' ? '1 / 0' : value.number === '-Infinity' ? '-1 / 0' : '0 / 0';
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?)?$/.exec(value.date);
  if (!match) throw new Error(`Not a date: ${value.date}`);
  const [, y, mo, d, h, mi, s, fraction] = match;
  const date = `DATE(${Number(y)}, ${Number(mo)}, ${Number(d)})`;
  if (h === undefined) return date;
  const time = `${date} + TIME(${Number(h)}, ${Number(mi)}, ${Number(s ?? 0)})`;
  // TIME takes whole seconds; the fraction of a second is added as a fraction of a day.
  return fraction ? `${time} + ${Number(fraction)} / 86400` : time;
}

/**
 * True when a date value has a fraction of a second. Power BI stores dates as a fraction of a day, so such a
 * value written back as text may not equal the stored one exactly: rows are then found within a millisecond.
 */
export function hasFractionOfSecond(value: FilterValue): boolean {
  return value !== null && typeof value === 'object' && 'date' in value && /\.\d*[1-9]/.test(value.date);
}

/** The filter as a DAX table expression, ready to be a CALCULATE filter argument. */
export function reportFilterDax(filter: ReportFilter): string {
  if (filter.kind === 'table') return filter.dax;
  return `TREATAS({${filter.values.map(daxLiteral).join(', ')}}, ${columnDax(filter.column)})`;
}

/** How a value is shown to people. */
export function valueText(value: FilterValue): string {
  if (value === null) return '(Blank)';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return `"${value}"`;
  if (isSpecialNumber(value)) return value.number;
  return value.date.replace('T', ' ');
}

/** Plain text, e.g. `Product[Category] = "Widgets"` or `Product[Category] is one of "A", "B"`. */
export function reportFilterText(filter: ReportFilter): string {
  if (filter.kind === 'table') return filter.description;
  if (filter.values.length === 1) return `${columnText(filter.column)} = ${valueText(filter.values[0])}`;
  if (filter.values.length === 0) return `${columnText(filter.column)} has no values selected`;
  return `${columnText(filter.column)} is one of ${filter.values.map(valueText).join(', ')}`;
}

export function reportFilterColumns(filter: ReportFilter): ColumnName[] {
  return filter.kind === 'values' ? [filter.column] : filter.columns;
}

/**
 * Whether a report filter still applies after these removals.
 *
 * A removal on the filter's own column or table removes it. Removing a whole table can also remove
 * filters on related tables (through relationships); that isn't checked here, so filters on other
 * tables are then "maybe-removed" rather than guessed either way.
 */
/**
 * @param model when known, a removal from a whole table is certain to cover (or not) a filter on another
 *   table: it covers the tables in its expanded table. Without it, that stays "maybe".
 */
export function reportFilterStatus(filter: ReportFilter, removals: readonly Removal[], model?: RelationshipModel | null): ReportFilterStatus {
  const columns = reportFilterColumns(filter);
  // In order: a later ALLSELECTED can bring back a slicer filter that an earlier ALL removed.
  let status: ReportFilterStatus = 'applies';
  const removed = () => {
    status = 'removed';
  };
  for (const removal of removals) {
    if (removal.kind === 'visual') {
      if (!columns.some((c) => visualRemovalCovers(removal, c))) continue;
      status = filter.source === 'visual-row' ? 'removed' : filter.source === 'visual-filter' ? 'applies' : 'maybe-removed';
      continue;
    }
    if (removal.kind === 'all') {
      removed();
      continue;
    }
    if (removal.kind === 'column') {
      if (columns.some((c) => sameColumn(c, removal.column))) removed();
      continue;
    }
    const inTable = columns.filter((c) => same(c.table, removal.table));
    if (inTable.length > 0) {
      if (inTable.every((c) => !removal.except.some((kept) => sameColumn(kept, c)))) removed();
    } else if (model) {
      if (columns.some((c) => c.table !== '' && expandedCovers(model, removal.table, c.table))) removed();
    } else if (status === 'applies') {
      status = 'maybe-removed';
    }
  }
  return status;
}

/**
 * The report filters on these columns (or this table) that still apply after these removals: the ones a filter
 * on the same target meets. One rule for the hints and the step lines.
 */
export function reportFiltersOn(target: FilterTarget, removals: readonly Removal[], filters: readonly ReportFilter[], model?: RelationshipModel | null): ReportFilter[] {
  if (target.kind === 'unknown') return [];
  const on = (c: ColumnName) => (target.kind === 'table' ? same(c.table, target.table) : target.columns.some((t) => sameColumn(t, c)));
  return filters.filter((f) => reportFilterColumns(f).some(on) && reportFilterStatus(f, removals, model) === 'applies');
}

/** One column limited to some values, as read from simple code (`Col = "A"`, `Col IN { "A", "B" }`). */
export interface ColumnValues {
  column: ColumnName;
  values: (string | number | boolean)[];
}

/**
 * The values a filter written as simple code allows: `Table[Column] = value` (either way round) or
 * `Table[Column] IN { value, … }`, also inside KEEPFILTERS. Null for anything else.
 */
export function literalValues(node: AstNode | null): ColumnValues | null {
  if (!node) return null;
  if (node.kind === 'FunctionCall' && node.name.toUpperCase() === 'KEEPFILTERS' && node.args.length === 1) return literalValues(node.args[0]);
  if (node.kind !== 'BinaryOp') return null;
  const column = (n: AstNode): ColumnName | null => (n.kind === 'ColumnRef' && n.table !== '' ? { table: n.table, column: n.column } : null);
  if (node.operator === '=') {
    const left = column(node.left);
    const col = left ?? column(node.right);
    const value = literal(left ? node.right : node.left);
    return col && value !== undefined ? { column: col, values: [value] } : null;
  }
  if (node.operator === 'IN' && node.right.kind === 'TableConstructor') {
    const col = column(node.left);
    const values = node.right.items.map(literal);
    return col && values.length > 0 && values.every((v) => v !== undefined) ? { column: col, values: values as (string | number | boolean)[] } : null;
  }
  return null;
}

/** A plain text, number or TRUE/FALSE literal; undefined for anything else. */
function literal(node: AstNode): string | number | boolean | undefined {
  if (node.kind === 'StringLiteral' || node.kind === 'NumberLiteral' || node.kind === 'BooleanLiteral') return node.value;
  return undefined;
}

/**
 * In a few words, what KEEPFILTERS leaves of the report filters it meets on its column: `with the report's
 * "Gadgets": no rows match both`, or `only "Widgets" is left`. Null when nothing can be said for certain.
 * Shared by the step line and the Filters box.
 */
export function keepFiltersLeaves(added: ColumnValues, met: readonly ReportFilter[]): string | null {
  const list = (values: FilterValue[]) => values.map(valueText).join(', ');
  for (const filter of met) {
    const left = valuesLeft(added, filter);
    if (left === null || filter.kind !== 'values') continue;
    return left.length === 0 ? `with the report's ${list(filter.values)}: no rows match both` : `only ${list(left)} is left`;
  }
  return null;
}

/** Are two values the same for a filter? Text ignores case, as in DAX. Null when the types differ (not checked). */
function sameValue(a: FilterValue, b: FilterValue): boolean | null {
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase();
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return a === b;
  return null;
}

/**
 * What is left when KEEPFILTERS adds `added` on top of a report filter on the same column: the report's values that
 * pass both (an empty list: no rows match both). Null when that can't be said for certain.
 */
export function valuesLeft(added: ColumnValues, filter: ReportFilter): FilterValue[] | null {
  if (filter.kind !== 'values' || !sameColumn(filter.column, added.column)) return null;
  const left: FilterValue[] = [];
  for (const value of filter.values) {
    let match = false;
    for (const other of added.values) {
      const same = sameValue(value, other);
      if (same === null) return null;
      if (same) match = true;
    }
    if (match) left.push(value);
  }
  return left;
}
