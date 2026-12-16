import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { ComboboxSource, LyraCombobox } from './combobox.class.js';
import '../../lr-combobox.js';

expectDevWarning('lr-combobox-source-rejected');

const rows = (el: LyraCombobox) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')];
const mount = () => fixture<LyraCombobox>(html`<lr-combobox label="Pick" source-delay="0"></lr-combobox>`);

describe('lr-combobox source boundaries', () => {
  it('uses the label of a data-source option element without a value', async () => {
    const el = await mount();
    el.dataSource = () => ['alpha', 'beta'].map((name) => {
      const option = document.createElement('div');
      option.setAttribute('label', name);
      if (name === 'beta') option.setAttribute('value', 'b');
      return option as unknown as HTMLOptionElement;
    });
    await el.show();
    await waitUntil(() => rows(el).length === 2);
    expect(rows(el).map(option => [option.dataset['value'], option.textContent!.trim()])).to.deep.equal([['', 'alpha'], ['b', 'beta']]);
  });

  it('renders a list adornment and drops one that is nested, unrenderable or too long', async () => {
    const el = await mount();
    const long = 'x'.repeat(3_000);
    const starts: unknown[] = [['A', 1], [['nested']], [{}], [long, long]];
    el.source = (() => starts.map((start, index) => ({ value: `v${index}`, label: `Row ${index}`, start }))) as unknown as ComboboxSource;
    await el.show();
    await waitUntil(() => rows(el).length > 0);
    const start = (value: string) => rows(el).find(option => option.dataset['value'] === value)?.querySelector('[part="option-start"]')?.textContent?.replace(/\s+/g, '');
    expect(start('v0')).to.equal('A1');
    expect(['v1', 'v2', 'v3'].map(start)).to.deep.equal([undefined, undefined, undefined]);
  });

  it('retires sanitized row markup when a typed query is abandoned and when a later request fails', async () => {
    const el = await mount();
    let fail = false;
    el.source = async () => {
      if (fail) throw new Error('offline');
      return [{ value: 'a', label: 'Alpha', html: '<b>Al</b>pha' }];
    };
    const rich = () => el.shadowRoot!.querySelectorAll('[part="option-html"]').length;
    await el.show();
    el.inputValue = 'al';
    el.refresh();
    await waitUntil(() => rich() === 1);
    await el.hide();
    expect(el.inputValue).to.equal('');
    await el.show();
    await waitUntil(() => rich() === 1);
    fail = true;
    const failed = oneEvent(el, 'lr-source-error');
    el.refresh();
    await failed;
    await el.updateComplete;
    expect([rich(), rows(el).length]).to.deep.equal([0, 0]);
  });

  it('does not call a source that was replaced while its previous request was aborted', async () => {
    const el = await mount();
    const calls: string[] = [];
    el.source = (_query, { signal }) => {
      calls.push('first');
      signal.addEventListener('abort', () => {
        el.source = async () => { calls.push('second'); return [{ value: 'b', label: 'Beta' }]; };
      }, { once: true });
      return new Promise(() => undefined);
    };
    await el.show();
    await waitUntil(() => calls.length === 1);
    el.refresh();
    await waitUntil(() => rows(el).length === 1);
    expect(calls).to.deep.equal(['first', 'second']);
    expect(rows(el)[0]!.dataset['value']).to.equal('b');
  });

  it('lets a press reach a text field in custom error content and keeps it off other listbox content', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" source-delay="0">
      <div slot="source-error"><input aria-label="Server"><span>Offline</span></div>
    </lr-combobox>`);
    el.source = async () => { throw new Error('offline'); };
    const failed = oneEvent(el, 'lr-source-error');
    await el.show();
    await failed;
    await el.updateComplete;
    const press = (selector: string) => {
      const event = new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true });
      el.querySelector(selector)!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([press('input'), press('span')]).to.deep.equal([false, true]);
  });

  it('opens above its field with placement="top"', async () => {
    const page = await fixture<HTMLElement>(html`<div style="padding-block-start: 300px"><lr-combobox label="Pick" placement="top"><lr-option value="a">Alpha</lr-option></lr-combobox></div>`);
    const el = page.querySelector<LyraCombobox>('lr-combobox')!;
    await el.show();
    const box = (part: string) => el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    await waitUntil(() => box('listbox').height > 0 && box('listbox').bottom <= box('combobox').top + 1);
  });
  it('returns focus to the field when the focused retry control starts a new request', async () => {
    const el = await mount();
    let calls = 0;
    el.source = async () => { calls += 1; throw new Error('offline'); };
    const input = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox-input"]')!;
    await focusByKeyboard(input);
    const retry = () => el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]');
    await waitUntil(() => el.open && retry() !== null && getComputedStyle(retry()!).visibility === 'visible', 'the retry control is shown');
    await sendKeys({ press: 'Tab' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('retry-button');
    const before = calls;
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => calls > before, 'the request is retried');
    await waitUntil(() => el.shadowRoot!.activeElement === input, 'focus returns to the field');
    expect(el.open).to.equal(true);
  });
});
