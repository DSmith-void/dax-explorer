import { describe, expect, it } from 'vitest';
import type { ReportFilter } from '../engine/context/reportFilters';
import { SAMPLE_MEASURES } from '../samples/sampleMeasures';
import {
  GUIDE_FILTER,
  GUIDE_KEEP_MEASURE,
  GUIDE_MEASURE,
  guideOffer,
  guideView,
  hasGuideFilter,
  isGuideMemory,
  opensOnStart,
  withGuideFilter,
  withoutGuideFilter,
  type GuideMemory,
  type GuideState,
} from './guide';

const memory = (status: GuideMemory['status'], step: GuideMemory['step'] = 'replace'): GuideMemory => ({ version: 1, status, step });
const YEAR: ReportFilter = { kind: 'values', column: { table: 'Date', column: 'Year' }, values: [2025] };
const WIDGETS: ReportFilter = { kind: 'values', column: { table: 'Product', column: 'Category' }, values: ['Widgets'] };
const state = (over: Partial<GuideState> = {}): GuideState => ({ sampleId: GUIDE_MEASURE, filters: [GUIDE_FILTER], atCalculate: false, connectedElsewhere: false, ...over });
const ids = (view: ReturnType<typeof guideView>) => view.actions.map((a) => a.id);
const said = (view: ReturnType<typeof guideView>) => view.text.join(' / ');

describe('when the guide is offered', () => {
  it('a first run gets the welcome card and opens on the start screen', () => {
    expect(guideOffer(null, false)).toBe('welcome');
    expect(opensOnStart(null)).toBe(true);
  });

  it('done or skipped: never offered by itself again, only the small link', () => {
    for (const status of ['done', 'skipped'] as const) {
      expect(guideOffer(memory(status), false)).toBe('link');
      expect(opensOnStart(memory(status))).toBe(false);
    }
  });

  it('left halfway: offered to continue', () => {
    expect(guideOffer(memory('in-progress'), false)).toBe('resume');
    expect(opensOnStart(memory('in-progress'))).toBe(true);
  });

  it('connected to a report of your own (for example from the ribbon): never in the way', () => {
    expect(guideOffer(null, true)).toBe('link');
    expect(guideOffer(memory('in-progress'), true)).toBe('link');
  });

  it('reads back only what it stored', () => {
    expect(isGuideMemory(null)).toBe(true);
    expect(isGuideMemory(memory('done', 'finish'))).toBe(true);
    expect(isGuideMemory({ version: 1, status: 'maybe', step: 'replace' })).toBe(false);
    expect(isGuideMemory({ version: 1, status: 'done', step: 'nowhere' })).toBe(false);
    expect(isGuideMemory('done')).toBe(false);
  });
});

describe("the guide's filter", () => {
  it('is Category = Gadgets on its own, in any case', () => {
    expect(hasGuideFilter([GUIDE_FILTER])).toBe(true);
    expect(hasGuideFilter([{ ...GUIDE_FILTER, values: ['gadgets'] } as ReportFilter])).toBe(true);
    expect(hasGuideFilter([{ ...GUIDE_FILTER, values: ['Gadgets', 'Widgets'] } as ReportFilter])).toBe(false);
    expect(hasGuideFilter([WIDGETS, YEAR])).toBe(false);
  });

  it('"Do it for me" replaces another Category filter, like Add a filter; leaving removes only it', () => {
    expect(withGuideFilter([WIDGETS, YEAR])).toEqual([YEAR, GUIDE_FILTER]);
    expect(withoutGuideFilter([YEAR, GUIDE_FILTER])).toEqual([YEAR]);
  });
});

describe('what the guide says', () => {
  it('step 1: points at F until the Gadgets filter is there, with "Do it for me"', () => {
    const view = guideView('set-filter', state({ filters: [] }));
    expect(view.pointAt).toBe('filters');
    expect(ids(view)).toEqual(['do-filter', 'end']);
    expect(said(view)).toContain('**Add a filter** → **Product** → **Category** → tick **Gadgets**');
  });

  it('step 2: asks to step to the CALCULATE step, then explains the replace', () => {
    expect(said(guideView('replace', state()))).toContain('Press **Next**');
    expect(guideView('replace', state()).pointAt).toBe('next');
    const at = guideView('replace', state({ atCalculate: true }));
    expect(said(at)).toContain('**⇄** symbol means *replaced*');
    expect(ids(at)).toEqual(['try-keep', 'end']);
  });

  it('step 3: the KEEPFILTERS version, then Finish', () => {
    const keep = state({ sampleId: GUIDE_KEEP_MEASURE });
    expect(said(guideView('keep', keep))).toContain('Press **Next**');
    const at = guideView('keep', { ...keep, atCalculate: true });
    expect(said(at)).toContain('**+**, meaning *added*');
    expect(ids(at)).toEqual(['finish', 'end']);
  });

  it('the end says where filters come from with your own report, and where to find the guide again', () => {
    const view = guideView('finish', state({ sampleId: null, filters: [] }));
    expect(said(view)).toContain('From a visual');
    expect(said(view)).toContain('Help');
    expect(ids(view)).toEqual(['close']);
  });

  it('pauses, without breaking, when the user wanders off', () => {
    // Another measure, the filter removed, or the wrong one of the two examples.
    for (const view of [
      guideView('replace', state({ sampleId: 'percent-of-total' })),
      guideView('replace', state({ filters: [WIDGETS] })),
      guideView('keep', state({ sampleId: GUIDE_MEASURE })),
      guideView('set-filter', state({ sampleId: null, filters: [] })),
    ]) {
      expect(view.paused).toBe(true);
      expect(ids(view)).toEqual(['back', 'end']);
    }
  });

  it('pauses with "disconnect" when connected to a report of your own', () => {
    const view = guideView('replace', state({ connectedElsewhere: true }));
    expect(view.paused).toBe(true);
    expect(said(view)).toContain('disconnect');
    expect(ids(view)).toEqual(['end']);
  });

  it('uses the two built-in examples', () => {
    expect(SAMPLE_MEASURES.some((s) => s.id === GUIDE_MEASURE)).toBe(true);
    expect(SAMPLE_MEASURES.some((s) => s.id === GUIDE_KEEP_MEASURE)).toBe(true);
  });
});
