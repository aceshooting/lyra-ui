// What stays in view while the chart zooms, changes and moves focus, and what custom card content keeps.
import { sendKeys } from '@web/test-runner-commands';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import type { LyraOrgChart, LyraOrgChartNode, LyraOrgChartNodeRenderer } from './org-chart.class.js';
import { computeOrgChartLayout } from './org-chart-layout.js';
import { normalizeOrgChartModel } from './org-chart-model.js';
import '../../lr-org-chart.js';

const people = (count: number): LyraOrgChartNode[] => [
  { id: 'root', name: 'Root', children: Array.from({ length: count }, (_, i) => ({ id: `r${i}`, name: `Report ${i}` })) },
];
const viewport = (el: LyraOrgChart): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
const card = (el: LyraOrgChart, id: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${id}"]`)!;
const active = (el: LyraOrgChart): string | undefined =>
  (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['nodeId'];
const centre = (target: Element): [number, number] => {
  const rect = target.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + rect.height / 2];
};
function overlap(el: LyraOrgChart, id: string): number {
  const view = viewport(el).getBoundingClientRect();
  const rect = card(el, id).getBoundingClientRect();
  const across = Math.min(view.right, rect.right) - Math.max(view.left, rect.left);
  const down = Math.min(view.bottom, rect.bottom) - Math.max(view.top, rect.top);
  return across > 0 && down > 0 ? (across * down) / (rect.width * rect.height) : 0;
}
const settle = async (el: LyraOrgChart): Promise<void> => {
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  await el.updateComplete;
};
async function chart(nodes: LyraOrgChartNode[], options: { dir?: string; renderNode?: LyraOrgChartNodeRenderer } = {}): Promise<LyraOrgChart> {
  const box = await fixture<HTMLElement>(html`<div dir=${options.dir ?? 'ltr'} style="width:600px">
    <lr-org-chart .nodes=${nodes} .renderNode=${options.renderNode}></lr-org-chart>
  </div>`);
  const el = box.querySelector('lr-org-chart')!;
  await settle(el);
  return el;
}

describe('<lr-org-chart> view', () => {
  afterEach(async () => {
    await resetMouse();
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`keeps the middle of the view in place on every zoom without a pointer (${dir})`, async () => {
      const el = await chart(people(20), { dir });
      const middle = centre(viewport(el))[0];
      const start = centre(card(el, 'root'))[0];
      expect(start).to.be.closeTo(middle, 2);
      const steps: [string, () => void][] = [
        ['zoomOut', () => el.zoomOut()],
        ['the button', () => el.shadowRoot!.querySelector<HTMLElement>('[part="zoom-in"]')!.click()],
        ['the property', () => { el.zoom = 0.4; }],
        ['resetZoom', () => el.resetZoom()],
      ];
      for (const [name, change] of steps) {
        change();
        await settle(el);
        expect(centre(card(el, 'root'))[0], name).to.be.closeTo(middle, 3);
      }
    });

    it(`keeps the focused card in view for arrow keys (${dir})`, async () => {
      const el = await chart(people(20), { dir });
      card(el, 'root').focus();
      for (const [key, id] of [['ArrowDown', 'r0'], ['ArrowUp', 'root'], ['End', 'r19'], ['Home', 'root']] as const) {
        await sendKeys({ press: key });
        await settle(el);
        expect(active(el), key).to.equal(id);
        expect(overlap(el, id), key).to.be.greaterThan(0.99);
        expect([viewport(el).scrollLeft, viewport(el).scrollTop], key).to.deep.equal([0, 0]);
      }
    });
  }

  for (const orientation of ['vertical', 'horizontal'] as const) {
    for (const dir of ['ltr', 'rtl']) {
      for (const renderNode of [undefined, (node: LyraOrgChartNode) => html`<div style="block-size: 180px">${node.name}</div>`]) {
        it(`keeps a toggled card in place (${orientation}, ${dir}, ${renderNode ? 'tall' : 'standard'} cards)`, async () => {
          const team = (id: string, count: number): LyraOrgChartNode[] =>
            Array.from({ length: count }, (_, i) => ({ id: `${id}${i}`, name: `Report ${id}${i}` }));
          const el = await chart([{ id: 'root', name: 'Root', children: [
            { id: 'a', name: 'A', collapsed: true, children: team('a', 6) }, ...team('b', 2),
          ] }], { dir, renderNode });
          el.orientation = orientation;
          el.resetZoom();
          await settle(el);
          el.focusNode('a');
          await settle(el);
          const place = (): [number, number] => centre(card(el, 'a'));
          const [x, y] = place();
          const expectSame = (step: string): void => {
            expect(place()[0], `${step}: x`).to.be.closeTo(x, 1.5);
            expect(place()[1], `${step}: y`).to.be.closeTo(y, 1.5);
          };
          const expanded = (): string | null => card(el, 'a').getAttribute('aria-expanded');
          const [open, close] = orientation === 'vertical' ? ['ArrowDown', 'Backspace']
            : dir === 'rtl' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
          for (const [key, state] of [[open, 'true'], [close, 'false'], ['*', 'true'], [close, 'false']] as const) {
            await sendKeys({ press: key });
            await settle(el);
            expect(expanded(), key).to.equal(state);
            expectSame(key);
          }
          expect(active(el)).to.equal('a');
          for (const state of ['true', 'false']) {
            await sendMouse({ type: 'click', position: centre(card(el, 'a').querySelector('[part="toggle"]')!) });
            await settle(el);
            expect(expanded(), 'click').to.equal(state);
            expectSame(`click to ${state}`);
          }
          el.addEventListener('lr-toggle', () => { el.collapsedKeys = ['a']; }, { once: true });
          await sendKeys({ press: open });
          await settle(el);
          expect(expanded(), 'turned down').to.equal('false');
          expectSame('turned down');
        });
      }
    }
  }

  for (const keys of [true, false]) {
    it(`keeps a toggled card in place when a listener replaces the people${keys ? ' and writes the keys' : ''}`, async () => {
      const staff = (count: number): LyraOrgChartNode[] => [{ id: 'root', name: 'Root', children: [
        { id: 'a', name: 'A', children: people(count)[0]!.children! }, { id: 'b', name: 'B' },
      ] }];
      const el = await chart(staff(1));
      el.collapsedKeys = ['a'];
      el.resetZoom();
      el.focusNode('a');
      await settle(el);
      const [x, y] = centre(card(el, 'a'));
      el.addEventListener('lr-toggle', () => {
        el.nodes = staff(6);
        if (keys) el.collapsedKeys = [];
      }, { once: true });
      await sendKeys({ press: 'ArrowDown' });
      await settle(el);
      expect(card(el, 'r5') !== null, 'the new people').to.equal(true);
      expect(centre(card(el, 'a'))[0]).to.be.closeTo(x, 1.5);
      expect(centre(card(el, 'a'))[1]).to.be.closeTo(y, 1.5);
    });
  }

  it('shows a card after the branches close or the people change', async () => {
    const el = await chart(people(20));
    el.focusNode('r19');
    await settle(el);
    expect(overlap(el, 'r19')).to.be.greaterThan(0.99);
    el.collapseAll();
    await settle(el);
    expect(overlap(el, 'root'), 'collapseAll').to.be.greaterThan(0.99);

    el.expandAll();
    el.focusNode('r19');
    await settle(el);
    el.nodes = [{ id: 'other', name: 'Other' }];
    await settle(el);
    expect(overlap(el, 'other'), 'new people').to.be.greaterThan(0.99);
  });

  it('shows a panned away card that gets focus from outside the chart', async () => {
    const el = await chart(people(20));
    for (const deltaX of [2500, -2500]) {
      el.resetZoom();
      await settle(el);
      viewport(el).dispatchEvent(new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true }));
      await settle(el);
      expect(overlap(el, 'root')).to.equal(0);
      card(el, 'root').focus();
      await settle(el);
      expect(overlap(el, 'root'), String(deltaX)).to.be.greaterThan(0.99);
      expect(viewport(el).scrollLeft).to.equal(0);
      card(el, 'root').blur();
    }
  });

  for (const orientation of ['vertical', 'horizontal'] as const) {
    it(`never leaves an empty view when the chart gets smaller (${orientation})`, async () => {
      const el = await chart(people(2));
      el.orientation = orientation;
      await settle(el);
      viewport(el).dispatchEvent(new WheelEvent('wheel', { deltaX: -400, bubbles: true, cancelable: true }));
      await settle(el);
      const shown = (): number => Math.max(...['root', 'r0', 'r1'].map((id) => overlap(el, id)));
      expect(shown(), 'before').to.be.greaterThan(0);
      el.parentElement!.style.width = '300px';
      await waitUntil(() => shown() > 0.5, 'a card in the smaller view');
    });
  }

  const transform = (el: LyraOrgChart): string =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!.style.transform;
  const pointer = (el: LyraOrgChart, type: string, clientX: number, buttons = 1): void => {
    viewport(el).dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 7, buttons, clientX }));
  };

  const changes: [string, (el: LyraOrgChart) => void][] = [
    ['empty chart', el => { el.nodes = []; }],
    ['orientation', el => { el.orientation = 'horizontal'; }],
    ['resize', el => { el.style.inlineSize = '450px'; }],
    ['direction', el => { el.dir = 'rtl'; }],
    ['collapse', el => { el.collapsedKeys = ['root']; }],
    ['zoom', el => { el.zoom = 1.5; }],
    ['zoomIn', el => el.zoomIn()],
    ['resetZoom', el => el.resetZoom()],
    ['fit', el => el.fit()],
    ['orientation just before release', el => { el.orientation = 'horizontal'; }],
  ];
  for (const [name, change] of changes) {
    it(`discards an unfinished pan on ${name} and accepts another drag`, async () => {
      const el = await chart(people(2));
      const control = await chart(people(2));
      const view = viewport(el);
      let captured = 0;
      view.setPointerCapture = id => { captured = id; };
      view.hasPointerCapture = id => captured === id;
      view.releasePointerCapture = id => { if (captured === id) captured = 0; };
      pointer(el, 'pointerdown', 20);
      pointer(el, 'pointermove', 60);
      await el.updateComplete;
      expect(captured).to.equal(7);
      expect(transform(el)).not.to.equal(transform(control));

      change(el);
      change(control);
      if (name === 'orientation just before release') pointer(el, 'pointerup', 60, 0);
      await settle(el);
      expect(captured).to.equal(0);
      expect(view.hasAttribute('data-panning')).to.equal(false);
      if (!el.nodes.length) {
        el.nodes = people(2);
        control.nodes = people(2);
        await settle(el);
      }
      pointer(el, 'pointermove', 130, 0);
      pointer(el, 'pointerup', 130, 0);
      await el.updateComplete;
      expect(transform(el)).to.equal(transform(control));

      pointer(el, 'pointerdown', 40);
      pointer(el, 'pointermove', 60);
      pointer(el, 'pointerup', 60, 0);
      await el.updateComplete;
      expect(transform(el)).not.to.equal(transform(control));
    });
  }

  it('fits a replacement tree with its new collapse settings during a pan', async () => {
    const el = await chart(people(2));
    pointer(el, 'pointerdown', 20);
    pointer(el, 'pointermove', 60);
    el.nodes = people(20);
    el.defaultExpandedDepth = 0;
    el.fit();
    await settle(el);
    expect(el.zoom).to.equal(1);
    expect(viewport(el).hasAttribute('data-panning')).to.equal(false);
  });

  it('drops a press when its card is replaced at the same position', async () => {
    const el = await chart(people(2));
    const start = transform(el);
    card(el, 'r0').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true }));
    el.nodes = [{ id: 'root', name: 'Root', children: [{ id: 'new', name: 'New' }, { id: 'r1', name: 'Report 1' }] }];
    await settle(el);
    pointer(el, 'pointermove', 60, 0);
    await el.updateComplete;
    expect(transform(el)).to.equal(start);
    expect(viewport(el).hasAttribute('data-panning')).to.equal(false);
  });

  it('continues a pan across new data with the same card positions', async () => {
    const el = await chart(people(2));
    const start = centre(card(el, 'root'))[0];
    card(el, 'root').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, bubbles: true, clientX: 20 }));
    pointer(el, 'pointermove', 60);
    el.nodes = [{ ...people(2)[0]!, name: 'Updated' }];
    el.query = 'Updated';
    await settle(el);
    pointer(el, 'pointermove', 90);
    pointer(el, 'pointerup', 90, 0);
    await el.updateComplete;
    expect(centre(card(el, 'root'))[0]).to.be.closeTo(start + 70, 1);
  });

  it('accepts a card click right after a drag over the empty canvas', async () => {
    const el = await chart(people(1));
    const view = viewport(el).getBoundingClientRect();
    const [x, y] = [view.right - 40, view.bottom - 40];
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [x - 20, y - 20] });
    await waitUntil(() => viewport(el).hasAttribute('data-panning'));
    await sendMouse({ type: 'up' });
    await settlePointer();
    await sendMouse({ type: 'click', position: centre(card(el, 'root')) });
    await waitUntil(() => el.selectedKey === 'root', 'the click after the drag was lost');
  });
});

describe('<lr-org-chart> custom card content', () => {
  const renderNode: LyraOrgChartNodeRenderer = (node) => html`
    <a href="#org-chart-link" @click=${(event: Event) => { event.preventDefault(); clicked.push(node.id); }}>${node.name}</a>
    <input aria-label=${`Note for ${node.name}`} size="4" />
  `;
  let clicked: string[] = [];
  beforeEach(() => { clicked = []; });
  afterEach(async () => {
    await resetMouse();
  });

  it('leaves keys and clicks to the links and fields of a card', async () => {
    const el = await chart(people(2), { renderNode });
    const link = card(el, 'r0').querySelector('a')!;
    link.focus();
    await sendKeys({ press: 'Enter' });
    expect(clicked).to.deep.equal(['r0']);
    expect(el.selectedKey).to.equal('');

    const field = card(el, 'r0').querySelector('input')!;
    await sendMouse({ type: 'click', position: centre(field) });
    await waitUntil(() => el.shadowRoot!.activeElement === field, 'the field lost focus to its card');
    await sendKeys({ type: '10-+ a' });
    expect(field.value).to.equal('10-+ a');
    expect([el.zoom, el.selectedKey]).to.deep.equal([1, '']);
    await sendKeys({ press: 'ArrowLeft' });
    expect(field.selectionStart).to.equal(5);
    expect(el.shadowRoot!.activeElement === field).to.equal(true);
  });

  it('selects the text of a field with a drag instead of moving the chart', async () => {
    const el = await chart(people(2), { renderNode });
    const field = card(el, 'root').querySelector('input')!;
    const [x, y] = centre(field);
    await sendMouse({ type: 'move', position: [x, y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [x + 15, y + 15] });
    await settlePointer();
    expect(viewport(el).hasAttribute('data-panning')).to.equal(false);
    await sendMouse({ type: 'up' });
  });

  it('moves with the arrow keys after a click on the toggle, and leaves Enter and Space to it', async () => {
    const el = await chart(people(2));
    const toggle = card(el, 'root').querySelector<HTMLButtonElement>('[part="toggle"]')!;
    toggle.focus();
    await sendKeys({ press: 'Enter' });
    await settle(el);
    expect([el.selectedKey, card(el, 'root').getAttribute('aria-expanded')]).to.deep.equal(['', 'false']);
    await sendKeys({ press: 'Space' });
    await settle(el);
    expect([el.selectedKey, card(el, 'root').getAttribute('aria-expanded')]).to.deep.equal(['', 'true']);
    await sendKeys({ press: 'ArrowDown' });
    await settle(el);
    expect(active(el)).to.equal('r0');
  });

  it('keeps the toolbar press outline visible in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await chart(people(1));
      const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="controls"] button');
      expect(buttons.length).to.equal(6);
      for (const button of buttons) {
        button.style.transition = 'none';
        await hoverUntilMatched(button, 'button not hovered');
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(button).outlineStyle === 'double');
        const style = getComputedStyle(button);
        expect(style.outlineColor).to.not.equal(style.backgroundColor);
        await sendMouse({ type: 'up' });
      }
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('shows hover and press on the selected card in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await chart(people(1));
      el.selectedKey = 'root';
      await el.updateComplete;
      const root = card(el, 'root');
      await hoverUntilMatched(root, 'selected card not hovered');
      const hovered = getComputedStyle(root);
      expect(hovered.outlineStyle).to.equal('solid');
      expect(hovered.outlineColor).to.not.equal(hovered.backgroundColor);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(root).outlineStyle === 'double', 'no press cue');
      expect(getComputedStyle(root).outlineColor).to.not.equal(getComputedStyle(root).backgroundColor);
      await sendMouse({ type: 'up' });
    } finally {
      await setForcedColors('none');
    }
  });
});

it('keeps the branch of an assistant with several reports beside the line from the manager', () => {
  const nodes = [{ id: 'boss', name: 'Boss', children: [
    { id: 'aide', name: 'Aide', role: 'assistant' as const, children: ['a', 'b', 'c'].map((id) => ({ id, name: id })) },
    { id: 'report', name: 'Report' },
  ] }];
  const model = normalizeOrgChartModel(nodes, null, 10, 10);
  for (const orientation of ['vertical', 'horizontal'] as const) {
    const layout = computeOrgChartLayout(model, new Set(), orientation);
    const across = orientation === 'vertical' ? { start: 'x', size: 'width' } as const : { start: 'y', size: 'height' } as const;
    const box = (id: string) => layout.nodes.find((node) => node.entry.id === id)!;
    const boss = box('boss');
    const stem = boss[across.start] + boss[across.size] / 2;
    for (const id of ['aide', 'a', 'b', 'c']) expect(box(id)[across.start], `${orientation} ${id}`).to.be.greaterThan(stem);
  }
});

for (const orientation of ['vertical', 'horizontal'] as const) {
  it(`makes room for tall and growing custom cards in a ${orientation} chart`, async () => {
    const el = await chart([{ id: 'boss', name: 'Boss', children: [
      { id: 'a', name: 'A', children: [{ id: 'a1', name: 'A1' }] }, { id: 'b', name: 'B' },
    ] }], { renderNode: (node) => html`<div class="body" style=${`height: ${node.id === 'boss' || node.id === 'a' ? 300 : 20}px`}>${node.name}</div>` });
    el.orientation = orientation;
    await settle(el);
    const collisions = (): string[] => {
      const boxes = ['boss', 'a', 'a1', 'b'].map((id) => ({ id, box: card(el, id).getBoundingClientRect() }));
      return boxes.flatMap(({ id, box }, index) => boxes.slice(index + 1)
        .filter((other) => box.left < other.box.right && other.box.left < box.right && box.top < other.box.bottom && other.box.top < box.bottom)
        .map((other) => `${id}/${other.id}`));
    };
    expect(card(el, 'boss').offsetHeight).to.be.greaterThan(300);
    expect(collisions()).to.deep.equal([]);
    card(el, 'b').querySelector<HTMLElement>('.body')!.style.height = '500px';
    card(el, 'boss').querySelector<HTMLElement>('.body')!.style.height = '600px';
    await settle(el);
    expect(collisions()).to.deep.equal([]);
  });
}
