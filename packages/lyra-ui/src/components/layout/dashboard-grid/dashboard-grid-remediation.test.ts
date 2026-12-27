import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import type { LyraDashboardCell } from './layout.js';

describe('rendered grid pitch', () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    for (const geometry of ['properties', 'css overrides', 'css gaps', 'css percentages', 'css normal gaps'] as const) {
      for (const action of ['move', 'resize'] as const) {
        const columnSteps = geometry === 'css normal gaps' ? 5 : 4;
        it(`proposes ${columnSteps} columns and two rows for ${direction} ${action} with ${geometry}`, async () => {
          const initial: LyraDashboardCell[] = [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' }];
          if (geometry === 'css percentages') initial.push({ cellId: 'reference', x: 1, y: 4, w: 1, h: 1, label: 'Reference' });
          const overrides = geometry === 'css overrides'
            ? '--lr-dashboard-grid-columns: 8; --lr-dashboard-grid-row-height: 40px; --lr-dashboard-grid-gap: 12px;'
            : geometry === 'css gaps' ? '--lr-dashboard-grid-gap: 30px;'
            : geometry === 'css percentages' ? '--lr-dashboard-grid-columns: 8; --lr-dashboard-grid-gap: 10%;'
            : geometry === 'css normal gaps' ? '--lr-dashboard-grid-gap: normal;' : '';
          const el = await fixture<LyraDashboardGrid>(html`
            <lr-dashboard-grid dir=${direction} cells-draggable .cellsResizable=${action === 'resize'}
              .layout=${initial}
              style=${`inline-size: 720px; min-block-size: 300px; ${overrides}`}>
              <div cell-id="a">Alpha</div>
            </lr-dashboard-grid>
          `);
          await settlePointer();
          const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
          const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
          const target = action === 'resize' ? cell.querySelector<HTMLElement>('[part="resize-handle"]')! : cell;
          const style = getComputedStyle(base);
          expect(style.display).to.equal('grid');
          const cellRect = cell.getBoundingClientRect();
          const referenceRect = base.querySelectorAll('[part="cell"]')[1]?.getBoundingClientRect();
          const colPitch = referenceRect ? Math.abs(referenceRect.left - cellRect.left)
            : cellRect.width + (style.columnGap === 'normal' ? 0 : Number.parseFloat(style.columnGap));
          const rowPitch = referenceRect ? (referenceRect.top - cellRect.top) / 4
            : cellRect.height + (style.rowGap === 'normal' ? 0 : Number.parseFloat(style.rowGap));
          const baseline = el.layout;
          const proposals: (readonly LyraDashboardCell[])[] = [];
          let actions = 0;
          el.addEventListener('lr-layout-change', (event) => proposals.push((event as CustomEvent<{ layout: LyraDashboardCell[] }>).detail.layout));
          el.addEventListener(action === 'move' ? 'lr-cell-move' : 'lr-cell-resize', () => actions++);
          try {
            const point = (rect: DOMRect): [number, number] => [rect.left + rect.width / 2, action === 'move' ? rect.top + 8 : rect.top + rect.height / 2];
            await hoverUntilMatched(target, 'The cell interaction target receives the pointer', point);
            const [startX, startY] = point(target.getBoundingClientRect());
            await sendMouse({ type: 'down' });
            await waitUntil(() => cell.hasAttribute(action === 'move' ? 'data-dragging' : 'data-resizing'), 'The cell gesture starts');
            await sendMouse({ type: 'move', position: [Math.round(startX + (direction === 'rtl' ? -1 : 1) * columnSteps * colPitch), Math.round(startY + 2 * rowPitch)] });
            await sendMouse({ type: 'up' });
            await waitUntil(() => proposals.length === 1, 'The gesture proposes one controlled layout');
            expect(actions).to.equal(1);
            expect(proposals[0]!.filter(({ cellId }) => cellId === 'a').map(({ x, y, w, h }) => ({ x, y, w, h }))).to.deep.equal([
              action === 'move' ? { x: columnSteps, y: 2, w: 1, h: 1 } : { x: 0, y: 0, w: columnSteps + 1, h: 3 },
            ]);
            expect(el.layout === baseline).to.equal(true);
            expect(el.layout[0]!.x).to.equal(0);
            expect(el.layout[0]!.w).to.equal(1);
            expect(cell.style.gridColumn).to.equal('1 / span 1');
            expect(cell.style.gridRow).to.equal('1 / span 1');
          } finally {
            await resetMouse();
          }
        });
      }
    }
  }
});

const REBIND_LAYOUT: LyraDashboardCell[] = [
  { cellId: 'a', x: 0, y: 0, w: 2, h: 1, widget: { type: 'text', props: { text: 'A' } } },
  { cellId: 'b', x: 2, y: 0, w: 2, h: 1, widget: { type: 'text', props: { text: 'B' } } },
];

class DashboardGridRebindHost extends LitElement {
  @state() tick = 0;
  fresh = false;
  protected override render(): TemplateResult {
    const layout = this.fresh ? REBIND_LAYOUT.map((cell) => ({ ...cell })) : REBIND_LAYOUT;
    return html`<span>${this.tick}</span><lr-dashboard-grid cells-draggable cells-resizable .layout=${layout}></lr-dashboard-grid>`;
  }
}
customElements.define('dashboard-grid-rebind-host', DashboardGridRebindHost);

function pointer(type: string, pointerId: number, init: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(type, { pointerId, isPrimary: true, button: 0, bubbles: true, composed: true, ...init });
}

async function mountRebindHost(fresh: boolean): Promise<{ host: DashboardGridRebindHost; grid: LyraDashboardGrid; cell: HTMLElement }> {
  const host = await fixture<DashboardGridRebindHost>(html`<dashboard-grid-rebind-host></dashboard-grid-rebind-host>`);
  host.fresh = fresh;
  const grid = host.shadowRoot!.querySelector('lr-dashboard-grid') as LyraDashboardGrid;
  await grid.updateComplete;
  const cell = grid.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  cell.setPointerCapture = () => {};
  return { host, grid, cell };
}

describe('dashboard-grid under a re-rendering parent', () => {
  for (const fresh of [false, true]) {
    it(`keeps an in-flight drag when the parent re-renders ${fresh ? 'an equal new layout' : 'the same layout'}`, async () => {
      const { host, grid, cell } = await mountRebindHost(fresh);
      cell.dispatchEvent(pointer('pointerdown', 7));
      expect(cell.hasAttribute('data-dragging')).to.equal(true);
      host.tick += 1;
      await host.updateComplete;
      await grid.updateComplete;
      expect(cell.hasAttribute('data-dragging')).to.equal(true);
      window.dispatchEvent(pointer('pointerup', 7));
    });
  }

  it('does not rebuild a default widget document when the same layout is rebound', async () => {
    const { host, grid } = await mountRebindHost(false);
    const renderer = grid.querySelector('lr-widget-renderer') as HTMLElement & { document: unknown };
    const before = renderer.document;
    host.tick += 1;
    await host.updateComplete;
    await grid.updateComplete;
    await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
    expect(renderer.document === before).to.equal(true);
  });
});

describe('dashboard-grid pointer gestures', () => {
  it('lets a cell or resize-handle press reach ancestor listeners without starting both gestures', async () => {
    const { grid, cell } = await mountRebindHost(false);
    const handle = cell.querySelector<HTMLElement>('[part="resize-handle"]')!;
    handle.setPointerCapture = () => {};
    let presses = 0;
    const count = (): void => { presses += 1; };
    document.addEventListener('pointerdown', count);
    try {
      handle.dispatchEvent(pointer('pointerdown', 8));
      expect(cell.hasAttribute('data-resizing')).to.equal(true);
      expect(cell.hasAttribute('data-dragging'), 'the handle press is not also a cell drag').to.equal(false);
      window.dispatchEvent(pointer('pointercancel', 8));
      cell.dispatchEvent(pointer('pointerdown', 9));
      expect(cell.hasAttribute('data-dragging')).to.equal(true);
      window.dispatchEvent(pointer('pointercancel', 9));
      expect(presses).to.equal(2);
    } finally {
      document.removeEventListener('pointerdown', count);
    }
    expect(grid.isConnected).to.equal(true);
  });

  it('survives a pointerdown whose pointer cannot be captured', async () => {
    const { cell } = await mountRebindHost(false);
    delete (cell as { setPointerCapture?: unknown }).setPointerCapture;
    cell.dispatchEvent(pointer('pointerdown', 99));
    expect(cell.hasAttribute('data-dragging')).to.equal(true);
    window.dispatchEvent(pointer('pointerup', 99));
    expect(cell.hasAttribute('data-dragging')).to.equal(false);
    cell.dispatchEvent(pointer('pointerdown', 100));
    expect(cell.hasAttribute('data-dragging'), 'a later drag still starts').to.equal(true);
    window.dispatchEvent(pointer('pointercancel', 100));
  });
});

describe('dashboard-grid keyboard', () => {
  it('leaves Alt+Arrow and Ctrl+Home/End to the browser', async () => {
    const { grid } = await mountRebindHost(false);
    const [a, b] = [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')] as [HTMLElement, HTMLElement];
    for (const init of [{ key: 'ArrowRight', altKey: true }, { key: 'End', ctrlKey: true }]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      a.dispatchEvent(event);
      await grid.updateComplete;
      expect(event.defaultPrevented, `${JSON.stringify(init)} is not swallowed`).to.equal(false);
      expect(b.getAttribute('tabindex')).to.equal('-1');
    }
  });

  it('sorts the layout once per assignment', async () => {
    const { grid } = await mountRebindHost(false);
    const sorted = (): unknown => (grid as unknown as { sortedLayout: unknown }).sortedLayout;
    expect(sorted()).to.equal(sorted());
  });
});

describe('dashboard-grid resize handle theming', () => {
  it('keeps the corner grip to the 24px minimum target and lets the hit area be retuned', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-resizable style="inline-size: 400px"
      .layout=${[{ cellId: 'a', x: 0, y: 0, w: 2, h: 2, widget: { type: 'text', props: { text: 'A' } } }]}></lr-dashboard-grid>`);
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    const size = (): number[] => {
      const rect = handle.getBoundingClientRect();
      return [Math.round(rect.width), Math.round(rect.height)];
    };
    expect(size()).to.deep.equal([24, 24]);
    el.style.setProperty('--lr-dashboard-grid-resize-handle-hit-area', '30px');
    expect(size()).to.deep.equal([30, 30]);
  });

  it('paints the hovered resize handle from --lr-dashboard-grid-resize-handle-hover-bg', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-resizable
      style="inline-size: 400px; --lr-dashboard-grid-resize-handle-hover-bg: rgb(1, 2, 3)"
      .layout=${[{ cellId: 'a', x: 0, y: 0, w: 2, h: 2, widget: { type: 'text', props: { text: 'A' } } }]}></lr-dashboard-grid>`);
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    try {
      await hoverUntilMatched(handle, 'The resize handle receives the pointer');
      await waitUntil(() => getComputedStyle(handle).backgroundColor === 'rgb(1, 2, 3)', 'hover paint');
    } finally {
      await resetMouse();
    }
  });
});

it('keeps slotted corner buttons outside the resize grip in both directions', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const grid = await fixture<LyraDashboardGrid>(html`
      <lr-dashboard-grid dir=${dir} cells-resizable style="inline-size:740px"
        .layout=${[{ cellId: 'corner', x: 0, y: 0, w: 4, h: 2 }]}>
        <div cell-id="corner" style="position:relative">
          <button style="position:absolute; inset-inline-end:0; inset-block-end:0; inline-size:24px; block-size:24px">X</button>
        </div>
      </lr-dashboard-grid>
    `);
    const grip = grid.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    const button = grid.querySelector('button')!;
    expect(button.getBoundingClientRect().bottom, dir).to.be.at.most(grip.getBoundingClientRect().top + 0.5);
    let clicks = 0;
    button.addEventListener('click', () => clicks++);
    try {
      await hoverUntilMatched(button, 'the slotted corner button receives the pointer');
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'up' });
      expect(clicks, dir).to.equal(1);
    } finally {
      await resetMouse();
    }
  }
});

describe('dashboard-grid focus, gesture and naming hardening', () => {
  const trio: LyraDashboardCell[] = [
    { cellId: 'a', x: 0, y: 0, w: 2, h: 1, label: 'Alpha' },
    { cellId: 'b', x: 2, y: 0, w: 2, h: 1, label: 'Bravo' },
    { cellId: 'c', x: 4, y: 0, w: 2, h: 1, label: 'Charlie' },
  ];
  const mountTrio = (attributes: { draggable?: boolean; resizable?: boolean } = {}) => fixture<LyraDashboardGrid>(html`
    <lr-dashboard-grid style="inline-size: 720px" .layout=${trio}
      .cellsDraggable=${attributes.draggable ?? false} .cellsResizable=${attributes.resizable ?? false}>
      <div cell-id="a">Alpha</div><div cell-id="b">Bravo</div><div cell-id="c">Charlie</div>
    </lr-dashboard-grid>`);
  const cellsOf = (grid: LyraDashboardGrid): HTMLElement[] =>
    [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
  const press = (target: HTMLElement, key: string): void => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  };
  const pointer = (target: EventTarget, type: string, pointerId: number, init: PointerEventInit = {}): void => {
    target.dispatchEvent(new PointerEvent(type, {
      pointerId, isPrimary: true, button: 0, bubbles: true, composed: true, cancelable: true, ...init,
    }));
  };
  const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  it('leaves focus where the user moved it before a roving move settles', async () => {
    const grid = await mountTrio();
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    grid.after(outside);
    try {
      const cells = cellsOf(grid);
      await focusByKeyboard(cells[0]!);
      press(cells[0]!, 'ArrowRight');
      outside.focus();
      await grid.updateComplete;
      await frame();
      expect(document.activeElement === outside, 'focus stays outside the grid').to.equal(true);

      await focusByKeyboard(cells[0]!);
      press(cells[0]!, 'End');
      cells[1]!.focus();
      await grid.updateComplete;
      await frame();
      expect(grid.shadowRoot!.activeElement?.getAttribute('data-cell-id'), 'a later cell focus wins').to.equal('b');
      expect(cells.map((cell) => cell.tabIndex)).to.deep.equal([-1, 0, -1]);
    } finally {
      outside.remove();
    }
  });

  it('does not start a drag while a resize is under way, or a resize while a drag is', async () => {
    const grid = await mountTrio({ draggable: true, resizable: true });
    const [a, b] = cellsOf(grid);
    const handleOf = (cell: HTMLElement): HTMLElement => cell.querySelector<HTMLElement>('[part="resize-handle"]')!;
    try {
      pointer(handleOf(a!), 'pointerdown', 31, { pointerType: 'mouse' });
      expect(a!.hasAttribute('data-resizing')).to.equal(true);
      pointer(b!, 'pointerdown', 32, { pointerType: 'touch' });
      expect(b!.hasAttribute('data-dragging'), 'a touch drag during a mouse resize').to.equal(false);
      pointer(window, 'pointercancel', 31);
      pointer(window, 'pointercancel', 32);
      expect(a!.hasAttribute('data-resizing')).to.equal(false);

      pointer(b!, 'pointerdown', 33, { pointerType: 'touch' });
      expect(b!.hasAttribute('data-dragging')).to.equal(true);
      pointer(handleOf(a!), 'pointerdown', 34, { pointerType: 'mouse' });
      expect(a!.hasAttribute('data-resizing'), 'a mouse resize during a touch drag').to.equal(false);
    } finally {
      for (const id of [31, 32, 33, 34]) pointer(window, 'pointercancel', id);
    }
  });

  it('names a whitespace-only aria-label grid with the localized default', async () => {
    const grid = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid aria-label="   " .layout=${trio}>
      <div cell-id="a">Alpha</div><div cell-id="b">Bravo</div><div cell-id="c">Charlie</div>
    </lr-dashboard-grid>`);
    const empty = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid aria-label=" "></lr-dashboard-grid>`);
    const label = (el: LyraDashboardGrid): string | null | undefined =>
      el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label');
    expect([label(grid), label(empty)]).to.deep.equal(['Dashboard grid', 'Dashboard grid']);
    grid.setAttribute('aria-label', '');
    await grid.updateComplete;
    expect(label(grid), 'an explicit empty name stays an opt-out').to.equal('');
  });

  it('keeps colliding-focus and resize-handle feedback distinguishable in forced colors', async () => {
    const grid = await mountTrio({ draggable: true, resizable: true });
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const probe = document.createElement('div');
      probe.style.outline = '1px solid Highlight';
      probe.style.backgroundColor = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).outlineColor;
      const highlightFill = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const [a, b] = cellsOf(grid);
      await focusByKeyboard(a!);
      const start = a!.getBoundingClientRect();
      const pitch = (b!.getBoundingClientRect().left - start.left) / 2;
      pointer(a!, 'pointerdown', 41, { pointerType: 'mouse', clientX: start.left + 8, clientY: start.top + 8 });
      pointer(window, 'pointermove', 41, { pointerType: 'mouse', buttons: 1, clientX: start.left + 8 + pitch, clientY: start.top + 8 });
      await waitUntil(() => a!.hasAttribute('data-collision'), 'the drag preview collides');
      const focused = getComputedStyle(a!);
      expect([focused.outlineStyle, focused.outlineColor]).to.deep.equal(['dashed', highlight]);
      pointer(window, 'pointercancel', 41);
      const handle = a!.querySelector<HTMLElement>('[part="resize-handle"]')!;
      await hoverUntilMatched(handle, 'The resize handle receives the pointer');
      await waitUntil(() => getComputedStyle(handle).backgroundColor === highlightFill, 'the hovered handle takes a system fill');
    } finally {
      pointer(window, 'pointercancel', 41);
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
