import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { countCalls } from '../../test/scale-budgets.js';
import '../components/lr-dropdown.js';
import '../components/lr-flow-canvas.js';
import '../components/lr-json-viewer.js';
import '../components/lr-markdown-editor.js';
import '../components/lr-rich-text-editor.js';
import '../components/lr-scroller.js';
import '../components/lr-tile-map.js';
import '../components/lr-virtual-list.js';
import '../components/lr-xml-viewer.js';
import type { LyraFlowCanvas } from '../components/lr-flow-canvas.js';
import type { LyraScroller } from '../components/lr-scroller.js';
import type { LyraVirtualList } from '../components/lr-virtual-list.js';
import { ChartTokenCache } from '../components/charts/chart/chart-token-cache.js';
import { AnchoredValidityController } from './anchored-validity.js';
import { placeAnchoredSurface } from './positioner.js';

interface Renders { performUpdate(): void; updateComplete: Promise<unknown> }

/** Mounts `element` under a counter of its own renders and waits until it stays quiet. */
async function mountRenders(element: HTMLElement): Promise<number> {
  const renders = countCalls(element as unknown as Renders, 'performUpdate');
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.append(element);
  for (let i = 0; i < 8; i++) await nextFrame();
  renders.restore();
  return renders.calls;
}

/** Counts the style reads of `element` while `work` runs. */
function styleReads(element: Element, work: () => void): number {
  const original = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
    if (target === element) reads++;
    return original.call(window, target, pseudo);
  }) as typeof window.getComputedStyle;
  try { work(); } finally { window.getComputedStyle = original; }
  return reads;
}

describe('work done once', () => {
  it('renders a virtual list again only when a new viewport height changes its rows', async () => {
    const list = await fixture<LyraVirtualList<number>>(html`<lr-virtual-list
      style="--lr-virtual-list-height:200px" row-height="40" .items=${[1, 2, 3]}
      .renderItem=${(item: number) => html`Row ${item}`} .keyFunction=${(item: number) => item}></lr-virtual-list>`);
    for (let i = 0; i < 4; i++) await nextFrame();
    const renders = countCalls(list as unknown as Renders, 'performUpdate');
    try {
      list.style.setProperty('--lr-virtual-list-height', '260px');
      for (let i = 0; i < 4; i++) await nextFrame();
      expect(renders.calls, 'every row is already mounted').to.equal(0);
      list.items = Array.from({ length: 100 }, (_, index) => index);
      await list.updateComplete;
      const before = list.renderedRows.length;
      list.style.setProperty('--lr-virtual-list-height', '600px');
      await waitUntil(() => list.renderedRows.length > before, 'a taller viewport shows more rows');
    } finally { renders.restore(); }
  });

  it('mounts a small flow canvas with one render for its content and one for its measured layout', async () => {
    const canvas = document.createElement('lr-flow-canvas') as LyraFlowCanvas;
    canvas.style.cssText = 'width:600px;height:400px';
    canvas.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 240, y: 0 } }];
    canvas.edges = [{ id: 'ab', source: 'a', target: 'b' }];
    const names = countCalls(canvas as unknown as { nodeControlText(node: object): string }, 'nodeControlText');
    expect(await mountRenders(canvas)).to.be.at.most(2);
    names.restore();
    expect(names.calls, 'one name per node and render').to.be.at.most(4);
    expect(canvas.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
  });

  it('mounts a scroller once while its content fits, and again when an edge is free', async () => {
    const make = (width: string): LyraScroller => {
      const scroller = document.createElement('lr-scroller') as LyraScroller;
      scroller.controls = true;
      scroller.style.inlineSize = '200px';
      scroller.innerHTML = `<div style="inline-size:${width}">Items</div>`;
      return scroller;
    };
    expect(await mountRenders(make('50px'))).to.equal(1);
    const wide = make('900px');
    expect(await mountRenders(wide)).to.equal(2);
    expect(wide.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!.disabled).to.equal(false);
  });

  it('asks for a validation message only when a state shows one', async () => {
    const host: ReactiveControllerHost = {
      addController: () => {}, removeController: () => {}, requestUpdate: () => {}, updateComplete: Promise.resolve(true),
    };
    const shown: (string | undefined)[] = [];
    const internals = { setValidity: (_flags: ValidityStateFlags, message?: string) => { shown.push(message); } };
    const controller = new AnchoredValidityController(host, internals as unknown as ElementInternals, () => null);
    let language = 'en';
    let messages = 0;
    const message = (): string => { messages++; return `Required ${language}`; };
    controller.setValidity({}, message);
    expect(messages, 'a valid state').to.equal(0);
    controller.setValidity({ valueMissing: true }, message);
    expect(messages).to.equal(1);
    language = 'fr';
    controller.hostUpdated();
    await Promise.resolve();
    await Promise.resolve();
    expect(messages, 'one refresh after a host update, retry included').to.equal(2);
    expect(shown.at(-1)).to.equal('Required fr');
  });

  it('reads the scroll containers an anchor and its popup share once', async () => {
    const outer = await fixture<HTMLElement>(html`<div style="overflow:auto;height:200px"><div>
      <span><button>Anchor</button></span><div class="popup">Popup</div></div></div>`);
    const anchor = outer.querySelector('button')!;
    const popup = outer.querySelector<HTMLElement>('.popup')!;
    const shared = outer.firstElementChild!;
    let stop = (): void => {};
    const observed: EventTarget[] = [];
    const listen = outer.addEventListener;
    outer.addEventListener = function (this: HTMLElement, ...args: Parameters<typeof listen>) {
      if (args[0] === 'scroll') observed.push(this);
      return listen.apply(this, args);
    } as typeof listen;
    try {
      const reads = styleReads(shared, () => { stop = placeAnchoredSurface(anchor, popup, { strategy: 'absolute' }); });
      expect(observed.length, 'the shared container is still followed').to.equal(1);
      // Floating UI's own resize listeners read it for each of the two elements.
      expect(reads).to.be.at.most(3);
    } finally { stop(); Reflect.deleteProperty(outer, 'addEventListener'); }
  });

  it('shares one style declaration between the token reads of a chart draw', async () => {
    const scope = await fixture<HTMLElement>(html`<div style="--lr-test-line:4px;--lr-test-line-color:#123456"></div>`);
    const cache = new ChartTokenCache(scope);
    const reads = styleReads(scope, () => {
      cache.beginThemeDraw();
      cache.sync();
      for (let i = 0; i < 4; i++) {
        expect(cache.styleNumber('--lr-test-line', undefined, 1)).to.equal(4 + i);
        scope.style.setProperty('--lr-test-line', `${5 + i}px`);
      }
      cache.styleColor('--lr-test-line-color', '#000000');
      cache.rememberTheme();
    });
    // Resolving the color text itself may read the scope once more.
    expect(reads).to.be.at.most(2);
    expect(cache.hasThemeChanged()).to.equal(false);
  });
});

describe('texts resolved once per render', () => {
  const regions = [{ code: 'AA', value: 1 }];
  const tiles = { AA: [0, 0], BB: [1, 0], CC: [2, 0] };
  const cases: ReadonlyArray<[string, string, object]> = [
    ['lr-json-viewer', 'copy', { copyable: true, expandDepth: 3, data: { a: 1, b: 2, c: 3, d: 4 } }],
    ['lr-xml-viewer', 'copy', { copyable: true, xml: '<a><b/><c/><d/></a>' }],
    ['lr-tile-map', 'noData', { regions, tiles }],
    ['lr-markdown-editor', 'kbdControlVisual', { shortcutIsMac: false }],
    ['lr-rich-text-editor', 'kbdControlVisual', { shortcutIsMac: false }],
    ['lr-dropdown', 'menuLabel', {}],
  ];
  for (const [name, key, properties] of cases) {
    it(`${name}: ${key}`, async () => {
      const element = document.createElement(name) as HTMLElement & Renders & { localize(key: string, ...rest: unknown[]): string };
      Object.assign(element, properties);
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const localize = element.localize;
      let calls = 0;
      element.localize = function (...args) { if (args[0] === key) calls++; return localize.apply(this, args); };
      const renders = countCalls(element as Renders, 'performUpdate');
      host.append(element);
      for (let i = 0; i < 6; i++) await nextFrame();
      expect(calls, 'the text is used').to.be.greaterThan(0);
      if (name === 'lr-dropdown') expect(calls).to.be.at.most(3);
      // The document toolbar has a copy button of its own.
      else expect(calls).to.be.at.most(renders.calls * (key === 'copy' ? 2 : 1));
    });
  }
});
