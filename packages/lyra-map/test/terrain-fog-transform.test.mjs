import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { mat4 } from 'gl-matrix';
import { completePlugin, src } from '../scripts/complete-transform.mjs';

test('globe terrain skips ground fog and Mercator terrain retains its tile fog matrix', async () => {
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
    fogUniformValues: (_delta, matrix) => { matrices.push(matrix); return {}; },
    CullFaceMode: { backCCW: 0 }, ColorMode: { alphaBlended: 0 }
  };
  const { getGroundFogOpacity, drawFogOnTerrain } = new Function(...Object.keys(dependencies),
    body + '\nreturn {getGroundFogOpacity, drawFogOnTerrain};')(...Object.values(dependencies));
  const sky = { 'fog-ground-blend': 0 };
  assert.equal(getGroundFogOpacity(sky, { projection: 'vertical-perspective' }, 1, true), 0);
  const projectedCamera = { projection: 'mercator', zoom: 0, calculateFogMatrix: () => mercatorMatrix };
  assert.equal(getGroundFogOpacity(sky, projectedCamera, 0, true), 1);
  const terrain = {
    tileManager: { getRenderableTiles: () => [{ tileID: { toUnwrapped() { return {}; } } }] },
    getTerrainMesh: () => ({}), getTerrainData() {}, getSkirtLength: () => 0
  };
  drawFogOnTerrain(terrain, {}, {}, {
    projectedCamera, context: { gl: {} }, useProgram: () => ({ draw() {} }),
    stencilModeFor3D() {}, getProjectionDataForTile: () => ({})
  });
  assert.deepEqual(matrices, [mercatorMatrix]);
});
