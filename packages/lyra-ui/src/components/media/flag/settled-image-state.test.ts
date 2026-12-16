import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import type { LyraFlagUrlResolver } from '../../lr-flag.js';
import { setFlagUrlResolver } from '../../lr-flag.js';
import { registerLyraFlagPeer } from './flag-peer.js';
import '../../lr-animated-image.js';

const VALID = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const BROKEN = 'data:image/png;base64,not-a-valid-png';

/** Every image reports that it finished without natural dimensions, as an engine does for a broken
 *  image and for an SVG that declares none; only `decode()` still tells them apart. */
async function withUnsizedImages(run: () => Promise<void>): Promise<void> {
  const prototype = HTMLImageElement.prototype;
  const values = { complete: true, naturalWidth: 0, naturalHeight: 0 };
  const originals = Object.keys(values).map((key) => [key, Object.getOwnPropertyDescriptor(prototype, key)!] as const);
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(prototype, key, { configurable: true, get: () => value });
  }
  try { await run(); }
  finally { for (const [key, descriptor] of originals) Object.defineProperty(prototype, key, descriptor); }
}

it('lr-animated-image settles an already finished image without dimensions by decoding it', async () => {
  await withUnsizedImages(async () => {
    const events: string[] = [];
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    for (const type of ['lr-load', 'lr-error']) host.addEventListener(type, (event) => events.push(event.type));
    for (const [src, expected] of [[VALID, 'lr-load'], [BROKEN, 'lr-error']] as const) {
      events.length = 0;
      const el = document.createElement('lr-animated-image');
      el.alt = 'Frame';
      el.src = src;
      host.replaceChildren(el);
      await waitUntil(() => events.length > 0, `${expected} never fired`);
      await aTimeout(0);
      expect(events).to.deep.equal([expected]);
    }
  });
});

it('lr-flag settles an already finished image without dimensions by decoding it', async () => {
  await withUnsizedImages(async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    for (const src of [VALID, BROKEN]) {
      const el = document.createElement('lr-flag');
      el.label = 'Flag';
      el.src = src;
      host.replaceChildren(el);
      await waitUntil(() => el.hasUpdated && !el.loading, 'the flag never settled');
      await el.updateComplete;
      const image = el.shadowRoot!.querySelector('[part="image"]');
      expect(image !== null && !image.hasAttribute('hidden')).to.equal(src === VALID);
    }
  });
});

it('lr-flag warns about a resolver rejection even when its reason has no text', async () => {
  const unprintable: unknown = Object.create(null);
  const rejecting: LyraFlagUrlResolver = () => new Promise((_resolve, reject) => { reject(unprintable as Error); });
  setFlagUrlResolver(rejecting);
  try {
    const warnings = await captureDevWarnings(async () => {
      const el = document.createElement('lr-flag');
      el.country = 'fr';
      const host = await fixture<HTMLDivElement>(html`<div></div>`);
      host.append(el);
      await waitUntil(() => !el.loading && el.hasUpdated, 'the rejection never settled');
      await aTimeout(0);
    });
    expect(warnings.some((warning) => warning.includes('"fr"') && warning.includes('an unprintable rejection'))).to.equal(true);
  } finally {
    setFlagUrlResolver(registerLyraFlagPeer());
  }
});
