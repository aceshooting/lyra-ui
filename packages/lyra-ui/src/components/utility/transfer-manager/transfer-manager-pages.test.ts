import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { accessibleName } from '../../../../test/accessible-name.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPagination } from '../../lr-pagination.js';
import type { LyraTransfer, LyraTransferManager } from '../../lr-transfer-manager.js';
import '../../lr-transfer-manager.js';

const file = (id: string, extra: Partial<LyraTransfer> = {}): LyraTransfer =>
  ({ id, name: `${id}.tif`, status: 'queued', bytesDone: 0, bytesTotal: 1000, ...extra });
const files = (count: number): LyraTransfer[] => Array.from({ length: count }, (_, index) => file(`t${index}`));
const shown = (el: LyraTransferManager): string[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'), item => `${item.dataset['id']}@${item.getAttribute('aria-posinset')}`);
const pager = (el: LyraTransferManager): LyraPagination | null => el.shadowRoot!.querySelector<LyraPagination>('[part="pagination"]');
const part = (root: ParentNode, name: string): HTMLElement => root.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-transfer-manager pages', () => {
  it('shows one page at a time and reports the page the reader opens', async () => {
    const outer = await fixture<HTMLElement>(html`<div><lr-transfer-manager with-pagination page-size="3" .transfers=${files(8)}></lr-transfer-manager></div>`);
    const el = outer.querySelector('lr-transfer-manager')!;
    await el.updateComplete;
    const events: unknown[] = [];
    for (const type of ['lr-page-change', 'lr-before-page-change', 'lr-activate', 'focus', 'blur']) {
      outer.addEventListener(type, event => events.push([type, (event as CustomEvent).detail]));
    }
    expect(shown(el)).to.deep.equal(['t0@1', 't1@2', 't2@3']);
    expect(el.shadowRoot!.querySelector('[data-more]') === null).to.equal(true);
    await pager(el)!.updateComplete;
    await expect(el).to.be.accessible();
    await focusByKeyboard(Array.from(pager(el)!.shadowRoot!.querySelectorAll('button')).find(button => /next/i.test(accessibleName(button)))!);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.page).to.equal(2);
    expect(shown(el)).to.deep.equal(['t3@4', 't4@5', 't5@6']);
    expect(events).to.deep.equal([['lr-page-change', { page: 2, pageSize: 3, offset: 3 }]]);
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('keeps a page asked for while the queue loads, then stays inside the queue and keeps focus', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page="3" page-size="3"></lr-transfer-manager>`);
    expect([el.page, pager(el) === null]).to.deep.equal([3, true]);
    el.transfers = files(8);
    await el.updateComplete;
    expect(shown(el)).to.deep.equal(['t6@7', 't7@8']);
    el.transfers = files(5);
    await el.updateComplete;
    expect([el.page, shown(el)]).to.deep.equal([2, ['t3@4', 't4@5']]);

    await focusByKeyboard(pager(el)!.shadowRoot!.querySelector<HTMLElement>('button:not(:disabled)')!);
    el.transfers = files(2);
    await el.updateComplete;
    expect(pager(el) === null).to.equal(true);
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('t0');
    el.transfers = files(9);
    el.page = Number.NaN;
    await el.updateComplete;
    expect([el.page, shown(el).length]).to.deep.equal([1, 3]);
    el.collapsed = true;
    await el.updateComplete;
    expect(pager(el) === null).to.equal(true);
  });

  it('keeps focus in the component when a queue is emptied from the pager', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page-size="3" .transfers=${files(9)}></lr-transfer-manager>`);
    await pager(el)!.updateComplete;
    await focusByKeyboard(pager(el)!.shadowRoot!.querySelector<HTMLElement>('button:not(:disabled)')!);
    el.transfers = [];
    await el.updateComplete;
    expect(shown(el).length).to.equal(0);
    expect(document.activeElement === el).to.equal(true);
  });

  it('adds page-size rows with Show more when pages are off, 100 by default', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${files(250)}></lr-transfer-manager>`);
    const more = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-more]')!;
    expect([shown(el).length, pager(el) === null]).to.deep.equal([100, true]);
    el.pageSize = 20;
    await el.updateComplete;
    expect(shown(el).length).to.equal(20);
    more().click();
    await el.updateComplete;
    expect(shown(el).length).to.equal(40);
  });
});

describe('lr-transfer-manager row icons, directions and announcements', () => {
  it('puts a slotted icon before the name in both directions, at 320px, without taking space from other rows', async () => {
    for (const dir of ['ltr', 'rtl']) {
      const box = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size:320px">
        <lr-transfer-manager .transfers=${[file('a', { name: 'long-file-name-'.repeat(8) }), file('b')]}>
          <span slot="icon-a" style="inline-size:20px;block-size:20px"></span></lr-transfer-manager></div>`);
      const el = box.querySelector('lr-transfer-manager')!;
      const icon = el.querySelector('span')!.getBoundingClientRect();
      const [name, plain] = ['a', 'b'].map(id => part(el.shadowRoot!.querySelector(`[data-id="${id}"]`)!, 'name').getBoundingClientRect());
      expect(icon.width).to.equal(20);
      expect(dir === 'ltr' ? name!.left - icon.right : icon.left - name!.right).to.be.greaterThan(0);
      expect(Math.abs(dir === 'ltr' ? plain!.left - icon.left : plain!.right - icon.right)).to.be.below(1);
      expect(el.scrollWidth).to.be.at.most(320);
      await expect(el).to.be.accessible();
    }
  });

  /** Horizontal place of `text` inside the text node of `element`. */
  const placeOf = (element: HTMLElement, text: string): number => {
    const node = Array.from(element.childNodes).find(child => child.nodeType === Node.TEXT_NODE && (child as Text).data.includes(text)) as Text;
    const range = document.createRange();
    const start = node.data.indexOf(text);
    range.setStart(node, start);
    range.setEnd(node, start + text.length);
    return range.getBoundingClientRect().left;
  };

  it('keeps amounts, rate and time in reading order in a right-to-left page', async () => {
    const at = (bytesDone: number) => [file('a', { status: 'active', bytesDone, bytesTotal: 72_000_000 })];
    const box = await fixture<HTMLElement>(html`<div dir="rtl" lang="en"><lr-transfer-manager .transfers=${at(1_000_000)}></lr-transfer-manager></div>`);
    const el = box.querySelector('lr-transfer-manager')!;
    await waitUntil(async () => {
      el.transfers = at(18_000_000);
      await el.updateComplete;
      return part(el.shadowRoot!.querySelector('[data-id="a"]')!, 'rate') !== null;
    }, 'a rate is measured');
    const item = el.shadowRoot!.querySelector<HTMLElement>('[data-id="a"]')!;
    const bytes = part(item, 'bytes');
    expect(placeOf(bytes, '18')).to.be.below(placeOf(bytes, 'of'));
    expect(placeOf(bytes, 'of')).to.be.below(placeOf(bytes, '72'));
    const rate = part(item, 'rate');
    const number = /[\d.,]+/.exec(rate.textContent!)![0];
    expect(placeOf(rate, number)).to.be.below(placeOf(rate, 'B/s'));

    el.strings = { transferManagerBytes: '{done} מתוך {total}' };
    await el.updateComplete;
    expect(placeOf(bytes, '18')).to.be.greaterThan(placeOf(bytes, '72'));
    expect(placeOf(bytes, '18')).to.be.below(placeOf(bytes, 'MB'));
  });

  it('announces other changes only where the row asks for it, and nothing where it opts out', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      .transfers=${[file('loud', { announce: true }), file('plain'), file('mute', { announce: false })]}></lr-transfer-manager>`);
    const before = [sinkTexts('polite').length, sinkTexts('assertive').length];
    const heard = () => [...sinkTexts('polite').slice(before[0]), ...sinkTexts('assertive').slice(before[1])];
    const publish = async (status: LyraTransfer['status'], statusText?: string) => {
      const extra = { status, ...(statusText ? { statusText } : {}) };
      el.transfers = [file('loud', { ...extra, announce: true }), file('plain', extra), file('mute', { ...extra, announce: false }),
        file('new', { announce: true }), file('loaded', { status: 'done', announce: false })];
      await el.updateComplete;
    };
    await publish('paused');
    await waitUntil(() => heard().length === 1, 'the pause is announced');
    await publish('paused', 'Planned');
    await publish('paused', 'Planned');
    await waitUntil(() => heard().length === 2, 'the new text is announced once');
    await publish('error', 'Failed');
    await waitUntil(() => heard().length === 4, 'failures are announced except for the muted row');
    expect(heard()).to.deep.equal(['loud.tif: Paused', 'loud.tif: Planned', 'loud.tif: Failed', 'plain.tif: Failed']);
  });

  it('announces a finished row whose own status text goes away', async () => {
    const own = [file('done', { status: 'done', statusText: 'Awaiting confirmation' }), file('mute', { status: 'done', statusText: 'Checking', announce: false })];
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager .transfers=${own}></lr-transfer-manager>`);
    const before = sinkTexts('polite').length;
    for (let round = 0; round < 2; round += 1) {
      el.transfers = [file('done', { status: 'done' }), file('mute', { status: 'done', announce: false })];
      await el.updateComplete;
    }
    await waitUntil(() => sinkTexts('polite').length > before, 'the new words are announced');
    const heard = sinkTexts('polite').slice(before);
    expect(heard).to.have.length(1);
    expect(heard[0]).to.contain('done.tif').and.to.contain(part(el.shadowRoot!, 'status').textContent!.trim());
  });

  it('shows the built-in row actions as named icons and keeps text for the whole queue', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager actions-icon-only .transfers=${[
      file('a', { allowedActions: ['pause', 'resume', 'cancel', 'retry', 'remove'] })]}></lr-transfer-manager>`);
    const buttons = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="item-actions"] button'));
    expect(buttons.map(button => [button.textContent!.trim(), button.title, accessibleName(button)])).to.deep.equal(
      ['Pause', 'Resume', 'Cancel', 'Retry', 'Remove'].map(label => ['', `${label}: a.tif`, `${label}: a.tif`]));
    for (const button of buttons) {
      const [outer, glyph] = [button, button.querySelector('svg')!].map(node => node.getBoundingClientRect());
      expect(Math.abs(outer!.left + outer!.width / 2 - glyph!.left - glyph!.width / 2)).to.be.below(1.5);
      expect(outer!.height).to.be.at.least(24);
    }
    expect(part(el.shadowRoot!, 'bulk-actions').textContent).to.contain('Pause all');
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('isolates unknown-total byte counts once without double bidi isolation', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      .transfers=${[
        { id: 'zero', name: 'zero.bin', status: 'queued', bytesDone: 0 },
        { id: 'part', name: 'part.bin', status: 'active', bytesDone: 1024 },
      ]}></lr-transfer-manager>`);
    await el.updateComplete;
    const byteParts = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bytes"]'));
    expect(byteParts.length).to.equal(3);
    for (const node of byteParts) {
      const text = node.textContent ?? '';
      expect(text, `double FSI in ${JSON.stringify(text)}`).to.not.include('\u2068\u2068');
      expect(text, `double PDI in ${JSON.stringify(text)}`).to.not.include('\u2069\u2069');
      expect(text).to.match(/^\u2068[^\u2068\u2069]+\u2069$/);
    }
  });

  it('skips redundant lazy-child scans once pagination is defined and no row names icons', async () => {
    const warm = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      with-pagination page-size="2" .transfers=${files(3)}></lr-transfer-manager>`);
    await warm.updateComplete;
    expect(customElements.get('lr-pagination')).to.not.equal(undefined);

    const origQuerySelector = ShadowRoot.prototype.querySelector;
    let lazyScans = 0;
    let targetRoot: ShadowRoot | null = null;
    ShadowRoot.prototype.querySelector = function (this: ShadowRoot, selector: string) {
      if (this === targetRoot && selector.includes(':not(:defined)')) lazyScans += 1;
      return origQuerySelector.call(this, selector);
    };
    const host = document.createElement('lr-transfer-manager') as LyraTransferManager;
    host.withPagination = true;
    host.pageSize = 2;
    host.transfers = files(3);
    try {
      document.body.append(host);
      targetRoot = host.shadowRoot;
      await host.updateComplete;
      expect(lazyScans, 'mount with defined pager and no icons').to.equal(0);

      host.transfers = files(4);
      await host.updateComplete;
      expect(lazyScans, 'update with defined pager and no icons').to.equal(0);
    } finally {
      ShadowRoot.prototype.querySelector = origQuerySelector;
      host.remove();
    }

    const withIcon = await fixture<LyraTransferManager>(html`<lr-transfer-manager
      .transfers=${[file('ic', { actions: [{ id: 'open', label: 'Open', iconName: 'check' }] })]}></lr-transfer-manager>`);
    await withIcon.updateComplete;
    expect(customElements.get('lr-icon')).to.not.equal(undefined);
  });
});
