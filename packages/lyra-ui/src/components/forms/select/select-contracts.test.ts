import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { PositioningStrategyState } from '../../../internal/positioning-strategy.js';
import { computeVirtualSelectWindow, parseRestoredMultipleState, computeVirtualScrollTopForEntry } from './select-catalog.js';
import { SelectLifecycleController } from './select-lifecycle.js';
import { handleSelectTriggerKeyDown, measureVirtualListboxGeometry, revealSelectActiveOption } from './select-overlay.js';
import { SelectSelectionController } from './select-selection.js';
import { LyraSelect } from './select.class.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraOption } from '../../lr-option.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';

describe('lr-select accessibility, forced-colors, hostile inputs, styling, and virtualization', () => {
  it('falls back to placeholder or localized select when label is whitespace or bare with-label', async () => {
    const whitespace = await fixture<LyraSelect>(html`
      <lr-select label="   " placeholder="Choose one">
        <lr-option value="a">Alpha</lr-option>
      </lr-select>
    `);
    await whitespace.updateComplete;
    const triggerA = whitespace.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(triggerA.getAttribute('aria-label')).to.equal('Choose one');

    const bare = await fixture<LyraSelect>(html`
      <lr-select with-label>
        <lr-option value="a">Alpha</lr-option>
      </lr-select>
    `);
    await bare.updateComplete;
    const triggerB = bare.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(triggerB.getAttribute('aria-label')).to.equal('Select');
  });

  it('contains same-task trigger focus when an ancestor fieldset disables', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-select label="Item">
          <lr-option value="a">Alpha</lr-option>
        </lr-select>
      </fieldset>
    `);
    const el = fieldset.querySelector<LyraSelect>('lr-select')!;
    await el.updateComplete;
    let focusCount = 0;
    el.addEventListener('focus', () => { focusCount++; });

    fieldset.disabled = true;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.dispatchEvent(
      new FocusEvent('focus', { bubbles: true, composed: true }),
    );
    expect(focusCount).to.equal(0);
  });

  it('maintains distinct foreground and background contrast on active and selected options under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraSelect>(html`
        <lr-select label="Choice" value="a">
          <lr-option value="a">Alpha</lr-option>
          <lr-option value="b">Beta</lr-option>
        </lr-select>
      `);
      await el.updateComplete;
      await el.show();
      await el.updateComplete;
      await nextFrame();

      const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
      await el.updateComplete;

      const selectedOpt = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"]')!;
      const activeOpt = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]')!;
      expect(getComputedStyle(selectedOpt).color).to.not.equal(getComputedStyle(selectedOpt).backgroundColor);
      expect(getComputedStyle(activeOpt).color).to.not.equal(getComputedStyle(activeOpt).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });

  it('bounds sparse hostile selectedOptions arrays without hanging or throwing', async () => {
    const el = await fixture<LyraSelect>(html`
      <lr-select label="Choice" multiple>
        <lr-option value="a">Alpha</lr-option>
      </lr-select>
    `);
    await el.updateComplete;
    const option = el.querySelector<LyraOption>('lr-option')!;
    const sparse: LyraOption[] = [];
    sparse[1e7] = option;
    el.selectedOptions = sparse;
    await el.updateComplete;
    expect(el.selectedOptions.length).to.equal(0);
  });

  it('applies grid width parity and --lr-select-font-family to trigger and listbox', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="display: grid; grid-template-columns: 240px;">
        <lr-select label="Font" style="--lr-select-font-family: monospace;">
          <lr-option value="a">Alpha</lr-option>
        </lr-select>
      </div>
    `);
    const el = wrapper.querySelector<LyraSelect>('lr-select')!;
    await el.updateComplete;
    const formControl = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]')!;
    const control = el.shadowRoot!.querySelector<HTMLElement>('.control')!;
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    expect(Math.round(formControl.getBoundingClientRect().width)).to.equal(240);
    expect(Math.round(control.getBoundingClientRect().width)).to.equal(240);
    expect(getComputedStyle(control).minInlineSize).to.equal('0px');
    expect(getComputedStyle(trigger).fontFamily).to.include('monospace');
    expect(getComputedStyle(listbox).fontFamily).to.include('monospace');
  });

  const makeOptions = (count = 1500) =>
    Array.from({ length: count }, (_, index) => {
      const option = document.createElement('lr-option') as LyraOption;
      option.value = String(index);
      option.label = `Item ${index}`;
      return option;
    });

  it('preserves default maxRender cap and overflow notice beyond 1,000 rows when virtualize is unset', async () => {
    // Unset default preserves maxRender cap + overflow notice.
    const capped = await fixture<LyraSelect>(html`<lr-select label="Capped"></lr-select>`);
    capped.append(...makeOptions());
    await capped.updateComplete;
    await nextFrame();
    capped.open = true;
    await capped.updateComplete;
    await nextFrame();
    expect(capped.shadowRoot!.querySelector('[part="option-overflow"]') !== null).to.equal(true);
    expect(capped.shadowRoot!.querySelectorAll('[part="option"]').length).to.be.at.most(201);
    capped.open = false;
  });

  it('virtualizes catalogs beyond 1,000 rows when virtualize is enabled', async () => {
    // Opt-in virtualize exposes all 1,500 rows while mounting only a bounded viewport slice.
    const virtualized = await fixture<LyraSelect>(html`<lr-select label="Large" virtualize></lr-select>`);
    virtualized.append(...makeOptions());
    await virtualized.updateComplete;
    await nextFrame();
    await virtualized.show();
    await virtualized.updateComplete;
    await nextFrame();

    const listbox = virtualized.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const initialRows = virtualized.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]');
    expect(virtualized.shadowRoot!.querySelector('[part="option-overflow"]') === null).to.equal(true);
    expect(initialRows.length).to.be.greaterThan(0);
    expect(initialRows.length).to.be.lessThan(80);
    expect(initialRows[0]!.getAttribute('aria-setsize')).to.equal('1500');
    expect(initialRows[0]!.getAttribute('aria-posinset')).to.equal('1');

    // Keyboard End jumps beyond row 1,000 to the last option (1499), mounts it, and Enter selects it.
    const trigger = virtualized.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
    await virtualized.updateComplete;
    await nextFrame();

    const activeId = trigger.getAttribute('aria-activedescendant') ?? '';
    expect(activeId).to.not.equal('');
    const activeRow = virtualized.shadowRoot!.getElementById(activeId);
    expect(activeRow !== null).to.equal(true);
    expect(activeRow!.getAttribute('data-value')).to.equal('1499');
    expect(activeRow!.getAttribute('aria-posinset')).to.equal('1500');

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await virtualized.updateComplete;
    expect(virtualized.value).to.equal('1499');

    // Reopen and scroll to the middle (~row 1200) to verify scroll-driven windowing + click selection.
    await virtualized.show();
    await virtualized.updateComplete;
    await nextFrame();
    const rowHeight = Math.max(20, virtualized.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!.offsetHeight);
    listbox.scrollTop = 1200 * rowHeight;
    listbox.dispatchEvent(new Event('scroll'));
    await waitUntil(() =>
      virtualized.shadowRoot!.querySelector('[part="option"][data-value="1200"]') !== null,
    );
    const row1200 = virtualized.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-value="1200"]')!;
    row1200.click();
    await virtualized.updateComplete;
    expect(virtualized.value).to.equal('1200');
  });
});

describe('lr-select grouped virtual catalogs', () => {
  it('keeps the active group entry mounted while the viewport is scrolled away in either direction', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Grouped" virtualize></lr-select>`);
    el.append(...Array.from({ length: 1200 }, (_, index) => {
      const option = document.createElement('lr-option') as LyraOption;
      option.value = String(index);
      option.label = `Item ${index}`;
      option.group = index < 1190 ? `Group ${Math.floor(index / 100)}` : '';
      return option;
    }));
    await el.updateComplete;
    await el.show();
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    const groups = (): string[] =>
      [...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((node) => node.textContent!.trim());
    const press = async (key: string): Promise<void> => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
      await el.updateComplete;
      await nextFrame();
    };
    const scroll = async (top: number): Promise<void> => {
      listbox.scrollTop = top;
      listbox.dispatchEvent(new Event('scroll'));
      await nextFrame();
      await el.updateComplete;
    };
    const active = (): string =>
      el.shadowRoot!.getElementById(trigger.getAttribute('aria-activedescendant')!)!.textContent!.trim();
    expect(groups()).to.include('Group 0');
    await press('End');
    await scroll(0);
    expect(active()).to.include('Item 1199');
    await press('Home');
    await scroll(listbox.scrollHeight);
    expect(active()).to.include('Item 0');
  });
});

describe('select catalog helpers', () => {
  it('rejects missing restore state and scrolls an entry into view from either side', () => {
    expect(parseRestoredMultipleState(null)).to.deep.equal([]);
    expect(computeVirtualScrollTopForEntry(-1, 0, 100, 20)).to.equal(null);
    expect(computeVirtualScrollTopForEntry(2, 100, 100, 20)).to.equal(40);
    expect(computeVirtualScrollTopForEntry(20, 0, 100, 20)).to.equal(320);
    expect(computeVirtualScrollTopForEntry(1, 0, 100, 20)).to.equal(null);
    const unmeasured = computeVirtualSelectWindow(1000, 0, 0, 0);
    expect(unmeasured.end).to.be.greaterThan(0);
    expect(computeVirtualScrollTopForEntry(500, 0, 0, 0)).to.be.greaterThan(0);
  });
});

it('starts the virtual window at the top for an unreadable scroll offset', () => {
  expect(computeVirtualSelectWindow(100, Number.NaN, 200, 40)).to.deep.equal(computeVirtualSelectWindow(100, 0, 200, 40));
});

describe('lr-select lifecycle, validator, overlay, and selection edge contracts', () => {
  it('exposes the static validators catalog and defers focus until first render', async () => {
    const validators = LyraSelect.validators;
    expect(validators.length).to.equal(1);
    expect(validators[0]!.observedAttributes).to.deep.equal(['required', 'disabled', 'value', 'multiple']);

    const container = await fixture<HTMLDivElement>(html`<div></div>`);
    const select = document.createElement('lr-select') as LyraSelect;
    select.label = 'Deferred';
    select.required = true;
    const option = document.createElement('lr-option') as LyraOption;
    option.value = 'a';
    option.textContent = 'Alpha';
    select.append(option);
    container.append(select);
    select.focus();
    await select.updateComplete;
    expect(document.activeElement === select).to.equal(true);
    expect(select.shadowRoot!.activeElement === select.shadowRoot!.querySelector('[part="trigger"]')).to.equal(true);
    expect(validators[0]!.checkValidity(select).isValid).to.equal(false);
    select.value = 'a';
    expect(validators[0]!.checkValidity(select).isValid).to.equal(true);
  });

  it('ignores non-option nodes in selectedOptions writes', async () => {
    const el = await fixture<LyraSelect>(html`
      <lr-select label="Choice" multiple>
        <lr-option value="a">Alpha</lr-option>
        <lr-option value="b">Beta</lr-option>
      </lr-select>
    `);
    await el.updateComplete;
    const optB = el.querySelector<LyraOption>('lr-option[value="b"]')!;
    const decoy = document.createElement('div');
    el.selectedOptions = [decoy as unknown as LyraOption, optB];
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b']);
    expect(el.selectedOptions).to.deep.equal([optB]);
  });

  it('renders synthetic unknown rows and handles all-disabled catalogs in virtualized mode', async () => {
    const unknown = await fixture<LyraSelect>(html`
      <lr-select label="Virtual unknown" virtualize with-unknown-option value="ghost">
        <lr-option value="a">Alpha</lr-option>
        <lr-option value="b">Beta</lr-option>
      </lr-select>
    `);
    await unknown.updateComplete;
    await unknown.show();
    await unknown.updateComplete;
    expect(unknown.shadowRoot!.querySelector('[part="option"][data-value="ghost"][data-unknown-value]') !== null).to.equal(true);
    await unknown.hide();

    const allDisabled = await fixture<LyraSelect>(html`
      <lr-select label="Disabled virtual" virtualize>
        <lr-option value="a" disabled>Alpha</lr-option>
        <lr-option value="b" disabled>Beta</lr-option>
      </lr-select>
    `);
    await allDisabled.updateComplete;
    await allDisabled.show();
    await allDisabled.updateComplete;
    const trigger = allDisabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await allDisabled.updateComplete;
    expect(trigger.hasAttribute('aria-activedescendant')).to.equal(false);
  });

  it('force-closes when an ancestor fieldset disables during lr-show and tears down disconnected initial opens', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-select label="Guarded">
          <lr-option value="a">Alpha</lr-option>
        </lr-select>
      </fieldset>
    `);
    const select = fieldset.querySelector<LyraSelect>('lr-select')!;
    await select.updateComplete;
    select.addEventListener('lr-show', () => {
      fieldset.disabled = true;
    });
    select.open = true;
    await select.updateComplete;
    expect(select.open).to.equal(false);
    expect(select.hasAttribute('open')).to.equal(false);

    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const detached = document.createElement('lr-select') as LyraSelect;
    detached.label = 'Detached';
    host.append(detached);
    detached.remove();
    detached.open = true;
    await detached.updateComplete;
    expect(detached.isConnected).to.equal(false);
    expect(detached.shadowRoot!.querySelector('[part="listbox"]')?.hasAttribute('hidden')).to.equal(true);
  });

  it('preserves explicit defaultValue across option refreshes, restores initially selected options on reset, and ignores disconnected selected writes', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-select label="Explicit default" default-value="a">
          <lr-option value="a">Alpha</lr-option>
          <lr-option value="b">Beta</lr-option>
        </lr-select>
      </form>
    `);
    const withDefault = form.querySelector<LyraSelect>('lr-select')!;
    await withDefault.updateComplete;
    const optC = document.createElement('lr-option') as LyraOption;
    optC.value = 'c';
    optC.setAttribute('selected', '');
    optC.textContent = 'Gamma';
    withDefault.append(optC);
    await waitUntil(() => withDefault.querySelectorAll('lr-option').length === 3);
    await withDefault.updateComplete;
    expect(withDefault.defaultValue).to.equal('a');

    // Initial live .selected write without a `selected` attribute still restores on form.reset()
    // even after a later option refresh recomputes authored defaults.
    const resetHost = await fixture<HTMLFormElement>(html`<form></form>`);
    const initialSelect = document.createElement('lr-select') as LyraSelect;
    initialSelect.label = 'Initial live';
    const initA = document.createElement('lr-option') as LyraOption;
    initA.value = 'a';
    initA.textContent = 'Alpha';
    initA.selected = true;
    const initB = document.createElement('lr-option') as LyraOption;
    initB.value = 'b';
    initB.textContent = 'Beta';
    initialSelect.append(initA, initB);
    resetHost.append(initialSelect);
    await initialSelect.updateComplete;
    await nextFrame();
    expect(initialSelect.value).to.equal('a');
    initA.label = 'Alpha updated';
    await nextFrame();
    await initialSelect.updateComplete;
    initialSelect.value = 'b';
    await initialSelect.updateComplete;
    expect(initialSelect.value).to.equal('b');
    resetHost.reset();
    await initialSelect.updateComplete;
    expect(initialSelect.value).to.equal('a');

    // A live option.selected write queued after disconnect is discarded on flush.
    const optB = withDefault.querySelector<LyraOption>('lr-option[value="b"]')!;
    withDefault.value = 'a';
    await withDefault.updateComplete;
    withDefault.remove();
    optB.selected = true;
    await Promise.resolve();
    await Promise.resolve();
    expect(withDefault.value).to.equal('a');
  });

  it('refreshes adornments when lr-option-change originates from a descendant node and ignores re-entrant selection requests', async () => {
    const el = await fixture<LyraSelect>(html`
      <lr-select label="Composed" with-clear value="a">
        <lr-option value="a"><span slot="start" id="adorn">★</span>Alpha</lr-option>
        <lr-option value="b">Beta</lr-option>
      </lr-select>
    `);
    await el.updateComplete;
    await el.show();
    await el.updateComplete;

    const adorn = el.querySelector<HTMLElement>('#adorn')!;
    adorn.textContent = '✦';
    adorn.dispatchEvent(new CustomEvent('lr-option-change', { bubbles: true, composed: true }));
    await Promise.resolve();
    await el.updateComplete;
    const renderedStart = el.shadowRoot!.querySelector('[part="option"][data-value="a"] [part="option-start"]');
    expect(renderedStart?.textContent).to.equal('✦');

    let requestCount = 0;
    const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    el.addEventListener('lr-change-request', () => {
      requestCount += 1;
      clearButton.click();
    });
    const rowB = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-value="b"]')!;
    rowB.click();
    await el.updateComplete;
    expect(requestCount).to.equal(1);
    expect(el.value).to.equal('b');
  });

  it('handles defensive overlay, lifecycle, and selection controller edge states', async () => {
    expect(measureVirtualListboxGeometry(null, 280, 36)).to.deep.equal({ viewportHeight: 280, rowHeight: 36 });
    expect(
      revealSelectActiveOption({
        listbox: null,
        activeId: null,
        virtualize: false,
        activeOption: undefined,
        projection: undefined,
        viewportHeight: 280,
        rowHeight: 36,
      }),
    ).to.equal(null);

    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const optA = document.createElement('lr-option') as LyraOption;
    optA.value = 'a';
    optA.textContent = 'Alpha';
    const stale = document.createElement('lr-option') as LyraOption;
    stale.value = 'stale';
    stale.textContent = 'Stale';
    host.append(optA);

    let virtualTarget: { rawIndex: number; option: LyraOption | undefined } | undefined;
    handleSelectTriggerKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }), {
      open: true,
      multiple: false,
      virtualize: true,
      hasVisibleSelection: false,
      activeIndex: 0,
      activeOption: stale,
      owner: host,
      listboxOptions: [optA],
      onlyOption: undefined,
      getNavigable: () => [optA],
      canEscapeClose: true,
      acceptsTypeAhead: () => false,
      selectOption: () => {},
      show: () => {},
      hide: () => {},
      setActiveIndex: () => {},
      setVirtualActive: (rawIndex, option) => { virtualTarget = { rawIndex, option }; },
      removeLastSelection: () => {},
      typeAhead: () => {},
    });
    expect(virtualTarget).to.deep.equal({ rawIndex: 0, option: optA });

    // Exercise SelectLifecycleController when trigger/listbox are absent and scroll lacks currentTarget.
    const emptyHostEl = document.createElement('div');
    const shadow = emptyHostEl.attachShadow({ mode: 'open' });
    const emptyShadowHost = Object.assign(emptyHostEl, {
      renderRoot: shadow,
      disabled: false,
      effectiveDisabled: false,
      placement: 'bottom' as const,
      topLayer: false,
      sync: undefined,
      multiple: false,
      virtualize: true,
      hasUpdated: true,
      updateComplete: Promise.resolve(true),
      open: true,
      requestUpdate: () => {},
      emit: (name: string, detail?: unknown, init?: { cancelable?: boolean }) => {
        const event = new CustomEvent(name, { detail, cancelable: Boolean(init?.cancelable) });
        emptyHostEl.dispatchEvent(event);
        return event;
      },
    });
    host.append(emptyShadowHost);

    const selHost = Object.assign(emptyShadowHost, {
      name: 'test',
      required: false,
      loading: false,
      maxRender: 200,
      withUnknownOption: true,
      autoCommitSingleOption: false,
      strings: undefined,
      hide: () => Promise.resolve(),
    });
    let selOptions: LyraOption[] = [];
    let selObserved = true;
    let selActive = -1;
    const internalsStub = {
      setFormValue: () => {},
      validity: { valid: true },
    } as unknown as ElementInternals;
    const sel = new SelectSelectionController(selHost, {
      internals: internalsStub,
      triggerElement: () => undefined,
      effectiveLocale: () => 'en',
      options: () => selOptions,
      setOptions: (next) => { selOptions = next; },
      optionsObserved: () => selObserved,
      setOptionsObserved: (next) => { selObserved = next; },
      setInteracted: () => {},
      updateValidity: () => {},
      activeIndex: () => selActive,
      setActiveIndex: (next) => { selActive = next; },
      setSelection: (next, preferred) => sel.setSelection(next, preferred),
      localize: () => 'Loading',
      emitEvent: (name, detail, init) => {
        const event = new CustomEvent(name, { detail, cancelable: Boolean(init?.cancelable) });
        emptyShadowHost.dispatchEvent(event);
        return event;
      },
    });
    const strategy = new PositioningStrategyState(
      emptyShadowHost as unknown as ConstructorParameters<typeof PositioningStrategyState>[0],
      'absolute',
    );
    let rawOpen = true;
    let virtualScrollTop = 0;
    const life = new SelectLifecycleController(emptyShadowHost, {
      internals: internalsStub,
      strategy,
      effectiveDirection: () => 'ltr',
      triggerElement: () => undefined,
      touched: () => false,
      optionsObserved: () => true,
      rawOpen: () => rawOpen,
      setRawOpen: (next) => { rawOpen = next; },
      setListboxHidden: () => {},
      setListboxRendered: () => {},
      listboxPositioned: () => false,
      setListboxPositioned: () => {},
      virtualScrollTop: () => virtualScrollTop,
      setVirtualScrollTop: (next) => { virtualScrollTop = next; },
      cleanup: () => undefined,
      setCleanup: () => {},
      settleTransition: () => Promise.resolve(),
      seedFirstRenderState: () => {},
    }, sel);
    life.syncExternalDescription();
    life.positionListbox();
    life.onListboxScroll(new Event('scroll'));
    life.activateListboxOverlay();
    const focusButton = document.createElement('button');
    shadow.append(focusButton);
    focusButton.focus();
    life.teardownListboxOverlay(true);
    expect(rawOpen).to.equal(true);

    // If live disablement takes effect during lr-show before open is cleared, willUpdate force-closes.
    emptyShadowHost.addEventListener('lr-show', () => {
      emptyShadowHost.effectiveDisabled = true;
    }, { once: true });
    life.willUpdate(new Map([['open', false]]));
    expect(rawOpen).to.equal(false);
    emptyShadowHost.effectiveDisabled = false;

    // Exercise SelectSelectionController commit when shadow root has no default slot,
    // and toggling a cached unknown option in multiple mode when absent from `selected`.
    selHost.multiple = true;
    sel.selected = ['x'];
    expect(sel.removeValueAt(0)).to.equal(true);
    expect(sel.selected).to.deep.equal([]);
    const ghostOpt = document.createElement('lr-option') as LyraOption;
    ghostOpt.value = 'ghost';
    host.append(ghostOpt);
    sel.unknownOptionCache.set('ghost', ghostOpt);
    sel.selectOption(ghostOpt);
    expect(sel.selected).to.deep.equal(['ghost']);
  });
});
