import { describe, expect, it } from 'vitest';
import { INITECH_MODEL } from '../../samples/initechModel';
import { SAMPLE_MEASURES } from '../../samples/sampleMeasures';
import { bind } from '../binder/binder';
import { splitMeasureDefinition } from '../definition';
import { tokenize } from '../lexer/lexer';
import { parse } from '../parser/parser';
import type { AstNode } from '../parser/ast';
import { analyzeContext } from './analyzer';
import { literalValues, type ReportFilter } from './reportFilters';
import { reportFilterNote, stepParts } from './stepParts';
import { buildTimeline } from './timeline';

function steps(text: string) {
  const start = splitMeasureDefinition(text).header!.expressionStart;
  const { root } = parse(tokenize(text, start).tokens);
  const binding = bind(root, { mode: 'convention', userChoices: {} });
  const analysis = analyzeContext(root, binding, text, undefined, INITECH_MODEL);
  const flat = buildTimeline(root, binding, analysis, text);
  const of = (entry: (typeof flat)[number]) => stepParts(entry, root, binding, analysis, text);
  const parts = (title: string, nth = 0) => {
    const entry = flat.filter((e) => e.title === title)[nth];
    if (!entry) throw new Error(`no step "${title}": ${flat.map((e) => e.title).join(' | ')}`);
    return of(entry);
  };
  return { flat, of, parts };
}

const lines = (p: ReturnType<ReturnType<typeof steps>['parts']>) => p.diff.map((d) => `${d.kind} ${d.text} — ${d.note}`);
const sample = (id: string) => SAMPLE_MEASURES.find((s) => s.id === id)!.expression;

describe('stepParts: what changes', () => {
  it('a filter argument shows the change it prepares; CALCULATE shows it applied', () => {
    const { parts } = steps(sample('percent-of-total'));
    const prepare = parts('Prepare filter: REMOVEFILTERS(Product[Category])');
    expect(prepare.prepared).toBe(true);
    expect(lines(prepare)).toEqual(['remove Product[Category] — REMOVEFILTERS removes these filters (when CALCULATE runs)']);
    expect(prepare.where.map((c) => c.text)).toEqual(['CALCULATE']);
    expect(lines(parts('CALCULATE applies its filters'))).toEqual(['remove Product[Category] — REMOVEFILTERS removes these filters']);
  });

  it('a filter that replaces, one added on top, and a relationship change', () => {
    const replace = steps('M = CALCULATE([Total Sales], Product[Category] = "Gadgets")').parts('CALCULATE applies its filters');
    expect(replace.diff[0]).toMatchObject({ kind: 'replace', note: 'replaces any filter on Product[Category]' });
    expect(replace.diff[0].target).toEqual({ kind: 'columns', columns: [{ table: 'Product', column: 'Category' }] });
    const keep = steps('M = CALCULATE([Total Sales], KEEPFILTERS(Product[Category] = "Gadgets"))').parts('CALCULATE applies its filters');
    expect(keep.diff[0]).toMatchObject({ kind: 'add', note: 'added on top of the filters there (KEEPFILTERS)' });
    expect(lines(steps(sample('sales-by-ship-date')).parts('CALCULATE applies its filters'))).toEqual([
      'relationship Uses the relationship Sales[Ship Date] – Date[Date] — USERELATIONSHIP',
    ]);
  });

  it('inside a loop: the loop, then the current row becoming a filter', () => {
    const { parts } = steps(sample('average-per-customer'));
    expect(lines(parts('AVERAGEX goes row by row'))).toEqual([
      'loop each row of VALUES(Customer[Customer Key]) — a current row, not a filter (row context)',
    ]);
    const measure = parts('Calculate [Total Sales]');
    expect(lines(measure)).toEqual(['row Customer[Customer Key] = the current row of AVERAGEX — the current row becomes a filter (context transition)']);
    expect(measure.where.map((c) => c.text)).toEqual(['AVERAGEX ↻ VALUES(Customer[Customer Key])']);
  });

  it('filters DAX removes by itself say so, with the reason', () => {
    const p = steps(`M = CALCULATE([Total Sales], 'Date'[Date] >= DATE(2026, 1, 1))`).parts('CALCULATE applies its filters');
    expect(p.diff[0]).toMatchObject({ kind: 'remove', text: 'table Date', nodeId: null });
    expect(p.diff[0].note).toMatch(/^removed automatically: a relationship uses the date column Date\[Date\]/);
  });

  it('nested: where lists the loops and CALCULATEs around the step, outermost first', () => {
    const p = steps('M = SUMX(Customer, CALCULATE([Total Sales], ALL(Plant)))').parts('Calculate [Total Sales]');
    expect(p.where.map((c) => `${c.kind} ${c.text}`)).toEqual(['loop SUMX ↻ Customer', 'calculate CALCULATE']);
  });

  it("nothing is lost: every operation of every built-in example's steps becomes a diff line", () => {
    for (const s of SAMPLE_MEASURES) {
      const { flat, of } = steps(s.expression);
      for (const entry of flat) {
        const p = of(entry);
        const expected = entry.operations.reduce((n, op) => n + (op.kind === 'context-transition' ? op.added.length : 1), 0);
        expect(p.diff.length, `${s.id}: ${entry.title}`).toBeGreaterThanOrEqual(expected);
        if (entry.kind === 'filter-input') expect(p.diff.length, `${s.id}: ${entry.title}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('stepParts: naming the report filters a line meets', () => {
  const category = (...values: string[]): ReportFilter => ({ kind: 'values', column: { table: 'Product', column: 'Category' }, values, source: 'visual-row' });
  const CALC = 'CALCULATE applies its filters';
  const note = (text: string, filters: ReportFilter[], title = CALC) => {
    const { flat, of } = steps(text);
    const line = of(flat.find((e) => e.title.startsWith(title))!).diff.find((d) => d.kind === 'add' || d.kind === 'replace')!;
    return reportFilterNote(line, filters, INITECH_MODEL);
  };
  const KEEP = 'M = CALCULATE([Total Sales], KEEPFILTERS(Product[Category] = "Widgets"))';

  it('KEEPFILTERS on the row\'s own column: no rows match both, or what is left', () => {
    expect(note(KEEP, [category('Gadgets')])).toBe(`; with the report's "Gadgets": no rows match both`);
    expect(note(KEEP, [category('Widgets')])).toBe(`; only "Widgets" is left`);
    expect(note(KEEP, [category('Gadgets', 'Widgets')])).toBe(`; only "Widgets" is left`);
    // Text compares without case, as in DAX.
    expect(note(KEEP, [category('widgets')])).toBe(`; only "widgets" is left`);
    expect(note('M = CALCULATE([Total Sales], KEEPFILTERS(Product[Category] IN {"Widgets", "Gizmos"}))', [category('Gizmos', 'Gadgets')])).toBe(`; only "Gizmos" is left`);
  });

  it('the filter argument\'s own step says the same', () => {
    expect(note(KEEP, [category('Gadgets')], 'Prepare filter: KEEPFILTERS')).toBe(`; with the report's "Gadgets": no rows match both`);
  });

  it('says nothing when it can\'t be sure, or there is nothing to say', () => {
    // A report filter on another column, none at all, or a value of another type.
    expect(note(KEEP, [{ kind: 'values', column: { table: 'Plant', column: 'Plant Name' }, values: ['Austin'] }])).toBe('');
    expect(note(KEEP, [])).toBe('');
    expect(note(KEEP, [{ kind: 'values', column: { table: 'Product', column: 'Category' }, values: [1] }])).toBe('');
    // Not simple code: the general note stays.
    expect(note('M = CALCULATE([Total Sales], KEEPFILTERS(Product[Category] = UPPER("widgets")))', [category('Gadgets')])).toBe('');
    // REMOVEFILTERS in the same CALCULATE takes the report's filter away first, whatever the argument order.
    expect(note('M = CALCULATE([Total Sales], KEEPFILTERS(Product[Category] = "Widgets"), REMOVEFILTERS(Product))', [category('Gadgets')])).toBe('');
  });

  it('a filter that replaces names the report filter that no longer applies', () => {
    expect(note('M = CALCULATE([Total Sales], Product[Category] = "Widgets")', [category('Gadgets')])).toBe(`; the report's filter Product[Category] = "Gadgets" no longer applies inside`);
    expect(note('M = CALCULATE([Total Sales], ALL(Product), Product[Category] = "Widgets")', [category('Gadgets')])).toBe('');
  });

  it('a current row that becomes a filter knows its loop', () => {
    const { parts, flat } = steps(sample('average-per-customer'));
    const line = parts('Calculate [Total Sales]').diff[0];
    const loop = flat.find((e) => e.title === 'AVERAGEX goes row by row')!;
    expect(line.iteratorNodeId).toBe(loop.nodeId);
  });

  it('the KEEPFILTERS filter itself carries its values (for the Filters box)', () => {
    const { flat } = steps(KEEP);
    const calculate = flat.find((e) => e.title === CALC)!;
    const entry = calculate.innerContext!.filter.entries.find((e) => e.mode === 'intersect')!;
    expect(entry.values).toEqual({ column: { table: 'Product', column: 'Category' }, values: ['Widgets'] });
    expect(steps('M = CALCULATE([Total Sales], Product[Category] = "Widgets")').flat.find((e) => e.title === CALC)!.innerContext!.filter.entries[0].values).toBeUndefined();
  });

  it('reads values only from simple code', () => {
    const read = (code: string) => {
      const text = `M = ${code}`;
      const { root } = parse(tokenize(text, 4).tokens);
      return literalValues(root as AstNode);
    };
    expect(read('Product[Category] = "A"')).toEqual({ column: { table: 'Product', column: 'Category' }, values: ['A'] });
    expect(read('"A" = Product[Category]')).toEqual({ column: { table: 'Product', column: 'Category' }, values: ['A'] });
    expect(read('KEEPFILTERS(Product[Price] IN {1, 2})')).toEqual({ column: { table: 'Product', column: 'Price' }, values: [1, 2] });
    expect(read('Product[Category] <> "A"')).toBeNull();
    expect(read('Product[Category] IN {"A", [M]}')).toBeNull();
  });
});
