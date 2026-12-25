import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LyraGraph } from '../../lr-graph.js';
import '../../../translations/de/retrieval.js';
import '../../../translations/de/shared.js';

interface ColorFootprint {
  readonly pixels: number;
  readonly area: number;
}

function colorFootprint(canvas: HTMLCanvasElement, color: 'red' | 'blue'): ColorFootprint {
  const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let pixels = 0;
  let left = canvas.width;
  let right = 0;
  let top = canvas.height;
  let bottom = 0;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      const red = image.data[index]!;
      const green = image.data[index + 1]!;
      const blue = image.data[index + 2]!;
      const alpha = image.data[index + 3]!;
      const matches = color === 'red'
        ? red > 200 && green < 50 && blue < 50 && alpha > 200
        : blue > 200 && red < 50 && green < 50 && alpha > 200;
      if (!matches) continue;
      pixels += 1;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { pixels, area: pixels ? (right - left + 1) * (bottom - top + 1) : 0 };
}

describe('3D graph canvas rendering', () => {
  it('names the 3D surface with the 2D precedence and never copies a host aria-label onto it', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" label="Org chart" .accessibleLabel=${'Compatibility name'} style="inline-size:320px;block-size:240px"
        .nodes=${[{ id: 'a', position: { x: 0, y: 0, z: 0 } }]}></lr-graph>
    `);
    const surface = () => el.shadowRoot!.querySelector<HTMLElement>('[part="spatial-canvas"]');
    await waitUntil(() => surface() !== null, 'the 3D surface renders');
    expect(surface()!.getAttribute('aria-label')).to.equal('Org chart');
    el.setAttribute('aria-label', 'Host graph');
    await el.updateComplete;
    expect(el.getAttribute('role')).to.equal('group');
    expect(surface()!.getAttribute('aria-label')).to.equal('3D view');
  });

  it('uses the computed font family for built-in 3D labels when the graph font token is unset', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" node-labels="always"
        style="inline-size:640px;block-size:480px;--lr-font:initial;font-family:monospace"
        .nodes=${[{ id: 'a', label: 'Alpha', position: { x: 0, y: 0, z: 0 } }]}
      ></lr-graph>
    `);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    const context = canvas.getContext('2d')!;
    const original = context.fillText;
    const fonts: string[] = [];
    context.fillText = function (this: CanvasRenderingContext2D, text, x, y, maxWidth) {
      if (text === 'Alpha') fonts.push(this.font);
      original.call(this, text, x, y, maxWidth);
    };
    try {
      el.requestUpdate();
      await waitUntil(() => fonts.at(-1)?.endsWith(' monospace') === true, 'the label uses the host font family');
      expect(getComputedStyle(el).getPropertyValue('--lr-font').trim()).to.equal('');

    } finally {
      context.fillText = original;
    }
  });

  it('counts explicit and declared community members once across a list filter change', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="list" .nodes=${[
        { id: 'declared', communityId: 'mixed' },
        { id: 'hidden', type: 'filtered' },
        { id: 'explicit' },
      ]} .communities=${[
        { id: 'mixed', label: 'Mixed', memberIds: ['declared', 'hidden', 'missing'] },
        { id: 'explicit-only', label: 'Explicit', memberIds: ['explicit', 'hidden'] },
      ]} .strings=${{ graphCommunity: '{label}: {count}' }}></lr-graph>
    `);
    const buttons = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="spatial-list-item"]:not([data-node-id])')];
    expect(buttons().map(button => button.textContent?.trim())).to.deep.equal(['Mixed: 2', 'Explicit: 2']);

    el.hiddenTypes = ['filtered'];
    await el.updateComplete;
    expect(buttons().map(button => button.textContent?.trim())).to.deep.equal(['Mixed: 1', 'Explicit: 1']);
    const activated = oneEvent(el, 'lr-community-activate');
    buttons()[1]!.click();
    expect((await activated).detail.communityId).to.equal('explicit-only');
  });

  it('renders square and diamond node types with their distinct public shapes', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" style="inline-size:640px;block-size:480px"
        .nodes=${[
          { id: 'square', type: 'square', position: { x: -70, y: 0, z: 0 }, color: '#ff0000' },
          { id: 'diamond', type: 'diamond', position: { x: 70, y: 0, z: 0 }, color: '#0000ff' },
        ]}
        .nodeTypes=${[
          { id: 'square', label: 'Square', shape: 'square' as const },
          { id: 'diamond', label: 'Diamond', shape: 'diamond' as const },
        ]}
        .camera=${{ yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } }}
        node-labels="none"></lr-graph>
    `);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    await waitUntil(() => colorFootprint(canvas, 'red').pixels > 20 && colorFootprint(canvas, 'blue').pixels > 20,
      'Both typed nodes are painted');

    const square = colorFootprint(canvas, 'red');
    const diamond = colorFootprint(canvas, 'blue');
    expect(square.pixels / square.area, 'the square fills its raster bounds').to.be.greaterThan(0.85);
    expect(diamond.pixels / diamond.area, 'the diamond leaves its corner pixels unfilled').to.be.within(0.35, 0.7);
  });

  it('adds a visible arrowhead when a public 3D edge is directed', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" style="inline-size:640px;block-size:480px" node-labels="none"
        .nodes=${[
          { id: 'from', position: { x: -60, y: 0, z: 0 }, color: '#ff0000' },
          { id: 'to', position: { x: 60, y: 0, z: 0 }, color: '#ff0000' },
        ]}
        .edges=${[{ id: 'relationship', source: 'from', target: 'to', color: '#0000ff', width: 4 }]}
        .camera=${{ yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } }}></lr-graph>
    `);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    await waitUntil(() => colorFootprint(canvas, 'blue').pixels > 0, 'The undirected link is painted');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const undirectedPixels = colorFootprint(canvas, 'blue').pixels;

    el.edges = [{ id: 'relationship', source: 'from', target: 'to', color: '#0000ff', width: 4, directed: true }];
    await el.updateComplete;
    await waitUntil(() => colorFootprint(canvas, 'blue').pixels > undirectedPixels + 5,
      'The directed link paints its arrowhead');
    expect(colorFootprint(canvas, 'blue').pixels).to.be.greaterThan(undirectedPixels + 5);
  });

  it('fits a spread of positioned nodes with the focused canvas Home control', async () => {
    const initialCamera = { yaw: 0, pitch: 0, distance: 150, target: { x: 0, y: 0, z: 0 } };
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" style="inline-size:320px;block-size:240px" node-labels="none"
        .nodes=${[
          { id: 'left', position: { x: -1000, y: 0, z: 0 } },
          { id: 'right', position: { x: 1000, y: 0, z: 0 } },
        ]}
        .camera=${initialCamera}></lr-graph>
    `);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    await focusByKeyboard(canvas);
    const changed = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect((await changed).detail.camera.distance).to.be.greaterThan(initialCamera.distance);

    const canvasBounds = canvas.getBoundingClientRect();
    const hostBounds = el.getBoundingClientRect();
    for (const id of ['left', 'right']) {
      const point = el.getNodeScreenPosition(id)!;
      const x = hostBounds.left + point.x;
      const y = hostBounds.top + point.y;
      expect(x, `${id} node remains inside the canvas horizontally`).to.be.within(canvasBounds.left, canvasBounds.right);
      expect(y, `${id} node remains inside the canvas vertically`).to.be.within(canvasBounds.top, canvasBounds.bottom);
    }
  });

  it('focuses a public 3D node without changing its authored world position', async () => {
    const el = await fixture<LyraGraph>(html`
      <lr-graph view="3d" style="inline-size:320px;block-size:240px" node-labels="none"
        .nodes=${[
          { id: 'origin', position: { x: 0, y: 0, z: 0 } },
          { id: 'target', position: { x: 80, y: 20, z: -10 } },
        ]}
        .camera=${{ yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } }}></lr-graph>
    `);
    const worldPosition = el.getNodePosition3d('target');
    const changed = oneEvent(el, 'lr-camera-change');
    expect(await el.focusNode('target')).to.equal(true);
    expect((await changed).detail.camera.target).to.deep.equal(worldPosition);
    expect(el.getNodePosition3d('target')).to.deep.equal(worldPosition);

    const point = el.getNodeScreenPosition('target')!;
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    const hostBounds = el.getBoundingClientRect();
    const canvasBounds = canvas.getBoundingClientRect();
    expect(point.x).to.be.closeTo(canvasBounds.left - hostBounds.left + canvas.clientWidth / 2, 1);
    expect(point.y).to.be.closeTo(canvasBounds.top - hostBounds.top + canvas.clientHeight / 2, 1);
  });
});

describe('3D graph in a small host', () => {
  const redNode = [{ id: 'a', position: { x: 0, y: 0, z: 0 }, color: '#ff0000' }];
  const frontCamera = { yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } };
  const longLabels = {
    graphView3d: 'Three-dimensional view of every relationship',
    graphOrbitLeft: 'Orbit the camera toward the left side of this graph',
    graphOrbitRight: 'Orbit the camera toward the right side of this graph',
    graphSpatialInstructions: 'Long camera instructions for this drawing surface. '.repeat(12),
  };
  const partOf = <T extends HTMLElement>(el: LyraGraph, name: string): T => el.shadowRoot!.querySelector<T>(`[part="${name}"]`)!;

  function expectVisibleCanvas(el: LyraGraph): void {
    // A point below the window hits nothing.
    el.scrollIntoView({ block: 'end', behavior: 'instant' });
    const host = el.getBoundingClientRect();
    const canvas = partOf(el, 'spatial-canvas');
    const box = canvas.getBoundingClientRect();
    expect(box.width, 'the canvas spans the host').to.be.closeTo(host.width, 1);
    expect(box.height, 'the canvas has at least half the height').to.be.at.least(host.height / 2 - 1);
    expect(box.top, 'top edge').to.be.at.least(host.top - 0.5);
    expect(box.bottom, 'bottom edge').to.be.at.most(host.bottom + 0.5);
    expect(box.top, 'below the toolbar').to.be.at.least(partOf(el, 'spatial-toolbar').getBoundingClientRect().bottom - 0.5);
    for (const y of [box.top + 2, box.top + box.height / 2, box.bottom - 2]) {
      const hit = el.shadowRoot!.elementFromPoint(box.left + box.width / 2, y);
      expect(hit?.getAttribute('part'), 'nothing covers the canvas').to.equal('spatial-canvas');
    }
  }

  const cases = [
    { name: 'default labels', dir: 'ltr', lang: 'en', strings: {} },
    { name: 'long labels', dir: 'ltr', lang: 'en', strings: longLabels },
    { name: 'a German locale', dir: 'ltr', lang: 'de', strings: {} },
    { name: 'RTL', dir: 'rtl', lang: 'en', strings: {} },
    { name: 'RTL with long labels', dir: 'rtl', lang: 'en', strings: longLabels },
  ] as const;
  for (const { name, dir, lang, strings } of cases) {
    it(`keeps the canvas visible and every control reachable at 320 by 240 px with ${name}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir} lang=${lang}><lr-graph view="3d" node-labels="none"
        style="inline-size:320px;block-size:240px" .nodes=${redNode} .camera=${frontCamera} .strings=${strings}></lr-graph></div>`);
      const el = wrapper.querySelector('lr-graph')!;
      await waitUntil(() => partOf(el, 'spatial-canvas') !== null, 'the 3D surface renders');
      await el.updateComplete;
      expectVisibleCanvas(el);
      await waitUntil(() => colorFootprint(partOf<HTMLCanvasElement>(el, 'spatial-canvas'), 'red').pixels > 0, 'the node is painted');

      const toolbar = partOf(el, 'spatial-toolbar');
      const controls = [...toolbar.querySelectorAll<HTMLButtonElement>('[part="spatial-control"]')];
      expect(controls.length).to.equal(9);
      for (const control of controls) {
        await focusByKeyboard(control);
        control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const action = control.dataset['spatialAction'];
        const box = control.getBoundingClientRect(), port = toolbar.getBoundingClientRect();
        const minimum = parseFloat(getComputedStyle(control).minBlockSize);
        expect(minimum, `${action} has a minimum target`).to.be.greaterThan(0);
        expect(Math.min(box.width, box.height), `${action} target size`).to.be.at.least(minimum - 0.5);
        expect(box.left, `${action} left edge`).to.be.at.least(port.left - 0.5);
        expect(box.right, `${action} right edge`).to.be.at.most(port.right + 0.5);
        expect(Math.min(box.bottom, port.bottom) - Math.max(box.top, port.top), `${action} visible height`).to.be.at.least(minimum - 0.5);
        const hit = el.shadowRoot!.elementFromPoint(box.left + box.width / 2, (Math.max(box.top, port.top) + Math.min(box.bottom, port.bottom)) / 2);
        expect(hit === control, `${action} receives the pointer`).to.equal(true);
      }
      expectVisibleCanvas(el);
      await expect(el).to.be.accessible();
    });
  }

  it('keeps the instructions scrollable by keyboard only while they overflow', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" style="inline-size:320px;block-size:240px"
      .nodes=${redNode} .strings=${longLabels}></lr-graph>`);
    await waitUntil(() => partOf(el, 'spatial-instructions') !== null, 'the instructions render');
    const notes = partOf(el, 'spatial-instructions').parentElement!;
    await waitUntil(() => notes.getAttribute('tabindex') === '0', 'the overflowing text is a scroll stop');
    expect(notes.clientHeight).to.be.greaterThan(0);
    expect(notes.scrollHeight).to.be.greaterThan(notes.clientHeight);
    expect(partOf(el, 'spatial-canvas').getAttribute('aria-describedby')).to.equal(partOf(el, 'spatial-instructions').id);
    el.style.inlineSize = '640px';
    el.style.blockSize = '1200px';
    await waitUntil(() => !notes.hasAttribute('tabindex'), 'the text fits again');
    el.remove();
    expect(notes.hasAttribute('tabindex')).to.equal(false);
  });

  it('keeps the drawing visible with several notices, at the default height and in a shrink-to-fit parent', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display:grid;place-items:center;inline-size:640px">
      <lr-graph view="3d" glow .nodes=${redNode} .nodeRenderer=${() => null} .strings=${longLabels}></lr-graph></div>`);
    const el = wrapper.querySelector('lr-graph')!;
    await waitUntil(() => partOf(el, 'glow-notice') !== null && partOf(el, 'spatial-canvas') !== null, 'the notices render');
    expect(el.getBoundingClientRect().width).to.be.greaterThan(200);
    expectVisibleCanvas(el);
    el.style.inlineSize = '320px';
    el.style.blockSize = '240px';
    await waitUntil(() => el.getBoundingClientRect().height < 241);
    expectVisibleCanvas(el);
  });

  it('leaves the list view to size its own toolbar and rows', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="list" style="inline-size:320px;block-size:240px" .nodes=${redNode}></lr-graph>`);
    await waitUntil(() => partOf(el, 'spatial-list') !== null, 'the list renders');
    expect(getComputedStyle(partOf(el, 'base')).containerType).to.equal('normal');
    expect(partOf(el, 'spatial-list').getBoundingClientRect().height).to.be.greaterThan(0);
  });
});
