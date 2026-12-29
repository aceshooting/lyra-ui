import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-export-button.js';
import type { LyraExportButton } from '../../lr-export-button.js';

const trigger = (el: LyraExportButton): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;

const describedIds = (control: HTMLElement): string[] => {
  const elements = (control as HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }).ariaDescribedByElements;
  return elements !== undefined
    ? [...(elements ?? [])].map((node) => node.id)
    : (control.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(Boolean);
};

describe('lr-export-button focus and lifecycle', () => {
  it('lets Tab leave an open menu instead of stepping through its entries', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-export-button .formats=${['csv', 'json']}></lr-export-button><input id="after" aria-label="After">
    </div>`);
    const el = wrapper.querySelector<LyraExportButton>('lr-export-button')!;
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'menu-item', 'menu entry focused');
    const items = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')];
    expect(items.map((item) => item.tabIndex)).to.deep.equal([-1, -1]);
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => !el.open, 'Tab closes the menu');
    // Native Tab leaves the menu instead of stepping through its entries. Chromium and Firefox
    // continue to the next page control; WebKit returns from the top-layer menu to its trigger.
    expect(el.shadowRoot!.activeElement?.getAttribute('part') ?? '').to.not.equal('menu-item');
  });

  it('keeps the focus in a menu whose closing after a choice is refused', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', { formatId: 'pdf', label: 'PDF' }]}></lr-export-button>`);
    const focused = (): string | undefined => el.shadowRoot!.activeElement?.textContent?.trim();
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => focused() === 'PDF', 'last menu entry focused');
    el.addEventListener('lr-hide', (event) => { event.preventDefault(); }, { once: true });
    for (const open of [true, false]) {
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      expect(el.open).to.equal(open);
      expect(focused()).to.equal(open ? 'PDF' : trigger(el).textContent!.trim());
    }
  });

  it('starts at the first entry after an opening at the last one was refused', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    el.addEventListener('lr-show', (event) => { event.preventDefault(); }, { once: true });
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.open = true;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'menu-item', 'menu entry focused');
    expect(el.shadowRoot!.activeElement!.textContent!.trim()).to.equal('CSV');
  });

  it('closes on disconnect without offering a lifecycle veto', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button open .formats=${['csv', 'json']}></lr-export-button>`);
    await el.updateComplete;
    expect(el.open).to.equal(true);
    let hides = 0;
    el.addEventListener('lr-hide', (event) => { hides += 1; event.preventDefault(); });
    el.remove();
    await waitUntil(() => !el.open, 'a detached menu closes');
    expect(hides).to.equal(0);
  });

  it('re-projects the host description onto the trigger after reconnecting', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <span id="export-hint">Exports the visible rows</span>
      <lr-export-button aria-describedby="export-hint"></lr-export-button>
    </div>`);
    const el = wrapper.querySelector<LyraExportButton>('lr-export-button')!;
    await waitUntil(() => describedIds(trigger(el)).includes('export-hint'), 'description projected');
    el.remove();
    expect(describedIds(trigger(el)).includes('export-hint')).to.equal(false);
    wrapper.append(el);
    await el.updateComplete;
    await waitUntil(() => describedIds(trigger(el)).includes('export-hint'), 'description projected again after reconnect');
  });

  it('downloads under the declared base name once the filename attribute or value is cleared', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button filename="report" .rows=${[{ id: 'a' }]}></lr-export-button>`);
    const names: string[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click');
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      value(this: HTMLAnchorElement) { names.push(this.download); },
    });
    try {
      el.removeAttribute('filename');
      await el.updateComplete;
      expect(el.filename).to.equal('export');
      el.click();
      (el as unknown as { filename: unknown }).filename = null;
      await el.updateComplete;
      el.click();
    } finally {
      if (descriptor) Object.defineProperty(HTMLAnchorElement.prototype, 'click', descriptor);
      else Reflect.deleteProperty(HTMLAnchorElement.prototype, 'click');
    }
    expect(names).to.deep.equal(['export.csv', 'export.csv']);
  });

  it('parks focus while an emptied format list disables the trigger and restores it after', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    await focusByKeyboard(trigger(el));
    el.formats = [];
    await el.updateComplete;
    expect(document.activeElement === el).to.equal(true);
    el.formats = ['csv'];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === trigger(el), 'focus returns to the re-enabled trigger');
  });

  it('returns parked focus to the trigger on a host with an author tabindex', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button tabindex="0"></lr-export-button>`);
    await focusByKeyboard(trigger(el));
    el.loading = true;
    await el.updateComplete;
    expect(document.activeElement === el).to.equal(true);
    el.loading = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
    expect(el.getAttribute('tabindex')).to.equal('0');
  });

  it('keeps the localized trigger name in the menu label under an explicit empty aria-label', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button aria-label="" .formats=${['csv', 'json']}></lr-export-button>`);
    expect(el.shadowRoot!.querySelector('[part="menu"]')!.getAttribute('aria-label')).to.equal('Export format');
  });

  it('ignores re-assignment of its own collection snapshots', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button
      .rows=${[{ id: 'a' }]} .columns=${[{ key: 'id', label: 'ID' }]} .formats=${['csv', 'json']}></lr-export-button>`);
    const { rows, columns, formats } = el;
    el.rows = rows;
    el.columns = columns;
    el.formats = formats;
    expect([el.rows === rows, el.columns === columns, el.formats === formats]).to.deep.equal([true, true, true]);
  });

  it('snapshots new rows and columns without scheduling redundant renders', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button filename="report"></lr-export-button>`);
    el.rows = [{ id: '1', label: 'Alpha' }];
    el.columns = [{ key: 'id', label: 'ID' }];
    expect(el.isUpdatePending).to.equal(false);
    expect(el.rows).to.deep.equal([{ id: '1', label: 'Alpha' }]);
    expect(el.columns).to.deep.equal([{ key: 'id', label: 'ID' }]);
  });

  it('gives a failed trigger visible hover feedback', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button
      .formats=${['json']} .getRows=${() => { throw new Error('Rows unavailable'); }}></lr-export-button>`);
    el.click();
    await el.updateComplete;
    const control = trigger(el);
    expect(control.getAttribute('part')).to.equal('trigger trigger-error');
    const resting = getComputedStyle(control).borderTopColor;
    try {
      await hoverUntilMatched(control, 'the failed trigger did not receive hover');
      await waitUntil(() => getComputedStyle(control).borderTopColor !== resting, 'hover repaints the failed trigger');
    } finally {
      await resetMouse();
    }
  });

  it('never takes focus when it mounts disabled or loading, or when that state clears, while unfocused', async () => {
    for (const state of ['disabled', 'loading'] as const) {
      const before = document.createElement('button');
      before.textContent = 'Before';
      document.body.append(before);
      before.focus();
      const el = document.createElement('lr-export-button') as LyraExportButton;
      el.formats = ['csv', 'json'];
      el[state] = true;
      document.body.append(el);
      try {
        await el.updateComplete;
        expect(document.activeElement === before, `${state} mount keeps focus`).to.equal(true);
        expect(el.hasAttribute('tabindex'), `${state} mount adds no tabindex`).to.equal(false);
        el[state] = false;
        await el.updateComplete;
        expect(document.activeElement === before, `${state} clearing keeps focus`).to.equal(true);
        before.blur();
        el[state] = true;
        await el.updateComplete;
        el[state] = false;
        await el.updateComplete;
        expect(document.activeElement === el, `${state} toggle on an unfocused page`).to.equal(false);
      } finally {
        el.remove();
        before.remove();
      }
    }
  });
});
