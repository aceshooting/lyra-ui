import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import '../../lr-filter-bar.js';
import type { LyraFilterBar, LyraFilterBarCustomControlContext, LyraFilterBarFieldValue, LyraFilterBarFilterDefinition, LyraFilterBarValue } from './filter-bar.class.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

for (const type of ['select', 'combobox'] as const) {
  it(`keeps valid ${type} options and sibling filters around malformed entries`, async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    let getterReads = 0;
    const hostile = Object.defineProperty({}, 'value', { enumerable: true, get() { getterReads++; throw new Error('getter'); } });
    element.filters = [
      { filterId: 'choice', label: 'Choice', type, options: [null, undefined, 1, hostile, { value: 'a', label: 'Alpha' }, { value: '', label: 'Empty' }, { value: 'b', label: 'Beta' }] },
      { filterId: 'text', label: 'Text', type: 'text' },
    ] as unknown as LyraFilterBarFilterDefinition[];
    await element.updateComplete;
    expect(getterReads).to.equal(0);
    expect(element.shadowRoot!.querySelectorAll('[part="filter-control"]').length).to.equal(2);
    expect([...element.shadowRoot!.querySelectorAll('lr-option')].map(option => option.getAttribute('value'))).to.deep.equal(['a', '', 'b']);
    expect(Object.isFrozen(element.filters)).to.equal(true);
    element.value = { choice: 'a' };
    await element.updateComplete;
    expect(element.shadowRoot!.textContent).to.contain('Alpha');
  });
}

it('admits the options of an unrecognised filter type like a choice type instead of blanking the bar', async () => {
  const element = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
  element.filters = [
    { filterId: 'multi', label: 'Multi', type: 'multiselect', options: [null, { value: 'a', label: 'Alpha' }] },
    { filterId: 'bad', label: 'Bad', type: 'multiselect', options: 'oops' },
    { filterId: 'text', label: 'Text', type: 'text' },
  ] as unknown as LyraFilterBarFilterDefinition[];
  await element.updateComplete;
  expect(element.shadowRoot!.querySelectorAll('[part="filter-control"]').length).to.equal(3);
  expect([...element.shadowRoot!.querySelectorAll('lr-option')].map(option => option.getAttribute('value'))).to.deep.equal(['a']);
});

it('omits missing/noncallable custom renderers before reserving identities and retains callable context', async () => {
  const element = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
  let context: LyraFilterBarCustomControlContext | undefined;
  const render = (value: LyraFilterBarCustomControlContext) => { context = value; return html`<span id="custom">Custom</span>`; };
  const adapter = { valueFromEvent: () => 'a', clearValue: '' };
  element.filters = [
    { filterId: 'custom', label: 'Bad', type: 'custom', custom: { adapter } },
    { filterId: 'other', label: 'Bad', type: 'custom', custom: { adapter, render: 1 } },
    { filterId: 'custom', label: 'Good', type: 'custom', custom: { adapter, render } },
    { filterId: 'sibling', label: 'Sibling', type: 'text' },
  ] as unknown as LyraFilterBarFilterDefinition[];
  await element.updateComplete;
  expect(element.filters.map(definition => definition.filterId)).to.deep.equal(['custom', 'sibling']);
  expect(element.shadowRoot!.querySelector('#custom')?.textContent).to.equal('Custom');
  expect(context?.definition === element.filters[0]).to.equal(true);
  expect(context?.signal.aborted).to.equal(false);
  expect((element.filters[0] as { custom: { render: unknown } }).custom.render === render).to.equal(true);
});

it('does not swallow an admitted trusted renderer exception', async () => {
  const element = document.createElement('lr-filter-bar');
  element.filters = [{ filterId: 'custom', label: 'Custom', type: 'custom', custom: {
    adapter: { valueFromEvent: () => '', clearValue: '' }, render() { throw new Error('trusted renderer'); },
  } }];
  const update = element.updateComplete.then(() => 'rendered', (error: Error) => error.message);
  document.body.append(element);
  try {
    expect(await update).to.equal('trusted renderer');
  } finally {
    element.remove();
  }
});

/** A `'text'` filter's live native `<input>`, reached through its composed `<lr-input>`. */
async function nativeInput(element: LyraFilterBar, filterId: string): Promise<HTMLInputElement> {
  const composed = element.shadowRoot!.querySelector(
    `[data-filter-id="${filterId}"]`,
  ) as HTMLElement & { updateComplete: Promise<unknown> };
  await composed.updateComplete;
  return composed.shadowRoot!.querySelector('input') as HTMLInputElement;
}

/** How many debounce controllers the bar is holding. The map is private because it is pure
 *  bookkeeping, but its *size* is the only observable proof that a settled edit released its
 *  controller rather than retaining one keyed on a filter id a later schema may drop. */
function controllerCount(element: LyraFilterBar): number {
  return (element as unknown as { debounceControllers: Map<string, unknown> }).debounceControllers.size;
}

describe('filter-bar debounce controller lifecycle', () => {
  const filters: LyraFilterBarFilterDefinition[] = [
    { filterId: 'q', label: 'Search', type: 'text', debounce: 40 },
  ];

  it('releases a text filter controller once its edit settles naturally', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const native = await nativeInput(element, 'q');
    native.value = 'tim';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(controllerCount(element), 'an in-flight edit holds exactly one controller').to.equal(1);
    await waitUntil(() => controllerCount(element) === 0, 'the debounced edit settles', { timeout: 2000 });
    expect(element.value).to.deep.equal({ q: 'tim' });
    expect(controllerCount(element), 'a settled edit leaves no controller behind').to.equal(0);
  });

  it('releases a text filter controller when its edit is flushed by the control own change', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const native = await nativeInput(element, 'q');
    native.value = 'flush';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(controllerCount(element)).to.equal(1);
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(element.value).to.deep.equal({ q: 'flush' });
    expect(controllerCount(element), 'a flushed edit leaves no controller behind either').to.equal(0);
  });

  it('strands no controller on a filter id a schema replacement removed after a settled edit', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    const native = await nativeInput(element, 'q');
    native.value = 'gone';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await waitUntil(() => controllerCount(element) === 0, 'the debounced edit settles', { timeout: 2000 });
    element.filters = [{ filterId: 'other', label: 'Other', type: 'text', debounce: 40 }];
    await element.updateComplete;
    expect(controllerCount(element), 'the removed id keeps nothing alive').to.equal(0);
  });
});

const REBIND_FILTERS: LyraFilterBarFilterDefinition[] = [
  { filterId: 'q', label: 'Search', type: 'text', debounce: 200 },
  { filterId: 'custom', label: 'Custom', type: 'custom', custom: {
    adapter: { valueFromEvent: () => true, clearValue: false },
    render: (context) => { rebindSignals.push(context.signal); return html`<span>${context.label}</span>`; },
  } },
];
const rebindSignals: AbortSignal[] = [];

class FilterBarRebindHost extends LitElement {
  @state() tick = 0;
  @state() value: LyraFilterBarValue = {};
  protected override render(): TemplateResult {
    return html`<span>${this.tick}</span><lr-filter-bar .filters=${REBIND_FILTERS} .value=${this.value}
      @lr-input=${(event: CustomEvent<{ value: LyraFilterBarValue }>) => { this.value = event.detail.value; }}></lr-filter-bar>`;
  }
}
customElements.define('filter-bar-rebind-host', FilterBarRebindHost);

describe('filter-bar under a re-rendering parent', () => {
  it('keeps a pending debounced edit and its custom signal when the parent rebinds the same inputs', async () => {
    rebindSignals.length = 0;
    const host = await fixture<FilterBarRebindHost>(html`<filter-bar-rebind-host></filter-bar-rebind-host>`);
    const bar = host.shadowRoot!.querySelector('lr-filter-bar') as LyraFilterBar;
    await bar.updateComplete;
    const native = await nativeInput(bar, 'q');
    native.value = 'abc';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    host.tick += 1;
    await host.updateComplete;
    await bar.updateComplete;
    expect(native.value, 'the pending text stays in the field').to.equal('abc');
    expect(rebindSignals[0]!.aborted, 'an identical schema is not a replacement').to.equal(false);
    await waitUntil(() => (bar.value as { q?: string }).q === 'abc', 'the pending edit commits', { timeout: 2000 });
    expect(bar.value).to.deep.equal({ q: 'abc' });
  });
});

function customFilter(
  render: (context: LyraFilterBarCustomControlContext) => TemplateResult,
  valueFromEvent: () => LyraFilterBarFieldValue,
  clearValue: LyraFilterBarFieldValue = '',
): LyraFilterBarFilterDefinition[] {
  return [{ filterId: 'c', label: 'Custom', type: 'custom', debounce: 30, custom: { adapter: { valueFromEvent, clearValue }, render } }];
}

const settleDelay = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 90));

describe('filter-bar custom and debounced edges', () => {
  it('accepts a schema on an element without an owner document', () => {
    const element = document.createElement('lr-filter-bar');
    Object.defineProperty(element, 'ownerDocument', { configurable: true, value: undefined });
    expect(() => { element.filters = [{ filterId: 'q', label: 'Q', type: 'text' }]; }).not.to.throw();
  });

  it('renders and commits a debounced edit back to an undefined clear value', async () => {
    const contexts: LyraFilterBarCustomControlContext[] = [];
    const filters = customFilter((context) => {
      contexts.push(context);
      return html`<button id="c" @click=${context.onChange}>c</button>`;
    }, () => undefined, undefined);
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters} .value=${{ c: 'a' }}></lr-filter-bar>`);
    element.shadowRoot!.querySelector<HTMLElement>('#c')!.click();
    element.label = 'Rerendered';
    await element.updateComplete;
    expect(contexts.at(-1)!.value).to.equal(undefined);
    await waitUntil(() => !Object.prototype.hasOwnProperty.call(element.value, 'c'), 'the cleared value commits', { timeout: 2000 });
  });

  it('lets context.setValue supersede a pending debounced edit', async () => {
    let context: LyraFilterBarCustomControlContext | undefined;
    const filters = customFilter((value) => {
      context = value;
      return html`<button id="c" @click=${value.onChange}>c</button>`;
    }, () => 'draft');
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${filters}></lr-filter-bar>`);
    element.shadowRoot!.querySelector<HTMLElement>('#c')!.click();
    context!.setValue('direct');
    expect(element.value).to.deep.equal({ c: 'direct' });
    await settleDelay();
    expect(element.value).to.deep.equal({ c: 'direct' });
  });

  it('ignores a custom control change while the bar is disabled', async () => {
    const contexts: LyraFilterBarCustomControlContext[] = [];
    const filters = customFilter((context) => {
      contexts.push(context);
      return html`<button id="c" @click=${context.onChange}>c</button>`;
    }, () => 'draft');
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar disabled .filters=${filters}></lr-filter-bar>`);
    element.shadowRoot!.querySelector<HTMLElement>('#c')!.click();
    element.label = 'Rerendered';
    await element.updateComplete;
    expect(contexts.at(-1)!.value).to.equal('');
    await settleDelay();
    expect(element.value).to.deep.equal({});
  });

  it('schedules a debounced edit on the window of the document it was adopted into', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow!;
    const element = document.createElement('lr-filter-bar');
    element.filters = customFilter((context) => html`<button id="c" @click=${context.onChange}>c</button>`, () => 'x');
    frame.contentDocument!.body.append(element);
    await element.updateComplete;
    const original = view.setTimeout;
    let scheduled = 0;
    view.setTimeout = ((handler: TimerHandler, timeout?: number) => {
      scheduled += 1;
      return original.call(view, handler, timeout);
    }) as typeof view.setTimeout;
    try {
      element.shadowRoot!.querySelector<HTMLElement>('#c')!.click();
      expect(scheduled).to.equal(1);
    } finally {
      view.setTimeout = original;
      element.remove();
    }
  });

  it('omits custom definitions that cannot convert events and guards optional adapter hooks', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar></lr-filter-bar>`);
    const render = () => html`<span>Custom</span>`;
    element.filters = [
      { filterId: 'primitive', label: 'Primitive', type: 'custom', custom: { adapter: true, render } },
      { filterId: 'inert', label: 'Inert', type: 'custom', custom: { adapter: { clearValue: '' }, render } },
      { filterId: 'hooks', label: 'Hooks', type: 'custom', custom: {
        adapter: { valueFromEvent: () => 'x', clearValue: '', isEmpty: true, formatValue: 'nope' }, render,
      } },
    ] as unknown as LyraFilterBarFilterDefinition[];
    expect(element.filters.map((definition) => definition.filterId)).to.deep.equal(['hooks']);
    element.value = { hooks: 'x' };
    await element.updateComplete;
    expect(element.value).to.deep.equal({ hooks: 'x' });
    expect(element.shadowRoot!.querySelector('[part="chip"]')!.textContent).to.contain('x');
  });

  it('returns the same updateComplete promise while idle', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar .filters=${[{ filterId: 'q', label: 'Q', type: 'text' }]}></lr-filter-bar>`);
    expect(element.updateComplete === element.updateComplete).to.equal(true);
  });
});

describe('filter-bar focus edges', () => {
  it('keeps a required checkbox menu untouched while focus moves into its own items', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button id="outside">Outside</button><lr-filter-bar .filters=${[
      { filterId: 'team', label: 'Team', type: 'checkbox-menu', required: true, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
    ]}></lr-filter-bar></div>`);
    const element = wrapper.querySelector('lr-filter-bar') as LyraFilterBar;
    await element.updateComplete;
    const dropdown = element.shadowRoot!.querySelector<HTMLElement>('[data-filter-id="team"]')!;
    const trigger = dropdown.querySelector('lr-button') as HTMLElement & { updateComplete: Promise<unknown> };
    await trigger.updateComplete;
    await focusByKeyboard(trigger);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => element.shadowRoot!.activeElement?.localName === 'lr-dropdown-item', 'focus moved into the menu');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelectorAll('[part="filter-control-error"]').length).to.equal(0);
    await focusByKeyboard(wrapper.querySelector<HTMLElement>('#outside')!);
    await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="filter-control-error"]').length === 1, 'leaving the field reveals the error');
  });

  it('keeps focus in the bar after removing the last chip of a control-less filter', async () => {
    const element = await fixture<LyraFilterBar>(html`<lr-filter-bar label="Filters"
      .filters=${[{ filterId: 'day', label: 'Day', type: 'chip' }]} .value=${{ day: 'Monday' }}></lr-filter-bar>`);
    const chip = element.shadowRoot!.querySelector('[part="chip"]') as HTMLElement & { updateComplete: Promise<unknown> };
    await chip.updateComplete;
    const remove = chip.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    await waitUntil(() => element.shadowRoot!.querySelectorAll('[part="chip"]').length === 0, 'the chip is removed');
    await waitUntil(() => element.shadowRoot!.activeElement?.getAttribute('part') === 'base', 'focus stays in the filter group');
    expect(getComputedStyle(element.shadowRoot!.querySelector('[part="base"]')!).outlineStyle).to.equal('solid');
  });

  it('removes contained-control listeners from renderRoot on disconnect and reattaches on reconnect', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-filter-bar .filters=${[{ filterId: 'q', label: 'Search', type: 'text' }]}></lr-filter-bar>
    </div>`);
    const element = wrapper.querySelector<LyraFilterBar>('lr-filter-bar')!;
    await element.updateComplete;
    let reachedHost = 0;
    element.addEventListener('lr-change', () => { reachedHost += 1; });
    const inner = element.shadowRoot!.querySelector('[part="base"]')!;
    inner.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    expect(reachedHost, 'connected bar contains inner lr-change').to.equal(0);

    element.remove();
    inner.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    expect(reachedHost, 'detached bar no longer intercepts renderRoot events').to.equal(1);

    wrapper.append(element);
    await element.updateComplete;
    inner.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    expect(reachedHost, 'reconnected bar contains inner lr-change again').to.equal(1);
  });

  it('cancels stale reset-button chip focus recovery across disconnect', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <button id="outside">Outside</button>
      <lr-filter-bar label="Filters"
        .filters=${[{ filterId: 'day', label: 'Day', type: 'chip' }, { filterId: 'q', label: 'Search', type: 'text' }]}
        .value=${{ day: 'Monday' }}></lr-filter-bar>
    </div>`);
    const element = wrapper.querySelector<LyraFilterBar>('lr-filter-bar')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const chip = element.shadowRoot!.querySelector('[part="chip"]') as HTMLElement & { updateComplete: Promise<unknown> };
    await chip.updateComplete;
    const remove = chip.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    await focusByKeyboard(remove);
    remove.click();
    element.remove();
    await focusByKeyboard(outside);
    wrapper.append(element);
    await element.updateComplete;
    await Promise.resolve();
    expect(document.activeElement === outside, 'stale focus repair was cancelled on disconnect').to.equal(true);
  });

  it('renders checkbox-menu summary text across all activeFiltersDisplay modes', async () => {
    const filters: LyraFilterBarFilterDefinition[] = [{
      filterId: 'team',
      label: 'Team',
      type: 'checkbox-menu',
      options: [
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
      ],
    }];
    for (const mode of ['all', 'changed', 'hidden'] as const) {
      const element = await fixture<LyraFilterBar>(html`<lr-filter-bar
        active-filters-display=${mode}
        .filters=${filters}
        .value=${{ team: ['a'] }}></lr-filter-bar>`);
      await element.updateComplete;
      const trigger = element.shadowRoot!.querySelector<HTMLElement>('[data-filter-id="team"] lr-button')!;
      expect(trigger.textContent, `mode ${mode} keeps checkbox summary label`).to.include('Alpha');
    }
  });
});
