import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
function runPublicImport(source) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    cwd: packageRoot, encoding: 'utf8', timeout: 30000,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

test('the public map entry exposes only the curated georeferenced model placement surface', () => {
  runPublicImport(`
    import assert from 'node:assert/strict';
    const entry = await import('@aceshooting/lyra-3d/map');
    assert.deepEqual(Object.keys(entry).sort(), [
      'BorrowedRendererConstructionError',
      'createBorrowedRendererEpoch',
      'createMapModelChannelWork',
      'createModelPlacementTransform',
      'createOwnedGlEpoch',
      'createSceneResourceLedger',
      'deriveModelLighting',
      'instantiatePreparedModel',
      'normalizeOrientation',
      'patchModelMaterialShader',
      'placeModelVertex',
      'prepareMapModelChannels',
      'prepareModelAsset',
      'snapshotSceneModels',
      'validateModelMaterialChannels',
    ]);
  `);
});

test('internal map modules and model-asset internals remain outside package exports', async () => {
  for (const subpath of [
    'map/admission',
    'map/model-placement',
    'map/owned-gl-policy',
    'map/owned-gl-context',
    'map/model-geometry-channels',
    'model/model-asset',
    'dist/map/index.js',
  ]) {
    await assert.rejects(import(`@aceshooting/lyra-3d/${subpath}`), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  }
});

test('the public map entry supports end-to-end georeferenced 3D model admission, placement, channels, materials and lighting', () => {
  runPublicImport(`
    import assert from 'node:assert/strict';
    import { Matrix4, ShaderLib } from 'three';
    import {
      BorrowedRendererConstructionError,
      createModelPlacementTransform,
      createSceneResourceLedger,
      deriveModelLighting,
      normalizeOrientation,
      patchModelMaterialShader,
      placeModelVertex,
      prepareMapModelChannels,
      prepareModelAsset,
      snapshotSceneModels,
      validateModelMaterialChannels,
    } from '@aceshooting/lyra-3d/map';

    // 1. Georeferenced scene model admission copies bytes exclusively and normalizes longitude & orientation.
    const trianglePositions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const triangleNormals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const bin = new Uint8Array(trianglePositions.byteLength + triangleNormals.byteLength);
    bin.set(new Uint8Array(trianglePositions.buffer), 0);
    bin.set(new Uint8Array(triangleNormals.buffer), trianglePositions.byteLength);
    const gltf = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: bin.byteLength, uri: 'data:application/octet-stream;base64,' + Buffer.from(bin).toString('base64') }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: trianglePositions.byteLength },
        { buffer: 0, byteOffset: trianglePositions.byteLength, byteLength: triangleNormals.byteLength },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
      nodes: [{ mesh: 0 }],
      scenes: [{ nodes: [0] }],
      scene: 0,
    };
    const encoded = new TextEncoder().encode(JSON.stringify(gltf));
    const originalFirstByte = encoded[0];
    const admitted = snapshotSceneModels([{
      id: 'beacon-1',
      label: 'Relay Beacon',
      kind: 'model',
      position: { lngLat: [185, 48.8566], altitude: 120, altitudeReference: 'sea-level' },
      source: { format: 'gltf', bytes: encoded },
      metersPerUnit: 2,
      orientation: [0, 0, 0, 2],
    }]);
    encoded[0] = 0;
    assert.equal(admitted.length, 1);
    assert.equal(admitted[0].source.bytes[0], originalFirstByte, 'admitted bytes are an exclusive snapshot');
    assert.equal(admitted[0].position.lngLat[0], -175);
    assert.deepEqual([...admitted[0].orientation], [0, 0, 0, 1]);
    assert.deepEqual([...normalizeOrientation([0, 0, 0, 4])], [0, 0, 0, 1]);

    // 2. ENU placement converts source Y-up coordinates into East-North-Up meters and flips mirrored winding classification.
    const transform = createModelPlacementTransform({ metersPerUnit: 2 });
    assert.equal(transform.determinantSign, 1);
    assert.deepEqual([...transform.point([1, 2, 3])], [2, -6, 4]);
    assert.deepEqual([...placeModelVertex([1, 2, 3], { metersPerUnit: 2 })], [2, -6, 4]);
    assert.deepEqual([...transform.normal([0, 1, 0])], [0, 0, 1]);
    const mirrored = createModelPlacementTransform({ nodeTransforms: [[-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]] });
    assert.equal(mirrored.determinantSign, -1);

    // 3. Leased model asset + physical map channel preparation under a bounded resource ledger.
    const ledger = createSceneResourceLedger({ bytes: 16 * 1024 * 1024 });
    const budget = {
      reserve(request) {
        const reservation = ledger.reserve('map-model', [{ key: request.token, bytes: request.byteLength }]);
        return { key: request.token, release() { reservation.release(); } };
      },
      admitCounts() {},
      noteNativeImage() {},
    };
    const asset = await prepareModelAsset(admitted[0].source, { budget, execution: 'local' });
    let channels;
    try {
      assert.ok(ledger.bytes > 0);
      channels = await prepareMapModelChannels(asset, { metersPerUnit: admitted[0].metersPerUnit, orientation: admitted[0].orientation }, {
        budget,
        limits: { vertices: 1000, indices: 1000 },
      });
      assert.equal(channels.primitives.length, 1);
      const primitive = channels.primitives[0];
      assert.equal(primitive.kind, 'mesh');
      assert.equal(primitive.normalMode, 'transformed');
      assert.deepEqual([...primitive.geometry.attributes.position.array], [0, 0, 0, 2, 0, 0, 0, 0, 2]);
      assert.deepEqual([...primitive.geometry.attributes.normal.array], [0, -1, 0, 0, -1, 0, 0, -1, 0]);

      // 4. Physical material validation and geographic shader patching.
      const material = {
        kind: 'mesh-standard',
        name: 'Beacon',
        color: [1, 1, 1],
        opacity: 1,
        transparent: false,
        alphaTest: 0,
        depthWrite: true,
        side: 0,
        vertexColors: false,
        flatShading: false,
        roughness: 1,
        metalness: 0,
        emissive: [0, 0, 0],
        normalScale: [1, 1],
        aoMapIntensity: 1,
        maps: { baseColor: null, normal: null, metalness: null, roughness: null, emissive: null, ao: null },
      };
      const profile = validateModelMaterialChannels({ geometry: primitive.geometry, material, textures: [] });
      assert.equal(profile.kind, 'mesh-standard');
      assert.equal(profile.coverage, 'opaque');
      const patched = patchModelMaterialShader(ShaderLib.standard, {
        vertexPrelude: 'vec4 lrProjectPosition(vec3 p) { return vec4(p, 1.0); } vec3 lrHorizonPosition(vec3 p) { return p; }',
        fragmentPrelude: 'bool lrHorizonOccluded(vec3 p) { return false; }',
        defines: '#define LR_MAP 1',
        positionEncoding: 'tile-xy-meters-z',
        projectFunction: 'lrProjectPosition',
        horizonPositionFunction: 'lrHorizonPosition',
        horizonOccludedFunction: 'lrHorizonOccluded',
      }, profile);
      assert.ok(patched.vertexShader.includes('lrProjectPosition(a_lr_geographic_position)'));
      assert.ok(patched.fragmentShader.includes('lrHorizonOccluded(v_lr_horizon_position)'));
      assert.ok(patched.programKey.startsWith('lr-map-material-1:'));
    } finally {
      channels?.dispose();
      asset.dispose();
    }
    assert.equal(ledger.bytes, 0, 'all ledger reservations release on asset and channel disposal');

    // 5. Physical ENU camera eye derivation for lighting in globe and mercator projections.
    const globeLighting = deriveModelLighting({
      nativeProjectionFamily: 'mercator-globe',
      transition: 1,
      tile: { z: 4, x: 8, y: 5, wrap: 0 },
      fallbackMatrix: new Matrix4().elements,
      clippingPlane: [0, 0, 1, -0.5],
      anchor: { lngLat: [0, 0], altitude: 0 },
    });
    assert.equal(globeLighting.convention, 'sphere-eye');
    assert.ok(globeLighting.eyeEnu[2] > 0, 'globe camera above the anchor has positive ENU up');
    assert.equal(typeof BorrowedRendererConstructionError, 'function');
  `);
});
