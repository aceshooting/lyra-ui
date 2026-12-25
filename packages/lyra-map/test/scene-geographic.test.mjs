import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EARTH_RADIUS_METERS, geographicToTile, geographicFromEnu
} from '../src/scene/geographic.mjs';

const root = { z: 0, x: 0, y: 0, wrap: 0 };
const position = (lng, lat, altitude = 0) => ({ lngLat: [lng, lat], altitude });
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`
);

test('tile coordinates use extent 8192 and latitude-independent meter altitude', () => {
  assert.equal(EARTH_RADIUS_METERS, 6371008.8);
  assert.deepEqual(geographicToTile(position(0, 0, 1234), root), [4096, 4096, 1234]);
  for (const lat of [-80, -45, 0, 45, 80]) {
    assert.equal(geographicToTile(position(10, lat, 1234), root)[2], 1234);
  }
  assert.deepEqual(geographicToTile(position(0, 0), { z: 1, x: 1, y: 1, wrap: 0 }), [0, 0, 0]);
});

test('ENU axes preserve local rigid geometry on the sphere', () => {
  const origin = position(0, 0, 100);
  const east = geographicFromEnu(origin, [1000, 0, 0]);
  const north = geographicFromEnu(origin, [0, 1000, 0]);
  const up = geographicFromEnu(origin, [0, 0, 1000]);
  assert.ok(east.lngLat[0] > 0);
  near(east.lngLat[1], 0);
  assert.ok(north.lngLat[1] > 0);
  near(north.lngLat[0], 0);
  near(up.lngLat[0], 0);
  near(up.lngLat[1], 0);
  near(up.altitude, 1100);
  near(east.altitude, Math.hypot(EARTH_RADIUS_METERS + 100, 1000) - EARTH_RADIUS_METERS);
  assert.deepEqual(geographicFromEnu(origin, [0, 0, 0]), origin);
});

test('invalid geographic coordinates, altitude and tiles are rejected', () => {
  for (const value of [position(NaN, 0), position(0, Infinity), position(0, 86),
    position(0, -86), position(0, 0, NaN), position(0, 0, -12001), position(0, 0, 100000001)]) {
    assert.throws(() => geographicToTile(value, root));
    assert.throws(() => geographicFromEnu(value, [0, 0, 0]));
  }
  for (const tile of [{ ...root, z: -1 }, { ...root, z: 0.5 }, { ...root, x: 1 },
    { ...root, y: -1 }, { ...root, wrap: Infinity }]) {
    assert.throws(() => geographicToTile(position(0, 0), tile));
  }
  assert.throws(() => geographicFromEnu(position(0, 0), [NaN, 0, 0]));
});

test('geometry admission rejects accessors without evaluating caller code', () => {
  let reads = 0;
  const getter = () => { reads++; return 0; };
  const accessorPosition = { altitude: 0 };
  Object.defineProperty(accessorPosition, 'lngLat', { get: getter });
  assert.throws(() => geographicToTile(accessorPosition, root));
  const coordinates = [0, 0];
  Object.defineProperty(coordinates, '0', { get: getter });
  assert.throws(() => geographicFromEnu({ lngLat: coordinates }, [0, 0, 0]));
  const tile = { ...root };
  Object.defineProperty(tile, 'x', { get: getter });
  assert.throws(() => geographicToTile(position(0, 0), tile));
  assert.equal(reads, 0);
  assert.throws(() => geographicToTile(Object.create(position(0, 0)), root));
});
