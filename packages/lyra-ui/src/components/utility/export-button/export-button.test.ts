import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-export-button.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type {
  LyraExportButton,
  LyraExportFormatDescriptor,
} from '../../lr-export-button.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';

const rows = [{ id: 'a', name: 'Alpha' }];
const columns = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name' },
];

/** Spelled via `fromCharCode` rather than a source literal so no invisible character sits in
 *  this file. */
const UTF8_BOM = String.fromCharCode(0xfeff);

/** `Blob.text()` decodes via the WHATWG Encoding Standard's UTF-8 decoder, which -- with its
 *  default `ignoreBOM: false` -- silently *strips* a leading BOM instead of reporting it, so it
 *  cannot tell "no BOM was written" apart from "a BOM was written and then swallowed on read".
 *  Decoding with `ignoreBOM: true` instead surfaces the raw downloaded bytes faithfully. */
function decodeKeepingBom(bytes: ArrayBuffer): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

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

describe('label localization', () => {
  it('defaults the trigger button text to the built-in English "Export"', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Export');
  });

  it('localizes the default trigger label via .strings (exportButtonLabel) when label is left unset', async () => {
    const el = (await fixture(html`
      <lr-export-button .strings=${{ exportButtonLabel: 'Exporter' }}></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Exporter');
  });

  it('centers a short label within the icon-button-size floor instead of dumping slack on the trailing side', async () => {
    const el = (await fixture(html`
      <lr-export-button label="X"></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(getComputedStyle(trigger).justifyContent).to.equal('center');
    const triggerRect = trigger.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(trigger);
    const textRect = range.getBoundingClientRect();
    const leadingGap = textRect.left - triggerRect.left;
    const trailingGap = triggerRect.right - textRect.right;
    expect(Math.abs(leadingGap - trailingGap), 'text is centered, not flush to one side').to.be.at.most(2);
  });

  it('still honors an explicit label attribute when no .strings override applies', async () => {
    const el = (await fixture(
      html`<lr-export-button label="Télécharger"></lr-export-button>`,
    )) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Télécharger');
  });

  it('keeps every explicit label caller-owned, including the old English default and empty text', async () => {
    const el = (await fixture(html`
      <lr-export-button label="Télécharger" .strings=${{ exportButtonLabel: 'Exporter' }}></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Télécharger');

    el.label = 'Export';
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('Export');

    el.label = '';
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('');
    expect(trigger.getAttribute('aria-label')).to.equal('Exporter');
    await expect(el).to.be.accessible();

    el.label = '   ';
    await el.updateComplete;
    expect(el.label).to.equal('   ');
    expect(trigger.textContent!.trim()).to.equal('');
    expect(trigger.getAttribute('aria-label')).to.equal('Exporter');

    el.removeAttribute('label');
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('Exporter');
    expect(trigger.getAttribute('aria-label')).to.equal(null);
  });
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

it('never lets a veto hold the menu open once the component disables itself', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = twoFormats;
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  let hides = 0;
  el.addEventListener('lr-hide', (event) => {
    hides += 1;
    event.preventDefault();
  });
  el.disabled = true;
  await el.updateComplete;
  expect(el.open, 'a self-imposed close is not vetoable').to.be.false;
  expect(hides, 'a self-imposed close does not advertise a lifecycle veto point').to.equal(0);
});

it('makes the menu lifecycle events cancelable', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.formats = twoFormats;
  await el.updateComplete;
  const seen: CustomEvent[] = [];
  el.addEventListener('lr-show', (event) => seen.push(event as CustomEvent));
  el.addEventListener('lr-hide', (event) => seen.push(event as CustomEvent));
  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;
  expect(seen.map((event) => event.type)).to.deep.equal(['lr-show', 'lr-hide']);
  expect(seen.every((event) => event.cancelable)).to.be.true;
});

it('projects format descriptors through own data properties and retains a valid later choice', async () => {
  let getterReads = 0;
  const hostile = {};
  Object.defineProperty(hostile, 'formatId', {
    enumerable: true,
    get() {
      getterReads += 1;
      throw new Error('format getter must not run');
    },
  });
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  let assignmentThrew = false;
  try {
    (el as unknown as { formats: unknown }).formats = [
      hostile,
      { formatId: 'safe', label: 'Safe format' },
    ];
  } catch {
    assignmentThrew = true;
  }
  await el.updateComplete;

  expect(assignmentThrew).to.equal(false);
  expect(getterReads).to.equal(0);
  expect(el.formats).to.deep.equal([{ formatId: 'safe', label: 'Safe format' }]);
});

it('fails closed for a revoked formats array instead of invoking its traps', async () => {
  const { proxy, revoke } = Proxy.revocable(['csv'], {});
  revoke();
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  let assignmentThrew = false;
  try {
    (el as unknown as { formats: unknown }).formats = proxy;
  } catch {
    assignmentThrew = true;
  }
  await el.updateComplete;

  expect(assignmentThrew).to.equal(false);
  expect(el.formats).to.deep.equal([]);
});

it('centers a short menu label inside its live minimum hit target', async () => {
  const el = (await fixture(html`
    <lr-export-button data-lr-theme-scope open style="--lr-transition-fast: 0s" .formats=${['csv', 'json']}></lr-export-button>
  `)) as LyraExportButton;
  const menu = await waitForOpenMenu(el);
  const item = menu.querySelector<HTMLButtonElement>('[part="menu-item"]')!;
  const label = item.querySelector<HTMLElement>('[part="format-label"]')!;
  const itemRect = item.getBoundingClientRect();
  const labelRect = label.getBoundingClientRect();

  expect(Math.abs((labelRect.left + labelRect.width / 2) - (itemRect.left + itemRect.width / 2))).to.be.at.most(1);
  expect(Math.abs((labelRect.top + labelRect.height / 2) - (itemRect.top + itemRect.height / 2))).to.be.at.most(1);
});

it('routes Escape and outside dismissal only to the topmost open export menu', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-export-button id="first" .formats=${['csv', 'json']}></lr-export-button>
      <lr-export-button id="second" .formats=${['csv', 'json']}></lr-export-button>
    </div>
  `);
  const first = wrapper.querySelector('#first') as LyraExportButton;
  const second = wrapper.querySelector('#second') as LyraExportButton;
  const outside = wrapper.querySelector('#outside') as HTMLButtonElement;
  first.open = true;
  second.open = true;
  await Promise.all([first.updateComplete, second.updateComplete]);
  const firstOverlay = menuOverlay(first);
  const secondOverlay = menuOverlay(second);
  expect(firstOverlay?.isActive()).to.equal(true);
  expect(secondOverlay?.isTopmost()).to.equal(true);
  expect(firstOverlay?.isTopmost()).to.equal(false);

  document.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  await Promise.all([first.updateComplete, second.updateComplete]);
  expect(first.open).to.equal(true);
  expect(second.open).to.equal(false);
  expect(firstOverlay?.isActive()).to.equal(true);
  expect(secondOverlay?.isActive()).to.equal(false);
  expect(second.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');

  second.open = true;
  await second.updateComplete;
  outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await Promise.all([first.updateComplete, second.updateComplete]);
  expect(first.open).to.equal(true);
  expect(second.open).to.equal(false);
});

it('uses the adopted owner document for manager-owned Escape dismissal', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = document.createElement('lr-export-button') as LyraExportButton;
  el.formats = ['csv', 'json'];
  const lifecycle = el as unknown as {
    renderRoot: HTMLElement | DocumentFragment;
    createRenderRoot(): ShadowRoot;
  };
  // Construct styles in the source document before adoption; adoptedStyleSheets cannot be shared
  // across documents, while the component must still attach its actual render root in the frame.
  lifecycle.renderRoot = lifecycle.createRenderRoot();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    frameDocument.dispatchEvent(new frameWindow.KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
  } finally {
    el.remove();
    frame.remove();
  }
});

it('keeps a live adopted menu open until Escape in its new owner document dismisses it', async () => {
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

    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.open).to.be.true;

    frameDocument.dispatchEvent(new frameWindow.KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    }));
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
  } finally {
    el.remove();
    frame.remove();
  }
});

describe('lazy row source', () => {
  /** Captures the Blob the built-in download hands to `URL.createObjectURL`. */
  async function captureDownload(el: LyraExportButton, act: () => void): Promise<string> {
    const originalCreateObjectURL = URL.createObjectURL.bind(URL);
    let capturedBlob: Blob | undefined;
    URL.createObjectURL = (blob: Blob) => {
      capturedBlob = blob;
      return originalCreateObjectURL(blob);
    };
    const complete = oneEvent(el, 'lr-export-complete');
    try {
      act();
      await complete;
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
    }
    return capturedBlob ? capturedBlob.text() : '';
  }

  it('reads getRows at export time and exports its result instead of rows', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = [{ id: 'stale', name: 'Stale' }];
    el.columns = columns;
    await el.updateComplete;

    const callsBeforeExport: string[] = [];
    el.addEventListener('lr-export-request', () => callsBeforeExport.push('export-event'));
    let calls = 0;
    el.getRows = () => {
      calls += 1;
      callsBeforeExport.push('get-rows');
      return [{ id: 'fresh', name: 'Fresh' }];
    };
    await el.updateComplete;
    expect(calls, 'getRows is not called before an export runs').to.equal(0);

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(calls).to.equal(1);
    expect(callsBeforeExport).to.deep.equal(['export-event', 'get-rows']);
    expect(text).to.equal('ID,Name\r\nfresh,Fresh');
  });

  it('uses the columns and CSV options selected before the row callback runs', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button delimiter=";" decimal=","></lr-export-button>`);
    el.columns = columns;
    el.getRows = () => {
      el.columns = [{ key: 'other', label: 'Other' }];
      el.delimiter = ',';
      el.decimal = '.';
      el.lineEnding = '\n';
      return [{ id: 2.5, name: 'North' }];
    };
    await el.updateComplete;
    const text = await captureDownload(el, () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click());
    expect(text).to.equal('ID;Name\r\n2,5;North');
  });

  it('derives the column fallback from the lazily supplied rows when columns is unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.getRows = () => [{ lazyKey: 'value' }];
    await el.updateComplete;

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('lazyKey\r\nvalue');
  });

  it('keeps exporting rows unchanged when getRows is left unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = rows;
    el.columns = columns;
    await el.updateComplete;
    expect(el.getRows).to.equal(undefined);

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name\r\na,Alpha');
  });

  it('honours rows assigned late, from inside the cancelable lr-export-request listener', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.columns = columns;
    await el.updateComplete;
    el.addEventListener('lr-export-request', () => {
      el.rows = [{ id: 'late', name: 'Late' }];
    });

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name\r\nlate,Late');
  });

  it('never calls getRows for a vetoed export', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    let calls = 0;
    el.getRows = () => {
      calls += 1;
      return rows;
    };
    el.addEventListener('lr-export-request', (event) => event.preventDefault());
    await el.updateComplete;

    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(calls).to.equal(0);
  });

  it('reports a throwing getRows through lr-export-error without completing', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.getRows = () => {
      throw new Error('no rows available');
    };
    await el.updateComplete;

    let completed = false;
    el.addEventListener('lr-export-complete', () => (completed = true));
    const errorEvent = oneEvent(el, 'lr-export-error');
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    const event = await errorEvent;

    expect(event.detail.format).to.equal('csv');
    expect((event.detail.error as Error).message).to.equal('no rows available');
    expect(completed).to.equal(false);
    await el.updateComplete;
    expect(sinkTexts('polite').length).to.be.greaterThan(0);
  });

  it('drops a row-provider error from an export interrupted by reparenting and accepts a fresh download', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div>
      <lr-export-button></lr-export-button>
      <section></section>
    </div>`);
    const el = parent.querySelector<LyraExportButton>('lr-export-button')!;
    const destination = parent.querySelector('section')!;
    el.columns = columns;
    const trigger = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click();
    const events: string[] = [];
    el.addEventListener('lr-export-error', () => events.push('error'));
    el.addEventListener('lr-export-complete', () => events.push('complete'));
    el.getRows = () => {
      destination.append(el);
      throw new Error('Rows from the old mount are unavailable');
    };
    await el.updateComplete;
    trigger();
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(el.parentElement?.localName).to.equal('section');

    el.getRows = () => [{ id: 'new', name: 'Current rows' }];
    expect(await captureDownload(el, trigger)).to.equal('ID,Name\r\nnew,Current rows');
    expect(events).to.deep.equal(['complete']);
  });

  it('treats a non-array getRows result as no rows rather than throwing', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.columns = columns;
    (el as unknown as { getRows: () => unknown }).getRows = () => 'not-an-array';
    await el.updateComplete;

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name');
  });
});

// `lr-button` exposes its resting and hover paint as public custom properties
// (`--lr-button-hover-color`, `--lr-button-hover-border-color`, ...) layered over private `--_lr-button-*`
// defaults. `lr-export-button` resolved the same nine values, but only through private
// `--_lr-export-button-*` names, so the ONLY way to repaint a trigger was `::part(trigger)` --
// which two consumers independently ended up doing, one of them to undo `appearance="outlined"`
// recolouring its label to `--lr-color-brand` with no neutral escape hatch.
describe('trigger paint custom properties', () => {
  it('themes the trigger text transform and tracking', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button label="Export" style="--lr-export-button-text-transform: uppercase; --lr-export-button-letter-spacing: 2px"></lr-export-button>`);
    const trigger = el.shadowRoot!.querySelector('[part~="trigger"]')!;
    expect(getComputedStyle(trigger).textTransform).to.equal('uppercase');
    expect(getComputedStyle(trigger).letterSpacing).to.equal('2px');
    el.style.removeProperty('--lr-export-button-text-transform');
    el.style.removeProperty('--lr-export-button-letter-spacing');
    expect(getComputedStyle(trigger).textTransform).to.equal('none');
    expect(getComputedStyle(trigger).letterSpacing).to.equal('normal');
  });

  const trigger = (el: LyraExportButton) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;

  it('honors the resting background, color and border properties', async () => {
    const el = (await fixture(html`
      <lr-export-button data-lr-theme-scope
        .rows=${rows}
        .columns=${columns}
        style="--lr-transition-fast: 0s; --lr-export-button-bg: rgb(1, 2, 3); --lr-export-button-color: rgb(4, 5, 6); --lr-export-button-border: rgb(7, 8, 9);"
      ></lr-export-button>
    `)) as LyraExportButton;
    await el.updateComplete;
    const styles = getComputedStyle(trigger(el));
    expect(styles.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(styles.color).to.equal('rgb(4, 5, 6)');
    expect(styles.borderTopColor).to.equal('rgb(7, 8, 9)');
  });

  // The reported case: outlined paints the label `--lr-color-brand` and offers no `variant`
  // opt-out, so a neutral-text outlined trigger was unreachable through documented properties.
  it('lets an author override the outlined appearance back to neutral text', async () => {
    const el = (await fixture(html`
      <lr-export-button data-lr-theme-scope
        appearance="outlined"
        .rows=${rows}
        .columns=${columns}
        style="--lr-transition-fast: 0s; --lr-export-button-color: rgb(11, 22, 33);"
      ></lr-export-button>
    `)) as LyraExportButton;
    await el.updateComplete;
    expect(getComputedStyle(trigger(el)).color).to.equal('rgb(11, 22, 33)');
  });

  it('leaves the appearance defaults untouched when the properties are unset', async () => {
    const plain = (await fixture(html`
      <lr-export-button .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    const outlined = (await fixture(html`
      <lr-export-button appearance="outlined" .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    await Promise.all([plain.updateComplete, outlined.updateComplete]);
    // Not an assertion on specific values -- only that the two appearances still differ, i.e.
    // adding the public layer did not collapse them onto one paint.
    expect(getComputedStyle(trigger(plain)).color)
      .to.not.equal(getComputedStyle(trigger(outlined)).color);
  });

  it('exposes --lr-export-button-gap and --lr-export-button-radius, defaulting to the shared Shadcn tokens', async () => {
    const el = (await fixture(html`
      <lr-export-button .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    const styles = getComputedStyle(trigger(el));
    expect(styles.gap).to.equal('4px');
    expect(styles.borderRadius).to.equal('8px');
  });

  it('retunes the trigger gap and corner radius with no ::part(trigger) rule', async () => {
    const el = (await fixture(html`
      <lr-export-button
        .rows=${rows}
        .columns=${columns}
        style="--lr-export-button-gap: 10px; --lr-export-button-radius: 3px;"
      ></lr-export-button>
    `)) as LyraExportButton;
    const styles = getComputedStyle(trigger(el));
    expect(styles.gap).to.equal('10px');
    expect(styles.borderRadius).to.equal('3px');
  });
});

describe('trigger -bg custom properties and their deprecated -background aliases', () => {
  const trigger = (el: LyraExportButton) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;

  for (const [label, style] of [
    ['canonical --lr-export-button-bg', '--lr-export-button-bg: rgb(1, 2, 3);'],
    [
      'canonical property over the deprecated one',
      '--lr-export-button-background: rgb(9, 9, 9); --lr-export-button-bg: rgb(1, 2, 3);',
    ],
  ] as const) {
    it(`paints the resting trigger fill from the ${label}`, async () => {
      const el = (await fixture(html`
        <lr-export-button data-lr-theme-scope
          .rows=${rows}
          .columns=${columns}
          style=${`--lr-transition-fast: 0s; ${style}`}
        ></lr-export-button>
      `)) as LyraExportButton;
      await el.updateComplete;
      expect(getComputedStyle(trigger(el)).backgroundColor).to.equal('rgb(1, 2, 3)');
    });
  }
});

it('ignores retired rest, hover, and active background tokens in rendered pointer states', async () => {
  const el = (await fixture(html`
    <lr-export-button data-lr-theme-scope
      .rows=${rows}
      .columns=${columns}
      style="--lr-transition-fast: 0s; --lr-export-button-background: rgb(1, 2, 3); --lr-export-button-hover-background: rgb(4, 5, 6); --lr-export-button-active-background: rgb(7, 8, 9)"
    ></lr-export-button>
  `)) as LyraExportButton;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;
  try {
    expect(getComputedStyle(button).backgroundColor).to.not.equal('rgb(1, 2, 3)');
    await hoverUntilMatched(button, 'the export trigger did not receive hover');
    expect(getComputedStyle(button).backgroundColor).to.not.equal('rgb(4, 5, 6)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'));
    expect(getComputedStyle(button).backgroundColor).to.not.equal('rgb(7, 8, 9)');
    await resetMouse();
    el.style.setProperty('--lr-export-button-bg', 'rgb(10, 11, 12)');
    el.style.setProperty('--lr-export-button-hover-bg', 'rgb(13, 14, 15)');
    el.style.setProperty('--lr-export-button-active-bg', 'rgb(16, 17, 18)');
    await el.updateComplete;
    expect(getComputedStyle(button).backgroundColor).to.equal('rgb(10, 11, 12)');
    await hoverUntilMatched(button, 'the export trigger did not receive hover after canonical styling');
    expect(getComputedStyle(button).backgroundColor).to.equal('rgb(13, 14, 15)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'));
    expect(getComputedStyle(button).backgroundColor).to.equal('rgb(16, 17, 18)');
  } finally {
    await resetMouse();
  }
});

it('requests an export before collecting rows and retains the legacy veto event', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  let collections = 0;
  el.getRows = () => { collections++; return rows; };
  const order: string[] = [];
  el.addEventListener('lr-export-request', (event) => {
    order.push('request');
    expect(collections).to.equal(0);
    expect(event.detail).to.deep.equal({ format: 'csv' });
    event.preventDefault();
  });
  el.addEventListener('lr-export-request', () => order.push('legacy'));
  el.addEventListener('lr-export-complete', () => order.push('complete'));
  el.shadowRoot!.querySelector<HTMLButtonElement>('button')!.click();
  expect(order).to.deep.equal(['request', 'legacy']);
  expect(collections).to.equal(0);
});

for (const failure of ['import', 'setup'] as const) {
  it(`closes an unpositioned export menu after ${failure} failure and recovers on the next opening`, async () => {
    const runtime = await import('../../../internal/positioner.js');
    let failed = false;
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => {
      if (failure === 'import' && !failed) {
        failed = true;
        throw new Error('Positioning chunk unavailable');
      }
      return {
        place: (...args) => {
          if (failure === 'setup' && !failed) {
            failed = true;
            throw new Error('Positioning setup unavailable');
          }
          return runtime.placeAnchoredSurface(...args);
        },
        trackRect: runtime.trackRect,
      };
    });
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    const hides: boolean[] = [];
    let exports = 0;
    el.addEventListener('lr-hide', event => { hides.push(event.cancelable); event.preventDefault(); });
    el.addEventListener('lr-export-request', () => { exports++; });
    try {
      await focusByKeyboard(trigger);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => failed && !el.open && el.shadowRoot!.querySelector<HTMLElement>('[part="menu"]')!.hidden,
        'failed placement releases and hides the export menu');
      expect(hides).to.deep.equal([]);
      expect(exports).to.equal(0);
      expect(trigger.getAttribute('aria-expanded')).to.equal('false');

      await focusByKeyboard(trigger);
      await sendKeys({ press: 'Enter' });
      const menu = await waitForOpenMenu(el);
      expect(el.open).to.equal(true);
      expect(menu.hidden).to.equal(false);
      expect(trigger.getAttribute('aria-expanded')).to.equal('true');
      expect(el.shadowRoot!.activeElement === menu.querySelector('[part="menu-item"]')).to.equal(true);
      expect(exports).to.equal(0);
    } finally {
      el.remove();
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }
  });
}

it('paints a plain trigger without an edge at rest, on hover, and while pressed', async () => {
  const el = await fixture<LyraExportButton>(html`
    <lr-export-button appearance="plain" style="--lr-transition-interactive:none" .formats=${['csv', 'json']}></lr-export-button>
  `);
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;
  const style = getComputedStyle(trigger);
  const transparent = 'rgba(0, 0, 0, 0)';
  try {
    expect(el.appearance).to.equal('plain');
    expect(style.backgroundColor).to.equal(transparent);
    expect(style.borderTopColor).to.equal(transparent);
    await hoverUntilMatched(trigger, 'the plain trigger did not receive hover');
    expect(style.backgroundColor).not.to.equal(transparent);
    expect(style.borderTopColor).to.equal(transparent);
    const hoverFill = style.backgroundColor;
    await sendMouse({ type: 'down' });
    await waitUntil(() => trigger.matches(':active'));
    expect(style.backgroundColor).not.to.equal(hoverFill);
    expect(style.borderTopColor).to.equal(transparent);
  } finally {
    await resetMouse();
  }
});

it('keeps an icon-only trigger square and named when its slotted glyph changes', async () => {
  const el = await fixture<LyraExportButton>(html`
    <lr-export-button size="l" icon-only .strings=${{ exportButtonLabel: 'Download data' }}>
      <span slot="icon">↓</span>
    </lr-export-button>
  `);
  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;
  const icon = trigger.querySelector<HTMLSlotElement>('slot[name="icon"]')!;
  expect(icon.assignedElements().length).to.equal(1);
  expect(icon.closest('[aria-hidden]')?.getAttribute('aria-hidden')).to.equal('true');
  expect(trigger.textContent?.trim()).not.to.include('Download data');
  expect(trigger.getAttribute('aria-label')).to.equal('Download data');
  const { width, height } = trigger.getBoundingClientRect();
  expect(width).to.equal(height);
  expect(height).to.be.at.least(24);

  el.querySelector('[slot="icon"]')!.remove();
  await el.updateComplete;
  expect(icon.assignedElements().length).to.equal(0);
  expect(icon.querySelector('svg')?.getAttribute('aria-hidden')).to.equal('true');

  el.setAttribute('aria-label', 'Export report');
  await el.updateComplete;
  expect(trigger.getAttribute('aria-label')).to.equal('Export report');

  el.removeAttribute('aria-label');
  el.removeAttribute('icon-only');
  await el.updateComplete;
  expect(icon.querySelector('svg') === null).to.equal(true);
  expect(trigger.getAttribute('aria-label')).to.equal(null);
  expect(trigger.textContent?.trim()).to.equal('Download data');
});

for (const [format, reconnect] of [['csv', false], ['json', false], ['csv', true]] as const) {
  it(`retires a ${format} export when its request listener ${reconnect ? 'removes and reconnects' : 'removes'} the button`, async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${[format]}></lr-export-button>`);
    const parent = el.parentNode!;
    const observed: string[] = [];
    el.getRows = () => { observed.push('rows'); return rows; };
    el.addEventListener('lr-export-request', () => {
      el.remove();
      if (reconnect) parent.appendChild(el);
    }, { once: true });
    el.addEventListener('lr-export-complete', () => observed.push('complete'));
    el.addEventListener('lr-export-error', () => observed.push('error'));

    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => {
      observed.push('download');
      throw new Error('An obsolete export must not create a download');
    };
    try {
      el.click();
      expect(observed).to.deep.equal([]);
      expect(el.isConnected).to.equal(reconnect);
    } finally {
      URL.createObjectURL = createObjectURL;
    }
  });
}

it('does not export inherited prototype properties as column values', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ id: 'a' }];
  el.columns = [
    { key: 'id', label: 'id' },
    { key: 'constructor', label: 'constructor' },
    { key: 'toString', label: 'toString' },
  ];
  el.formats = ['csv'];
  await el.updateComplete;
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
  expect(await capturedBlob!.text()).to.equal('id,constructor,toString\r\na,,');
});

it('exports class-instance getter values supplied through getRows', async () => {
  class Row {
    constructor(readonly id: string) {}
    get label(): string { return `Row ${this.id}`; }
  }
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.getRows = () => [new Row('a')] as unknown as readonly Record<string, unknown>[];
  el.columns = [{ key: 'id', label: 'id' }, { key: 'label', label: 'label' }];
  el.formats = ['csv'];
  await el.updateComplete;
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
  expect(await capturedBlob!.text()).to.equal('id,label\r\na,Row a');
});

it('describes the native trigger from the host aria-describedby', async () => {
  const wrapper = (await fixture(html`
    <div>
      <span id="export-help">Exports the visible rows</span>
      <lr-export-button aria-describedby="export-help"></lr-export-button>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-export-button') as LyraExportButton;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part~="trigger"]') as HTMLButtonElement;
  await waitUntil(() => (trigger.ariaDescribedByElements?.length ?? 0) > 0, 'host description projected');
  expect(trigger.ariaDescribedByElements!.map((node) => node.id)).to.include('export-help');
});

it('announces each repeated export failure', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['json']}
    .getRows=${() => { throw new Error('Rows unavailable'); }}
    .strings=${{ exportFailed: 'Export failed to save' }}></lr-export-button>`);
  el.click();
  el.click();
  expect(sinkTexts('polite').filter(text => text === 'Export failed to save')).to.have.length(2);
});

it('applies the action hover and pressed colors to the rendered buttons', async () => {
  const el = await fixture<HTMLElement>(html`<lr-export-button .formats=${['csv', 'json']}></lr-export-button>`);
  el.click();
  await waitUntil(() => el.shadowRoot!.querySelector('[part=menu][data-positioned]') !== null);
  el.style.setProperty('--lr-transition-interactive', 'none');
  try {
    for (const [part, token] of [['menu-item', 'menu-item']] as const) {
      const prefix = `--lr-export-button-${token}`;
      el.style.setProperty(`${prefix}-hover-bg`, 'rgb(11, 22, 33)');
      el.style.setProperty(`${prefix}-active-bg`, 'rgb(44, 55, 66)');
      el.style.setProperty(`${prefix}-hover-color`, 'rgb(77, 88, 99)');
      el.style.setProperty(`${prefix}-active-color`, 'rgb(99, 88, 77)');
      const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await hoverUntilMatched(button, part);
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(11, 22, 33)' &&
        getComputedStyle(button).color === 'rgb(77, 88, 99)', part);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(44, 55, 66)' &&
        getComputedStyle(button).color === 'rgb(99, 88, 77)', part);
      await resetMouse();
    }
  } finally {
    await resetMouse();
  }
});

it('uses the configured interaction transition on the trigger and menu options', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button .formats=${['csv', 'json']}
    style="--lr-transition-interactive: background-color 123ms"></lr-export-button>`);
  el.click();
  await el.updateComplete;
  for (const part of ['trigger', 'menu-item']) {
    const button = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!;
    expect(getComputedStyle(button).transitionDuration).to.equal('0.123s');
  }
});

async function exportedCsv(el: LyraExportButton): Promise<string> {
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
  return decodeKeepingBom(await capturedBlob!.arrayBuffer());
}

describe('lr-export-button delimiter and line ending', () => {
  const data = [{ id: 'a;b', name: 'x,y', note: 'q"r' }];
  const cols = [
    { key: 'id', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'note', label: 'Note' },
  ];

  it('keeps the default output (comma, CRLF) unchanged when unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = data;
    el.columns = cols;
    expect(el.delimiter).to.equal(',');
    expect(el.lineEnding).to.equal('\r\n');
    expect(await exportedCsv(el)).to.equal('ID,Name,Note\r\na;b,"x,y","q""r"');
  });

  it('uses a semicolon and quotes only fields containing it', async () => {
    const el = (await fixture(html`<lr-export-button delimiter=";"></lr-export-button>`)) as LyraExportButton;
    el.rows = data;
    el.columns = cols;
    expect(await exportedCsv(el)).to.equal('ID;Name;Note\r\n"a;b";x,y;"q""r"');
  });

  it('accepts the tab alias attribute, literal tab attribute, and literal tab property', async () => {
    const el = (await fixture(html`<lr-export-button delimiter="tab"></lr-export-button>`)) as LyraExportButton;
    expect(el.delimiter).to.equal('\t');
    el.rows = data;
    el.columns = cols;
    expect(await exportedCsv(el)).to.equal('ID\tName\tNote\r\na;b\tx,y\t"q""r"');

    const literal = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    literal.setAttribute('delimiter', '\t');
    expect(literal.delimiter).to.equal('\t');
    literal.rows = data;
    literal.columns = cols;
    expect(await exportedCsv(literal)).to.equal('ID\tName\tNote\r\na;b\tx,y\t"q""r"');
    literal.setAttribute('delimiter', '   ');
    expect(literal.delimiter).to.equal(',');
  });

  it('auto picks semicolon for a comma-decimal locale and comma otherwise', async () => {
    registerLyraLocale('de-x-csv', { ...LYRA_DEFAULT_STRINGS });
    const de = (await fixture(html`<lr-export-button delimiter="auto" lang="de-x-csv"></lr-export-button>`)) as LyraExportButton;
    de.rows = rows;
    de.columns = columns;
    expect(await exportedCsv(de)).to.equal('ID;Name\r\na;Alpha');
    const en = (await fixture(html`<lr-export-button delimiter="auto" lang="en"></lr-export-button>`)) as LyraExportButton;
    en.rows = rows;
    en.columns = columns;
    expect(await exportedCsv(en)).to.equal('ID,Name\r\na,Alpha');
  });

  it('supports lf, literal newline attribute, and crlf line endings and quotes embedded line breaks', async () => {
    const el = (await fixture(html`<lr-export-button line-ending="lf"></lr-export-button>`)) as LyraExportButton;
    expect(el.lineEnding).to.equal('\n');
    el.rows = [{ id: 'a', name: 'l1\nl2' }];
    el.columns = columns;
    expect(await exportedCsv(el)).to.equal('ID,Name\na,"l1\nl2"');
    el.lineEnding = '\r\n';
    expect(await exportedCsv(el)).to.equal('ID,Name\r\na,"l1\nl2"');
    el.setAttribute('line-ending', '\n');
    expect(el.lineEnding).to.equal('\n');
    expect(await exportedCsv(el)).to.equal('ID,Name\na,"l1\nl2"');
    el.setAttribute('line-ending', '   ');
    expect(el.lineEnding).to.equal('\r\n');
  });

  it('still guards formula injection under a custom delimiter', async () => {
    const el = (await fixture(html`<lr-export-button delimiter=";"></lr-export-button>`)) as LyraExportButton;
    el.rows = [{ id: '=1+1', name: 'ok' }];
    el.columns = columns;
    expect(await exportedCsv(el)).to.equal("ID;Name\r\n'=1+1;ok");
  });

  describe('decimal mark', () => {
    const amounts = [{ id: 'a', amount: 1234.5 }, { id: 'b', amount: -12.5 }, { id: 'c', amount: '=1+1' }];
    const amountColumns = [{ key: 'id', label: 'ID' }, { key: 'amount', label: 'Amount' }];
    before(() => registerLyraLocale('fr-FR', { ...LYRA_DEFAULT_STRINGS }));

    async function exported(markup: ReturnType<typeof html>): Promise<{ el: LyraExportButton; csv: string }> {
      const el = (await fixture(markup)) as LyraExportButton;
      el.rows = amounts;
      el.columns = amountColumns;
      return { el, csv: await exportedCsv(el) };
    }

    it('writes the locale decimal comma with the auto delimiter and keeps negatives unguarded', async () => {
      const { el, csv } = await exported(html`<lr-export-button delimiter="auto" lang="fr-FR"></lr-export-button>`);
      expect(el.decimal).to.equal(undefined);
      expect(csv).to.equal("ID;Amount\r\na;1234,5\r\nb;-12,5\r\nc;'=1+1");
    });

    it('keeps the point under an explicit delimiter or an English auto delimiter', async () => {
      expect((await exported(html`<lr-export-button delimiter=";" lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID;Amount\r\na;1234.5\r\nb;-12.5\r\nc;'=1+1");
      expect((await exported(html`<lr-export-button delimiter="auto" lang="en"></lr-export-button>`)).csv)
        .to.equal("ID,Amount\r\na,1234.5\r\nb,-12.5\r\nc,'=1+1");
    });

    it('honors an explicit decimal and quotes a comma decimal under a comma delimiter', async () => {
      const { el, csv } = await exported(html`<lr-export-button decimal="," lang="en"></lr-export-button>`);
      expect(el.decimal).to.equal(',');
      expect(csv).to.equal('ID,Amount\r\na,"1234,5"\r\nb,"-12,5"\r\nc,\'=1+1');
      expect((await exported(html`<lr-export-button delimiter="auto" decimal="." lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID;Amount\r\na;1234.5\r\nb;-12.5\r\nc;'=1+1");
      expect((await exported(html`<lr-export-button delimiter="tab" decimal="auto" lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID\tAmount\r\na\t1234,5\r\nb\t-12,5\r\nc\t'=1+1");
    });

    it('treats a blank, unknown or removed decimal attribute as unset', async () => {
      const { el } = await exported(html`<lr-export-button delimiter="auto" decimal="  AUTO " lang="fr-FR"></lr-export-button>`);
      expect(el.decimal).to.equal('auto');
      el.setAttribute('decimal', 'comma');
      expect(el.decimal).to.equal(undefined);
      el.setAttribute('decimal', '');
      expect(el.decimal).to.equal(undefined);
      el.decimal = '.';
      el.removeAttribute('decimal');
      expect(el.decimal).to.equal(undefined);
      el.decimal = 'bogus' as never;
      expect(await exportedCsv(el)).to.equal("ID;Amount\r\na;1234,5\r\nb;-12,5\r\nc;'=1+1");
    });
  });
});

it('skips collection when a request removes the offered format', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  let collections = 0;
  el.getRows = () => { collections++; return rows; };
  el.addEventListener('lr-export-request', () => { el.formats = ['json']; });
  el.shadowRoot!.querySelector('button')!.click();
  expect(collections).to.equal(0);
});

it('snapshots dense frozen rows and columns through own data descriptors without invoking getters', async () => {
  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  const revocableRows = Proxy.revocable([{ id: 'a' }], {});
  revocableRows.revoke();
  expect(() => {
    (el as unknown as { rows: unknown }).rows = revocableRows.proxy;
  }).to.not.throw();
  expect(el.rows).to.deep.equal([]);

  let rowGetterCalls = 0;
  const rowWithGetter: Record<string, unknown> = { id: 'a' };
  Object.defineProperty(rowWithGetter, 'boom', {
    enumerable: true,
    get() {
      rowGetterCalls += 1;
      throw new Error('row getter must not run');
    },
  });
  const sparseRows = new Array<unknown>(7);
  Object.defineProperty(sparseRows, '1', {
    enumerable: true,
    get() {
      rowGetterCalls += 1;
      throw new Error('row index getter must not run');
    },
  });
  sparseRows[2] = null;
  sparseRows[3] = 42;
  sparseRows[4] = ['nested'];
  sparseRows[5] = rowWithGetter;
  sparseRows[6] = { id: 'b', name: 'Beta' };

  expect(() => {
    (el as unknown as { rows: unknown }).rows = sparseRows;
  }).to.not.throw();
  expect(rowGetterCalls).to.equal(0);
  expect(el.rows).to.deep.equal([{ id: 'a' }, { id: 'b', name: 'Beta' }]);
  expect(Object.hasOwn(el.rows, 0)).to.equal(true);
  expect(Object.isFrozen(el.rows)).to.equal(true);
  expect(Object.isFrozen(el.rows[0])).to.equal(true);

  const revocableColumns = Proxy.revocable([{ key: 'id', label: 'ID' }], {});
  revocableColumns.revoke();
  expect(() => {
    (el as unknown as { columns: unknown }).columns = revocableColumns.proxy;
  }).to.not.throw();
  expect(el.columns).to.deep.equal([]);

  let columnGetterCalls = 0;
  const hostileColumn = {};
  Object.defineProperty(hostileColumn, 'key', {
    enumerable: true,
    get() {
      columnGetterCalls += 1;
      throw new Error('column getter must not run');
    },
  });
  const sparseColumns = new Array<unknown>(6);
  sparseColumns[1] = null;
  sparseColumns[2] = hostileColumn;
  sparseColumns[3] = { key: 'missing-label' };
  sparseColumns[4] = { key: 123, label: 'Bad key' };
  sparseColumns[5] = { key: 'id', label: 'ID' };

  expect(() => {
    (el as unknown as { columns: unknown }).columns = sparseColumns;
  }).to.not.throw();
  expect(columnGetterCalls).to.equal(0);
  // A label-less column keeps its key as the header instead of being dropped.
  expect(el.columns).to.deep.equal([
    { key: 'missing-label', label: 'missing-label' },
    { key: 'id', label: 'ID' },
  ]);
  expect(Object.isFrozen(el.columns)).to.equal(true);
  expect(Object.isFrozen(el.columns[0])).to.equal(true);
});

it('skips sparse holes and non-object entries returned by getRows during CSV and JSON export', async () => {
  const revocableItem = Proxy.revocable({ id: 'revoked' }, {});
  revocableItem.revoke();
  const sparse = new Array<unknown>(6);
  sparse[1] = null;
  sparse[2] = 'primitive';
  sparse[3] = ['array'];
  sparse[4] = revocableItem.proxy;
  sparse[5] = { id: 'a', name: 'Alpha' };

  const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
  el.getRows = () => sparse as readonly Record<string, unknown>[];
  expect(await exportedCsv(el)).to.equal('id,name\r\na,Alpha');

  el.formats = ['json'];
  await el.updateComplete;
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!.click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
  expect(JSON.parse(await capturedBlob!.text())).to.deep.equal([{ id: 'a', name: 'Alpha' }]);
});

describe('lr-export-button large and sparse sources', () => {
  /** A sparse array that throws past 10,000 traps, so an index walk fails the test. */
  function hugeSparse<T extends object>(
    length: number,
    entries: readonly (readonly [number, T])[],
  ): { source: T[]; lookups: () => number } {
    const target: T[] = [];
    target.length = length;
    for (const [index, entry] of entries) target[index] = entry;
    let lookups = 0;
    const count = (): void => {
      if (++lookups > 10_000) throw new Error('unbounded walk');
    };
    return {
      lookups: () => lookups,
      source: new Proxy(target, {
        get: (array, key, receiver) => { count(); return Reflect.get(array, key, receiver); },
        has: (array, key) => { count(); return Reflect.has(array, key); },
        getOwnPropertyDescriptor: (array, key) => { count(); return Reflect.getOwnPropertyDescriptor(array, key); },
        ownKeys: (array) => { count(); return Reflect.ownKeys(array); },
      }),
    };
  }

  it('exports the present entries of a huge sparse getRows result in index order', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    const lazy = hugeSparse(2 ** 32 - 1, [[2 ** 32 - 2, { id: 'd' }], [3, { id: 'c' }]]);
    el.getRows = () => lazy.source;
    let failed = 0;
    el.addEventListener('lr-export-error', () => failed++);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!.click();
    expect(failed, 'the walk stays within its budget').to.equal(0);
    expect(await exportedCsv(el)).to.equal('id\r\nc\r\nd');
    expect(lazy.lookups()).to.be.lessThan(10_000);
  });

  it('snapshots the present entries of huge sparse rows and columns in index order', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    // Snapshots swallow trap errors, so this length stays short enough for an index walk to finish and fail.
    const length = 3_000_000;
    const data = hugeSparse(length, [[length - 1, { id: 'b', name: 'Beta' }], [3, { id: 'a', name: 'Alpha' }]]);
    const heads = hugeSparse(length, [[length - 1, { key: 'id', label: 'ID' }], [7, { key: 'name', label: 'Name' }]]);
    el.rows = data.source;
    el.columns = heads.source;
    expect([data.lookups() < 10_000, heads.lookups() < 10_000]).to.deep.equal([true, true]);
    expect(await exportedCsv(el)).to.equal('Name,ID\r\nAlpha,a\r\nBeta,b');
  });

  it('exports every row of a dense source longer than the indexed walk', async function () {
    this.timeout(20_000);
    const length = 1_000_002;
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    const row = { id: 1 };
    const dense = Array.from({ length }, (_, index) => index === length - 1 ? { id: 2 } : row);
    el.getRows = () => dense;
    const csv = await exportedCsv(el);
    expect(csv.length).to.equal('id'.length + length * '\r\n1'.length);
    expect(csv.endsWith('\r\n1\r\n2')).to.equal(true);
  });

  it('keeps the column policy read before getRows reassigns columns', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    (el as unknown as { columns: unknown }).columns = [{ label: 'no key' }];
    el.getRows = () => {
      el.columns = [{ key: 'id', label: 'ID' }];
      return [{ id: 'a', secret: 'x' }];
    };
    expect(await exportedCsv(el), 'an unusable allow-list still exports no field').to.not.include('secret');
    expect(await exportedCsv(el)).to.equal('ID\r\na');
  });
});

// The menu fades in over --lr-transition-fast; closing mid-fade reverses a running transition,
// whose interrupted end/cancel event is the component's to ignore, not this test's subject. Each
// close below therefore starts from a fully settled open menu.
async function waitForSettledOpenMenu(el: LyraExportButton): Promise<HTMLElement> {
  const menu = await waitForOpenMenu(el);
  await waitUntil(() => menu.getAnimations().length === 0, 'menu open fade did not settle', { timeout: 3000 });
  return menu;
}

it('cancels the pending menu hide transition wait on reopen, disconnect, and adoption', async () => {
  const el = await fixture<LyraExportButton>(
    html`<lr-export-button data-lr-theme-scope open .formats=${['csv', 'json']} style="--lr-transition-fast: 750ms"></lr-export-button>`,
  );
  const menu = await waitForSettledOpenMenu(el);
  let activeTransitionEnd = 0;
  let totalTransitionEnd = 0;
  const activeTimers = new Set<number>();
  const originalAdd = menu.addEventListener.bind(menu);
  const originalRemove = menu.removeEventListener.bind(menu);
  const originalSetTimeout = window.setTimeout.bind(window);
  const originalClearTimeout = window.clearTimeout.bind(window);

  menu.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === 'transitionend') {
      activeTransitionEnd += 1;
      totalTransitionEnd += 1;
    }
    return originalAdd(type, listener, options);
  }) as typeof menu.addEventListener;
  menu.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
    if (type === 'transitionend') activeTransitionEnd -= 1;
    return originalRemove(type, listener, options);
  }) as typeof menu.removeEventListener;
  window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = originalSetTimeout(handler, timeout, ...args);
    if (timeout === 800) activeTimers.add(id);
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((id?: number) => {
    if (typeof id === 'number') activeTimers.delete(id);
    return originalClearTimeout(id);
  }) as typeof window.clearTimeout;

  try {
    const host = el.parentElement!;

    el.open = false;
    await waitUntil(() => totalTransitionEnd === 1 && activeTransitionEnd === 1, 'close registered hide settle');
    expect(activeTimers.size).to.equal(1);

    el.open = true;
    await el.updateComplete;
    expect(activeTransitionEnd).to.equal(0);
    expect(activeTimers.size).to.equal(0);

    await waitForSettledOpenMenu(el);
    el.open = false;
    await waitUntil(() => totalTransitionEnd === 2 && activeTransitionEnd === 1, 'second close registered hide settle');
    expect(activeTimers.size).to.equal(1);

    el.remove();
    expect(activeTransitionEnd).to.equal(0);
    expect(activeTimers.size).to.equal(0);

    host.append(el);
    el.open = true;
    await waitForSettledOpenMenu(el);
    el.open = false;
    await waitUntil(() => totalTransitionEnd === 3 && activeTransitionEnd === 1, 'third close registered hide settle');
    expect(activeTimers.size).to.equal(1);

    el.adoptedCallback();
    expect(activeTransitionEnd).to.equal(0);
    expect(activeTimers.size).to.equal(0);
  } finally {
    menu.addEventListener = originalAdd;
    menu.removeEventListener = originalRemove;
    window.setTimeout = originalSetTimeout;
    window.clearTimeout = originalClearTimeout;
  }
});

it('paints high-contrast hover and active indicators on triggers and menu items under forced colors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-export-button data-lr-theme-scope
        id="default"
        .formats=${['csv', 'json']}
        style="--lr-transition-interactive: none; --lr-transition-fast: 0s"
      ></lr-export-button>
      <lr-export-button data-lr-theme-scope
        id="plain"
        appearance="plain"
        .formats=${['csv', 'json']}
        style="--lr-transition-interactive: none; --lr-transition-fast: 0s"
      ></lr-export-button>
    </div>
  `);
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'Highlight';
  probe.style.color = 'HighlightText';
  wrapper.append(probe);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const highlightBg = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;

    for (const id of ['default', 'plain'] as const) {
      const el = wrapper.querySelector<LyraExportButton>(`#${id}`)!;
      const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;
      await hoverUntilMatched(trigger, `${id} trigger hover`);
      await waitUntil(
        () =>
          getComputedStyle(trigger).backgroundColor === highlightBg &&
          getComputedStyle(trigger).color === highlightText &&
          getComputedStyle(trigger).outlineStyle === 'solid',
        `${id} trigger forced-colors hover`,
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(trigger).outlineStyle === 'double',
        `${id} trigger forced-colors active`,
      );
      await resetMouse();
    }

    const menuHost = wrapper.querySelector<LyraExportButton>('#default')!;
    menuHost.open = true;
    await menuHost.updateComplete;
    await waitForOpenMenu(menuHost);
    const item = menuHost.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="menu-item"]')[1]!;
    await hoverUntilMatched(item, 'menu-item hover');
    await waitUntil(
      () =>
        getComputedStyle(item).backgroundColor === highlightBg &&
        getComputedStyle(item).color === highlightText &&
        getComputedStyle(item).outlineStyle === 'solid',
      'menu-item forced-colors hover',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(item).outlineStyle === 'double',
      'menu-item forced-colors active',
    );
  } finally {
    await resetMouse();
    probe.remove();
    await setForcedColors('none');
  }
});

it('renders no template whitespace under inherited white-space: pre', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="white-space: pre">
      <lr-export-button data-lr-theme-scope
        open
        .formats=${['csv', { formatId: 'json', label: 'JSON', description: 'Records' }]}
        style="--lr-transition-fast: 0s"
      ></lr-export-button>
    </div>
  `);
  const el = wrapper.querySelector<LyraExportButton>('lr-export-button')!;
  const menu = await waitForOpenMenu(el);
  menu.style.whiteSpace = 'pre';
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});

async function exportJson(el: LyraExportButton): Promise<unknown> {
  const originalCreateObjectURL = URL.createObjectURL.bind(URL);
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return originalCreateObjectURL(blob);
  };
  const completeEvent = oneEvent(el, 'lr-export-complete');
  try {
    (el.shadowRoot!.querySelector('button') as HTMLButtonElement).click();
    await completeEvent;
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
  return JSON.parse(await capturedBlob!.text());
}

it('keeps a label-less column as an allow-list entry headed by its key', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ name: 'Alpha', secret: 'hidden' }];
  el.columns = [{ key: 'name' } as unknown as { key: string; label: string }];
  el.formats = ['json'];
  await el.updateComplete;

  expect(el.columns.map((column) => [column.key, column.label])).to.deep.equal([['name', 'name']]);
  expect(await exportJson(el)).to.deep.equal([{ name: 'Alpha' }]);
});

it('exports no fields when every configured column is unusable instead of every row key', async () => {
  const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
  el.rows = [{ name: 'Alpha', secret: 'hidden' }];
  el.columns = [{ key: 42 }, null] as unknown as { key: string; label: string }[];
  el.formats = ['json'];
  await el.updateComplete;

  expect(el.columns).to.deep.equal([]);
  expect(await exportJson(el)).to.deep.equal([{}]);
});
