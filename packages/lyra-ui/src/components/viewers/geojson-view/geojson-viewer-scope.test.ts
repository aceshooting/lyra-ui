import { expect, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraGeoJsonViewer } from './geojson-viewer.class.js';

describe('lr-geojson-viewer alone in a scoped registry', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  for (const source of ['src', 'data'] as const) {
    it(`shows its error for ${source} without an unhandled rejection`, async () => {
      const rejections: string[] = [];
      const reports: string[] = [];
      const report = console.error;
      console.error = (...args: unknown[]) => void reports.push(args.map(String).join(' '));
      const note = (event: PromiseRejectionEvent): void => { event.preventDefault(); rejections.push(String(event.reason)); };
      addEventListener('unhandledrejection', note);
      const collection = { type: 'FeatureCollection' as const, features: [] };
      const el = createScopedRegistry({ 'lr-geojson-viewer': LyraGeoJsonViewer }).createElement('lr-geojson-viewer') as unknown as LyraGeoJsonViewer;
      try {
        await captureConsoleWarnings(async () => {
          if (source === 'data') Object.assign(el, { data: collection });
          else el.src = `data:application/json,${encodeURIComponent(JSON.stringify(collection))}`;
          document.body.append(el);
          await waitUntil(() => el.shadowRoot?.querySelector('[part="error"]'), 'the missing map is reported', { timeout: 10_000 });
          await el.updateComplete;
          // wait-reason: the browser reports an unhandled rejection only after the task.
          await new Promise((resolve) => { setTimeout(resolve, 200); });
        });
        expect(rejections).to.deep.equal([]);
        expect(reports.every((text) => text.includes('<lr-geojson-viewer> needs <lr-')), reports.join('; ')).to.equal(true);
        expect(customElements.get('lr-skeleton') === undefined, 'nothing is registered for the page').to.equal(true);
      } finally {
        console.error = report;
        el.remove();
        removeEventListener('unhandledrejection', note);
      }
    });
  }
});
