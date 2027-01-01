import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { ComboboxSourceRow } from './combobox.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { LyraOption as LyraOptionClass, type LyraOption } from '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-select.js';

const settle = async (el: LyraCombobox | LyraSelect): Promise<void> => {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
};
const descriptions = (el: Element): Element[] =>
  Array.from((el as Element & { ariaDescribedByElements?: Element[] }).ariaDescribedByElements ?? []);

for (const tag of ['lr-combobox', 'lr-select'] as const) {
  const mount = async (multiple = false) => {
    const form = await fixture<HTMLFormElement>(tag === 'lr-combobox' ? html`
      <form><lr-combobox name="pick" label="Pick" .multiple=${multiple}>
        <lr-option value="a" selected>Alpha</lr-option><lr-option value="b">Beta</lr-option>
      </lr-combobox></form>` : html`
      <form><lr-select name="pick" label="Pick" .multiple=${multiple}>
        <lr-option value="a" selected>Alpha</lr-option><lr-option value="b">Beta</lr-option>
      </lr-select></form>`);
    const el = form.querySelector(tag)! as LyraCombobox | LyraSelect;
    await settle(el);
    const [a, b] = Array.from(el.querySelectorAll<LyraOption>('lr-option'));
    if (!a || !b) throw new Error('Expected two source options');
    return { form, el, a, b };
  };

  for (const multiple of [false, true]) {
    it(`${tag} microtask-batches mounted ${multiple ? 'multiple' : 'single'} selected writes silently and keeps reset defaults`, async () => {
      const { form, el, a, b } = await mount(multiple);
      const events: string[] = [];
      for (const name of ['input', 'change', 'lr-input', 'lr-change', 'lr-option-change']) {
        el.addEventListener(name, () => events.push(name));
      }
      let childChanges = 0;
      b.addEventListener('lr-option-change', (event) => {
        childChanges += 1;
        expect(event.detail).to.equal(null);
      });
      b.selected = true;
      await Promise.resolve();
      expect(childChanges).to.equal(1);
      expect(el.value).to.deep.equal(multiple ? ['a', 'b'] : 'b');
      expect(new FormData(form).getAll('pick')).to.deep.equal(multiple ? ['a', 'b'] : ['b']);
      await settle(el);
      expect(childChanges).to.equal(1);
      a.defaultSelected = false;
      a.defaultSelected = true;
      b.sub = 'Updated';
      await settle(el);
      expect(el.value).to.deep.equal(multiple ? ['a', 'b'] : 'b');
      b.selected = false;
      await Promise.resolve();
      expect(el.value).to.deep.equal(multiple ? ['a'] : '');
      expect(new FormData(form).getAll('pick')).to.deep.equal(multiple ? ['a'] : ['']);
      a.selected = false;
      await Promise.resolve();
      expect(el.value).to.deep.equal(multiple ? [] : '');
      await settle(el);
      expect(events).to.deep.equal([]);
      form.reset();
      await settle(el);
      expect(el.value).to.deep.equal(multiple ? ['a'] : 'a');
      expect([a.selected, b.selected]).to.deep.equal([true, false]);
    });

    it(`${tag} treats an equal mounted selected write as a live edit in ${multiple ? 'multiple' : 'single'} mode`, async () => {
      const { el, a, b, form } = await mount(multiple);
      a.selected = true;
      await Promise.resolve();
      b.defaultSelected = true;
      await settle(el);
      expect(el.value).to.deep.equal(multiple ? ['a'] : 'a');
      form.reset();
      await settle(el);
      expect(el.value).to.deep.equal(multiple ? ['a', 'b'] : 'a');
    });
  }

  it(`${tag} retains an initially empty reset default after mounted selection`, async () => {
    const { el, a, b, form } = await mount();
    a.defaultSelected = false;
    await settle(el);
    b.selected = true;
    await Promise.resolve();
    expect(el.value).to.equal('b');
    form.reset();
    await settle(el);
    expect(el.value).to.equal('');
  });

  it(`${tag} resolves previously missing descriptions after iframe adoption`, async () => {
    const { el } = await mount();
    el.hint = 'Local hint';
    el.setAttribute('aria-describedby', 'adopted-guidance');
    await settle(el);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument;
    if (!frameDocument) throw new Error('Expected an iframe document');
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      const source = frameDocument.createElement('p');
      source.id = 'adopted-guidance';
      source.textContent = 'Adopted guidance';
      frameDocument.body.append(source);
      await waitUntil(() => descriptions(target)[0] === source);
      expect(descriptions(target).map((item) => item.textContent?.trim())).to.deep.equal(['Adopted guidance', 'Local hint']);
      source.id = 'different-guidance';
      await waitUntil(() => descriptions(target).length === 1);
      source.id = 'adopted-guidance';
      await waitUntil(() => descriptions(target)[0] === source);
    } finally {
      document.adoptNode(el);
      el.remove();
      frame.remove();
    }
  });

  for (const attribute of tag === 'lr-select' ? ['label', 'hint', 'help-text', 'error-text'] : ['label', 'hint', 'error-text']) {
    it(`${tag} safely renders removed ${attribute} with the empty default`, async () => {
      const { el } = await mount();
      const property = attribute === 'error-text' ? 'errorText' : attribute === 'help-text' ? 'helpText' : attribute;
      el.setAttribute(attribute, 'Guidance');
      await settle(el);
      el.removeAttribute(attribute);
      await settle(el);
      expect(Reflect.get(el, property)).to.equal('');
      expect(el.shadowRoot!.textContent?.includes('Guidance')).to.equal(false);
      el.setAttribute(attribute, '');
      await settle(el);
      expect(Reflect.get(el, property)).to.equal('');
      el.setAttribute(attribute, 'Recovered');
      await settle(el);
      expect(el.shadowRoot!.textContent?.includes('Recovered')).to.equal(true);
    });
  }

  it(`${tag} projects live external descriptions before internal guidance through replacement and reconnect`, async () => {
    const { el, form } = await mount();
    const source = document.createElement('p');
    source.id = `${tag}-external`;
    source.textContent = 'External guidance';
    form.prepend(source);
    el.hint = 'Local hint';
    el.errorText = 'Local error';
    el.setAttribute('aria-describedby', `${source.id} unresolved ${source.id}`);
    await settle(el);
    const target = el.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!;
    await waitUntil(() => descriptions(target)[0] === source);
    expect(descriptions(target).map((item) => item.textContent?.trim())).to.deep.equal(['External guidance', 'Local error', 'Local hint']);
    const replacement = source.cloneNode(true) as HTMLElement;
    replacement.textContent = 'Replacement';
    source.replaceWith(replacement);
    await waitUntil(() => descriptions(target)[0] === replacement);
    replacement.remove();
    await waitUntil(() => descriptions(target).length === 2);
    form.prepend(replacement);
    await waitUntil(() => descriptions(target)[0] === replacement);
    el.removeAttribute('aria-describedby');
    await waitUntil(() => descriptions(target).length === 2);
    el.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => descriptions(target)[0] === replacement);
    el.remove();
    form.append(el);
    await settle(el);
    await waitUntil(() => descriptions(target)[0] === replacement);
  });
}

it('select keeps exact duplicate occurrences for mounted selected writes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-select name="pick" label="Pick" multiple>
    <lr-option value="same" selected>First</lr-option><lr-option value="same">Second</lr-option>
  </lr-select></form>`);
  const el = form.querySelector<LyraSelect>('lr-select')!;
  await settle(el);
  const [a, b] = Array.from(el.querySelectorAll<LyraOption>('lr-option'));
  if (!a || !b) throw new Error('Expected duplicate options');
  b.selected = true;
  await Promise.resolve();
  expect(el.value).to.deep.equal(['same', 'same']);
  expect(new FormData(form).getAll('pick')).to.deep.equal(['same', 'same']);
  a.selected = false;
  await Promise.resolve();
  expect(el.selectedOptions.map((option) => option.label)).to.deep.equal(['Second']);
  el.multiple = false;
  a.selected = true;
  await Promise.resolve();
  expect(el.selectedOptions.map((option) => option.label)).to.deep.equal(['First']);
  b.selected = false;
  await Promise.resolve();
  expect(el.value).to.equal('same');
});

it('combobox exposes one effective selection while retaining multiple selection history', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" multiple>
    <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
  </lr-combobox>`);
  await settle(el);
  el.value = ['a', 'b'];
  el.multiple = false;
  await el.show();
  expect(el.value).to.equal('a');
  expect(Array.from(el.querySelectorAll<LyraOption>('lr-option')).map((option) => option.selected)).to.deep.equal([true, false]);
  expect(Array.from(el.shadowRoot!.querySelectorAll('[part="option"]')).map((row) => row.getAttribute('aria-selected'))).to.deep.equal(['true', 'false']);
  el.multiple = true;
  await settle(el);
  expect(el.value).to.deep.equal(['a', 'b']);
  expect(Array.from(el.querySelectorAll<LyraOption>('lr-option')).map((option) => option.selected)).to.deep.equal([true, true]);
});

it('combobox keeps hidden multiple history out of selectedRows and unknown rows in single mode', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" multiple with-unknown-option>
    <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
  </lr-combobox>`);
  await settle(el);
  el.value = ['a', 'b', 'ghost'];
  el.multiple = false;
  await el.show();
  expect(el.selectedRows.map((row) => row.value)).to.deep.equal(['a']);
  expect(el.shadowRoot!.querySelectorAll('[data-unknown-value]').length).to.equal(0);
  el.multiple = true;
  await settle(el);
  expect(el.selectedRows.map((row) => row.value)).to.deep.equal(['a', 'b']);
});

for (const legacy of [false, true]) {
  for (const custom of [false, true]) {
    it(`combobox leaves ${legacy ? 'legacy' : 'isComposing'} keys in the ${custom ? 'custom-value' : 'active-option'} filter`, async () => {
      const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" .allowCustomValue=${custom}>
        <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
      </lr-combobox>`);
      await el.show();
      const input = el.shadowRoot!.querySelector('input')!;
      input.value = custom ? 'Novel' : '';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await settle(el);
      if (!custom) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await settle(el);
      const active = input.getAttribute('aria-activedescendant');
      for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape', 'Tab']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, isComposing: !legacy, keyCode: legacy ? 229 : 0 });
        input.dispatchEvent(event);
        await settle(el);
        expect(event.defaultPrevented, key).to.equal(false);
        expect(el.value, key).to.equal('');
        expect(el.open, key).to.equal(true);
        expect(input.getAttribute('aria-activedescendant'), key).to.equal(active);
      }
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle(el);
      expect(el.value).to.equal(custom ? 'Novel' : 'a');
    });
  }
}

it('combobox refreshes inert availability and skips unavailable source proxies', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">
    <lr-option value="a" inert>Alpha</lr-option><lr-option value="b">Beta</lr-option>
  </lr-combobox>`);
  await el.show();
  const a = el.querySelector<LyraOption>('lr-option')!;
  const input = el.shadowRoot!.querySelector('input')!;
  const row = () => el.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')!;
  expect(row().getAttribute('aria-disabled')).to.equal('true');
  row().click();
  expect(el.value).to.equal('');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(el.value).to.equal('b');
  await el.show();
  a.inert = false;
  await waitUntil(() => row().getAttribute('aria-disabled') === 'false');
  a.inert = true;
  await waitUntil(() => row().getAttribute('aria-disabled') === 'true');
  a.inert = false;
  el.inert = true;
  await waitUntil(() => row().getAttribute('aria-disabled') === 'true');
  el.inert = false;
  await waitUntil(() => row().getAttribute('aria-disabled') === 'false');
});

for (const slot of ['start', 'end', 'prefix', 'suffix']) {
  it(`combobox refreshes ${slot} adornment snapshots only after source presentation changes`, async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    await el.show();
    const source = el.querySelector<LyraOption>('lr-option')!;
    const span = document.createElement('span');
    span.slot = slot;
    span.textContent = 'First';
    const part = slot === 'prefix' || slot === 'start' ? 'option-start' : 'option-end';
    const clone = () => el.shadowRoot!.querySelector(`[part~="${part}"] span`);
    source.append(span);
    await waitUntil(() => clone()?.textContent === 'First');
    span.firstChild!.textContent = 'Second';
    await waitUntil(() => clone()?.textContent === 'Second');
    const unchanged = clone();
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = 'Al';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await settle(el);
    expect(clone() === unchanged).to.equal(true);
    source.sub = 'Updated secondary text';
    await settle(el);
    expect(clone() === unchanged).to.equal(true);
    span.setAttribute('title', 'Updated title');
    await waitUntil(() => clone()?.getAttribute('title') === 'Updated title');
    const replacement = span.cloneNode(true) as HTMLElement;
    replacement.textContent = 'Replacement';
    span.replaceWith(replacement);
    await waitUntil(() => clone()?.textContent === 'Replacement');
    replacement.remove();
    await waitUntil(() => clone() === null);
  });
}

it('combobox exposes the exact mounted duplicate occurrence in single mode', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">
    <lr-option value="same">First</lr-option><lr-option value="same">Second</lr-option>
  </lr-combobox>`);
  await settle(el);
  const [a, b] = Array.from(el.querySelectorAll<LyraOption>('lr-option'));
  if (!a || !b) throw new Error('Expected duplicate source options');
  b.selected = true;
  await Promise.resolve();
  await el.show();
  expect([a.selected, b.selected]).to.deep.equal([false, true]);
  expect(Array.from(el.shadowRoot!.querySelectorAll('[part="option"]')).map((row) => row.getAttribute('aria-selected'))).to.deep.equal(['false', 'true']);
  a.selected = false;
  await Promise.resolve();
  expect(el.value).to.equal('same');
  b.selected = false;
  await Promise.resolve();
  expect(el.value).to.equal('');
});

it('combobox commits the clicked duplicate occurrence, not the last one sharing its value', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">
    <lr-option value="same">First</lr-option><lr-option value="same">Second</lr-option>
  </lr-combobox>`);
  await el.show();
  const [a, b] = Array.from(el.querySelectorAll<LyraOption>('lr-option'));
  if (!a || !b) throw new Error('Expected duplicate source options');
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')[0]!.click();
  await settle(el);
  expect([a.selected, b.selected]).to.deep.equal([true, false]);
});

for (const slot of ['start', 'end', 'prefix', 'suffix']) {
  it(`combobox removes and reassigns decorative ${slot} presentation without a label change`, async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    const option = el.querySelector<LyraOption>('lr-option')!;
    const decoration = document.createElement('span');
    decoration.slot = slot;
    decoration.setAttribute('aria-hidden', 'true');
    decoration.textContent = 'Decoration';
    option.append(decoration);
    await el.show();
    const originalPart = slot === 'start' || slot === 'prefix' ? 'option-start' : 'option-end';
    const oppositePart = originalPart === 'option-start' ? 'option-end' : 'option-start';
    const presentation = (part: string) => el.shadowRoot!.querySelector(`[part~="${part}"]`);
    expect(presentation(originalPart)?.textContent).to.equal('Decoration');
    const originalLabel = option.defaultLabel;
    decoration.removeAttribute('slot');
    await waitUntil(() => presentation(originalPart) === null);
    expect(option.defaultLabel).to.equal(originalLabel);
    decoration.slot = originalPart === 'option-start' ? 'end' : 'start';
    await waitUntil(() => presentation(oppositePart)?.textContent === 'Decoration');
    expect(presentation(originalPart) === null).to.equal(true);
    decoration.slot = slot;
    await waitUntil(() => presentation(originalPart)?.textContent === 'Decoration');
    expect(presentation(oppositePart) === null).to.equal(true);
    expect(option.defaultLabel).to.equal(originalLabel);
  });
}

for (const tag of ['lr-combobox', 'lr-select']) {
  for (const multiple of [false, true]) {
    it(`${tag} preserves unmatched values when unrelated mounted options are deselected in ${multiple ? 'multiple' : 'single'} mode`, async () => {
      const form = await fixture<HTMLFormElement>(`<form><${tag} name="pick" label="Pick" ${multiple ? 'multiple' : ''}>
        <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
      </${tag}></form>`);
      const el = form.querySelector(tag) as LyraCombobox | LyraSelect;
      await settle(el);
      el.value = multiple ? ['custom', 'a'] : 'custom';
      const b = el.querySelectorAll<LyraOption>('lr-option')[1]!;
      b.selected = false;
      await Promise.resolve();
      expect(el.value).to.deep.equal(multiple ? ['custom', 'a'] : 'custom');
      expect(new FormData(form).getAll('pick')).to.deep.equal(multiple ? ['custom', 'a'] : ['custom']);
      b.selected = true;
      await Promise.resolve();
      expect(el.value).to.deep.equal(multiple ? ['custom', 'a', 'b'] : 'b');
      b.selected = false;
      await Promise.resolve();
      expect(el.value).to.deep.equal(multiple ? ['custom', 'a'] : '');
      expect(new FormData(form).getAll('pick')).to.deep.equal(multiple ? ['custom', 'a'] : ['']);
      await settle(el);
      expect(el.value).to.deep.equal(multiple ? ['custom', 'a'] : '');
    });
  }
}

it('select retains unmatched values and exact duplicate occurrences while editing mounted options', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Pick" multiple>
    <lr-option value="same">First</lr-option><lr-option value="same">Second</lr-option>
  </lr-select>`);
  await settle(el);
  el.value = ['custom', 'same'];
  const [a, b] = Array.from(el.querySelectorAll<LyraOption>('lr-option'));
  if (!a || !b) throw new Error('Expected duplicate source options');
  b.selected = true;
  await Promise.resolve();
  expect(el.value).to.deep.equal(['custom', 'same', 'same']);
  expect(el.selectedOptions.map((option) => option.label)).to.deep.equal(['First', 'Second']);
  a.selected = false;
  await Promise.resolve();
  expect(el.value).to.deep.equal(['custom', 'same']);
  expect(el.selectedOptions.map((option) => option.label)).to.deep.equal(['Second']);
  b.selected = true;
  await Promise.resolve();
  expect(el.value).to.deep.equal(['custom', 'same']);
  expect(el.selectedOptions.map((option) => option.label)).to.deep.equal(['Second']);
  b.selected = false;
  await Promise.resolve();
  expect(el.value).to.deep.equal(['custom']);
});

for (const multiple of [false, true]) {
  for (const selected of [false, true]) {
    it(`select preserves committed occurrences when an option is renamed before selected=${selected} in ${multiple ? 'multiple' : 'single'} mode`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><lr-select name="pick" label="Pick" .multiple=${multiple}>
        <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
      </lr-select></form>`);
      const el = form.querySelector<LyraSelect>('lr-select')!;
      await settle(el);
      el.value = multiple ? ['custom', 'a', 'b'] : 'a';
      const first = el.querySelector<LyraOption>('lr-option')!;
      const events: string[] = [];
      for (const name of ['input', 'change', 'lr-input', 'lr-change']) {
        el.addEventListener(name, () => events.push(name));
      }
      first.value = 'renamed';
      first.selected = selected;
      await Promise.resolve();
      const expected = multiple
        ? selected ? ['custom', 'renamed', 'b'] : ['custom', 'b']
        : selected ? 'renamed' : '';
      expect(el.value).to.deep.equal(expected);
      expect(new FormData(form).getAll('pick')).to.deep.equal(Array.isArray(expected) ? expected : [expected]);
      expect(el.selectedOptions.map((option) => option.value)).to.deep.equal(multiple
        ? selected ? ['renamed', 'b'] : ['b']
        : selected ? ['renamed'] : []);
      expect(events).to.deep.equal([]);
      await settle(el);
      expect(el.value).to.deep.equal(expected);
      expect(new FormData(form).getAll('pick')).to.deep.equal(Array.isArray(expected) ? expected : [expected]);
    });
  }
}

it('combobox reveals the active row by scrolling only its listbox', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">${Array.from({ length: 40 }, (_, index) => html`<lr-option value=${String(index)}>Item ${index}</lr-option>`)}</lr-combobox>`);
  await el.show();
  const original = Element.prototype.scrollIntoView;
  let calls = 0;
  Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element['scrollIntoView']>) {
    calls += 1;
    return original.apply(this, args);
  };
  try {
    const input = el.shadowRoot!.querySelector('input')!;
    for (let step = 0; step < 40; step++) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await settle(el);
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const row = listbox.querySelector<HTMLElement>('[data-active]')!;
    expect(row.textContent).to.contain('Item 39');
    expect(row.getBoundingClientRect().bottom).to.be.at.most(listbox.getBoundingClientRect().bottom + 1);
    expect(calls, 'the page and its scrollers stay put').to.equal(0);
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

it('combobox derives its rows once per write and builds none for a printable key', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox multiple label="Pick">${Array.from({ length: 120 }, (_, index) => html`<lr-option value=${String(index)}>Item ${index}</lr-option>`)}</lr-combobox>`);
  await settle(el);
  const descriptor = Object.getOwnPropertyDescriptor(LyraOptionClass.prototype, 'label')!;
  let reads = 0;
  Object.defineProperty(LyraOptionClass.prototype, 'label', { ...descriptor, get(this: LyraOption) { reads += 1; return descriptor.get!.call(this); } });
  try {
    el.value = Array.from({ length: 30 }, (_, index) => String(index));
    expect(reads, '30 selected values over 120 options').to.be.at.most(240);
    await settle(el);
    reads = 0;
    el.shadowRoot!.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(reads, 'a printable key needs no rows').to.equal(0);
  } finally {
    Object.defineProperty(LyraOptionClass.prototype, 'label', descriptor);
  }
});

it('combobox opens by ArrowDown on the committed row, active and in view, and ArrowDown continues from it', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" value="35">${Array.from({ length: 40 }, (_, index) => html`<lr-option value=${String(index)}>Item ${index}</lr-option>`)}</lr-combobox>`);
  await settle(el);
  const input = el.shadowRoot!.querySelector('input')!;
  const press = (key: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const active = () => el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]');
  press('ArrowDown');
  await settle(el);
  await waitUntil(() => el.open && active() !== null);
  expect(active()!.dataset['value']).to.equal('35');
  const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
  await waitUntil(() => active()!.getBoundingClientRect().bottom <= listbox.getBoundingClientRect().bottom + 1);
  press('ArrowDown');
  await settle(el);
  expect(active()!.dataset['value']).to.equal('36');
});

it('combobox mounts its option rows the first time the listbox opens', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option></lr-combobox>`);
  const count = () => el.shadowRoot!.querySelectorAll('[part="option"]').length;
  expect(count(), 'a closed combobox renders no rows').to.equal(0);
  await el.show();
  expect(count()).to.equal(2);
});

describe('combobox listbox cap, validity projection, focus and supporting text', () => {
  const inputOf = (el: LyraCombobox): HTMLInputElement =>
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  const rows = (el: LyraCombobox): HTMLElement[] =>
    Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]'));

  it('keeps the visible-options cap while the listbox is scrolled', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox multiple visible-options="3">${Array.from(
      { length: 30 }, (_, index) => html`<lr-option value=${`v${index}`}>Option ${index}</lr-option>`)}</lr-combobox>`);
    await el.show();
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() => listbox.style.getPropertyValue('max-block-size') !== '', 'the cap is published');
    const cap = listbox.style.getPropertyValue('max-block-size');
    listbox.scrollTop = 240;
    await waitUntil(() => listbox.scrollTop > 0);
    el.value = ['v1'];
    await settle(el);
    expect(listbox.style.getPropertyValue('max-block-size')).to.equal(cap);
  });

  it('drops the touched invalid projection once the combobox is barred from validation', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    el.addEventListener('invalid', (event) => event.preventDefault());
    el.setCustomValidity('Choose again');
    el.reportValidity();
    await el.updateComplete;
    expect(inputOf(el).getAttribute('aria-invalid')).to.equal('true');
    for (const barrier of ['disabled', 'readonly'] as const) {
      el[barrier] = true;
      await el.updateComplete;
      expect(inputOf(el).getAttribute('aria-invalid'), barrier).to.equal('false');
      el[barrier] = false;
      await el.updateComplete;
      expect(inputOf(el).getAttribute('aria-invalid')).to.equal('true');
    }
  });

  it('shows a filter listener inputValue correction in the native field', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Code"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    el.addEventListener('lr-filter', (event) => {
      const clean = event.detail.query.replace(/[0-9]/g, '');
      if (clean !== event.detail.query) el.inputValue = clean;
    });
    const input = inputOf(el);
    for (const text of ['ab', 'ab1']) {
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text.at(-1)!, inputType: 'insertText' }));
      await el.updateComplete;
    }
    expect(el.inputValue).to.equal('ab');
    expect(input.value).to.equal('ab');
  });

  it('keeps keyboard focus in the tag row when the last tag is removed', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox multiple label="Pick" .value=${['a', 'b']}>
      <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option></lr-combobox>`);
    await settle(el);
    const removes = () => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]'));
    expect(removes().length).to.equal(2);
    await focusByKeyboard(removes()[1]!);
    await sendKeys({ press: 'Enter' });
    await settle(el);
    expect(el.value).to.deep.equal(['a']);
    await waitUntil(() => el.shadowRoot!.activeElement === removes()[0], 'focus stays on the remaining remove button');
    await sendKeys({ press: 'Enter' });
    await settle(el);
    expect(el.value).to.deep.equal([]);
    await waitUntil(() => el.shadowRoot!.activeElement === inputOf(el), 'the last removal moves focus to the input');
  });

  it('keeps the picked row among rows sharing one value through events, selectedRows and a refresh', async () => {
    const catalog: ComboboxSourceRow[] = [{ value: 'dup', label: 'One', data: 1 }, { value: 'dup', label: 'Two', data: 2 }];
    let calls = 0;
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" source-delay="0"></lr-combobox>`);
    el.source = async () => { calls += 1; return catalog; };
    const requested: unknown[] = [];
    const changed: unknown[] = [];
    el.addEventListener('lr-change-request', (event) => requested.push(event.detail.data));
    el.addEventListener('lr-change', (event) => changed.push(event.detail.data));
    for (const [index, data] of [[1, 2], [0, 1]] as const) {
      await el.show();
      await waitUntil(() => rows(el).length === 2, 'both rows render');
      const before = calls;
      rows(el)[index]!.click();
      await el.updateComplete;
      expect(requested.at(-1)).to.deep.equal([data]);
      expect(changed.at(-1)).to.deep.equal([data]);
      expect(el.selectedRows.map((row) => row.data)).to.deep.equal([data]);
      await waitUntil(() => calls > before, 'the pick refreshes the source');
      await settle(el);
      expect(el.selectedRows.map((row) => row.data), 'after the refresh').to.deep.equal([data]);
      if (index === 1) {
        el.value = '';
        await el.updateComplete;
      }
    }
  });

  it('lets slotted error content replace errorText', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" error-text="Property copy">
      <span slot="error">Slotted copy</span><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    await settle(el);
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    expect(error.hidden).to.equal(false);
    expect(error.textContent!.trim()).to.equal('');
    el.querySelector('[slot="error"]')!.remove();
    await waitUntil(() => error.textContent!.trim() === 'Property copy', 'errorText returns without slotted content');
  });

  it('paints no pointer affordance on remove and clear buttons while readonly or disabled', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox data-lr-theme-scope multiple with-clear readonly
      style="--lr-transition-fast: 0s" .value=${['a']}><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    await settle(el);
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tag__remove-button"]')!;
    const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    expect(remove.disabled && clear.disabled).to.equal(true);
    try {
      for (const [button, property] of [[remove, 'backgroundColor'], [clear, 'color']] as const) {
        const rest = getComputedStyle(button)[property];
        await hoverUntilMatched(button, 'the pointer never hovered the button');
        await settlePointer();
        expect(getComputedStyle(button)[property]).to.equal(rest);
        expect(getComputedStyle(button).cursor).to.equal('default');
      }
    } finally {
      await resetMouse();
    }
    el.readonly = false;
    el.disabled = true;
    await settle(el);
    expect(getComputedStyle(remove).cursor).to.equal('not-allowed');
    expect(getComputedStyle(clear).cursor).to.equal('not-allowed');
  });

  it('re-synchronizes the native input value when displayValue is unchanged after DOM input drift', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" value="a">
      <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
    </lr-combobox>`);
    await settle(el);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    expect(input.value).to.equal('Alpha');
    // Simulate direct DOM text drift while displayValue still resolves to 'Alpha'.
    input.value = 'stale drift';
    el.requestUpdate();
    await settle(el);
    expect(input.value, 'live() binding reconciles DOM input value against displayValue').to.equal('Alpha');
  });

  it('preserves typed input and filter query when an ancestor capture input listener requests an update', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">
      <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
    </lr-combobox>`);
    await settle(el);
    const filters: Array<{ query: string; value: string }> = [];
    el.addEventListener('lr-filter', (event) => filters.push({ ...event.detail }));
    let mode: 'update' | 'hint' | 'override' | 'disable' | 'stop' = 'update';
    const onWindowInput = (event: Event): void => {
      if (mode === 'update') el.requestUpdate();
      else if (mode === 'hint') el.hint = `q:${filters.length}`;
      else if (mode === 'override') el.inputValue = 'forced';
      else if (mode === 'disable') el.disabled = true;
      else if (mode === 'stop') {
        event.stopPropagation();
        el.requestUpdate();
      }
    };
    window.addEventListener('input', onWindowInput, true);
    try {
      const input = inputOf(el);
      input.focus();
      await settle(el);
      await sendKeys({ type: 'al' });
      await settle(el);
      expect(input.value).to.equal('al');
      expect(el.inputValue).to.equal('al');
      expect(filters).to.deep.equal([
        { query: 'a', value: 'a' },
        { query: 'al', value: 'al' },
      ]);
      expect(rows(el).map((row) => row.dataset['value'])).to.deep.equal(['a']);

      // Mid-string typing keeps the caret intact instead of overwriting input.value.
      mode = 'hint';
      input.setSelectionRange(1, 1);
      await sendKeys({ type: 'x' });
      await settle(el);
      expect(input.value).to.equal('axl');
      expect(el.inputValue).to.equal('axl');
      expect(input.selectionStart).to.equal(2);
      await sendKeys({ press: 'Backspace' });
      await settle(el);
      expect(input.value).to.equal('al');
      expect(el.inputValue).to.equal('al');

      // Direct DOM drift still reconciles immediately once target input has finished.
      input.value = 'stale drift';
      el.requestUpdate();
      await settle(el);
      expect(input.value).to.equal('al');

      // Explicit programmatic inputValue override during capture still wins.
      mode = 'override';
      await sendKeys({ type: 'p' });
      await settle(el);
      expect(input.value).to.equal('forced');
      expect(el.inputValue).to.equal('forced');

      // Disabling during capture reverts the blocked edit and emits no filter event.
      const beforeDisable = filters.length;
      mode = 'disable';
      await sendKeys({ type: 'z' });
      await settle(el);
      expect(input.value).to.equal('');
      expect(el.inputValue).to.equal('');
      expect(filters.length).to.equal(beforeDisable);
      el.disabled = false;
      await settle(el);

      // If capture stops propagation so target input never runs, the fallback still restores drift reconciliation.
      input.focus();
      await settle(el);
      mode = 'stop';
      await sendKeys({ type: 'q' });
      await settle(el);
      el.requestUpdate();
      await settle(el);
      expect(input.value).to.equal('');

      // Typing into a closed single-select combobox holding a selected label also survives capture updates.
      el.value = 'a';
      await el.hide();
      await settle(el);
      expect(input.value).to.equal('Alpha');
      input.setSelectionRange(5, 5);
      mode = 'update';
      await sendKeys({ type: '!' });
      await settle(el);
      expect(input.value).to.equal('Alpha!');
      expect(el.inputValue).to.equal('Alpha!');
    } finally {
      window.removeEventListener('input', onWindowInput, true);
    }
  });

  it('mounts an empty combobox in a single render and still renders when an option arrives later', async () => {
    const holder = document.createElement('div');
    holder.innerHTML = '<lr-combobox label="Empty"></lr-combobox>';
    const el = holder.firstElementChild as LyraCombobox;
    let renders = 0;
    el.addController({ hostUpdated: () => { renders += 1; } });
    document.body.append(holder);
    try {
      for (let i = 0; i < 3; i += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(renders).to.equal(1);
      el.insertAdjacentHTML('beforeend', '<lr-option value="a">Alpha</lr-option>');
      for (let i = 0; i < 3; i += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(renders).to.be.greaterThan(1);
    } finally {
      holder.remove();
    }
  });

  it('renders as often with a declared default value as without one, and not for an unchanged slot', async () => {
    const renders = async (markup: string): Promise<[number, number, string]> => {
      const holder = document.createElement('div');
      holder.innerHTML = markup;
      const el = holder.firstElementChild as LyraCombobox;
      let count = 0;
      el.addController({ hostUpdated: () => { count += 1; } });
      document.body.append(holder);
      try {
        for (let i = 0; i < 3; i += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
        const mounted = count;
        el.shadowRoot!.querySelector('slot:not([name])')!.dispatchEvent(new Event('slotchange'));
        for (let i = 0; i < 3; i += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
        return [mounted, count - mounted, el.value as string];
      } finally {
        holder.remove();
      }
    };
    const options = '<lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>';
    const [plain] = await renders(`<lr-combobox label="Pick">${options}</lr-combobox>`);
    expect(await renders(`<lr-combobox label="Pick" default-value="b">${options}</lr-combobox>`)).to.deep.equal([plain, 0, 'b']);
  });

  it('handles reentrant open toggles, post-veto disable/disconnect, and detached open without self-inversion or spurious lr-hide', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick">
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await settle(el);

    // (a) preventDefault() + reentrant el.open = false inside lr-show must stay closed.
    el.addEventListener('lr-show', (event) => {
      el.open = false;
      event.preventDefault();
    }, { once: true });
    el.open = true;
    await settle(el);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);

    // (b) Disabling during lr-show (without preventDefault) prevents opening.
    el.addEventListener('lr-show', () => {
      el.disabled = true;
    }, { once: true });
    el.open = true;
    await settle(el);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    el.disabled = false;
    await settle(el);

    // Disabling + preventDefault() during lr-hide must not keep a disabled combobox open.
    await el.show();
    expect(el.open).to.equal(true);
    el.addEventListener('lr-hide', (event) => {
      el.disabled = true;
      event.preventDefault();
    }, { once: true });
    el.open = false;
    await settle(el);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    el.disabled = false;
    await settle(el);

    // (c) Setting open = true while detached post-mount must not emit lr-hide.
    const parent = el.parentElement!;
    el.remove();
    await el.updateComplete;
    let hides = 0;
    el.addEventListener('lr-hide', () => { hides += 1; });
    el.open = true;
    await el.updateComplete;
    expect(hides).to.equal(0);
    parent.append(el);
  });

  it('does not steal focus on programmatic or disabled close, while Escape inside the listbox returns focus to the input', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="Pick" source-delay="0">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <button id="external-btn" type="button">Outside</button>
    </div>`);
    const el = wrapper.querySelector<LyraCombobox>('lr-combobox')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#external-btn')!;
    await settle(el);

    // Programmatic open + external focus + programmatic hide leaves external focus intact.
    el.open = true;
    await settle(el);
    outside.focus();
    expect(document.activeElement === outside).to.equal(true);
    await el.hide();
    expect(document.activeElement === outside).to.equal(true);

    // Programmatic open + hide while focus is on document.body does not pull focus to the input.
    outside.blur();
    el.open = true;
    await settle(el);
    await el.hide();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    // Disabling while open does not steal external focus.
    el.open = true;
    await settle(el);
    outside.focus();
    el.disabled = true;
    await settle(el);
    expect(el.open).to.equal(false);
    expect(document.activeElement === outside).to.equal(true);
    el.disabled = false;
    await settle(el);

    // Escape while focus is inside the failed-source listbox returns focus to the input.
    await captureDevWarnings(async () => {
      el.source = async () => { throw new Error('offline'); };
      el.open = true;
      await waitUntil(() => {
        const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]');
        return btn !== null && getComputedStyle(btn).visibility === 'visible';
      }, 'retry button renders visibly');
    }, ['lr-combobox-source-rejected']);
    const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    retry.focus();
    expect(el.shadowRoot!.activeElement === retry).to.equal(true);
    retry.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => !el.open, 'Escape closes the listbox');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === inputOf(el)).to.equal(true);
  });
});

it('settles a show() or hide() promise awaited inside the opposite request event', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
  const settled: string[] = [];
  el.addEventListener('lr-show', () => { void el.hide().then(() => settled.push('hide')); }, { once: true });
  await el.show();
  await waitUntil(() => settled.includes('hide'), 'hide() from lr-show settles');
  expect(el.open).to.equal(false);

  await el.show();
  expect(el.open).to.equal(true);
  el.addEventListener('lr-hide', () => { void el.show().then(() => settled.push('show')); }, { once: true });
  await el.hide();
  await waitUntil(() => settled.includes('show'), 'show() from lr-hide settles');
  expect(el.open).to.equal(true);
});

it('repeats the lr-filter query in the deprecated value field', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" with-clear><lr-option value="a">Alpha</lr-option></lr-combobox>`);
  const details: unknown[] = [];
  el.addEventListener('lr-filter', (event) => details.push(event.detail));
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  input.value = 'al';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
  expect(details).to.deep.equal([{ query: 'al', value: 'al' }, { query: '', value: '' }]);
});

it('announces nothing when show() and hide() cancel out in one task', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) el.addEventListener(name, () => events.push(name));
  await Promise.all([el.show(), el.hide()]);
  await settle(el);
  expect(events).to.deep.equal([]);
  await el.show();
  expect(events.splice(0)).to.deep.equal(['lr-show', 'lr-after-show']);
  await Promise.all([el.hide(), el.show()]);
  await settle(el);
  expect(events).to.deep.equal([]);
  expect(el.open).to.equal(true);
  await el.hide();
  expect(events.splice(0)).to.deep.equal(['lr-hide', 'lr-after-hide']);
  const opening = el.show();
  await el.updateComplete;
  await Promise.all([el.hide(), el.show()]);
  await opening;
  expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
});

it('settles hide() after disabling the combobox interrupted an opening', async () => {
  const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" style="--show-duration: 5s"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
  void el.show();
  await el.updateComplete;
  el.disabled = true;
  await settle(el);
  expect(el.open).to.equal(false);
  el.disabled = false;
  await settle(el);
  let hidden = false;
  void el.show();
  void el.hide().then(() => { hidden = true; });
  await waitUntil(() => hidden, 'hide() stayed pending');
});

for (const [running, request, after] of [['hide', 'lr-show', 'lr-after-hide'], ['show', 'lr-hide', 'lr-after-show']] as const) {
  it(`finishes a running ${running}() when an ${request} listener reverses the opposite request`, async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" style="--show-duration: 300ms; --hide-duration: 300ms"><lr-option value="a">Alpha</lr-option></lr-combobox>`);
    const opposite = running === 'hide' ? 'show' : 'hide';
    if (running === 'hide') await el.show();
    const events: string[] = [];
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) el.addEventListener(name, () => events.push(name));
    const finished = el[running]();
    await el.updateComplete;
    let reversed = false;
    el.addEventListener(request, () => { void el[running]().then(() => { reversed = true; }); }, { once: true });
    await el[opposite]();
    await waitUntil(() => events.includes(after), `${after} never fired`);
    await finished;
    await waitUntil(() => reversed, 'the reversing call stayed pending');
    expect(events).to.deep.equal([`lr-${running}`, request, after]);
    expect(el.open).to.equal(running === 'show');
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
    expect(listbox !== null && getComputedStyle(listbox).display !== 'none' && !listbox.hidden).to.equal(running === 'show');
  });
}
