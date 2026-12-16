import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { toRgba } from '../../../test/color-contrast.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-diff-view.js';
import '../lr-export-button.js';
import '../lr-json-viewer.js';
import '../lr-tab-group.js';
import '../lr-tab.js';
import '../lr-tab-panel.js';
import '../lr-date-input.js';
import '../lr-time-range.js';
import '../lr-graph-query-builder.js';
import '../lr-segmented.js';
import '../lr-conversation-item.js';
import '../lr-tree.js';
import '../lr-tree-item.js';
import '../lr-reorder-list.js';
import '../lr-reorder-item.js';

/** With only a hover fill authored, the pressed fill must step from it (red), not from a default. */
async function expectPressFromHover(target: HTMLElement): Promise<void> {
  const fill = () => toRgba(getComputedStyle(target).backgroundColor);
  try {
    await hoverUntilMatched(target, 'the pointer reaches the control');
    await waitUntil(() => { const [r, g, b] = fill(); return r === 200 && g === 0 && b === 0; }, 'the hover fill paints', { timeout: 4000 });
    await sendMouse({ type: 'down' });
    await waitUntil(() => target.matches(':active') && fill()[0] !== 200, 'the press paints its own fill', { timeout: 4000 });
    const [r, g, b] = fill();
    expect(r - Math.max(g, b), 'the press is a step from the authored red').to.be.greaterThan(100);
  } finally {
    await resetMouse();
  }
}
const red = 'rgb(200, 0, 0)';
const still = '--lr-transition-interactive: none';

it('lr-diff-view copy button', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view copyable style=${`${still}; --lr-diff-view-copy-hover-bg: ${red}`} .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
  await expectPressFromHover(el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!);
});

it('lr-diff-view highlight action', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view style=${`${still}; --lr-diff-view-highlight-action-hover-bg: ${red}`}
    .oldText=${'a\nb'} .newText=${'a\nc'} .highlights=${[{ id: 'h1', anchor: { kind: 'line-range', start: 1 } }]}></lr-diff-view>`);
  await expectPressFromHover(el.shadowRoot!.querySelector<HTMLElement>('[part="line-highlight-action"]')!);
});

it('lr-export-button trigger', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-export-button style=${`${still}; --lr-export-button-hover-bg: ${red}`}></lr-export-button>`);
  await el.updateComplete;
  await expectPressFromHover(el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!);
});

it('lr-json-viewer copy button', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-json-viewer copyable style=${`${still}; --lr-json-viewer-copy-hover-bg: ${red}`} .value=${{ a: 1 }}></lr-json-viewer>`);
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector('[part~="copy-button"]') !== null, 'the copy button renders');
  await expectPressFromHover(el.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]')!);
});

/** Mounts `markup` with only the hover token set to red and returns the shadow part to press. */
async function part(markup: string, token: string, selector: string, host = (root: HTMLElement) => root.firstElementChild as HTMLElement): Promise<HTMLElement> {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  wrapper.innerHTML = markup;
  const el = host(wrapper);
  el.style.setProperty(token, red);
  el.style.setProperty('--lr-transition-interactive', 'none');
  await (el as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
  await waitUntil(() => el.shadowRoot?.querySelector(selector) != null, `${selector} renders`);
  return el.shadowRoot!.querySelector<HTMLElement>(selector)!;
}

it('lr-tab close button', async () => {
  await expectPressFromHover(await part('<lr-tab closable panel="a">A</lr-tab>', '--lr-tab-close-hover-bg', '[part~="close-button"]'));
});

it('lr-date-input calendar toggle', async () => {
  await expectPressFromHover(await part('<lr-date-input label="Date"></lr-date-input>', '--lr-date-input-action-hover-bg', '[part="expand-button"]'));
});

it('lr-time-range handle', async () => {
  await expectPressFromHover(await part('<lr-time-range aria-label="Hours" style="inline-size: 20rem"></lr-time-range>', '--lr-time-range-handle-hover-bg', '[part^="handle"]'));
});

it('lr-graph-query-builder run button', async () => {
  await expectPressFromHover(await part('<lr-graph-query-builder></lr-graph-query-builder>', '--lr-graph-query-builder-run-hover-bg', '[part="run-button"]'));
});

it('lr-segmented unselected segment', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-segmented aria-label="View" value="a" style=${`${still}; --lr-segmented-hover-bg: ${red}`}
    .items=${[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }]}></lr-segmented></div>`);
  const el = wrapper.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-segmented')!;
  await el.updateComplete;
  await expectPressFromHover(el.shadowRoot!.querySelector<HTMLElement>('[part="segment"][aria-checked="false"]')!);
});

it('lr-tab-group unselected tab', async () => {
  const target = await part('<lr-tab-group><lr-tab panel="a" active>A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab-panel name="a" active>1</lr-tab-panel><lr-tab-panel name="b">2</lr-tab-panel></lr-tab-group>',
    '--lr-tab-group-tab-hover-bg', '[part="tab"][aria-selected="false"]');
  await expectPressFromHover(target);
});

it('lr-conversation-item row', async () => {
  await expectPressFromHover(await part('<lr-conversation-item label="Trip plan"></lr-conversation-item>', '--lr-conversation-item-hover-bg', '[part~="base"]'));
});

it('lr-tree-item row', async () => {
  const target = await part('<lr-tree label="Files"><lr-tree-item>Branch</lr-tree-item></lr-tree>', '--lr-tree-hover-bg', '[part~="item"]',
    (root) => root.querySelector<HTMLElement>('lr-tree-item')!);
  await expectPressFromHover(target);
});

it('lr-reorder-item move button', async () => {
  const button = await part('<lr-reorder-list><lr-reorder-item value="a">A</lr-reorder-item><lr-reorder-item value="b">B</lr-reorder-item></lr-reorder-list>',
    '--lr-reorder-item-move-button-hover-bg', '[part="move-up-button"]', (root) => root.querySelectorAll<HTMLElement>('lr-reorder-item')[1]!);
  await waitUntil(() => button.shadowRoot?.querySelector('button') != null, 'the composed button renders');
  await expectPressFromHover(button.shadowRoot!.querySelector<HTMLElement>('button')!);
});
