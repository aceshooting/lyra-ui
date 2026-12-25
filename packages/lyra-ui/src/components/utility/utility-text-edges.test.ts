import { expect, fixture, html } from '@open-wc/testing';
import '../../translations/tr/shared.js';
import '../../translations/tr/utility.js';
import '../lr-diff-view.js';
import '../lr-format-number.js';
import '../lr-known-date.js';
import '../lr-number-ticker.js';
import '../lr-transfer-manager.js';
import type { LyraDiffView } from '../lr-diff-view.js';
import type { LyraKnownDate } from '../lr-known-date.js';
import type { LyraTransferManager } from '../lr-transfer-manager.js';

describe('utility components with unusual text', () => {
  it('lr-diff-view finds accented text, ignoring case, in English and Turkish text', async () => {
    const diff = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'Éclair\nplain\nİstanbul'} .newText=${'Éclair\nplain\nother'}></lr-diff-view>`);
    for (const [locale, query] of [['en', 'éclair'], ['tr', 'istanbul'], ['tr', 'plain']] as const) {
      diff.locale = locale;
      await diff.updateComplete;
      await diff.search(query);
      expect(await diff.searchNext(), `${locale} ${query}`).to.equal(true);
    }
  });

  it('lr-known-date clears its fields for a value without parts', async () => {
    const date = await fixture<LyraKnownDate>(html`<lr-known-date label="Born" value="2020-02-03"></lr-known-date>`);
    for (const value of [null, undefined, {}]) {
      date.parts = { day: '3', month: '2', year: '2020' };
      date.parts = value as unknown as LyraKnownDate['parts'];
      await date.updateComplete;
      expect(date.parts).to.deep.equal({ day: '', month: '', year: '' });
    }
  });

  it('lr-transfer-manager sends no request for a custom action disabled in the task of the click', async () => {
    const row = (disabled: boolean): LyraTransferManager['transfers'][number] =>
      ({ id: 'a', name: 'File', bytesDone: 1, status: 'active', actions: [{ id: 'open', label: 'Open', disabled }] }) as LyraTransferManager['transfers'][number];
    const manager = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${[row(false)]}></lr-transfer-manager>`);
    await manager.updateComplete;
    let requests = 0;
    manager.addEventListener('lr-transfer-action', () => { requests += 1; });
    const buttons = [...manager.shadowRoot!.querySelectorAll<HTMLElement>('lr-button, button')].filter(button => button.textContent!.trim() === 'Open');
    expect(buttons.length).to.equal(1);
    buttons[0]!.click();
    manager.transfers = [row(true)];
    buttons[0]!.click();
    await manager.updateComplete;
    expect(requests).to.equal(1);
  });
});
