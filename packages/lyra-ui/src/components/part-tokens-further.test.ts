import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import { wav } from '../../test/wav-fixture.js';
import './lr-accordion-item.js';
import './lr-app-rail-item.js';
import './lr-activity-feed.js';
import './lr-audio-waveform.js';
import './lr-calendar.js';
import './lr-code-block.js';
import './lr-callout.js';
import './lr-code-editor.js';
import './lr-color-picker.js';
import './lr-combobox.js';
import './lr-context-meter.js';
import './lr-copy-button.js';
import './lr-data-grid.js';
import './lr-dialog.js';
import './lr-dock-panel.js';
import './lr-locale-picker.js';
import './lr-markdown.js';
import './lr-media-card.js';
import './lr-message-actions.js';
import './lr-reorder-item.js';
import './lr-reorder-list.js';
import './lr-pagination.js';
import './lr-period-picker.js';
import './lr-phone-input.js';
import './lr-sparkline.js';
import './lr-tab-group.js';
import './lr-tab.js';
import './lr-token-input.js';
import './lr-tree-item.js';
import './lr-tree-select.js';
import './lr-xml-viewer.js';

type Updating = HTMLElement & { updateComplete: Promise<unknown> };
const INK = 'rgb(1, 2, 3)';

// [markup, part, token, computed property, value, properties set on the element]
const cases: readonly (readonly [string, string, string, string, string, Record<string, unknown>?])[] = [
  ['lr-pagination', 'page', '--lr-pagination-control-bg', 'background-color', INK, { total: 90, pageSize: 10, page: 2 }],
  ['lr-pagination', 'page-current', '--lr-pagination-current-bg', 'background-color', INK, { total: 90, pageSize: 10 }],
  ['lr-pagination', 'next-button', '--lr-pagination-control-border-color', 'border-top-color', INK, { total: 90, pageSize: 10 }],
  ['lr-pagination', 'base', '--lr-pagination-font-size', 'font-size', '21px', { total: 90, pageSize: 10 }],
  ['lr-tab-group', 'tablist', '--track-color', 'border-bottom-color', INK],
  ['lr-tab-group', 'active-tab-indicator', '--indicator-color', 'background-color', INK],
  ['lr-app-rail-item', 'base', '--lr-app-rail-item-radius', 'border-top-left-radius', '13px'],
  ['lr-app-rail-item', 'base', '--lr-app-rail-item-current-bg', 'background-color', INK, { current: true }],
  ['lr-context-meter', 'track', '--lr-context-meter-track-bg', 'background-color', INK, { segments: [{ label: 'A', value: 40, tone: 'brand' }], total: 100 }],
  ['lr-sparkline', 'fill', '--lr-sparkline-fill-color', 'fill', INK, { fillStyle: 'solid', values: [1, 3, 2] }],
  ['lr-data-grid', 'header', '--header-background', 'background-color', INK, { label: 'Rows', columns: [{ field: 'a', label: 'A' }], data: [{ a: 1 }] }],
  ['lr-data-grid', 'cell', '--cell-padding', 'padding-top', '3px', { label: 'Rows', columns: [{ field: 'a', label: 'A' }], data: [{ a: 1 }] }],
  ['lr-data-grid', 'data-grid', '--border-width', 'border-top-width', '5px', { label: 'Rows', columns: [{ field: 'a', label: 'A' }], data: [{ a: 1 }] }],
  ['lr-data-grid', 'search', '--border-color', 'border-top-color', INK, { label: 'Rows', withSearch: true, columns: [{ field: 'a', label: 'A' }], data: [{ a: 1 }] }],
  ['lr-color-picker', 'input', '--lr-color-picker-radius', 'border-top-left-radius', '13px', { label: 'Color', inline: true }],
  ['lr-color-picker', 'panel', '--lr-color-picker-gap', 'row-gap', '17px', { label: 'Color', inline: true }],
  ['lr-color-picker', 'grid', '--lr-color-picker-radius', 'border-top-left-radius', '13px', { label: 'Color', inline: true }],
  ['lr-color-picker', 'format-button', '--lr-color-picker-radius', 'border-top-left-radius', '13px', { label: 'Color', inline: true }],
  ['lr-code-editor', 'diagnostic-line', '--lr-code-editor-font-family', 'font-family', 'serif', { value: 'a', diagnostics: [{ line: 1, severity: 'error', message: 'Bad' }] }],
  ['lr-markdown', 'table', '--lr-markdown-block-gap', 'margin-bottom', '0px', { content: '| a |\n| - |\n| b |' }],
  ['lr-markdown', 'paragraph', '--lr-markdown-block-gap', 'margin-bottom', '17px', { content: 'One\n\nTwo' }],
  ['lr-token-input', 'token-label', '--lr-token-input-radius', 'border-top-left-radius', '13px', { label: 'Tags', editable: true, value: ['a'] }],
  ['lr-dialog', 'body', '--lr-dialog-spacing', 'padding-left', '17px', { open: true, label: 'Dialog' }],
  ['lr-accordion-item', 'button', '--lr-accordion-item-spacing', 'padding-left', '17px', { label: 'More' }],
  ['lr-period-picker', 'trigger', '--lr-period-picker-radius', 'border-top-left-radius', '13px', { label: 'Period' }],
  ['lr-phone-input', 'input-wrapper', '--lr-phone-input-radius', 'border-top-left-radius', '13px', { label: 'Phone' }],
  ['lr-media-card', 'base', '--lr-media-card-bg', 'background-color', INK, { label: 'Card' }],
  ['lr-calendar', 'day', '--lr-calendar-day-outside-bg', 'background-color', INK, { label: 'Calendar', value: '2026-08-15' }],
  ['lr-callout', 'actions', '--lr-callout-actions-gap', 'column-gap', '17px'],
  ['lr-dock-panel', 'handle', '--lr-dock-panel-handle-size', 'width', '17px', { label: 'Dock', resizable: true }],
  ['lr-tree-item', 'toggle', '--lr-tree-toggle-size', 'width', '61px'],
  ['lr-markdown', 'link', '--lr-markdown-link-color', 'color', INK, { content: '[text](https://example.test/)' }],
];
const content: Record<string, string> = {
  'lr-tab-group': '<lr-tab slot="nav" panel="a">A</lr-tab><lr-tab slot="nav" panel="b">B</lr-tab>',
  'lr-app-rail-item': 'Home',
  'lr-callout': 'Text<button slot="actions">Go</button>',
  'lr-tree-item': 'Root<lr-tree-item>Child</lr-tree-item>',
};

describe('public tokens set on a part of further components', () => {
  for (const [tagName, part, token, property, value, properties] of cases) {
    it(`${tagName}::part(${part}) takes ${token}`, async () => {
      const root = await fixture<HTMLElement>(`<div><style>.themed::part(${part}) { ${token}: ${value}; }</style></div>`);
      const el = document.createElement(tagName) as Updating;
      el.className = 'themed';
      el.innerHTML = content[tagName] ?? '';
      Object.assign(el, properties);
      root.append(el);
      await el.updateComplete;
      const find = (): Element | null => el.shadowRoot!.querySelector(`[part~="${part}"]`);
      await waitUntil(() => find() !== null, `${part} is not rendered`);
      const read = (): string => getComputedStyle(find()!).getPropertyValue(property).trim();
      await waitUntil(() => read() === value, `${property} is ${read()}`);
    });
  }

  it('lr-color-picker takes the hue stops and the checker size on its parts', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(hue-slider) { --lr-color-picker-hue-stops: ${INK}, rgb(4, 5, 6); }
      .themed::part(preview) { --lr-color-picker-checker-size: 13px; }</style>
      <lr-color-picker class="themed" label="Color" inline></lr-color-picker></div>`);
    const el = root.querySelector<Updating>('lr-color-picker')!;
    await el.updateComplete;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="hue-slider"]')!, '::before').backgroundImage).to.contain(INK);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="preview"]')!).backgroundSize).to.match(/^13px( 13px)?$/);
  });

  it('lr-locale-picker::part(listbox) takes --lr-locale-picker-listbox-bg', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(listbox) { --lr-locale-picker-listbox-bg: ${INK}; }</style>
      <lr-locale-picker class="themed" label="Language" without-flags data-lr-surface="solid"></lr-locale-picker></div>`);
    const el = root.querySelector('lr-locale-picker')!;
    el.open = true;
    await el.updateComplete;
    const fill = (): string => getComputedStyle(el.shadowRoot!.querySelector('[part="listbox"]')!).backgroundColor;
    // The surface recipe returns the same color as fractions of 255.
    await waitUntil(() => /0\.0039\d* 0\.0078\d* 0\.0117\d*\)$/.test(fill()), `the fill is ${fill()}`);
  });

  it('lr-activity-feed takes the link color on a part of a windowed entry', async () => {
    for (const part of ['entry', 'entry-text']) {
      const root = await fixture<HTMLElement>(`<div><style>.themed::part(${part}) { --lr-activity-feed-entry-text-link-color: ${INK}; }</style>
        <lr-activity-feed class="themed" expanded virtualize-at="1"></lr-activity-feed></div>`);
      const el = root.querySelector('lr-activity-feed')!;
      el.renderText = () => html`<a href="#a">Link</a>`;
      el.entries = [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }];
      const link = (): Element | null | undefined => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part="entry-text"] a');
      await waitUntil(() => Boolean(link()), 'the windowed entry is rendered');
      expect(getComputedStyle(link()!).color, part).to.equal(INK);
    }
  });

  it('lr-tree-select takes its indent on the indentation part', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(indentation) { --lr-tree-select-indent: 33px; }</style>
      <lr-tree-select class="themed" label="Tree"></lr-tree-select></div>`);
    const el = root.querySelector('lr-tree-select')!;
    el.nodes = [{ id: 'a', label: 'A', children: [{ id: 'b', label: 'B' }] }];
    el.open = true;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="toggle"]') !== null, 'the branch is rendered');
    el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click();
    const widths = (): number[] => [...el.shadowRoot!.querySelectorAll('[part="indentation"]')].map((node) => node.getBoundingClientRect().width);
    await waitUntil(() => widths().includes(33), `the widths are ${widths()}`);
  });

  it('lr-tree-select takes its tag fill with appearance="accent"', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(tag) { --lr-tree-select-tag-bg: ${INK}; }</style>
      <lr-tree-select class="themed" label="Tree" appearance="accent" multiple></lr-tree-select></div>`);
    const el = root.querySelector('lr-tree-select')!;
    el.nodes = [{ id: 'a', label: 'A' }];
    el.value = ['a'];
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="tag"]') !== null, 'the tag is rendered');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="tag"]')!).backgroundColor).to.equal(INK);
  });

  it('lr-combobox keeps a shadow set on its combobox part while it has focus', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(combobox) { --lr-combobox-trigger-shadow: 0 2px 6px ${INK}; }</style>
      <lr-combobox class="themed" label="Pick"></lr-combobox></div>`);
    const el = root.querySelector('lr-combobox')!;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector('[part="combobox"]')!;
    const rest = getComputedStyle(box).boxShadow;
    expect(rest).to.contain(INK);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('input')!);
    await waitUntil(() => box.matches(':focus-within'));
    expect(getComputedStyle(box).boxShadow).to.equal(rest);
  });

  it('lr-reorder-item, lr-message-actions and lr-code-block keep the hover color of a part while pressed', async () => {
    for (const [markup, part] of [
      ['<lr-reorder-list label="Order"><lr-reorder-item class="themed" value="a">A</lr-reorder-item><lr-reorder-item value="b">B</lr-reorder-item></lr-reorder-list>', 'move-down-button'],
      ['<lr-message-actions class="themed"></lr-message-actions>', 'regenerate-button'],
      ['<lr-code-block class="themed" code="a"></lr-code-block>', 'copy-button'],
      ['<lr-markdown class="themed" code-block-header content="```\na\n```"></lr-markdown>', 'code-block-copy'],
    ] as const) {
      const root = await fixture<HTMLElement>(`<div style="--lr-transition-interactive: none"><style>.themed::part(${part}) { --lr-icon-button-hover-color: ${INK}; }</style>${markup}</div>`);
      const el = root.querySelector<Updating>('.themed')!;
      if (part === 'regenerate-button') Object.assign(el, { controls: ['regenerate'] });
      const find = (): HTMLElement | null => {
        const outer = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`);
        return outer?.shadowRoot ? outer.shadowRoot.querySelector<HTMLElement>('[part~="button"]') : outer;
      };
      await waitUntil(() => find() !== null, `${part} is rendered`);
      const control = find()!;
      try {
        await hoverUntilMatched(control, `${part} is hovered`);
        await waitUntil(() => getComputedStyle(control).color === INK, `${part} takes the color on hover`);
        await sendMouse({ type: 'down' });
        await waitUntil(() => control.matches(':active'), `${part} is pressed`);
        await waitUntil(() => getComputedStyle(control).color === INK, `${part} keeps the color while pressed`);
      } finally {
        await resetMouse();
      }
    }
  });

  it('lr-xml-viewer::part(node) takes --lr-xml-viewer-match-color', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(node) { --lr-xml-viewer-match-color: ${INK}; }</style>
      <lr-xml-viewer class="themed"></lr-xml-viewer></div>`);
    const el = root.querySelector('lr-xml-viewer')!;
    el.xml = '<root><item>needle</item><item>needle</item></root>';
    await el.updateComplete;
    await el.search('needle');
    await el.updateComplete;
    const colors = [...el.shadowRoot!.querySelectorAll('[part="node"][data-match]')].map((node) => getComputedStyle(node).outlineColor);
    expect(colors).to.include(INK);
  });

  it('lr-audio-waveform::part(trim-start) takes --lr-audio-waveform-handle-color', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(trim-start) { --lr-audio-waveform-handle-color: ${INK}; }</style>
      <lr-audio-waveform class="themed" trim trim-start="0.5" trim-end="1.5" style="inline-size:400px"></lr-audio-waveform></div>`);
    const player = root.querySelector('lr-audio-waveform')!;
    player.data = wav();
    await waitUntil(() => player.duration === 2, 'clip metadata available', { timeout: 5000 });
    await player.updateComplete;
    expect(getComputedStyle(player.shadowRoot!.querySelector('[part~="trim-start"]')!).backgroundImage).to.contain(INK);
  });

  it('lr-copy-button::part(base) takes --success-color', async () => {
    const root = await fixture<HTMLElement>(`<div><style>.themed::part(base) { --success-color: ${INK}; }</style>
      <lr-copy-button class="themed" value="text"></lr-copy-button></div>`);
    const el = root.querySelector<Updating>('lr-copy-button')!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    base.setAttribute('part', `${base.getAttribute('part')} base-success`);
    expect(getComputedStyle(base).getPropertyValue('--lr-icon-button-color').trim()).to.equal(INK);
  });
});
