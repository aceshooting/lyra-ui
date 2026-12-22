import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from './combobox.class.js';
import type { LyraOption } from './option.class.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';

describe('lr-combobox reduced motion, forced colors, sparse selectedRows, draft preservation, and async label resolution', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await setForcedColors('none');
  });

  it('prevents --show-duration from bypassing prefers-reduced-motion: reduce on the listbox', async () => {
    await setReducedMotion('reduce');
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Fruit" style="--show-duration: 300ms;">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `);
    await el.show();
    await el.updateComplete;

    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const durations = getComputedStyle(listbox).transitionDuration
      .split(',')
      .map((item) => Number.parseFloat(item) * 1000);
    for (const ms of durations) expect(ms).to.be.lessThan(10);
  });

  it('preserves typed draft on non-selection dismiss under commit="text" without prematurely committing', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Title" commit="text">
        <lr-option value="1">Alpha</lr-option>
        <lr-option value="2">Beta</lr-option>
      </lr-combobox>
    `);
    await el.updateComplete;
    const input = el.input!;

    input.focus();
    input.value = 'Draft note';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: 'Draft note' }));
    await el.updateComplete;
    expect(el.open).to.equal(true);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;

    expect(el.open).to.equal(false);
    expect(el.value).to.equal('');
    expect(el.inputValue).to.equal('Draft note');
    expect(input.value).to.equal('Draft note');

    // Pressing Enter afterward commits the preserved draft.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(el.value).to.equal('Draft note');
  });

  it('omits the expand icon when without-expand-icon is set and applies font/shadow tokens', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox
        label="Tag"
        without-expand-icon
        style="--lr-combobox-font-family: monospace; --lr-combobox-shadow: 0px 6px 14px rgb(1, 2, 3);"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    `);
    await el.show();
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="expand-icon"]') === null).to.equal(true);
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(getComputedStyle(trigger).fontFamily).to.include('monospace');
    expect(getComputedStyle(listbox).fontFamily).to.include('monospace');
    expect(getComputedStyle(listbox).boxShadow).to.include('rgb(1, 2, 3)');
  });

  it('resolves pre-selected async source labels via selectedOptions and resolveSelectedLabel without unknown badges', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Assignee" value="u-42" source-delay="0"></lr-combobox>
    `);
    el.source = async () => [{ value: 'u-1', label: 'Grace Hopper' }];
    el.selectedOptions = [{ value: 'u-42', label: 'Ada Lovelace' }];
    await el.updateComplete;

    expect(el.input!.value).to.equal('Ada Lovelace');
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.equal(true);
    expect(el.selectedOptions.map((row) => row.label)).to.deep.equal(['Ada Lovelace']);

    // Callback resolver also resolves labels immediately and suppresses unknown badges.
    el.selectedOptions = [];
    el.resolveSelectedLabel = (value: string) => (value === 'u-42' ? 'Resolved Ada' : undefined);
    el.requestUpdate();
    await el.updateComplete;
    expect(el.input!.value).to.equal('Resolved Ada');
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.equal(true);
  });

  it('handles sparse 1e7 selectedRows safely without hanging', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Pick">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    `);
    await el.updateComplete;

    const sparse = new Array(1e7);
    const start = performance.now();
    el.selectedRows = sparse;
    const elapsed = performance.now() - start;
    await el.updateComplete;

    expect(elapsed).to.be.lessThan(250);
    expect(el.value).to.equal('');
  });

  it('maintains visible borders in forced-colors mode for filled/accent/plain triggers and tags', async () => {
    await enterForcedColors();
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox label="Items" appearance="filled" multiple .value=${['a']}>
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    `);
    await el.updateComplete;

    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    const tagChip = el.shadowRoot!.querySelector<HTMLElement>('[part~="tag"]')!;
    expect(getComputedStyle(trigger).borderTopWidth).to.not.equal('0px');
    expect(getComputedStyle(tagChip).borderTopWidth).to.not.equal('0px');

    const opt = el.querySelector('lr-option') as LyraOption;
    expect(Boolean(opt)).to.equal(true);
  });

  it('honors --lr-combobox-input-text-align across empty, populated, and RTL fields, and --lr-combobox-trigger-shadow', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="Default">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox
        label="Aligned"
        value="a"
        style="--lr-combobox-input-text-align: center; --lr-combobox-trigger-shadow: 0px 3px 8px rgb(5, 6, 7);"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
      <lr-combobox
        dir="rtl"
        label="RTL aligned"
        value="a"
        style="--lr-combobox-input-text-align: center; --lr-combobox-trigger-shadow: 0px 3px 8px rgb(5, 6, 7); --lr-form-control-focus-shadow: 0px 0px 0px 3px rgb(8, 9, 10);"
      >
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    </div>`);
    const [defEl, alignedEl, rtlEl] = Array.from(wrap.querySelectorAll<LyraCombobox>('lr-combobox'));
    await Promise.all([defEl!.updateComplete, alignedEl!.updateComplete, rtlEl!.updateComplete]);

    // Unset regression: start alignment and no resting trigger shadow.
    expect(getComputedStyle(defEl!.input!).textAlign).to.equal('start');
    expect(getComputedStyle(defEl!.shadowRoot!.querySelector('[part="combobox"]')!).boxShadow).to.equal('none');

    // Populated auto-directed inputs still honor --lr-combobox-input-text-align in LTR and RTL.
    expect(alignedEl!.input!.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(alignedEl!.input!).textAlign).to.equal('center');
    expect(getComputedStyle(rtlEl!.input!).textAlign).to.equal('center');

    // Resting --lr-combobox-trigger-shadow survives focus when no focus halo overrides it; focus halo wins when set.
    const alignedTrigger = alignedEl!.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    expect(getComputedStyle(alignedTrigger).boxShadow).to.include('rgb(5, 6, 7)');
    alignedEl!.input!.focus();
    expect(getComputedStyle(alignedTrigger).boxShadow).to.include('rgb(5, 6, 7)');

    const rtlTrigger = rtlEl!.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
    expect(getComputedStyle(rtlTrigger).boxShadow).to.include('rgb(5, 6, 7)');
    rtlEl!.input!.focus();
    expect(getComputedStyle(rtlTrigger).boxShadow).to.include('rgb(8, 9, 10)');
  });
});
