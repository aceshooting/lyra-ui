import { createEngine } from '@aceshooting/lyra-3d/graph';
import { DEFAULT_LYRA_3D_STYLE, DEFAULT_ORBIT_CAMERA, projectOrbitPoint } from '@aceshooting/lyra-3d/core';

const WIDTH = 640;
const HEIGHT = 480;
let active;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate, message, timeout = 10000) {
  const deadline = performance.now() + timeout;
  while (!predicate()) {
    if (performance.now() >= deadline) throw new Error(message);
    await wait(20);
  }
}
const state = (selected = []) => ({ selected: new Set(selected), dimmed: new Set(), hover: -1, focus: -1 });
const data = (extra = {}) => ({
  nodeCount: 2, positions: new Float32Array([-80, 0, 100, 80, 0, 100]),
  source: new Uint32Array([0]), target: new Uint32Array([1]),
  sizes: new Float32Array([20, 20]), directed: new Uint8Array([1]),
  ...extra,
});

export function cleanupGraph() {
  active?.engine.dispose();
  active?.container.remove();
  active = undefined;
}
async function mount(input = data(), extraStyle = {}) {
  cleanupGraph();
  const container = document.createElement('div');
  container.style.cssText = `position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px`;
  document.body.replaceChildren(container);
  const engine = createEngine();
  const calls = { camera: [], pick: [], hover: [], lost: [], restored: 0, rendering: [] };
  const record = { engine, container, calls, input, selected: [], pointerId: undefined, checkpoints: {} };
  active = record;
  engine.setData(input, 0);
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#000000', foreground: '#ffff00',
    muted: '#ffffff', accent: '#ff0000', focus: '#00ffff', palette: ['#00ff00'],
    pointSize: 20, lineWidth: 2, reducedMotion: true, ...extraStyle });
  engine.setCamera(DEFAULT_ORBIT_CAMERA);
  await engine.mount(container, {
    hover: (item) => calls.hover.push(item),
    pick: (item, modifiers) => calls.pick.push({ item, ...modifiers }),
    camera: (camera) => calls.camera.push(camera),
    lost: (reason) => calls.lost.push(reason),
    restored: () => { calls.restored += 1; },
    rendering: (info) => calls.rendering.push(info),
  });
  engine.resize(WIDTH, HEIGHT);
  record.canvas = container.querySelector('canvas');
  if (!record.canvas) throw new Error('Graph engine did not mount a canvas');
  record.gl = record.canvas.getContext('webgl2');
  if (!record.gl) throw new Error('Graph canvas has no WebGL2 context');
  record.canvas.addEventListener('pointerdown', (event) => { record.pointerId = event.pointerId; }, true);
  // Engine capture listeners can stop propagation on the target; an ancestor observes trusted downs first.
  container.addEventListener('pointerdown', (event) => { record.pointerId = event.pointerId; }, true);
  await nextFrame();
  return record;
}
async function pixels(record, selected = record.selected) {
  record.selected = selected;
  record.engine.setState(state(selected));
  // Equal state can be a no-op. Explicitly redraw before reading the non-preserved framebuffer.
  record.engine.resize(WIDTH, HEIGHT);
  return new Promise((resolve) => requestAnimationFrame(() => {
    const result = new Uint8Array(WIDTH * HEIGHT * 4);
    record.gl.readPixels(0, 0, WIDTH, HEIGHT, record.gl.RGBA, record.gl.UNSIGNED_BYTE, result);
    resolve(result);
  }));
}
const near = (a, b, epsilon = 0.02) => Math.abs(a - b) <= epsilon;
function pixelAt(buffer, point) {
  const x = Math.max(0, Math.min(WIDTH - 1, Math.round(point.x)));
  const y = Math.max(0, Math.min(HEIGHT - 1, HEIGHT - 1 - Math.round(point.y)));
  return [...buffer.slice((y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 4)];
}
function yellowPixels(buffer) {
  let count = 0;
  for (let i = 0; i < buffer.length; i += 4) if (buffer[i] > 100 && buffer[i + 1] > 100 && buffer[i + 2] < 50) count += 1;
  return count;
}
function findArrowPick(record) {
  const target = record.engine.project(1);
  // Pick reads floor(x/y) + 0.5 pixel centers. The six-sided cone is only
  // 2.51px wide at its base; sample the 1.5px row outside the 1px shaft.
  for (let x = target.x - 17; x <= target.x - 11; x += 0.5) {
    for (let dy = 1; dy <= 3; dy += 0.5) if (record.engine.pick(x, target.y + dy) === 2) return { x, y: target.y + dy };
  }
  return null;
}

/** Draws a scene with graph-gl2 and tells which pixels carry an edge; nodes are green, edges white. */
async function drawGl2(input, pointSize) {
  // One engine draws all scenes: a browser allows only a few WebGL contexts on a page.
  if (!active?.lost) {
    cleanupGraph();
    const container = document.createElement('div');
    container.style.cssText = `position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px`;
    document.body.replaceChildren(container);
    const engine = (await import('@aceshooting/lyra-3d/graph-gl2')).createEngine(), lost = [];
    active = { engine, container, lost, revision: 0 };
    await engine.mount(container, { hover() {}, pick() {}, camera() {}, lost: (...reason) => lost.push(reason) });
  }
  const { engine, container, lost } = active;
  const camera = { yaw: 0, pitch: 0, distance: 100, target: { x: 0, y: 0, z: 0 } };
  engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#000000', foreground: '#ffffff', muted: '#ffffff',
    palette: ['#00ff00'], reducedMotion: true, devicePixelRatio: 1, pointSize, lineWidth: 6 });
  engine.setData(input, active.revision += 1);
  const gl = container.querySelector('canvas').getContext('webgl2');
  engine.resize(WIDTH, HEIGHT);
  await nextFrame();
  engine.setCamera(camera);
  const buffer = await new Promise((resolve) => requestAnimationFrame(() => {
    const result = new Uint8Array(WIDTH * HEIGHT * 4);
    gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, result);
    resolve(result);
  }));
  const lit = (x, y) => buffer[((HEIGHT - 1 - y) * WIDTH + x) * 4 + 2] > 30;
  return { engine, camera, lit, error: gl.getError(), lost };
}

/** Draws one wide edge with graph-gl2 and compares it with the projected curve, sampled in the world over the middle `span` of the edge. */
async function gl2EdgeBehindCamera(ends, curvature, span = 1) {
  const { engine, camera, lit, error, lost } = await drawGl2({ nodeCount: 2, positions: new Float32Array(ends.flat()),
    source: new Uint32Array([0]), target: new Uint32Array([1]),
    spatialAppearance: { edgeWidths: new Float32Array([6]), edgeCurvatures: new Float32Array([curvature]) } }, 1);
  const [a, b] = ends, length = Math.hypot(...b.map((value, axis) => value - a[axis]));
  const direction = b.map((value, axis) => (value - a[axis]) / length);
  // direction x up: in every scene here the edge is least aligned with the y axis.
  const across = Math.hypot(direction[2], direction[0]), normal = [-direction[2] / across, 0, direction[0] / across];
  const control = a.map((value, axis) => (value + b[axis]) / 2 + normal[axis] * length * curvature * 2);
  const viewport = { width: WIDTH, height: HEIGHT }, reference = [];
  for (let step = 0; step <= 4000; step += 1) {
    const t = 0.5 + (step / 4000 - 0.5) * span, u = 1 - t;
    const [x, y, z] = a.map((value, axis) => u * u * value + 2 * u * t * control[axis] + t * t * b[axis]);
    const point = projectOrbitPoint({ x, y, z }, camera, viewport);
    if (point) reference.push({ ...point, slack: 5 + point.scale });
  }
  const close = (x, y, extra = 0) => reference.some((point) => Math.hypot(point.x - x, point.y - y) <= point.slack + extra);
  let drawn = 0, stray = 0, missing = 0, checked = 0;
  for (let y = 0; y < HEIGHT; y += 2) for (let x = 0; x < WIDTH; x += 2) if (lit(x, y)) { drawn += 1; if (!close(x, y)) stray += 1; }
  for (const point of reference.filter((_, index) => index % 40 === 0)) {
    const x = Math.round(point.x), y = Math.round(point.y), reach = Math.ceil(point.slack);
    if (reach > 14 || x < reach || y < reach || x >= WIDTH - reach || y >= HEIGHT - reach) continue;
    checked += 1;
    let found = false;
    for (let dy = -reach; dy <= reach && !found; dy += 1) for (let dx = -reach; dx <= reach && !found; dx += 1) found = lit(x + dx, y + dy);
    if (!found) missing += 1;
  }
  return { drawn, stray, missing, checked, behind: 4001 - reference.length, hidden: [engine.project(0) === null, engine.project(1) === null], error, lost };
}

/**
 * Draws an edge between a point just in front of the camera and one far behind it, and compares the lit columns
 * with the exact curve. The edge lies in the plane y = 0, so it is a horizontal line. `turned` starts at the visible
 * end; `bend` is the same curve for both directions.
 */
async function gl2DistantEdge(far, bend, width, turned, directed = false) {
  const visible = [0, 0, Math.fround(99.8)], hidden = [Math.fround(far - 100), 0, Math.fround(far)];
  const { engine, camera, lit, error } = await drawGl2({ nodeCount: 2, positions: new Float32Array(turned ? [...visible, ...hidden] : [...hidden, ...visible]),
    source: new Uint32Array([0]), target: new Uint32Array([1]), directed: new Uint8Array([directed ? 1 : 0]),
    spatialAppearance: { edgeWidths: new Float32Array([width]), edgeCurvatures: new Float32Array([turned ? -bend : bend]) } }, 1);
  const length = Math.hypot(hidden[0], hidden[2] - visible[2]), toEnd = [hidden[0] / length, 0, (hidden[2] - visible[2]) / length];
  // The shader bends to cross(direction, up); from the hidden end the direction is the opposite one.
  const normal = [toEnd[2], 0, -toEnd[0]], control = visible.map((value, axis) => (value + hidden[axis]) / 2 + normal[axis] * length * bend * 2);
  const columns = new Set(), middle = WIDTH / 2;
  for (let step = 0; step <= 12000; step += 1) {
    const t = 10 ** (step / 1000 - 12), u = 1 - t;
    const [x, y, z] = visible.map((value, axis) => u * u * value + 2 * u * t * control[axis] + t * t * hidden[axis]);
    const point = projectOrbitPoint({ x, y, z }, camera, { width: WIDTH, height: HEIGHT });
    if (point && point.x >= 0 && point.x < WIDTH) columns.add(Math.floor(point.x));
  }
  const rows = (x) => { let count = 0; for (let y = 0; y < HEIGHT; y += 1) if (lit(x, y)) count += 1; return count; };
  const counts = Array.from({ length: WIDTH }, (_, x) => rows(x));
  // The node covers the middle, and the ends of a wide ribbon reach a little further than the curve.
  const reach = 3 + width, outside = (x) => Math.abs(x - middle) > 10 + width;
  const near = (list, x) => { for (let dx = -reach; dx <= reach; dx += 1) if (list(x + dx)) return true; return false; };
  const checked = [...columns].filter(outside);
  const missing = checked.filter((x) => counts[x] === 0).length;
  const stray = counts.filter((count, x) => count > 0 && outside(x) && !near((at) => columns.has(at), x)).length;
  const thickest = Math.max(...counts.slice(middle + 8, middle + 30));
  return { far, bend, width, turned, expected: checked.length, missing, stray, thickest, error, hidden: engine.project(turned ? 1 : 0) === null,
    passed: missing === 0 && stray === 0 && error === 0 };
}

export const graphCases = {
  async 'graph-gl2-edges-behind-the-camera'() {
    // The camera stands at z = 100 and looks toward negative z.
    const front = [-10, -5, -60], behind = [30, 20, 160], swap = [front, behind], back = [behind, front];
    const cases = {};
    // Shows that the case itself draws and finds an edge.
    for (const curvature of [0, 0.15]) {
      const result = await gl2EdgeBehindCamera([[-20, -10, 0], [20, 10, 20]], curvature);
      cases[`in-front-${curvature}`] = { ...result, passed: result.checked > 5 && result.missing === 0 && result.stray === 0 && result.error === 0 && !result.hidden.includes(true) };
    }
    for (const [name, ends, curvature] of [['straight', swap, 0], ['straight-back', back, 0], ['curved', swap, 0.15], ['curved-other-side', swap, -0.15], ['curved-back', back, 0.15]]) {
      const result = await gl2EdgeBehindCamera(ends, curvature);
      cases[name] = { ...result, passed: result.checked > 5 && result.missing === 0 && result.stray === 0 && result.error === 0 && result.hidden.filter(Boolean).length === 1 };
    }
    // A tiny curvature still moves the middle of a very long edge by 18 units.
    const slight = await gl2EdgeBehindCamera([[-1e5, 30, 0], [1e5, 30, 0]], 9e-5, 1e-3);
    cases.slight = { ...slight, passed: slight.checked > 5 && slight.missing === 0 && slight.stray === 0 && slight.error === 0 };
    // Both ends behind the camera and the middle in front of it, then the opposite.
    const wide = [[-200, 10, 120], [200, 10, 120]], arches = [];
    for (const curvature of [0.25, -0.25]) arches.push(await gl2EdgeBehindCamera(wide, curvature));
    arches.sort((left, right) => right.checked - left.checked);
    cases.arch = { ...arches[0], passed: arches[0].checked > 5 && arches[0].missing === 0 && arches[0].stray === 0 && arches[0].hidden.every(Boolean) };
    cases.away = { ...arches[1], passed: arches[1].drawn === 0 };
    // Each way round, one of the two curvatures bends the middle behind the camera while an end stays in view.
    const hollow = [[0, 0, -20], [600, 0, -20]], results = [];
    for (const ends of [hollow, [...hollow].reverse()]) for (const curvature of [0.25, -0.25]) results.push(await gl2EdgeBehindCamera(ends, curvature));
    cases.hollow = { results, passed: results.filter((result) => result.behind > 0).length === 2 &&
      results.every((result) => result.checked > 5 && result.drawn > 0 && result.stray === 0 && result.missing === 0 && result.error === 0 && !result.hidden.includes(true)) };
    // An end just in front of the camera and one very far behind it, in every direction, bend and width.
    const distant = [];
    for (const far of [2e3, 2e6, 4e6, 8e6]) for (const bend of [0, 0.075, -0.075, 0.25, -0.25]) for (const width of [1, 6, 16]) for (const turned of [false, true]) {
      distant.push(await gl2DistantEdge(far, bend, width, turned));
    }
    // All but the strongest bends cross most of the right half of the picture, so there is something to compare.
    cases.distant = { distant: distant.filter((result) => !result.passed), passed: distant.every((result) => result.passed) &&
      distant.filter((result) => Math.abs(result.bend) < 0.25).every((result) => result.expected > WIDTH / 2 - 60) };
    // The arrow stands at the target, so only an edge toward the visible end shows one.
    const arrows = [];
    for (const far of [2e3, 8e6]) for (const bend of [0, 0.075, -0.075]) for (const turned of [false, true]) arrows.push(await gl2DistantEdge(far, bend, 4, turned, true));
    cases['distant-arrow'] = { arrows, passed: arrows.every((result) => result.error === 0 && (result.turned ? result.thickest <= 6 : result.thickest >= 8)) };
    return { passed: Object.values(cases).every((entry) => entry.passed), cases };
  },
  async 'graph-gl2-lengths-on-the-screen'() {
    // An edge that runs far into the depth, with a target of 10 pixels across, and far from it an unrelated edge.
    const draw = async (curvatures, dashes) => {
      const scene = await drawGl2({ nodeCount: 4, positions: new Float32Array([-20, 0, -100, 10, 0, 50, -20, 30, 0, 20, 30, 0]),
        source: new Uint32Array([0, 2]), target: new Uint32Array([1, 3]), directed: new Uint8Array([dashes ? 0 : 1, 0]), sizes: new Float32Array([1, 10, 1, 1]),
        spatialAppearance: { edgeWidths: new Float32Array([4, 2]), edgeCurvatures: new Float32Array(curvatures), ...(dashes ? { edgeDashes: [[8, 8], []] } : {}) } }, 10);
      const start = scene.engine.project(0), target = scene.engine.project(1), pixels = new Set();
      let gap = Infinity;
      for (let y = 220; y < 260; y += 1) for (let x = 0; x < WIDTH; x += 1) if (scene.lit(x, y)) {
        pixels.add(`${x},${y}`);
        gap = Math.min(gap, Math.hypot(x + 0.5 - target.x, y + 0.5 - target.y));
      }
      // Lengths of the dashes along the middle row of the straight edge, without the cut one at each end.
      const runs = [];
      for (let x = Math.ceil(Math.min(start.x, target.x)), lit = false; x < Math.max(start.x, target.x); x += 1) {
        const now = scene.lit(x, Math.round(start.y));
        if (now && !lit) runs.push(0);
        if (now) runs[runs.length - 1] += 1;
        lit = now;
      }
      return { pixels, gap, dashes: runs.slice(1, -1), error: scene.error, lost: scene.lost };
    };
    const compare = async (dashes) => {
      const alone = await draw([0, 0], dashes), beside = await draw([0, 0.15], dashes);
      const moved = [...alone.pixels].filter((pixel) => !beside.pixels.has(pixel)).length + [...beside.pixels].filter((pixel) => !alone.pixels.has(pixel)).length;
      return { alone, beside, moved, passed: alone.pixels.size > 50 && moved <= 4 && alone.error === 0 && beside.error === 0 };
    };
    const arrow = await compare(false), dashed = await compare(true), curved = await draw([0.075, 0], false);
    const atRadius = ({ gap }) => gap > 3 && gap < 8;
    const even = ({ dashes }) => dashes.length > 2 && dashes.every((run) => Math.abs(run - 8) <= 2);
    const summary = ({ pixels, ...rest }) => ({ drawn: pixels.size, ...rest });
    return { passed: arrow.passed && dashed.passed && [arrow.alone, arrow.beside, curved].every(atRadius) && [dashed.alone, dashed.beside].every(even),
      arrow: { ...arrow, alone: summary(arrow.alone), beside: summary(arrow.beside) }, dashed: { ...dashed, alone: summary(dashed.alone), beside: summary(dashed.beside) }, curved: summary(curved) };
  },
  async 'graph-render-label-arrow-pick'() {
    const record = await mount();
    const baseline = await pixels(record);
    const arrow = findArrowPick(record);
    record.engine.setData(data({ directed: new Uint8Array([0]) }), 1);
    await pixels(record);
    const withoutArrow = arrow ? record.engine.pick(arrow.x, arrow.y) : undefined;
    record.engine.setData(data({ labels: ['<plain label>', 'Target'], edgeLabels: ['Directed edge'], nodeLabels: 'always', withEdgeLabels: true }), 2);
    const painted = await pixels(record);
    const points = [record.engine.project(0), record.engine.project(1)];
    return { passed: yellowPixels(baseline) === 0 && yellowPixels(painted) > 10 && arrow !== null && withoutArrow === null &&
      points.every((point, index) => record.engine.pick(point.x, point.y) === index) && record.calls.rendering.length === 1,
    labelPixels: yellowPixels(painted), arrow, withoutArrow, software: record.calls.rendering[0]?.software };
  },
  async 'graph-labels-survive-canvas-resize'() {
    const record = await mount(data({ labels: ['Node', 'Target'], nodeLabels: 'always', directed: new Uint8Array([0]) }));
    const inked = async (width, height, devicePixelRatio) => {
      record.engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#000000', foreground: '#ffff00', muted: '#ffffff', palette: ['#00ff00'], reducedMotion: true, devicePixelRatio });
      record.engine.resize(width, height);
      return new Promise((resolve) => requestAnimationFrame(() => {
        const size = [record.gl.drawingBufferWidth, record.gl.drawingBufferHeight], result = new Uint8Array(size[0] * size[1] * 4);
        record.gl.readPixels(0, 0, ...size, record.gl.RGBA, record.gl.UNSIGNED_BYTE, result); resolve(yellowPixels(result));
      }));
    };
    const direct = await inked(WIDTH, HEIGHT, 1), small = await inked(320, 240, 1), grown = await inked(WIDTH, HEIGHT, 1), dense = await inked(WIDTH, HEIGHT, 2);
    const error = record.gl.getError();
    return { passed: direct > 10 && small > 5 && Math.abs(grown - direct) <= direct * 0.1 && dense > direct * 2 && error === record.gl.NO_ERROR,
      direct, small, grown, dense, error };
  },
  async 'graph-labels-with-glow-before-first-frame'() {
    cleanupGraph();
    const container = document.createElement('div');
    container.style.cssText = `position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px`;
    document.body.replaceChildren(container);
    const engine = createEngine(), lost = [];
    active = { engine, container };
    engine.setData(data({ labels: ['Node', 'Target'], nodeLabels: 'always', directed: new Uint8Array([0]) }), 0);
    engine.setStyle({ ...DEFAULT_LYRA_3D_STYLE, background: '#000000', foreground: '#ffff00', muted: '#ffffff', palette: ['#00ff00'], reducedMotion: true, devicePixelRatio: 1 });
    engine.setCamera(DEFAULT_ORBIT_CAMERA);
    await engine.mount(container, { hover() {}, pick() {}, camera() {}, lost: (reason) => lost.push(reason) });
    // The glow pass uploads the default-sized label canvas before the first frame resizes it.
    engine.resize(WIDTH, HEIGHT);
    await engine.setGlow(true);
    const gl = container.querySelector('canvas').getContext('webgl2');
    await nextFrame(); await nextFrame();
    const inked = await new Promise((resolve) => {
      engine.setCamera({ ...DEFAULT_ORBIT_CAMERA, target: { ...DEFAULT_ORBIT_CAMERA.target } });
      requestAnimationFrame(() => {
        const result = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, result); resolve(yellowPixels(result));
      });
    });
    const error = gl.getError();
    return { passed: inked > 10 && error === gl.NO_ERROR && lost.length === 0, inked, error, lost };
  },
  async 'graph-selection-camera-parity'() {
    const record = await mount();
    const point = record.engine.project(0);
    const before = pixelAt(await pixels(record), point);
    const after = pixelAt(await pixels(record, [0]), point);
    record.engine.setCamera({ ...DEFAULT_ORBIT_CAMERA, yaw: 0.4 });
    const focused = record.engine.focus(1, 300);
    await pixels(record);
    const center = record.engine.project(1);
    const fitted = record.engine.fit(24);
    await pixels(record);
    return { passed: before[1] > before[0] && after[0] > after[1] && record.calls.camera.length === 0 &&
      near(center.x, WIDTH / 2) && near(center.y, HEIGHT / 2) && focused.distance === 300 && fitted.distance > 0 &&
      [0, 1].every((item) => { const p = record.engine.project(item); return p && p.x >= 0 && p.x <= WIDTH && p.y >= 0 && p.y <= HEIGHT; }),
    before, after, center, cameraEvents: record.calls.camera.length };
  },
  async 'graph-context-restore-dispose'() {
    const record = await mount(data({ labels: ['Node', 'Target'], nodeLabels: 'always' }));
    const extension = record.gl.getExtension('WEBGL_lose_context');
    if (!extension) return { passed: true, skipped: 'WEBGL_lose_context unavailable' };
    extension.loseContext();
    await until(() => record.calls.lost.includes('context-lost'), 'Graph did not report context loss');
    const lostPick = record.engine.pick(320, 240);
    await wait(100);
    extension.restoreContext();
    await until(() => record.calls.restored === 1, 'Graph did not report context restoration');
    const painted = await pixels(record);
    const point = record.engine.project(0);
    const restoredPick = record.engine.pick(point.x, point.y);
    const lostCalls = record.calls.lost.length;
    record.engine.dispose(); record.engine.dispose();
    await until(() => record.gl.isContextLost(), 'Graph disposal did not release WebGL context');
    await wait(40);
    return { passed: lostPick === null && restoredPick === 0 && yellowPixels(painted) > 0 && !record.canvas.isConnected &&
      record.engine.positionOf(0) === null && record.calls.lost.length === lostCalls,
    restoredPick, labelPixels: yellowPixels(painted), contextLost: record.gl.isContextLost() };
  },
  async 'graph-real-worker-progress-replacement'() {
    const NativeWorker = globalThis.Worker;
    if (typeof NativeWorker !== 'function') return { passed: false, error: 'This case requires native module workers' };
    const workers = [];
    const terminated = new Set();
    const outputs = new Set();
    class TrackedWorker extends NativeWorker {
      constructor(...args) {
        super(...args); workers.push(this);
        this.addEventListener('message', (event) => { if (event.data?.type === 'output') outputs.add(this); });
      }
      terminate() { terminated.add(this); return super.terminate(); }
    }
    globalThis.Worker = TrackedWorker;
    try {
      const record = await mount(data({ positions: new Float32Array([-80, 0, 0, 80, 0, 0]), pinned: new Uint8Array(2), options: { maxSteps: 1000, cooling: 1, minAlpha: 0, stableSteps: 1000 } }));
      await until(() => outputs.size > 0 && Math.abs(record.engine.positionOf(0).x + 80) > 0.1, 'Native worker layout did not advance');
      record.engine.setData(data({ positions: new Float32Array([-25, 20, 0, 25, 20, 0]) }), 1);
      await pixels(record);
      await wait(100);
      const replacement = record.engine.positionOf(0);
      const pinnedWorkers = workers.length;
      record.engine.setPins({ indices: new Uint32Array([1]), positions: new Float32Array([25, 20, 0]), pinned: new Uint8Array([0]) });
      await until(() => workers.length >= 2 && outputs.size >= 2, 'Unpinning a node did not lazily start a second worker');
      record.engine.dispose();
      return { passed: pinnedWorkers === 1 && workers.length >= 2 && outputs.size >= 2 && terminated.size === workers.length && replacement.x === -25 && replacement.y === 20,
        pinnedWorkers, workers: workers.length, outputs: outputs.size, terminated: terminated.size, replacement };
    } finally { cleanupGraph(); globalThis.Worker = NativeWorker; }
  },
  async 'graph-main-thread-fallback-progress'() {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
    try {
      Object.defineProperty(globalThis, 'Worker', { configurable: true, value: undefined });
      const record = await mount(data({ positions: new Float32Array([-80, 0, 0, 80, 0, 0]), pinned: new Uint8Array(2) }));
      await until(() => Math.abs(record.engine.positionOf(0).x + 80) > 0.1, 'Fallback layout did not advance');
      return { passed: record.calls.lost.length === 0 && Number.isFinite(record.engine.positionOf(0).x), position: record.engine.positionOf(0) };
    } finally { cleanupGraph(); if (descriptor) Object.defineProperty(globalThis, 'Worker', descriptor); else delete globalThis.Worker; }
  },
};

async function preparePointer(free = false) {
  let record;
  const workerDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  try {
    if (free) Object.defineProperty(globalThis, 'Worker', { configurable: true, value: undefined });
    record = await mount(data({ pinned: new Uint8Array([free ? 0 : 1, 1]), options: { charge: 0, linkStrength: 0.03, centerStrength: 0, maxSteps: 1 } }));
  } finally {
    if (free) {
      if (workerDescriptor) Object.defineProperty(globalThis, 'Worker', workerDescriptor);
      else delete globalThis.Worker;
    }
  }
  if (free) await until(() => Math.abs(record.engine.positionOf(0).x + 80) > 0.1, 'Initial free layout step did not complete');
  await pixels(record);
  record.original = record.engine.positionOf(0);
  const start = record.engine.project(0);
  const end = { x: start.x + 40, y: start.y + 25 };
  return { setup: { start, end }, original: record.original };
}
export async function graphPointerCheckpoint(name, action) {
  const record = active;
  const point = record.engine.project(0);
  record.checkpoints.moved = { point, captured: record.canvas.hasPointerCapture(record.pointerId), position: record.engine.positionOf(0) };
  if (action === 'cancel') {
    if (!record.canvas.hasPointerCapture(record.pointerId)) throw new Error('Trusted drag did not capture its pointer');
    record.canvas.releasePointerCapture(record.pointerId);
    // Native lostpointercapture is delivered by the next pointer event; root sends mouse.up next.
  } else if (action === 'replace') {
    record.engine.setData(data({ positions: new Float32Array([-30, 15, 0, 30, 15, 0]) }), 1);
    record.checkpoints.captureAfterReplacement = record.canvas.hasPointerCapture(record.pointerId);
  } else if (action !== 'moved') throw new Error(`Unknown graph checkpoint ${name}:${action}`);
  return record.checkpoints;
}
function movedAsRequested(record, setup) {
  const moved = record.checkpoints.moved;
  return moved?.captured && near(moved.point.x, setup.setup.end.x) && near(moved.point.y, setup.setup.end.y);
}
export const graphPointerCases = {
  'graph-drag-pin': () => preparePointer(true),
  async 'graph-drag-pin:verify'(setup) {
    const record = active;
    // This case mounts a main-thread task: its queued update timer precedes this timer.
    await wait(0);
    await pixels(record);
    const position = record.engine.positionOf(0);
    const held = record.checkpoints.moved.position;
    await wait(100);
    return { passed: movedAsRequested(record, setup) && JSON.stringify(position) === JSON.stringify(held) &&
      JSON.stringify(record.engine.positionOf(0)) === JSON.stringify(held) &&
      !record.canvas.hasPointerCapture(record.pointerId) && record.calls.pick.length === 0,
    position, moved: record.checkpoints.moved };
  },
  'graph-drag-cancel': () => preparePointer(),
  async 'graph-drag-cancel:verify'(setup) {
    const record = active;
    await pixels(record);
    return { passed: movedAsRequested(record, setup) && JSON.stringify(record.engine.positionOf(0)) === JSON.stringify(record.original) &&
      !record.canvas.hasPointerCapture(record.pointerId), position: record.engine.positionOf(0), moved: record.checkpoints.moved };
  },
  'graph-drag-replace': () => preparePointer(),
  async 'graph-drag-replace:verify'(setup) {
    const record = active;
    await pixels(record);
    const position = record.engine.positionOf(0);
    return { passed: movedAsRequested(record, setup) && record.checkpoints.captureAfterReplacement === false &&
      position.x === -30 && position.y === 15 && record.calls.pick.length === 0, position };
  },
  async 'graph-orbit'() {
    await mount();
    return { setup: { start: { x: 320, y: 420 }, end: { x: 420, y: 390 } }, camera: DEFAULT_ORBIT_CAMERA };
  },
  async 'graph-orbit:verify'() {
    const record = active;
    await pixels(record);
    return { passed: record.calls.camera.length > 0 && Math.abs(record.calls.camera.at(-1).yaw) > 0.1 && record.calls.pick.length === 0,
      cameraEvents: record.calls.camera.length, camera: record.calls.camera.at(-1) };
  },
  async 'graph-pick'() {
    const record = await mount();
    return { setup: { start: record.engine.project(0), end: record.engine.project(1) } };
  },
  async 'graph-pick:verify'() {
    const record = active;
    await pixels(record);
    return { passed: record.calls.pick.some((event) => event.item === 0 && !event.double) &&
      record.calls.pick.some((event) => event.item === 1 && event.double), picks: record.calls.pick };
  },
};
