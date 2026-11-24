import { describe, expect, it } from 'vitest';
import customerTmdl from '../../samples/Initech/Initech.SemanticModel/definition/tables/Customer.tmdl?raw';
import dateTmdl from '../../samples/Initech/Initech.SemanticModel/definition/tables/Date.tmdl?raw';
import plantTmdl from '../../samples/Initech/Initech.SemanticModel/definition/tables/Plant.tmdl?raw';
import productTmdl from '../../samples/Initech/Initech.SemanticModel/definition/tables/Product.tmdl?raw';
import salesTmdl from '../../samples/Initech/Initech.SemanticModel/definition/tables/Sales.tmdl?raw';
import { INITECH_MODEL } from './initechModel';
import { INITECH_FILTER_VALUES } from './initechValues';
import { SAMPLE_MEASURES } from './sampleMeasures';

const valuesOf = (table: string, column: string) => INITECH_FILTER_VALUES.find((c) => c.column.table === table && c.column.column === column)?.values;

/** The text values in one position of a DATATABLE's rows, e.g. the Category of every product. */
function datatableColumn(tmdl: string, position: number): string[] {
  const rows = [...tmdl.matchAll(/\{(\d+), ([^{}]*)\}/g)].map((m) => [m[1], ...m[2].split(', ')]);
  return [...new Set(rows.map((r) => r[position].replace(/^"|"$/g, '')))].sort();
}

describe('the sample values offered offline', () => {
  it('match the Initech sample data', () => {
    expect(valuesOf('Product', 'Category')).toEqual(datatableColumn(productTmdl, 2));
    expect(valuesOf('Product', 'Product')).toEqual(datatableColumn(productTmdl, 1));
    expect(valuesOf('Plant', 'Plant Name')).toEqual(datatableColumn(plantTmdl, 1));
    expect(customerTmdl).toContain('SWITCH(MOD([Value], 4), 0, "North", 1, "South", 2, "East", "West")');
    expect(dateTmdl).toContain('CALENDAR(DATE(2024, 1, 1), DATE(2026, 12, 31))');
    expect(valuesOf('Date', 'Year')).toEqual([2024, 2025, 2026]);
  });

  it('are on columns of the sample model', () => {
    for (const { column } of INITECH_FILTER_VALUES) {
      expect(INITECH_MODEL.tables.includes(column.table), `${column.table}[${column.column}]`).toBe(true);
    }
  });

  it('the Widget Sales examples are the same measures as in the Initech report', () => {
    const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
    for (const id of ['widget-sales', 'widget-sales-keep-filters']) {
      const sample = SAMPLE_MEASURES.find((s) => s.id === id)!;
      const [, name, body] = /^([^=\n]+?)\s*=\s*\n([\s\S]*)$/.exec(sample.expression)!;
      const inReport = new RegExp(`measure '${name.replace(/[()]/g, '\\$&')}' =\\s*([\\s\\S]*?)\\n\\t\\tformatString`).exec(salesTmdl);
      expect(inReport, name).not.toBeNull();
      expect(normalize(body)).toBe(normalize(inReport![1]));
    }
  });
});
