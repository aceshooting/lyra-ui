import assert from 'node:assert/strict';
import test from 'node:test';
import * as fc from 'fast-check';
import { PmtilesProtocolError, parsePmtilesUrl } from '../src/pmtiles.mjs';

const runs = { seed: 0x5eed_1e57, numRuns: 200, includeErrorInReport: true };

test('valid tile coordinates round-trip through parsePmtilesUrl under exact origin admission', async () => {
  const tileSpec = fc.integer({ min: 0, max: 20 }).chain(z => {
    const maxCoord = 2 ** z - 1;
    return fc.record({
      z: fc.constant(z),
      x: fc.integer({ min: 0, max: maxCoord }),
      y: fc.integer({ min: 0, max: maxCoord }),
      name: fc.stringMatching(/^[a-z0-9_-]{1,12}$/u),
      extension: fc.option(fc.constantFrom('pbf', 'mvt', 'png', 'webp'), { nil: undefined })
    });
  });

  await fc.assert(fc.property(tileSpec, ({ z, x, y, name, extension }) => {
    const suffix = extension ? `.${extension}` : '';
    const url = `pmtiles://https://tiles.example.com/${name}.pmtiles/${z}/${x}/${y}${suffix}`;
    const parsed = parsePmtilesUrl(url, { allowedOrigins: ['https://tiles.example.com'] });
    assert.equal(parsed.kind, 'tile');
    assert.equal(parsed.archiveUrl, `https://tiles.example.com/${name}.pmtiles`);
    assert.equal(parsed.origin, 'https://tiles.example.com');
    assert.deepEqual(parsed.tile, extension ? { z, x, y, extension } : { z, x, y });
  }), runs);
});

test('out-of-bounds tile coordinates always fail closed with invalid-tile', async () => {
  const outOfRange = fc.integer({ min: 0, max: 20 }).chain(z => {
    const limit = 2 ** z;
    return fc.oneof(
      fc.record({ z: fc.constant(z), x: fc.integer({ min: limit, max: limit + 1000 }), y: fc.integer({ min: 0, max: limit - 1 }) }),
      fc.record({ z: fc.constant(z), x: fc.integer({ min: 0, max: limit - 1 }), y: fc.integer({ min: limit, max: limit + 1000 }) }),
      fc.record({ z: fc.integer({ min: 31, max: 100 }), x: fc.constant(0), y: fc.constant(0) })
    );
  });

  await fc.assert(fc.property(outOfRange, ({ z, x, y }) => {
    assert.throws(
      () => parsePmtilesUrl(`pmtiles://https://tiles.example.com/map.pmtiles/${z}/${x}/${y}`, {
        allowedOrigins: ['https://tiles.example.com']
      }),
      error => error instanceof PmtilesProtocolError && error.code === 'invalid-tile'
    );
  }), runs);
});

test('arbitrary hostile archive schemes never pass parsePmtilesUrl', async () => {
  const scheme = fc.constantFrom('javascript', 'data', 'blob', 'file', 'ftp', 'about', 'vbscript', 'ws', 'wss');
  const payload = fc.stringMatching(/^[a-z0-9/_-]{1,20}$/u);

  await fc.assert(fc.property(scheme, payload, (badScheme, rest) => {
    assert.throws(
      () => parsePmtilesUrl(`pmtiles://${badScheme}:${rest}`, { allowCrossOrigin: true }),
      error => error instanceof PmtilesProtocolError && error.code === 'invalid-url'
    );
  }), runs);
});
