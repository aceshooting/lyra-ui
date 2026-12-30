import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
async function settle(el: LyraSelect) { for (let i = 0; i < 3; i++) { await el.updateComplete; await nextFrame(); } }
async function mount() {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choices" multiple></lr-select>`);
  const options = Array.from({ length: 1000 }, (_, index) => {
    const option = document.createElement('lr-option'); option.value = String(index); option.label = `Option ${index}`; return option;
  });
  el.append(...options); await Promise.all(options.map(option => option.updateComplete)); await settle(el);
  return { el, options };
}
it('caps one thousand select rows while retaining the selected tail', async () => {
  const { el, options } = await mount();
  options[999]!.disabled = true; el.value = ['999']; el.open = true; await settle(el);
  const rows = el.shadowRoot!.querySelectorAll('[role="option"]');
  expect(rows.length).at.most(201);
  expect([...rows].some(row => row.textContent?.includes('Option 999'))).equal(true);
  recordScaleMeasurement('lr-select', 'n=1000 open default cap', { mountedRows: rows.length });
  await el.hide(); await settle(el);
  expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).equal(0);
});
it('batches one hundred live selected writes against one thousand options', async () => {
  const { el, options } = await mount();
  const seam = el as unknown as { setSelection: (...args: unknown[]) => void };
  const original = seam.setSelection; let reconciliations = 0; let changes = 0;
  seam.setSelection = function(...args) { reconciliations++; original.apply(this, args); };
  el.addEventListener('lr-change', () => changes++);
  for (const option of options.slice(0, 100)) option.selected = true;
  expect(options.slice(0, 100).every(option => option.selected)).equal(true);
  expect(reconciliations).equal(0);
  await settle(el);
  expect(el.selectedOptions.length).equal(100);
  expect(reconciliations).equal(1); expect(changes).equal(0);
  recordScaleMeasurement('lr-select', 'n=1000 batch100 selected writes', { reconciliations, changes });
});
it('indexes committed labels in a thousand-option selection', async () => {
  const { el, options } = await mount();
  el.value = options.map(option => option.value); await settle(el);
  let reads = 0;
  for (const option of options) { const value = option.value; Object.defineProperty(option, 'value', { configurable: true, get() { reads++; return value; } }); }
  try {
    const seam = el as unknown as { labelFor(value: string, occurrence: number): string };
    for (let i = 0; i < 1000; i++) seam.labelFor(String(i), -1);
    expect(reads).lessThan(3000);
    recordScaleMeasurement('lr-select', 'n=1000 committed labels', { reads });
  } finally { for (const option of options) Reflect.deleteProperty(option, 'value'); }
});
it('reuses folded type-ahead labels across keys in a thousand-option batch', async () => {
  const { el, options } = await mount();
  const seam = el as unknown as { typeAhead(char: string): void; typeBuffer: { clear(): void } };
  seam.typeAhead('z'); seam.typeBuffer.clear();
  let reads = 0;
  for (const option of options) { const label = option.label; Object.defineProperty(option, 'label', { configurable: true, get() { reads++; return label; } }); }
  try {
    seam.typeAhead('z'); seam.typeBuffer.clear();
    expect(reads).equal(0);
    recordScaleMeasurement('lr-select', 'n=1000 repeated type-ahead', { reads });
  } finally { for (const option of options) Reflect.deleteProperty(option, 'label'); }
});

it('keeps the capped option window and type-ahead labels stable while active stays inside the prefix', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choices"></lr-select>`);
  const options = Array.from({ length: 300 }, (_, index) => {
    const option = document.createElement('lr-option');
    option.value = `v${index}`;
    option.textContent = `item${index}`;
    return option;
  });
  el.append(...options);
  await Promise.all(options.map((option) => option.updateComplete));
  await settle(el);
  el.open = true;
  await settle(el);

  const seam = el as unknown as { sel: { listboxOptions: readonly unknown[]; typeAhead(char: string): void } };
  const initialWindow = seam.sel.listboxOptions;
  seam.sel.typeAhead('i');
  await el.updateComplete;
  expect(seam.sel.listboxOptions, 'active at index 0 keeps the exact window reference').to.equal(initialWindow);

  let labelReads = 0;
  const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(options[0]!), 'label')!;
  for (const option of options) {
    Object.defineProperty(option, 'label', {
      configurable: true,
      get() { labelReads += 1; return proto.get!.call(this); },
    });
  }
  try {
    // Moving active across indices 0 -> 1 -> 15 inside [0, 200) must not invalidate optionWindow or typeAheadLabels.
    for (const key of ['t', 'e', 'm', '1', '5']) seam.sel.typeAhead(key);
    expect(seam.sel.listboxOptions, 'active inside [0, maxRender) keeps the exact window reference').to.equal(initialWindow);
    expect(labelReads, 'typeAhead must not rebuild typeAheadLabels for active moves within the prefix').to.equal(0);
  } finally {
    for (const option of options) Reflect.deleteProperty(option, 'label');
  }
});

it('navigates and commits virtualized options without full-catalog availability scans', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Virtual" virtualize></lr-select>`);
  const options = Array.from({ length: 1000 }, (_, index) => {
    const option = document.createElement('lr-option');
    option.value = String(index);
    option.label = `Option ${index}`;
    if (index === 1) option.disabled = true;
    return option;
  });
  el.append(...options);
  await Promise.all(options.map((option) => option.updateComplete));
  await settle(el);
  await el.show();
  await settle(el);

  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
  let disabledReads = 0;
  const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(options[500]!), 'disabled')!;
  for (const option of options) {
    Object.defineProperty(option, 'disabled', {
      configurable: true,
      get() {
        disabledReads += 1;
        return proto.get!.call(this);
      },
      set(next) {
        proto.set!.call(this, next);
      },
    });
  }
  try {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
    expect(disabledReads, 'ArrowDown steps and virtualized renders check only touched/visible rows').to.be.lessThan(150);
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle(el);
    expect(el.value).to.equal('999');
    await el.show();
    await settle(el);
    const readsFor = async (toggle: () => Promise<void>) => {
      disabledReads = 0;
      await toggle();
      await settle(el);
      return disabledReads;
    };
    expect(await readsFor(() => el.hide()), 'closing').to.be.lessThan(150);
    el.value = '';
    await settle(el);
    expect(await readsFor(() => el.show()), 'opening without a selection').to.be.lessThan(150);
  } finally {
    for (const option of options) Reflect.deleteProperty(option, 'disabled');
  }

  // Empty virtualized select handles ArrowDown and Enter cleanly without throwing.
  const empty = await fixture<LyraSelect>(html`<lr-select label="Empty virtual" virtualize></lr-select>`);
  await empty.show();
  await settle(empty);
  const emptyTrigger = empty.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
  emptyTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await empty.updateComplete;
  emptyTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle(empty);
  expect(empty.open).to.equal(false);
});
