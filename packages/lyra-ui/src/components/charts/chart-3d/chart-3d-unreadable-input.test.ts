import { expect } from '@open-wc/testing';
import { admitChart3dData, normalizeChart3dCamera } from './chart-3d-data.js';

function revoked(): unknown {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

it('reports columns that cannot be read as invalid data', () => {
  expect(admitChart3dData({ ids: revoked() })).to.deep.equal({ ok: false, issue: { code: 'not-an-object', column: '' } });
});

it('falls back to the default camera for unreadable and non-finite fields', () => {
  const defaults = normalizeChart3dCamera(undefined);
  expect(defaults).to.deep.equal({ yaw: 0, pitch: 0, distance: 5, target: { x: 0, y: 0, z: 0 } });
  expect(normalizeChart3dCamera(revoked())).to.deep.equal(defaults);
  expect(normalizeChart3dCamera({ yaw: Number.NaN, target: revoked() })).to.deep.equal(defaults);
  expect(normalizeChart3dCamera({ distance: -1 }).distance).to.equal(0.001);
});
