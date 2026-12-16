import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-icon.js';
import type { LyraIcon } from '../../lr-icon.js';
import { registerIconLibrary, unregisterIconLibrary } from './icon-library.js';

const inline = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path d="M0 0h2v2H0z"/></svg>';

afterEach(() => unregisterIconLibrary('conflicting-probe'));

it('reports a library that asks for both inline and sprite rendering, then recovers once it is replaced', async () => {
  registerIconLibrary('conflicting-probe', { resolver: () => inline, inlineSvg: true, spriteSheet: true });
  const el = document.createElement('lr-icon') as LyraIcon;
  el.library = 'conflicting-probe';
  el.name = 'box';
  const failed = oneEvent(el, 'lr-error');
  const root = await fixture<HTMLElement>(html`<div></div>`);
  root.append(el);
  expect((await failed).detail.error instanceof TypeError).to.equal(true);
  const loaded = oneEvent(el, 'lr-load');
  registerIconLibrary('conflicting-probe', { resolver: () => inline, inlineSvg: true });
  await loaded;
  expect(el.shadowRoot!.querySelector('path')!.getAttribute('d')).to.equal('M0 0h2v2H0z');
});
