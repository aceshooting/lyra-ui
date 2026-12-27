import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { mat4, vec3 } from 'gl-matrix';
import { completePlugin, src } from '../scripts/complete-transform.mjs';

test('ground fog fades with the height of a globe camera and terrain keeps its tile fog matrix', async () => {
  const id = join(src, 'webgl/draw/draw_fog.ts');
  const original = await readFile(id, 'utf8');
  const code = (await completePlugin.transform(original, id))?.code ?? original;
  const body = stripTypeScriptTypes(code, { mode: 'transform' })
    .replace(/^import[\s\S]*?;\s*/gmu, '')
    .replace(/\bexport\s+/gu, '');
  const mercatorMatrix = mat4.fromTranslation(mat4.create(), [1, 2, 3]);
  const matrices = [];
  const dependencies = {
    renderedProjectedCamera: camera => camera,
    calculateFogBlendOpacity: () => 1,
    getCameraMath: camera => camera,
    getAtmosphereAltitudeBlend: altitude => Math.min(altitude, 1),
    lerp: (from, to, amount) => from + (to - from) * amount,
    vec3,
    fogUniformValues: (_delta, matrix) => { matrices.push(matrix); return {}; },
    CullFaceMode: { backCCW: 0 }, ColorMode: { alphaBlended: 0 }
  };
  const { getGroundFogOpacity, drawFogOnTerrain } = new Function(...Object.keys(dependencies),
    body + '\nreturn {getGroundFogOpacity, drawFogOnTerrain};')(...Object.values(dependencies));
  const sky = { 'fog-ground-blend': 0, 'atmosphere-blend': 1 };
  const globeCamera = distance => ({ projection: 'vertical-perspective', cameraPosition: [0, 0, distance] });
  assert.equal(getGroundFogOpacity(sky, globeCamera(1), 1), 1, 'full fog at the ground');
  assert.equal(getGroundFogOpacity(sky, globeCamera(3), 1), 0, 'no fog above the atmosphere');
  const projectedCamera = { projection: 'mercator', zoom: 0, calculateFogMatrix: () => mercatorMatrix };
  assert.equal(getGroundFogOpacity(sky, projectedCamera, 0), 1);
  const meshes = [];
  const terrain = {
    tileManager: { getRenderableTiles: () => [{ tileID: { toUnwrapped() { return {}; } } }] },
    getTerrainMesh: (_tile, globe) => { meshes.push(globe); return {}; }, getTerrainData() {}, getSkirtLength: () => 0
  };
  drawFogOnTerrain(terrain, {}, {}, {
    projectedCamera, data: { isRenderingGlobe: false }, context: { gl: {} }, useProgram: () => ({ draw() {} }),
    stencilModeFor3D() {}, getProjectionDataForTile: () => ({})
  });
  assert.deepEqual(matrices, [mercatorMatrix]);
  assert.deepEqual(meshes, [false]);
});
