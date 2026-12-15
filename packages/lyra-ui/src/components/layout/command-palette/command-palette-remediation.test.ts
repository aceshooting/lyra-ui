import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-command-palette.js';
import type { LyraCommand, LyraCommandPalette } from '../../lr-command-palette.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

describe('optional command keywords', () => {
  for (const keywords of [42, null, 'alias', { 0: 'alias', length: 1 }, ['alias', 42, null, 'alternate']]) {
    it(`retains ordinary command search and selection with ${JSON.stringify(keywords)} keywords`, async () => {
      const command = { commandId: 'save', label: 'Save document', description: 'Write the draft', keywords } as unknown as LyraCommand;
      const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[command, { commandId: 'close', label: 'Close' }]}></lr-command-palette>`);
      el.openPalette();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(2);
      const input = el.shadowRoot!.querySelector('input')!;
      for (const query of ['Save', 'draft', ...(Array.isArray(keywords) ? ['alias', 'alternate'] : [])]) {
        input.value = query;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await el.updateComplete;
        expect(el.shadowRoot!.querySelectorAll('[part="command"]').length, query).to.equal(1);
        expect(el.shadowRoot!.querySelector('[part="command"]')!.textContent).to.include('Save document');
      }
      const selected = oneEvent(el, 'lr-select');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="command"]')!.click();
      expect((await selected).detail.command === command).to.equal(true);
      expect(el.commands[0] === command).to.equal(true);
    });
  }

  it('ignores holes and unsafe keyword entries without invoking accessors', async () => {
    let reads = 0;
    const keywords: unknown[] = ['first', , , 'last'];
    Object.defineProperty(keywords, '2', { get() { reads++; throw new Error('must not read keyword accessor'); } });
    const command = { commandId: 'safe', label: 'Safe command', keywords } as unknown as LyraCommand;
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[command]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('input')!;
    for (const query of ['first', 'last']) {
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(1);
    }
    expect(reads).to.equal(0);
  });

  it('retains a command when its keyword array is a revoked proxy', async () => {
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    const command = { commandId: 'safe', label: 'Safe command', keywords: proxy };
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[command]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(1);
  });
});

it('draws its search glyph inline without registering lr-icon', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.openPalette();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="search"] svg') !== null).to.equal(true);
  expect(customElements.get('lr-icon') === undefined).to.equal(true);
  el.close();
});

it('opens and closes through the shared show()/hide() overlay surface', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
  el.show();
  expect(el.open).to.equal(true);
  const closed = oneEvent(el, 'lr-close');
  el.hide();
  expect((await closed).detail.reason).to.equal('api');
});

describe('dialog-vocabulary lifecycle events', () => {
  it('emits lr-show, lr-after-show, lr-hide, lr-close and lr-after-hide in order, the after events once rendered', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
    const order: string[] = [];
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-close-request', 'lr-close', 'lr-after-hide']) {
      el.addEventListener(name, (event) => {
        order.push(name);
        if (name === 'lr-hide') expect((event as CustomEvent<{ reason: string }>).detail.reason).to.equal('escape');
        if (name === 'lr-hide') expect(event.cancelable).to.equal(false);
      });
    }
    el.openPalette();
    expect(order).to.deep.equal(['lr-show']);
    await el.updateComplete;
    expect(order).to.deep.equal(['lr-show', 'lr-after-show']);
    el.close('escape');
    expect(order.slice(2)).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close']);
    await el.updateComplete;
    expect(order.slice(5)).to.deep.equal(['lr-after-hide']);
  });

  it('emits neither lr-hide nor lr-after-hide when the close is vetoed, and no lr-after-hide before ever opening', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
    const seen: string[] = [];
    el.addEventListener('lr-hide', () => seen.push('hide'));
    el.addEventListener('lr-after-hide', () => seen.push('after-hide'));
    el.addEventListener('lr-close-request', (event) => event.preventDefault());
    el.openPalette();
    await el.updateComplete;
    el.close();
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
  });
});

describe('keyboard, lifecycle and layout hardening', () => {
  const keydown = (target: HTMLElement, key: string): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  };
  const activeLabel = (el: LyraCommandPalette): string =>
    el.shadowRoot!.querySelector('[part="command"][data-active="true"] [part="label"]')?.textContent ?? '';

  it('activates the command the user sees when Enter follows a same-task query change', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[
      { commandId: 'apple', label: 'Apple', href: '#palette-apple' },
      { commandId: 'banana', label: 'Banana', href: '#palette-banana' },
    ]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const selected: string[] = [];
    el.addEventListener('lr-select', (event) => selected.push(event.detail.command.commandId));
    el.addEventListener('click', (event) => event.preventDefault());
    el.query = 'ban';
    keydown(el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!, 'Enter');
    expect(selected).to.deep.equal(['banana']);
    expect(el.open).to.equal(false);
  });

  it('presents a reconnected open palette above a native modal opened after it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><dialog><button>Inside</button></dialog><lr-command-palette></lr-command-palette></div>`);
    const native = wrapper.querySelector('dialog')!;
    const palette = wrapper.querySelector<LyraCommandPalette>('lr-command-palette')!;
    palette.commands = [{ commandId: 'apply', label: 'Apply' }];
    try {
      palette.openPalette();
      await palette.updateComplete;
      expect(palette.shadowRoot!.querySelectorAll('[data-native-modal-carrier]').length).to.equal(0);
      native.showModal();
      palette.remove();
      wrapper.append(palette);
      await palette.updateComplete;
      await waitUntil(() => palette.shadowRoot!.querySelectorAll('dialog:modal').length === 1,
        'the reconnected palette re-resolves its native modal surface');
    } finally {
      palette.remove();
      native.close();
    }
  });

  it('runs one close lifecycle when an lr-hide listener closes again', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const seen: string[] = [];
    for (const name of ['lr-close-request', 'lr-hide', 'lr-close'] as const) el.addEventListener(name, () => seen.push(name));
    el.addEventListener('lr-hide', () => el.close('escape'), { once: true });
    el.close();
    expect(seen).to.deep.equal(['lr-close-request', 'lr-hide', 'lr-close']);
    expect(el.open).to.equal(false);
    const reopened: string[] = [];
    el.addEventListener('lr-close', () => { el.openPalette(); reopened.push(String(el.open)); }, { once: true });
    el.openPalette();
    await el.updateComplete;
    el.close();
    expect(reopened, 'an lr-close listener can reopen the palette').to.deep.equal(['true']);
    el.close();
  });

  it('pages to the farthest enabled command when the page target and beyond are disabled', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[
      { commandId: 'x', label: 'Off top', disabled: true },
      { commandId: 'a', label: 'Alpha' },
      { commandId: 'b', label: 'Bravo' },
      { commandId: 'c', label: 'Off one', disabled: true },
      { commandId: 'd', label: 'Off two', disabled: true },
    ]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(activeLabel(el)).to.equal('Alpha');
    keydown(input, 'PageDown');
    await el.updateComplete;
    expect(activeLabel(el)).to.equal('Bravo');
    keydown(input, 'PageUp');
    await el.updateComplete;
    expect(activeLabel(el)).to.equal('Alpha');
    el.close();
  });

  it('registers and unregisters commands after an untyped non-array commands write', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette></lr-command-palette>`);
    (el as unknown as { commands: unknown }).commands = null;
    const dispose = el.registerCommand({ commandId: 'late', label: 'Late' });
    await Promise.resolve();
    await el.updateComplete;
    expect(el.commands.map((command) => command.commandId)).to.deep.equal(['late']);
    (el as unknown as { commands: unknown }).commands = null;
    dispose();
    el.openPalette();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(0);
    el.close();
  });

  it('keeps keyboard focus in the search field when the focused retry or clear button unmounts', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette manual-filter error></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const root = el.shadowRoot!;
    const input = root.querySelector<HTMLInputElement>('[part="input"]')!;
    await waitUntil(() => root.activeElement === input, 'the search field takes initial focus');
    await sendKeys({ press: 'Tab' });
    expect(root.activeElement?.getAttribute('part')).to.equal('retry-button');
    el.loading = true;
    await el.updateComplete;
    expect(root.activeElement?.getAttribute('part'), 'a retry that starts loading').to.equal('input');
    el.loading = false;
    el.error = false;
    el.query = 'x';
    await el.updateComplete;
    await sendKeys({ press: 'Tab' });
    expect(root.activeElement?.getAttribute('part')).to.equal('clear-button');
    el.query = '';
    await el.updateComplete;
    expect(root.activeElement?.getAttribute('part'), 'a host that clears the query').to.equal('input');
    el.close();
  });

  it('paints a themed retry button and keeps every row reachable in a short dialog', async () => {
    const commands = Array.from({ length: 30 }, (_, index) => ({ commandId: `c${index}`, label: `Command ${index}` }));
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette data-lr-theme-scope
      style="--lr-command-palette-max-block-size: 160px; --lr-safe-area-top: 300px; --lr-color-brand: rgb(20, 75, 120)"
      .commands=${commands}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const root = el.shadowRoot!;
    const backdrop = root.querySelector<HTMLElement>('[part="backdrop"]')!;
    const dialog = root.querySelector<HTMLElement>('[part="dialog"]')!;
    const list = root.querySelector<HTMLElement>('[part="list"]')!;
    expect(getComputedStyle(backdrop).paddingTop, 'a larger safe-area inset wins over the offset').to.equal('300px');
    expect(list.getBoundingClientRect().bottom).to.be.at.most(dialog.getBoundingClientRect().bottom + 0.5);
    expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
    el.manualFilter = true;
    el.error = true;
    await el.updateComplete;
    const status = getComputedStyle(root.querySelector<HTMLElement>('[part="status"]')!);
    expect([status.display, status.flexWrap]).to.deep.equal(['flex', 'wrap']);
    const retry = root.querySelector<HTMLElement>('[part="retry-button"]')!;
    const style = getComputedStyle(retry);
    expect([style.borderTopStyle, style.backgroundColor, style.color])
      .to.deep.equal(['solid', 'rgba(0, 0, 0, 0)', 'rgb(20, 75, 120)']);
    root.querySelector<HTMLInputElement>('[part="input"]')!.focus();
    await sendKeys({ press: 'Tab' });
    expect(root.activeElement === retry).to.equal(true);
    expect(getComputedStyle(retry).outlineStyle).to.equal('solid');
    el.close();
  });
});

describe('query ownership', () => {
  it('re-syncs the search field when an lr-query-change listener reverts the query', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[{ commandId: 'a', label: 'Alpha' }]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    el.addEventListener('lr-query-change', (event) => {
      if (event.detail.query === 'ab') el.query = 'a';
    });
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.value = 'a';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    input.value = 'ab';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.query).to.equal('a');
    expect(input.value).to.equal('a');
  });

  for (const value of [null, undefined, 42, { toString: () => 'x' }]) {
    it(`treats a ${value === null ? 'null' : typeof value} query write as empty`, async () => {
      const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[{ commandId: 'a', label: 'Alpha' }]}></lr-command-palette>`);
      el.openPalette();
      await el.updateComplete;
      (el as unknown as { query: unknown }).query = value;
      await el.updateComplete;
      expect(el.query).to.equal('');
      expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.value).to.equal('');
      expect(el.shadowRoot!.querySelectorAll('[part="command"]').length).to.equal(1);
    });
  }

  it('restores the empty default when the query attribute is removed', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette query="al"></lr-command-palette>`);
    expect(el.query).to.equal('al');
    el.removeAttribute('query');
    await el.updateComplete;
    expect(el.query).to.equal('');
  });
});

describe('command icon boundary', () => {
  it('renders valid icons and drops hostile ones without breaking the list', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const trappedTemplate = { get _$litType$(): number { throw new Error('must not read'); }, strings: [], values: [] };
    const throwingText = { [Symbol.toPrimitive]() { throw new Error('must not coerce'); } };
    const commands = [
      { commandId: 'template', label: 'Template', icon: html`<b class="glyph">T</b>` },
      { commandId: 'text', label: 'Text', icon: '★' },
      { commandId: 'symbol', label: 'Symbol', icon: Symbol('icon') },
      { commandId: 'revoked', label: 'Revoked', icon: revoked.proxy },
      { commandId: 'trap', label: 'Trap', icon: trappedTemplate },
      { commandId: 'coerce', label: 'Coerce', icon: throwingText },
      { commandId: 'nested', label: 'Nested', icon: html`<i>${Symbol('inner')}</i>` },
    ] as unknown as LyraCommand[];
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${commands}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="command"]')];
    expect(rows.map(row => row.querySelector('[part="label"]')!.textContent)).to.deep.equal(
      ['Template', 'Text', 'Symbol', 'Revoked', 'Trap', 'Coerce', 'Nested']);
    expect(rows.map(row => row.querySelector('[part="icon"]') !== null)).to.deep.equal(
      [true, true, false, false, false, false, false]);
    expect(rows[0]!.querySelector('.glyph')?.textContent).to.equal('T');
  });
});

it('mounts the polite announcement region when it opens, before the first result announcement', async () => {
  const regions = () => document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length;
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[{ commandId: 'a', label: 'Alpha' }]}></lr-command-palette>`);
  expect(regions(), 'no region while closed').to.equal(0);
  el.openPalette();
  await el.updateComplete;
  expect(regions(), 'region mounted on open').to.equal(1);
  el.close();
  await el.updateComplete;
  expect(regions(), 'region released on close').to.equal(0);
});

it('renders no template whitespace in an open populated palette under pre-wrap', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-command-palette
    .commands=${[{ commandId: 'a', label: 'Alpha', group: 'G', shortcut: 'A', icon: '★' }, { commandId: 'b', label: 'Beta', group: 'G' }]}></lr-command-palette></div>`);
  const el = wrapper.querySelector<LyraCommandPalette>('lr-command-palette')!;
  el.openPalette();
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  input.value = 'zzz';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});
