import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-export-button.js';
import type { LyraExportButton } from '../../lr-export-button.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import { rows, columns, exportedCsv } from '../../../../test/export-button-fixtures.js';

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

const twoFormats = [
  { formatId: 'csv', label: 'CSV' },
  { formatId: 'json', label: 'JSON' },
] as unknown as LyraExportButton['formats'];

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
    const menu = await waitForOpenMenu(el);
    menu.querySelector<HTMLElement>('[part="menu-item"]')!.focus();
    await waitUntil(() => frameDocument.hasFocus(), 'frame document did not receive focus');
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

    const menu = await waitForOpenMenu(el);
    menu.querySelector<HTMLElement>('[part="menu-item"]')!.focus();
    await waitUntil(() => frameDocument.hasFocus(), 'frame document did not receive focus');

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

it('names the native trigger from the host aria-labelledby, and falls back to its own name', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <span id="export-name">Export the sales results</span><span id="export-help">Exports the visible rows</span>
    <lr-export-button aria-labelledby="export-name" aria-describedby="export-help"></lr-export-button>
  </div>`);
  const el = wrapper.querySelector<LyraExportButton>('lr-export-button')!;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;
  const ids = (name: 'ariaLabelledByElements' | 'ariaDescribedByElements'): string[] => (trigger[name] ?? []).map((node) => node.id);
  await waitUntil(() => ids('ariaLabelledByElements').length > 0, 'host name projected');
  expect(ids('ariaLabelledByElements')).to.deep.equal(['export-name']);
  expect(ids('ariaDescribedByElements')).to.include('export-help');
  await expect(el).to.be.accessible();
  el.remove();
  wrapper.append(el);
  expect(ids('ariaLabelledByElements')).to.deep.equal(['export-name']);
  el.removeAttribute('aria-labelledby');
  await waitUntil(() => ids('ariaLabelledByElements').length === 0, 'host name released');
  expect(trigger.textContent!.trim()).to.equal('Export');
  expect(ids('ariaDescribedByElements')).to.include('export-help');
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
        () =>
          getComputedStyle(trigger).outlineStyle === 'double' &&
          getComputedStyle(trigger).outlineColor === highlightText,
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
      () =>
        getComputedStyle(item).outlineStyle === 'double' &&
        getComputedStyle(item).outlineColor === highlightText,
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
