import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-icon-button.js';
import { registerIconLibrary, unregisterIconLibrary } from '../../utility/icon/icon-library.js';
import type { LyraIconButton } from '../../lr-icon-button.js';

const PATH = 'M3 12h18M12 3v18';
const NEXT_PATH = 'M3 3l18 18';

it('renders a decorative path with the normal glyph size and button color', async () => {
  const el = await fixture<LyraIconButton>(html`
    <lr-icon-button path=${PATH} label="Expand"
      style="--lr-icon-size: 26px; --lr-icon-button-color: rgb(12, 34, 56)"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon')!;
  await icon.updateComplete;
  const svg = icon.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('viewBox')).to.equal('0 0 24 24');
  expect(svg.querySelector('path')?.getAttribute('d')).to.equal(PATH);
  expect(getComputedStyle(svg).stroke).to.equal('rgb(12, 34, 56)');
  expect(icon.getBoundingClientRect().width).to.equal(26);
  expect(icon.getBoundingClientRect().height).to.equal(26);
  expect(svg.getAttribute('aria-hidden')).to.equal('true');
  expect(el.shadowRoot!.querySelector('button')?.getAttribute('aria-label')).to.equal('Expand');
  await expect(el).to.be.accessible();
});

it('updates a path ahead of the built-in glyph and restores the glyph when cleared', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Close"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon')!;
  const data = () => icon.shadowRoot!.querySelector('path')?.getAttribute('d');
  await icon.updateComplete;
  const builtIn = data();
  expect(builtIn).to.be.a('string');

  el.path = NEXT_PATH;
  await el.updateComplete;
  await icon.updateComplete;
  expect(data()).to.equal(NEXT_PATH);

  el.path = '';
  await el.updateComplete;
  await icon.updateComplete;
  expect(data()).to.equal(builtIn);
  expect(icon.hasAttribute('path')).to.equal(false);
});

it('keeps registered library resolution ahead of path data and uses the path when the resolver has no source', async () => {
  const library = 'icon-button-path-test';
  registerIconLibrary(library, { spriteSheet: true, resolver: () => '#button-path-test-symbol' });
  try {
    const el = await fixture<LyraIconButton>(html`
      <lr-icon-button name="close" library=${library} path=${PATH} href="#details" label="Details"></lr-icon-button>
    `);
    const icon = el.shadowRoot!.querySelector('lr-icon')!;
    await waitUntil(() => Boolean(icon.shadowRoot?.querySelector('use')));
    expect(icon.shadowRoot!.querySelector('use')?.getAttribute('href')).to.match(/#button-path-test-symbol$/);
    expect(icon.shadowRoot!.querySelectorAll('path').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('a')?.getAttribute('aria-label')).to.equal('Details');

    registerIconLibrary(library, { resolver: () => '' });
    await waitUntil(() => icon.shadowRoot?.querySelector('path')?.getAttribute('d') === PATH);
  } finally {
    unregisterIconLibrary(library);
  }
});
