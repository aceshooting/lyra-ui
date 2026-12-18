import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import {
  createGraphPresentationSnapshotWork,
  readGraphPresentationCandidate,
  prepareGraphPresentationRetirement,
} from '../dist/graph/presentation-work.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';
import { createGraphDataPreparationWork } from '../dist/graph/data-preparation.js';
import { DEFAULT_ORBIT_CAMERA } from '../dist/core/orbit.js';

// Recorded expectations; data only, kept out of the test source.
export const { STYLE_ORACLES, PRESENTATION_NATIVE, PRESENTATION_ORACLES } = JSON.parse(
  readFileSync(new URL('./fixtures/graph-presentation-work.json', import.meta.url), 'utf8'),
);
export const emptyState = () => ({ selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 });

export const invalidState = error => error?.name === 'InvalidStateError';
export const aborted = error => error?.name === 'AbortError' || error?.name === 'InvalidStateError';
export function withProperty(object, key, descriptor, action) {
  const previous = Object.getOwnPropertyDescriptor(object, key);
  Object.defineProperty(object, key, descriptor);
  try { return action(); }
  finally { if (previous) Object.defineProperty(object, key, previous); else delete object[key]; }
}

export const number = fc.oneof(fc.integer({ min: -100, max: 500 }), fc.constantFrom(-0, NaN, Infinity, -Infinity));
export function uniqueNumbers(values) {
  const result = [];
  for (const value of values) if (!result.some(previous => previous === value || Number.isNaN(previous) && Number.isNaN(value))) result.push(value === 0 ? 0 : value);
  return result;
}

export function presentationTriangle(color, shifted = false) {
  return { positions: new Float32Array(shifted ? [-0.25, -0.5, 0.25, 0.75, -0.5, 0.25, 0.25, 0.5, 0.25]
    : [-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0]), normals: new Float32Array([0, 0, 1]), ...(color ? { color } : {}) };
}
function presentationConfiguration(name) {
  const opaque = name === 'spatialOpaqueCss' || name === 'customOpaqueWorld';
  const spatial = name.startsWith('spatial') || name.startsWith('custom');
  const custom = name.startsWith('custom'), world = name === 'spatialWorldCurved' || name === 'customOpaqueWorld';
  let raw = {
    nodeCount: 3, positions: new Float32Array([-0, 2, -3, 80, -5, 6, 7, 8, -9]),
    pinned: new Uint8Array([1, 0, 1]),
    source: new Uint32Array([0, 1, 2]), target: new Uint32Array(spatial ? [0, 2, 2] : [1, 2, 2]),
    sizes: new Float32Array([12, 0, 16]), categories: new Uint16Array([0, 1, 2]), directed: new Uint8Array([1, 0, 1]),
    particlesPerEdge: 2, particleSpeed: 0.25, labels: ['<b>left</b>', 'right', 'loop'], edgeLabels: ['link', 'diagonal', 'self'],
    nodeLabels: 'always', withEdgeLabels: true,
    ...(spatial ? { spatialAppearance: { sizeUnits: world ? 'world' : 'css', dimmedOpacity: opaque ? 1 : 0.4,
      nodeShapes: new Uint8Array([0, 1, 2]), expandable: new Uint8Array([1, 0, 0]), dangling: new Uint8Array([0, 0, 1]),
      edgeCurvatures: new Float32Array([0.9, 0.3, 0.7]), edgeWidths: new Float32Array([2, 1.5, 3]),
      edgeColors: new Float32Array([0.2, 0.4, 0.6, opaque ? 1 : 0.8, 0.3, 0.7, 0.9, 1, 0.1, 0.3, 0.5, 0]),
      edgeDashes: [[3, 1, 0], [4, 4], [99]],
      ...(custom ? { nodeMeshes: [presentationTriangle([0.2, 0.4, 0.6, opaque ? 1 : 0.5]), null, presentationTriangle([0.7, 0.3, 0.1, 0], true)] } : {}),
    } } : {}),
  };
  if (name === 'ordinaryEmpty' || name === 'spatialEmpty') raw = { nodeCount: 0, source: new Uint32Array(), target: new Uint32Array(),
    positions: new Float32Array(), ...(spatial ? { spatialAppearance: {} } : {}) };
  if (name === 'ordinaryNoDecor') {
    delete raw.labels; delete raw.edgeLabels; delete raw.directed;
    raw.nodeLabels = 'none'; raw.withEdgeLabels = false; raw.particlesPerEdge = 0;
  }
  return { name, raw, width: 640, height: 480, fittedDistance: 500, revision: 7,
    nullContext: name === 'ordinaryNullContext', canvasWidth: name === 'ordinaryNullContext' ? 19 : 300,
    canvasHeight: name === 'ordinaryNullContext' ? 23 : 150,
    rawStyle: { foreground: '#8080ff', accent: opaque ? '#ff8000' : 'rgba(255, 128, 0, 0.5)',
      palette: opaque ? ['#8040c0', '#204060', '#ffffff'] : ['rgba(128, 64, 192, 0.8)', '#204060', '#ffffff'],
      muted: '#204060', fontSize: 20, fontFamily: 'Example Sans, monospace', pointSize: 8, lineWidth: 2, devicePixelRatio: 1.5 },
    orbit: { ...DEFAULT_ORBIT_CAMERA, yaw: 0.3, pitch: -0.2, target: { ...DEFAULT_ORBIT_CAMERA.target } },
    state: raw.nodeCount ? { selected: new Set([0, 3]), dimmed: new Set([0, 2]), hover: 4, focus: 1 }
      : { selected: new Set(), dimmed: new Set(), hover: -1, focus: -1 } };
}
export function presentationCanvas(options) {
  let width = options.canvasWidth, height = options.canvasHeight, acquired = false;
  const trace = [], painted = [], values = {};
  const reset = () => Object.assign(values, { font: '10px sans-serif', textBaseline: 'alphabetic', textAlign: 'start', fillStyle: '#000000', shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, globalAlpha: 1 });
  reset();
  const context = {
    setTransform(...args) { trace.push(['setTransform', ...args]); },
    clearRect(...args) { trace.push(['clearRect', ...args]); painted.length = 0; },
    fillText(...args) { const entry = { args, ...values }; trace.push(['fillText', entry]); painted.push(entry); },
  };
  for (const key of ['font', 'textBaseline', 'textAlign', 'fillStyle', 'shadowColor', 'shadowBlur', 'globalAlpha']) Object.defineProperty(context, key, {
    get() { return values[key]; }, set(value) { values[key] = value; trace.push([key, value]); },
  });
  const canvas = {
    get width() { return width; }, set width(value) { width = value; trace.push(['width', value]); reset(); painted.length = 0; },
    get height() { return height; }, set height(value) { height = value; trace.push(['height', value]); reset(); painted.length = 0; },
    getContext(kind) { trace.push(['getContext', kind]); return options.nullContext ? null : context; },
  };
  return { canvas, create() { acquired = true; trace.push(['createCanvas']); return canvas; },
    snapshot() { return { acquired, width, height, contextPresent: acquired && !options.nullContext,
      contextState: acquired && !options.nullContext ? { ...values } : null, trace: structuredClone(trace), painted: structuredClone(painted) }; } };
}

export function drainPresentationChild(work) {
  try {
    for (let calls = 0; calls < 100000; calls++) { const step = work.step(4096); if (step.done) return step.value; }
    assert.fail('Child preparation did not finish');
  } finally { work.dispose(); }
}
export function preparePresentationFixture(name = 'ordinary', firstOwner = true) {
  const options = presentationConfiguration(name), prepared = drainPresentationChild(createGraphDataPreparationWork(options.raw));
  const presentation = drainPresentationChild(createGraphPresentationSnapshotWork({ presentation: { style: options.rawStyle, state: options.state },
    inheritedStyle: resolveLyra3dStyle(), inheritedState: emptyState() }));
  const canvases = [];
  const createCanvas = () => { const canvas = presentationCanvas(options); canvases.push(canvas); return canvas.create(); };
  return { options, canvases, createCanvas, input: { prepared, presentation, width: options.width, height: options.height,
    orbit: options.orbit, fittedDistance: options.fittedDistance, revision: options.revision, firstOwner, dependencies: {} } };
}
export function tinyPresentationFixture(spatial = false) {
  const fixture = preparePresentationFixture(spatial ? 'spatialEmpty' : 'ordinaryEmpty');
  fixture.input.prepared = drainPresentationChild(createGraphDataPreparationWork({ nodeCount: 1, positions: new Float32Array([2, -3, 4]),
    source: new Uint32Array(), target: new Uint32Array(), ...(spatial ? { spatialAppearance: { nodeMeshes: [presentationTriangle()] } } : {}) }));
  return fixture;
}
const PRESENTATION_COUNTERS = ['operations', 'allocatedBytes', 'childOperations', 'coordinatorOperations', 'inventoryEntries', 'rootLinks',
  'registeredCpuBackings', 'registeredCpuBytes', 'registeredGpuAttributes', 'registeredGpuAttributeBytes', 'registeredTextures',
  'registeredGpuTextureBytes', 'registeredCanvases', 'registeredCanvasEstimateBytes'];
export function finishPresentation(work, budget = 4096) {
  const totals = Object.fromEntries(PRESENTATION_COUNTERS.map(key => [key, 0]));
  for (let calls = 0; calls < 1000000; calls++) {
    const step = work.step(budget);
    for (const key of PRESENTATION_COUNTERS) { assert.ok(Number.isSafeInteger(step[key]) && step[key] >= 0, key); totals[key] += step[key]; }
    assert.ok(step.operations <= budget);
    assert.equal(step.operations, step.childOperations + step.coordinatorOperations + step.inventoryEntries + step.rootLinks);
    if (step.done) { assert.ok(step.value); return { candidate: step.value, record: readGraphPresentationCandidate(step.value), totals }; }
    assert.ok(step.operations > 0); assert.equal(step.value, undefined);
  }
  assert.fail('Presentation preparation did not finish');
}
export function retirePresentation(candidate) {
  const record = readGraphPresentationCandidate(candidate);
  for (const pending of record.pendingRetirements) pending.dispose();
  prepareGraphPresentationRetirement(candidate).dispose();
}
export function emptyPresentationStorage() {
  const custom = () => ({ cpuBytes: 0, gpuBytes: 0, accountedBytes: 0 });
  return { cpuBackings: new Set(), gpuAttributes: new Set(), textures: new Set(), canvases: new Set(), cpuBytes: 0, gpuAttributeBytes: 0,
    gpuTextureBytes: 0, canvasBackingEstimateBytes: 0, customPreflight: custom(), customActual: custom(), hostReservationBytes: 0,
    semantic: { selectedRows: 0, dimmedRows: 0, labelRows: 0, labelTextUnits: 0, dashRows: 0, dashValues: 0, customRows: 0 },
    admissionPeakCustomBytes: 0, peak: { cpuBytes: 0, gpuAttributeBytes: 0, gpuTextureBytes: 0, canvasBackingEstimateBytes: 0, customAccountedBytes: 0, hostReservationBytes: 0 } };
}
