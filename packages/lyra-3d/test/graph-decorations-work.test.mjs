import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BufferGeometry, Group, InstancedMesh, Material, Mesh, Scene, Texture } from 'three';
import { createGraphDecorations, createGraphDecorationsWork, disposeGraphDecorationResources } from '../dist/graph/decorations.js';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA, projectOrbitPoint } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';

const hash = value => createHash('sha256').update(value).digest('hex');

// Recorded expectations; data only, kept out of the test source.
const { ORACLES, GEOMETRIES, LIFECYCLE, LIFECYCLE_BOUNDS } = JSON.parse(
  readFileSync(new URL('./fixtures/graph-decorations-work.json', import.meta.url), 'utf8'),
);

function owned(raw) {
  const work = createGraphDataPreparationWork(raw);
  for (let calls = 0; calls < 100000; calls++) {
    const step = work.step(4096);
    if (step.done) return step.value.data;
  }
  throw new Error('Data preparation did not finish');
}
function configuration(name) {
  const raw = {
    nodeCount: 3, source: new Uint32Array([0, 1, 2]), target: new Uint32Array([1, 2, 2]),
    positions: new Float32Array([-80, -20, 0, 80, 15, 10, 0, 70, -10]), sizes: new Float32Array([12, 0, 20]),
    directed: new Uint8Array([1, 0, 1]), particlesPerEdge: 2, particleSpeed: 0.25,
    labels: ['<b>left</b>', 'right', 'loop'], edgeLabels: ['link', 'diagonal', 'self'], nodeLabels: 'always', withEdgeLabels: true,
  };
  const style = { foreground: '#8060c0', muted: '#204060', accent: '#d08030', focus: '#20b060',
    pointSize: 8, lineWidth: 2, fontSize: 16, fontFamily: 'Example Sans, monospace', devicePixelRatio: 1.5 };
  const orbit = { ...DEFAULT_ORBIT_CAMERA, target: { ...DEFAULT_ORBIT_CAMERA.target }, yaw: 0.3, pitch: -0.2, distance: 500 };
  const state = { selected: new Set([3, 4]), dimmed: new Set([0, 4]), hover: 5, focus: 1 };
  const options = { name, raw, style, orbit, state, width: 640, height: 480, fittedDistance: 500,
    canvasWidth: 300, canvasHeight: 150, nullContext: false, legacyProjection: false };
  switch (name) {
    case 'ordinary': break;
    case 'empty':
      options.raw = { nodeCount: 0, source: new Uint32Array(), target: new Uint32Array(), positions: new Float32Array() };
      options.state = { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 };
      break;
    case 'undirected': delete raw.directed; raw.particlesPerEdge = 0; delete raw.labels; delete raw.edgeLabels; break;
    case 'emptyLabels': raw.labels = ['', '', '']; raw.edgeLabels = ['', '', '']; break;
    case 'hiddenLabels': raw.nodeLabels = 'none'; raw.withEdgeLabels = false; break;
    case 'zoomGated': raw.nodeLabels = 'zoom'; orbit.distance = 2000; break;
    case 'nullContext': options.nullContext = true; options.canvasWidth = 19; options.canvasHeight = 23; break;
    case 'reducedMotion': style.reducedMotion = true; break;
    case 'forcedColors': style.forcedColors = true; break;
    case 'zeroLineWidth': style.lineWidth = 0; break;
    case 'stationary': raw.particleSpeed = 0; break;
    case 'wideCanvas': options.width = 10000; options.height = 5000; style.devicePixelRatio = 4; break;
    case 'sameSizeCanvas': options.canvasWidth = 960; options.canvasHeight = 720; break;
    case 'legacyProjection': options.legacyProjection = true; break;
    case 'clipped':
      orbit.yaw = 0; orbit.pitch = 0;
      raw.positions = new Float32Array([10000, 0, 0, 0, 0, 500, 0, 0, 0]);
      break;
    case 'spatialCss': case 'spatialWorld': case 'spatialHidden':
      raw.sizes = new Float32Array([12, 10, 20]);
      raw.target = new Uint32Array([1, 1, 2]);
      raw.directed = new Uint8Array([1, 1, 1]);
      raw.spatialAppearance = { sizeUnits: name === 'spatialWorld' ? 'world' : 'css',
        edgeCurvatures: new Float32Array([0.35, 0, 0.4]), dangling: new Uint8Array([0, 0, 1]),
        edgeWidths: new Float32Array(name === 'spatialHidden' ? [0, 2, 3] : [2, 2, 3]),
        edgeColors: new Float32Array([0.2, 0.4, 0.6, 1, 0.3, 0.5, 0.7, name === 'spatialHidden' ? 0 : 1, 0.6, 0.4, 0.2, 1]),
        dimmedOpacity: 0.4, labelLimit: 4 };
      break;
    case 'labelCap':
      options.raw = { nodeCount: 300, source: new Uint32Array(), target: new Uint32Array(), positions: new Float32Array(900),
        labels: Array.from({ length: 300 }, (_, row) => `label-${row}`), nodeLabels: 'always' };
      options.state = { selected: new Set(), dimmed: new Set([0, 299]), hover: 298, focus: 299 };
      break;
    case 'particleCap':
      options.raw = { nodeCount: 2, source: new Uint32Array(5462), target: new Uint32Array(5462).fill(1),
        positions: new Float32Array([-80, 0, 0, 80, 0, 0]), particlesPerEdge: 3, particleSpeed: 0.25 };
      options.state = { selected: new Set([2]), dimmed: new Set([5463]), hover: -1, focus: -1 };
      break;
    default: throw new Error(`Unknown case ${name}`);
  }
  return options;
}
function recordingCanvas(options) {
  const trace = [], painted = [];
  let acquired = false, width = options.canvasWidth, height = options.canvasHeight;
  const values = {};
  function reset() { Object.assign(values, { font: '10px sans-serif', textBaseline: 'alphabetic', textAlign: 'start', fillStyle: '#000000', globalAlpha: 1 }); }
  reset();
  const context = {
    setTransform(...args) { trace.push(['setTransform', ...args]); },
    clearRect(...args) { trace.push(['clearRect', ...args]); painted.length = 0; },
    fillText(...args) {
      const item = { args, font: values.font, textBaseline: values.textBaseline, textAlign: values.textAlign,
        fillStyle: values.fillStyle, globalAlpha: values.globalAlpha };
      trace.push(['fillText', item]); painted.push(item);
    },
  };
  for (const key of ['font', 'textBaseline', 'textAlign', 'fillStyle', 'globalAlpha']) {
    Object.defineProperty(context, key, { enumerable: true, configurable: true,
      get() { return values[key]; }, set(value) { values[key] = value; trace.push([key, value]); } });
  }
  const canvas = {
    get width() { return width; }, set width(value) { width = value; trace.push(['width', value]); reset(); painted.length = 0; },
    get height() { return height; }, set height(value) { height = value; trace.push(['height', value]); reset(); painted.length = 0; },
    getContext(kind) { trace.push(['getContext', kind]); return options.nullContext ? null : context; },
  };
  return { canvas, create() { acquired = true; trace.push(['createCanvas']); return canvas; },
    snapshot() { return { acquired, width, height, contextPresent: acquired && !options.nullContext,
      contextState: acquired && !options.nullContext ? { ...values } : null, trace: structuredClone(trace), painted: structuredClone(painted) }; } };
}

// Observe constructor instances, including unattached count-zero meshes, without changing the
// normal own count property or any native row/geometry calculations. Each run is synchronous.
function observeInstances(run) {
  const previous = Object.getOwnPropertyDescriptor(InstancedMesh.prototype, 'count');
  assert.equal(previous, undefined, 'Pinned Three must assign count as an ordinary instance property');
  const instances = [];
  Object.defineProperty(InstancedMesh.prototype, 'count', { configurable: true,
    set(value) {
      Object.defineProperty(this, 'count', { value, writable: true, enumerable: true, configurable: true });
      instances.push(this);
    } });
  try { return run(instances); }
  finally { delete InstancedMesh.prototype.count; if (previous) Object.defineProperty(InstancedMesh.prototype, 'count', previous); }
}
function bytes(view) {
  const value = Buffer.from(view.buffer, view.byteOffset, view.byteLength);
  return value.byteLength <= 4096 ? { hex: value.toString('hex') }
    : { sha256: hash(value), first64: value.subarray(0, 64).toString('hex'), last64: value.subarray(-64).toString('hex') };
}
function sphere(value) { return value === null ? null : { center: value.center.toArray(), radius: value.radius }; }
function attribute(value, buffers) {
  if (!value) return null;
  return { arrayType: value.array.constructor.name, buffer: buffers.indexOf(value.array.buffer), byteOffset: value.array.byteOffset,
    byteLength: value.array.byteLength, itemSize: value.itemSize, count: value.count, normalized: value.normalized,
    usage: value.usage, version: value.version, updateRanges: value.updateRanges.map(range => ({ ...range })), ...bytes(value.array) };
}
function material(value) {
  return { type: value.type, transparent: value.transparent, depthWrite: value.depthWrite, depthTest: value.depthTest,
    toneMapped: value.toneMapped, fog: value.fog, blending: value.blending, side: value.side, visible: value.visible,
    version: value.version, vertexColors: value.vertexColors, color: value.color?.toArray() ?? null };
}
function snapshot(fixture) {
  const { batch, instances, view, canvas } = fixture;
  const overlay = view.scene.children[0];
  const meshes = [...instances, ...(overlay ? [overlay] : [])];
  const buffers = [...batch.allocationBuffers()];
  const geometries = [...new Set(meshes.map(mesh => mesh.geometry))];
  const names = new Map(meshes.map((mesh, index) => [mesh, ['arrows', 'arrowPick', 'particles', 'labels'][index]]));
  const rootNames = group => group.children.map(mesh => names.get(mesh));
  const gpuAttributes = new Set();
  for (const mesh of [...view.world.children, ...view.pickWorld.children, ...view.scene.children]) {
    for (const value of Object.values(mesh.geometry.attributes)) gpuAttributes.add(value);
    if (mesh.geometry.index) gpuAttributes.add(mesh.geometry.index);
    if (mesh.isInstancedMesh) { gpuAttributes.add(mesh.instanceMatrix); if (mesh.instanceColor) gpuAttributes.add(mesh.instanceColor); }
  }
  return {
    roots: { world: rootNames(view.world), pick: rootNames(view.pickWorld), overlay: rootNames(view.scene) },
    geometries: geometries.map(value => ({ type: value.type, boundingSphere: sphere(value.boundingSphere),
      attributes: Object.fromEntries(Object.entries(value.attributes).map(([key, item]) => [key, attribute(item, buffers)])), index: attribute(value.index, buffers) })),
    meshes: meshes.map(mesh => ({ name: names.get(mesh), type: mesh.type, geometry: geometries.indexOf(mesh.geometry),
      count: mesh.isInstancedMesh ? mesh.count : null, material: material(mesh.material),
      frustumCulled: mesh.frustumCulled, renderOrder: mesh.renderOrder, visible: mesh.visible,
      boundingSphere: mesh.isInstancedMesh ? sphere(mesh.boundingSphere) : undefined,
      instanceMatrix: mesh.isInstancedMesh ? attribute(mesh.instanceMatrix, buffers) : undefined,
      instanceColor: mesh.isInstancedMesh ? attribute(mesh.instanceColor, buffers) : undefined,
      sampledMatrices: mesh.isInstancedMesh && mesh.count > 64 ? [...new Set([0, 1, 2, mesh.count - 3, mesh.count - 2, mesh.count - 1])].map(row => ({ row, values: Array.from(mesh.instanceMatrix.array.subarray(row * 16, row * 16 + 16)) })) : undefined,
    })),
    texture: overlay ? { version: overlay.material.uniforms.labels.value.version, colorSpace: overlay.material.uniforms.labels.value.colorSpace,
      generateMipmaps: overlay.material.uniforms.labels.value.generateMipmaps, flipY: overlay.material.uniforms.labels.value.flipY,
      imageIsCanvas: overlay.material.uniforms.labels.value.image === canvas.canvas } : null,
    canvas: canvas.snapshot(),
    allocations: { bufferCount: buffers.length, bufferBytes: buffers.map(value => value.byteLength),
      cpuBytes: buffers.reduce((sum, value) => sum + value.byteLength, 0),
      attachedGpuAttributeBytes: [...gpuAttributes].reduce((sum, value) => sum + value.array.byteLength, 0) },
  };
}
function withFixture(options, use) {
  return observeInstances(instances => {
    const data = owned(options.raw), canvas = recordingCanvas(options);
    const view = { world: new Group(), pickWorld: new Group(), scene: new Scene(), width: options.width, height: options.height,
      orbit: options.orbit, style: resolveLyra3dStyle(options.style),
      project(point) {
        return options.legacyProjection ? { x: this.width / 4 + point.x / 2, y: this.height / 4 + point.y / 2, depth: 200, scale: 2 }
          : projectOrbitPoint(point, this.orbit, this);
      } };
    const frame = { positionOf(row) { return Number.isInteger(row) && row >= 0 && row < data.nodeCount
      ? { x: data.positions[row * 3], y: data.positions[row * 3 + 1], z: data.positions[row * 3 + 2] } : null; },
      state: options.state, fittedDistance: options.fittedDistance, revision: 7, time: 0 };
    const batch = createGraphDecorations(view, data, canvas.create);
    assert.equal(instances.length, 3, 'Observer must capture all three legacy instance owners');
    for (const mesh of instances) assert.deepEqual(Object.getOwnPropertyDescriptor(mesh, 'count'),
      { value: mesh.count, writable: true, enumerable: true, configurable: true });
    const fixture = { options, data, canvas, view, frame, batch, instances };
    const retired = [];
    const overlay = view.scene.children[0];
    const geometries = [...new Set([...instances, ...(overlay ? [overlay] : [])].map(mesh => mesh.geometry))];
    for (const [index, mesh] of instances.entries()) {
      mesh.addEventListener('dispose', () => retired.push(`instance${index}`));
      mesh.material.addEventListener('dispose', () => retired.push(`material${index}`));
    }
    geometries.forEach((geometry, index) => geometry.addEventListener('dispose', () => retired.push(`geometry${index}`)));
    if (overlay) {
      overlay.material.addEventListener('dispose', () => retired.push('labelMaterial'));
      overlay.material.uniforms.labels.value.addEventListener('dispose', () => retired.push('labelTexture'));
    }
    let result;
    try { result = use(fixture); }
    finally { batch.dispose(); }
    return { ...result, retirement: { events: retired, world: view.world.children.length, pick: view.pickWorld.children.length,
      overlay: view.scene.children.length, canvas: { width: canvas.canvas.width, height: canvas.canvas.height } } };
  });
}

function normalizedAttribute(value) {
  if (!value) return null;
  const { buffer, hex, first64, last64, ...rest } = value;
  return { ...rest, sha256: hex === undefined ? rest.sha256 : hash(Buffer.from(hex, 'hex')) };
}
function normalizedSnapshot(fixture) {
  const value = snapshot(fixture);
  for (const geometry of value.geometries) {
    assert.deepEqual({ attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, attr]) => [key, normalizedAttribute(attr)])),
      index: normalizedAttribute(geometry.index) }, GEOMETRIES[geometry.type]);
  }
  return { roots: value.roots, geometryTypes: value.geometries.map(geometry => geometry.type),
    meshes: value.meshes.map(({ boundingSphere, ...mesh }) => Object.fromEntries(Object.entries(mesh).filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, key === 'instanceMatrix' || key === 'instanceColor' ? normalizedAttribute(item) : item]))),
    texture: value.texture, canvas: value.canvas,
    allocations: { ...value.allocations, bufferBytes: [...value.allocations.bufferBytes].sort((a, b) => a - b) } };
}
function patched(value, patches) {
  const result = structuredClone(value);
  for (const [path, replacement] of patches) {
    let owner = result;
    for (const key of path.slice(0, -1)) owner = owner[key];
    owner[path.at(-1)] = replacement;
  }
  return result;
}
function preparedFixture(options = configuration('ordinary'), guard) {
  const data = owned(options.raw), canvas = recordingCanvas(options);
  const view = { width: options.width, height: options.height, orbit: options.orbit, style: resolveLyra3dStyle(options.style) };
  const presentation = { ...view, state: options.state, fittedDistance: options.fittedDistance, revision: 7 };
  const frame = { positionOf(row) { return row >= 0 && row < data.nodeCount
    ? { x: data.positions[row * 3], y: data.positions[row * 3 + 1], z: data.positions[row * 3 + 2] } : null; },
    state: presentation.state, fittedDistance: presentation.fittedDistance, revision: 7, time: 0 };
  return { data, canvas, view, presentation, frame, work: createGraphDecorationsWork(data, presentation, canvas.create, guard) };
}
function finish(work, budget = 4096) {
  for (let calls = 0; calls < 100000; calls++) {
    const step = work.step(budget);
    assert.ok(step.operations >= 0 && step.operations <= budget);
    if (step.done) { assert.ok(step.value); return step.value; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('Decoration preparation did not finish');
}
function install(fixture, value) {
  const { resources, batch } = value;
  for (const mesh of [resources.arrows, resources.arrowPick, resources.particles, resources.labelMesh].filter(Boolean)) assert.equal(mesh.parent, null);
  Object.assign(fixture, { batch, instances: [resources.arrows, resources.arrowPick, resources.particles], resources });
  Object.assign(fixture.view, { world: new Group(), pickWorld: new Group(), scene: new Scene() });
  if (resources.arrows.count) { fixture.view.world.add(resources.arrows); fixture.view.pickWorld.add(resources.arrowPick); }
  if (resources.particles.count) fixture.view.world.add(resources.particles);
  if (resources.labelMesh) fixture.view.scene.add(resources.labelMesh);
}
function withMethod(prototype, key, replace, action) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, key), original = prototype[key];
  Object.defineProperty(prototype, key, { configurable: true, writable: true, value: replace(original) });
  try { return action(); }
  finally { if (descriptor) Object.defineProperty(prototype, key, descriptor); else delete prototype[key]; }
}
function disposalLog(action, failure) {
  const released = new Map();
  const wrap = original => function (...args) {
    released.set(this, (released.get(this) ?? 0) + 1);
    original.apply(this, args);
    if (failure) throw failure;
  };
  return withMethod(BufferGeometry.prototype, 'dispose', wrap, () => withMethod(Material.prototype, 'dispose', wrap,
    () => withMethod(InstancedMesh.prototype, 'dispose', wrap, () => withMethod(Texture.prototype, 'dispose', wrap, () => action(released)))));
}
function acquiredOwners(action) {
  const owners = new Set(), descriptor = Object.getOwnPropertyDescriptor(Texture.prototype, 'needsUpdate');
  Object.defineProperty(Texture.prototype, 'needsUpdate', { ...descriptor, set(value) { owners.add(this); descriptor.set.call(this, value); } });
  const observe = original => function (...args) { owners.add(this); return original.apply(this, args); };
  try {
    return observeInstances(instances => withMethod(BufferGeometry.prototype, 'setAttribute', observe,
      () => withMethod(Material.prototype, 'setValues', observe, () => action(() => new Set([...owners, ...instances])))));
  } finally { Object.defineProperty(Texture.prototype, 'needsUpdate', descriptor); }
}
const invalidState = error => error?.name === 'InvalidStateError';
const aborted = error => error?.name === 'AbortError' || error?.name === 'InvalidStateError';

for (const name of Object.keys(ORACLES)) {
  test(`legacy decoration factory and first update retain the frozen ${name} output`, () => {
    const expected = ORACLES[name];
    withFixture(configuration(name), fixture => {
      assert.deepEqual(normalizedSnapshot(fixture), expected.before);
      for (const mesh of fixture.instances) { assert.equal(mesh.boundingSphere, null); assert.equal(mesh.geometry.boundingSphere, null); }
      return {};
    });
    const result = withFixture(configuration(name), fixture => {
      assert.equal(fixture.batch.update(fixture.frame), expected.animating);
      assert.deepEqual(normalizedSnapshot(fixture), expected.initial);
      for (const mesh of fixture.instances) { assert.equal(mesh.boundingSphere, null); assert.equal(mesh.geometry.boundingSphere, null); }
      assert.equal(fixture.batch.update(fixture.frame), expected.unchangedAnimating);
      assert.deepEqual(normalizedSnapshot(fixture), patched(expected.initial, expected.unchangedPatches));
      return {};
    });
    assert.deepEqual(result.retirement, expected.retirement);
  });
  if (name === 'legacyProjection') continue;
  test(`prepared decorations match frozen ${name} output at budgets 1, 7 and 4096`, () => {
    for (const budget of [1, 7, 4096]) {
      const fixture = preparedFixture(configuration(name)), value = finish(fixture.work, budget);
      try {
        install(fixture, value);
        assert.deepEqual(normalizedSnapshot(fixture), ORACLES[name].initial);
        assert.deepEqual(fixture.instances.map(mesh => sphere(mesh.boundingSphere)), ORACLES[name].bounds);
        assert.deepEqual([...new Set(fixture.instances.map(mesh => mesh.geometry))].map(geometry => sphere(geometry.boundingSphere)), ORACLES[name].geometryBounds);
        fixture.work.dispose(); assert.equal(value.resources.disposed, false);
        assert.throws(() => fixture.work.step(1), invalidState);
        assert.equal(value.batch.update(fixture.view, fixture.frame), ORACLES[name].unchangedAnimating);
        assert.deepEqual(normalizedSnapshot(fixture), patched(ORACLES[name].initial, ORACLES[name].unchangedPatches));
      } finally { value.batch.dispose(); fixture.work.dispose(); }
    }
  });
}

test('visual and pick bounds follow their own first submission after pre-render camera and position changes', () => {
  const options = configuration('ordinary'); options.raw.particlesPerEdge = 0; delete options.raw.labels; delete options.raw.edgeLabels;
  const fixture = preparedFixture(options), value = finish(fixture.work, 1); install(fixture, value);
  const { arrows, arrowPick } = value.resources;
  try {
    fixture.data.positions[0] = -130; fixture.view.orbit = { ...fixture.view.orbit, yaw: 0.7 }; fixture.frame.revision++;
    value.batch.update(fixture.view, fixture.frame);
    assert.deepEqual(sphere(arrows.boundingSphere), LIFECYCLE_BOUNDS.visualPick.visualFirst[0]);
    assert.deepEqual(sphere(arrowPick.boundingSphere), LIFECYCLE_BOUNDS.visualPick.visualFirst[0]);
    assert.notEqual(arrows.boundingSphere, arrowPick.boundingSphere);
    arrows.onBeforeRender();
    assert.equal(value.resources.arrowSubmitted, true); assert.equal(value.resources.arrowPickSubmitted, false);
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.visualPick.visualFirst);
    fixture.data.positions[3] = 160; fixture.view.orbit = { ...fixture.view.orbit, pitch: 0.4 }; fixture.frame.revision++;
    value.batch.update(fixture.view, fixture.frame);
    assert.deepEqual(sphere(arrows.boundingSphere), LIFECYCLE_BOUNDS.visualPick.pickFirst[0]);
    assert.deepEqual(sphere(arrowPick.boundingSphere), LIFECYCLE_BOUNDS.visualPick.pickFirst[1]);
    arrowPick.onBeforeRender();
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.visualPick.pickFirst);
    fixture.data.positions[6] = 95; fixture.view.orbit = { ...fixture.view.orbit, distance: 650 }; fixture.frame.revision++;
    value.batch.update(fixture.view, fixture.frame);
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.visualPick.bothSubmitted);
    assert.deepEqual([arrows, arrowPick].map(mesh => sphere(mesh.boundingSphere)), LIFECYCLE_BOUNDS.visualPick.bothSubmitted.slice(0, 2));
  } finally { value.batch.dispose(); fixture.work.dispose(); }
});

test('initially disabled particles replace identity bounds before their first enabled submission', () => {
  const options = configuration('reducedMotion'); delete options.raw.directed; delete options.raw.labels; delete options.raw.edgeLabels;
  const fixture = preparedFixture(options), value = finish(fixture.work, 7); install(fixture, value);
  try {
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.particleEnable.disabled);
    fixture.view.style = resolveLyra3dStyle({ ...options.style, reducedMotion: false }); fixture.data.positions[0] = -140; fixture.frame.revision++;
    assert.equal(value.batch.update(fixture.view, fixture.frame), LIFECYCLE.particleEnable.enabledAnimating);
    assert.deepEqual(sphere(value.resources.particles.boundingSphere), LIFECYCLE_BOUNDS.particleEnable.firstEnabled[2]);
    value.resources.particles.onBeforeRender(); assert.equal(value.resources.particleSubmitted, true);
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.particleEnable.firstEnabled);
    fixture.data.positions[3] = 170; fixture.frame.revision++; fixture.frame.time = 100;
    value.batch.update(fixture.view, fixture.frame);
    assert.deepEqual(normalizedSnapshot(fixture), LIFECYCLE.particleEnable.alreadySubmitted);
    assert.deepEqual(sphere(value.resources.particles.boundingSphere), LIFECYCLE_BOUNDS.particleEnable.alreadySubmitted[2]);
  } finally { value.batch.dispose(); fixture.work.dispose(); }
});

test('construction is inert and budgets, transfer and closed work follow the step contract', () => {
  let reads = 0, guards = 0;
  const watch = new Proxy({}, { get() { reads++; assert.fail('construction must not read input'); } });
  const work = createGraphDecorationsWork(watch, watch, () => assert.fail('construction must not acquire canvas'), () => { guards++; return true; });
  assert.equal(reads, 0); assert.equal(guards, 0); work.dispose(); work.dispose(); assert.throws(() => work.step(1), invalidState);
  const fixture = preparedFixture();
  try {
    for (const budget of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => fixture.work.step(budget), { name: 'RangeError' });
    const value = finish(fixture.work, 1); value.batch.dispose(); assert.throws(() => fixture.work.step(0), invalidState);
  } finally { fixture.work.dispose(); }
});

test('late nonempty labels charge every presence and rejected consideration row', () => {
  const options = configuration('empty');
  options.raw = { nodeCount: 2049, source: new Uint32Array(), target: new Uint32Array(), positions: new Float32Array(6147),
    labels: [...Array(2048).fill(''), 'last'], nodeLabels: 'always' };
  const fixture = preparedFixture(options); let presence = 0, consideration = 0, painted = 0, value;
  try {
    for (let calls = 0; calls < 10000; calls++) {
      const step = fixture.work.step(1); assert.equal(step.operations, 1);
      presence += step.visitedLabelPresenceRows; consideration += step.consideredLabels; painted += step.paintedLabels;
      if (step.done) { value = step.value; break; }
    }
    assert.ok(value); assert.equal(presence, 2049); assert.equal(consideration, 2050); assert.equal(painted, 1);
    assert.deepEqual(fixture.canvas.snapshot().painted.map(value => value.args[0]), ['last']);
  } finally { value?.batch.dispose(); fixture.work.dispose(); }
});

test('a missing factory fails only for nonempty label text and never accesses a global document', () => {
  for (const name of ['empty', 'emptyLabels', 'ordinary']) {
    const fixture = preparedFixture(configuration(name)); fixture.work.dispose();
    const work = createGraphDecorationsWork(fixture.data, fixture.presentation, undefined);
    try {
      if (name === 'ordinary') { assert.throws(() => finish(work)); assert.throws(() => work.step(1), invalidState); }
      else finish(work).batch.dispose();
    } finally { work.dispose(); }
  }
});

test('every partial cursor position retires acquired owners once on cancellation', () => {
  const control = preparedFixture(); let steps = 0, value;
  try { while (!value) { const step = control.work.step(1); steps++; if (step.done) value = step.value; } }
  finally { value?.batch.dispose(); control.work.dispose(); }
  for (let stop = 0; stop < steps; stop++) {
    const fixture = preparedFixture();
    acquiredOwners(acquired => disposalLog(released => {
      for (let index = 0; index < stop; index++) assert.equal(fixture.work.step(1).done, false);
      const expected = acquired();
      fixture.work.dispose(); const count = released.size; fixture.work.dispose(); assert.equal(released.size, count);
      assert.equal(released.size, expected.size);
      for (const owner of expected) assert.equal(released.get(owner), 1);
      for (const visits of released.values()) assert.equal(visits, 1);
      const canvas = fixture.canvas.snapshot(); if (canvas.acquired) { assert.equal(canvas.width, 1); assert.equal(canvas.height, 1); }
      assert.throws(() => fixture.work.step(1), invalidState);
    }));
  }
});

test('stale guards and reentrant guard calls cannot publish or reopen partial work', () => {
  for (const mode of ['stale', 'dispose', 'throw', 'reenter']) {
    const failure = new Error('guard failed'); let work, calls = 0;
    const fixture = preparedFixture(configuration('ordinary'), () => {
      calls++;
      if (mode === 'reenter') { assert.throws(() => work.step(0), invalidState); return true; }
      if (calls !== 5) return true;
      if (mode === 'dispose') { work.dispose(); return true; }
      if (mode === 'throw') throw failure;
      return false;
    });
    work = fixture.work;
    try {
      if (mode === 'reenter') finish(work).batch.dispose();
      else { assert.throws(() => finish(work), mode === 'throw' ? error => error === failure : aborted); assert.throws(() => work.step(1), invalidState); }
    } finally { work.dispose(); }
  }
});

// Canvas operations count acquisition/context, dimension setters, context property setters and
// native methods. Label-row consideration is reported separately, including rejected rows.
for (const boundary of ['createCanvas', 'getContext', 'width', 'height', 'setTransform', 'clearRect', 'font', 'textBaseline', 'textAlign', 'fillStyle', 'globalAlpha', 'fillText', 'globalAlphaReset']) {
  test(`canvas ${boundary} fences cancellation, staleness, failure and nested steps`, () => {
    for (const mode of ['dispose', 'stale', 'throw', 'reenter']) {
      const failure = new Error('canvas failed'); let current = true, work, fired = false, subsequent = 0, boundaryTrace = 0;
      const options = configuration(boundary === 'globalAlphaReset' ? 'hiddenLabels' : 'ordinary'), fixture = preparedFixture(options); fixture.work.dispose();
      const canvas = fixture.canvas.canvas, context = canvas.getContext('2d');
      function invoke() {
        if (fired) { subsequent++; return; }
        fired = true;
        boundaryTrace = fixture.canvas.snapshot().trace.length;
        if (mode === 'dispose') work.dispose();
        else if (mode === 'stale') current = false;
        else if (mode === 'throw') throw failure;
        else assert.throws(() => work.step(1), invalidState);
      }
      const descriptors = [];
      function wrap(owner, key) {
        const descriptor = Object.getOwnPropertyDescriptor(owner, key); descriptors.push([owner, key, descriptor]);
        if (descriptor.set) Object.defineProperty(owner, key, { ...descriptor, set(value) { descriptor.set.call(this, value); if (value !== 1 || key !== 'width' && key !== 'height') invoke(); } });
        else Object.defineProperty(owner, key, { ...descriptor, value(...args) { const result = descriptor.value.apply(this, args); invoke(); return result; } });
      }
      let create = fixture.canvas.create;
      if (boundary === 'createCanvas') create = () => { const result = fixture.canvas.create(); invoke(); return result; };
      else wrap(['getContext', 'width', 'height'].includes(boundary) ? canvas : context, boundary === 'globalAlphaReset' ? 'globalAlpha' : boundary);
      work = createGraphDecorationsWork(fixture.data, fixture.presentation, create, () => current);
      try {
        if (mode === 'reenter') { const value = finish(work, 1); assert.equal(fired, true); value.batch.dispose(); }
        else {
          assert.throws(() => finish(work, 1), mode === 'throw' ? error => error === failure : aborted);
          assert.equal(fired, true); assert.equal(subsequent, 0); assert.throws(() => work.step(1), invalidState);
          for (const operation of fixture.canvas.snapshot().trace.slice(boundaryTrace)) {
            assert.ok((operation[0] === 'width' || operation[0] === 'height') && operation[1] === 1, 'only canvas retirement may follow a canceled boundary');
          }
          if (boundary !== 'createCanvas' || mode !== 'throw') { assert.equal(canvas.width, 1); assert.equal(canvas.height, 1); }
        }
      } finally {
        for (const [owner, key, descriptor] of descriptors) Object.defineProperty(owner, key, descriptor);
        work.dispose();
      }
    }
  });
}

test('native construction is count-zero and preparation cannot lazily initialize rows or scan object bounds', () => {
  for (const name of ['ordinary', 'particleCap']) {
  const fixture = preparedFixture(configuration(name));
  observeInstances(instances => withMethod(InstancedMesh.prototype, 'setColorAt', original => function (...args) {
    assert.ok(this.instanceColor, 'color backing must exist before any row write'); return original.apply(this, args);
  }, () => withMethod(InstancedMesh.prototype, 'computeBoundingSphere', () => function () { assert.fail('object bounds must use the cursor'); }, () => {
    const counts = [];
    withMethod(InstancedMesh.prototype, 'setMatrixAt', original => function (...args) {
      if (!instances.includes(this)) assert.fail('unexpected instance');
      return original.apply(this, args);
    }, () => {
      let value;
      for (let calls = 0; calls < 100000; calls++) {
        const before = instances.length, step = fixture.work.step(1);
        for (const mesh of instances.slice(before)) counts.push(mesh.count);
        if (step.done) { value = step.value; break; }
      }
      assert.ok(value); assert.deepEqual(counts, [0, 0, 0]);
      try { for (const mesh of instances) mesh.onBeforeRender(); } finally { value.batch.dispose(); }
    });
  })));
  fixture.work.dispose();
  }
});

test('native resource retirement attempts all owners despite failures and quiesce closes semantic updates', () => {
  const fixture = preparedFixture(), value = finish(fixture.work); install(fixture, value);
  const { resources, batch } = value;
  const retained = [resources.arrows, resources.arrowPick, resources.particles, resources.arrows.geometry, resources.particles.geometry,
    resources.arrows.material, resources.arrowPick.material, resources.particles.material, resources.labelMesh.geometry, resources.labelMesh.material, resources.labelTexture];
  const failure = new Error('retirement failed');
  batch.quiesce(); const before = normalizedSnapshot(fixture);
  fixture.frame.revision++; assert.equal(batch.update(fixture.view, fixture.frame), false); assert.deepEqual(normalizedSnapshot(fixture), before);
  disposalLog(released => {
    assert.throws(() => disposeGraphDecorationResources(resources), error => error === failure);
    assert.equal(resources.disposed, true);
    for (const owner of retained) assert.equal(released.get(owner), 1);
    assert.equal(fixture.canvas.canvas.width, 1); assert.equal(fixture.canvas.canvas.height, 1);
    assert.equal(fixture.view.world.children.length + fixture.view.pickWorld.children.length + fixture.view.scene.children.length, 0);
    disposeGraphDecorationResources(resources); batch.dispose(); fixture.work.dispose();
    for (const owner of retained) assert.equal(released.get(owner), 1);
  }, failure);
});

test('staleness at every guard retires all acquired native owners, including the transfer fence', () => {
  let total = 0;
  const control = preparedFixture(configuration('ordinary'), () => { total++; return true; });
  try { finish(control.work, 1).batch.dispose(); } finally { control.work.dispose(); }
  assert.ok(total > 20);
  for (let stop = 1; stop <= total; stop++) {
    let calls = 0;
    const fixture = preparedFixture(configuration('ordinary'), () => ++calls !== stop);
    acquiredOwners(acquired => disposalLog(released => {
      assert.throws(() => finish(fixture.work, 1), { name: 'AbortError' });
      assert.equal(calls, stop);
      const expected = acquired(); assert.equal(released.size, expected.size);
      for (const owner of expected) assert.equal(released.get(owner), 1);
      const canvas = fixture.canvas.snapshot(); if (canvas.acquired) { assert.equal(canvas.width, 1); assert.equal(canvas.height, 1); }
      fixture.work.dispose(); assert.throws(() => fixture.work.step(1), invalidState);
      for (const visits of released.values()) assert.equal(visits, 1);
    }));
  }
});

for (const [kind, prototype, key] of [['geometry', BufferGeometry.prototype, 'setAttribute'], ['material', Material.prototype, 'setValues'],
  ['mesh', Mesh.prototype, 'updateMorphTargets'], ['instanced mesh', InstancedMesh.prototype, 'updateMorphTargets'], ['bounds', BufferGeometry.prototype, 'computeBoundingSphere']]) {
  test(`${kind} native calls fence disposal, replacement and nested steps`, () => {
    let total = 0;
    const control = preparedFixture();
    withMethod(prototype, key, original => function (...args) { total++; return original.apply(this, args); }, () => {
      try { finish(control.work, 1).batch.dispose(); } finally { control.work.dispose(); }
    });
    assert.ok(total > 0);
    for (let stop = 1; stop <= total; stop++) for (const mode of ['dispose', 'stale', 'reenter']) {
      let calls = 0, current = true;
      const fixture = preparedFixture(configuration('ordinary'), () => current);
      acquiredOwners(acquired => disposalLog(released => withMethod(prototype, key, original => function (...args) {
        const result = original.apply(this, args);
        if (++calls === stop) {
          if (mode === 'dispose') fixture.work.dispose();
          else if (mode === 'stale') current = false;
          else assert.throws(() => fixture.work.step(1), invalidState);
        }
        return result;
      }, () => {
        try {
          if (mode === 'reenter') finish(fixture.work, 1).batch.dispose();
          else assert.throws(() => finish(fixture.work, 1), mode === 'stale' ? { name: 'AbortError' } : aborted);
          const expected = acquired(); assert.equal(released.size, expected.size);
          for (const owner of expected) assert.equal(released.get(owner), 1);
        } finally { fixture.work.dispose(); }
      })));
    }
  });
}

test('an original canvas error survives throwing native cleanup', () => {
  const fixture = preparedFixture(), context = fixture.canvas.canvas.getContext('2d');
  const failure = new Error('draw failed'), cleanup = new Error('cleanup failed');
  withMethod(context, 'fillText', () => function () { throw failure; }, () => disposalLog(released => {
    assert.throws(() => finish(fixture.work, 1), error => error === failure);
    assert.ok(released.size >= 11); for (const visits of released.values()) assert.equal(visits, 1);
    assert.equal(fixture.canvas.canvas.width, 1); assert.equal(fixture.canvas.canvas.height, 1);
    assert.throws(() => fixture.work.step(1), invalidState); fixture.work.dispose();
  }, cleanup));
});

test('retirement attempts remaining owners and both canvas dimensions after parent and resize failures', () => {
  for (const mode of ['parent', 'canvas']) {
    const fixture = preparedFixture(), value = finish(fixture.work); install(fixture, value);
    const failure = new Error('retirement failed'), dimensions = [], descriptors = [];
    if (mode === 'canvas') for (const key of ['width', 'height']) {
      const descriptor = Object.getOwnPropertyDescriptor(fixture.canvas.canvas, key); descriptors.push([key, descriptor]);
      Object.defineProperty(fixture.canvas.canvas, key, { ...descriptor, set(value) { dimensions.push(key); descriptor.set.call(this, value); throw failure; } });
    }
    try {
      const run = () => disposalLog(released => {
        assert.throws(() => disposeGraphDecorationResources(value.resources), error => error === failure);
        assert.equal(released.size, 11); for (const visits of released.values()) assert.equal(visits, 1);
        assert.equal(value.resources.disposed, true);
        if (mode === 'canvas') assert.deepEqual(dimensions, ['width', 'height']);
      });
      if (mode === 'parent') withMethod(Mesh.prototype, 'removeFromParent', original => function () { original.call(this); throw failure; }, run);
      else run();
    } finally {
      for (const [key, descriptor] of descriptors) Object.defineProperty(fixture.canvas.canvas, key, descriptor);
      value.batch.dispose(); fixture.work.dispose();
    }
  }
});
