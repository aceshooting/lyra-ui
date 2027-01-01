import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { nothing } from 'lit';
import { accessibleName } from '../../../../test/accessible-name.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import type { LyraTransfer, LyraTransferManager } from '../../lr-transfer-manager.js';
import '../../lr-transfer-manager.js';

const file = (id: string, extra: Partial<LyraTransfer> = {}): LyraTransfer =>
  ({ id, name: `${id}.tif`, status: 'error', bytesDone: 0, bytesTotal: 1000, ...extra });
const row = (el: LyraTransferManager, id: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-id="${id}"]`)!;
const part = <T extends HTMLElement>(root: ParentNode, name: string): T | null => root.querySelector<T>(`[part="${name}"]`);
const count = (root: ParentNode, selector: string): number => root.querySelectorAll(selector).length;
const mount = (transfers: readonly LyraTransfer[], embedded = false): Promise<LyraTransferManager> =>
  fixture<LyraTransferManager>(html`<lr-transfer-manager ?embedded=${embedded} .transfers=${transfers}></lr-transfer-manager>`);
/** The focused place inside the manager, as text so a failure never carries a node. */
const focused = (el: LyraTransferManager): string => {
  const active = el.shadowRoot!.activeElement as HTMLElement | null;
  if (!active) return document.activeElement === document.body ? 'body' : `light:${document.activeElement?.id}`;
  const action = active.dataset['action'] ?? active.dataset['customAction'];
  const id = active.closest<HTMLElement>('[part="item"]')?.dataset['id'];
  return [active.getAttribute('part'), id, action].filter(Boolean).join(':');
};

describe('lr-transfer-manager rows', () => {
  it('renders none of the opt-in row content when the new fields are unset', async () => {
    const el = await mount([file('a', { actions: [{ id: 'open', label: 'Open', icon: '↗' }] })]);
    const item = row(el, 'a');
    expect(el.embedded).to.equal(false);
    expect(el.omittedCount).to.equal(0);
    expect(part(item, 'status')!.textContent).to.equal('Error');
    expect(part(item, 'status')!.hasAttribute('data-status-variant')).to.equal(false);
    expect([part(item, 'progress'), part(item, 'metrics'), part(el.shadowRoot!, 'header')].every(Boolean)).to.equal(true);
    expect([part(item, 'content'), part(el.shadowRoot!, 'limit')].some(Boolean)).to.equal(false);
    const custom = item.querySelector<HTMLButtonElement>('[data-custom-action]')!;
    expect(custom.textContent).to.equal('↗Open');
    expect(custom.hasAttribute('title')).to.equal(false);
    expect(count(item, '[aria-disabled="true"]')).to.equal(0);
  });

  it('shows slotted controls under their row, inside the surrounding form, at any height', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-transfer-manager embedded .transfers=${[file('a'), file('b')]}>
      <label slot="content-a" style="block-size: 90px">Album <input name="album" value="Summer"></label>
    </lr-transfer-manager></form>`);
    const el = form.querySelector('lr-transfer-manager')!;
    const content = form.querySelector('label')!;
    expect(new FormData(form).get('album')).to.equal('Summer');
    const [first, second] = [row(el, 'a'), row(el, 'b')].map(item => item.getBoundingClientRect());
    const box = content.getBoundingClientRect();
    expect(box.top).to.be.at.least(part(row(el, 'a'), 'item-actions')!.getBoundingClientRect().bottom - 1);
    expect(box.bottom).to.be.at.most(first!.bottom + 1);
    expect(first!.height).to.be.greaterThan(second!.height + 80);
    expect(second!.top).to.be.at.least(first!.bottom - 1);
    await expect(el).to.be.accessible();
  });

  it('renders row content from a callback, omits an empty result and lets the slot replace it', async () => {
    const el = await mount([file('a'), file('b')]);
    el.renderContent = transfer => transfer.id === 'a' ? html`<p>Pick an album for ${transfer.name}</p>` : nothing;
    await el.updateComplete;
    expect(part(row(el, 'a'), 'content')!.textContent).to.equal('Pick an album for a.tif');
    expect(part(row(el, 'b'), 'content') === null).to.equal(true);
    const own = document.createElement('p');
    own.slot = 'content-a';
    own.textContent = 'Own';
    el.append(own);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;
    expect(own.getClientRects().length).to.be.greaterThan(0);
    expect(part(row(el, 'a'), 'content')!.getClientRects().length).to.equal(0);
  });

  it('shows and announces an own status text with its tone, and announces a changed text once', async () => {
    const el = await mount([file('a', { status: 'active' })]);
    el.transfers = [file('a', { statusText: 'Wrong type', statusVariant: 'danger' })];
    await el.updateComplete;
    const status = part(row(el, 'a'), 'status')!;
    expect(status.textContent).to.equal('Wrong type');
    const plain = getComputedStyle(part(row(el, 'a'), 'name')!).color;
    expect(getComputedStyle(status).color).to.not.equal(plain);
    await waitUntil(() => sinkTexts('assertive').includes('a.tif: Wrong type'), 'the own text is announced');
    await expect(el).to.be.accessible();
    el.transfers = [file('a', { statusText: 'Too large', statusVariant: 'bogus' as never })];
    await el.updateComplete;
    await waitUntil(() => sinkTexts('assertive').includes('a.tif: Too large'), 'a changed text is announced');
    expect(status.hasAttribute('data-status-variant')).to.equal(false);
    const before = sinkTexts('assertive').length;
    el.transfers = [file('a', { statusText: 'Too large' })];
    await el.updateComplete;
    expect(sinkTexts('assertive').length).to.equal(before);
  });

  it('leaves out the bar and the bytes, and keeps the bytes in an indeterminate check', async () => {
    const el = await mount([
      file('bare', { showProgress: false, showMetrics: false }),
      file('check', { status: 'active', bytesDone: 1000, indeterminate: true, statusText: 'Checking' }),
    ]);
    expect(count(row(el, 'bare'), '[part="progress"], [part="metrics"]')).to.equal(0);
    const check = row(el, 'check');
    expect(part<HTMLProgressElement>(check, 'progress')!.position).to.equal(-1);
    expect(part(check, 'bytes')!.textContent).to.match(/1.* of \u20681/);
    expect(count(el.shadowRoot!, '[part="eta"], [part="rate"]')).to.equal(0);
    await expect(el).to.be.accessible();
  });

  it('renders a named vector icon and an icon-only action with the full name', async () => {
    const el = await mount([file('a', { actions: [
      { id: 'open', label: 'Open', iconName: 'check', iconOnly: true },
      { id: 'text', label: 'Show', iconOnly: true },
    ] })]);
    await el.updateComplete;
    const [icon, text] = [...row(el, 'a').querySelectorAll<HTMLButtonElement>('[data-custom-action]')];
    expect(icon!.textContent!.trim()).to.equal('');
    expect(accessibleName(icon!)).to.equal('Open: a.tif');
    expect(icon!.title).to.equal('Open: a.tif');
    await waitUntil(() => icon!.querySelector('lr-icon')?.shadowRoot?.querySelector('svg'), 'the vector icon renders');
    const box = icon!.getBoundingClientRect();
    const glyph = icon!.querySelector('lr-icon')!.getBoundingClientRect();
    expect(Math.abs(box.left + box.width / 2 - glyph.left - glyph.width / 2)).to.be.below(1.5);
    expect(text!.textContent).to.equal('Show');
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('keeps focus on a built-in action disabled while its request is pending and skips the row in bulk', async () => {
    const el = await mount([file('a'), file('b')]);
    const requests: (readonly string[])[] = [];
    el.addEventListener('lr-transfer-retry', event => requests.push(event.detail.ids));
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('[data-action="retry"]')!);
    await sendKeys({ press: 'Enter' });
    el.transfers = [file('a', { disabledActions: ['retry', 'pause'] }), file('b')];
    await el.updateComplete;
    const retry = row(el, 'a').querySelector<HTMLButtonElement>('[data-action="retry"]')!;
    expect(focused(el)).to.equal('action:a:retry');
    expect(retry.getAttribute('aria-disabled')).to.equal('true');
    expect(count(row(el, 'a'), '[data-action="pause"]')).to.equal(0);
    await sendKeys({ press: 'Enter' });
    const bulk = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="bulk-actions"] [data-action="retry"]')!;
    bulk.click();
    expect(requests).to.deep.equal([['a'], ['b']]);
    el.transfers = [file('a', { disabledActions: ['retry'] })];
    await el.updateComplete;
    expect(bulk.getAttribute('aria-disabled')).to.equal('true');
    bulk.click();
    expect(requests.length).to.equal(2);
    await expect(el).to.be.accessible();
  });

  it('paints a disabled built-in action and a toned status under forced colors', async function () {
    const el = await mount([file('a', { disabledActions: ['retry'], statusText: 'Wrong type', statusVariant: 'danger' })]);
    if (!(await enterForcedColors())) this.skip();
    try {
      const color = (selector: string): string => getComputedStyle(row(el, 'a').querySelector(selector)!).color;
      // The action's color change transitions, so the disabled color settles after the switch.
      await waitUntil(() => color('[data-action="retry"]') !== color('[part="name"]'), 'the disabled action reads as disabled');
      await waitUntil(() => color('[part="status"]') !== color('[part="name"]'), 'the tone keeps its own system color');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-transfer-manager focus after a row is removed', () => {
  const removable = (id: string): LyraTransfer => file(id, { allowedActions: ['remove'] });

  for (const embedded of [false, true]) {
    it(`continues on the next row, then the previous row, then a resting place (embedded ${embedded})`, async () => {
      const el = await mount(['a', 'b', 'c'].map(removable), embedded);
      await focusByKeyboard(row(el, 'b').querySelector<HTMLButtonElement>('button')!);
      el.transfers = [removable('a'), removable('c')];
      await el.updateComplete;
      expect(focused(el)).to.equal('item:c');
      el.transfers = [file('a', { allowedActions: [] })];
      await el.updateComplete;
      expect(focused(el)).to.equal('item:a');
      expect(getComputedStyle(row(el, 'a')).outlineStyle).to.equal('solid');
      el.transfers = [];
      await el.updateComplete;
      expect(focused(el)).to.equal(embedded ? 'base' : 'disclosure');
    });
  }

  for (const order of ['content first', 'row first', 'content a task earlier'] as const) {
    it(`moves from slotted content to the next row itself (${order})`, async () => {
      const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded .transfers=${[removable('a'), removable('b')]}>
        <button id="finish" type="button" slot="content-a">Finish</button>
      </lr-transfer-manager>`);
      const finish = el.querySelector('button')!;
      await focusByKeyboard(finish);
      if (order !== 'row first') finish.remove();
      if (order === 'content a task earlier') await aTimeout(0);
      el.transfers = [removable('b')];
      if (order === 'row first') { await el.updateComplete; finish.remove(); }
      await el.updateComplete;
      expect(focused(el)).to.equal('item:b');
      await sendKeys({ press: 'Tab' });
      expect(focused(el)).to.equal('action:b:clear');
      expect(row(el, 'b').hasAttribute('tabindex')).to.equal(false);
    });
  }

  it('prefers the element the application names and asks only for the removed row', async () => {
    const box = await fixture<HTMLElement>(html`<div><button id="next" type="button">Next step</button>
      <lr-transfer-manager .transfers=${['a', 'b', 'c'].map(removable)}></lr-transfer-manager></div>`);
    const el = box.querySelector('lr-transfer-manager')!;
    const asked: string[] = [];
    el.focusAfterRemoval = id => { asked.push(id); return id === 'b' ? box.querySelector<HTMLElement>('#next') : null; };
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('button')!);
    el.transfers = [removable('b'), removable('c')];
    await el.updateComplete;
    expect(focused(el)).to.equal('item:b');
    el.transfers = [removable('c')];
    await el.updateComplete;
    expect(focused(el)).to.equal('light:next');
    expect(asked).to.deep.equal(['a', 'b']);
  });

  it('returns to the named target when the parent hides the list as the final transfer leaves', async () => {
    const box = await fixture<HTMLElement>(html`<div><button>Choose files</button><section></section></div>`);
    const panel = box.querySelector('section')!;
    const el = document.createElement('lr-transfer-manager');
    el.embedded = true;
    el.transfers = [removable('a')];
    panel.attachShadow({ mode: 'open' }).append(el);
    await el.updateComplete;
    const picker = box.querySelector('button')!;
    el.focusAfterRemoval = () => picker;
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('button')!);
    panel.hidden = true;
    el.transfers = [];
    await el.updateComplete;
    expect(document.activeElement === picker).to.equal(true);
  });

  it('keeps focus when the application reorders a slot with its transfer but respects intentional blur', async () => {
    const el = await fixture<LyraTransferManager>(html`<lr-transfer-manager embedded .transfers=${[removable('b'), removable('c')]}>
      <div slot="content-b"><button>Preview</button></div><div slot="content-c">Details</div>
    </lr-transfer-manager>`);
    const button = el.querySelector('button')!;
    const preview = el.querySelector('div')!;
    await focusByKeyboard(button);
    el.transfers = [removable('a'), removable('b')];
    el.append(preview);
    await el.updateComplete;
    expect(document.activeElement === button).to.equal(true);
    el.prepend(preview);
    el.transfers = [removable('b'), removable('c')];
    await el.updateComplete;
    expect(document.activeElement === button).to.equal(true);
    el.transfers = [removable('a'), removable('b')];
    button.blur();
    await el.updateComplete;
    expect(document.activeElement === document.body).to.equal(true);
  });

  it('never moves focus onto cancel, remove or a custom action', async () => {
    const running = (id: string, allowedActions: LyraTransfer['allowedActions'], extra: Partial<LyraTransfer> = {}) =>
      file(id, { status: 'active', allowedActions, ...extra });
    const custom = [{ id: 'erase', label: 'Erase file' }];
    const el = await mount([running('a', ['pause', 'cancel']), running('b', ['cancel'], { actions: custom }), running('c', ['pause', 'cancel'])]);
    const requests: string[] = [];
    for (const type of ['lr-transfer-cancel', 'lr-transfer-clear', 'lr-transfer-action'] as const) el.addEventListener(type, () => requests.push(type));
    const button = (id: string, action: string) => row(el, id).querySelector<HTMLButtonElement>(`[data-action="${action}"], [data-custom-action="${action}"]`)!;

    // The focused action goes away, and only cancel is left in the row.
    await focusByKeyboard(button('a', 'pause'));
    el.transfers = [running('a', ['cancel']), running('b', ['cancel'], { actions: custom }), running('c', ['pause', 'cancel'])];
    await el.updateComplete;
    expect(focused(el)).to.equal('item:a');
    await sendKeys({ press: 'Enter' });
    // A safe action takes it instead.
    await focusByKeyboard(button('c', 'pause'));
    el.transfers = [running('a', ['cancel']), running('b', ['cancel'], { actions: custom }), file('c', { status: 'paused', allowedActions: ['cancel', 'resume'] })];
    await el.updateComplete;
    expect(focused(el)).to.equal('action:c:resume');
    // The row goes away while its cancel, or a custom action, has focus.
    await focusByKeyboard(button('a', 'cancel'));
    el.transfers = [running('b', ['cancel'], { actions: custom }), running('d', ['cancel'], { actions: custom })];
    await el.updateComplete;
    expect(focused(el)).to.equal('item:b');
    await focusByKeyboard(button('b', 'erase'));
    el.transfers = [running('d', ['cancel'], { actions: custom })];
    await el.updateComplete;
    expect(focused(el)).to.equal('item:d');
    await sendKeys({ press: 'Enter' });
    expect(requests).to.deep.equal([]);
  });

  it('continues with pause on the next row, and leaves no tab stop on a row whose button keeps focus', async () => {
    const el = await mount(['a', 'b'].map(id => file(id, { status: 'active' })));
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('[data-action="pause"]')!);
    el.transfers = [file('b', { status: 'active' })];
    await el.updateComplete;
    expect(focused(el)).to.equal('action:b:pause');
    await focusByKeyboard(row(el, 'b').querySelector<HTMLButtonElement>('[data-action="cancel"]')!);
    el.transfers = [file('b', { status: 'active', bytesDone: 10, allowedActions: ['cancel'] })];
    await el.updateComplete;
    expect(focused(el)).to.equal('action:b:cancel');
    expect(row(el, 'b').hasAttribute('tabindex')).to.equal(false);
  });

  it('does not move focus from a vanished queue action to cancel all', async () => {
    const el = await mount([file('a', { status: 'active' })]);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="bulk-actions"] [data-action="pause"]')!);
    el.transfers = [file('a', { status: 'active', allowedActions: ['cancel'] })];
    await el.updateComplete;
    expect(focused(el)).to.equal('disclosure');
  });

  it('moves focus from a rendered button that goes away or is disabled to its row, not to its neighbor', async () => {
    let content = html`<button id="save">Save</button><button id="erase">Erase</button>`;
    const el = await mount([file('a', { status: 'active' }), file('b', { status: 'active' })]);
    el.renderContent = transfer => transfer.id === 'b' ? content : nothing;
    await el.updateComplete;
    const save = () => row(el, 'b').querySelector<HTMLButtonElement>('#save')!;
    await focusByKeyboard(save());
    content = html`<button id="save" disabled>Save</button><button id="erase">Erase</button>`;
    el.requestUpdate();
    await el.updateComplete;
    expect(focused(el)).to.equal('item:b');
    content = html`<button id="save">Save</button><button id="erase">Erase</button>`;
    el.requestUpdate();
    await el.updateComplete;
    await focusByKeyboard(save());
    content = html`<button id="erase">Erase</button>`;
    el.requestUpdate();
    await el.updateComplete;
    expect(focused(el)).to.equal('item:b');
  });

  it('leaves focus alone when the person has moved on or left the row', async () => {
    const box = await fixture<HTMLElement>(html`<div><button id="outside" type="button">Outside</button>
      <lr-transfer-manager .transfers=${['a', 'b', 'c'].map(removable)}></lr-transfer-manager></div>`);
    const el = box.querySelector('lr-transfer-manager')!;
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('button')!);
    await focusByKeyboard(box.querySelector<HTMLButtonElement>('#outside')!);
    el.transfers = [removable('b'), removable('c')];
    await el.updateComplete;
    expect(focused(el)).to.equal('light:outside');
    const button = row(el, 'b').querySelector<HTMLButtonElement>('button')!;
    await focusByKeyboard(button);
    button.blur();
    await aTimeout(0);
    el.transfers = [removable('c')];
    await el.updateComplete;
    expect(focused(el)).to.equal('body');
  });

  it('keeps focus in an embedded row whose last action or own content goes away', async () => {
    const el = await mount([removable('a')], true);
    await focusByKeyboard(row(el, 'a').querySelector<HTMLButtonElement>('button')!);
    el.transfers = [file('a', { allowedActions: [] })];
    await el.updateComplete;
    expect(focused(el)).to.equal('item:a');
  });

  it('moves focus into revealed rows that have no action', async () => {
    const el = await mount(Array.from({ length: 101 }, (_, index) => file(`t${index}`, { allowedActions: [] })), true);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-more]')!);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(focused(el)).to.equal('item:t100');
  });
});

describe('lr-transfer-manager embedded and admission limit', () => {
  it('shows only the rows when embedded, also while collapsed, and stays named', async () => {
    const el = await mount([file('a')], true);
    const root = el.shadowRoot!;
    el.collapsed = true;
    await el.updateComplete;
    expect(count(root, '[part="header"], [part="summary"], [part="bulk-actions"], [part="empty"]')).to.equal(0);
    expect(count(root, '[part="item"]')).to.equal(1);
    expect(part(root, 'base')!.getAttribute('aria-label')).to.equal('Transfers');
    expect(getComputedStyle(part(root, 'base')!).borderTopWidth).to.equal('0px');
    await expect(el).to.be.accessible();
    el.transfers = [];
    await el.updateComplete;
    expect(part(root, 'base')!.getBoundingClientRect().height).to.equal(0);
    el.embedded = false;
    await el.updateComplete;
    expect(count(root, '[part="header"]')).to.equal(1);
  });

  it('counts, shows and announces transfers beyond the limit while mounting one page of rows', async () => {
    const limit = PUBLIC_COLLECTION_ENTRY_LIMIT;
    const many = Array.from({ length: limit + 1234 }, (_, index) => file(`t${index}`, { status: 'queued' }));
    const el = await mount(many.slice(0, limit));
    expect(el.omittedCount).to.equal(0);
    const before = sinkTexts('polite').length;
    el.transfers = many;
    expect(el.omittedCount).to.equal(1234);
    await el.updateComplete;
    const text = 'Showing the first 10,000 entries; not shown: 1,234.';
    const notice = (): string | null | undefined => part(el.shadowRoot!, 'limit')?.textContent;
    expect(notice()).to.equal(text);
    expect(count(el.shadowRoot!, '[part="item"]')).to.equal(100);
    await waitUntil(() => sinkTexts('polite').length > before && sinkTexts('polite').includes(text), 'the notice is announced');
    el.collapsed = true;
    el.strings = { envListLimit: '{omitted} fehlen' };
    await el.updateComplete;
    expect(notice()).to.equal('1,234 fehlen');
    const requested = oneEvent(el, 'lr-transfer-cancel');
    el.collapsed = false;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="cancel"]')!.click();
    expect((await requested).detail.ids.length).to.equal(limit);
    el.transfers = many.slice(0, 3);
    await el.updateComplete;
    expect([el.omittedCount, notice()]).to.deep.equal([0, undefined]);
  });

  it('omits unused slots and skips full-list scans during progress updates with focus in or outside a row', async () => {
    const batch = Array.from({ length: 101 }, (_, index) =>
      file(`row-${index}`, { status: 'active', bytesDone: 100, bytesTotal: 1000 }),
    );
    const el = await mount(batch);
    expect(count(el.shadowRoot!, 'slot')).to.equal(0);

    const cancelBtn = row(el, 'row-0').querySelector<HTMLButtonElement>('[data-action="cancel"]')!;
    await focusByKeyboard(cancelBtn);
    expect(focused(el)).to.equal('action:row-0:cancel');

    const list = el.shadowRoot!.querySelector('[part="list"]')!;
    const origQsa = list.querySelectorAll.bind(list);
    let itemScans = 0;
    list.querySelectorAll = (<K extends keyof HTMLElementTagNameMap>(selectors: K | string) => {
      const results = origQsa(selectors as string);
      if (results.length > 1 && results[0]?.getAttribute('part') === 'item') itemScans += 1;
      return results;
    }) as typeof list.querySelectorAll;
    try {
      for (let tick = 1; tick <= 5; tick += 1) {
        el.withPagination = tick > 2;
        el.transfers = batch.map((item, idx) => (idx === 0 ? { ...item, bytesDone: 100 + tick * 100 } : item));
        await el.updateComplete;
      }
      expect(el.shadowRoot!.querySelector('lr-pagination') !== null).to.equal(true);
      expect(itemScans, 'steady focused row avoids scanning all [part="item"] nodes').to.equal(0);
      expect(focused(el)).to.equal('action:row-0:cancel');
      await focusByKeyboard(part<HTMLButtonElement>(el.shadowRoot!, 'disclosure')!);
      el.transfers = batch;
      await el.updateComplete;
      expect(itemScans, 'focus on the disclosure also avoids scanning the list').to.equal(0);
    } finally {
      list.querySelectorAll = origQsa;
    }
  });

  it('shows row content whose slot name is set after it was added', async () => {
    const el = await mount([file('a'), file('b')]);
    const note = Object.assign(document.createElement('p'), { textContent: 'Note' });
    el.append(note);
    await el.updateComplete;
    note.slot = 'content-a';
    await waitUntil(() => note.assignedSlot !== null, 'shown in the first row');
    note.slot = 'content-b';
    await waitUntil(() => note.assignedSlot?.name === 'content-b', 'moved to the second row');
  });
});
