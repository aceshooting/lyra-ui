import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-option.js';
import '../../lr-combobox.js';
import '../../lr-select.js';
import type { LyraOption } from './option.class.js';
import type { LyraCombobox } from './combobox.class.js';
import type { LyraSelect } from '../select/select.class.js';

for (const kind of ['select', 'combobox'] as const) {
  it(`refreshes a closed ${kind} after label-only writes without rendering each option`, async () => {
    const control = kind === 'select'
      ? await fixture<LyraSelect>(html`<lr-select label="Choice"></lr-select>`)
      : await fixture<LyraCombobox>(html`<lr-combobox label="Choice"></lr-combobox>`);
    const options = Array.from({ length: 48 }, (_, index) => {
      const option = document.createElement('lr-option') as LyraOption;
      option.value = `value-${index}`;
      option.label = `Option ${index}`;
      option.textContent = `Fallback ${index}`;
      return option;
    });
    control.append(...options);
    await Promise.all(options.map((option) => option.updateComplete));
    await aTimeout(0);
    await control.updateComplete;
    control.value = 'value-47';
    await control.updateComplete;

    let renders = 0;
    let notifications = 0;
    let inertChecks = 0;
    for (const option of options) {
      const originalRender = option.render.bind(option);
      option.render = () => { renders++; return originalRender(); };
      const originalClosest = option.closest;
      Object.defineProperty(option, 'closest', { configurable: true, value: (selector: string) => {
        if (selector === '[inert]') inertChecks++;
        return originalClosest.call(option, selector);
      } });
      option.addEventListener('lr-option-change', () => { notifications++; });
    }

    try {
      for (const [index, option] of options.entries()) option.label = `Updated ${index}`;
      await Promise.all(options.map((option) => option.updateComplete));
      await Promise.resolve();
      await control.updateComplete;
      expect(notifications).to.equal(options.length);
      expect(renders, 'an explicit label does not alter the option’s own markup').to.equal(0);
      expect(inertChecks, 'a closed picker does not need an option navigation scan').to.equal(0);
      expect(control.open).to.equal(false);
      expect(control.shadowRoot!.querySelectorAll('[role="option"]').length).to.equal(0);
      const displayed = kind === 'select'
        ? control.shadowRoot!.querySelector('[part="display-input"]')?.textContent?.trim()
        : (control.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement | null)?.value;
      expect(displayed).to.equal('Updated 47');
    } finally {
      for (const option of options) Reflect.deleteProperty(option, 'closest');
    }
  });
}

it('preserves a direct listener update during a label-only notification', async () => {
  const control = await fixture<LyraSelect>(html`<lr-select label="Choice"></lr-select>`);
  const option = document.createElement('lr-option') as LyraOption;
  option.value = 'one';
  option.label = 'First';
  option.textContent = 'Fallback';
  control.append(option);
  await option.updateComplete;
  await aTimeout(0);
  await control.updateComplete;
  control.value = 'one';
  await control.updateComplete;
  let notifications = 0;
  option.addEventListener('lr-option-change', () => {
    notifications++;
    if (notifications === 1) option.disabled = true;
  });

  option.label = 'Second';
  await option.updateComplete;
  expect(notifications, 'the label event is visible by updateComplete').to.be.greaterThan(0);
  await option.updateComplete;
  await control.updateComplete;

  expect(notifications).to.equal(2);
  expect(option.disabled).to.equal(true);
  expect(option.hasAttribute('disabled')).to.equal(true);
  expect(control.shadowRoot!.querySelector('[part="display-input"]')?.textContent?.trim()).to.equal('Second');
});

it('renders a combined label and state change and notifies once', async () => {
  const option = await fixture<LyraOption>(html`<lr-option value="one" label="First">Fallback</lr-option>`);
  const originalRender = option.render.bind(option);
  let renders = 0;
  let notifications = 0;
  option.render = () => { renders++; return originalRender(); };
  option.addEventListener('lr-option-change', () => { notifications++; });

  option.label = 'Second';
  option.disabled = true;
  await option.updateComplete;

  expect(renders).to.equal(1);
  expect(notifications).to.equal(1);
  expect(option.hasAttribute('disabled')).to.equal(true);
});

it('rebinds fallback observation after a synchronous label read drains mutations', async () => {
  const option = await fixture<LyraOption>(html`<lr-option label="Manual"><span id="wrapper"></span></lr-option>`);
  const nested = document.createElement('span');
  nested.attachShadow({ mode: 'open' }).innerHTML = '<span>Nested</span>';
  option.querySelector('#wrapper')!.append(nested);
  option.label = 'Changed manual';
  expect(option.defaultLabel).to.equal('Nested');
  await option.updateComplete;
  nested.shadowRoot!.querySelector('span')!.textContent = 'Updated nested';
  await waitUntil(() => option.defaultLabel === 'Updated nested');
});

it('notifies without rendering for the other picker-metadata writes', async () => {
  const option = await fixture<LyraOption>(html`<lr-option value="one" label="First">Fallback</lr-option>`);
  const originalRender = option.render.bind(option);
  let renders = 0;
  let notifications = 0;
  option.render = () => { renders++; return originalRender(); };
  option.addEventListener('lr-option-change', () => { notifications++; });

  option.sub = 'Secondary';
  option.group = 'Group';
  option.searchText = 'extra words';
  option.dotColor = 'red';
  option.data = { id: 1 };
  option.title = 'Tooltip';
  await option.updateComplete;
  expect(renders).to.equal(0);
  expect(notifications).to.equal(1);

  option.value = 'two';
  await option.updateComplete;
  expect(renders, 'a reflected value still renders').to.equal(1);
  expect(option.getAttribute('value')).to.equal('two');
  expect(notifications).to.equal(2);
});

it('defers defaultLabel computation on connect when an explicit label is supplied and drops disconnected metadata notifications', async () => {
  const option = document.createElement('lr-option') as LyraOption;
  option.value = 'one';
  option.label = 'Explicit';
  option.textContent = 'Fallback text';
  const seam = option as unknown as { computeDefaultLabel(): string };
  const original = seam.computeDefaultLabel;
  let computations = 0;
  seam.computeDefaultLabel = function () {
    computations += 1;
    return original.call(this);
  };
  document.body.append(option);
  try {
    await option.updateComplete;
    await aTimeout(0);
    expect(computations, 'connecting with an explicit label skips eager defaultLabel walk').to.equal(0);
    expect(option.defaultLabel).to.equal('Fallback text');
    expect(computations).to.equal(1);
    let stray = 0;
    option.addEventListener('lr-option-change', () => { stray += 1; });
    option.label = 'Updated';
    await option.updateComplete;
    // Wait for shouldUpdate's queued microtask only after disconnecting synchronously on next write.
    stray = 0;
    option.label = 'Disconnected update';
    option.remove();
    await option.updateComplete;
    await Promise.resolve();
    expect(stray, 'disconnected option emits no stray lr-option-change').to.equal(0);
  } finally {
    option.remove();
  }
});
