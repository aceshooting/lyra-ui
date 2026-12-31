import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import {
  LYRA_3D_FIELD_OF_VIEW,
  normalizeOrbitCamera,
  projectOrbitPoint,
  zoomAt,
  zoomBy,
} from '../dist/core/index.js';

const runs = { seed: 0x5eed_200a, numRuns: 250, includeErrorInReport: true };

const finite = (min, max) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const cameraArb = fc.record({
  yaw: finite(-Math.PI, Math.PI),
  pitch: finite(-1.45, 1.45),
  distance: finite(20, 5000),
  target: fc.record({
    x: finite(-2000, 2000),
    y: finite(-2000, 2000),
    z: finite(-2000, 2000),
  }),
}).map((value) => normalizeOrbitCamera(value));

const viewportArb = fc.record({
  width: finite(20, 4000),
  height: finite(20, 4000),
});

function targetPlanePoint(camera, point, viewport) {
  const units = (2 * camera.distance * Math.tan(LYRA_3D_FIELD_OF_VIEW / 2)) / viewport.height;
  const ox = point.x - viewport.width / 2;
  const oy = point.y - viewport.height / 2;
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw), sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  return {
    x: camera.target.x + units * (cy * ox - sy * sp * oy),
    y: camera.target.y + units * cp * oy,
    z: camera.target.z + units * (-sy * ox - cy * sp * oy),
  };
}

test('zoomAt preserves the target-plane screen point under the pointer and inverts on 1/factor', async () => {
  await fc.assert(
    fc.property(
      cameraArb,
      viewportArb,
      finite(0, 1),
      finite(0, 1),
      finite(0.25, 4),
      (camera, viewport, u, v, factor) => {
        const point = { x: u * viewport.width, y: v * viewport.height };
        const anchor = targetPlanePoint(camera, point, viewport);
        const next = zoomAt(camera, factor, point, viewport);
        const projected = projectOrbitPoint(anchor, next, viewport);
        assert.ok(projected !== null);
        assert.ok(
          Math.hypot(projected.x - point.x, projected.y - point.y) < 0.5,
          `anchor drifted by ${Math.hypot(projected.x - point.x, projected.y - point.y)} px`,
        );
        const back = zoomAt(next, 1 / factor, point, viewport);
        assert.ok(Math.abs(back.distance - camera.distance) <= 1e-6 * camera.distance + 1e-6);
        assert.ok(Math.abs(back.target.x - camera.target.x) <= 1e-5);
        assert.ok(Math.abs(back.target.y - camera.target.y) <= 1e-5);
        assert.ok(Math.abs(back.target.z - camera.target.z) <= 1e-5);
      },
    ),
    runs,
  );
});

test('zoomAt at viewport center matches zoomBy identically', async () => {
  await fc.assert(
    fc.property(cameraArb, viewportArb, finite(0.05, 20), (camera, viewport, factor) => {
      const center = { x: viewport.width / 2, y: viewport.height / 2 };
      assert.deepEqual(zoomAt(camera, factor, center, viewport), zoomBy(camera, factor));
    }),
    runs,
  );
});

test('zoomAt produces zero sideways drift when host constrain clamps at min or max distance', async () => {
  await fc.assert(
    fc.property(
      cameraArb,
      viewportArb,
      finite(-200, 4200),
      finite(-200, 4200),
      finite(10, 500),
      finite(600, 4000),
      fc.array(finite(0.1, 0.95), { minLength: 1, maxLength: 6 }),
      fc.array(finite(1.05, 5), { minLength: 1, maxLength: 6 }),
      (camera, viewport, px, py, minDist, maxDist, inFactors, outFactors) => {
        const point = { x: px, y: py };
        const constrain = (value) => ({
          ...value,
          distance: Math.min(maxDist, Math.max(minDist, value.distance)),
        });

        let low = normalizeOrbitCamera({ ...camera, distance: minDist });
        const lowTarget = low.target;
        for (const factor of inFactors) {
          low = zoomAt(low, factor, point, viewport, constrain);
          assert.equal(low.distance, minDist);
          assert.deepEqual(low.target, lowTarget);
        }

        let high = normalizeOrbitCamera({ ...camera, distance: maxDist });
        const highTarget = high.target;
        for (const factor of outFactors) {
          high = zoomAt(high, factor, point, viewport, constrain);
          assert.equal(high.distance, maxDist);
          assert.deepEqual(high.target, highTarget);
        }
      },
    ),
    runs,
  );
});

test('zoomAt always yields a finite normalized camera even on hostile non-finite inputs', async () => {
  const hostile = fc.oneof(fc.double(), fc.constant(Number.NaN), fc.constant(Infinity), fc.constant(-Infinity), fc.constant(0));
  await fc.assert(
    fc.property(cameraArb, hostile, hostile, hostile, hostile, hostile, (camera, factor, px, py, width, height) => {
      const result = zoomAt(camera, factor, { x: px, y: py }, { width, height });
      assert.ok(Number.isFinite(result.yaw));
      assert.ok(Number.isFinite(result.pitch));
      assert.ok(Number.isFinite(result.distance) && result.distance >= 0.01);
      assert.ok(Number.isFinite(result.target.x) && Number.isFinite(result.target.y) && Number.isFinite(result.target.z));
    }),
    runs,
  );
});
