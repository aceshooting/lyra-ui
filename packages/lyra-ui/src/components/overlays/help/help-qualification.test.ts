import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { registerIconLibrary, unregisterIconLibrary } from '../../utility/icon/icon-library.js';
import { __clearIconResourceCacheForTesting } from '../../utility/icon/icon-resource.js';
import type { LyraIcon } from '../../lr-icon.js';
import type { LyraHelp } from './help.class.js';
import '../../lr-help.js';

const LIBRARY = 'help-peer-fail-lib';

describe('<lr-help> peer failure and narrow allocation qualification', () => {
  afterEach(() => {
    unregisterIconLibrary(LIBRARY);
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(undefined);
    clearDompurifyCache();
  });

  it('fails closed in its composed icon without injecting SVG when the dompurify peer loader rejects', async () => {
    clearDompurifyCache();
    __clearIconResourceCacheForTesting();
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify peer unavailable')));
    registerIconLibrary(LIBRARY, {
      resolver: () => '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><script>window.__help=1</script></svg>',
      inlineSvg: true,
    });

    let el: LyraHelp | undefined;
    try {
      await captureConsoleWarnings(async () => {
        el = await fixture<LyraHelp>(html`
          <lr-help label="Billing help" icon="info" library=${LIBRARY}>
            Invoices finalize on the first business day.
          </lr-help>
        `);
        await el.updateComplete;
        const iconButton = el.shadowRoot!.querySelector('lr-icon-button')!;
        await (iconButton as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
        const icon = iconButton.shadowRoot!.querySelector<LyraIcon>('lr-icon')!;
        expect(icon !== null).to.equal(true);
        await waitUntil(() => icon.shadowRoot?.querySelector('[part="error"]') !== null, 'icon enters error fallback');
        expect(icon.shadowRoot!.querySelector('circle') === null).to.equal(true);
        expect(icon.shadowRoot!.querySelector('script') === null).to.equal(true);

        // The help disclosure still opens and displays its explanation cleanly.
        await el.show();
        expect(el.open).to.equal(true);
        await el.hide();
      });
    } finally {
      // Detach before afterEach unregisters the library so the live subscription does not re-render.
      el?.remove();
    }
  });

  it('keeps trigger and opened explanation popover bounded inside a 320px narrow layout', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-help label="Quota help">
          Usage resets at midnight UTC and includes API calls, webhooks, and scheduled jobs.
        </lr-help>
      </div>
    `);
    const el = wrap.querySelector<LyraHelp>('lr-help')!;
    await el.updateComplete;
    expect(wrap.scrollWidth).to.be.at.most(320 + 1);

    await el.show();
    const popover = el.shadowRoot!.querySelector('[part~="popover"]')!;
    const popup = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]');
    expect(popup !== null).to.equal(true);
    expect(popup!.getBoundingClientRect().width).to.be.at.most(window.innerWidth + 1);
    await el.hide();
  });
});
