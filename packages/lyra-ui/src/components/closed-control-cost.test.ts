import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import type { LyraAppRail } from './lr-app-rail.js';
import type { LyraHeatmap } from './lr-heatmap.js';
import type { LyraTabGroup } from './lr-tab-group.js';
import { setFlagUrlResolver } from './media/flag/flag.class.js';
import './lr-app-rail.js';
import './lr-combobox.js';
import './lr-confirm-bar.js';
import './lr-copy-button.js';
import './lr-dropdown.js';
import './lr-heatmap.js';
import './lr-locale-picker.js';
import './lr-select.js';
import './lr-tab.js';
import './lr-tab-group.js';

/** Template line breaks in the element's own shadow root and in those of its parts. */
function formattingTextNodes(root: ParentNode): number {
  let count = 0;
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && /^\s*\n\s*$/.test((node as Text).data)) count += 1;
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    count += formattingTextNodes(node as Element);
    const { shadowRoot } = node as Element;
    if (shadowRoot) count += formattingTextNodes(shadowRoot);
  }
  return count;
}

/** Counts reads of an inherited layout getter on one element while `run` executes. */
async function readsDuring(el: HTMLElement, property: 'clientWidth' | 'offsetWidth', run: () => Promise<unknown>): Promise<number> {
  const prototype = property === 'clientWidth' ? Element.prototype : HTMLElement.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, property)!;
  let reads = 0;
  Object.defineProperty(el, property, {
    configurable: true,
    get() {
      reads += 1;
      return original.get!.call(el) as number;
    },
  });
  try {
    await run();
  } finally {
    Reflect.deleteProperty(el, property);
  }
  return reads;
}

describe('cost of closed and resting controls', () => {
  before(() => setFlagUrlResolver(async () => 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E'));
  after(() => setFlagUrlResolver(null));

  for (const [name, template] of [
    ['lr-select', html`<lr-select label="Fruit"></lr-select>`],
    ['lr-combobox', html`<lr-combobox label="Fruit"></lr-combobox>`],
    ['lr-locale-picker', html`<lr-locale-picker label="Language"></lr-locale-picker>`],
    ['lr-dropdown', html`<lr-dropdown></lr-dropdown>`],
    ['lr-copy-button', html`<lr-copy-button value="text"></lr-copy-button>`],
    ['lr-confirm-bar', html`<lr-confirm-bar tool-name="deploy"></lr-confirm-bar>`],
    ['lr-tab-group', html`<lr-tab-group></lr-tab-group>`],
  ] as const) {
    it(`${name} creates no text nodes for the line breaks of its template`, async () => {
      const el = await fixture(template);
      await twoFrames();
      expect(formattingTextNodes(el.shadowRoot!)).to.equal(0);
    });
  }

  it('repaints a visible heatmap without reading its width for the deferred frame', async () => {
    const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="display:block;width:300px"
      .data=${{ rowLabels: ['a'], colLabels: ['x', 'y'], values: [[1, 2]] }}></lr-heatmap>`);
    await twoFrames();
    const reads = await readsDuring(el, 'clientWidth', async () => {
      el.multiple = true;
      await el.updateComplete;
      (el as unknown as { requestDraw(): void }).requestDraw();
    });
    expect(reads).to.equal(0);
  });

  it('does not measure the rail to end a resize that never started', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" resizable mobile-breakpoint="0px"></lr-app-rail>`);
    await twoFrames();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const reads = await readsDuring(base, 'offsetWidth', async () => {
      el.resizable = false;
      await el.updateComplete;
    });
    expect(reads).to.equal(0);
  });

  it('places a new rail resizer once per update', async () => {
    const el = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" mobile-breakpoint="0px"></lr-app-rail>`);
    await twoFrames();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const measure = base.getBoundingClientRect.bind(base);
    let measured = 0;
    base.getBoundingClientRect = () => { measured += 1; return measure(); };
    el.resizable = true;
    await el.updateComplete;
    expect(measured).to.equal(1);
    const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    expect(resizer.style.getPropertyValue('inset-inline-start')).to.match(/px$/);
  });

  it('binds the scroll buttons of a tab strip once it overflows', async () => {
    const presses = new Set<string>();
    const original = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never]) {
      const button = this as Partial<Element>;
      if (button.getAttribute?.('part')?.includes('scroll-button')) presses.add(type);
      original.call(this, type, ...rest);
    } as typeof original;
    try {
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="display:block;inline-size:900px"
        >${['One', 'Two', 'Three', 'Four'].map((label) => html`<lr-tab panel=${label}>${label} long label</lr-tab>`)}</lr-tab-group>`);
      await twoFrames();
      expect([...presses], 'listeners while every tab fits').to.deep.equal([]);
      el.style.inlineSize = '160px';
      const end = (): HTMLElement | null => el.shadowRoot!.querySelector('[part~="scroll-button-end"]:not([hidden])');
      await waitUntil(() => end() !== null, 'the narrow strip shows its end button');
      expect([...presses]).to.include.members(['click', 'pointerdown', 'pointerup', 'lostpointercapture']);
      const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
      end()!.click();
      await waitUntil(() => Math.abs(list.scrollLeft) > 0, 'the button scrolls the strip');
    } finally {
      EventTarget.prototype.addEventListener = original;
    }
  });
});
