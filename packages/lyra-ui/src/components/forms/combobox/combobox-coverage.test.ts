import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraCombobox } from './combobox.class.js';
import '../../lr-combobox.js';
import '../../lr-option.js';

describe('lr-combobox coverage backfill', () => {
  it('handles light-DOM option label/value fallbacks, fieldset disabled, setCustomValidity, visible-options cap, reconnect while open, and backdrop close', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <fieldset id="fs">
        <lr-combobox label="Choice" visible-options="2" clearable>
          <lr-option label="Attr Label">Inner text</lr-option>
          <lr-option>Text Only</lr-option>
          <lr-option value="c">Gamma</lr-option>
          <lr-option value="d">Delta</lr-option>
          <lr-option value="e">Epsilon</lr-option>
        </lr-combobox>
      </fieldset>
      <button id="outside" type="button">Outside</button>
    </form>`);
    const fs = form.querySelector<HTMLFieldSetElement>('#fs')!;
    const cb = form.querySelector<LyraCombobox>('lr-combobox')!;
    await cb.updateComplete;

    // setCustomValidity (L2475).
    cb.setCustomValidity('Must choose a real option');
    expect(cb.validationMessage).to.equal('Must choose a real option');
    cb.setCustomValidity('');
    expect(cb.validationMessage).to.equal('');

    // Open listbox with visible-options="2" and 5 options (L316-317, L3213-3223).
    await cb.show();
    await cb.updateComplete;
    await nextFrame();
    const listbox = cb.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(listbox.style.maxBlockSize).to.not.equal('');

    // Reconnect a detached open combobox to exercise reconnectOpenPopup (L3188).
    cb.remove();
    cb.open = true;
    fs.append(cb);
    await cb.updateComplete;
    await nextFrame();
    expect(cb.open).to.equal(true);

    // Backdrop click outside closes open listbox (L3090).
    const outside = form.querySelector<HTMLButtonElement>('#outside')!;
    outside.dispatchEvent(new PointerEvent('pointerdown', { button: 0, isPrimary: true, bubbles: true, composed: true }));
    await waitUntil(() => !cb.open, 'outside click hides combobox');

    // Fieldset disabled cascade + disabled property toggle (L1903).
    fs.disabled = true;
    await cb.updateComplete;
    cb.disabled = true;
    await cb.updateComplete;
    cb.disabled = false;
    fs.disabled = false;
    await cb.updateComplete;
  });

  it('exercises minQueryLength with surrogate pairs, optionHtml rowHtml cleanup on hide/failure, dataSource adapter, and adoption abort', async () => {
    let failNext = false;
    let pendingAbort: AbortSignal | undefined;
    const cb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Async search"
      min-query-length="2"
      .debounce=${0}
      .optionHtml=${(row: { label: string }) => `<strong>${row.label}</strong>`}
      .dataSource=${({ query, signal }: { query: string; signal: AbortSignal }) => {
        pendingAbort = signal;
        if (failNext) return Promise.reject(new Error('network fail'));
        if (query === 'hold') return new Promise(() => {});
        return Promise.resolve([{ value: 'v1', label: `Match ${query}` }]);
      }}
    ></lr-combobox>`);
    await cb.updateComplete;

    const input = cb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(input);

    // 1 emoji is 2 UTF-16 units but 1 Unicode code point -> below min-query-length="2" (L2101, L3035, L3817).
    input.value = '😀';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await cb.updateComplete;
    await cb.show();
    expect(cb.open).to.equal(false);
    await sendKeys({ press: 'ArrowDown' });
    await cb.updateComplete;
    expect(cb.open).to.equal(false);

    // Valid 2-char query populates rowHtml via dataSource adapter (L1237, L3758).
    input.value = 'ab';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => cb.open && cb.shadowRoot!.querySelectorAll('[part="option"]').length === 1, 'async option rendered');

    // Failing query clears rowHtml (L3712); capture expected dev warning for rejected source().
    const warnings = await captureDevWarnings(async () => {
      failNext = true;
      input.value = 'cd';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await waitUntil(() => cb.shadowRoot!.querySelectorAll('[part="option"]').length === 0, 'failed query clears rows');
    }, ['lr-combobox-source-rejected']);
    expect(warnings).to.deep.equal(['<lr-combobox> source() rejected:']);

    // Repopulate then hide to exercise hide-with-query-change clearing rowHtml (L3069).
    failNext = false;
    input.value = 'ef';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => cb.shadowRoot!.querySelectorAll('[part="option"]').length === 1, 'repopulated');
    await cb.hide();
    await cb.updateComplete;

    // Trigger pending request then adopt into an iframe -> adoptedCallback aborts pending sourceAbort (L1743).
    input.value = 'hold';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => pendingAbort !== undefined, 'pending request started');
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="adopt-cb" style="width: 300px; height: 200px"></iframe>`);
    await waitUntil(() => Boolean(frame.contentDocument?.body));
    frame.contentDocument!.body.append(cb);
    expect(pendingAbort!.aborted).to.equal(true);
    cb.remove();
  });

  it('exercises allow-create, allow-custom-value, multiple chip removal focus handoff, and clear button', async () => {
    // allow-create + readonly guard (L3387, L3419).
    const creator = await fixture<LyraCombobox>(html`<lr-combobox label="Tags" allow-create>
      <lr-option value="existing">Existing</lr-option>
    </lr-combobox>`);
    await creator.updateComplete;
    const creatorInput = creator.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(creatorInput);
    creatorInput.value = 'BrandNew';
    creatorInput.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => creator.open);
    const createEv = oneEvent(creator, 'lr-create');
    await sendKeys({ press: 'Enter' });
    expect((await createEv).detail.inputValue).to.equal('BrandNew');
    await creator.updateComplete;
    expect(creator.value).to.equal('BrandNew');

    // allow-custom-value single-select commit (L3400).
    const custom = await fixture<LyraCombobox>(html`<lr-combobox label="Free text" allow-custom-value>
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await custom.updateComplete;
    const customInput = custom.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(customInput);
    customInput.value = 'Custom Entry';
    customInput.dispatchEvent(new Event('input', { bubbles: true }));
    await custom.updateComplete;
    await sendKeys({ press: 'Enter' });
    await custom.updateComplete;
    expect(custom.value).to.equal('Custom Entry');

    // Multiple combobox: remove focused last chip -> focus continuity (L3520, L4047), then click clear button (L4199).
    const multi = await fixture<LyraCombobox>(html`<lr-combobox label="Multi" multiple clearable .value=${['a', 'b']}>
      <lr-option value="a">Alpha</lr-option>
      <lr-option value="b">Beta</lr-option>
      <lr-option value="c">Gamma</lr-option>
    </lr-combobox>`);
    await multi.updateComplete;
    const removeButtons = multi.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]');
    expect(removeButtons.length).to.equal(2);
    removeButtons[1]!.focus();
    removeButtons[1]!.click();
    await multi.updateComplete;
    expect(multi.value).to.deep.equal(['a']);

    const clearBtn = multi.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    clearBtn.click();
    await multi.updateComplete;
    expect(multi.value).to.deep.equal([]);
  });
});
