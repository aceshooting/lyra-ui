

export const GEOJSON_URL = 'https://example.test/zones.geojson';

export const FEATURE_COLLECTION = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-122.42, 37.77] },
      properties: {},
    },
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-122.5, 37.8] },
      properties: {},
    },
  ],
};

export const OriginalIntersectionObserver = window.IntersectionObserver;

export const testObservers = new WeakMap<Element, TestIntersectionObserver>();

export class TestIntersectionObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe(target: Element): void {
    testObservers.set(target, this);
  }

  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  reveal(target: Element): void {
    this.callback(
      [{ target, isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver
    );
  }
}

export function stubFetch(body: unknown, ok = true): void {
  (globalThis as { fetch: typeof fetch }).fetch = (() =>
    Promise.resolve(
      new Response(JSON.stringify(body), { status: ok ? 200 : 500 })
    )) as typeof fetch;
}
