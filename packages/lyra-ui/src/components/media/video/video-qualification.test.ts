import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { panoramaEnvironment, panoramaLoader } from '../../../internal/media-panorama.js';
import type { LyraVideo } from './video.class.js';
import '../../lr-video.js';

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

describe('<lr-video> peer failure and reduced motion qualification', function () {
  this.timeout(20000);
  const originalAvailable = panoramaEnvironment.available;
  const urls: string[] = [];

  afterEach(async () => {
    panoramaEnvironment.available = originalAvailable;
    panoramaLoader.override(undefined);
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('falls back to flat media with localized feedback when the optional panorama peer loader rejects', async () => {
    panoramaEnvironment.available = () => true;
    panoramaLoader.override(() => Promise.reject(new Error('panorama peer unavailable')));

    const response = await fetch(new URL('../media-card/fixtures/sample.mp4', import.meta.url));
    expect(response.ok).to.equal(true);
    const url = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: 'video/mp4' }));
    urls.push(url);

    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraVideo>(html`
        <lr-video projection="equirectangular" engine="webgl" controls="full"></lr-video>
      `);
      const fallback = oneEvent(el, 'lr-engine-fallback');
      el.src = url;
      const event = (await fallback) as CustomEvent<{ from: string; to: string; reason: string }>;
      expect(event.detail.to).to.equal('builtin');
      expect(['unavailable', 'error']).to.include(event.detail.reason);

      await waitUntil(
        () => (el.shadowRoot!.querySelector('[part="panorama-notice"]')?.textContent?.trim().length ?? 0) > 0,
        'localized panorama fallback notice rendered',
      );
      expect(el.shadowRoot!.querySelector('[part="panorama-notice"]')!.textContent!).to.not.include('panorama peer unavailable');
      expect(el.getVideoElement() !== undefined).to.equal(true);
    });
  });

  it('transitions control buttons by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraVideo>(html`<lr-video controls="full" title="Demo"></lr-video>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="controls"] button')!;
    expect(maxTransitionSeconds(button)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(button)).to.equal(0);
  });
});
