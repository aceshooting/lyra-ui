import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Line,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshPhongMaterial,
  Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  Texture,
  Vector3,
} from 'three';
import { DEFAULT_ORBIT_CAMERA } from '../dist/core/orbit.js';
import { resolveLyra3dStyle } from '../dist/core/style.js';
import {
  isThreeBufferAttribute,
  isThreeBufferGeometry,
  isThreeColor,
  isThreeInstancedMesh,
  isThreeInterleavedBuffer,
  isThreeInterleavedBufferAttribute,
  isThreeLine,
  isThreeLineBasicMaterial,
  isThreeLineSegments,
  isThreeMaterial,
  isThreeMesh,
  isThreeMeshPhongMaterial,
  isThreeObject3D,
  isThreePerspectiveCamera,
  isThreePoints,
  isThreePointsMaterial,
  isThreeTexture,
} from '../dist/core/three-brands.js';
import { validateParsedModel } from '../dist/model/model-validation.js';
import { createModelEngine } from '../dist/model/engine.js';
import { MODEL_LIMITS } from '../dist/model/limits.js';
import { parse as parseObj } from '../dist/model/parsers/obj.js';

test('three-brands guards accept real Three.js instances, structural cross-realm objects, and reject unbranded values', () => {
  const realGeometry = new BufferGeometry();
  const realAttribute = new BufferAttribute(new Float32Array([0, 0, 0]), 3);
  const realInterleaved = new InterleavedBuffer(new Float32Array([0, 0, 0]), 3);
  const realInterleavedAttr = new InterleavedBufferAttribute(realInterleaved, 3, 0);
  const realMaterial = new Material();
  const realLineMat = new LineBasicMaterial();
  const realMeshPhongMat = new MeshPhongMaterial();
  const realPointsMat = new PointsMaterial();

  const cases = [
    [isThreeObject3D, 'isObject3D', new Object3D()],
    [isThreeBufferGeometry, 'isBufferGeometry', realGeometry],
    [isThreeMaterial, 'isMaterial', realMaterial],
    [isThreeBufferAttribute, 'isBufferAttribute', realAttribute],
    [isThreeInterleavedBufferAttribute, 'isInterleavedBufferAttribute', realInterleavedAttr],
    [isThreeInterleavedBuffer, 'isInterleavedBuffer', realInterleaved],
    [isThreePoints, 'isPoints', new Points(realGeometry, realPointsMat)],
    [isThreePointsMaterial, 'isPointsMaterial', realPointsMat],
    [isThreeLine, 'isLine', new Line(realGeometry, realLineMat)],
    [isThreeLineSegments, 'isLineSegments', new LineSegments(realGeometry, realLineMat)],
    [isThreeLineBasicMaterial, 'isLineBasicMaterial', realLineMat],
    [isThreeMesh, 'isMesh', new Mesh(realGeometry, realMeshPhongMat)],
    [isThreeMeshPhongMaterial, 'isMeshPhongMaterial', realMeshPhongMat],
    [isThreeColor, 'isColor', new Color(0xffffff)],
    [isThreeTexture, 'isTexture', new Texture()],
    [isThreePerspectiveCamera, 'isPerspectiveCamera', new PerspectiveCamera()],
    [isThreeInstancedMesh, 'isInstancedMesh', new InstancedMesh(realGeometry, realMaterial, 1)],
  ];

  for (const [guard, flag, realInstance] of cases) {
    assert.equal(guard(realInstance), true, `${flag} accepts real instance`);
    const foreign = runInNewContext(`({ ${flag}: true })`);
    assert.equal(guard(foreign), true, `${flag} accepts cross-realm structural object`);
    const nullProto = Object.assign(Object.create(null), { [flag]: true });
    assert.equal(guard(nullProto), true, `${flag} accepts null-prototype branded object`);
    assert.equal(guard(null), false, `${flag} rejects null`);
    assert.equal(guard(undefined), false, `${flag} rejects undefined`);
    assert.equal(guard(flag), false, `${flag} rejects string`);
    assert.equal(guard(42), false, `${flag} rejects number`);
    assert.equal(guard({}), false, `${flag} rejects plain object`);
    assert.equal(guard({ [flag]: false }), false, `${flag} rejects false flag`);
    assert.equal(guard({ [flag]: 1 }), false, `${flag} rejects truthy non-boolean`);
  }

  realGeometry.dispose();
  realMaterial.dispose();
  realLineMat.dispose();
  realMeshPhongMat.dispose();
  realPointsMat.dispose();
});

test('validateParsedModel accepts cross-realm structural Three.js geometry and attributes without instanceof', () => {
  const pos = new Float32Array([0, 0, 0, 2, 0, 0, 0, 3, 0]);
  const idx = new Uint16Array([0, 1, 2]);
  const foreignPosition = runInNewContext(`({
    isBufferAttribute: true,
    itemSize: 3,
    count: 3,
    normalized: false,
    array: pos,
    getX(i) { return pos[i * 3]; },
    getY(i) { return pos[i * 3 + 1]; },
    getZ(i) { return pos[i * 3 + 2]; },
    getComponent(i, axis) { return pos[i * 3 + axis]; },
  })`, { pos });
  const foreignIndex = runInNewContext(`({
    isBufferAttribute: true,
    itemSize: 1,
    count: 3,
    normalized: false,
    array: idx,
    getX(i) { return idx[i]; },
  })`, { idx });
  const foreignGeometry = runInNewContext(`({
    isBufferGeometry: true,
    attributes: { position: foreignPosition },
    index: foreignIndex,
    morphAttributes: {},
    getAttribute(name) { return this.attributes[name]; },
    computeBoundingBox() {},
    computeBoundingSphere() {},
  })`, { foreignPosition, foreignIndex });
  const foreignMesh = runInNewContext(`({
    isObject3D: true,
    isMesh: true,
    geometry: foreignGeometry,
    material: { isMaterial: true },
    matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    updateMatrixWorld() {},
    traverse(fn) { fn(this); },
  })`, { foreignGeometry });

  assert.equal(foreignGeometry instanceof BufferGeometry, false);
  assert.equal(foreignPosition instanceof BufferAttribute, false);
  assert.equal(foreignMesh instanceof Object3D, false);

  const measured = validateParsedModel([foreignMesh], {
    format: 'glb',
    bytes: new Uint8Array(0),
    encodedBytes: 0,
    vertices: MODEL_LIMITS.vertices,
    indices: MODEL_LIMITS.indices,
    decodedBytes: MODEL_LIMITS.decodedBytes,
    drawables: 1,
  });
  assert.equal(measured.vertices, 3);
  assert.equal(measured.indices, 3);
  assert.deepEqual(measured.bounds?.min.toArray(), [0, 0, 0]);
  assert.deepEqual(measured.bounds?.max.toArray(), [2, 3, 0]);

  const unbrandedGeometry = { ...foreignGeometry, isBufferGeometry: false };
  const unbrandedMesh = { ...foreignMesh, geometry: unbrandedGeometry, traverse(fn) { fn(this); } };
  const ignored = validateParsedModel([unbrandedMesh], {
    format: 'glb',
    bytes: new Uint8Array(0),
    encodedBytes: 0,
    vertices: MODEL_LIMITS.vertices,
    indices: MODEL_LIMITS.indices,
    decodedBytes: MODEL_LIMITS.decodedBytes,
    drawables: 1,
  });
  assert.equal(ignored.vertices, 0);
});

test('createModelEngine handles cross-realm branded Line and Color objects without instanceof', async () => {
  const world = new Group();
  const scene = new Scene();
  scene.add(world);
  const viewport = {
    world,
    scene,
    pickWorld: new Group(),
    canvas: {},
    width: 640,
    height: 480,
    camera: new PerspectiveCamera(45, 640 / 480, 0.01, 1e8),
    orbit: DEFAULT_ORBIT_CAMERA,
    style: resolveLyra3dStyle(),
    lost: false,
    disposed: false,
    setOrbit(value) { this.orbit = value; },
    setStyle(value) { this.style = resolveLyra3dStyle(value); return this.style; },
    invalidate() {},
    onFrame() { return () => {}; },
    resize(width, height) { this.width = width; this.height = height; },
    pickAt() { return null; },
    project() { return null; },
    dispose() { this.disposed = true; },
  };
  const pos = new Float32Array([0, 0, 0, 1, 2, 3]);
  const foreignPosition = runInNewContext(`({
    isBufferAttribute: true,
    itemSize: 3,
    count: 2,
    normalized: false,
    array: pos,
    getX(i) { return pos[i * 3]; },
    getY(i) { return pos[i * 3 + 1]; },
    getZ(i) { return pos[i * 3 + 2]; },
  })`, { pos });
  const clonedMaterial = {
    isMaterial: true,
    side: 0,
    opacity: 1,
    transparent: false,
    needsUpdate: false,
    color: runInNewContext('({ isColor: true, r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } })'),
    dispose() {},
  };
  const foreignMaterial = {
    isMaterial: true,
    side: 0,
    opacity: 1,
    transparent: false,
    clone() { return clonedMaterial; },
    dispose() {},
  };
  const foreignLine = {
    isObject3D: true,
    isLine: true,
    geometry: {
      isBufferGeometry: true,
      attributes: { position: foreignPosition },
      boundingBox: new Box3(new Vector3(0, 0, 0), new Vector3(1, 2, 3)),
      getAttribute(name) { return this.attributes[name]; },
      computeBoundingBox() {},
      dispose() {},
    },
    material: foreignMaterial,
    matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    updateMatrixWorld() {},
    traverse(fn) { fn(this); },
    parent: null,
  };
  assert.equal(foreignLine instanceof Line, false);
  assert.equal(clonedMaterial.color instanceof Color, false);

  const added = [];
  viewport.world.add = (...items) => { added.push(...items); return viewport.world; };
  let progressBytes = 0;
  const engine = createModelEngine({
    viewport: () => viewport,
    parse: async () => ({
      object: foreignLine,
      bounds: new Box3(new Vector3(0, 0, 0), new Vector3(1, 2, 3)),
      dispose() {},
    }),
  });
  await engine.mount({}, {
    hover() {},
    pick() {},
    camera() {},
    lost() {},
    progress(loaded) { progressBytes = loaded; },
  });
  engine.setData({ format: 'xyz', bytes: new TextEncoder().encode('0 0 0\n1 2 3\n') }, 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(added.length, 1);
  assert.ok(progressBytes > 0);
  engine.setState({ selected: new Set([0]), dimmed: new Set(), hover: -1, focus: -1 });
  assert.equal(foreignLine.material.isLineBasicMaterial, true, 'branded foreign Line gets a LineBasicMaterial highlight');
  engine.dispose();
});

test('OBJ primitive material separation uses brand guards and preserves distinct materials', () => {
  const bytes = new TextEncoder().encode([
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'o tri',
    'f 1 2 3',
    'o seg',
    'l 1 2',
    'o pt',
    'p 3',
  ].join('\n'));
  const parsed = parseObj({ input: { format: 'obj', bytes }, manager: undefined });
  const materials = [];
  parsed.traverse((object) => {
    if (isThreeMesh(object)) materials.push(['mesh', object.material]);
    else if (isThreeLineSegments(object)) materials.push(['line', object.material]);
    else if (isThreePoints(object)) materials.push(['points', object.material]);
  });
  assert.deepEqual(materials.map(([kind]) => kind).sort(), ['line', 'mesh', 'points']);
  for (const [kind, mat] of materials) {
    if (kind === 'mesh') assert.equal(isThreeMeshPhongMaterial(mat), true);
    if (kind === 'line') assert.equal(isThreeLineBasicMaterial(mat), true);
    if (kind === 'points') assert.equal(isThreePointsMaterial(mat), true);
    mat.dispose();
  }
});

test('lyra-3d package manifest declares three as an optional multi-minor peer dependency', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.peerDependencies.three, '>=0.188.0 <1');
  assert.equal(manifest.peerDependencies['@types/three'], '>=0.188.0 <1');
  assert.deepEqual(manifest.peerDependenciesMeta, {
    '@types/three': { optional: true },
    three: { optional: true },
  });
  assert.match(manifest.devDependencies.three, /^\^0\.188\./u);
});
