import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import { resolveLyraDashboardPlacement, type LyraDashboardCell } from './layout.js';

const MAX = Number.MAX_SAFE_INTEGER;

function overlaps(a: LyraDashboardCell, b: LyraDashboardCell): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('resolveLyraDashboardPlacement hostile input', () => {
  const layout: LyraDashboardCell[] = [
    { cellId: 'a', x: 0, y: 0, w: 1, h: 1 },
    { cellId: 'b', x: 1, y: 0, w: 1, h: 1 },
  ];

  it('rejects a missing, throwing or proxied request instead of throwing', () => {
    const throwing = Object.defineProperty({ y: 0, w: 1, h: 1 }, 'x', {
      enumerable: true,
      get() {
        throw new Error('hostile getter');
      },
    });
    const revocable = Proxy.revocable({ x: 0, y: 0, w: 1, h: 1 }, {});
    revocable.revoke();
    for (const requested of [null, undefined, 7, throwing, revocable.proxy]) {
      const result = resolveLyraDashboardPlacement(layout, 'a', requested as never, 6, 'push');
      expect(result.accepted).to.equal(false);
      expect(result.layout.map((cell) => cell.cellId)).to.deep.equal(['a', 'b']);
    }
    // An ordinary request still resolves.
    expect(resolveLyraDashboardPlacement(layout, 'a', { x: 2, y: 0, w: 1, h: 1 }, 6, 'push').accepted).to.equal(true);
  });

  it('rejects a push that cannot settle overlap-free at the end of the safe range', () => {
    const edge: LyraDashboardCell[] = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1 },
      { cellId: 'b', x: 0, y: MAX - 2, w: 1, h: 1 },
      { cellId: 'c', x: 0, y: MAX - 1, w: 1, h: 1, locked: true },
    ];
    const result = resolveLyraDashboardPlacement(edge, 'a', { x: 0, y: MAX - 2, w: 1, h: 1 }, 6, 'push');
    if (result.accepted) {
      for (const [index, cell] of result.layout.entries()) {
        for (const other of result.layout.slice(index + 1)) {
          expect(overlaps(cell, other), `${cell.cellId} overlaps ${other.cellId}`).to.equal(false);
        }
      }
    }
    expect(result.accepted).to.equal(false);
  });
});

describe('lr-dashboard-grid keyboard', () => {
  it('leaves Ctrl+Alt+Arrow and Meta+Alt+Arrow to assistive technology', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-draggable cells-resizable></lr-dashboard-grid>`);
    el.addEventListener('lr-layout-change', (event) => { el.layout = event.detail.layout; });
    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1 },
      { cellId: 'b', x: 2, y: 0, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    for (const init of [
      { key: 'ArrowRight', ctrlKey: true, altKey: true },
      { key: 'ArrowRight', metaKey: true, altKey: true },
      { key: 'ArrowDown', ctrlKey: true, altKey: true, shiftKey: true },
    ]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      cell.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
      expect(el.layout.find((c) => c.cellId === 'a')).to.include({ x: 0, y: 0, w: 1, h: 1 });
    }
    // The same keys without Alt move and resize this very cell.
    for (const [init, expected] of [
      [{ key: 'ArrowRight', ctrlKey: true }, { x: 1, y: 0, w: 1, h: 1 }],
      [{ key: 'ArrowDown', ctrlKey: true, shiftKey: true }, { x: 1, y: 0, w: 1, h: 2 }],
    ] as const) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      cell.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(true);
      expect(el.layout.find((c) => c.cellId === 'a')).to.include(expected);
    }
  });
});

describe('lr-dashboard-grid forced colors', () => {
  it('paints the hovered resize grip in HighlightText over the Highlight fill', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`);
    el.layout = [{ cellId: 'a', x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    if (!matchMedia('(forced-colors: active)').matches) {
      await setForcedColors('none');
      return;
    }
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    const probe = document.createElement('span');
    probe.style.color = 'HighlightText';
    document.body.append(probe);
    const highlightText = getComputedStyle(probe).color;
    probe.remove();
    try {
      await hoverUntilMatched(handle, 'the resize handle never matched :hover');
      await waitUntil(
        () => getComputedStyle(handle, '::before').borderBlockEndColor === highlightText,
        'the hovered grip is drawn in HighlightText',
      );
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('lr-dashboard-grid default cell sync', () => {
  it('reconciles library default cells once per change instead of re-running on its own writes', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid></lr-dashboard-grid>`);
    el.layout = [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const spied = el as unknown as { syncDefaultCells(): void };
    const original = spied.syncDefaultCells;
    let calls = 0;
    spied.syncDefaultCells = function (this: unknown) {
      calls += 1;
      original.call(this);
    };
    try {
      el.layout = [
        { cellId: 'a', x: 0, y: 0, w: 1, h: 1 },
        { cellId: 'b', x: 1, y: 0, w: 1, h: 1 },
        { cellId: 'c', x: 2, y: 0, w: 1, h: 1 },
      ];
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(el.querySelectorAll('[slot^="cell-"]').length).to.equal(3);
      expect(calls).to.equal(1);
    } finally {
      delete (spied as { syncDefaultCells?: unknown }).syncDefaultCells;
    }
  });
});
