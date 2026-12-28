import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-source-picker.js';
import type { LyraSourcePicker, LyraSourceEntry } from '../../lr-source-picker.js';

const sources: LyraSourceEntry[] = [
  { id: 'doc1', label: 'one.pdf' },
  { id: 'doc2', label: 'two.pdf' },
  { id: 'doc3', label: 'three.pdf' },
];
const row = (el: LyraSourcePicker, id: string): HTMLElement =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="item"]')]
    .find((item) => item.textContent!.includes(sources.find((source) => source.id === id)!.label))!;
const selectAll = (el: LyraSourcePicker): HTMLElement & { checked: boolean; updateComplete: Promise<unknown> } =>
  el.shadowRoot!.querySelector('lr-checkbox[part="select-all-control"]')!;

describe('source-picker selection request', () => {
  for (const key of ['Enter', ' ']) {
    it(`ignores ${key === ' ' ? 'Space' : key} from a removed row and restores focus`, async () => {
      const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
      const removed = row(el, 'doc2');
      await focusByKeyboard(removed);
      const events: string[] = [];
      el.addEventListener('lr-selection-change-request', event => events.push(event.type));
      el.addEventListener('lr-selection-change', event => events.push(event.type));

      // Space also covers a pending move whose destination survives the refresh.
      if (key === ' ') removed.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      el.sources = sources.slice(0, 1);
      removed.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(events).to.deep.equal([]);
      expect(el.selectedSourceIds).to.deep.equal([]);
      expect(el.shadowRoot!.activeElement === row(el, 'doc1')).to.equal(true);
    });
  }

  for (const action of ['row', 'select-all']) {
    it(`drops a ${action} proposal when a request listener removes a proposed leaf`, async () => {
      const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
      const events: string[] = [];
      el.addEventListener('lr-selection-change-request', event => {
        events.push(event.type);
        el.sources = sources.slice(1);
      });
      el.addEventListener('lr-selection-change', event => events.push(event.type));

      (action === 'row' ? row(el, 'doc1') : selectAll(el)).click();
      await el.updateComplete;
      await selectAll(el).updateComplete;
      expect(events).to.deep.equal(['lr-selection-change-request']);
      expect(el.selectedSourceIds).to.deep.equal([]);
      expect(selectAll(el).checked).to.equal(false);
    });
  }

  it('lets a listener veto or resolve a row or select-all toggle before it commits', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
    const log: string[] = [];
    const requests: unknown[] = [];
    let mode: 'veto' | 'resolve' | 'allow' = 'veto';
    el.addEventListener('lr-selection-change-request', (event) => {
      requests.push({ ...event.detail });
      log.push(`request:${el.selectedSourceIds.join(',')}:${String(event.cancelable)}`);
      if (mode === 'veto') event.preventDefault();
      if (mode === 'resolve') el.selectedSourceIds = ['doc3'];
    });
    el.addEventListener('lr-selection-change', () => log.push('lr-selection-change'));

    row(el, 'doc1').click();
    await el.updateComplete;
    expect([...el.selectedSourceIds]).to.deep.equal([]);
    expect(row(el, 'doc1').getAttribute('aria-checked')).to.equal('false');
    expect(log).to.deep.equal(['request::true']);
    expect(requests).to.deep.equal([{ selectedSourceIds: ['doc1'], previousSelectedSourceIds: [] }]);

    log.length = 0;
    selectAll(el).click();
    await el.updateComplete;
    await selectAll(el).updateComplete;
    expect([...el.selectedSourceIds]).to.deep.equal([]);
    expect(selectAll(el).checked, 'a refused select-all leaves its checkbox unchecked').to.equal(false);
    expect(log).to.deep.equal(['request::true']);

    log.length = 0;
    mode = 'resolve';
    row(el, 'doc1').click();
    await el.updateComplete;
    expect([...el.selectedSourceIds], 'a listener write wins over the proposal').to.deep.equal(['doc3']);
    expect(log).to.deep.equal(['request::true']);

    log.length = 0;
    mode = 'allow';
    selectAll(el).click();
    await el.updateComplete;
    await selectAll(el).updateComplete;
    expect([...el.selectedSourceIds]).to.have.members(['doc1', 'doc2', 'doc3']);
    expect(selectAll(el).checked).to.equal(true);
    expect(log).to.deep.equal(['request:doc3:true', 'lr-selection-change']);
  });

  it('treats writing the received selection array back during a request as the resolution', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
    let held: readonly string[] = [];
    let changes = 0;
    el.addEventListener('lr-selection-change', (event) => {
      changes += 1;
      held = event.detail.selectedSourceIds;
      el.selectedSourceIds = held as string[];
    });
    row(el, 'doc1').click();
    await el.updateComplete;
    expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);

    el.addEventListener('lr-selection-change-request', () => { el.selectedSourceIds = held as string[]; });
    row(el, 'doc2').click();
    await el.updateComplete;
    expect([...el.selectedSourceIds], 'the repeated array wins over the proposal').to.deep.equal(['doc1']);
    expect(row(el, 'doc2').getAttribute('aria-checked')).to.equal('false');

    selectAll(el).click();
    await el.updateComplete;
    await selectAll(el).updateComplete;
    expect([...el.selectedSourceIds]).to.deep.equal(['doc1']);
    expect(selectAll(el).checked).to.equal(false);
    expect(changes).to.equal(1);
  });
});
