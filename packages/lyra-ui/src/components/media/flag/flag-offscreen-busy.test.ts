import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flag.js';
import type { LyraFlag } from '../../lr-flag.js';
import { TEST_FLAG_SRC } from '../../../../test/flag-fixtures.js';

describe('lr-flag outside the viewport', () => {
  it('reports no pending work until the image can start loading', async () => {
    const page = await fixture<HTMLElement>(html`<div>
      <div style="block-size: 20000px"></div>
      <lr-flag label="Test flag" .src=${TEST_FLAG_SRC}></lr-flag>
    </div>`);
    const flag = page.querySelector<LyraFlag>('lr-flag')!;
    const image = (): HTMLImageElement | null => flag.shadowRoot!.querySelector('img');
    await waitUntil(() => image() !== null, 'image rendered', { timeout: 5_000 });
    await waitUntil(() => flag.getAttribute('aria-busy') === 'false', 'idle while offscreen', { timeout: 5_000 });
    flag.scrollIntoView({ behavior: 'instant' });
    try {
      await waitUntil(() => image()!.complete, 'loads once visible', { timeout: 5_000 });
      await waitUntil(() => flag.getAttribute('aria-busy') === 'false', 'settled', { timeout: 5_000 });
      expect(image()!.getAttribute('src')).to.equal(TEST_FLAG_SRC);
    } finally {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  });
});

describe('lr-flag where visibility cannot be observed', () => {
  it('loads the image and reports it as pending until then', async () => {
    const original = window.IntersectionObserver;
    let refused = 0;
    window.IntersectionObserver = class { constructor() { refused += 1; throw new Error('observer refused'); } } as unknown as typeof IntersectionObserver;
    try {
      const flag = await fixture<LyraFlag>(html`<lr-flag label="Test flag"></lr-flag>`);
      const before: (string | null)[] = [];
      const observer = new MutationObserver((records) => before.push(...records.map(({ oldValue }) => oldValue)));
      observer.observe(flag, { attributeFilter: ['aria-busy'], attributeOldValue: true });
      flag.src = TEST_FLAG_SRC;
      await waitUntil(() => flag.getAttribute('aria-busy') === 'false' && !flag.loading, 'settled', { timeout: 5_000 });
      expect(flag.shadowRoot!.querySelector('img')!.getAttribute('src')).to.equal(TEST_FLAG_SRC);
      await waitUntil(() => before.includes('true'), 'busy was reported before the image had loaded');
      observer.disconnect();
      expect(refused).to.equal(1);
      flag.remove();
      expect(flag.isConnected).to.equal(false);
    } finally { window.IntersectionObserver = original; }
  });
});
