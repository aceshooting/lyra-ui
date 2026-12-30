import { expect, fixture, html } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { LATE_FAMILY, SWAP_LETTERS, addLateFont, fontListenersLeft, swapFonts } from '../../../../test/late-font.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraFlameGraph, LyraFlameNode } from './flame-graph.class.js';
import { FLAME_ROW_HEIGHT, FLAME_ROW_PITCH, buildFlameTree, buildFlameZoomView, frameHorizontalBounds, frameRowY } from './flame-graph-model.js';
import { paintFlameGraph, type FlameScene } from './flame-graph-painter.js';
import '../../lr-flame-graph.js';

/** Wide frames beside slivers, whose outlines reach over their neighbours. */
const profile = (name = 'request'): LyraFlameNode => ({
  id: 'root', name, value: 200, baselineValue: 100,
  children: [60, 40, 2, 2, 1, 1, 30, 20].map((value, index) => ({
    id: `f${index}`, name: `step ${index}`, value, baselineValue: value * (index % 3),
    children: [{ id: `f${index}-a`, name: 'inner', value: value / 2, baselineValue: value }],
  })),
});
const SPANS = [0, 60, 100, 102, 104, 105, 106, 136];

/**
 * WebKit blends the soft edge of one and the same stroke over the same pixels in two ways. Measured: up to 11
 * of 255 per channel. So its pixels on a soft edge may differ by 12, and no other pixel in any engine.
 */
const SOFT_EDGE_DIFFERENCE = 'GestureEvent' in window ? 12 : 0;

/** Whether a canvas pixel lies on the outer or inner edge of an outline that the graph shows now. */
function softEdges(graph: LyraFlameGraph, canvas: HTMLCanvasElement): (x: number, y: number) => boolean {
  const { cssWidth, cssHeight } = graph.paintStats!;
  const tree = graph['parsedResult'].tree!;
  const scale = canvas.width / cssWidth;
  const pitch = cssHeight / tree.rows.length;
  const height = Math.max(FLAME_ROW_HEIGHT, pitch - (FLAME_ROW_PITCH - FLAME_ROW_HEIGHT));
  const boxes = [[graph['hoverIndex'], 2], [graph['activeIndex'], graph['canvasFocused'] ? 2.5 : 1.5]].flatMap(([index, line]) => {
    if (index === null) return [];
    const frame = tree.frames[index!]!;
    const bounds = frameHorizontalBounds(frame, graph['zoomView']!, cssWidth, graph['effectiveDirection'] === 'rtl')!;
    const top = frameRowY(frame.depth, tree.maxDepth, graph.mode, pitch);
    const end = bounds.x + Math.max(1, (bounds.w > 1.5 ? bounds.w - 1 : bounds.w) - line!) + line!;
    const at = (values: number[]) => new Set(values.map(value => Math.floor(value * scale)));
    return [{
      columns: at([bounds.x, bounds.x + line!, end - line!, end]), rows: at([top, top + line!, top + height - line!, top + height]),
      left: bounds.x * scale - 1, right: end * scale + 1, top: top * scale - 1, bottom: (top + height) * scale + 1,
    }];
  });
  return (x, y) => boxes.some(box => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom && (box.columns.has(x) || box.rows.has(y)));
}

async function mount(options: { mode?: 'flame' | 'icicle'; dir?: 'ltr' | 'rtl'; query?: string } = {}) {
  const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 420px" dir=${options.dir ?? 'ltr'}>
    <lr-flame-graph mode=${options.mode ?? 'icicle'} query=${options.query ?? ''} .data=${profile()}></lr-flame-graph></div>`);
  const graph = wrap.querySelector<LyraFlameGraph>('lr-flame-graph')!;
  await graph.updateComplete;
  await twoFrames();
  const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
  const context = canvas.getContext('2d')!;
  let fills = 0;
  const fillRect = context.fillRect.bind(context);
  context.fillRect = (...args) => { fills += 1; fillRect(...args); };
  const pixels = () => context.getImageData(0, 0, canvas.width, canvas.height).data;
  return {
    wrap, graph, canvas,
    fills: () => { const count = fills; fills = 0; return count; },
    /** Hovers the middle of first-row frame `index`, or leaves the graph. */
    async hover(index: number | null) {
      const box = canvas.getBoundingClientRect();
      if (index === null) canvas.dispatchEvent(new PointerEvent('pointerleave'));
      else {
        const share = (SPANS[index]! + profile().children![index]!.value / 2) / 200;
        canvas.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true,
          clientX: box.left + box.width * (options.dir === 'rtl' ? 1 - share : share),
          clientY: box.top + FLAME_ROW_PITCH * 1.5,
        }));
      }
      await graph.updateComplete;
      return graph['hoverIndex'] === null ? null : graph['parsedResult'].tree!.frames[graph['hoverIndex']!]!.id;
    },
    /** The number of pixels that a paint of everything changes. */
    differs() {
      const before = pixels();
      graph['drawNow'](true);
      const after = pixels();
      expect(before.length).to.equal(after.length);
      const soft = softEdges(graph, canvas);
      let count = 0;
      for (let i = 0; i < before.length; i += 4) {
        const difference = Math.max(...[0, 1, 2, 3].map(channel => Math.abs(before[i + channel]! - after[i + channel]!)));
        if (difference === 0) continue;
        const pixel = i / 4;
        if (difference > SOFT_EDGE_DIFFERENCE || !soft(pixel % canvas.width, Math.floor(pixel / canvas.width))) count += 1;
      }
      return count;
    },
  };
}

for (const [mode, dir, query] of [['icicle', 'ltr', ''], ['icicle', 'rtl', ''], ['flame', 'ltr', ''], ['icicle', 'ltr', 'step 3'], ['icicle', 'rtl', 'inner']] as const) {
  it(`moves the outlines without painting the frames again (${mode}, ${dir}, query "${query}")`, async () => {
    const { graph, canvas, hover, fills, differs } = await mount({ mode, dir, query });
    fills();
    if (mode === 'icicle') {
      for (const index of [0, 2, 3, 4, 5, 6, null, 1, 0]) {
        expect(await hover(index)).to.equal(index === null ? null : `f${index}`);
        expect(fills(), `fills for ${index}`).to.equal(0);
        expect(differs(), `pixels for ${index}`).to.equal(0);
        fills();
      }
    }
    // The keyboard moves the active outline, also below and beside a hovered frame.
    for (const key of ['ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowUp']) {
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await graph.updateComplete;
      expect(fills(), `fills for ${key}`).to.equal(0);
      expect(differs(), `pixels for ${key}`).to.equal(0);
      fills();
    }
    if (mode === 'flame') return;
    // The hovered frame is the active one, and leaves it again.
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const active = Number(graph['parsedResult'].tree!.frames[graph['activeIndex']!]!.id.slice(1));
    for (const index of [active, active === 0 ? 1 : 0, active]) {
      await hover(index);
      expect(fills()).to.equal(0);
      expect(differs(), `pixels beside the active frame at ${index}`).to.equal(0);
      fills();
    }
    // Several moves between overlapping slivers before one update.
    await Promise.all([2, 3, 4, 5, 4, 3].map(index => hover(index)));
    await hover(4);
    expect(fills()).to.equal(0);
    expect(differs()).to.equal(0);
  });
}

it('shows the same after many hovers over one frame', async () => {
  const { hover, fills, differs } = await mount();
  fills();
  for (let round = 0; round < 50; round += 1) {
    await hover(0);
    await hover(round % 2 ? null : 3);
  }
  await hover(0);
  expect(fills()).to.equal(0);
  expect(differs()).to.equal(0);
});

type Mounted = Awaited<ReturnType<typeof mount>>;
const ratio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')!;
afterEach(() => { Object.defineProperty(window, 'devicePixelRatio', ratio); });

const changes: readonly [string, (mounted: Mounted) => void][] = [
  ['pixel ratio', () => { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1.5 }); }],
  ['canvas context', ({ canvas }) => {
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    canvas.dispatchEvent(new Event('contextrestored'));
  }],
  ['theme', ({ graph }) => { graph.style.setProperty('--lr-flame-graph-bg', 'rgb(20, 40, 60)'); }],
  ['size', ({ wrap }) => { wrap.style.inlineSize = '300px'; }],
  ['least height', ({ graph }) => { graph.style.setProperty('--lr-icon-button-size', '160px'); }],
  ['direction', ({ wrap }) => { wrap.dir = 'rtl'; }],
  ['data', ({ graph }) => { graph.data = profile('other'); }],
  ['query', ({ graph }) => { graph.query = 'inner'; }],
  ['differential', ({ graph }) => { graph.differential = true; }],
];
for (const [name, change] of changes) {
  it(`paints everything after a change of the ${name}, also together with a hover`, async () => {
    const mounted = await mount();
    const { hover, fills, differs } = mounted;
    await hover(0);
    fills();
    change(mounted);
    await hover(1);
    await twoFrames();
    await twoFrames();
    expect(fills()).to.be.greaterThan(8);
    expect(differs()).to.equal(0);
    fills();
    await hover(6);
    expect(fills()).to.equal(0);
    expect(differs()).to.equal(0);
  });
}

it('paints everything when forced colors begin and end', async function () {
  const { hover, fills, differs } = await mount();
  await hover(0);
  fills();
  if (!await enterForcedColors()) this.skip();
  try {
    await hover(3);
    await twoFrames();
    await twoFrames();
    expect(fills()).to.be.greaterThan(8);
    await hover(4);
    expect(fills()).to.equal(0);
    expect(differs()).to.equal(0);
    fills();
  } finally {
    await setForcedColors('none');
  }
  await hover(3);
  await twoFrames();
  await twoFrames();
  expect(fills()).to.be.greaterThan(8);
  expect(differs()).to.equal(0);
});

it('paints everything when no copy of the pixels can be made', async () => {
  const { graph, hover, fills, differs } = await mount();
  const create = document.createElement.bind(document);
  document.createElement = ((tag: string) => {
    const element = create(tag);
    if (tag === 'canvas') (element as HTMLCanvasElement).getContext = () => null;
    return element;
  }) as typeof document.createElement;
  try {
    await hover(0);
    fills();
    await hover(1);
    expect(fills()).to.be.greaterThan(8);
  } finally {
    document.createElement = create;
  }
  await graph.updateComplete;
  expect(differs()).to.equal(0);
});

it('brings back the exact pixels below the outlines, whatever the order of the moves', async () => {
  const { graph } = await mount();
  const canvas = document.createElement('canvas');
  const tree = buildFlameTree(profile()).tree!;
  const view = buildFlameZoomView(tree, undefined, '');
  const scene: FlameScene = { backdrops: [] };
  const paint = (active: string | null, hover: string | null) => {
    paintFlameGraph({
      host: graph, canvas, tree, view, mode: 'icicle', differential: false, rtl: false, cssWidth: 402, canvasFocused: false, scene,
      activeIndex: active === null ? null : tree.byId.get(active)!, hoverIndex: hover === null ? null : tree.byId.get(hover)!,
    });
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.join();
  };
  const bare = paint(null, null);
  for (let round = 0; round < 50; round += 1) paint('root', round % 2 ? 'f3' : 'f0');
  expect(paint(null, null) === bare, 'after 50 moves').to.equal(true);
  for (const [active, hover] of [['root', 'f0'], ['f0', 'f0'], ['f3', 'f2'], ['f3', 'f4'], ['f5', 'f4'], ['f5', 'f5'], ['f7', 'f6']] as const) {
    paint(active, hover);
    paint(hover, active);
    expect(paint(null, null) === bare, `${active} active, ${hover} hovered`).to.equal(true);
  }
});

for (const silent of [false, true]) {
  it(`paints everything with a font for some letters that arrives late (${silent ? 'loaded before it is added' : 'loaded afterwards'})`, async () => {
    const { graph, canvas, hover, fills, differs } = await mount();
    graph.style.setProperty('--lr-font', `'${LATE_FAMILY}', sans-serif`);
    graph.data = profile('ببببببب');
    await graph.updateComplete;
    await hover(0);
    await twoFrames();
    const before = canvas.toDataURL();
    fills();
    const removeFont = await addLateFont(silent);
    try {
      if (!silent) {
        await twoFrames();
        await twoFrames();
        expect(fills(), 'painted without a hover').to.be.greaterThan(8);
        expect(canvas.toDataURL() === before, 'the font shows').to.equal(false);
      }
      await hover(1);
      if (silent) expect(fills()).to.be.greaterThan(8);
      expect(differs()).to.equal(0);
      fills();
      await hover(3);
      expect(fills()).to.equal(0);
      expect(differs()).to.equal(0);
    } finally {
      removeFont();
    }
  });
}

for (const keepLast of [false, true]) {
  it(`paints everything after two loaded fonts are exchanged${keepLast ? ' before a later font' : ''}`, async () => {
    const { swap, remove } = await swapFonts();
    try {
      const { graph, canvas, hover, fills, differs } = await mount();
      graph.style.setProperty('--lr-font', `'${LATE_FAMILY}', sans-serif`);
      graph.data = profile(SWAP_LETTERS);
      await graph.updateComplete;
      await hover(0);
      await twoFrames();
      await twoFrames();
      await hover(1);
      const before = canvas.toDataURL();
      fills();
      swap(keepLast);
      await hover(0);
      expect(fills()).to.be.greaterThan(8);
      expect(differs()).to.equal(0);
      fills();
      await hover(1);
      expect(fills()).to.equal(0);
      expect(canvas.toDataURL() === before, 'the new font shows').to.equal(false);
    } finally {
      remove();
    }
  });
}

it('listens for fonts only while it is connected, in the document that it is in', async () => {
  const el = document.createElement('lr-flame-graph');
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const other = frame.contentDocument!;
  expect(await fontListenersLeft(document, () => { document.body.append(el); }), 'connected').to.equal(1);
  el.remove();
  expect(await fontListenersLeft(document, () => { document.body.append(el); el.remove(); }), 'removed').to.equal(0);
  expect(await fontListenersLeft(document, async () => {
    document.body.append(el);
    expect(await fontListenersLeft(other, () => { other.body.append(el); }), 'adopted').to.equal(1);
  }), 'left').to.equal(0);
  el.remove();
});
