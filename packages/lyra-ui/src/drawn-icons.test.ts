import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { enterForcedColors, setForcedColors } from '../test/wtr-media.js';
import './components/lr-calendar.js';
import './components/lr-data-grid.js';
import './components/lr-input.js';
import './components/lr-neighbor-list.js';
import './components/lr-number-input.js';
import './components/lr-openapi-viewer.js';
import './components/lr-scheduler.js';
import './components/lr-subagent-panel.js';
import './components/lr-test-results.js';
import './components/lr-transfer-manager.js';
import './components/lr-tree.js';
import './components/lr-zoomable-frame.js';

// Controls and marks whose icon is drawn, so that it looks the same with every font. One row per place.

const statuses = ['passed', 'failed', 'skipped'].map((status) => ({ id: status, name: status, status }));
const spec = { openapi: '3.1.0', info: { title: 'Books', version: '1' }, paths: { '/books': { get: { tags: ['Books'] } } } };
const run = { id: 'run', label: 'Search', status: 'running' };
const treeSource = {
  revision: 1,
  project: async () => ({
    state: 'rows',
    total: 1,
    rows: {
      count: 1,
      keyAt: () => 'a',
      indexOfKey: () => 0,
      itemAt: () => ({ key: 'a', value: { id: 'a', label: 'A' }, parentKey: null, level: 1, position: 1, setSize: 1, childCount: 1, expanded: false, selected: false }),
    },
  }),
};

interface Place {
  readonly name: string;
  readonly view: TemplateResult;
  /** The control or mark, searched through every shadow root. */
  readonly at: string;
  /** How many the view shows. */
  readonly count?: number;
  /** A mark beside text, not a control of its own: no minimum size and no centre to check. */
  readonly mark?: true;
  /** Room the view needs to show it; 320px without. */
  readonly width?: number;
}

const places: readonly Place[] = [
  { name: 'data grid column menu', at: '[part~="column-menu-button"]', view: html`<lr-data-grid aria-label="People" with-column-menu .columns=${[{ field: 'name', label: 'Name' }]} .data=${[{ name: 'Ada' }]}></lr-data-grid>` },
  { name: 'calendar previous and next', at: '[part~="previous-button"], [part~="next-button"]', count: 2, view: html`<lr-calendar></lr-calendar>` },
  { name: 'scheduler previous and next', at: '[part~="previous-button"], [part~="next-button"]', count: 2, view: html`<lr-scheduler></lr-scheduler>` },
  { name: 'tree reorder handle', at: '[part~="reorder-handle"]', mark: true, view: html`<lr-tree label="Files" pointer-reorderable .data=${[{ id: 'a', label: 'A' }]}></lr-tree>` },
  { name: 'source tree toggle', at: '[part~="source-toggle"]', mark: true, view: html`<lr-tree label="Source" .treeSource=${treeSource}></lr-tree>` },
  { name: 'transfer manager open', at: '[part~="disclosure"] > .chevron', mark: true, view: html`<lr-transfer-manager></lr-transfer-manager>` },
  { name: 'transfer manager closed', at: '[part~="disclosure"] > .chevron', mark: true, view: html`<lr-transfer-manager collapsed></lr-transfer-manager>` },
  { name: 'subagent cancel', at: '[part~="cancel"]', view: html`<lr-subagent-panel .runs=${[run]}></lr-subagent-panel>` },
  { name: 'test status', at: '[part~="test-status"] > [aria-hidden]', count: 3, mark: true, view: html`<lr-test-results .suites=${[{ id: 's', name: 'Suite', tests: statuses }]}></lr-test-results>` },
  { name: 'neighbor direction', at: '[part~="direction"]', count: 3, mark: true, view: html`<lr-neighbor-list .rows=${['out', 'in', 'both'].map((direction) => ({ direction, relation: 'knows', node: { id: direction, label: direction } }))}></lr-neighbor-list>` },
  { name: 'number input delete key', at: '[part~="keypad-key"][aria-label="Backspace"]', view: html`<lr-number-input keypad label="Amount"></lr-number-input>` },
  { name: 'input delete key', at: '[part~="keypad-key"][aria-label="Backspace"]', view: html`<lr-input keypad label="Amount"></lr-input>` },
  { name: 'zoomable frame zoom', at: '[part~="zoom-in-button"], [part~="zoom-out-button"]', count: 2, view: html`<lr-zoomable-frame srcdoc="<p>Page</p>"></lr-zoomable-frame>` },
  { name: 'openapi navigation toggle', width: 900, at: '[part~="nav-toggle"]', view: html`<lr-openapi-viewer with-navigation .spec=${spec}></lr-openapi-viewer>` },
];

function find(root: ParentNode, selector: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('*')].flatMap((element) => [
    ...(element.matches(selector) ? [element] : []),
    ...(element.shadowRoot ? find(element.shadowRoot, selector) : []),
  ]);
}

const middle = (box: DOMRect): [number, number] => [box.x + box.width / 2, box.y + box.height / 2];
/** The drawing of a slot's default content counts as content of the control. */
const drawing = (element: HTMLElement): SVGSVGElement | null => element.querySelector('svg');

describe('drawn icons', () => {
  for (const { name, view, at, count = 1, mark, width = 320 } of places) {
    it(`draws the ${name}`, async () => {
      for (const dir of ['ltr', 'rtl']) {
        const host = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size:${width}px">${view}</div>`);
        await waitUntil(() => find(host, at).filter(drawing).length >= count, `${name} ${dir}: no drawing`);
        const found = find(host, at);
        expect(found.length, 'number of places').to.equal(count);
        for (const element of found) {
          const icon = drawing(element)!;
          const box = element.getBoundingClientRect();
          const iconBox = icon.getBoundingClientRect();
          expect(element.textContent!.trim(), 'no character beside the drawing').to.equal('');
          expect(iconBox.width, 'visible').to.be.greaterThan(5);
          expect(getComputedStyle(icon).stroke, 'takes the text colour').to.equal(getComputedStyle(element).color);
          if (mark) continue;
          expect(element.getAttribute('aria-label') ?? '', 'accessible name').to.not.equal('');
          expect(Math.min(box.width, box.height), 'click area').to.be.at.least(24);
          const [x, y] = middle(box);
          const [iconX, iconY] = middle(iconBox);
          expect(Math.max(Math.abs(x - iconX), Math.abs(y - iconY)), 'centred').to.be.at.most(0.75);
        }
      }
    });
  }

  it('keeps the drawings visible with forced colours', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const host = await fixture<HTMLElement>(html`<div>${places.map(({ view }) => view)}</div>`);
      for (const { name, at } of places) {
        await waitUntil(() => find(host, at).some(drawing), name);
        for (const element of find(host, at)) {
          const icon = drawing(element);
          if (icon) expect(getComputedStyle(icon).stroke, name).to.equal(getComputedStyle(element).color);
        }
      }
    } finally {
      await setForcedColors('none');
    }
  });
});
