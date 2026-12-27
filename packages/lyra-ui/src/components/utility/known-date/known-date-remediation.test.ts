import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-known-date.js';
import type { LyraKnownDate } from '../../lr-known-date.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';

function descriptionIds(owner: HTMLElement): string[] {
  return Reflect.has(owner, 'ariaDescribedByElements')
    ? Array.from(owner.ariaDescribedByElements ?? [], (element) => element.id)
    : owner.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

for (const attribute of ['label', 'hint'] as const) {
  it(`treats removed ${attribute} as absent without changing null or explicit empty readback`, async () => {
    const viewer = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    viewer.setAttribute(attribute, 'Supplied copy');
    await viewer.updateComplete;
    viewer.removeAttribute(attribute);
    await viewer.updateComplete;
    expect(viewer[attribute]).to.equal(null);
    const chrome = viewer.shadowRoot!.querySelector<HTMLElement>(attribute === 'label' ? '[part="legend"]' : '[part="hint"]')!;
    expect(chrome.hidden).to.equal(true);
    viewer.setAttribute(attribute, '');
    await viewer.updateComplete;
    expect(viewer[attribute]).to.equal('');
    viewer.setAttribute(attribute, 'Restored copy');
    await viewer.updateComplete;
    expect(chrome.textContent).to.include('Restored copy');
  });
}

for (const field of ['day', 'month', 'year'] as const) {
  it(`restores the localized omitted ${field} label on removal while retaining explicit empty labels`, async () => {
    const viewer = await fixture<LyraKnownDate>(html`<lr-known-date .strings=${{ knownDateDay: 'Localized day', knownDateMonth: 'Localized month', knownDateYear: 'Localized year' }}></lr-known-date>`);
    const label = viewer.shadowRoot!.querySelector(`[part~="field"][data-field="${field}"] [part="field-label"]`)!;
    expect(label.textContent).to.equal(`Localized ${field}`);
    viewer.setAttribute(`${field}-label`, 'Custom field');
    await viewer.updateComplete;
    expect(label.textContent).to.equal('Custom field');
    viewer.removeAttribute(`${field}-label`);
    await viewer.updateComplete;
    expect(viewer[`${field}Label`]).to.equal(null);
    expect(label.textContent).to.equal(`Localized ${field}`);
    viewer.setAttribute(`${field}-label`, '');
    await viewer.updateComplete;
    expect(label.textContent).to.equal('');
    viewer.setAttribute(`${field}-label`, 'Recovered field');
    await viewer.updateComplete;
    expect(label.textContent).to.equal('Recovered field');
  });
}

it('resolves external guidance at the aggregate fieldset while retaining local descriptions on each native field', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><p id="date-guide">External guidance</p>
    <lr-known-date aria-describedby="date-guide late-date-guide" hint="Local hint" error-text="Local error"></lr-known-date>
  </div>`);
  const viewer = root.querySelector<LyraKnownDate>('lr-known-date')!;
  const owner = viewer.shadowRoot!.querySelector<HTMLElement>('[part="fieldset"]')!;
  const inputs = [...viewer.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="field-input"]')];
  const localIds = ['error', 'hint'].map((part) => viewer.shadowRoot!.querySelector(`[part="${part}"]`)!.id);
  await waitUntil(() => descriptionIds(owner).join(' ') === 'date-guide');
  for (const input of inputs) expect(descriptionIds(input)).to.deep.equal(localIds);
  const replacement = document.createElement('p');
  replacement.id = 'date-guide';
  replacement.textContent = 'Replacement guidance';
  root.querySelector('#date-guide')!.replaceWith(replacement);
  const late = document.createElement('p');
  late.id = 'late-date-guide';
  root.append(late);
  await waitUntil(() => descriptionIds(owner).join(' ') === 'date-guide late-date-guide');
  if (Reflect.has(owner, 'ariaDescribedByElements')) expect(owner.ariaDescribedByElements?.[0] === replacement).to.equal(true);
  replacement.remove();
  await waitUntil(() => descriptionIds(owner).join(' ') === 'late-date-guide');
  root.append(replacement);
  await waitUntil(() => descriptionIds(owner).join(' ') === 'date-guide late-date-guide');
  viewer.hint = 'Queued hint';
  viewer.remove();
  await viewer.updateComplete;
  expect(descriptionIds(owner)).to.deep.equal([]);
  root.append(viewer);
  await waitUntil(() => descriptionIds(owner).join(' ') === 'date-guide late-date-guide');
  viewer.removeAttribute('aria-describedby');
  await waitUntil(() => descriptionIds(owner).length === 0);
  for (const input of inputs) expect(descriptionIds(input)).to.deep.equal(localIds);
});

it('rebinds aggregate guidance after adoption into a different document', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><p id="date-realm-guide">First root</p><lr-known-date aria-describedby="date-realm-guide"></lr-known-date></div>`);
  const viewer = root.querySelector<LyraKnownDate>('lr-known-date')!;
  const owner = viewer.shadowRoot!.querySelector<HTMLElement>('[part="fieldset"]')!;
  await waitUntil(() => descriptionIds(owner).join(' ') === 'date-realm-guide');
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const foreign = frame.contentDocument!;
  const guide = foreign.createElement('p');
  guide.id = 'date-realm-guide';
  foreign.body.append(guide);
  try {
    foreign.body.append(foreign.adoptNode(viewer));
    await waitUntil(() => descriptionIds(owner).join(' ') === 'date-realm-guide');
    if (Reflect.has(owner, 'ariaDescribedByElements')) expect(owner.ariaDescribedByElements?.[0] === guide).to.equal(true);
    guide.remove();
    await waitUntil(() => descriptionIds(owner).length === 0);
    foreign.body.append(guide);
    await waitUntil(() => descriptionIds(owner).length === 1);
  } finally { root.append(document.adoptNode(viewer)); frame.remove(); }
});

for (const mode of ['own', 'fieldset'] as const) {
  for (const field of ['day', 'month', 'year']) {
    it(`retains disabled ${field} resting paint for ${mode} disablement while enabled hover remains visible`, async () => {
      const root = await fixture<HTMLFieldSetElement>(html`<fieldset ?disabled=${mode === 'fieldset'}>
        <lr-known-date data-lr-theme-scope ?disabled=${mode === 'own'} style="--lr-color-border:rgb(80,90,100);--lr-color-brand:rgb(1,130,40);--lr-transition-fast:0s"></lr-known-date>
      </fieldset>`);
      const viewer = root.querySelector<LyraKnownDate>('lr-known-date')!;
      const input = viewer.shadowRoot!.querySelector<HTMLInputElement>(`[part="field-input"][data-field="${field}"]`)!;
      await waitUntil(() => input.disabled);
      const rest = getComputedStyle(input).borderColor;
      try {
        // A disabled field must not repaint, so neither read can poll for a change -- an
        // already-dispatched pointer event the browser has not processed yet looks exactly like a
        // correctly inert one. settlePointer() gives the browser two frames to apply whatever the
        // pointer was going to apply, which is what turns both reads into real assertions; a fixed
        // sleep only made the window longer without proving the event was ever processed.
        await hoverUntilMatched(input, 'disabled date field did not receive hover');
        await settlePointer();
        expect(getComputedStyle(input).borderColor).to.equal(rest);
        await sendMouse({ type: 'down' });
        await settlePointer();
        expect(getComputedStyle(input).borderColor).to.equal(rest);
        await resetMouse();
        root.disabled = false;
        viewer.disabled = false;
        await waitUntil(() => !input.disabled);
        await hoverUntilMatched(input, 'enabled date field did not receive hover');
        await waitUntil(() => getComputedStyle(input).borderColor !== rest);
      } finally { await resetMouse(); }
    });
  }
}

describe('lr-known-date validity presentation, composition and lifecycle boundaries', () => {
  it('keeps data-invalid aligned with custom validity and disablement once touched', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    el.setCustomValidity('Taken');
    el.addEventListener('invalid', (event) => event.preventDefault());
    el.reportValidity();
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    el.setCustomValidity('');
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('emits one input event for a composition commit followed by its trailing native input', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    const field = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-field="year"]')!;
    let inputs = 0;
    el.addEventListener('input', () => (inputs += 1));
    field.value = '19';
    field.dispatchEvent(new CompositionEvent('compositionend', { data: '19' }));
    field.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: '19' }));
    expect(inputs).to.equal(1);
    field.value = '199';
    field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '9' }));
    expect(inputs).to.equal(2);
  });

  it('does not focus a field when an ancestor fieldset is disabled in the same turn', async () => {
    const form = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-known-date></lr-known-date></fieldset>`);
    const el = form.querySelector<LyraKnownDate>('lr-known-date')!;
    form.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('contains a revoked parts object without changing the current fields', async () => {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
    el.parts = { day: '3', month: '4', year: '2001' };
    expect(el.value).to.equal('2001-04-03');
    const revoked = Proxy.revocable({ day: '1', month: '1', year: '2000' }, {});
    revoked.revoke();
    el.parts = revoked.proxy;
    expect(el.value).to.equal('2001-04-03');
  });

  it('supports label-display="hidden" and label-placement="start" with form-control chrome', async () => {
    const el = await fixture<LyraKnownDate>(html`
      <lr-known-date
        style="inline-size: 40rem"
        label="Birth date"
        hint="Use calendar date"
        error-text="Date is required"
        label-placement="start"
      ></lr-known-date>
    `);
    await el.updateComplete;
    expect(el.labelPlacement).to.equal('start');
    expect(el.getAttribute('label-placement')).to.equal('start');
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control"]')!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="legend"]')!;
    const fieldset = el.shadowRoot!.querySelector<HTMLElement>('[part="fieldset"]')!;
    expect(getComputedStyle(control).flexDirection).to.equal('row');
    expect(fieldset.getAttribute('aria-labelledby')).to.equal(label.id);

    el.labelDisplay = 'hidden';
    await el.updateComplete;
    expect(el.getAttribute('label-display')).to.equal('hidden');
    const box = label.getBoundingClientRect();
    expect(box.width).to.be.at.most(1);
    expect(box.height).to.be.at.most(1);
  });
});

it('leaves a key alone that the page or an input method has taken', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>`);
  const month = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-field="month"]')!;
  const press = (key: string, init: KeyboardEventInit = {}): boolean => {
    month.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init }));
    return el.shadowRoot!.activeElement === month;
  };
  await focusByKeyboard(month);
  month.setSelectionRange(0, 0);
  expect(press('ArrowLeft', { isComposing: true }), 'composition').to.equal(true);
  const claim = (event: Event): void => { event.preventDefault(); };
  document.addEventListener('keydown', claim, true);
  try {
    expect(press('ArrowLeft'), 'a key the page has taken').to.equal(true);
  } finally {
    document.removeEventListener('keydown', claim, true);
  }
  expect(press('ArrowLeft'), 'the ordinary key still moves').to.equal(false);
});

it('shows slotted error text instead of the browser message', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date required><span slot="error">Year must match your passport</span></lr-known-date>`);
  el.reportValidity();
  await el.updateComplete;
  const error = el.shadowRoot!.querySelector('[part="error"]')!;
  expect(el.validationMessage).to.not.equal('');
  expect(error.textContent!.trim()).to.equal('');
  expect(error.hasAttribute('hidden')).to.equal(false);
  expect(el.shadowRoot!.querySelector('input[data-field="month"]')!.getAttribute('aria-invalid')).to.equal('true');
});
