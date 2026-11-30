/**
 * The guided example: a first run through one measure, Widget Sales, in the Gadgets row of a visual by Category.
 * The user sets that filter themselves (a skill they need), then sees CALCULATE replace it, then KEEPFILTERS add
 * to it. Pure: what to show is worked out from the app's state, so each step checks what the user did, not where
 * they clicked, and wandering off just pauses it.
 *
 * Remembered in this browser (localStorage, through usePersistentState): whether it was done, skipped or left
 * halfway. Shown by itself only on a first run; it can always be started again from Help.
 */
import type { ReportFilter } from '../engine/context/reportFilters';

/** Bump when the guide gains a part worth offering to people who have already seen it. */
export const GUIDE_VERSION = 1;

export const GUIDE_MEASURE = 'widget-sales';
export const GUIDE_KEEP_MEASURE = 'widget-sales-keep-filters';

export type GuideStep = 'set-filter' | 'replace' | 'keep' | 'finish';
export const GUIDE_STEPS: readonly GuideStep[] = ['set-filter', 'replace', 'keep', 'finish'];

export interface GuideMemory {
  version: number;
  status: 'done' | 'skipped' | 'in-progress';
  /** Where it was left (only for in-progress). */
  step: GuideStep;
}

export const isGuideMemory = (value: unknown): value is GuideMemory | null =>
  value === null ||
  (typeof value === 'object' &&
    value !== null &&
    typeof (value as GuideMemory).version === 'number' &&
    ['done', 'skipped', 'in-progress'].includes((value as GuideMemory).status) &&
    GUIDE_STEPS.includes((value as GuideMemory).step));

/**
 * What the start screen offers about the guide:
 *  - welcome: never seen it, and not connected to a report of one's own: the big card ("Start" / "Skip");
 *  - resume: left halfway last time: "Continue where you left off" / "Skip" (once: choosing anything else skips it);
 *  - link: everyone else (done, skipped, or there to work on their own report): a small "Try the guided example".
 */
export function guideOffer(memory: GuideMemory | null, connectedToOwnReport: boolean): 'welcome' | 'resume' | 'link' {
  if (connectedToOwnReport) return 'link';
  if (memory === null) return 'welcome';
  if (memory.status === 'in-progress') return 'resume';
  return 'link';
}

/** Should the app open on the start screen (instead of the first example), to offer the guide? */
export const opensOnStart = (memory: GuideMemory | null) => memory === null || memory.status === 'in-progress';

const isGadgets = (f: ReportFilter) =>
  f.kind === 'values' &&
  f.column.table.toLowerCase() === 'product' &&
  f.column.column.toLowerCase() === 'category' &&
  f.values.length === 1 &&
  typeof f.values[0] === 'string' &&
  f.values[0].toLowerCase() === 'gadgets';

/** The filter the guide asks for: Product[Category] = "Gadgets" (alone, as one row of the visual). */
export const GUIDE_FILTER: ReportFilter = { kind: 'values', column: { table: 'Product', column: 'Category' }, values: ['Gadgets'] };
export const hasGuideFilter = (filters: readonly ReportFilter[]) => filters.some(isGadgets);
/** Adds the guide's filter ("Do it for me"), replacing any other filter on Category, as Add a filter does. */
export const withGuideFilter = (filters: readonly ReportFilter[]): ReportFilter[] => [
  ...filters.filter((f) => !(f.kind === 'values' && f.column.table.toLowerCase() === 'product' && f.column.column.toLowerCase() === 'category')),
  GUIDE_FILTER,
];
export const withoutGuideFilter = (filters: readonly ReportFilter[]): ReportFilter[] => filters.filter((f) => !isGadgets(f));

/** The app's state the guide looks at. */
export interface GuideState {
  /** The built-in example on screen (its id), or null for anything else. */
  sampleId: string | null;
  filters: readonly ReportFilter[];
  /** The current step is the measure's own CALCULATE step, or past it (not counting measures stepped into). */
  atCalculate: boolean;
  /** Connected to a report that isn't the Initech sample: the example's code doesn't fit it. */
  connectedElsewhere: boolean;
}

export type GuideAction = 'do-filter' | 'try-keep' | 'finish' | 'close' | 'back' | 'end';

export interface GuideView {
  /** Short title, e.g. "1 of 3 · Pick a row of the visual". */
  title: string;
  /** One paragraph each, one idea per sentence. `**bold**` for names on screen; a paragraph starting "• " is a bullet. */
  text: string[];
  actions: { id: GuideAction; label: string; primary?: boolean }[];
  /** The button to click now: it pulses, and the strip shows a copy of it. */
  pointAt?: 'filters' | 'next';
  paused?: boolean;
}

const END = { id: 'end' as const, label: 'End guide' };

/** What the guide strip says at this step, given what is on screen. */
export function guideView(step: GuideStep, state: GuideState): GuideView {
  if (step === 'finish') {
    return {
      title: 'Done',
      text: [
        'In short:',
        '• A CALCULATE filter **replaces** any filter on the same column.',
        '• **KEEPFILTERS** keeps that filter and **adds** its own.',
        'With your own report, take the filters from a visual: **F** → **From a visual**. You can run this guide again from **Help (?)**.',
      ],
      actions: [{ id: 'close', label: 'Close the guide', primary: true }],
    };
  }

  const measure = step === 'keep' ? GUIDE_KEEP_MEASURE : GUIDE_MEASURE;
  const filterNeeded = step !== 'set-filter';
  if (state.connectedElsewhere) {
    return {
      title: 'Paused',
      text: [
        "The guide uses a built-in example, which doesn't fit the report you're connected to.",
        'To carry on, disconnect with the **data** button (top right).',
      ],
      actions: [END],
      paused: true,
    };
  }
  if (state.sampleId !== measure || (filterNeeded && !hasGuideFilter(state.filters))) {
    return {
      title: 'Paused',
      text: ["You've moved away from the guide's example. **Back to the guide** puts it back."],
      actions: [{ id: 'back', label: 'Back to the guide', primary: true }, END],
      paused: true,
    };
  }

  if (step === 'set-filter') {
    if (!hasGuideFilter(state.filters)) {
      return {
        title: '1 of 3 · Pick a row of the visual',
        text: [
          "Imagine a table visual with one row for each product category. We'll look at the **Gadgets** row.",
          'To pick it, filter Category to Gadgets: **F** (top of the screen) → **Add a filter** → **Product** → **Category** → tick **Gadgets** → **Add filter**.',
        ],
        actions: [{ id: 'do-filter', label: 'Do it for me' }, END],
        pointAt: 'filters',
      };
    }
    // Filter set: the app moves the guide on to the next step.
  }

  if (step === 'set-filter' || step === 'replace') {
    if (!state.atCalculate) {
      return {
        title: '2 of 3 · Go to the step where the filters change',
        text: ['The **F** button now shows Category = Gadgets.', 'Press **Next** until the step title says **CALCULATE applies its filters**.'],
        actions: [END],
        pointAt: 'next',
      };
    }
    return {
      title: '2 of 3 · CALCULATE replaced your filter',
      text: [
        'Look at **What changes**. The **⇄** symbol means *replaced*.',
        'Your filter said Gadgets. CALCULATE swapped it for Widgets.',
        'So the Gadgets row shows the sales of Widgets. Every other row would show that same number.',
      ],
      actions: [{ id: 'try-keep', label: 'Try the KEEPFILTERS version', primary: true }, END],
    };
  }

  // keep
  if (!state.atCalculate) {
    return {
      title: '3 of 3 · Now with KEEPFILTERS',
      text: [
        'This is the same measure, with KEEPFILTERS around the filter. Your Gadgets filter is still set.',
        'Press **Next** until **CALCULATE applies its filters** again.',
      ],
      actions: [END],
      pointAt: 'next',
    };
  }
  return {
    title: '3 of 3 · KEEPFILTERS kept your filter',
    text: [
      'Now the symbol is **+**, meaning *added*. Your Gadgets filter stays, and Widgets is added to it.',
      'A product would have to be a Gadget **and** a Widget. None is, so the Gadgets row is blank.',
      'Only the Widgets row shows a value. That is usually what you want.',
    ],
    actions: [{ id: 'finish', label: 'Finish', primary: true }, END],
  };
}
