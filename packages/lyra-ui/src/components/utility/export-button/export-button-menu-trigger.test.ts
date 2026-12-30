import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-export-button.js';
import type { LyraExportButton } from '../../lr-export-button.js';
import { rows, columns, decodeKeepingBom } from '../../../../test/export-button-fixtures.js';

/** Spelled via `fromCharCode` rather than a source literal so no invisible character sits in
 *  this file. */
const UTF8_BOM = String.fromCharCode(0xfeff);

async function waitForOpenMenu(el: LyraExportButton): Promise<HTMLElement> {
  const menu = el.shadowRoot!.querySelector('[part="menu"]') as HTMLElement;
  await waitUntil(
    () => menu.ownerDocument.defaultView?.getComputedStyle(menu).visibility === 'visible',
    'menu placement did not settle',
  );
  return menu;
}

function menuOverlay(el: LyraExportButton):
  | { isActive(): boolean; isTopmost(): boolean }
  | undefined {
  return (el as unknown as {
    overlay?: { isActive(): boolean; isTopmost(): boolean };
  }).overlay;
}

it('omits the UTF-8 byte-order mark from the built-in CSV download by default (bom unset)', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;

  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    trigger.click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }

  expect(capturedBlob).to.exist;
  const text = decodeKeepingBom(await capturedBlob!.arrayBuffer());
  expect(text.charCodeAt(0)).to.not.equal(0xfeff);
  expect(text).to.equal('ID,Name\r\na,Alpha');
});

it('prepends a UTF-8 byte-order mark to the built-in CSV download, before the header row, when bom is set', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.bom = true;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;

  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    trigger.click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }

  expect(capturedBlob).to.exist;
  const text = decodeKeepingBom(await capturedBlob!.arrayBuffer());
  expect(text.charCodeAt(0)).to.equal(0xfeff);
  expect(text).to.equal(`${UTF8_BOM}ID,Name\r\na,Alpha`);
  // The BOM sits before the header row, not appended after it.
  expect(text.indexOf('ID,Name')).to.equal(1);
});

it('never prepends a byte-order mark to the built-in JSON download, even when bom is set (RFC 8259)', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.formats = ['csv', 'json'];
  el.bom = true;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  const jsonButton = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')].find(
    (button) => button.textContent?.trim() === 'JSON',
  )!;

  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    jsonButton.click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }

  expect(capturedBlob).to.exist;
  const text = decodeKeepingBom(await capturedBlob!.arrayBuffer());
  expect(text.charCodeAt(0)).to.not.equal(0xfeff);
  expect(text.startsWith(UTF8_BOM)).to.be.false;
  expect(JSON.parse(text)).to.deep.equal([{ id: 'a', name: 'Alpha' }]);
});

it('blocks export via an already-open menu item once disabled is set, even without a re-render', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.disabled = true;
  await el.updateComplete;

  let exported = false;
  el.addEventListener('lr-export-request', () => (exported = true));
  const menuItem = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  menuItem.click();
  await el.updateComplete;
  expect(exported).to.be.false;
});

it('closes the menu on Tab without preventing default', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  const menuItem = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  const tabEvent = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  menuItem.dispatchEvent(tabEvent);
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(tabEvent.defaultPrevented).to.be.false;
});

it('does not open the menu or export when disabled', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.formats = ['csv', 'json'];
  el.disabled = true;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.disabled).to.be.true;

  let exported = false;
  el.addEventListener('lr-export-request', () => (exported = true));
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(exported).to.be.false;
});

it('removes the document pointerdown listener on disconnect', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  // Spy on document.removeEventListener directly -- checking `el.open` alone
  // is no longer a valid proxy for "was the listener removed" now that
  // disconnectedCallback() also resets `open` to `false` itself (that reset
  // would make closeMenu()'s own `if (!this.open) return;` guard mask a
  // leaked listener, since `open` is already false before any dispatch).
  const originalRemove = document.removeEventListener.bind(document);
  let removedPointerdown = false;
  document.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ) => {
    if (type === 'pointerdown') removedPointerdown = true;
    return originalRemove(type, listener, options);
  }) as typeof document.removeEventListener;

  try {
    el.remove();
  } finally {
    document.removeEventListener = originalRemove;
  }

  expect(removedPointerdown).to.be.true;
  await Promise.resolve();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('exposes aria-haspopup/aria-expanded only when a menu exists', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.getAttribute('aria-haspopup')).to.equal('menu');
  expect(trigger.getAttribute('aria-expanded')).to.equal('false');
  trigger.click();
  await el.updateComplete;
  expect(trigger.getAttribute('aria-expanded')).to.equal('true');

  el.formats = ['csv'];
  await el.updateComplete;
  const singleTrigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(singleTrigger.hasAttribute('aria-haspopup')).to.be.false;
  expect(singleTrigger.hasAttribute('aria-expanded')).to.be.false;
});

it('animates the menu open/closed with an opacity+transform transition', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const menu = el.shadowRoot!.querySelector('[part="menu"]') as HTMLElement;

  const closedStyle = getComputedStyle(menu);
  expect(closedStyle.opacity).to.equal('0');
  expect(closedStyle.transitionDuration).to.not.equal('0s');

  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  // visibility keeps the element in the render tree while opacity/transform
  // are closed, so opening it now genuinely runs a transition instead of
  // snapping instantly -- wait for it to finish before reading the end value.
  const transitionEnd = oneEvent(menu, 'transitionend');
  trigger.click();
  await el.updateComplete;
  await transitionEnd;
  expect(getComputedStyle(menu).opacity).to.equal('1');
});

it('shows a focus ring on the trigger via :focus-visible', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  await focusByKeyboard(trigger);
  await el.updateComplete;
  const style = getComputedStyle(trigger);
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineOffset).to.equal('0px');
});

it('shows a focus ring on menu items via :focus-visible', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  await waitForOpenMenu(el);
  const menuItem = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  await focusByKeyboard(menuItem);
  await el.updateComplete;
  const style = getComputedStyle(menuItem);
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineOffset).to.equal('0px');
});

it('links the trigger to the menu via aria-controls/id only when a menu exists', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  const menu = el.shadowRoot!.querySelector('[part="menu"]') as HTMLElement;
  expect(trigger.getAttribute('aria-controls')).to.equal(menu.id);
  expect(menu.id).to.not.equal('');

  el.formats = ['csv'];
  await el.updateComplete;
  const singleTrigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(singleTrigger.hasAttribute('aria-controls')).to.be.false;
});

it('opens the menu and focuses the first item on ArrowDown from the trigger', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.focus();

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;

  expect(el.open).to.be.true;
  const items = Array.from(el.shadowRoot!.querySelectorAll('[part="menu-item"]')) as HTMLButtonElement[];
  await waitUntil(() => el.shadowRoot!.activeElement === items[0], 'first menu item was not focused');
  expect((el.shadowRoot!.activeElement) === (items[0])).to.equal(true);
});

it('opens the menu and focuses the last item on ArrowUp from the trigger', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.focus();

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
  await el.updateComplete;

  expect(el.open).to.be.true;
  const items = Array.from(el.shadowRoot!.querySelectorAll('[part="menu-item"]')) as HTMLButtonElement[];
  await waitUntil(
    () => el.shadowRoot!.activeElement === items[items.length - 1],
    'last menu item was not focused',
  );
  expect((el.shadowRoot!.activeElement) === (items[items.length - 1])).to.equal(true);
});

it('leaves modified navigation keys available from the trigger and open menu', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
  await focusByKeyboard(trigger);
  const open = new KeyboardEvent('keydown', {
    key: 'ArrowDown', bubbles: true, composed: true, cancelable: true, altKey: true,
  });
  trigger.dispatchEvent(open);
  expect(open.defaultPrevented).to.equal(false);
  expect(el.open).to.equal(false);

  trigger.click();
  await el.updateComplete;
  const item = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="menu-item"]')!;
  await waitUntil(() => el.shadowRoot!.activeElement === item, 'first menu item was not focused');
  for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey'] as const) {
    const event = new KeyboardEvent('keydown', {
      key: 'End', bubbles: true, composed: true, cancelable: true, [modifier]: true,
    });
    item.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.activeElement === item).to.equal(true);
  }
});

it('moves focus between open menu items with ArrowDown/ArrowUp, and jumps with Home/End', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;

  const items = Array.from(el.shadowRoot!.querySelectorAll('[part="menu-item"]')) as HTMLButtonElement[];
  await waitUntil(() => el.shadowRoot!.activeElement === items[0], 'first menu item was not focused');
  expect((el.shadowRoot!.activeElement) === (items[0])).to.equal(true);

  items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (items[1])).to.equal(true);

  items[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (items[0])).to.equal(true);

  items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (items[items.length - 1])).to.equal(true);

  items[items.length - 1]!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }),
  );
  await el.updateComplete;
  expect((el.shadowRoot!.activeElement) === (items[0])).to.equal(true);
});

it('transfers focus to a surviving menu item when the focused format is removed', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  const items = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')];
  items[1]!.focus();
  expect((el.shadowRoot!.activeElement) === (items[1])).to.equal(true);

  el.formats = ['csv', { formatId: 'xml', label: 'XML' }];
  await el.updateComplete;

  const survivingItems = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')];
  expect((el.shadowRoot!.activeElement) === (survivingItems[1])).to.equal(true);
  expect(survivingItems[1]!.textContent!.trim()).to.equal('XML');
});

it('returns focus to the trigger when an open menu collapses to a single format', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  const item = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  item.focus();

  el.formats = ['csv'];
  await el.updateComplete;
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="trigger"]'))).to.equal(true);
});

it('keeps focus on the same export format after its menu position changes', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json', { formatId: 'xml', label: 'XML' }]}></lr-export-button>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!);
  await sendKeys({ press: 'ArrowDown' });
  await el.updateComplete; await waitForOpenMenu(el);
  await sendKeys({ press: 'ArrowDown' });
  expect(el.shadowRoot!.activeElement?.textContent?.trim()).to.equal('JSON');
  el.formats = ['json', { formatId: 'xml', label: 'XML' }, 'csv'];
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.textContent?.trim() === 'JSON', 'format identity keeps keyboard focus');
  const current = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]');
  expect(el.shadowRoot!.activeElement === current[0]).to.equal(true);
  const requests: string[] = [];
  el.addEventListener('lr-export-request', event => { requests.push(event.detail.format); event.preventDefault(); });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(requests).to.deep.equal(['json']);
  expect(el.open).to.equal(false);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
});

for (const adopted of [false, true]) {
  it(`honors new detached open intent on reconnect in ${adopted ? 'an adopted' : 'the same'} document`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-export-button .formats=${['csv', 'json']}></lr-export-button></div>`);
    const el = wrapper.querySelector<LyraExportButton>('lr-export-button')!;
    el.open = true; await el.updateComplete; await waitForOpenMenu(el);
    const previous = menuOverlay(el);
    el.remove();
    await waitUntil(() => !el.open && !previous?.isActive(), 'detached menu finishes closing');
    let destination: HTMLElement = wrapper;
    if (adopted) {
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Reconnected export menu"></iframe>`);
      destination = frame.contentDocument!.body;
      destination.ownerDocument.adoptNode(el);
    }
    el.open = true; await el.updateComplete;
    expect(el.isConnected).to.equal(false);
    destination.append(el);
    await el.updateComplete; await waitForOpenMenu(el);
    expect(el.open).to.equal(true);
    expect(menuOverlay(el)?.isActive()).to.equal(true);
    expect(menuOverlay(el) === previous).to.equal(false);
    await waitUntil(() => el.shadowRoot!.activeElement?.textContent?.trim() === 'CSV', 'reconnected menu receives keyboard entry');
    destination.ownerDocument.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(menuOverlay(el)?.isActive() ?? false).to.equal(false);
  });
}

it('ignores a removed format before render and still accepts a surviving choice by id', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button open
    .formats=${[{ formatId: 'pdf', label: 'PDF' }, { formatId: 'xml', label: 'XML' }]}></lr-export-button>`);
  const menu = await waitForOpenMenu(el);
  const items = menu.querySelectorAll<HTMLButtonElement>('[part="menu-item"]');
  const requests: string[] = [];
  el.addEventListener('lr-export-request', event => { requests.push(event.detail.format); event.preventDefault(); });
  el.formats = [{ formatId: 'xml', label: 'XML' }, 'csv'];
  items[0]!.click();
  expect(requests).to.deep.equal([]);
  expect(el.open).to.equal(true);
  items[1]!.click();
  expect(requests).to.deep.equal(['xml']);
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

for (const target of ['trigger', 'menu-item'] as const) {
  it(`rejects a stale ${target} click as soon as loading starts, before the next render`, async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    if (target === 'menu-item') { el.open = true; await el.updateComplete; await waitForOpenMenu(el); }
    const control = el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${target}"]`)!;
    const requests: string[] = [];
    el.addEventListener('lr-export-request', event => { requests.push(event.detail.format); event.preventDefault(); });
    expect(control.disabled).to.equal(false);
    el.loading = true;
    control.click();
    expect(requests).to.deep.equal([]);
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.getAttribute('aria-busy')).to.equal('true');
    el.loading = false; await el.updateComplete;
    el.open = true; await el.updateComplete; await waitForOpenMenu(el);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="menu-item"]')!.click();
    await el.updateComplete;
    expect(requests).to.deep.equal(['csv']);
  });
}

it('resets a live menu on a same-document disconnect/reconnect and re-binds outside dismissal when reopened', async () => {
  const el = (await fixture(
    html`<lr-export-button open .formats=${['csv', 'json']}></lr-export-button>`,
  )) as LyraExportButton;
  await el.updateComplete;
  const initialOverlay = menuOverlay(el);
  expect(initialOverlay?.isActive()).to.equal(true);
  const parent = el.parentElement!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  expect(initialOverlay?.isActive()).to.equal(false);
  // The real, discriminating check: a leftover inline `position` style is set
  // once on first open and never cleared either way, so it can't tell a fixed
  // reconnect apart from the pre-fix bug (which left `open` stuck `true`
  // across the whole cycle). `open` itself is what the fix actually resets.
  expect(el.open).to.be.false;

  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  const reopenedOverlay = menuOverlay(el);
  expect(reopenedOverlay?.isActive()).to.equal(true);
  expect(reopenedOverlay === initialOverlay).to.equal(false);
  // Confirms the outside-click listener was genuinely re-armed by this fresh
  // open, not left stale/leaked from before the reconnect.
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  expect(el.open).to.be.false;
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  await expect(el).to.be.accessible();
});

it('is accessible with a multi-format menu open, including its accessible name', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  el.open = true;
  await el.updateComplete;
  const menu = el.shadowRoot!.querySelector('[part="menu"]') as HTMLElement;
  expect(menu.getAttribute('aria-label')).to.equal('Export format');
  // `[part='menu']`'s opacity transition (gated by :host([open])) is still running right after
  // `open` is set and the update settles. Left running, axe's color-contrast check factors in the
  // menu's current (transitional) opacity, so sampling mid-fade blends its text and background
  // toward each other and reports a false "serious" violation. Finishing it outright matches the
  // idiom overlay.test.ts already uses for this same kind of reveal animation.
  menu.getAnimations().forEach((animation) => animation.finish());
  await expect(el).to.be.accessible();
});

it('forwards a host aria-label to the trigger and derives the menu name from it', async () => {
  const el = (await fixture(html`
    <lr-export-button
      aria-label="Download metrics"
      .formats=${['csv', 'json']}
    ></lr-export-button>
  `)) as LyraExportButton;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  const menu = el.shadowRoot!.querySelector('[part="menu"]') as HTMLElement;
  expect(trigger.getAttribute('aria-label')).to.equal('Download metrics');
  expect(trigger.textContent!.trim()).to.equal('Export');
  expect(menu.getAttribute('aria-label')).to.equal('Download metrics format');
});

it('preserves an explicit empty host aria-label and restores visible-text naming on removal', async () => {
  const el = (await fixture(html`
    <lr-export-button aria-label="" .formats=${['csv', 'json']}></lr-export-button>
  `)) as LyraExportButton;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(trigger.getAttribute('aria-label')).to.equal(null);
  expect(trigger.textContent!.trim()).to.equal('Export');
});

it('focus() delegates to the native trigger button', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
});

it('click() delegates to the native trigger and respects its disabled state', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  let exports = 0;
  el.addEventListener('lr-export-request', (event) => {
    event.preventDefault();
    exports++;
  });
  el.click();
  expect(exports).to.equal(1);

  el.disabled = true;
  await el.updateComplete;
  el.click();
  expect(exports).to.equal(1);
});

it('gives the trigger and menu items the shared minimum hit area', async () => {
  const el = (await fixture(
    html`<lr-export-button open .formats=${['csv', 'json']}></lr-export-button>`,
  )) as LyraExportButton;
  for (const control of el.shadowRoot!.querySelectorAll<HTMLElement>(
    '[part="trigger"], [part="menu-item"]',
  )) {
    const computed = getComputedStyle(control);
    expect(computed.minInlineSize).to.equal('36px');
    expect(computed.minBlockSize).to.equal('36px');
  }
});

it('supports opt-in compact density and outlined or quiet trigger treatments', async () => {
  const legacy = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  const legacyTrigger = legacy.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  const legacyStyle = getComputedStyle(legacyTrigger);

  const el = (await fixture(
    html`<lr-export-button size="s" appearance="outlined"></lr-export-button>`,
  )) as LyraExportButton;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  const compactStyle = getComputedStyle(trigger);

  expect(el.size).to.equal('s');
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('size')).to.equal('s');
  expect(el.getAttribute('appearance')).to.equal('outlined');
  expect(compactStyle.fontSize).to.not.equal(legacyStyle.fontSize);
  expect(compactStyle.paddingInline).to.not.equal(legacyStyle.paddingInline);
  expect(compactStyle.backgroundColor).to.not.equal(legacyStyle.backgroundColor);
  expect(compactStyle.minBlockSize).to.equal('36px');

  el.appearance = 'quiet';
  await el.updateComplete;
  expect(el.getAttribute('appearance')).to.equal('quiet');
  expect(getComputedStyle(trigger).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
});

it('keeps compact size and outlined/quiet appearance intact inside a narrow RTL toolbar allocation', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
      <lr-export-button
        size="s"
        appearance="outlined"
        .formats=${['csv', 'json']}
      ></lr-export-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-export-button') as LyraExportButton;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;

  expect(el.size).to.equal('s');
  expect(el.appearance).to.equal('outlined');
  expect(getComputedStyle(trigger).minBlockSize).to.equal('36px');
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);

  el.appearance = 'quiet';
  await el.updateComplete;
  expect(getComputedStyle(trigger).backgroundColor).to.equal('rgba(0, 0, 0, 0)');

  el.open = true;
  const menu = await waitForOpenMenu(el);
  expect(el.size).to.equal('s');
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
  expect(menu.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width + 0.5);
});

it('bounds and wraps a long rendered format menu within the popover viewport clamp', async () => {
  const el = await fixture<LyraExportButton>(html`
    <lr-export-button data-lr-theme-scope
      open
      style="--lr-popover-viewport-clamp: 100px; --lr-transition-fast: 0s"
      .formats=${[
        {
          formatId: 'long',
          label: 'AnExceptionallyLongUnbrokenExportFormatLabel',
          description: 'AnExceptionallyLongUnbrokenExportFormatDescription',
        },
        { formatId: 'other', label: 'Other format' },
      ]}
    ></lr-export-button>
  `);
  const menu = await waitForOpenMenu(el);
  const item = menu.querySelector<HTMLElement>('[part="menu-item"]')!;
  const label = item.querySelector<HTMLElement>('[part="format-label"]')!;
  const description = item.querySelector<HTMLElement>('[part="format-description"]')!;
  expect(menu.getBoundingClientRect().width).to.be.at.most(100.5);
  expect(getComputedStyle(menu).boxSizing).to.equal('border-box');
  expect(getComputedStyle(item).display).to.equal('flex');
  expect(getComputedStyle(item).flexDirection).to.equal('column');
  expect(getComputedStyle(item).boxSizing).to.equal('border-box');
  expect(getComputedStyle(label).overflowWrap).to.equal('anywhere');
  expect(getComputedStyle(description).overflowWrap).to.equal('anywhere');
});

it('contains a long rendered format menu within a 320px RTL allocation, mirroring the narrow-content story', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
      <lr-export-button
        open
        aria-label="Download the complete quarterly performance report"
        .formats=${[
          {
            formatId: 'spreadsheet',
            label: 'Spreadsheet with all regional performance metrics',
            description: 'Includes every measured category and the complete reporting history',
          },
          { formatId: 'json', label: 'Machine-readable JSON data' },
        ]}
      ></lr-export-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-export-button') as LyraExportButton;
  await waitForOpenMenu(el);
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
});

it('blur() releases the native trigger it focused', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  await el.updateComplete;
  el.focus();
  expect((el.shadowRoot!.activeElement) != null).to.equal(true);
  el.blur();
  expect((el.shadowRoot!.activeElement) === null).to.equal(true);
});

const twoFormats = [
  { formatId: 'csv', label: 'CSV' },
  { formatId: 'json', label: 'JSON' },
] as unknown as LyraExportButton['formats'];

it('honours preventDefault() on lr-show and lr-hide for the format menu', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = twoFormats;
  await el.updateComplete;

  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
  el.open = true;
  await el.updateComplete;
  expect(el.open, 'a vetoed open never applies').to.be.false;
  expect(el.hasAttribute('open')).to.be.false;

  el.open = true;
  await el.updateComplete;
  expect(el.open, 'the veto was one-shot').to.be.true;

  el.addEventListener('lr-hide', (event) => event.preventDefault(), { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open, 'a vetoed close stays open').to.be.true;
  expect(el.hasAttribute('open')).to.be.true;
});

it('does not self-invert open when a show/hide listener mutates open and calls preventDefault()', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
  el.addEventListener('lr-show', (event) => {
    el.open = false;
    event.preventDefault();
  }, { once: true });
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
  expect(menuOverlay(el)?.isActive() ?? false).to.equal(false);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="menu"]')!.hidden).to.equal(true);

  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  expect(menuOverlay(el)?.isActive()).to.equal(true);

  el.addEventListener('lr-hide', (event) => {
    el.open = true;
    event.preventDefault();
  }, { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(el.hasAttribute('open')).to.equal(true);
  expect(menuOverlay(el)?.isActive()).to.equal(true);
});

for (const mutation of ['disable', 'loading', 'collapse', 'disconnect'] as const) {
  it(`enforces post-veto invariants when lr-show or lr-hide triggers ${mutation}`, async () => {
    const applyMutation = (el: LyraExportButton) => {
      if (mutation === 'disable') el.disabled = true;
      else if (mutation === 'loading') el.loading = true;
      else if (mutation === 'collapse') el.formats = ['csv'];
      else el.remove();
    };

    // lr-show listener renders the host unable to stay open without calling preventDefault().
    const opening = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    opening.addEventListener('lr-show', () => applyMutation(opening), { once: true });
    opening.open = true;
    await opening.updateComplete;
    expect(opening.open).to.equal(false);
    expect(opening.hasAttribute('open')).to.equal(false);
    expect(menuOverlay(opening)?.isActive() ?? false).to.equal(false);

    // lr-hide listener renders the host unable to stay open while also calling preventDefault().
    const closing = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    closing.open = true;
    await closing.updateComplete;
    await waitForOpenMenu(closing);
    closing.addEventListener('lr-hide', (event) => {
      applyMutation(closing);
      event.preventDefault();
    }, { once: true });
    closing.open = false;
    await closing.updateComplete;
    expect(closing.open).to.equal(false);
    expect(closing.hasAttribute('open')).to.equal(false);
    expect(menuOverlay(closing)?.isActive() ?? false).to.equal(false);
  });
}

it('emits neither lr-show nor lr-hide when open is set while detached', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
  const seen: string[] = [];
  el.addEventListener('lr-show', () => seen.push('lr-show'));
  el.addEventListener('lr-hide', () => seen.push('lr-hide'));
  el.remove();
  await Promise.resolve();
  el.open = true;
  await el.updateComplete;
  expect(seen).to.deep.equal([]);
  expect(el.open).to.equal(true);
  expect(menuOverlay(el)?.isActive() ?? false).to.equal(false);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="menu"]')!.hidden).to.equal(true);
});
