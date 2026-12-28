import { fixture, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../test/wtr-mouse.js';
import './lr-combobox.js';
import './lr-date-picker.js';
import './lr-drawer.js';
import './lr-option.js';
import './lr-search-query-input.js';
import './lr-select.js';
import './lr-sequence-playback.js';
import './lr-time-range.js';
import './lr-transfer-list.js';
import './lr-tree-select.js';

type Updating = HTMLElement & { updateComplete: Promise<unknown> };
const INK = 'rgb(1, 2, 3)';
const option = '<lr-option value="a">Apple</lr-option>';
const query = { label: 'Query', facets: [{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }], value: 'status:open' };
const ranges = { label: 'Range', presets: [{ label: 'All', start: 0, end: 100 }, { label: 'Half', start: 0, end: 50 }] };
const dates = { mode: 'range', presets: [{ label: 'One', start: '2026-08-13', end: '2026-08-19' }] };
const transfer = { label: 'Roles', searchable: true, items: [{ value: 'viewer', label: 'Viewer' }] };
const tree = { label: 'Team', searchable: true, open: true, nodes: [{ id: 'eng', label: 'Engineering' }] };

interface Case {
  tag: string;
  /** The part that gets the token, with an optional attribute that only the measured element has. */
  part: string;
  only?: string;
  token: string;
  property: string;
  value: string;
  props?: Record<string, unknown>;
  content?: string;
  act?: 'click' | 'hover' | 'search-hover';
}
const cases: readonly Case[] = [
  ...['lr-select', 'lr-combobox'].flatMap((tag): Case[] => (['tag', 'option'] as const).flatMap((part) => {
    const common = { tag, part, only: '[data-unknown-value]', content: option, props: { label: 'Fruit', multiple: true, withUnknownOption: true, value: ['zzz'], open: part === 'option' } };
    return [
      { ...common, token: `--${tag}-unknown-value-border-color`, property: 'border-top-color', value: INK },
      { ...common, token: `--${tag}-unknown-value-border-style`, property: 'border-top-style', value: 'dotted' },
    ];
  })),
  { tag: 'lr-search-query-input', part: 'clear-button', token: '--lr-search-query-input-radius', property: 'border-top-left-radius', value: '13px', props: { ...query, withClear: true } },
  { tag: 'lr-search-query-input', part: 'token-remove', token: '--lr-search-query-input-token-radius', property: 'border-top-left-radius', value: '13px', props: query },
  { tag: 'lr-transfer-list', part: 'search', token: '--lr-transfer-list-pane-border-color', property: 'border-bottom-color', value: INK, props: transfer },
  { tag: 'lr-transfer-list', part: 'search-clear', token: '--lr-transfer-list-search-clear-hover-bg', property: 'background-color', value: INK, props: transfer, act: 'search-hover' },
  { tag: 'lr-tree-select', part: 'search-clear', token: '--lr-tree-select-search-clear-hover-bg', property: 'background-color', value: INK, props: tree, act: 'search-hover' },
  { tag: 'lr-time-range', part: 'preset-button', token: '--lr-time-range-preset-selected-bg', property: 'background-color', value: INK, props: ranges, act: 'click' },
  { tag: 'lr-time-range', part: 'preset-button', token: '--lr-time-range-preset-hover-border-color', property: 'border-top-color', value: INK, props: ranges, act: 'hover' },
  { tag: 'lr-date-picker', part: 'preset-button', token: '--lr-date-picker-preset-selected-color', property: 'color', value: INK, props: dates, act: 'click' },
  { tag: 'lr-date-picker', part: 'preset-button', token: '--lr-date-picker-preset-hover-bg', property: 'background-color', value: INK, props: dates, act: 'hover' },
  { tag: 'lr-drawer', part: 'panel', token: '--lr-overlay-radius', property: 'border-top-left-radius', value: '13px', props: { label: 'Filters', floating: true, open: true } },
  { tag: 'lr-sequence-playback', part: 'play-button', token: '--lr-icon-button-size', property: 'font-size', value: '35px', props: { itemCount: 5 } },
];

describe('public tokens set on a part that a shared sheet paints', () => {
  for (const { tag, part, only = '', token, property, value, props, content, act } of cases) {
    it(`${tag}::part(${part}) takes ${token}`, async () => {
      const set = token === '--lr-icon-button-size' ? '100px' : value;
      const root = await fixture<HTMLElement>(`<div><style>.themed::part(${part}) { ${token}: ${set}; }</style></div>`);
      const el = document.createElement(tag) as Updating & { open?: boolean };
      el.className = 'themed';
      el.innerHTML = content ?? '';
      Object.assign(el, props);
      root.append(el);
      await el.updateComplete;
      const find = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]${only}`);
      try {
        if (act === 'search-hover') {
          await waitUntil(() => el.shadowRoot!.querySelector('[part="search-input"]') !== null, 'the search field is not rendered');
          const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
          input.value = 'e';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        await waitUntil(() => find() !== null, `${part} is not rendered`);
        if (act === 'click') find()!.click();
        else if (act) await hoverUntilMatched(find()!, `${part} is not hovered`);
        const read = (): string => getComputedStyle(find()!).getPropertyValue(property).trim();
        await waitUntil(() => read() === value, `${property} is ${read()}`);
      } finally {
        if (act) await resetMouse();
        if (el.open) { el.open = false; await el.updateComplete; }
      }
    });
  }
});
