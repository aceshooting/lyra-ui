import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { tag } from '../../../internal/prefix.js';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey, RubricValue } from './rubric-form.class.js';

const KEYS: RubricKey[] = [
  { key: 'quality', type: 'score', min: 0, max: 100, step: 1 },
  { key: 'notes', type: 'comment' },
];

async function mount(overrides: Partial<LyraRubricForm> = {}): Promise<LyraRubricForm> {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form name="review" .keys=${KEYS}></lr-rubric-form>`);
  Object.assign(el, overrides);
  await el.updateComplete;
  return el;
}

it('shows the midpoint for a score the caller could not express as a number', async () => {
  const el = await mount({ value: { quality: 'high' } as unknown as RubricValue });
  const slider = el.shadowRoot!.querySelector<HTMLElement & { value: number }>('lr-slider')!;
  expect(slider.value).to.equal(50);
});

it('treats a null name and custom validity as empty, and an unchanged default as no change', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form name="review" .keys=${KEYS}></lr-rubric-form></form>`);
  const el = form.querySelector('lr-rubric-form')!;
  el.name = null as unknown as string;
  await el.updateComplete;
  expect(el.name).to.equal('');
  expect([...new FormData(form).keys()]).to.deep.equal([]);
  el.setCustomValidity('Score it first');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(null as unknown as string);
  expect(el.checkValidity()).to.equal(true);
  const defaults = { notes: 'Default' } as RubricValue;
  el.defaultValue = defaults;
  await el.updateComplete;
  el.value = { notes: 'Edited' };
  el.defaultValue = defaults;
  form.reset();
  await el.updateComplete;
  expect((el.value as Record<string, unknown>)['notes']).to.equal('Default');
});

it('bars field errors while disabled and validates required multi-category empty arrays', async () => {
  const keys: RubricKey[] = [
    { key: 'tags', type: 'category', multiple: true, required: true, options: [{ value: 'a', label: 'A' }] },
  ];
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`);
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(false);
  expect(Object.keys(el.errors)).to.deep.equal(['tags']);

  el.value = { tags: [] };
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(false);

  el.disabled = true;
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(true);
  expect(Object.keys(el.errors)).to.deep.equal([]);

  el.disabled = false;
  el.value = { tags: ['a'] };
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(true);
});

it('skips empty multi-category controls, ignores focus when disabled or detached, and cancels pending lazy focus', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <button type="button" id="outside-focus">Outside</button>
    <lr-rubric-form .keys=${[{ key: 'notes', type: 'comment' }]}></lr-rubric-form>
  </div>`);
  const outsideBtn = host.querySelector<HTMLButtonElement>('#outside-focus')!;
  const pendingEl = host.querySelector<LyraRubricForm>('lr-rubric-form')!;
  await pendingEl.updateComplete;

  // Pending focus before lazy control registers: moving focus to another element aborts focus theft.
  const selectTag = tag('select');
  if (customElements.get(selectTag) === undefined) {
    pendingEl.keys = [{ key: 'tone', type: 'category', options: [{ value: 'calm', label: 'Calm' }] }];
    pendingEl.itemId = 'next-stolen';
    for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
    outsideBtn.focus();
    expect(document.activeElement === outsideBtn).to.equal(true);
    await waitUntil(() => customElements.get(selectTag) !== undefined, 'select registered', { timeout: 5000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(document.activeElement === outsideBtn).to.equal(true);
  }

  // Pending focus before lazy checkbox-group registers: disabling retires it cleanly.
  const checkboxTag = tag('checkbox-group');
  if (customElements.get(checkboxTag) === undefined) {
    const disEl = await fixture<LyraRubricForm>(html`<lr-rubric-form
      .keys=${[{ key: 'notes', type: 'comment' }]}
    ></lr-rubric-form>`);
    await disEl.updateComplete;
    disEl.keys = [{ key: 'flags', type: 'category', multiple: true, options: [{ value: 'x', label: 'X' }] }];
    disEl.itemId = 'next-disabled';
    for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
    disEl.disabled = true;
    await waitUntil(() => customElements.get(checkboxTag) !== undefined, 'checkbox-group registered', { timeout: 5000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(disEl.shadowRoot!.activeElement === null).to.equal(true);
  }

  // Connected pre-render deferred focus, disabled focus, detached focus, and skipping empty checkbox-group.
  const unrendered = document.createElement('lr-rubric-form') as LyraRubricForm;
  unrendered.keys = [
    { key: 'empty', type: 'category', multiple: true, options: [] },
    { key: 'notes', type: 'comment' },
  ];
  document.body.append(unrendered);
  unrendered.focus();
  try {
    await unrendered.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const textarea = unrendered.shadowRoot!.querySelector<HTMLElement>('[data-key="notes"] .control');
    expect(textarea !== null).to.equal(true);

    unrendered.blur();
    unrendered.disabled = true;
    await unrendered.updateComplete;
    unrendered.focus();
    expect(unrendered.shadowRoot!.activeElement === null).to.equal(true);
    unrendered.disabled = false;
    await unrendered.updateComplete;

    unrendered.remove();
    unrendered.focus();
    unrendered.click();
    expect(unrendered.isConnected).to.equal(false);
  } finally {
    unrendered.remove();
  }
});

it('tolerates focus requests when an unregistered control lives in a detached viewless document', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const doc = iframe.contentDocument!;
    // Create in main document so the element upgrades, then move into the iframe before detaching the iframe.
    const el = document.createElement('lr-rubric-form') as LyraRubricForm;
    el.keys = [{ key: 'notes', type: 'comment' }];
    doc.body.append(el);
    await el.updateComplete;
    const hostField = el.shadowRoot!.querySelector<HTMLElement>('[data-key="notes"]');
    const fakeUnregistered = doc.createElement('lr-unregistered-rubric-probe');
    fakeUnregistered.className = 'control';
    hostField?.replaceChildren(fakeUnregistered);
    iframe.remove();
    expect(el.ownerDocument.defaultView === null).to.equal(true);
    el.focus();
  } finally {
    iframe.remove();
  }
});
