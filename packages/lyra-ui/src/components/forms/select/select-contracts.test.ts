import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { computeVirtualSelectWindow, parseRestoredMultipleState, computeVirtualScrollTopForEntry } from './select-catalog.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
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
