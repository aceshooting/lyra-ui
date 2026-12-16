import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-icon.js';
import type { LyraIcon } from '../../lr-icon.js';
import { registerIconLibrary, unregisterIconLibrary } from './icon-library.js';

const SVG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path d="M0 0h2v2H0z"/></svg>')}`;

describe('lr-icon removed as its artwork appears', () => {
  before(() => registerIconLibrary('removed-sprite', { resolver: (name) => `/sprite.svg#${name}`, spriteSheet: true }));
  after(() => unregisterIconLibrary('removed-sprite'));

  for (const [kind, artwork, show] of [
    ['sprite', 'use', (el: LyraIcon) => { el.library = 'removed-sprite'; el.name = 'box'; }],
    ['fetched', 'path', (el: LyraIcon) => { el.src = SVG; }],
  ] as const) {
    it(`reports no load for a ${kind} icon, then loads it once it returns`, async () => {
      const root = await fixture<HTMLElement>(html`<div><lr-icon></lr-icon></div>`);
      const el = root.querySelector('lr-icon')!;
      let loads = 0;
      el.addEventListener('lr-load', () => { loads += 1; });
      let removed = false;
      const observer = new MutationObserver(() => {
        if (!el.shadowRoot!.querySelector(artwork)) return;
        observer.disconnect();
        el.remove();
        removed = true;
      });
      observer.observe(el.shadowRoot!, { childList: true, subtree: true });
      show(el);
      await waitUntil(() => removed, 'the artwork appeared');
      await el.updateComplete;
      expect(loads).to.equal(0);
      root.append(el);
      await waitUntil(() => loads === 1, 'the returned icon loads');
    });
  }
});
