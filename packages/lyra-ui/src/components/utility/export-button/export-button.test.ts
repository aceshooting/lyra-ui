import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-export-button.js';
import type { LyraExportButton, LyraExportFormatDescriptor } from '../../lr-export-button.js';
import { rows, columns } from '../../../../test/export-button-fixtures.js';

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

it('fails closed to frozen empty choices when formats is assigned a non-array value', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  (el as unknown as { formats: unknown }).formats = { formatId: 'csv' };
  await el.updateComplete;

  expect(el.formats).to.deep.equal([]);
  expect(Object.isFrozen(el.formats)).to.equal(true);
  expect(el.open).to.equal(false);
});

it('omits descriptors without nonblank labels and stays inert for an empty format list', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = [
    { formatId: 'missing-label' } as LyraExportFormatDescriptor,
    { formatId: 'blank-label', label: '   ' },
    { formatId: 'xlsx', label: 'Excel' },
  ];
  await el.updateComplete;
  expect(el.formats).to.deep.equal([{ formatId: 'xlsx', label: 'Excel' }]);

  el.formats = [];
  await el.updateComplete;
  const emitted: string[] = [];
  for (const type of ['lr-export-request', 'lr-export-complete', 'lr-export-error', 'lr-show', 'lr-hide']) {
    el.addEventListener(type, () => emitted.push(type));
  }
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.disabled).to.be.true;
  trigger.click();
  el.click();
  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(emitted).to.deep.equal([]);
});

it('disables the trigger and emits nothing when every configured format is rejected', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  (el as unknown as { formats: unknown }).formats = [
    { formatId: '', label: 'Missing id' },
    { formatId: '   ', label: 'Blank id' },
    { formatId: 'xlsx', label: '' },
    { formatId: 'pdf', label: '   ' },
    null,
    42,
  ];
  await el.updateComplete;

  expect(el.formats).to.deep.equal([]);
  const emitted: string[] = [];
  for (const type of ['lr-export-request', 'lr-export-complete', 'lr-export-error', 'lr-show', 'lr-hide']) {
    el.addEventListener(type, () => emitted.push(type));
  }
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.disabled).to.be.true;
  trigger.click();
  el.click();
  trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(emitted).to.deep.equal([]);
});

it('emits lr-export-request then lr-export-complete for a single format', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  await el.updateComplete;
  const btn = el.shadowRoot!.querySelector('button') as HTMLButtonElement;
  let legacyEvents = 0;
  el.addEventListener('lr-export', () => legacyEvents++);
  const exportEvent = oneEvent(el, 'lr-export-request');
  const completeEvent = oneEvent(el, 'lr-export-complete');
  btn.click();
  const ev = await exportEvent;
  expect(ev.detail.format).to.equal('csv');
  expect(Object.isFrozen(ev.detail)).to.equal(true);
  await completeEvent;
  expect(legacyEvents).to.equal(0);
});

it('suppresses the built-in download when lr-export-request is cancelled', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.addEventListener('lr-export-request', (e) => e.preventDefault());
  await el.updateComplete;
  let completed = false;
  el.addEventListener('lr-export-complete', () => (completed = true));
  const btn = el.shadowRoot!.querySelector('button') as HTMLButtonElement;
  btn.click();
  // wait-reason: negative assertion, a cancelled lr-export-request must not complete the export
  await new Promise((r) => setTimeout(r, 10));
  expect(completed).to.be.false;
});

it('offers a format menu when multiple formats are configured', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="menu-item"]').length).to.equal(2);
});

it('normalizes unique nonempty formatId values before menu state and export events', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = [
    { formatId: '', label: 'Empty' },
    'csv',
    { formatId: 'csv', label: 'Duplicate CSV' },
    { formatId: '   ', label: 'Whitespace' },
    { formatId: 'xlsx', label: 'First Excel' },
    { formatId: 'xlsx', label: 'Later Excel' },
  ];
  await el.updateComplete;

  const items = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')];
  expect(items.map((item) => item.textContent!.trim())).to.deep.equal(['CSV', 'First Excel']);
  const exported = oneEvent(el, 'lr-export-request');
  items[1]!.click();
  expect((await exported).detail).to.deep.equal({ format: 'xlsx' });
});

it('renders custom format descriptors and carries their formatId through lr-export-request', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = [
    'csv',
    { formatId: 'xlsx', label: 'Excel', description: 'Native spreadsheet format', extension: 'xlsx' },
  ];
  await el.updateComplete;
  const items = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')];
  expect(items[1]!.querySelector('[part="format-label"]')!.textContent).to.equal('Excel');
  expect(items[1]!.querySelector('[part="format-description"]')!.textContent).to.equal(
    'Native spreadsheet format',
  );
  const exportEvent = oneEvent(el, 'lr-export-request');
  items[1]!.click();
  expect((await exportEvent).detail.format).to.equal('xlsx');
});

it('owns frozen collection snapshots instead of retaining caller-owned arrays', async () => {
  const sourceRows = [{ id: 'a' }];
  const sourceColumns = [{ key: 'id', label: 'ID' }];
  const sourceFormats = [{ formatId: 'xlsx', label: 'Excel' }];
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = sourceRows;
  el.columns = sourceColumns;
  el.formats = sourceFormats;
  await el.updateComplete;

  sourceRows.push({ id: 'b' });
  sourceColumns.push({ key: 'name', label: 'Name' });
  sourceFormats.push({ formatId: 'pdf', label: 'PDF' });
  sourceColumns[0]!.label = 'Mutated';
  sourceFormats[0]!.label = 'Mutated';
  sourceRows[0]!['id'] = 'mutated';

  expect(el.rows.length).to.equal(1);
  expect(el.rows[0]!['id']).to.equal('a');
  expect(el.columns.map((column) => column.label)).to.deep.equal(['ID']);
  expect(el.formats.map((format) => (typeof format === 'string' ? format : format.label))).to.deep.equal(['Excel']);
  expect(Object.isFrozen(el.rows)).to.equal(true);
  expect(Object.isFrozen(el.rows[0])).to.equal(true);
  expect(Object.isFrozen(el.columns)).to.equal(true);
  expect(Object.isFrozen(el.columns[0])).to.equal(true);
  expect(Object.isFrozen(el.formats)).to.equal(true);
  expect(Object.isFrozen(el.formats[0])).to.equal(true);
});

it('disables activation and exposes busy state while loading', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.loading = true;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  expect(trigger.disabled).to.be.true;
  expect(trigger.getAttribute('aria-busy')).to.equal('true');
  expect(el.getAttribute('aria-busy')).to.equal('true');
  expect(el.hasAttribute('loading')).to.be.true;
  let exported = false;
  el.addEventListener('lr-export-request', () => (exported = true));
  trigger.click();
  expect(exported).to.be.false;
  el.loading = false;
  await el.updateComplete;
  expect(trigger.getAttribute('aria-busy')).to.equal('false');
  expect(el.getAttribute('aria-busy')).to.equal('false');
});

it('preserves focus ownership when loading/disabled invalidates the focused control', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
  await el.updateComplete;
  await waitForOpenMenu(el);
  const item = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  item.focus();

  el.loading = true;
  await el.updateComplete;
  expect(document.activeElement?.tagName).to.equal('LR-EXPORT-BUTTON');
  expect(el.open).to.be.false;
  expect(el.getAttribute('tabindex')).to.equal('-1');

  el.loading = false;
  await el.updateComplete;
  expect(el.hasAttribute('tabindex')).to.be.false;
  el.focus();
  expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('trigger');
  el.disabled = true;
  await el.updateComplete;
  expect(document.activeElement?.tagName).to.equal('LR-EXPORT-BUTTON');
});

it('hands focus back to the trigger when loading clears after the focused trigger was parked', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  await focusByKeyboard(trigger);
  el.loading = true;
  await el.updateComplete;
  expect(document.activeElement === el).to.equal(true);

  el.loading = false;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === trigger).to.equal(true);
  expect(el.hasAttribute('tabindex')).to.equal(false);
});

it('does not re-snapshot rows, columns or formats when a parent re-commits the same arrays', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const rowsInput = [{ id: 'a' }];
    const columnsInput = [{ key: 'id', label: 'ID' }];
    const formatsInput = ['csv', 'json'];
    const template = () =>
      html`<lr-export-button .rows=${rowsInput} .columns=${columnsInput} .formats=${formatsInput}></lr-export-button>`;
    render(template(), host);
    const el = host.querySelector('lr-export-button') as LyraExportButton;
    await el.updateComplete;
    const { rows, columns, formats } = el;
    render(template(), host);
    await el.updateComplete;
    expect(el.rows === rows).to.equal(true);
    expect(el.columns === columns).to.equal(true);
    expect(el.formats === formats).to.equal(true);
  } finally {
    host.remove();
  }
});

it('preserves an author-owned host tabindex across disable and re-enable', async () => {
  const el = (await fixture(
    html`<lr-export-button tabindex="3"></lr-export-button>`,
  )) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  (el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement).focus();

  el.disabled = true;
  await el.updateComplete;
  expect(el.getAttribute('tabindex')).to.equal('3');

  el.disabled = false;
  await el.updateComplete;
  expect(el.getAttribute('tabindex')).to.equal('3');
});

it('preserves focus ownership when the owner realm exposes focus through a receiver-sensitive accessor', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  const item = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  item.focus();

  const ownerWindow = el.ownerDocument.defaultView!;
  const prototype = ownerWindow.HTMLElement.prototype;
  const focusDescriptor = Object.getOwnPropertyDescriptor(prototype, 'focus')!;
  const nativeFocus = Reflect.get(prototype, 'focus', el) as HTMLElement['focus'];
  Object.defineProperty(prototype, 'focus', {
    configurable: true,
    enumerable: focusDescriptor.enumerable,
    get(this: HTMLElement) {
      if (!(this instanceof ownerWindow.HTMLElement)) throw new TypeError('Illegal invocation');
      return nativeFocus;
    },
  });

  try {
    el.loading = true;
    await el.updateComplete;
    expect(el.ownerDocument.activeElement?.tagName).to.equal('LR-EXPORT-BUTTON');
  } finally {
    Object.defineProperty(prototype, 'focus', focusDescriptor);
  }
});

it('rejects open state when there is no format menu and emits no show event', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  let shows = 0;
  el.addEventListener('lr-show', () => shows++);
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="menu"]')) == null).to.be.true;
  expect(shows).to.equal(0);
});

it('closes stale open state when formats shrink without a focused menu item', async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside">Outside</button>
      <lr-export-button></lr-export-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-export-button') as LyraExportButton;
  const outside = wrapper.querySelector('#outside') as HTMLButtonElement;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  outside.focus();
  expect(document.activeElement?.id).to.equal('outside');

  el.formats = ['csv'];
  await el.updateComplete;
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
});

it('reflects open as a host attribute so the menu becomes visible', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.hasAttribute('open')).to.be.true;
  const menu = await waitForOpenMenu(el);
  expect(getComputedStyle(menu).visibility).to.equal('visible');
});

it('closes the menu on an outside pointerdown', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('binds outside-pointer dismissal to the adopted owner document', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.formats = ['csv', 'json'];

  try {
    document.body.append(el);
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    frameDocument.body.dispatchEvent(
      new frameWindow.PointerEvent('pointerdown', { bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(el.open).to.be.false;
  } finally {
    el.remove();
    frame.remove();
  }
});

it('keeps a live adopted menu open until an outside pointer in its new owner document dismisses it', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.formats = ['csv', 'json'];

  try {
    document.body.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    await waitUntil(
      () => menuOverlay(el)?.isActive() === true,
      'source-document menu overlay did not activate',
    );

    frameDocument.body.append(frameDocument.adoptNode(el));
    await waitUntil(
      () =>
        el.ownerDocument === frameDocument &&
        el.open &&
        menuOverlay(el)?.isActive() === true,
      'live menu did not rehome after adoption',
    );

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open).to.be.true;

    frameDocument.body.dispatchEvent(
      new frameWindow.PointerEvent('pointerdown', { bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(el.open).to.be.false;
  } finally {
    el.remove();
    frame.remove();
  }
});

it('rescues focus from an iframe-realm menu row when disabled after adoption before first render', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.formats = ['csv', 'json'];
  // Attach Lit's defining-realm stylesheet before adoption without performing a render. The first
  // actual update then creates native controls in the iframe realm.
  const lifecycle = el as unknown as {
    renderRoot: HTMLElement | DocumentFragment;
    createRenderRoot(): ShadowRoot;
  };
  lifecycle.renderRoot = lifecycle.createRenderRoot();
  expect(el.hasUpdated).to.be.false;

  try {
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    await waitForOpenMenu(el);
    const row = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
    row.focus();
    expect(el.shadowRoot!.activeElement === row).to.equal(true);

    el.disabled = true;
    await el.updateComplete;
    expect(frameDocument.activeElement === el).to.equal(true);
  } finally {
    el.remove();
    frame.remove();
  }
});

it('creates built-in export resources and schedules revocation in the adopted owner realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const url = frameWindow.URL;
  const createDescriptor = Object.getOwnPropertyDescriptor(url, 'createObjectURL');
  const revokeDescriptor = Object.getOwnPropertyDescriptor(url, 'revokeObjectURL');
  const clickDescriptor = Object.getOwnPropertyDescriptor(
    frameWindow.HTMLAnchorElement.prototype,
    'click',
  );
  const timerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'setTimeout');
  let ownerBlob = false;
  let clickedAnchor: HTMLAnchorElement | undefined;
  let timerDelay: number | undefined;
  let scheduled: TimerHandler | undefined;
  let revoked = '';
  Object.defineProperty(url, 'createObjectURL', {
    configurable: true,
    value: (blob: Blob) => {
      ownerBlob = blob instanceof frameWindow.Blob;
      return 'blob:owner-realm-export';
    },
  });
  Object.defineProperty(url, 'revokeObjectURL', {
    configurable: true,
    value: (value: string) => {
      revoked = value;
    },
  });
  Object.defineProperty(frameWindow.HTMLAnchorElement.prototype, 'click', {
    configurable: true,
    value(this: HTMLAnchorElement) {
      clickedAnchor = this;
    },
  });
  Object.defineProperty(frameWindow, 'setTimeout', {
    configurable: true,
    value: (handler: TimerHandler, timeout?: number) => {
      scheduled = handler;
      timerDelay = timeout;
      return 1;
    },
  });

  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  const lifecycle = el as unknown as {
    renderRoot: HTMLElement | DocumentFragment;
    createRenderRoot(): ShadowRoot;
  };
  lifecycle.renderRoot = lifecycle.createRenderRoot();
  try {
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();

    expect(ownerBlob).to.be.true;
    expect(clickedAnchor?.ownerDocument === frameDocument).to.equal(true);
    expect(clickedAnchor?.download).to.equal('export.csv');
    expect(timerDelay).to.equal(5000);
    if (typeof scheduled === 'function') scheduled();
    expect(revoked).to.equal('blob:owner-realm-export');
  } finally {
    el.remove();
    if (createDescriptor) Object.defineProperty(url, 'createObjectURL', createDescriptor);
    if (revokeDescriptor) Object.defineProperty(url, 'revokeObjectURL', revokeDescriptor);
    if (clickDescriptor) {
      Object.defineProperty(frameWindow.HTMLAnchorElement.prototype, 'click', clickDescriptor);
    }
    if (timerDescriptor) Object.defineProperty(frameWindow, 'setTimeout', timerDescriptor);
    frame.remove();
  }
});

it('closes on an outside pointerdown even when opened via the `open` property directly', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;

  // Bypasses openMenu()/the trigger click entirely -- `open` is a public,
  // reflect: true property, so setting it directly is valid API surface.
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('closes on Escape and returns focus to the trigger', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect((el.shadowRoot!.activeElement) === (trigger)).to.equal(true);
});

it('closes the menu and returns focus to the trigger after picking a format', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = rows;
  el.columns = columns;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  const menuItem = el.shadowRoot!.querySelector('[part="menu-item"]') as HTMLButtonElement;
  menuItem.click();
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect((el.shadowRoot!.activeElement) === (trigger)).to.equal(true);
});

it('exports JSON and applies the same columns allow-list CSV uses', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ id: 'a', name: 'Alpha', secret: 'shh' }];
  el.columns = columns;
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
  trigger.click();
  await el.updateComplete;

  const menuItems = Array.from(el.shadowRoot!.querySelectorAll('[part="menu-item"]')) as HTMLButtonElement[];
  const jsonButton = menuItems.find((b) => b.textContent?.trim() === 'JSON')!;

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
  const text = await capturedBlob!.text();
  expect(JSON.parse(text)).to.deep.equal([{ id: 'a', name: 'Alpha' }]);
});

it('preserves an own enumerable "__proto__" column in JSON exports', async () => {
  const row = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(row, '__proto__', {
    value: { retained: true },
    enumerable: true,
    writable: true,
    configurable: true,
  });
  row['safe'] = 'value';
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [row];
  el.columns = [
    { key: '__proto__', label: '__proto__' },
    { key: 'safe', label: 'safe' },
  ];
  el.formats = ['json'];
  await el.updateComplete;

  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const complete = oneEvent(el, 'lr-export-complete');
  try {
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    await complete;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }

  const parsed = JSON.parse(await capturedBlob!.text()) as Record<string, unknown>[];
  expect(Object.prototype.hasOwnProperty.call(parsed[0], '__proto__')).to.be.true;
  expect(parsed[0]!['__proto__']).to.deep.equal({ retained: true });
  expect(parsed[0]!['safe']).to.equal('value');
});

it('reports non-serializable built-in JSON data through lr-export-error without throwing or completing', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ id: 'a', count: 10n }];
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
  await el.updateComplete;

  let completed = false;
  el.addEventListener('lr-export-complete', () => (completed = true));
  const errorEvent = oneEvent(el, 'lr-export-error');
  const jsonButton = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')].find(
    (button) => button.textContent?.trim() === 'JSON',
  )!;

  expect(() => jsonButton.click()).to.not.throw();
  const event = await errorEvent;
  expect(event.detail.format).to.equal('json');
  expect(event.detail.error).to.be.instanceOf(Error);
  expect(completed).to.be.false;
});

it('announces export failure through the live region and marks the trigger visibly', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ id: 'a', count: 10n }];
  el.formats = ['csv', 'json'];
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part~="trigger"]') as HTMLButtonElement;
  expect(trigger.getAttribute('part')).to.not.contain('trigger-error');
  trigger.click();
  await el.updateComplete;

  const errorEvent = oneEvent(el, 'lr-export-error');
  const jsonButton = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')].find(
    (button) => button.textContent?.trim() === 'JSON',
  )!;
  jsonButton.click();
  await errorEvent;
  await el.updateComplete;

  expect(trigger.getAttribute('part')).to.contain('trigger-error');
  expect(sinkTexts('polite').length).to.be.greaterThan(0);
});

it('derives CSV columns from the rows own keys when `columns` is left at its default empty array', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [
    { id: 'a', name: 'Alpha' },
    { id: 'b', name: 'Beta' },
  ];
  // `columns` is intentionally left unset (its default `[]`).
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
  const text = await capturedBlob!.text();
  expect(text).to.equal('id,name\r\na,Alpha\r\nb,Beta');
});

it('reflects bom as a boolean attribute, defaulting to false, matching disabled/loading', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  expect(el.bom).to.equal(false);
  expect(el.hasAttribute('bom')).to.be.false;

  el.bom = true;
  await el.updateComplete;
  expect(el.hasAttribute('bom')).to.be.true;

  el.bom = false;
  await el.updateComplete;
  expect(el.hasAttribute('bom')).to.be.false;
});

it('closes the menu, returns focus and clears an earlier failure when lr-export-request is prevented', async () => {
  const el = (await fixture(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`)) as LyraExportButton;
  el.getRows = () => {
    throw new Error('boom');
  };
  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  const firstError = oneEvent(el, 'lr-export-error');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="menu-item"]')!.click();
  await firstError;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="trigger-error"]') !== null).to.equal(true);

  el.open = true;
  await el.updateComplete;
  await waitForOpenMenu(el);
  const item = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')[1]!;
  item.focus();
  let observedOpenDuringEvent: boolean | undefined;
  el.addEventListener('lr-export-request', (event) => {
    observedOpenDuringEvent = el.open;
    event.preventDefault();
  }, { once: true });

  item.click();
  await el.updateComplete;
  expect(observedOpenDuringEvent).to.equal(true);
  expect(el.open).to.equal(false);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
  expect(el.shadowRoot!.querySelector('[part~="trigger-error"]') === null).to.equal(true);
});

for (const prevent of [true, false]) {
  it(`leaves focus where a request listener moved it (${prevent ? 'prevented' : 'custom format'})`, async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-export-button .formats=${['csv', { formatId: 'pdf', label: 'PDF' }]}></lr-export-button><input id="target" />
    </div>`);
    const el = root.querySelector<LyraExportButton>('lr-export-button')!;
    el.open = true;
    await el.updateComplete;
    await waitForOpenMenu(el);
    const item = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')[1]!;
    item.focus();
    el.addEventListener('lr-export-request', (event) => {
      root.querySelector<HTMLInputElement>('#target')!.focus();
      if (prevent) event.preventDefault();
    });
    item.click();
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(document.activeElement?.id).to.equal('target');
  });
}
