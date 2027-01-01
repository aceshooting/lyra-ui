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

  it('keeps Enter on the same transfer when an earlier row leaves or returns across a page boundary', async () => {
    const queue = ['A', 'B', 'C', 'D', 'E'].map(id => file(id, { status: 'active' }));
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded with-pagination
      page="2" page-size="2" .transfers=${queue}></lr-transfer-manager>`);
    const paused: string[] = [];
    const removed: string[] = [];
    const pages: number[] = [];
    el.addEventListener('lr-transfer-pause', event => paused.push(...event.detail.ids));
    el.addEventListener('lr-page-change', event => pages.push(event.detail.page));
    el.focusAfterRemoval = id => { removed.push(id); return null; };
    const pause = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="C"] [data-action="pause"]')!;
    await focusByKeyboard(pause);
    el.transfers = queue.slice(1);
    await el.updateComplete;
    await sendKeys({ press: 'Enter' });
    expect(paused).to.deep.equal(['C']);
    expect(el.shadowRoot!.activeElement === pause).to.equal(true);
    expect([el.page, pager(el)?.page, shown(el)]).to.deep.equal([1, 1, ['B@1', 'C@2']]);

    el.transfers = queue;
    await el.updateComplete;
    expect([el.page, pager(el)?.page, shown(el)]).to.deep.equal([2, 2, ['C@3', 'D@4']]);
    expect(el.shadowRoot!.activeElement === pause).to.equal(true);
    expect(removed).to.deep.equal([]);
    expect(pages).to.deep.equal([]);

    el.transfers = queue.filter(row => row.id !== 'C');
    await el.updateComplete;
    expect(removed).to.deep.equal(['C']);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-transfer-id')).to.equal('D');
  });

  it('follows a focused control in slotted row content when a new transfer pushes it to the next page', async () => {
    const queue = files(4);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page-size="2" .transfers=${queue}>
      <label slot="content-t1">Title <input></label></lr-transfer-manager>`);
    const input = el.querySelector('input')!;
    await focusByKeyboard(input);
    el.transfers = [file('new'), ...queue];
    await el.updateComplete;
    expect([el.page, shown(el)]).to.deep.equal([2, ['t1@3', 't2@4']]);
    expect(document.activeElement === input).to.equal(true);
    expect(input.getClientRects().length).to.be.greaterThan(0);
    input.remove();
    el.transfers = queue;
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement?.getAttribute('data-id')]).to.deep.equal([1, 't1']);
  });

  it('follows a page change when the application moves the same slotted editor with its transfer', async () => {
    const queue = files(4);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page-size="2" .transfers=${queue}>
      <label slot="content-t1">Title <input></label><span slot="content-t2">Details</span>
    </lr-transfer-manager>`);
    const editor = el.querySelector('input')!;
    const label = el.querySelector('label')!;
    await focusByKeyboard(editor);
    el.transfers = [queue[0]!, queue[2]!, queue[1]!, queue[3]!];
    el.append(label);
    await el.updateComplete;
    expect([el.page, document.activeElement === editor]).to.deep.equal([2, true]);
    el.prepend(label);
    el.transfers = queue;
    await el.updateComplete;
    expect([el.page, document.activeElement === editor]).to.deep.equal([1, true]);
  });

  it('follows the transfer containing a nested list in renderContent, even when its parts and IDs match', async () => {
    const queue = files(5);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page="2" page-size="2"
      .transfers=${queue} .renderContent=${() => html`<ul part="list"><li part="item" data-id="t3">
        <input aria-label="Title"></li></ul>`}></lr-transfer-manager>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[data-id="t2"] input')!;
    await focusByKeyboard(input);
    el.transfers = queue.slice(1);
    await el.updateComplete;
    expect(el.page).to.equal(1);
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
  });

  it('falls back to the same transfer when a moving editor becomes unavailable', async () => {
    const renderContent = (row: LyraTransfer) => html`<div aria-disabled=${String(row.status === 'paused')}>
      <input aria-label="Title"></div>`;
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page="2" page-size="2"
      .transfers=${files(5)} .renderContent=${renderContent}></lr-transfer-manager>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLInputElement>('[data-id="t2"] input')!);
    el.transfers = [file('t1'), file('t2', { status: 'paused' }), file('t3'), file('t4')];
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement?.getAttribute('data-id')]).to.deep.equal([1, 't2']);
  });

  it('remembers the row of a removed field inside a slotted shadow host', async () => {
    const queue = files(5);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page="2" page-size="2"
      .transfers=${queue}><span slot="content-t2"></span></lr-transfer-manager>`);
    const root = el.querySelector('span')!.attachShadow({ mode: 'open' });
    const field = document.createElement('input');
    root.append(field);
    await focusByKeyboard(field);
    field.remove();
    el.transfers = queue.slice(1);
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement?.getAttribute('data-id')]).to.deep.equal([1, 't2']);
  });

  it('never treats an action inside a slotted control as a built-in transfer action', async () => {
    const queue = files(5);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded with-pagination page="2" page-size="2"
      .transfers=${queue}><span slot="content-t2"></span></lr-transfer-manager>`);
    const root = el.querySelector('span')!.attachShadow({ mode: 'open' });
    const button = document.createElement('button');
    button.dataset['action'] = 'pause';
    button.textContent = 'Pause preview';
    root.append(button);
    await focusByKeyboard(button);
    el.transfers = queue.slice(1);
    await el.updateComplete;
    expect([el.page, root.activeElement === button]).to.deep.equal([1, true]);
    el.transfers = queue.filter(row => row.id !== 't2');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('t1');
  });

  it('never hands a built-in action to a matching button in rendered content', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded with-pagination page-size="2"
      .transfers=${files(3)} .renderContent=${() => html`<button data-action="pause">Pause preview</button>`}></lr-transfer-manager>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="t0"] [data-action="pause"]')!);
    el.transfers = [file('t1', { allowedActions: ['cancel'] }), file('t2')];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-id')).to.equal('t1');
  });

  it('repairs focus on the next transfer even when its preview repeats the entire list structure', async () => {
    const preview = (row: LyraTransfer) => html`<div part="panel"><ul part="list">
      <li part="item" data-id=${row.id}>Preview</li></ul></div>`;
    const queue = files(3);
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded with-pagination page-size="2"
      .transfers=${queue} .renderContent=${preview}></lr-transfer-manager>`);
    const pause = (id: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-transfer-id="${id}"][data-action="pause"]`)!;
    await focusByKeyboard(pause('t0'));
    el.transfers = queue.slice(1);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === pause('t1')).to.equal(true);
  });

  it('keeps a focused row on a page-size change and repairs its vanished action on that row', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page-size="3"
      .transfers=${files(5)}></lr-transfer-manager>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="t2"] [data-action="pause"]')!);
    el.pageSize = 2;
    await el.updateComplete;
    expect(el.page).to.equal(2);
    el.transfers = [file('t1'), file('t2', { allowedActions: ['cancel'] }), file('t3'), file('t4')];
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement?.getAttribute('data-id')]).to.deep.equal([1, 't2']);
    el.transfers = [file('t0'), ...el.transfers];
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement?.getAttribute('data-id')]).to.deep.equal([2, 't2']);
  });

  it('keeps a pending action focused but inactive when its transfer changes page', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager with-pagination page="2"
      page-size="2" .transfers=${files(5)}></lr-transfer-manager>`);
    const pause = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="t2"] [data-action="pause"]')!;
    const paused: string[] = [];
    el.addEventListener('lr-transfer-pause', event => paused.push(...event.detail.ids));
    await focusByKeyboard(pause);
    el.transfers = [file('t1'), file('t2', { disabledActions: ['pause'] }), file('t3'), file('t4')];
    await el.updateComplete;
    expect([el.page, el.shadowRoot!.activeElement === pause, pause.getAttribute('aria-disabled')]).to.deep.equal([1, true, 'true']);
    await sendKeys({ press: 'Enter' });
    expect(paused).to.deep.equal([]);
  });

  it('respects explicit page changes and leaves the page alone once focus is outside the list', async () => {
    const queue = files(7);
    const box = await fixture<HTMLElement>(html`<div><button>Outside</button>
      <lr-transfer-manager with-pagination page="2" page-size="2" .transfers=${queue}></lr-transfer-manager></div>`);
    const el = box.querySelector('lr-transfer-manager')!;
    const outside = box.querySelector('button')!;
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="t2"] [data-action="pause"]')!);
    el.transfers = queue.slice(1);
    el.page = 3;
    await el.updateComplete;
    expect(shown(el)).to.deep.equal(['t5@5', 't6@6']);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-id="t6"] [data-action="pause"]')!);
    await focusByKeyboard(outside);
    el.transfers = queue;
    await el.updateComplete;
    expect([el.page, document.activeElement === outside]).to.deep.equal([3, true]);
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
