import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import type { LyraDiagramViewer } from './diagram-viewer.class.js';
import '../../lr-diagram-viewer.js';

function maxTransitionSeconds(element: Element): number {
  return Math.max(
    ...getComputedStyle(element)
      .transitionDuration.split(',')
      .map((entry) => {
        const value = parseFloat(entry);
        return entry.trim().endsWith('ms') ? value / 1000 : value;
      }),
  );
}

describe('<lr-diagram-viewer> peer failure and reduced motion qualification', () => {
  afterEach(async () => {
    __setDompurifyImporterForTesting(undefined);
    clearDompurifyCache();
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('fails closed with a localized error and light-DOM announcement when the dompurify peer loader rejects', async () => {
    clearDompurifyCache();
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify peer unavailable')));

    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraDiagramViewer>(html`<lr-diagram-viewer></lr-diagram-viewer>`);
      const errorEvent = oneEvent(el, 'lr-render-error');
      el.code = 'flowchart TD\nA[Start] --> B[Done]';
      await errorEvent;
      await el.updateComplete;

      const errorPart = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]');
      expect(errorPart !== null).to.equal(true);
      expect(errorPart!.textContent!.trim().length).to.be.greaterThan(0);
      expect(errorPart!.textContent!).to.not.include('dompurify peer unavailable');
      expect(el.shadowRoot!.querySelector('[part="svg"] svg') === null).to.equal(true);
      expect(sinkTexts('assertive').some((text) => text.trim().length > 0)).to.equal(true);
    });
  });

  it('transitions the diagram surface by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraDiagramViewer>(
      html`<lr-diagram-viewer code=${'flowchart TD\nA[Start] --> B[Done]'}></lr-diagram-viewer>`,
    );
    await waitUntil(() => el.shadowRoot!.querySelector('[part="svg"]') !== null, 'diagram svg rendered');
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="svg"]')!;
    expect(maxTransitionSeconds(surface)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(surface)).to.equal(0);
  });
});
