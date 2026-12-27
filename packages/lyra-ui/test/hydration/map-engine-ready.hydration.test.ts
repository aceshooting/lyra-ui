import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraMap } from '../../src/components/lr-map.js';

/** The members a test replaces: the engine loader, and the update that waits for on-demand chunks. */
interface MapInternals {
  loadLibrary: () => Promise<unknown>;
  scheduleUpdate: () => unknown;
}

// The build compacts templates, so only the built element matches the server's template digests.
before(async function () {
  this.timeout(20_000); // The first import also loads the component graph.
  const built = '/dist/components/lr-map.js';
  await import(built);
});

for (const [outcome, loadLibrary] of [
  ['resolves without a module', () => Promise.resolve(undefined)],
  ['rejects', () => Promise.reject(new Error('missing engine'))],
  ['throws', () => { throw new Error('missing engine'); }],
] as const) {
  it(`adopts the server loading state when the engine loader ${outcome} before the hydrating update`, async () => {
    const server = await ssrStaticDocument(html`<lr-map label="Stations"></lr-map>`);
    const map = document.createElement('lr-map') as LyraMap;
    map.label = 'Stations';
    const root = map.attachShadow({ mode: 'open' });
    root.innerHTML = server.querySelector('lr-map')!.shadowRoot!.innerHTML;
    const base = root.querySelector('[part="base"]');
    expect(base?.querySelector('lr-skeleton') != null, 'the server renders the loading state').to.equal(true);

    const internals = map as unknown as MapInternals;
    internals.loadLibrary = loadLibrary;
    const scheduleUpdate = internals.scheduleUpdate;
    internals.scheduleUpdate = async function (this: MapInternals) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return scheduleUpdate.call(this);
    };
    document.body.append(map);
    try {
      await map.updateComplete;
      expect(root.querySelector('[part="base"]') === base, 'the server nodes are adopted').to.equal(true);
      await waitUntil(() => root.querySelector('[part="error"]') !== null, 'the engine result follows hydration');
      expect(root.querySelector('[part="base"]') === base, 'the later update keeps them').to.equal(true);
      expect(base!.getAttribute('aria-busy')).to.equal('false');
      expect(base!.querySelector('lr-skeleton') === null).to.equal(true);
    } finally {
      map.remove();
    }
  });
}
