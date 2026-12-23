import { expect } from '@open-wc/testing';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';

it('buffers reads, writes, spies and deletes on a lazy surface until its runtime exists, then replays them', () => {
  type Surface = Record<string, unknown>;
  let runtime: Surface | undefined;
  const { proxy, applyPendingOverrides } = createLazySurfaceProxy<Surface, Surface>(
    { kept: 'facade', gone: 1 }, () => runtime, new Set(), new Set(['draw']));
  proxy['written'] = 1;
  Object.defineProperty(proxy, 'spy', { configurable: true, get: () => 'spied' });
  Object.defineProperty(proxy, 'fixed', { configurable: true, value: 'frozen' });
  expect([proxy['written'], proxy['spy'], proxy['fixed'], proxy['kept']]).to.deep.equal([1, 'spied', 'frozen', 'facade']);
  expect(Object.getOwnPropertyDescriptor(proxy, 'kept')?.value).to.equal('facade');
  proxy['dropped'] = true;
  delete proxy['dropped'];
  delete proxy['gone'];
  expect([proxy['dropped'], 'gone' in proxy, typeof proxy['draw'], proxy['other']]).to.deep.equal([undefined, false, 'function', undefined]);

  // A runtime that is itself a forwarding object may answer a method without any descriptor.
  const dynamic = (): string => 'dynamic';
  const target: Surface = {};
  applyPendingOverrides(target);
  expect([target['written'], target['spy'], target['fixed']]).to.deep.equal([1, 'spied', 'frozen']);
  runtime = new Proxy(target, { get: (object, key) => key === 'forwarded' ? dynamic : Reflect.get(object, key) as unknown });
  expect((proxy['forwarded'] as () => string)()).to.equal('dynamic');
  expect(Object.getOwnPropertyDescriptor(proxy, 'written')?.value).to.equal(1);
  Object.defineProperty(proxy, 'late', { configurable: true, value: 2 });
  expect(target['late']).to.equal(2);
  delete proxy['late'];
  expect('late' in target).to.equal(false);
});
