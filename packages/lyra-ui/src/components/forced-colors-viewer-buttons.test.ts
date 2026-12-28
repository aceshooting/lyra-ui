import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import { agentActionButtonStyles } from './agent-tools/agent-action-button.styles.js';
import './lr-embedding-explorer.js';
import './lr-entity-chip.js';
import './lr-highlight-layer.js';
import './lr-json-schema-viewer.js';
import './lr-openapi-viewer.js';
import './lr-page-rail.js';
import './lr-tool-param-form.js';
import './lr-trace-tree.js';
import './lr-xml-viewer.js';

type Mounted = HTMLElement & { updateComplete?: Promise<unknown> };

const actions = async (): Promise<Mounted> => {
  const host = await fixture<Mounted>(html`<div style="--lr-border-width-thin: 1px; --lr-border-width-medium: 2px"></div>`);
  const root = host.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [agentActionButtonStyles.styleSheet!];
  root.innerHTML = '<button data-agent-action="neutral">Edit</button><button data-agent-action="brand">Run</button>';
  return host;
};
const api = (): Promise<Mounted> => fixture(html`<lr-openapi-viewer with-navigation
  .spec=${{ openapi: '3.1.0', paths: { '/books': { get: { tags: ['Books'], responses: {} } } } }}></lr-openapi-viewer>`);
const rail = (): Promise<Mounted> => fixture(html`<lr-page-rail page-count="3"></lr-page-rail>`);
const trace = (): Promise<Mounted> => fixture(html`<lr-trace-tree active-span-id="a" .spans=${[
  { id: 'a', name: 'A', kind: 'agent', startMs: 0, endMs: 9, status: 'success' },
  { id: 'b', parentId: 'a', name: 'B', kind: 'tool', startMs: 1, endMs: 5, status: 'success' }]}></lr-trace-tree>`);
const xml = (): Promise<Mounted> => fixture(html`<lr-xml-viewer copyable .xml=${'<a><b id="1">x</b></a>'}
  .highlights=${[{ id: 'h', label: 'H', anchor: { kind: 'node-path', path: [0] } }]}></lr-xml-viewer>`);
const overlap = { x: 10, y: 10, width: 20, height: 20 };

const CASES: ReadonlyArray<readonly [name: string, mount: () => Promise<Mounted>, selector: string]> = [
  ['a plain agent action', actions, '[data-agent-action="neutral"]'],
  ['the main agent action', actions, '[data-agent-action="brand"]'],
  ['a node of lr-json-schema-viewer', () => fixture(html`<lr-json-schema-viewer
    .schema=${{ type: 'object', properties: { query: { type: 'string' } } }}></lr-json-schema-viewer>`), '[part="node-trigger"]'],
  ['an action of lr-highlight-layer', async () => (await fixture(html`<div style="position: relative; inline-size: 300px; block-size: 300px">
    <lr-highlight-layer .items=${[{ id: 'a', label: 'A', rects: [overlap] }, { id: 'b', label: 'B', rects: [overlap] }]}></lr-highlight-layer>
  </div>`)).querySelector<Mounted>('lr-highlight-layer')!, '[part="highlight-action"]'],
  ['a button of lr-openapi-viewer', api, 'button:not(:disabled, [aria-current="true"])'],
  ['another page of lr-page-rail', rail, '[part="page"]'],
  ['the current page of lr-page-rail', rail, '[part~="page-current"]'],
  ['another row of lr-trace-tree', trace, '[part="row"]:not([data-active])'],
  ['the toggle in the current row of lr-trace-tree', trace, '[data-active] [part="toggle"]'],
  ['the toggle of lr-xml-viewer', xml, '[part="toggle"]'],
  ['the copy button of lr-xml-viewer', xml, '[part="copy-button"]'],
];

/** The first visible match, also in the virtual list that a viewer renders its rows into. */
function visible(el: Mounted, selector: string): HTMLElement | undefined {
  const roots = [el.shadowRoot!, el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot];
  return roots.flatMap((root) => (root ? [...root.querySelectorAll<HTMLElement>(selector)] : []))
    .find((part) => part.getClientRects().length > 0);
}

/** The color directly under the outline, which lies inside the edge. */
function fillOf(part: Element): string {
  for (let node: Element | null = part; node; node = node.parentElement) {
    const { backgroundColor } = getComputedStyle(node);
    if (backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent') return backgroundColor;
  }
  return '';
}

describe('buttons of viewers and agent tools in forced colors', () => {
  for (const [name, mount, selector] of CASES) {
    it(`shows the pointer on ${name}`, async function () {
      const el = await mount();
      await waitUntil(() => visible(el, selector), 'the part is there');
      if (!(await enterForcedColors())) this.skip();
      const part = visible(el, selector)!;
      part.style.transition = 'none';
      const cue = (): readonly string[] => {
        const style = getComputedStyle(part);
        expect(style.outlineStyle).to.not.equal('none');
        expect(style.outlineColor).to.not.equal(fillOf(part));
        return [style.outlineStyle, style.outlineWidth];
      };
      try {
        await hoverUntilMatched(part, 'the pointer is on the part');
        const hovered = cue();
        // The current page keeps the outline of its state.
        if (selector.includes('page-current')) return;
        await sendMouse({ type: 'down' });
        await waitUntil(() => part.matches(':active'), 'the part is pressed');
        expect(cue(), 'press and hover differ').to.not.deep.equal(hovered);
      } finally {
        await resetMouse();
        await setForcedColors('none');
      }
    });
  }

  const columns = { ids: ['a', 'b'], x: Float32Array.of(1, 2), y: Float32Array.of(1, 2) };
  const DISABLED: ReadonlyArray<readonly [name: string, mount: () => Promise<Mounted>, selector: string]> = [
    ['lr-entity-chip', () => fixture(html`<lr-entity-chip text="Ada"></lr-entity-chip>`), '[part="base"]:disabled'],
    ['lr-embedding-explorer', () => fixture(html`<lr-embedding-explorer .pointColumns=${columns}></lr-embedding-explorer>`), '[part="page-button"]:disabled'],
    ['lr-tool-param-form', () => fixture(html`<lr-tool-param-form disabled
      .schema=${{ type: 'object', properties: { city: { type: 'string' } } }}></lr-tool-param-form>`), 'input.control:disabled'],
  ];
  for (const [name, mount, selector] of DISABLED) {
    it(`shows a disabled control of ${name} in undimmed gray`, async function () {
      const el = await mount();
      await waitUntil(() => visible(el, selector), 'the part is there');
      if (!(await enterForcedColors())) this.skip();
      try {
        const probe = await fixture<HTMLElement>(html`<span style="forced-color-adjust: none; color: GrayText"></span>`);
        const { color, opacity } = getComputedStyle(visible(el, selector)!);
        expect([color, opacity]).to.deep.equal([getComputedStyle(probe).color, '1']);
      } finally {
        await setForcedColors('none');
      }
    });
  }
});
