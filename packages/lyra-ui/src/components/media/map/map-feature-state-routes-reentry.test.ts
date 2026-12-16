import { expect } from '@open-wc/testing';
import { MapFeatureStateRoutes, type MapFeatureStateRoute } from './map-feature-state-routes.js';

const route = (extra: Partial<MapFeatureStateRoute> = {}): MapFeatureStateRoute =>
  ({ origin: 'data-layer', source: 'roads', nativeSource: 'native', identity: 0, ...extra });
const target = { source: 'roads', id: 1 };
/** A target whose descriptors run `action` while they are inspected. */
const hostile = (action: () => void): object => new Proxy({ ...target }, {
  getOwnPropertyDescriptor(object, key) { action(); return Reflect.getOwnPropertyDescriptor(object, key); },
});

describe('map feature-state routes re-entry', () => {
  it('discards reads and writes whose input changes the routes while it is inspected', () => {
    const routes = new MapFeatureStateRoutes();
    routes.configure([route()]);
    routes.set(target, { selected: true });
    const cancelling = hostile(() => routes.cancel());
    expect(routes.resolve(cancelling)).to.equal(undefined);
    expect(routes.get(cancelling)).to.equal(undefined);
    expect(routes.set(cancelling, { selected: false }).accepted).to.equal(false);
    expect(routes.remove(cancelling).accepted).to.equal(false);
    expect(routes.remove({ source: 'unknown', id: 1 }).accepted).to.equal(false);
    expect(routes.get(target)).to.deep.equal({ selected: true });
    routes.dispose();
  });

  it('reports disposal, not bad input, when an input disposes the routes and then throws', () => {
    const routes = new MapFeatureStateRoutes();
    routes.configure([route()]);
    const result = routes.set(target, new Proxy({}, { ownKeys() { routes.dispose(); throw new Error('gone'); } }));
    expect(result.accepted).to.equal(false);
    expect(routes.resolve(target)).to.equal(undefined);
    expect(routes.configure([route()])).to.deep.equal({ accepted: false, code: 'disposed' });
    expect(routes.refreshNative('data-layer', 'native')).to.deep.equal({ accepted: false, code: 'disposed' });
  });

  it('keeps each source state apart when one is remapped and another refreshed or removed', () => {
    const routes = new MapFeatureStateRoutes();
    const rails = route({ source: 'rails', nativeSource: 'native-rails' });
    routes.configure([route(), rails]);
    routes.set(target, { selected: true });
    routes.set({ source: 'rails', id: 1 }, { hover: true });
    expect(routes.refreshNative('data-layer', 'native').accepted).to.equal(true);
    expect(routes.refreshNative('data-layer', 'native-rails').accepted).to.equal(true);
    expect(routes.configure([route({ nativeSource: 'remapped' })]).accepted).to.equal(true);
    expect(routes.get(target)).to.deep.equal({ selected: true });
    expect(routes.get({ source: 'rails', id: 1 })).to.equal(undefined);
    routes.dispose();
  });
});
