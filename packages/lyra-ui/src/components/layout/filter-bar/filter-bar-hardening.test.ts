import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-filter-bar.js';
import type { LyraFilterBar, LyraFilterBarFilterDefinition } from './filter-bar.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

type Control = HTMLElement & { value: unknown; updateComplete: Promise<unknown> };

function control(el: LyraFilterBar, filterId: string): Control {
  return el.shadowRoot!.querySelector(`[data-filter-id="${filterId}"]`) as Control;
}

async function nativeInput(el: LyraFilterBar, filterId: string): Promise<HTMLInputElement> {
  const composed = control(el, filterId);
  await composed.updateComplete;
  return composed.shadowRoot!.querySelector('input') as HTMLInputElement;
}

async function settle(el: LyraFilterBar): Promise<void> {
  await el.updateComplete;
  await Promise.all(
    [...el.shadowRoot!.querySelectorAll('*')]
      .map((node) => (node as Partial<Control>).updateComplete)
      .filter(Boolean),
  );
  await el.updateComplete;
}

/** The part/tag of whatever the bar's own shadow root reports focused, or `'none'`. */
function focusedPart(el: LyraFilterBar): string {
  const active = el.shadowRoot!.activeElement;
  if (!active) return 'none';
  return active.getAttribute('part') ?? active.localName;
}

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
];

describe('lr-filter-bar external value writes and pending debounces', () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    { filterId: 'q', label: 'Search', type: 'text', debounce: 80 },
    { filterId: 's', label: 'Status', type: 'select', options: OPTIONS },
  ];

  it('discards a pending draft whose filter an external value write changed', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const native = await nativeInput(el, 'q');
    native.value = 'draft';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.value = { q: 'server' };
    await settle(el);
    // wait-reason: a discarded debounce must stay silent; only elapsed time can prove no late commit
    await aTimeout(200);
    expect(el.value).to.deep.equal({ q: 'server' });
    expect(native.value).to.equal('server');
  });

  it('keeps an unrelated pending draft when the write leaves that filter unchanged', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const native = await nativeInput(el, 'q');
    native.value = 'draft';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.value = { s: 'a' };
    await waitUntil(() => el.value['q'] === 'draft', 'the unrelated draft still commits', { timeout: 2000 });
    expect(el.value).to.deep.equal({ s: 'a', q: 'draft' });
  });
});

describe('lr-filter-bar reset notifications and chip removal', () => {
  it('reports the reset value in both events even if the input listener writes a new value', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'q', label: 'Search', type: 'text', defaultValue: 'default' },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ q: 'editing' }}></lr-filter-bar>`);
    const events: Array<[string, unknown]> = [];
    el.addEventListener('lr-input', (event) => {
      events.push([event.type, event.detail.value]);
      el.value = { q: 'listener' };
    });
    el.addEventListener('lr-reset', (event) => events.push([event.type, event.detail.value]));

    el.reset();

    expect(events).to.deep.equal([
      ['lr-input', { q: 'default' }],
      ['lr-reset', { q: 'default' }],
    ]);
    expect(el.value).to.deep.equal({ q: 'listener' });
  });

  for (const mode of ['all', 'changed'] as const) {
    it(`focuses the next chip when an earlier chip disappears before rendering (${mode})`, async () => {
      let formats = 0;
      const filters = ['a', 'b', 'c', 'd'].map((filterId): LyraFilterBarFilterDefinition => ({
        filterId, label: filterId, type: 'chip', defaultValue: 'default',
        formatValue: () => { formats += 1; return filterId; },
      }));
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}
        .value=${{ a: '1', b: '2', c: '3', d: '4' }}></lr-filter-bar>`);
      if (mode === 'changed') el.activeFiltersDisplay = mode;
      await settle(el);
      const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"][value="b"]')!;
      await focusByKeyboard(chip);
      expect(focusedPart(el)).to.equal('chip');
      const before = formats;
      el.value = mode === 'changed' ? { a: 'default', b: '2', c: '3', d: '4' } : { b: '2', c: '3', d: '4' };
      chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
      expect(formats).to.equal(before);
      await settle(el);
      expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('c');
    });
  }

  it('falls back to the last remaining chip when earlier defaults become active before removal', async () => {
    const filters = ['a', 'b', 'c'].map(filterId => ({ filterId, label: filterId, type: 'chip' as const, defaultValue: 'default' }));
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ c: '3' }}></lr-filter-bar>`);
    await settle(el);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"][value="c"]')!;
    await focusByKeyboard(chip);
    el.value = { a: 'default', b: 'default', c: '3' };
    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));
    await settle(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('b');
  });

  it('removes a rendered chip without formatting the discarded row again', async () => {
    let formats = 0;
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'one', label: 'First', type: 'chip', formatValue: () => { formats += 1; return 'One'; } },
      { filterId: 'two', label: 'Second', type: 'chip', formatValue: () => { formats += 1; return 'Two'; } },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}
      .value=${{ one: '1', two: '2' }}></lr-filter-bar>`);
    const chip = el.shadowRoot!.querySelector('[part="chip"][value="one"]')!;
    const before = formats;

    chip.dispatchEvent(new CustomEvent('lr-remove', { bubbles: true, composed: true }));

    expect(el.value).to.deep.equal({ two: '2' });
    expect(formats).to.equal(before);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="chip"]')).to.have.length(1);
  });
});

describe('lr-filter-bar controlled picker reconciliation', () => {
  it('reverts a select whose edit the host rejected synchronously', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 's', label: 'Status', type: 'select', options: OPTIONS },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ s: 'a' }}></lr-filter-bar>`);
    el.addEventListener('lr-input', () => { el.value = { s: 'a' }; });
    const select = control(el, 's');
    await select.updateComplete;
    select.value = 'b';
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await settle(el);
    expect(el.value).to.deep.equal({ s: 'a' });
    expect(select.value).to.equal('a');
  });

  it('reverts a date input whose edit the host rejected synchronously', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'd', label: 'Day', type: 'date' },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ d: '2024-01-02' }}></lr-filter-bar>`);
    el.addEventListener('lr-input', () => { el.value = { d: '2024-01-02' }; });
    const date = control(el, 'd');
    await date.updateComplete;
    date.value = '2024-03-04';
    date.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await settle(el);
    expect(date.value).to.equal('2024-01-02');
  });

  it('reverts a multiple combobox whose edit the host rejected synchronously', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'c', label: 'Tags', type: 'combobox', multiple: true, options: OPTIONS },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ c: ['a'] }}></lr-filter-bar>`);
    el.addEventListener('lr-input', () => { el.value = { c: ['a'] }; });
    const combo = control(el, 'c');
    await combo.updateComplete;
    combo.value = ['a', 'b'];
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await settle(el);
    expect(combo.value).to.deep.equal(['a']);
  });

  it('reverts a debounced combobox draft that disabling discarded', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'c', label: 'Owner', type: 'combobox', debounce: 10_000, options: OPTIONS },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const combo = control(el, 'c');
    await combo.updateComplete;
    combo.value = 'b';
    combo.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    el.disabled = true;
    await settle(el);
    expect(el.value).to.deep.equal({});
    expect(combo.value).to.equal('');
  });
});

describe('lr-filter-bar active-filters-display normalization', () => {
  it('restores the default on removal and repairs a foreign value', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar active-filters-display="changed"></lr-filter-bar>`);
    el.removeAttribute('active-filters-display');
    await el.updateComplete;
    expect(el.activeFiltersDisplay).to.equal('all');
    el.setAttribute('active-filters-display', 'bogus');
    await el.updateComplete;
    expect(el.activeFiltersDisplay).to.equal('all');
    expect(el.getAttribute('active-filters-display')).to.equal('all');
    (el as unknown as { activeFiltersDisplay: unknown }).activeFiltersDisplay = 'sideways';
    await el.updateComplete;
    expect(el.activeFiltersDisplay).to.equal('all');
    expect(el.getAttribute('active-filters-display')).to.equal('all');
    el.activeFiltersDisplay = 'hidden';
    await el.updateComplete;
    expect(el.getAttribute('active-filters-display')).to.equal('hidden');
  });
});

describe('lr-filter-bar definition snapshotting', () => {
  it('omits a definition whose prototype trap throws', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    const hostile = new Proxy({ filterId: 'p', label: 'Proxy', type: 'text' }, {
      getPrototypeOf() { throw new Error('trap'); },
    });
    el.filters = [hostile, { filterId: 'ok', label: 'Ok', type: 'text' }] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    expect(el.filters.map((def) => def.filterId)).to.deep.equal(['ok']);
  });

  it('detaches non-plain definitions and options from later caller mutation', async () => {
    class Definition {
      filterId = 'c';
      label = 'Class';
      type = 'select';
      options = [new (class { value = 'a'; label = 'Alpha'; })()];
    }
    const source = new Definition();
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    el.filters = [source] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    source.label = 'Mutated';
    source.options[0]!.label = 'Mutated';
    expect(Object.isFrozen(el.filters[0])).to.equal(true);
    expect(el.filters[0]!.label).to.equal('Class');
    expect((el.filters[0] as unknown as { options: { label: string }[] }).options[0]!.label).to.equal('Alpha');
  });

  it('normalizes an invalid built-in defaultValue so reset is not wedged on', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    el.filters = [
      { filterId: 'o', label: 'Object', type: 'select', options: OPTIONS, defaultValue: {} },
      { filterId: 'n', label: 'Numbers', type: 'combobox', multiple: true, options: OPTIONS, defaultValue: [123] },
    ] as unknown as LyraFilterBarFilterDefinition[];
    await el.updateComplete;
    expect(el.hasChangedFilters).to.equal(false);
    const reset = el.shadowRoot!.querySelector('[part="reset-button"]')!;
    expect(reset.hasAttribute('disabled')).to.equal(true);
  });
});

describe('lr-filter-bar defaults and callbacks of its schema', () => {
  it('ignores a default whose shape the control of the filter cannot show', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    const text = { filterId: 'q', label: 'Query', type: 'text' };
    const menu = { filterId: 'q', label: 'Query', type: 'checkbox-menu', options: OPTIONS };
    const combobox = { filterId: 'q', label: 'Query', type: 'combobox', options: OPTIONS };
    const cases: [object, unknown, unknown][] = [
      [text, ['a'], undefined], [text, true, undefined], [text, 'a', 'a'],
      [menu, 'a', undefined], [menu, ['a'], ['a']],
      [combobox, ['a'], undefined], [combobox, 'a', 'a'],
      [{ ...combobox, multiple: true }, 'a', undefined], [{ ...combobox, multiple: true }, ['a'], ['a']],
      [{ filterId: 'q', label: 'Query', type: 'chip' }, ['a'], ['a']],
    ];
    for (const [definition, defaultValue, expected] of cases) {
      el.filters = [{ ...definition, required: true, defaultValue }] as unknown as LyraFilterBarFilterDefinition[];
      el.reset();
      expect(el.value['q'], JSON.stringify([definition, defaultValue])).to.deep.equal(expected);
      expect(el.checkValidity()).to.equal(expected !== undefined);
    }
  });

  it('lets no callback of a replaced schema touch a newer pending edit', async () => {
    const inputs: ((event: Event) => void)[] = [];
    let focusout!: () => void;
    const reads: string[] = [];
    const schema = (answer: string): LyraFilterBarFilterDefinition[] => [{
      filterId: 'q', label: 'Query', type: 'custom', debounce: 1000,
      custom: {
        adapter: { valueFromEvent: () => { reads.push(answer); return answer; }, clearValue: '' },
        render: (context) => {
          if (!inputs.includes(context.onInput)) inputs.push(context.onInput);
          focusout = context.onFocusout;
          return html`<span></span>`;
        },
      },
    }];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${schema('old')}></lr-filter-bar>`);
    const stale = inputs.at(-1)!;
    el.filters = schema('new');
    await el.updateComplete;
    const fresh = inputs.at(-1)!;
    for (const order of [[fresh, stale], [stale, fresh]]) {
      el.value = {};
      for (const send of order) send(new Event('input'));
      focusout();
      expect(el.value).to.deep.equal({ q: 'new' });
    }
    expect(reads).to.deep.equal(['new', 'new']);
  });
});

describe('lr-filter-bar focus repair across updates', () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    { filterId: 'first', label: 'First', type: 'select', options: OPTIONS },
    { filterId: 'second', label: 'Second', type: 'select', options: OPTIONS },
  ];

  it('keeps focus inside when the focused chip is hidden by activeFiltersDisplay', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ first: 'a' }}></lr-filter-bar>`);
    await settle(el);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;
    chip.focus();
    expect(focusedPart(el)).to.equal('chip');
    el.activeFiltersDisplay = 'hidden';
    await settle(el);
    await waitUntil(() => focusedPart(el) !== 'none', 'focus is repaired inside the bar', { timeout: 2000 });
    expect(focusedPart(el)).to.not.equal('chip');
  });

  it('keeps focus inside when an external value write removes the focused chip', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ first: 'a', second: 'b' }}></lr-filter-bar>`);
    await settle(el);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"][value="second"]')!;
    chip.focus();
    el.value = { first: 'a' };
    await settle(el);
    await waitUntil(() => focusedPart(el) !== 'none', 'focus is repaired inside the bar', { timeout: 2000 });
    expect(el.shadowRoot!.activeElement?.getAttribute('value')).to.equal('first');
  });

  it('keeps focus inside when the focused filter is removed from the schema', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    await settle(el);
    control(el, 'second').focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('data-filter-id')).to.equal('second');
    el.filters = [filters[0]!];
    await settle(el);
    await waitUntil(() => focusedPart(el) !== 'none', 'focus is repaired inside the bar', { timeout: 2000 });
  });

  it('keeps focus inside when the bar is disabled under a focused control', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    await settle(el);
    control(el, 'first').focus();
    el.disabled = true;
    await settle(el);
    await waitUntil(() => focusedPart(el) === 'base', 'focus moves to the group surface', { timeout: 2000 });
  });

  it('leaves focus alone when it was outside the bar', async () => {
    const el = await fixture<LyraFilterBar>(html`<div><button id="outside">Out</button><lr-filter-bar .filters=${filters} .value=${{ first: 'a' }}></lr-filter-bar></div>`);
    const bar = el.querySelector('lr-filter-bar') as LyraFilterBar;
    await settle(bar);
    const outside = el.querySelector<HTMLButtonElement>('#outside')!;
    outside.focus();
    bar.value = {};
    await settle(bar);
    // wait-reason: a repair would land after child updates; only elapsed time proves none ran
    await aTimeout(50);
    expect(document.activeElement?.id).to.equal('outside');
  });
});

describe('lr-filter-bar strings forwarding', () => {
  it('forwards host .strings to the chips, chip group and loading spinner', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 's', label: 'Status', type: 'select', options: OPTIONS },
    ];
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar loading .filters=${filters} .value=${{ s: 'a' }}
      .strings=${{ removeWithContext: 'Drop {label}', remove: 'Drop', loading: 'Busy' }}></lr-filter-bar>`);
    await settle(el);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="chip"]')!;
    const remove = chip.shadowRoot!.querySelector('[part="remove-button"]')!;
    expect(remove.getAttribute('aria-label')).to.match(/^Drop/);
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part="status"]')!;
    expect(spinner.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal('Busy');
    const group = el.shadowRoot!.querySelector<HTMLElement & { strings: unknown }>('[part="chips"]')!;
    expect((group.strings as Record<string, string>)['remove']).to.equal('Drop');
  });
});

describe('lr-filter-bar template whitespace', () => {
  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 's', label: 'Status', type: 'select', options: OPTIONS, required: true },
      { filterId: 'q', label: 'Search', type: 'text' },
      { filterId: 'm', label: 'Menu', type: 'checkbox-menu', options: OPTIONS },
      { filterId: 'd', label: 'Day', type: 'date' },
    ];
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap">
<lr-filter-bar loading .filters=${filters} .value=${{ s: 'a', q: 'x' }}><button slot="end">End</button></lr-filter-bar></div>`);
    const el = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    el.reportValidity();
    await settle(el);
    // Composed controls own their internal templates; this asserts the bar's own template only.
    const own = el.shadowRoot!;
    expect(renderedTemplateWhitespace(el, { allow: (text) => text.getRootNode() !== own })).to.deep.equal([]);
  });
});

describe('lr-filter-bar initial state and inherited keys', () => {
  it('reflects the default active-filters-display on first render', async () => {
    const el = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    expect(el.getAttribute('active-filters-display')).to.equal('all');
  });

  it('leaves a text control empty when its filter id is only an inherited object key', async () => {
    const prototype = Object.prototype as unknown as Record<string, unknown>;
    Object.defineProperty(prototype, 'inheritedKey', { value: 'leaked', configurable: true, writable: true });
    try {
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar
        .filters=${[{ filterId: 'inheritedKey', label: 'Search', type: 'text' }] as LyraFilterBarFilterDefinition[]}
      ></lr-filter-bar>`);
      await settle(el);
      expect(control(el, 'inheritedKey').value).to.equal('');
      expect((await nativeInput(el, 'inheritedKey')).value).to.equal('');
    } finally {
      delete prototype['inheritedKey'];
    }
  });
});

describe('lr-filter-bar clearing writes and pending debounces', () => {
  const filters: LyraFilterBarFilterDefinition[] = [{ filterId: 'q', label: 'Search', type: 'text', debounce: 80 }];

  for (const cleared of [null, undefined]) {
    it(`discards a first pending draft when value is cleared with ${cleared}`, async () => {
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
      const native = await nativeInput(el, 'q');
      native.value = 'draft';
      native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      (el as unknown as { value: unknown }).value = cleared;
      await settle(el);
      expect(native.value).to.equal('');
      // wait-reason: a discarded debounce must stay silent; only elapsed time can prove no late commit
      await aTimeout(200);
      expect(el.value).to.deep.equal({});
      expect(native.value).to.equal('');
    });
  }
});

describe('lr-filter-bar focus repair across chained updates', () => {
  it('keeps focus inside whenever a second update is queued before the repair settles', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [
      { filterId: 'first', label: 'First', type: 'select', options: OPTIONS },
      { filterId: 'second', label: 'Second', type: 'select', options: OPTIONS },
    ];
    const stranded: number[] = [];
    // Queue the second update at each microtask around the one in which the composed children settle.
    for (let delay = 0; delay < 6; delay += 1) {
      const el = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ first: 'a', second: 'b' }}></lr-filter-bar>`);
      await settle(el);
      el.shadowRoot!.querySelector<HTMLElement>('[part="chip"][value="second"]')!.focus();
      expect(focusedPart(el)).to.equal('chip');
      let childrenSettled = (): void => {};
      const pending = new Promise<boolean>((resolve) => { childrenSettled = () => resolve(true); });
      const slow = control(el, 'first');
      Object.defineProperty(slow, 'updateComplete', { configurable: true, get: () => pending });
      el.activeFiltersDisplay = 'hidden';
      await el.updateComplete;
      expect(focusedPart(el), 'the focused chip is gone').to.equal('none');
      childrenSettled();
      for (let tick = 0; tick < delay; tick += 1) await Promise.resolve();
      el.requestUpdate();
      delete (slow as Partial<Control>).updateComplete;
      await settle(el);
      await nextFrame();
      if (focusedPart(el) === 'none') stranded.push(delay);
      el.remove();
    }
    expect(stranded).to.deep.equal([]);
  });
});
