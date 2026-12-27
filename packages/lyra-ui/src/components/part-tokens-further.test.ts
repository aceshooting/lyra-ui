import { expect, fixture, waitUntil } from '@open-wc/testing';
import { wav } from '../../test/wav-fixture.js';
import './lr-accordion-item.js';
import './lr-app-rail-item.js';
import './lr-audio-waveform.js';
import './lr-calendar.js';
import './lr-callout.js';
import './lr-context-meter.js';
import './lr-copy-button.js';
import './lr-data-grid.js';
import './lr-dialog.js';
import './lr-dock-panel.js';
import './lr-markdown.js';
import './lr-media-card.js';
import './lr-pagination.js';
import './lr-period-picker.js';
import './lr-phone-input.js';
import './lr-sparkline.js';
import './lr-tab-group.js';
import './lr-tab.js';
import './lr-tree-item.js';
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
