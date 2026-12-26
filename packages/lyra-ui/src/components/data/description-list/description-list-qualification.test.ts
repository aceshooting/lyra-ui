import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { registerIconLibrary, unregisterIconLibrary } from '../../utility/icon/icon-library.js';
import { __clearIconResourceCacheForTesting } from '../../utility/icon/icon-resource.js';
import type { LyraIcon } from '../../lr-icon.js';
import type { LyraDescriptionList, LyraDescriptionListItem } from './description-list.class.js';
import '../../lr-description-list.js';

const LIBRARY = 'desc-list-peer-fail-lib';
const ITEMS: readonly LyraDescriptionListItem[] = [
  { label: 'Status', value: 'Active', icon: 'badge' },
  { label: 'Region', value: 'Europe' },
];

describe('<lr-description-list> optional peer failure qualification', () => {
  afterEach(() => {
    unregisterIconLibrary(LIBRARY);
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(undefined);
    clearDompurifyCache();
  });

  it('fails closed in composed lead icons without injecting SVG when the dompurify peer loader rejects', async () => {
    clearDompurifyCache();
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify peer unavailable')));
    registerIconLibrary(LIBRARY, {
      resolver: () => '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><script>window.__x=1</script></svg>',
      inlineSvg: true,
    });

    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraDescriptionList>(html`
        <lr-description-list icon-library=${LIBRARY} .items=${ITEMS}></lr-description-list>
      `);
      await el.updateComplete;
      const icon = el.shadowRoot!.querySelector<LyraIcon>('lr-icon')!;
      expect(icon !== null).to.equal(true);
      await waitUntil(() => icon.shadowRoot?.querySelector('[part="error"]') !== null, 'icon enters error fallback');
      expect(icon.shadowRoot!.querySelector('circle') === null).to.equal(true);
      expect(icon.shadowRoot!.querySelector('script') === null).to.equal(true);

      // The description list labels and values remain intact.
      const labels = [...el.shadowRoot!.querySelectorAll('[part="label"]')].map((node) => node.textContent?.trim());
      const values = [...el.shadowRoot!.querySelectorAll('[part="value"]')].map((node) => node.textContent?.trim());
      expect(labels).to.deep.equal(['Status', 'Region']);
      expect(values).to.deep.equal(['Active', 'Europe']);
    });
  });
});
