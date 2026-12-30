import { createEngine as createGraph } from '@aceshooting/lyra-3d/graph';
import { DEFAULT_LYRA_3D_STYLE, DEFAULT_ORBIT_CAMERA } from '@aceshooting/lyra-3d/core';

const WIDTH = 640, HEIGHT = 480, FOCUS = '#0000ff', ACCENT = '#ff0000';
// Loaded on demand, as in an application.
const createGl2 = async () => (await import('@aceshooting/lyra-3d/graph-gl2')).createEngine();
async function mount(create) {
  const container = document.createElement('div');
  container.style.cssText = `position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px`;
  document.body.append(container);
  const engine = await create(), lost = [];
  const record = { engine, container, lost, picks: [], revision: 0 };
  await engine.mount(container, { hover() {}, pick: (item) => record.picks.push(item), camera() {}, lost: (reason) => lost.push(reason) });
  record.gl = container.querySelector('canvas').getContext('webgl2');
  return record;
}
/** Draws a scene and returns its pixels, bottom row first. */
async function draw(record, input, { camera = DEFAULT_ORBIT_CAMERA, background = '#000000' } = {}) {
  const { engine, gl } = record;
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background, foreground: '#ffffff', muted: '#ffffff', palette: ['#00ff00'], focus: FOCUS, accent: ACCENT,
    reducedMotion: true, devicePixelRatio: 1, pointSize: 10, lineWidth: 2 });
  engine.setData(input, record.revision += 1);
  engine.resize(WIDTH, HEIGHT);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  engine.setCamera(camera);
  return new Promise((resolve) => requestAnimationFrame(() => {
    const result = new Uint8Array(WIDTH * HEIGHT * 4);
    gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, result);
    resolve(result);
  }));
}
const at = (buffer, x, y) => [...buffer.subarray(((HEIGHT - 1 - y) * WIDTH + x) * 4, ((HEIGHT - 1 - y) * WIDTH + x) * 4 + 4)];
/** The lit pixels of `from` that have none of `to` within `reach`, and how many are lit. */
function apart(from, to, reach) {
  let count = 0, lone = 0;
  for (let y = 0; y < HEIGHT; y += 1) for (let x = 0; x < WIDTH; x += 1) {
    if (from[(y * WIDTH + x) * 4] <= 100) continue;
    count += 1;
    let found = false;
    for (let dy = -reach; dy <= reach && !found; dy += 1) for (let dx = -reach; dx <= reach && !found; dx += 1) {
      const px = x + dx, py = y + dy;
      found = px >= 0 && py >= 0 && px < WIDTH && py < HEIGHT && to[(py * WIDTH + px) * 4] > 60;
    }
    if (!found) lone += 1;
  }
  return { count, lone };
}
/** One edge between invisible nodes. */
const scene = (ends, { curvature = 0, size = 0, sizeUnits = 'css', dash, loop = false, directed = 0, dangling = 0, alpha = 0 } = {}) => ({
  nodeCount: 2, positions: new Float32Array(ends.flat()), sizes: new Float32Array(2).fill(size),
  source: new Uint32Array([0]), target: new Uint32Array([loop ? 0 : 1]), directed: new Uint8Array([directed]), nodeLabels: 'none',
  spatialAppearance: { sizeUnits, nodeColors: new Float32Array([0, 0, 0, alpha, 0, 0, 0, alpha]), edgeColors: new Float32Array([1, 1, 1, 1]), edgeWidths: new Float32Array([4]),
    edgeCurvatures: new Float32Array([curvature]), dangling: new Uint8Array([dangling]), ...(dash ? { edgeDashes: [dash] } : {}) },
});
const view = (yaw, pitch = 0) => ({ ...DEFAULT_ORBIT_CAMERA, yaw, pitch });

export const graphGl2Cases = {
  async 'graph-gl2-paint-opacity'() {
    const record = await mount(createGl2), results = [];
    const input = (paint) => ({ nodeCount: 2, positions: new Float32Array([-60, 0, 0, 60, 0, 0]), sizes: new Float32Array([40, 40]),
      source: new Uint32Array([0]), target: new Uint32Array([1]), nodeLabels: 'none',
      spatialAppearance: { sizeUnits: 'css', nodeColors: new Float32Array([...paint, ...paint]), edgeColors: new Float32Array(paint), edgeWidths: new Float32Array([12]) } });
    // The canvas holds premultiplied colors.
    for (const [background, paint, expected] of [
      ['rgba(0,0,0,0)', [0, 0, 0, 0.5], [0, 0, 0, 128]], ['rgba(0,0,0,0)', [1, 0, 0, 0.5], [128, 0, 0, 128]],
      ['#ffffff', [0, 0, 0, 0.5], [128, 128, 128, 255]], ['#000000', [1, 1, 1, 0.25], [64, 64, 64, 255]],
    ]) {
      const buffer = await draw(record, input(paint), { background });
      const node = record.engine.project(0);
      const pixels = [at(buffer, Math.round(node.x), Math.round(node.y) - 12), at(buffer, WIDTH / 2, HEIGHT / 2)];
      results.push({ background, paint, pixels, passed: pixels.every((pixel) => pixel.every((value, index) => Math.abs(value - expected[index]) <= 2)) });
    }
    return { passed: results.every((result) => result.passed) && record.gl.getError() === 0, results };
  },
  async 'graph-gl2-draws-the-paths-of-graph'() {
    const gl2 = await mount(createGl2), graph = await mount(createGraph);
    const origin = [0, 0, 0], other = [200, 200, 0], cases = {
      'toward-the-camera': [[origin, [0, 0, 100]], { curvature: 1 }],
      'toward-the-camera-other-side': [[origin, [0, 0, 100]], { curvature: -1 }],
      'x-direction': [[[-80, 0, 0], [80, 0, 0]], { curvature: 0.5 }, view(0.5, 0.8)],
      'y-direction': [[[0, -60, 0], [0, 60, 0]], { curvature: 0.7 }, view(0.4, 0.3)],
      'equal-axes': [[[-40, -40, -40], [40, 40, 40]], { curvature: 0.5 }, view(0.3, -0.4)],
      oblique: [[[-70, 20, 40], [60, -30, -50]], { curvature: -0.4 }, view(-0.6, 0.5)],
      straight: [[[-70, 20, 40], [60, -30, -50]], {}, view(-0.6, 0.5)],
      stub: [[[-20, 30, 10], other], { loop: true, dangling: 1 }, { ...view(-0.6, 0.5), distance: 80 }],
      'loop-css': [[origin, other], { loop: true, size: 60 }],
      'loop-world': [[[30, 40, 60], other], { loop: true, size: 50, sizeUnits: 'world', curvature: 1 }, view(0.6, 0.3)],
      'loop-from-the-side': [[origin, other], { loop: true, size: 60 }, view(Math.PI / 2)],
      'loop-from-above': [[origin, other], { loop: true, size: 60 }, view(0, 1.2)],
      // The camera is 100 away and stands inside the loop.
      'loop-around-the-camera': [[[0, 60, 60], other], { loop: true, size: 90, sizeUnits: 'world' }, { ...view(0.9), distance: 100 }],
    }, results = {};
    for (const [name, [ends, options, camera]] of Object.entries(cases)) {
      const input = scene(ends, options);
      const drawn = await draw(gl2, input, { camera }), expected = await draw(graph, input, { camera });
      const extra = apart(drawn, expected, 3), missing = apart(expected, drawn, 3);
      results[name] = { extra, missing, passed: expected.length > 0 && missing.count > 40 && extra.lone === 0 && missing.lone === 0 };
    }
    // The exact place of two paths, which does not depend on the other engine: the middle of the curve and the top of the loop.
    for (const [name, input, from, offset] of [
      ['curve-place', scene([[0, 0, 0], [0, 0, 100]], { curvature: 1 }), [0, 0, 50], [0, 100, 0]],
      ['loop-place', scene([origin, other], { loop: true, size: 50, sizeUnits: 'world' }), origin, [0, -80, 0]],
    ]) {
      const buffer = await draw(gl2, input);
      const scale = HEIGHT / (2 * Math.tan(Math.PI / 8) * (DEFAULT_ORBIT_CAMERA.distance - from[2]));
      const x = WIDTH / 2, y = HEIGHT / 2 + offset[1] * scale;
      // Just inside the turn of the curve, which is a hairpin from here.
      const row = Math.round(offset[1] > 0 ? y - 2 : y), pixel = at(buffer, x, row), item = gl2.engine.pick(x, row);
      results[name] = { x, y, pixel, item, passed: pixel[0] > 200 && at(buffer, x, row + 6)[0] < 30 && item === 2 };
    }
    const fits = [scene([[0, 0, 0], [0, 0, 100]], { curvature: 1 }), scene([[-70, 20, 40], [60, -30, -50]], { curvature: 0.8, size: 30, sizeUnits: 'world' }), scene([origin, other], { loop: true, size: 20 })];
    for (const [index, input] of fits.entries()) {
      await draw(gl2, input); await draw(graph, input);
      const cameras = [gl2.engine.fit(24), graph.engine.fit(24)].map((camera) => JSON.stringify(camera));
      results[`fit-${index}`] = { cameras, passed: cameras[0] === cameras[1] };
    }
    return { passed: Object.values(results).every((result) => result.passed) && gl2.gl.getError() === 0 && gl2.lost.length === 0, results };
  },
  async 'graph-gl2-loop-in-a-large-graph'() {
    const record = await mount(createGl2), count = 101, row = 57;
    const positions = new Float32Array(3 * (count + 1));
    for (let node = 0; node <= count; node += 1) positions.set([node * 2 - 100, 150, 0], node * 3);
    positions.set([0, 0, 0], row * 3);
    const source = Uint32Array.from({ length: count }, (_, edge) => edge === row ? row : edge < row ? 0 : count);
    const target = Uint32Array.from({ length: count }, (_, edge) => edge === row ? row : edge < row ? 1 : count - 1);
    const input = { nodeCount: count + 1, positions, source, target, nodeLabels: 'none',
      spatialAppearance: { sizeUnits: 'world', nodeColors: new Float32Array(4 * (count + 1)) }, sizes: new Float32Array(count + 1).fill(50) };
    const results = {};
    for (const [name, appearance] of Object.entries({ lines: {}, ribbons: { edgeWidths: new Float32Array(count).fill(4) }, curves: { edgeCurvatures: new Float32Array(count).fill(0.1) } })) {
      const buffer = await draw(record, { ...input, spatialAppearance: { ...input.spatialAppearance, ...appearance } });
      const y = HEIGHT / 2 - 80 * HEIGHT / (2 * Math.tan(Math.PI / 8) * DEFAULT_ORBIT_CAMERA.distance);
      const lit = [-1, 0, 1].some((offset) => at(buffer, WIDTH / 2, Math.round(y) + offset)[0] > 100);
      results[name] = { lit, item: record.engine.pick(WIDTH / 2, y), passed: lit && record.engine.pick(WIDTH / 2, y) === count + 1 + row };
    }
    return { passed: Object.values(results).every((result) => result.passed) && record.gl.getError() === 0 && record.lost.length === 0, results };
  },
  async 'graph-gl2-raised-edges'() {
    const record = await mount(createGl2), count = 100, results = {};
    const positions = new Float32Array(3 * count * 2);
    for (let edge = 0; edge < count; edge += 1) positions.set([-60, edge * 8 - 100, 0, 60, edge * 8 - 100, 0], edge * 6);
    const input = { nodeCount: count * 2, positions, sizes: new Float32Array(count * 2), nodeLabels: 'none',
      source: Uint32Array.from({ length: count }, (_, edge) => edge * 2), target: Uint32Array.from({ length: count }, (_, edge) => edge * 2 + 1) };
    const lines = { ...input, spatialAppearance: { edgeWidths: new Float32Array(count).fill(1) } };
    const ribbons = { ...input, spatialAppearance: { edgeWidths: Float32Array.from({ length: count }, (_, edge) => edge === 20 ? 4 : 1), edgeColors: Float32Array.from({ length: count * 4 }, (_, index) => index % 4 === 3 ? 1 : 0.2) } };
    const item = count * 2 + 20, still = { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 };
    const states = { selected: [{ selected: new Set([item]) }, ACCENT], hovered: [{ hover: item }, ACCENT], focused: [{ selected: new Set([item]), focus: item }, FOCUS] };
    for (const [name, data, width] of [['lines', lines, 3], ['ribbons', ribbons, 6]]) for (const [state, [change, color]] of Object.entries(states)) {
      record.engine.setState(still);
      await draw(record, data);
      record.engine.setState({ ...still, ...change });
      const buffer = await new Promise((resolve) => requestAnimationFrame(() => {
        const result = new Uint8Array(WIDTH * HEIGHT * 4);
        record.gl.readPixels(0, 0, WIDTH, HEIGHT, record.gl.RGBA, record.gl.UNSIGNED_BYTE, result);
        resolve(result);
      }));
      const [r, g, b] = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
      const y = Math.round(record.engine.project(40).y), rows = [];
      for (let row = y - 8; row <= y + 8; row += 1) {
        const pixel = at(buffer, WIDTH / 2, row);
        if (Math.abs(pixel[0] - r) < 60 && Math.abs(pixel[1] - g) < 60 && Math.abs(pixel[2] - b) < 60) rows.push(row);
      }
      results[`${state} ${name}`] = { rows, passed: Math.abs(rows.length - width) <= 1 };
    }
    return { passed: Object.values(results).every((result) => result.passed) && record.gl.getError() === 0, results };
  },
  async 'graph-gl2-click-before-the-next-frame'() {
    const record = await mount(createGl2), { engine, picks } = record, left = [-100, 0, 0], right = [100, 0, 0];
    const nodes = (...places) => ({ nodeCount: places.length, positions: new Float32Array(places.flat()), sizes: new Float32Array(places.length).fill(40),
      source: new Uint32Array([0]), target: new Uint32Array([1]), nodeLabels: 'none' });
    await draw(record, nodes(left, right));
    const { x, y } = engine.project(0), other = engine.project(1), box = record.container.getBoundingClientRect();
    /** What a click on the left place reports after `next` has replaced the graph. `undefined`: nothing. */
    const click = async (...next) => {
      for (const input of next) engine.setData(input, record.revision += 1);
      picks.length = 0;
      record.container.querySelector('canvas').dispatchEvent(new MouseEvent('dblclick', { clientX: box.left + x, clientY: box.top + y }));
      const picked = picks[0];
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return picked;
    };
    const results = [
      await click(nodes(left, right, [0, 90, 0])), // The same node is still there.
      await click(nodes(right, left)), // Another one has come.
      await click(), // It is drawn by now.
      await click(nodes(left, right), nodes(right, left)), // Only the last data counts.
      await click(nodes(right, right)), // Nothing is there any more.
    ];
    await draw(record, nodes(left, right));
    // A lookup before the click, and a click before the double click, leave the drawn graph in place.
    const canvas = record.container.querySelector('canvas'), middle = (x + other.x) / 2;
    const send = (type, clientX) => canvas.dispatchEvent(new (type === 'dblclick' ? MouseEvent : PointerEvent)(type, { clientX: box.left + clientX, clientY: box.top + y, isPrimary: true, pointerId: 1 }));
    const tap = async (clientX, input, double = false) => {
      picks.length = 0;
      send('pointerdown', clientX);
      engine.setData(input, record.revision += 1);
      const found = engine.pick(clientX, y);
      send('pointerup', clientX);
      if (double) send('dblclick', clientX);
      // The comparison must preserve the touched pixel as well as neighboring rows.
      const seen = [found, ...picks, engine.pick(clientX, y), engine.pick(other.x, other.y)];
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return seen;
    };
    results.push(
      await tap(x, nodes(right, left)), // The drawn node is found, and the click means nothing.
      await tap(x, nodes(right, left), true), // The other node is drawn by now, and stays.
      await tap(middle, nodes(right, left, [0, 300, 0])), // The same edge has another number.
      await tap(middle, nodes(right, left, [0, 300, 0], [0, 0, 0])), // A node has come over it, and the found edge counts after it.
    );
    return { passed: JSON.stringify(results) === JSON.stringify([0, undefined, 1, 1, undefined, [0, 0, 1], [1, 1, 1, 1, 0], [3, 3, 3, 0], [4, 4, 0]]) && record.gl.getError() === 0, results };
  },
  async 'graph-gl2-dash-patterns'() {
    const record = await mount(createGl2), results = [];
    const ends = [[-150, 0, 0], [150, 0, 0]];
    for (const dash of [[8, 4], [9], [8, 4, 1, 4], [12, 6, 3, 6], [10, 5, 7], [6.5, 5.25], [150, 40, 400, 5], [300, 40], [0, 5], [5, 0], [0, 0, 0], Array.from({ length: 32 }, (_, index) => 4 + index % 3)]) {
      const buffer = await draw(record, scene(ends, { dash }));
      const start = record.engine.project(0).x, end = record.engine.project(1).x;
      const lengths = dash.length % 2 ? [...dash, ...dash] : dash, total = lengths.reduce((sum, value) => sum + value, 0);
      let wrong = 0, checked = 0;
      for (let x = Math.ceil(start) + 2; x < end - 2; x += 1) {
        const along = x + 0.5 - start;
        let place = total > 0 ? along % total : 0, index = 0, border = Infinity;
        if (total > 0) {
          while (place >= lengths[index]) { place -= lengths[index]; index += 1; }
          border = Math.min(place, lengths[index] - place);
        }
        // A pixel on a border can fall on either side.
        if (border < 0.3 && dash[0] !== 0 && dash[1] !== 0) continue;
        checked += 1;
        if ((at(buffer, x, HEIGHT / 2)[0] > 100) !== (index % 2 === 0)) wrong += 1;
      }
      results.push({ dash, wrong, checked, passed: checked > 150 && wrong === 0 });
    }
    // The table follows new patterns, also when their number stays the same.
    const before = await draw(record, scene(ends, { dash: [20.5, 20.5] }));
    record.engine.setAppearance({ spatialAppearance: scene(ends, { dash: [40.5, 40.5] }).spatialAppearance });
    const after = await new Promise((resolve) => requestAnimationFrame(() => {
      const result = new Uint8Array(WIDTH * HEIGHT * 4);
      record.gl.readPixels(0, 0, WIDTH, HEIGHT, record.gl.RGBA, record.gl.UNSIGNED_BYTE, result);
      resolve(result);
    }));
    const x = Math.round(record.engine.project(0).x + 30), changed = [at(before, x, HEIGHT / 2)[0], at(after, x, HEIGHT / 2)[0]];
    return { passed: results.every((result) => result.passed) && changed[0] < 100 && changed[1] > 100 && record.gl.getError() === 0, results, changed };
  },
};
