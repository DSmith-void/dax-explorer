/**
 * The values of the Initech sample's columns that make sense as a report filter, so the built-in examples can be
 * given report filters without a connected report. Copied from the sample's own data
 * (samples/Initech/…/tables/*.tmdl); a test checks they still match. Synthetic data only.
 */
import type { ColumnName } from '../engine/context/model';
import type { FilterValue } from '../engine/context/reportFilters';

export interface OfflineColumn {
  column: ColumnName;
  values: FilterValue[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const INITECH_FILTER_VALUES: readonly OfflineColumn[] = [
  { column: { table: 'Customer', column: 'Region' }, values: ['East', 'North', 'South', 'West'] },
  { column: { table: 'Date', column: 'Year' }, values: [2024, 2025, 2026] },
  { column: { table: 'Date', column: 'Month' }, values: MONTHS },
  { column: { table: 'Date', column: 'Month Number' }, values: MONTHS.map((_, i) => i + 1) },
  { column: { table: 'Plant', column: 'Plant Name' }, values: ['Austin', 'Dallas', 'Houston', 'Unknown'] },
  { column: { table: 'Product', column: 'Category' }, values: ['Doohickeys', 'Gadgets', 'Gizmos', 'Widgets'] },
  {
    column: { table: 'Product', column: 'Product' },
    values: [
      'Doohickey L',
      'Doohickey M',
      'Doohickey S',
      'Gadget Max',
      'Gadget Mini',
      'Gadget Ultra',
      'Gizmo Classic',
      'Gizmo Deluxe',
      'Gizmo Lite',
      'Widget Basic',
      'Widget Plus',
      'Widget Pro',
    ],
  },
];
