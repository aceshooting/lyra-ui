import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { contrastRatio, effectiveBackground, toRgba } from '../../../../test/color-contrast.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-source-picker.js';
import type { LyraSourcePicker } from '../../lr-source-picker.js';
import type { LyraInput } from '../../lr-input.js';

for (const focused of [false, true]) {
  it(`restores a visible tree entry when search is re-enabled (${focused ? 'focused' : 'outside focus'})`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Outside</button><lr-source-picker
      .sources=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
    ></lr-source-picker></div>`);
    const el = wrapper.querySelector<LyraSourcePicker>('lr-source-picker')!;
    await el.updateComplete;
    const search = el.shadowRoot!.querySelector<LyraInput>('[part="search"]')!;
    search.focus();
    await sendKeys({ type: 'Alpha' });
    await el.updateComplete;
    el.withoutSearch = true;
    await el.updateComplete;
    const beta = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(row => row.textContent!.includes('Beta'))!;
    beta.click();
    beta.focus();
    await el.updateComplete;
    if (!focused) wrapper.querySelector('button')!.focus();
    el.withoutSearch = false;
    await el.updateComplete;
    const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]');
    expect(rows.length).to.equal(1);
    expect(rows[0]!.tabIndex).to.equal(0);
    expect(el.selectedSourceIds).to.deep.equal(['b']);
    const restoredSearch = el.shadowRoot!.querySelector<LyraInput>('[part="search"]')!;
    expect(restoredSearch.value).to.equal('Alpha');
    if (focused) expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);
    else {
      expect(document.activeElement === wrapper.querySelector('button')).to.equal(true);
      restoredSearch.focus();
      await sendKeys({ press: 'Tab' });
      // Select-all remains in the tab order before the tree when enabled.
      if (el.shadowRoot!.activeElement !== rows[0]) await sendKeys({ press: 'Tab' });
      expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);
    }
  });
}

const filterable = [
  { id: 'a', label: 'Alpha report' },
  { id: 'b', label: 'Beta notes' },
  { id: 'c', label: 'Alpha slides' },
  { id: 'd', label: 'Delta' },
];

async function typeFilter(el: LyraSourcePicker, text: string): Promise<void> {
  el.shadowRoot!.querySelector<LyraInput>('[part="search"]')!.focus();
  await sendKeys({ type: text });
  await el.updateComplete;
}

it('select-all while filtering selects and clears only the visible leaves', async () => {
  const el = await fixture<LyraSourcePicker>(
    html`<lr-source-picker .sources=${filterable} .selectedSourceIds=${['d']}></lr-source-picker>`
  );
  await typeFilter(el, 'alpha');
  const changes: string[][] = [];
  el.addEventListener('lr-selection-change', (event) =>
    changes.push([...(event as CustomEvent<{ selectedSourceIds: string[] }>).detail.selectedSourceIds].sort())
  );
  const selectAll = el.shadowRoot!.querySelector<HTMLElement & { checked: boolean }>('[part="select-all-control"]')!;
  expect(selectAll.checked).to.equal(false);
  selectAll.click();
  await el.updateComplete;
  expect(changes).to.deep.equal([['a', 'c', 'd']]);
  expect(selectAll.checked).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.contain('3 of 4');
  selectAll.click();
  await el.updateComplete;
  expect(changes[1]).to.deep.equal(['d']);
});

it('select-all with no visible match changes nothing', async () => {
  const el = await fixture<LyraSourcePicker>(
    html`<lr-source-picker .sources=${filterable} .selectedSourceIds=${['d']}></lr-source-picker>`
  );
  await typeFilter(el, 'zzz');
  let fired = 0;
  el.addEventListener('lr-selection-change', () => (fired += 1));
  const selectAll = el.shadowRoot!.querySelector<HTMLElement & { checked: boolean }>('[part="select-all-control"]')!;
  selectAll.click();
  await el.updateComplete;
  expect(fired).to.equal(0);
  expect(el.selectedSourceIds).to.deep.equal(['d']);
  expect(selectAll.checked, 'the box snaps back to the selection that holds').to.equal(false);
});

it('keeps every composed search-field event inside while typing and committing', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${filterable}></lr-source-picker>`);
  const leaked: string[] = [];
  for (const name of ['input', 'change', 'lr-input', 'lr-change', 'lr-clear', 'lr-input-settled'])
    el.addEventListener(name, () => leaked.push(name));
  await typeFilter(el, 'al');
  await sendKeys({ press: 'Tab' });
  expect(leaked).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).to.have.length(2);
});

it('reports a selection change as lr-selection-change, and never the removed lr-sources-change', async () => {
  const el = await fixture<LyraSourcePicker>(
    html`<lr-source-picker .sources=${filterable} .selectedSourceIds=${['d']}></lr-source-picker>`
  );
  const seen: string[] = [];
  for (const name of ['lr-selection-change', 'lr-sources-change'])
    el.addEventListener(name, (event) =>
      seen.push(`${name}:${[...(event as CustomEvent<{ selectedSourceIds: string[] }>).detail.selectedSourceIds]}`)
    );
  el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')[0]!.click();
  expect(seen).to.deep.equal(['lr-selection-change:d,a']);
  seen.length = 0;
  el.sources = [{ id: 'd', label: 'Delta' }];
  await el.updateComplete;
  expect(seen).to.deep.equal(['lr-selection-change:d']);
});

it('draws a check for a checked row and a dash for a mixed row, also under forced colors', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker
    .sources=${[{ id: 'f', label: 'Folder', children: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] }, { id: 'z', label: 'Z' }, { id: 'w', label: 'W' }]}
    .selectedSourceIds=${['x', 'z']}
  ></lr-source-picker>`);
  const glyph = (state: string): { content: string; transform: string } => {
    const box = el.shadowRoot!.querySelector(`[part="checkbox"][data-state="${state}"]`)!;
    const style = getComputedStyle(box, '::after');
    return { content: style.content, transform: style.transform };
  };
  try {
    for (const forced of ['none', 'active'] as const) {
      await setForcedColors(forced);
      expect(glyph('false').content, `${forced}: unchecked`).to.equal('none');
      expect(glyph('true').content, `${forced}: checked`).to.not.equal('none');
      expect(glyph('mixed').content, `${forced}: mixed`).to.not.equal('none');
      expect(glyph('mixed').transform, `${forced}: dash is not the rotated check`).to.not.equal(glyph('true').transform);
    }
  } finally {
    await setForcedColors('none');
  }
});

it('renders the no-match state as the same lr-empty host as the no-data state', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${filterable}></lr-source-picker>`);
  await typeFilter(el, 'zzz');
  const empty = el.shadowRoot!.querySelector('[part="empty"]')!;
  expect(empty.localName).to.equal('lr-empty');
  expect(empty.getAttribute('heading')).to.equal('No matches');
});

describe('lr-source-picker focus repair, empty folders and filtered folders', () => {
  const nested = [
    { id: 'f', label: 'Reports', children: [{ id: 'g', label: 'Quarterly', children: [{ id: 'q3', label: 'Q3 summary' }] }] },
    { id: 'n', label: 'Notes' },
  ];
  const activePart = (el: LyraSourcePicker): string | null | undefined => el.shadowRoot!.activeElement?.getAttribute('part');
  const rowLabels = (el: LyraSourcePicker): string[] =>
    [...el.shadowRoot!.querySelectorAll('[role="treeitem"] [part="label"]')].map((label) => label.textContent!.trim());
  const press = async (el: LyraSourcePicker, key: string): Promise<void> => {
    el.shadowRoot!.querySelector('[part="tree"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await el.updateComplete;
    await el.updateComplete;
  };
  const filter = async (el: LyraSourcePicker, value: string): Promise<void> => {
    el.shadowRoot!.querySelector('lr-input')!.dispatchEvent(
      new CustomEvent('lr-input', { detail: { value }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
  };

  it('keeps focus inside when a wholly invalid payload replaces the focused tree', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${filterable}></lr-source-picker>`);
    el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.focus();
    el.sources = [{ id: ' ', label: ' ' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    expect(activePart(el)).to.equal('base');
  });

  it('moves focus to the next control when the focused search or select-all control is removed', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${filterable}></lr-source-picker>`);
    el.shadowRoot!.querySelector<LyraInput>('[part="search"]')!.focus();
    el.withoutSearch = true;
    await el.updateComplete;
    expect(activePart(el)).to.equal('select-all-control');
    el.withoutSelectAll = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('role')).to.equal('treeitem');
  });

  it('asks nothing and reports nothing when an empty folder is toggled', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker
      .sources=${[{ id: 'empty', label: 'Empty folder', children: [] }, { id: 'a', label: 'Alpha' }]}
    ></lr-source-picker>`);
    const events: string[] = [];
    for (const name of ['lr-selection-change-request', 'lr-selection-change'])
      el.addEventListener(name, () => events.push(name));
    el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.click();
    await press(el, 'Enter');
    expect(events).to.deep.equal([]);
  });

  it('navigates and keeps stored expansion while a filter holds folders open', async () => {
    const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${nested}></lr-source-picker>`);
    const disclosure = (label: string): HTMLElement =>
      [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')]
        .find((row) => row.textContent!.includes(label))!
        .querySelector<HTMLElement>('[part="disclosure"]')!;
    // Store Quarterly as expanded under a collapsed Reports.
    for (const label of ['Reports', 'Quarterly', 'Reports']) {
      disclosure(label).click();
      await el.updateComplete;
    }
    expect(rowLabels(el)).to.deep.equal(['Reports', 'Notes']);
    await filter(el, 'summary');
    expect(rowLabels(el)).to.deep.equal(['Reports', 'Quarterly', 'Q3 summary']);
    el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!.focus();
    await press(el, 'ArrowRight');
    expect(el.shadowRoot!.activeElement?.textContent).to.include('Quarterly');
    await press(el, 'ArrowLeft');
    expect(el.shadowRoot!.activeElement?.textContent).to.include('Reports');
    disclosure('Reports').click();
    await el.updateComplete;
    await filter(el, '');
    expect(rowLabels(el), 'the filter left the stored expansion untouched').to.deep.equal(['Reports', 'Notes']);
    disclosure('Reports').click();
    await el.updateComplete;
    expect(rowLabels(el)).to.deep.equal(['Reports', 'Quarterly', 'Q3 summary', 'Notes']);
  });
});

it('keeps the readonly select-all label readable while its box stays dimmed', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker readonly
    .sources=${[{ id: 'a', label: 'Alpha' }]}></lr-source-picker>`);
  const control = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="select-all-control"]')!;
  await control.updateComplete;
  // Multiplies the opacity of every element the label paints through, up to the picker.
  const opacityOf = (start: Element): number => {
    let opacity = 1;
    for (let node: Element | null = start; node && node !== el;
      node = node.parentElement ?? (node.getRootNode() as ShadowRoot).host ?? null) opacity *= Number(getComputedStyle(node).opacity);
    return opacity;
  };
  const label = control.shadowRoot!.querySelector('[part~="label"]')!;
  // An unpainted page shows the white canvas.
  const found = effectiveBackground(el);
  const background = toRgba(found)[3] === 0 ? 'rgb(255 255 255)' : found;
  const alpha = opacityOf(label);
  const back = toRgba(background);
  const painted = toRgba(getComputedStyle(label).color).map((channel, index) => Math.round(channel * alpha + back[index]! * (1 - alpha)));
  expect(contrastRatio(`rgb(${painted.slice(0, 3).join(' ')})`, background)).to.be.at.least(4.5);
  expect(opacityOf(control.shadowRoot!.querySelector('[part~="box"]')!)).to.be.lessThan(1);
});

describe('source-picker disclosure direction', () => {
  it('turns and mirrors the wrapping disclosure part, not the svg inside it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl"><lr-source-picker
      .sources=${[{ id: 'f', label: 'Folder', children: [{ id: 'c', label: 'Child' }] }]}></lr-source-picker></div>`);
    const el = wrapper.querySelector<LyraSourcePicker>('lr-source-picker')!;
    await el.updateComplete;
    const disclosure = el.shadowRoot!.querySelector<HTMLElement>('[part="disclosure"]')!;
    const glyph = disclosure.querySelector('svg')!;
    expect(getComputedStyle(disclosure).transform, 'collapsed RTL mirrors the part').to.not.equal('none');
    expect(getComputedStyle(glyph).transform, 'the glyph itself is untouched').to.equal('none');
    disclosure.click();
    await el.updateComplete;
    await waitUntil(() => getComputedStyle(disclosure).transform !== 'none' && el.shadowRoot!.querySelectorAll('[role="treeitem"]').length === 2);
    expect(getComputedStyle(glyph).transform).to.equal('none');
  });
});

it('leaves select-all unchecked and silent when no source can be selected', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${[{ id: 'f', label: 'Folder', children: [] }]}></lr-source-picker>`);
  await el.updateComplete;
  let changes = 0;
  el.addEventListener('lr-selection-change', () => changes++);
  const all = el.shadowRoot!.querySelector<HTMLElement & { checked: boolean; updateComplete: Promise<unknown> }>('[part="select-all-control"]')!;
  all.click();
  await el.updateComplete;
  await all.updateComplete;
  expect(all.checked).to.equal(false);
  expect(changes).to.equal(0);
});
