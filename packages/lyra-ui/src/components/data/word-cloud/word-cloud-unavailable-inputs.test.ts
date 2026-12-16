import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-word-cloud.js';
import type { LyraWordCloud } from '../../lr-word-cloud.js';

it('keeps its words when the legend cannot be read', async () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 3 }, { text: 'beta', weight: 1 }]}></lr-word-cloud>`);
  (el as { legend: unknown }).legend = proxy;
  await el.updateComplete;
  const words = [...el.shadowRoot!.querySelectorAll('[part~="word"]')].map((word) => word.textContent!.trim());
  expect(words.some((word) => word.includes('alpha'))).to.equal(true);
});
