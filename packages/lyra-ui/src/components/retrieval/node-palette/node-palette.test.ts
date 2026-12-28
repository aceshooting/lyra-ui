import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { countCalls } from '../../../../test/scale-budgets.js';
import { probeTimers } from '../../../../test/timer-probe.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-node-palette.js';
import '../../../translations/tr/retrieval.js';
import '../../../translations/tr/shared.js';
import type {
  LyraNodePalette,
  LyraNodePaletteEventMap,
  LyraPaletteItem,
} from '../../lr-node-palette.js';
import { FLOW_PALETTE_MIME_TYPE } from '../../lr-flow-canvas.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

function sinkElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

const items: LyraPaletteItem[] = [
  {
    type: 'http-request',
    label: 'HTTP Request',
    category: 'Data',
    keywords: ['fetch', 'api'],
  },
  { type: 'transform', label: 'Transform', category: 'Data' },
  { type: 'email', label: 'Send Email', category: 'Actions', disabled: true },
  { type: 'webhook', label: 'Webhook', category: 'Actions' },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'nodePaletteLabel',
  'search',
  'nodePalettePlaceholder',
  'nodePaletteDragHint',
  'clear',
]);
it('filters from the search field without collecting the old row elements for focus repair', async () => {
  const el = await fixture<LyraNodePalette>(html`<lr-node-palette .items=${items}></lr-node-palette>`);
  const input = el.shadowRoot!.querySelector('input')!;
  await focusByKeyboard(input);
  const probe = countCalls(el as unknown as { itemElements(): HTMLElement[] }, 'itemElements');
  try {
    input.value = 'API';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(1);
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
    expect(probe.calls).to.equal(0);
  } finally {
    probe.restore();
  }
});

it('defaults to empty items and an unset label', async () => {
  const el = (await fixture(
    html`<lr-node-palette></lr-node-palette>`
  )) as LyraNodePalette;
  expect(el.items).to.deep.equal([]);
  expect(el.label).to.be.undefined;
});

it('renders an empty item collection as a disabled listbox option', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${[]}></lr-node-palette>`
  )) as LyraNodePalette;
  const empty = el.shadowRoot!.querySelector('[part="empty"]');

  expect(empty?.getAttribute('role')).to.equal('option');
  expect(empty?.getAttribute('aria-selected')).to.equal('false');
  expect(empty?.getAttribute('aria-disabled')).to.equal('true');
  expect(
    el.shadowRoot!.querySelectorAll('[role="listbox"] > *:not([role])').length
  ).to.equal(0);
  await expect(el).to.be.accessible();
});

it('uses the localized listbox fallback for blank labels without changing raw label readback', async () => {
  const el = (await fixture(
    html`<lr-node-palette
      .items=${items}
      .strings=${{ nodePaletteLabel: 'Localized palette' }}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const listbox = el.shadowRoot!.querySelector('[role="listbox"]')!;

  el.label = '';
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');

  el.label = ' \t ';
  await el.updateComplete;
  expect(el.label).to.equal(' \t ');
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');

  el.strings = { nodePaletteLabel: 'Updated palette' };
  await el.updateComplete;
  expect(listbox.getAttribute('aria-label')).to.equal('Updated palette');
  await expect(el).to.be.accessible();
});

it('uses a direct accessibleLabel for the actual listbox without reflecting a host aria-label', async () => {
  const el = document.createElement('lr-node-palette') as LyraNodePalette;
  el.items = items;
  el.strings = { nodePaletteLabel: 'Localized palette' };
  el.accessibleLabel = 'Before connection';
  expect(el.hasAttribute('aria-label')).to.equal(false);

  document.body.append(el);
  try {
    await el.updateComplete;
    const listbox = el.shadowRoot!.querySelector('[role="listbox"]')!;
    expect(listbox.getAttribute('aria-label')).to.equal('Before connection');
    expect(el.hasAttribute('aria-label')).to.equal(false);

    el.accessibleLabel = 'After connection';
    await el.updateComplete;
    expect(listbox.getAttribute('aria-label')).to.equal('After connection');
    expect(el.hasAttribute('aria-label')).to.equal(false);

    el.accessibleLabel = null;
    await el.updateComplete;
    expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');
  } finally {
    el.remove();
  }
});

it('keeps dynamic authored host naming distinct from the listbox label', async () => {
  const el = (await fixture(
    html`<lr-node-palette
      .items=${items}
      .strings=${{ nodePaletteLabel: 'Localized palette' }}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const listbox = el.shadowRoot!.querySelector('[role="listbox"]')!;
  el.accessibleLabel = 'Direct listbox name';
  await el.updateComplete;
  expect(listbox.getAttribute('aria-label')).to.equal('Direct listbox name');
  expect(el.hasAttribute('aria-label')).to.equal(false);

  el.setAttribute('aria-label', 'Automation blocks');
  await el.updateComplete;
  expect(el.accessibleLabel).to.equal('Automation blocks');
  expect(el.getAttribute('aria-label')).to.equal('Automation blocks');
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(true);
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');

  el.setAttribute('aria-label', 'Revised blocks');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised blocks');
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(listbox.getAttribute('aria-label')).to.equal('Localized palette');
});

it('falls back to the localized listbox label when the host names itself but the palette label stays unset', async () => {
  const el = (await fixture(
    html`<lr-node-palette
      aria-label="Host name"
      .items=${items}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  expect(el.label).to.be.undefined;
  const listbox = el.shadowRoot!.querySelector('[role="listbox"]')!;
  // The authored host label remains on the host, while the semantic listbox receives its own
  // localized fallback.
  expect(listbox.getAttribute('aria-label') === 'Node palette').to.equal(true);
});

it('renders one item per entry, grouped by category in first-appearance order', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const headers = el.shadowRoot!.querySelectorAll('[part="group-header"]');
  expect(Array.from(headers).map((h) => h.textContent?.trim())).to.deep.equal([
    'Data',
    'Actions',
  ]);
  expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(4);
  const groups = [...el.shadowRoot!.querySelectorAll('[role="group"]')];
  expect(groups.length).to.equal(2);
  expect(groups[0]!.getAttribute('aria-labelledby')).to.equal(headers[0]!.id);
});

it('filters on label, keywords, and category, case-folded', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'API';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const labels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="item-label"]')
  ).map((n) => n.textContent);
  expect(labels).to.deep.equal(['HTTP Request']);
});

it('renders nodePaletteEmpty when the filter matches nothing', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'nonexistent';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal(
    'No matching nodes.'
  );
  const empty = el.shadowRoot!.querySelector('[part="empty"]');
  expect(empty?.getAttribute('role')).to.equal('option');
  expect(empty?.getAttribute('aria-selected')).to.equal('false');
  expect(empty?.getAttribute('aria-disabled')).to.equal('true');
  await expect(el).to.be.accessible();
  expect(
    el.shadowRoot!.querySelectorAll('[role="listbox"] > *:not([role])').length
  ).to.equal(0);
});

it('drops empty and whitespace-only item labels while retaining a valid neighbor', async () => {
  const el = (await fixture(html`
    <lr-node-palette
      .items=${[
        { type: 'empty', label: '' },
        { type: 'blank', label: '   ' },
        { type: 'valid', label: 'Valid node' },
      ]}
    ></lr-node-palette>
  `)) as LyraNodePalette;
  await el.updateComplete;

  const rendered = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  expect(rendered.length).to.equal(1);
  expect(rendered[0]!.textContent?.trim()).to.equal('Valid node');
  await expect(el).to.be.accessible();
});

it('treats a non-array items value as empty and omits malformed rows before a valid item', async () => {
  const el = await fixture<LyraNodePalette>(
    html`<lr-node-palette></lr-node-palette>`
  );

  (el as unknown as { items: unknown }).items = null;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;

  (el as unknown as { items: unknown }).items = [
    null,
    { type: 'missing-label' },
    { type: 'bad-keywords', label: 'Bad', keywords: {} },
    { type: 'valid', label: 'Valid node' },
  ];
  await el.updateComplete;
  const rendered = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  expect(rendered.map((item) => item.textContent?.trim())).to.deep.equal([
    'Valid node',
  ]);
});

it('projects admitted item fields once from own data descriptors without invoking accessors', async () => {
  let unsafeReads = 0;
  const accessorBacked = Object.create(null) as LyraPaletteItem;
  Object.defineProperties(accessorBacked, {
    type: { configurable: true, enumerable: true, value: 'unsafe' },
    label: { configurable: true, enumerable: true, value: 'Unsafe' },
    category: {
      configurable: true,
      enumerable: true,
      get: () => {
        unsafeReads += 1;
        throw new Error('the palette must not invoke source accessors');
      },
    },
  });
  const source: LyraPaletteItem = {
    type: 'alpha',
    label: 'Alpha',
    category: 'Data',
    keywords: ['first'],
  };
  const el = (await fixture(
    html`<lr-node-palette .items=${[accessorBacked, source]}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  expect(unsafeReads).to.equal(0);
  expect(
    Array.from(el.shadowRoot!.querySelectorAll('[part="item-label"]')).map(
      (item) => item.textContent
    )
  ).to.deep.equal(['Alpha']);

  let sourceReads = 0;
  Object.defineProperty(source, 'label', {
    configurable: true,
    get: () => {
      sourceReads += 1;
      throw new Error('admitted sources must stay opaque after projection');
    },
  });
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'alpha';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;

  expect(sourceReads).to.equal(0);
  expect(
    Array.from(el.shadowRoot!.querySelectorAll('[part="item-label"]')).map(
      (item) => item.textContent
    )
  ).to.deep.equal(['Alpha']);
  await expect(el).to.be.accessible();
});

it('emits the original admitted item object rather than a copied event detail', async () => {
  const source: LyraPaletteItem = { type: 'source', label: 'Source' };
  const el = (await fixture(
    html`<lr-node-palette .items=${[source]}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  let selected: LyraPaletteItem | undefined;
  el.addEventListener('lr-select', (event) => {
    selected = (event as LyraNodePaletteEventMap['lr-select']).detail.item;
  });

  (el.shadowRoot!.querySelector('[part="item"]') as HTMLElement).click();
  expect(selected === source).to.equal(true);
});

it('ArrowDown from the search field moves real DOM focus to the first enabled item', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  await focusByKeyboard(input);
  const composing = new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 229, bubbles: true, cancelable: true });
  input.dispatchEvent(composing);
  expect(composing.defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.activeElement === input).to.equal(true);
  input.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await waitUntil(
    () => el.shadowRoot!.activeElement?.getAttribute('part') === 'item'
  );
  expect((el.shadowRoot!.activeElement as HTMLElement).textContent).to.include(
    'HTTP Request'
  );
});

it('ArrowUp from the first item returns focus to the search field', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const firstItem = el.shadowRoot!.querySelector(
    '[part="item"]'
  ) as HTMLElement;
  await focusByKeyboard(firstItem);
  firstItem.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      bubbles: true,
      cancelable: true,
    })
  );
  // Deriving safe primitives (tagName + part attribute) instead of comparing DOM Element
  // references directly -- a direct `.to.equal()` of two live nodes would, on a future
  // regression where focus lands somewhere else, throw DataCloneError while
  // @web/test-runner-mocha serializes the failure via structuredClone, silently hanging the
  // whole test session instead of failing this one assertion normally.
  expect(el.shadowRoot!.activeElement?.tagName).to.equal('INPUT');
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('search');
});

it('ArrowUp from a non-first item moves real focus to its predecessor, not the search field', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  // rovingIndex 1 -- "Transform", the second enabled row.
  const second =
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')[1]!;
  await focusByKeyboard(second);
  second.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowUp',
      bubbles: true,
      cancelable: true,
    })
  );
  await waitUntil(
    () =>
      el.shadowRoot!.activeElement?.textContent?.includes('HTTP Request') ??
      false
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('HTTP Request');
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('item');
});

it('Enter on an item emits lr-palette-place and lr-select with the same type/item', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  let placeDetail: { type: string } | undefined;
  let selectDetail: { item: LyraPaletteItem } | undefined;
  el.addEventListener(
    'lr-palette-place',
    (e) => (placeDetail = (e as CustomEvent).detail)
  );
  el.addEventListener(
    'lr-select',
    (e) => (selectDetail = (e as CustomEvent).detail)
  );
  (el.shadowRoot!.querySelector('[part="item"]') as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
  );
  expect(placeDetail).to.deep.equal({ type: 'http-request' });
  expect(selectDetail?.item.type).to.equal('http-request');
});

it('Space on a focused item also places it, matching Enter', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  let placeDetail: { type: string } | undefined;
  el.addEventListener(
    'lr-palette-place',
    (e) => (placeDetail = (e as CustomEvent).detail)
  );
  (el.shadowRoot!.querySelector('[part="item"]') as HTMLElement).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    })
  );
  expect(placeDetail).to.deep.equal({ type: 'http-request' });
});

it('click on an item emits the same pair of events', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  let fired = false;
  el.addEventListener('lr-palette-place', () => (fired = true));
  (el.shadowRoot!.querySelector('[part="item"]') as HTMLElement).click();
  expect(fired).to.be.true;
});

it('a disabled item is not draggable, not roving-focusable, and does not place on click', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const disabledItem = el.shadowRoot!.querySelectorAll(
    '[part="item"]'
  )[2] as HTMLElement; // "Send Email"
  expect(disabledItem.getAttribute('draggable')).to.equal('false');
  expect(disabledItem.getAttribute('tabindex')).to.equal('-1');
  expect(disabledItem.hasAttribute('aria-describedby')).to.be.false;
  let fired = false;
  el.addEventListener('lr-palette-place', () => (fired = true));
  disabledItem.click();
  expect(fired).to.be.false;
});

it('steps over disabled rows when moving focus through the enabled roving list', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  const second =
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')[1]!;
  await focusByKeyboard(second);
  second.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.textContent).to.contain('Webhook');
});

it('moves focus via ArrowDown/Home/End through the exact filtered+categorized roving order', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'e';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;

  // Matches "HTTP Request" (label/keyword), "Send Email" (label, but disabled), and "Webhook"
  // (label); "Transform" matches nothing. The roving order below must skip the disabled match
  // entirely -- this exercises filtered() -> categorized() -> rovingList() together, the exact
  // chain now cached once per update cycle.
  const labels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="item-label"]')
  ).map((n) => n.textContent);
  expect(labels).to.deep.equal(['HTTP Request', 'Send Email', 'Webhook']);

  input.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await waitUntil(
    () => el.shadowRoot!.activeElement?.getAttribute('part') === 'item'
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('HTTP Request');

  el.shadowRoot!.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'End',
      bubbles: true,
      cancelable: true,
    })
  );
  await waitUntil(
    () =>
      el.shadowRoot!.activeElement?.textContent?.includes('Webhook') ?? false
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('Webhook');

  el.shadowRoot!.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Home',
      bubbles: true,
      cancelable: true,
    })
  );
  await waitUntil(
    () =>
      el.shadowRoot!.activeElement?.textContent?.includes('HTTP Request') ??
      false
  );
  expect(el.shadowRoot!.activeElement?.textContent).to.include('HTTP Request');
});

it('ArrowDown from the search field is a no-op when an active filter matches nothing', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'nonexistent';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await focusByKeyboard(input);
  // Exercises the `lastRenderedRovingList.length === 0` early-return in onFieldKeyDown -- the
  // cached field must reflect the just-rendered (empty) filtered/categorized state, not a stale
  // pre-filter list.
  input.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.tagName).to.equal('INPUT');
});

it('assigns same-object duplicate entries distinct roving positions', async () => {
  const duplicate: LyraPaletteItem = { type: 'duplicate', label: 'Duplicate' };
  const el = (await fixture(
    html`<lr-node-palette .items=${[duplicate, duplicate]}></lr-node-palette>`
  )) as LyraNodePalette;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  expect(rows.map((row) => row.getAttribute('tabindex'))).to.deep.equal([
    '0',
    '-1',
  ]);

  await focusByKeyboard(rows[0]!);
  rows[0]!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
  );
  await waitUntil(
    () => rows.indexOf(el.shadowRoot!.activeElement as HTMLElement) === 1
  );
  expect(rows.indexOf(el.shadowRoot!.activeElement as HTMLElement)).to.equal(1);
  expect(rows.map((row) => row.getAttribute('tabindex'))).to.deep.equal([
    '-1',
    '0',
  ]);
});

it('keeps roving state and real focus on a surviving item across reorder, then transfers it on shrink', async () => {
  const first: LyraPaletteItem = { type: 'first', label: 'First' };
  const second: LyraPaletteItem = { type: 'second', label: 'Second' };
  const third: LyraPaletteItem = { type: 'third', label: 'Third' };
  const el = (await fixture(
    html`<lr-node-palette .items=${[first, second, third]}></lr-node-palette>`
  )) as LyraNodePalette;
  const initialRows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  await focusByKeyboard(initialRows[1]!);
  await el.updateComplete;
  expect(initialRows.map((row) => row.getAttribute('tabindex'))).to.deep.equal([
    '-1',
    '0',
    '-1',
  ]);

  el.items = [third, first, second];
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(el.shadowRoot!.activeElement?.textContent).to.contain('Second');
  expect(
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].map(
      (row) => row.getAttribute('tabindex')
    )
  ).to.deep.equal(['-1', '-1', '0']);

  el.items = [third, first];
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(el.shadowRoot!.activeElement?.textContent).to.contain('First');
  expect(
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')].map(
      (row) => row.getAttribute('tabindex')
    )
  ).to.deep.equal(['-1', '0']);
});

it('preserves focus on the correct occurrence of a same-object duplicate across a reorder', async () => {
  const dup: LyraPaletteItem = { type: 'dup', label: 'Dup' };
  const other: LyraPaletteItem = { type: 'other', label: 'Other' };
  const el = (await fixture(
    html`<lr-node-palette .items=${[dup, dup, other]}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  await focusByKeyboard(rows[1]!); // the *second* occurrence of dup
  await el.updateComplete;

  el.items = [other, dup, dup];
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));

  // Focus must follow the second occurrence of dup (now at index 2), not just any dup.
  const newRows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  expect(newRows.indexOf(el.shadowRoot!.activeElement as HTMLElement)).to.equal(
    2
  );
  expect(newRows.map((row) => row.getAttribute('tabindex'))).to.deep.equal([
    '-1',
    '-1',
    '0',
  ]);
});

it('moves focus to the search field when items shrink to none while an item has real focus', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const firstItem = el.shadowRoot!.querySelector(
    '[part="item"]'
  ) as HTMLElement;
  await focusByKeyboard(firstItem);
  await el.updateComplete;

  el.items = [];
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement?.tagName).to.equal('INPUT');
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('search');
});

it('focuses the search field as an interim fallback when the preserved item cannot be found among the previous elements, then the roving-position follow-up takes over', async () => {
  const original: LyraPaletteItem[] = [
    { type: 'a', label: 'Alpha' },
    { type: 'b', label: 'Beta' },
    { type: 'c', label: 'Gamma' },
  ];
  const el = (await fixture(
    html`<lr-node-palette .items=${original}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  await focusByKeyboard(rows[1]!); // "Beta"
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  let inputFocused = false;
  input.addEventListener('focus', () => (inputFocused = true));

  // A completely disjoint items array: nothing in the new roving list can be matched back to
  // any previously-rendered DOM element, so the survivingOldElement lookup misses and the code
  // falls back to focusing the search field as an interim step.
  const disjoint: LyraPaletteItem[] = [
    { type: 'x', label: 'Xi' },
    { type: 'y', label: 'Yo' },
    { type: 'z', label: 'Zed' },
  ];
  el.items = disjoint;
  await el.updateComplete;

  expect(inputFocused, 'the search field is focused as a fallback').to.be.true;
  // The pendingFocusIndex follow-up in updated() then moves real focus on to the clamped roving
  // position once the new DOM has actually committed.
  const newRows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
  ];
  expect(newRows.indexOf(el.shadowRoot!.activeElement as HTMLElement)).to.equal(
    1
  );
});

it('hides arbitrary item icons from the accessible name', async () => {
  const el = (await fixture(
    html`<lr-node-palette
      .items=${[{ type: 'x', label: 'Node', icon: html`Icon text` }]}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  expect(
    el
      .shadowRoot!.querySelector('[part="item-icon"]')!
      .getAttribute('aria-hidden')
  ).to.equal('true');
});

it("renders an item's optional description text", async () => {
  const el = (await fixture(
    html`<lr-node-palette
      .items=${[{ type: 'x', label: 'Node', description: 'Does a thing' }]}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="item-description"]')!.textContent
  ).to.equal('Does a thing');
});

it('dragstart on an enabled item writes the FLOW_PALETTE_MIME_TYPE payload plus a text/plain fallback', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const item = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
  const dataTransfer = new DataTransfer();
  item.dispatchEvent(
    new DragEvent('dragstart', {
      bubbles: true,
      cancelable: true,
      dataTransfer,
    })
  );
  expect(
    JSON.parse(dataTransfer.getData(FLOW_PALETTE_MIME_TYPE))
  ).to.deep.equal({ type: 'http-request' });
  expect(dataTransfer.getData('text/plain')).to.equal('HTTP Request');
  // effectAllowed isn't asserted here: Chromium silently discards writes to it for a synthetic
  // (non-native) DragEvent dispatch, unlike setData/getData which work fine -- an environment
  // limitation of testing HTML5 DnD via dispatchEvent(), not something the implementation controls.
});

it('every item carries the sr-only drag hint via aria-describedby', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const item = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
  const hintId = item.getAttribute('aria-describedby')!;
  expect(el.shadowRoot!.getElementById(hintId)!.textContent).to.equal(
    'Drag to the canvas, or press Enter to place'
  );
});

it('dims a disabled item through the shared disabled-opacity token', async () => {
  const wrapper = (await fixture(
    html`<div data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.25">
      <lr-node-palette .items=${items}></lr-node-palette>
    </div>`
  )) as HTMLElement;
  const el = wrapper.querySelector('lr-node-palette') as LyraNodePalette;
  await el.updateComplete;
  const disabledItem = el.shadowRoot!.querySelectorAll(
    '[part="item"]'
  )[2] as HTMLElement;
  expect(disabledItem.getAttribute('aria-disabled')).to.equal('true');
  expect(getComputedStyle(disabledItem).opacity).to.equal('0.25');
});

it('keeps the search and compact item at the live hit-area token override', async () => {
  const el = (await fixture(
    html`<lr-node-palette
      style="--lr-icon-button-size: 52px; inline-size: 32px"
      .items=${[{ type: 'x', label: 'X' }]}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  for (const part of ['search', 'item']) {
    const target = el.shadowRoot!.querySelector(
      `[part="${part}"]`
    ) as HTMLElement;
    const bounds = target.getBoundingClientRect();
    expect(bounds.width, part).to.be.at.least(52);
    expect(bounds.height, part).to.be.at.least(52);
  }
});

it('chains updated() to super.updated() so a mixin layered under LyraElement would still run', async () => {
  // No shared mixin actually overrides updated() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself
  // -- the exact hook a future mixin would extend -- and confirm it actually fires. Same pattern
  // as branch-picker.test.ts's identical check.
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    'updated'
  );
  const original = (
    LitElement.prototype as unknown as {
      updated?: (changed: PropertyValues) => void;
    }
  ).updated;
  let called = false;
  (
    LitElement.prototype as unknown as {
      updated: (changed: PropertyValues) => void;
    }
  ).updated = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-node-palette></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { updated: unknown }).updated =
        original;
    } else {
      delete (LitElement.prototype as unknown as { updated?: unknown }).updated;
    }
  }
});

describe('localization', () => {
  it('localizes the search field, listbox, empty state, and drag hint via .strings', async () => {
    const el = (await fixture(html`
      <lr-node-palette
        .strings=${{
          search: 'Rechercher',
          nodePalettePlaceholder: 'Rechercher des nœuds…',
          nodePaletteLabel: 'Palette de nœuds',
          nodePaletteEmpty: 'Aucun nœud correspondant.',
          nodePaletteDragHint:
            'Faites glisser vers le canevas, ou appuyez sur Entrée',
        }}
      ></lr-node-palette>
    `)) as LyraNodePalette;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).to.equal('Rechercher');
    expect(input.getAttribute('placeholder')).to.equal('Rechercher des nœuds…');
    expect(
      el
        .shadowRoot!.querySelector('[role="listbox"]')!
        .getAttribute('aria-label')
    ).to.equal('Palette de nœuds');
    expect(
      el.shadowRoot!.querySelector('[part="empty"]')!.textContent
    ).to.equal('Aucun nœud correspondant.');
    expect(el.shadowRoot!.querySelector('span.sr-only')!.textContent).to.equal(
      'Faites glisser vers le canevas, ou appuyez sur Entrée'
    );
  });

  it('recomputes locale-aware search matches when the effective locale changes', async () => {
    const el = (await fixture(
      html`<lr-node-palette
        locale="en"
        .items=${[{ type: 'city', label: 'İzmir' }]}
      ></lr-node-palette>`
    )) as LyraNodePalette;
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    input.value = 'iz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(0);

    el.locale = 'tr';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(1);
    expect(
      el.shadowRoot!.querySelector('[part="item-label"]')!.textContent
    ).to.equal('İzmir');
  });
});

it('is accessible with items, groups, and a disabled item', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('never announces the initial item count on mount, but does announce a later filter change', async () => {
  const throttle = probeTimers((delay) => delay === 500);
  let el: LyraNodePalette;
  try {
    el = (await fixture(
      html`<lr-node-palette .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    // An unguarded mount announcement would have queued the Announcer's 500ms throttle flush.
    expect(throttle.pending(), 'no announcement is queued on mount').to.deep.equal([]);
  } finally {
    throttle.restore();
  }
  const mirror = el.shadowRoot!.querySelector('[part="live-region"]')!;
  const liveRegionText = () => mirror.textContent?.trim() ?? '';
  expect(liveRegionText()).to.equal('');
  expect(mirror.getAttribute('role')).to.equal(null);
  expect(mirror.getAttribute('aria-live')).to.equal(null);
  expect(mirror.getAttribute('aria-hidden')).to.equal('true');
  expect(sinkTexts()).to.deep.equal([]);
  expect(liveRegionText()).to.equal('');

  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'API';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await waitUntil(() => liveRegionText().includes('1'), 'filtered-result announcement flushed', { timeout: 3000 });
  expect(liveRegionText()).to.include('1');
  expect(sinkTexts().at(-1)).to.include('1');
});

it('does not repeat the result count for a same-size item reassignment or an unchanged-count keystroke', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'API';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await waitUntil(() => sinkTexts().length > 0, 'the first count is announced', { timeout: 3000 });
  const spoken = sinkTexts().length;
  el.items = items.map((item) => ({ ...item }));
  await el.updateComplete;
  // wait-reason: negative assertion, margined past the Announcer 500ms throttle so a repeated count would flush and fail
  await new Promise((r) => setTimeout(r, 700));
  expect(sinkTexts().length, 'a same-size reassignment says nothing new').to.equal(spoken);
});

it('localizes the whole filtered-result announcement and formats its count with the effective locale', async () => {
  const el = (await fixture(html`
    <lr-node-palette
      lang="ar-u-nu-arab"
      .items=${items}
      .strings=${{
        nodePaletteResultCount: {
          one: '{count} نتيجة',
          other: '{count} نتائج',
        },
      }}
    ></lr-node-palette>
  `)) as LyraNodePalette;
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'Data';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await waitUntil(
    () => (el.shadowRoot!.querySelector('[part="live-region"]')!.textContent?.trim() ?? '') !== '',
    'filtered-result announcement flushed',
    { timeout: 3000 }
  );

  expect(
    el.shadowRoot!.querySelector('[part="live-region"]')!.textContent?.trim()
  ).to.equal('٢ نتائج');
  expect(sinkTexts().at(-1)).to.equal('٢ نتائج');
});

it('releases and reacquires its shared announcement sink across disconnect and reconnect', async () => {
  const el = (await fixture(
    html`<lr-node-palette></lr-node-palette>`
  )) as LyraNodePalette;
  expect(sinkElement() !== null).to.be.true;
  el.remove();
  expect(sinkElement() === null).to.be.true;
  document.body.append(el);
  expect(sinkElement() !== null).to.be.true;
  el.remove();
  expect(sinkElement() === null).to.be.true;
});

it("adoptedCallback re-arms the announcer's timer host in the new owner window", async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  try {
    el.remove();
    frameDocument.body.append(frameDocument.adoptNode(el));
    el.items = [...items];
    await el.updateComplete;

    // If adoptedCallback failed to re-arm the announcer's timer host in the new window, this
    // announcement would silently never flush.
    const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    input.value = 'API';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="live-region"]')!.textContent?.trim().includes('1') === true,
      'announcement flushed after adoption',
      { timeout: 3000 }
    );

    const mirror = el.shadowRoot!.querySelector('[part="live-region"]')!;
    expect(mirror.textContent?.trim()).to.include('1');
  } finally {
    el.remove();
    frame.remove();
  }
});

it('renders the search focus ring', async () => {
  const el = await fixture<LyraNodePalette>(html`
    <lr-node-palette data-lr-theme-scope
      style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(4, 5, 6)"
    ></lr-node-palette>
  `);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  await sendKeys({ press: 'Tab' });
  await focusByKeyboard(input);
  await waitUntil(() => {
    const computed = getComputedStyle(input);
    return computed.outlineWidth === '6px' && computed.outlineColor === 'rgb(4, 5, 6)';
  }, 'the node-palette search keyboard focus ring never painted');
});

it('replaces the suppressed native search reset affordance with a themed clear button', async () => {
  const el = await fixture<LyraNodePalette>(html`
    <lr-node-palette style="inline-size: 20rem" .items=${items}></lr-node-palette>
  `);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;

  // No replacement affordance renders while the field is empty -- there is nothing to clear.
  expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;

  input.value = 'clear me';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  const clearButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]');
  expect(clearButton, 'a themed replacement clear button must exist once the field has a value').to
    .exist;
  expect(clearButton!.getAttribute('aria-label')).to.equal('Clear');

  clearButton!.click();
  await el.updateComplete;
  expect(input.value).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;
});

it("renders the search field's ::placeholder in the shared quiet-text token's color instead of the UA default", async () => {
  const el = (await fixture(
    html`<lr-node-palette
      style="--lr-color-text-quiet: rgb(12, 34, 56)"
    ></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector(
    '[part="search"]'
  ) as HTMLInputElement;
  expect(getComputedStyle(input, '::placeholder').color).to.equal(
    'rgb(12, 34, 56)'
  );
});

it('relays one realm-correct native focus/blur pair with relatedTarget preserved', async () => {
  const el = (await fixture(
    html`<lr-node-palette .items=${items}></lr-node-palette>`
  )) as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  const related = document.createElement('button');
  const seen: FocusEvent[] = [];
  el.addEventListener('focus', (event) => seen.push(event));
  el.addEventListener('blur', (event) => seen.push(event));

  input.dispatchEvent(new FocusEvent('focus', { relatedTarget: related }));
  input.dispatchEvent(new FocusEvent('blur', { relatedTarget: related }));

  expect(seen.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
  expect(seen.every((event) => event instanceof FocusEvent)).to.equal(true);
  expect(
    seen.every((event) => event.constructor === window.FocusEvent)
  ).to.equal(true);
  expect(seen.every((event) => event.bubbles && event.composed)).to.equal(true);
  expect(
    seen.map((event) =>
      event.relatedTarget instanceof Node ? event.relatedTarget.nodeName : null
    )
  ).to.deep.equal(['BUTTON', 'BUTTON']);
});

it('fires exactly one host blur for search -> item -> outside, with no host events inside the host', async () => {
  const wrapper = (await fixture(html`<div>
    <lr-node-palette .items=${items}></lr-node-palette><button id="outside">Outside</button>
  </div>`)) as HTMLElement;
  const el = wrapper.querySelector('lr-node-palette') as LyraNodePalette;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  const outside = wrapper.querySelector('#outside') as HTMLButtonElement;
  const seen: string[] = [];
  el.addEventListener('focus', () => seen.push('focus'));
  el.addEventListener('blur', () => seen.push('blur'));

  await focusByKeyboard(input);
  expect(seen, 'entering the search field').to.deep.equal(['focus']);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'item');
  expect(seen, 'search -> item stays inside the host').to.deep.equal(['focus']);
  await focusByKeyboard(outside);
  expect(seen, 'item -> outside').to.deep.equal(['focus', 'blur']);
});

it('types the bridged focus and blur events in the public EventMap', () => {
  const events: [
    LyraNodePaletteEventMap['focus'],
    LyraNodePaletteEventMap['blur']
  ] = [new FocusEvent('focus'), new FocusEvent('blur')];
  expect(events.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
});

it("lets a consumer's ::part(item):hover override win under a real pointer", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <style>
        lr-node-palette::part(item):hover { background: rgb(7, 8, 9); }
      </style>
      <lr-node-palette .items=${items}></lr-node-palette>
    </div>
  `);
  const el = wrapper.querySelector('lr-node-palette') as LyraNodePalette;
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
  target.scrollIntoView({ block: 'center' });
  const rect = target.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () => getComputedStyle(target).backgroundColor === 'rgb(7, 8, 9)',
      'the consumer node-palette item hover background never won'
    );
  } finally {
    await resetMouse();
  }
});

it("falls a palette item's unset hover fill back to the neutral fill token, not the border token", async function () {
  if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
  const el = (await fixture(
    html`<lr-node-palette data-lr-theme-scope
      style="--lr-color-border: rgb(1, 2, 3); --lr-color-neutral-fill-quiet: rgb(4, 5, 6)"
      .items=${items}
    ></lr-node-palette>`
  )) as LyraNodePalette;
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
  try {
    await hoverUntilMatched(target, 'the palette item never entered :hover');
    await waitUntil(
      () => getComputedStyle(target).backgroundColor === 'rgb(4, 5, 6)',
      'the palette item never resolved its hover fill from the neutral fill token'
    );
    expect(getComputedStyle(target).backgroundColor).to.not.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

describe('reorderable', () => {
  function itemLabels(el: LyraNodePalette): string[] {
    return Array.from(
      el.shadowRoot!.querySelectorAll('[part="item-label"]')
    ).map((n) => n.textContent ?? '');
  }

  function pressReorder(row: HTMLElement, key: 'ArrowUp' | 'ArrowDown'): void {
    row.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
  }

  it('leaves Ctrl+Arrow to the browser when reordering is disabled', async () => {
    const el = (await fixture(
      html`<lr-node-palette .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    expect(el.reorderable).to.equal(false);

    let requests = 0;
    el.addEventListener('lr-reorder', () => requests++);
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    await focusByKeyboard(first);
    const chord = new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, cancelable: true, bubbles: true });
    first.dispatchEvent(chord);
    expect(chord.defaultPrevented).to.equal(false);
    await el.updateComplete;

    expect(requests, 'no request without the opt-in').to.equal(0);
    expect(itemLabels(el), 'and the rendered order is untouched').to.deep.equal(
      ['HTTP Request', 'Transform', 'Send Email', 'Webhook']
    );
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
  });

  it('requests a move past the next neighbour in the same category, indexed into items', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    await focusByKeyboard(first);

    const pending = oneEvent(el, 'lr-reorder');
    pressReorder(first, 'ArrowDown');
    const detail = (await pending)
      .detail as LyraNodePaletteEventMap['lr-reorder']['detail'];
    expect(detail).to.deep.equal({
      type: 'http-request',
      category: 'Data',
      fromIndex: 0,
      toIndex: 1,
    });
    expect(
      itemLabels(el),
      'the palette never reorders its own items'
    ).to.deep.equal(['HTTP Request', 'Transform', 'Send Email', 'Webhook']);
  });

  it('keeps original host-array indices when an accessor-backed row is omitted', async () => {
    let unsafeReads = 0;
    const accessorBacked = Object.create(null) as LyraPaletteItem;
    Object.defineProperties(accessorBacked, {
      type: { configurable: true, enumerable: true, value: 'unsafe' },
      label: {
        configurable: true,
        enumerable: true,
        get: () => {
          unsafeReads += 1;
          throw new Error('the palette must not invoke source accessors');
        },
      },
    });
    const first: LyraPaletteItem = { type: 'first', label: 'First' };
    const second: LyraPaletteItem = { type: 'second', label: 'Second' };
    const el = (await fixture(
      html`<lr-node-palette
        reorderable
        .items=${[accessorBacked, first, second]}
      ></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    expect(unsafeReads).to.equal(0);

    const firstRow = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    const pending = oneEvent(el, 'lr-reorder');
    pressReorder(firstRow, 'ArrowDown');
    const detail = (await pending)
      .detail as LyraNodePaletteEventMap['lr-reorder']['detail'];
    expect(detail).to.deep.equal({
      type: 'first',
      category: null,
      fromIndex: 1,
      toIndex: 2,
    });
  });

  it('counts a disabled neighbour, so a request never silently jumps over a visible row', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    // Actions group renders [Send Email (disabled), Webhook]; Webhook is the only focusable one.
    const webhook = Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')
    ).find((row) => row.textContent?.includes('Webhook'))!;
    await focusByKeyboard(webhook);
    const pending = oneEvent(el, 'lr-reorder');
    pressReorder(webhook, 'ArrowUp');
    const detail = (await pending)
      .detail as LyraNodePaletteEventMap['lr-reorder']['detail'];
    expect(detail).to.deep.equal({
      type: 'webhook',
      category: 'Actions',
      fromIndex: 3,
      toIndex: 2,
    });
  });

  it('stays silent at a category boundary, so a reorder can never become a recategorization', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    let requests = 0;
    el.addEventListener('lr-reorder', () => requests++);

    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    await focusByKeyboard(first);
    pressReorder(first, 'ArrowUp'); // already first in "Data"
    const last = Array.from(
      el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')
    ).find((row) => row.textContent?.includes('Webhook'))!;
    await focusByKeyboard(last);
    pressReorder(last, 'ArrowDown'); // already last in "Actions"
    await el.updateComplete;
    expect(requests).to.equal(0);
  });

  it('groups an uncategorized item under a null category', async () => {
    const loose: LyraPaletteItem[] = [
      { type: 'a', label: 'Alpha' },
      { type: 'b', label: 'Beta' },
    ];
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${loose}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    await focusByKeyboard(first);
    const pending = oneEvent(el, 'lr-reorder');
    pressReorder(first, 'ArrowDown');
    const detail = (await pending)
      .detail as LyraNodePaletteEventMap['lr-reorder']['detail'];
    expect(detail).to.deep.equal({
      type: 'a',
      category: null,
      fromIndex: 0,
      toIndex: 1,
    });
  });

  it('announces the new position only once the host has actually applied the move', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const before = sinkTexts().length;
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement;
    await focusByKeyboard(first);
    pressReorder(first, 'ArrowDown');
    await el.updateComplete;
    expect(sinkTexts().length, 'the request alone announces nothing').to.equal(
      before
    );

    el.items = [items[1]!, items[0]!, items[2]!, items[3]!];
    await el.updateComplete;
    await waitUntil(() => sinkTexts().length > before);
    expect(sinkTexts().at(-1)).to.equal('Moved to position 2 of 2');
    expect(itemLabels(el)).to.deep.equal([
      'Transform',
      'HTTP Request',
      'Send Email',
      'Webhook',
    ]);
  });

  for (const boundary of ['replacement', 'reconnect']) {
    it(`expires an unconfirmed reorder after ${boundary}`, async () => {
      const el = await fixture<LyraNodePalette>(html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`);
      const before = sinkTexts().length;
      pressReorder(el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!, 'ArrowDown');
      if (boundary === 'replacement') el.items = [...items];
      else { const parent = el.parentNode!; el.remove(); parent.appendChild(el); }
      await el.updateComplete;
      el.items = [items[1]!, items[0]!, items[2]!, items[3]!];
      await el.updateComplete;
      await Promise.resolve();
      expect(sinkTexts().slice(before).some(text => text.includes('Moved'))).to.equal(false);
    });
  }

  it('ignores a reorder request from a row that the host already replaced', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const stale = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement; // "HTTP Request"
    await focusByKeyboard(stale);
    const requests: unknown[] = [];
    el.addEventListener('lr-reorder', (event) => requests.push((event as CustomEvent).detail));

    // The replacement lands before Lit re-renders, so the old row can still receive the key.
    el.items = items.map((item) => ({ ...item }));
    pressReorder(stale, 'ArrowDown');
    await el.updateComplete;

    expect(requests).to.deep.equal([]);
  });

  it('clears a pending reorder without announcing when the host removes the whole category', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const before = sinkTexts().length;
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement; // "HTTP Request"
    await focusByKeyboard(first);
    const throttle = probeTimers((delay) => delay === 500);
    try {
      pressReorder(first, 'ArrowDown');
      await el.updateComplete;

      el.items = items.filter((item) => item.category !== 'Data');
      await el.updateComplete;
      // The one throttled flush lands; a bogus reorder confirmation would have queued a second one.
      await waitUntil(() => sinkTexts().length - before === 1, 'the result-count announcement flushed', { timeout: 3000 });
      expect(throttle.pending(), 'no second announcement is queued').to.deep.equal([]);

      expect(sinkTexts().length - before, 'only the result-count announcement fires').to.equal(1);
      expect(sinkTexts().at(-1)).to.not.include('Moved');
    } finally {
      throttle.restore();
    }
  });

  it('clears a pending reorder without announcing a move when the pending item is removed instead of swapped', async () => {
    const el = (await fixture(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    )) as LyraNodePalette;
    await el.updateComplete;
    const before = sinkTexts().length;
    const first = el.shadowRoot!.querySelector('[part="item"]') as HTMLElement; // "HTTP Request"
    await focusByKeyboard(first);
    const throttle = probeTimers((delay) => delay === 500);
    try {
      pressReorder(first, 'ArrowDown');
      await el.updateComplete;

      // The host removes the pending item outright instead of ever applying the requested swap --
      // confirmPendingReorder must find it missing from its old category group and give up quietly
      // rather than reporting a bogus position.
      el.items = items.filter((item) => item.type !== 'http-request');
      await el.updateComplete;
      // The one throttled flush lands; a bogus reorder confirmation would have queued a second one.
      await waitUntil(() => sinkTexts().length - before === 1, 'the result-count announcement flushed', { timeout: 3000 });
      expect(throttle.pending(), 'no second announcement is queued').to.deep.equal([]);

      // Exactly one announcement fires -- the ordinary filtered-result-count one from the items
      // change itself -- and it is never the reorder-confirmation text.
      expect(sinkTexts().length - before).to.equal(1);
      expect(sinkTexts().at(-1)).to.not.include('Moved');
    } finally {
      throttle.restore();
    }
  });
});

describe('item admission and input boundaries', () => {
  it('omits rows whose optional fields have the wrong type or cannot be read and keeps later valid rows', async () => {
    const unreadable = Proxy.revocable({ type: 'revoked', label: 'Revoked row' }, {});
    unreadable.revoke();
    const el = await fixture<LyraNodePalette>(html`
      <lr-node-palette
        .items=${[
          { type: 'bad-description', label: 'Bad description', description: 42 },
          { type: 'bad-category', label: 'Bad category', category: {} },
          { type: 'bad-disabled', label: 'Bad disabled', disabled: 'yes' },
          unreadable.proxy,
          { type: 'valid', label: 'Valid node', description: 'Kept', disabled: false },
        ] as unknown as LyraPaletteItem[]}
      ></lr-node-palette>
    `);

    expect(
      [...el.shadowRoot!.querySelectorAll('[part="item-label"]')].map((label) => label.textContent)
    ).to.deep.equal(['Valid node']);
  });

  it('names the listbox from a non-blank label property', async () => {
    const el = await fixture<LyraNodePalette>(
      html`<lr-node-palette label="Automation blocks" .items=${items}></lr-node-palette>`
    );
    const listbox = el.shadowRoot!.querySelector('[role="listbox"]')!;

    expect(listbox.getAttribute('aria-label')).to.equal('Automation blocks');
    el.label = 'Renamed blocks';
    await el.updateComplete;
    expect(listbox.getAttribute('aria-label')).to.equal('Renamed blocks');
    await expect(el).to.be.accessible();
  });

  it('requests a reorder from Cmd+Arrow exactly like Ctrl+Arrow', async () => {
    const el = await fixture<LyraNodePalette>(
      html`<lr-node-palette reorderable .items=${items}></lr-node-palette>`
    );
    const first = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
    await focusByKeyboard(first);

    const pending = oneEvent(el, 'lr-reorder');
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', metaKey: true, bubbles: true, cancelable: true })
    );
    expect(((await pending) as CustomEvent).detail).to.deep.equal({
      type: 'http-request',
      category: 'Data',
      fromIndex: 0,
      toIndex: 1,
    });
  });

  it('ignores a dragstart that carries no data transfer', async () => {
    const el = await fixture<LyraNodePalette>(
      html`<lr-node-palette .items=${items}></lr-node-palette>`
    );
    const item = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
    const dragStart = new DragEvent('dragstart', { bubbles: true, cancelable: true });

    expect(dragStart.dataTransfer === null).to.equal(true);
    expect(() => item.dispatchEvent(dragStart)).not.to.throw();
    expect(item.getAttribute('aria-disabled')).to.equal('false');
  });
});

it('paints the configured hover fill on its item', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-node-palette']>(html`<lr-node-palette data-lr-theme-scope .items=${items} style="--lr-node-palette-item-hover-bg:rgb(32,74,96);--lr-transition-fast:0s"></lr-node-palette>`);
  const button = el.shadowRoot!.querySelector('[part="item"]')!;
  await hoverUntilMatched(button, 'hover the control');
  await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(32, 74, 96)', 'configured control hover fill');
});

describe('connection generation guards across disconnect and reconnect', () => {
  it('aborts pending focusItem callbacks after a same-turn disconnect and reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-node-palette .items=${items}></lr-node-palette>
      </div>
    `);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const el = wrapper.querySelector<LyraNodePalette>('lr-node-palette')!;
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
    await focusByKeyboard(search);

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    el.remove();
    wrapper.append(el);
    outside.focus();
    await el.updateComplete;
    await Promise.resolve();

    expect(document.activeElement === outside).to.equal(true);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('aborts pending reorder confirmation announcements after a same-turn disconnect and reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><lr-node-palette reorderable .items=${items}></lr-node-palette></div>
    `);
    const el = wrapper.querySelector<LyraNodePalette>('lr-node-palette')!;
    const first = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!;
    await focusByKeyboard(first);

    const pending = oneEvent(el, 'lr-reorder');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, cancelable: true }));
    const { fromIndex, toIndex } = ((await pending) as CustomEvent<{ fromIndex: number; toIndex: number }>).detail;
    const reordered = [...items];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved!);

    const before = sinkTexts().length;
    el.items = reordered;
    const originalUpdated = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'updated')!.value as (
      this: LyraNodePalette,
      changed: Map<PropertyKey, unknown>,
    ) => void;
    let reconnected = false;
    (el as unknown as { updated: (changed: Map<PropertyKey, unknown>) => void }).updated = function (changed) {
      originalUpdated.call(el, changed);
      if (!reconnected) {
        reconnected = true;
        el.remove();
        wrapper.append(el);
      }
    };
    await el.updateComplete;
    await Promise.resolve();

    expect(reconnected).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="live-region"]')?.textContent?.trim()).to.equal('');
    expect(sinkTexts().slice(before).some((text) => text.includes('Moved'))).to.equal(false);
  });
});
