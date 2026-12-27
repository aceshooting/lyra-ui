import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { COMPONENTS, createSample, settled, type SampleComponent } from '../../test/component-samples.js';
import { DATA_COMPONENTS, createDataSample } from '../../test/data-component-samples.js';
import { mountGantt } from '../../test/gantt-fixtures.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';

// An application sets a component token on the host or, with `::part()`, on one part. A sheet that first
// computes a private value on an ancestor of that part would miss the second form. Each public token that
// reaches a rendered element through a private value is therefore set both ways and measured on it.

const SIZE = '37px';
const COLOR = 'rgb(1, 2, 3)';
const isColor = (token: string): boolean => /color|bg$|background|fill$|tint|edge|surface|accent$/.test(token);

/** Tokens that size several elements together, so a value on one of them alone has no meaning. */
const SHARED: Readonly<Record<string, readonly string[]>> = {
  // The sample is a linked card, whose content clips at the same corners.
  'lr-card': ['--border-radius'],
  // Gutter, text and its measured copy line up only with one font and line height.
  'lr-code-editor': ['--lr-code-editor-font-family', '--lr-code-editor-font-size', '--lr-code-editor-line-height'],
  // The cell reserves the strip that the grip covers.
  'lr-dashboard-grid': ['--lr-dashboard-grid-resize-handle-hit-area'],
  'lr-gantt': ['--lr-gantt-row-block-size', '--lr-gantt-unit-inline-size', '--lr-gantt-table-inline-size'],
  'lr-scheduler': ['--lr-scheduler-slot-block-size'],
  'lr-time-range': ['--lr-time-range-size-scale'],
};
/** Tokens of the shared ladders and the theme. They belong on the host or above it. */
const isLadder = (token: string): boolean => /^--lr-(theme|form-control|input)-/.test(token);
/** The regions of a page above a region set its offset, so that offset follows the host. */
const isOffset = (property: string): boolean => /^(inset|max-block-size)/.test(property);

interface Declarations { readonly rule: CSSStyleRule; readonly values: ReadonlyArray<readonly [string, string]> }

/** The declarations of a rule with their authored values; `CSSStyleDeclaration` drops those of shorthands. */
function declarations(rule: CSSStyleRule): Declarations {
  const text = rule.cssText.slice(rule.cssText.indexOf('{') + 1, rule.cssText.lastIndexOf('}'));
  const values: Array<readonly [string, string]> = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if ((char === ';' && depth === 0) || index === text.length) {
      const [, name, value] = /^\s*([\w-]+)\s*:([^]*)$/.exec(text.slice(start, index)) ?? [];
      if (name && value?.includes('var(')) values.push([name, value]);
      start = index + 1;
    }
  }
  return { rule, values };
}

function styleRules(list: CSSRuleList, view: Window): CSSStyleRule[] {
  return [...list].flatMap((rule) => {
    if (rule instanceof CSSStyleRule) return [rule];
    if (rule instanceof CSSMediaRule && !view.matchMedia(rule.conditionText).matches) return [];
    return rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule ? styleRules(rule.cssRules, view) : [];
  });
}

const names = (value: string): string[] => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]!);

const matches = (element: Element, selector: string): boolean => {
  try { return element.matches(selector); } catch { return false; }
};

/** Holds a state on: a class that no element has, so the selector matches and keeps its specificity. */
const HELD = ':not(._held)';

/** Every part that ignores a token which the host accepts for it, at rest or in one held state. */
function unreached(el: SampleComponent, state = ''): string[] {
  const root = el.shadowRoot!;
  const still = new CSSStyleSheet();
  still.replaceSync('*, *::before, *::after { transition: none !important; animation: none !important; }');
  const own = [...root.adoptedStyleSheets];
  const sheets = state ? own.map((sheet) => {
    const held = new CSSStyleSheet();
    held.replaceSync([...sheet.cssRules].map((rule) => rule.cssText).join('\n').replaceAll(state, HELD));
    return held;
  }) : own;
  root.adoptedStyleSheets = [...sheets, still];
  const rules = sheets.flatMap((sheet) => styleRules(sheet.cssRules, window)).map(declarations);
  const sources = new Map<string, Set<string>>();
  for (const { values } of rules) for (const [name, value] of values) {
    if (!name.startsWith('--')) continue;
    const known = sources.get(name) ?? new Set();
    for (const source of names(value)) known.add(source);
    sources.set(name, known);
  }
  /** The component tokens behind a private value. A design token has a value on the host already. */
  const tokensBehind = (name: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(name)) return new Set();
    seen.add(name);
    if (!name.startsWith('--_')) return new Set(getComputedStyle(el).getPropertyValue(name).trim() ? [] : [name]);
    return new Set([...sources.get(name) ?? []].flatMap((source) => [...tokensBehind(source, seen)]));
  };
  const found = new Set<string>();
  const measured = new Set<string>();
  for (const element of root.querySelectorAll<HTMLElement>('*')) {
    const target = element.closest<HTMLElement>('[part]');
    if (!target || element.getClientRects().length === 0) continue;
    const label = target.getAttribute('part')! + (target === element ? '' : ` ${element.localName}.${element.classList.value}`);
    if (measured.has(label)) continue;
    measured.add(label);
    const style = getComputedStyle(element);
    for (const { rule, values } of rules) {
      if ((state && !rule.selectorText.includes(HELD)) || !matches(element, rule.selectorText)) continue;
      for (const [property, value] of values) {
        if (property.startsWith('--')) continue;
        if (el.localName === 'lr-page' && isOffset(property)) continue;
        for (const token of new Set(names(value).filter((name) => name.startsWith('--_')).flatMap((name) => [...tokensBehind(name)]))) {
          if (isLadder(token) || SHARED[el.localName]?.includes(token)) continue;
          const probe = isColor(token) ? COLOR : SIZE;
          const before = style.getPropertyValue(property);
          el.style.setProperty(token, probe);
          const onHost = style.getPropertyValue(property);
          el.style.removeProperty(token);
          if (onHost === before) continue;
          target.style.setProperty(token, probe);
          const onPart = style.getPropertyValue(property);
          target.style.removeProperty(token);
          if (onPart !== onHost) found.add(`${el.localName}::part(${label}) ${token}: ${property} is ${onPart}, with the host ${onHost}`);
        }
      }
    }
  }
  root.adoptedStyleSheets = own;
  return [...found].map((line) => state + line);
}

describe('component tokens set through ::part()', () => {
  const samples = [
    ...Object.keys(COMPONENTS).map((tag) => [tag, createSample] as const),
    ...Object.keys(DATA_COMPONENTS).map((tag) => [tag, createDataSample] as const),
  ];
  for (const [tag, create] of samples) {
    it(`${tag} applies them to the part`, async function () {
      this.timeout(20000);
      const el = create(tag);
      await fixture(html`<div style="inline-size: 640px">${el}</div>`);
      await settled(el);
      expect(['', ':hover', ':active'].flatMap((state) => unreached(el, state)).join('\n')).to.equal('');
    });
  }

  it('reaches the body of a card from its base, also around a nested card', async () => {
    const outer = await fixture<SampleComponent>(html`<lr-card><lr-card>Inner</lr-card></lr-card>`);
    const inner = outer.querySelector<SampleComponent>('lr-card')!;
    await settled(outer);
    await settled(inner);
    const padding = (card: SampleComponent): string => getComputedStyle(card.shadowRoot!.querySelector('[part="body"]')!).paddingInlineStart;
    const resting = padding(inner);
    const base = outer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.style.setProperty('--border-radius', '37px');
    expect(getComputedStyle(base).borderRadius).to.equal('37px');
    base.style.setProperty('--padding', '37px');
    expect(padding(outer)).to.equal('37px');
    inner.style.setProperty('--padding', '5px');
    expect(padding(inner)).to.equal('5px');
    expect(padding(outer)).to.equal('37px');
    expect(resting).to.not.equal('37px');
  });

  it('keeps the corners of a linked card and of its content together', async () => {
    const card = await fixture<SampleComponent>(html`<lr-card href="#there">Linked</lr-card>`);
    await settled(card);
    const base = card.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.style.setProperty('--border-radius', '37px');
    expect(getComputedStyle(base).borderRadius).to.equal(getComputedStyle(card.shadowRoot!.querySelector('.linked-content')!).borderRadius);
  });

  it('sizes the dot of a radio from the circle size of the part', async () => {
    const radio = await fixture<SampleComponent>(html`<lr-radio checked>One</lr-radio>`);
    await settled(radio);
    const widths = (): string[] => ['circle', 'dot'].map((name) => getComputedStyle(radio.shadowRoot!.querySelector(`[part~="${name}"]`)!).inlineSize);
    for (const name of ['base', 'circle']) {
      const part = radio.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
      part.style.setProperty('--lr-radio-circle-size', '8px');
      expect(widths(), name).to.deep.equal(['8px', '4px']);
      part.style.removeProperty('--lr-radio-circle-size');
    }
  });

  it('mixes the press of a gantt toolbar button from the hover color of the part', async () => {
    const gantt = await mountGantt();
    const button = gantt.shadowRoot!.querySelector<HTMLElement>('[part="today-button"]')!;
    button.style.transition = 'none';
    const pressed = async (target: HTMLElement): Promise<string> => {
      target.style.setProperty('--lr-gantt-button-hover-bg', COLOR);
      await hoverUntilMatched(button, 'the pointer is on the button');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => button.matches(':active'), 'the button is pressed');
        return getComputedStyle(button).backgroundColor;
      } finally {
        await resetMouse();
        target.style.removeProperty('--lr-gantt-button-hover-bg');
      }
    };
    const onHost = await pressed(gantt);
    expect(await pressed(button)).to.equal(onHost);
  });

  const paint = (element: Element): string => getComputedStyle(element).backgroundColor;
  /** Styles from the page, where an application writes its `::part()` rules. */
  const mountStyled = async (css: string, tag: string, style: string, props: object): Promise<SampleComponent> => {
    fixtureCleanup();
    const el = Object.assign(document.createElement(tag) as SampleComponent, props);
    el.setAttribute('aria-label', 'Rows');
    el.style.cssText = style;
    await fixture(html`<div><style>${css}</style>${el}</div>`);
    await settled(el);
    return el;
  };
  const many = Array.from({ length: 2_000 }, (_, id) => ({ id: String(id), name: `Name ${id}`, group: id % 2 ? 'odd' : 'even' }));
  const gridColumns = [
    { field: 'id', label: 'ID', width: 110, pinned: 'left', sortable: true },
    { field: 'name', label: 'Name', width: 350, sortable: true },
  ];
  const rowAt = (grid: Element, index: number): HTMLElement | null =>
    grid.shadowRoot!.querySelector(`[part~="row"][data-visible-index="${index}"]`);

  for (const part of ['row', 'data-grid']) {
    it(`keeps the height of virtual grid rows with the host when ::part(${part}) sets another`, async () => {
      const grid = await mountStyled(`lr-data-grid::part(${part}):hover { --row-height: 100px; }`, 'lr-data-grid',
        'inline-size: 430px; --max-height: 300px; --row-height: 50px', { rowKey: 'id', columns: gridColumns, data: many });
      await waitUntil(() => rowAt(grid, 3)?.hasAttribute('data-fixed-height'), 'the rows are virtual');
      const row = rowAt(grid, 2)!;
      await hoverUntilMatched(row, 'the pointer is on the row');
      try {
        expect(row.getBoundingClientRect().height).to.equal(50);
        expect(row.getBoundingClientRect().bottom).to.be.closeTo(rowAt(grid, 3)!.getBoundingClientRect().top, 0.5);
      } finally {
        await resetMouse();
      }
    });
  }

  it('paints pinned grid cells and the hovered header cell from the values of the part', async () => {
    const grid = await mountStyled(`lr-data-grid::part(row) { --background-color: ${COLOR}; }
      lr-data-grid::part(header-cell) { --lr-data-grid-sortable-header-hover-bg: ${COLOR}; }`, 'lr-data-grid',
    'inline-size: 430px; --max-height: 300px; --background-color: rgb(210, 220, 230)', { rowKey: 'id', columns: gridColumns, data: many });
    await waitUntil(() => rowAt(grid, 0), 'the rows are there');
    expect(paint(rowAt(grid, 0)!)).to.equal(COLOR);
    expect(paint(rowAt(grid, 0)!.querySelector('[data-pin]')!)).to.equal(COLOR);
    const header = grid.shadowRoot!.querySelector<HTMLElement>('[part~="header-cell"][data-sortable]:not([data-pin])')!;
    header.style.transition = 'none';
    await hoverUntilMatched(header, 'the pointer is on the header cell');
    try {
      expect(paint(header)).to.equal(COLOR);
    } finally {
      await resetMouse();
    }
  });

  it('paints the sticky cells of every table row from the same surface, below the row states', async () => {
    const table = await mountStyled(`lr-table::part(cell) { --lr-table-surface: ${COLOR}; }`, 'lr-table',
      'inline-size: 440px; --lr-table-surface: rgb(210, 220, 230)', {
        rowKey: (row: { id: string }) => row.id,
        rows: many.slice(0, 4),
        columns: [
          { key: 'name', label: 'Name', cell: (row: { name: string }) => row.name, sticky: 'start', width: '140px' },
          { key: 'id', label: 'ID', cell: (row: { id: string }) => row.id, width: '460px' },
        ],
      });
    const cells = (): HTMLElement[] => [...table.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"][data-sticky]')];
    const striped = cells().map((cell) => cell.parentElement!.hasAttribute('data-stripe'));
    expect(new Set(striped).size, 'rows with and without a stripe').to.equal(2);
    expect(new Set(cells().map(paint))).to.deep.equal(new Set([COLOR]));
    table.style.setProperty('--lr-table-row-stripe-bg', 'rgb(9, 8, 7)');
    expect(cells().map(paint)).to.deep.equal(striped.map((stripe) => (stripe ? 'rgb(9, 8, 7)' : COLOR)));
    table.style.setProperty('--lr-table-row-selected-bg', 'rgb(7, 7, 7)');
    for (const cell of cells()) cell.parentElement!.setAttribute('aria-selected', 'true');
    expect(new Set(cells().map(paint))).to.deep.equal(new Set(['rgb(7, 7, 7)']));
  });

  it('keeps line numbers and text of a code editor on one line height', async () => {
    const heights = (editor: Element): string[] => ['[part="gutter"]', '.editor-measure', '[part="textarea"]']
      .map((selector) => getComputedStyle(editor.shadowRoot!.querySelector(selector)!).lineHeight);
    for (const [part, reaches] of [['editor', true], ['gutter', false], ['textarea', false]] as const) {
      const editor = await mountStyled(`lr-code-editor::part(${part}) { --lr-code-editor-line-height: 3; }`, 'lr-code-editor',
        '--lr-code-editor-font-size: 10px', { value: 'one\ntwo' });
      const height = reaches ? '30px' : '15px';
      expect(heights(editor), part).to.deep.equal([height, height, height]);
      expect(getComputedStyle(editor.shadowRoot!.querySelectorAll('.gutter-line')[1]!).insetBlockStart, part).to.equal(height);
    }
  });

  it('reserves in a dashboard cell the size of its resize grip', async () => {
    const grid = createSample('lr-dashboard-grid');
    await fixture(html`<div><style>lr-dashboard-grid::part(resize-handle) { --lr-dashboard-grid-resize-handle-hit-area: 60px; }</style>${grid}</div>`);
    await settled(grid);
    const cell = grid.shadowRoot!.querySelector('[part="cell"][data-resizable]')!;
    expect(getComputedStyle(cell.querySelector('[part="resize-handle"]')!).blockSize).to.equal(getComputedStyle(cell).paddingBlockEnd);
  });
});
