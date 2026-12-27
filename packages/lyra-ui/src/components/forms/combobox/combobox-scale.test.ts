import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from '../../lr-combobox.js';
async function settle(el: LyraCombobox) { for (let i = 0; i < 3; i++) { await el.updateComplete; await nextFrame(); } }
async function mount() {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Choices" multiple></lr-combobox>`);
  const options = Array.from({ length: 1100 }, (_, index) => {
    const option = document.createElement('lr-option'); option.value = String(index); option.label = `Option ${index}`; return option;
  });
  el.append(...options); await Promise.all(options.map(option => option.updateComplete)); await settle(el);
  return { el, options };
}
it('bounds selected-row exceptions at one thousand mounted options', async () => {
  const { el, options } = await mount(); el.value = options.map(option => option.value); el.open = true; await settle(el);
  const mountedRows = el.shadowRoot!.querySelectorAll('[part="option"]').length;
  expect(mountedRows).at.most(1000);
  expect((el.value as string[]).length).equal(1100);
  recordScaleMeasurement('lr-combobox', 'n=1100 selected render cap', { mountedRows });
  await el.hide(); await settle(el);
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).equal(0);
});
it('reuses folded local labels across query changes', async () => {
  const { el, options } = await mount();
  const seam = el as unknown as { query: string; catalog: { filtered: unknown[] } };
  seam.query = 'Option'; void seam.catalog.filtered; await settle(el);
  let reads = 0;
  for (const option of options) { const label = option.label; Object.defineProperty(option, 'label', { configurable: true, get() { reads++; return label; } }); }
  try { seam.query = 'Option 1'; void seam.catalog.filtered; expect(reads).lessThan(10); recordScaleMeasurement('lr-combobox', 'n=1100 next query folds', { reads }); }
  finally { for (const option of options) Reflect.deleteProperty(option, 'label'); }
});
it('batches selected writes and does not clone closed adornments', async () => {
  const { el, options } = await mount();
  const seam = (el as unknown as { catalog: {
    setValue: (...args: unknown[]) => void;
    adornments: { get: (option: HTMLElement) => unknown };
  } }).catalog;
  const setValue = seam.setValue;
  const getAdornments = seam.adornments.get;
  let reconciliations = 0; let clones = 0;
  seam.setValue = function(...args) { reconciliations++; setValue.apply(this, args); };
  seam.adornments.get = function(option) { clones++; return getAdornments.call(this, option); };
  try {
    for (const option of options.slice(0, 100)) option.selected = true;
    expect(options.slice(0, 100).every(option => option.selected)).equal(true);
    expect(reconciliations).equal(0);
    await settle(el);
    expect((el.value as string[]).length).equal(100); expect(reconciliations).equal(1); expect(clones).equal(0);
    recordScaleMeasurement('lr-combobox', 'n=1100 batch100 closed selected writes', { reconciliations, clones });
  } finally { seam.setValue = setValue; seam.adornments.get = getAdornments; }
});
it('does not rebind plain option labels or observe their ancestors on selected updates', async () => {
  const observe = MutationObserver.prototype.observe;
  let ancestorObservations = 0;
  MutationObserver.prototype.observe = function(target, options) {
    if (target === document.body) ancestorObservations++;
    return observe.call(this, target, options);
  };
  try {
    const { options } = await mount();
    const initialAncestorObservations = ancestorObservations;
    // Text-only options share the observer of their field; one that has its own must not rebind it.
    const controllers = options.flatMap(option => (option as unknown as { labelTextObserver?: { bind: () => void } }).labelTextObserver ?? []);
    expect(controllers.length).equal(0);
    let bindings = 0;
    for (const controller of controllers) { const original = controller.bind; controller.bind = function() { bindings++; original.call(this); }; }
    for (const option of options) option.selected = true;
    await Promise.all(options.map(option => option.updateComplete));
    expect(initialAncestorObservations).lessThan(10); expect(bindings).equal(0);
    recordScaleMeasurement('lr-option', 'n=1100 selected label observers', { ancestorObservations: initialAncestorObservations, bindings });
  } finally { MutationObserver.prototype.observe = observe; }
});
it('does not repeat visible-row layout reads for highlight-only updates', async () => {
  const { el } = await mount(); el.visibleOptions = 5; await el.show(); await settle(el);
  const seam = el as unknown as { activeIndex: number; syncVisibleOptionsCap(): void };
  const original = seam.syncVisibleOptionsCap; let measurements = 0;
  seam.syncVisibleOptionsCap = function() { measurements++; original.call(this); };
  try {
    seam.activeIndex = 1; await settle(el);
    expect(measurements).equal(0);
    recordScaleMeasurement('lr-combobox', 'n=1100 highlight layout', { measurements });
  } finally { seam.syncVisibleOptionsCap = original; }
});

it('reuses rendered rows across highlight-only navigation in a large catalog', async () => {
  const { el } = await mount();
  await el.show();
  await settle(el);
  const seam = el as unknown as {
    activeIndex: number;
    catalog: { renderedRows(activeIndex: number): { rows: readonly unknown[] } };
  };
  const before = seam.catalog.renderedRows(0).rows;
  seam.activeIndex = 1;
  await el.updateComplete;
  const after = seam.catalog.renderedRows(1).rows;
  expect(after === before, 'moving highlight inside prefix reuses exact rendered rows').equal(true);

  // Moving highlight back into the prefix after retaining an out-of-prefix active row restores the prefix slice.
  el.maxRender = 10;
  el.value = ['250'];
  await settle(el);
  const withSelected = seam.catalog.renderedRows(0).rows as Array<{ value: string }>;
  const tailIndex = withSelected.findIndex((row) => row.value === '250');
  expect(tailIndex).to.be.greaterThan(-1);
  seam.activeIndex = tailIndex;
  el.value = [];
  await settle(el);
  const retainedActive = seam.catalog.renderedRows(tailIndex).rows as Array<{ value: string }>;
  expect(retainedActive.some((row) => row.value === '250')).equal(true);
  const backInPrefix = seam.catalog.renderedRows(0).rows as Array<{ value: string }>;
  expect(backInPrefix.length).equal(10);
});
