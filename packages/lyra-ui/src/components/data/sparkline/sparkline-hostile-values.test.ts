import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';

describe('hostile values arrays', () => {
  const label = (el: LyraSparkline) => el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label');

  it('renders the empty state for a revoked proxy instead of throwing from render', async () => {
    const { proxy, revoke } = Proxy.revocable([1, 2, 3], {});
    revoke();
    // Assigned directly: the test template helper itself would read the revoked proxy.
    const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
    el.values = proxy as unknown as number[];
    await el.updateComplete;
    expect(label(el)).to.equal('No data');
    expect(el.shadowRoot!.querySelector('[part="line"]') === null).to.equal(true);
  });

  it('skips accessor-backed and throwing elements without invoking them', async () => {
    let reads = 0;
    const values = [1, 2, 3];
    Object.defineProperty(values, '1', { get() { reads++; throw new Error('hostile'); } });
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${values}></lr-sparkline>`);
    expect(reads).to.equal(0);
    expect(label(el)).to.equal('Trend of 2 values, last 3');
  });

  it('never reads inherited prototype values through array holes', async () => {
    // A scoped prototype, so no other array on the page sees the inherited index.
    // eslint-disable-next-line no-sparse-arrays
    const values = [1, , 3] as number[];
    Object.setPrototypeOf(values, Object.create(Array.prototype, { 1: { value: 99 } }));
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${values}></lr-sparkline>`);
    expect(label(el)).to.equal('Trend of 2 values, last 3');
  });
});

describe('generated last-value formatting', () => {
  const label = (el: LyraSparkline) => el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label');

  it('announces a negative-zero final value as zero', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${[1, -0]}></lr-sparkline>`);
    expect(label(el)).to.equal('Trend of 2 values, last 0');
  });

  it('announces a final value below the fraction-digit cap in scientific notation', async () => {
    const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${[1, 1e-22]}></lr-sparkline>`);
    expect(label(el)).to.equal('Trend of 2 values, last 1E-22');
  });
});
