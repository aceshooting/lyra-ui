import { expect, fixture, html } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import { twoFrames } from '../../test/frames.js';
import { oncePerPage } from '../../test/once-per-page.js';

// Nothing in this file registers `lr-app-rail` up front: the rail is measured while only
// reservations.css styles it, then again once its definition arrived in this same page.
async function loadStylesheet(name: string): Promise<HTMLLinkElement> {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(`./${name}`, import.meta.url).href;
  const settled = new Promise<void>((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => reject(new Error(`Failed to load ${name}`)), { once: true });
  });
  document.head.append(link);
  await settled;
  return link;
}

it('reserves the rail width on a wide page and leaves a phone page to the content', async function () {
  oncePerPage(this);
  const viewport = { width: innerWidth, height: innerHeight };
  const links = [await loadStylesheet('tokens-root.css'), await loadStylesheet('reservations.css')];
  try {
    const page = await fixture<HTMLElement>(html`
      <div style="display: flex; inline-size: 100%">
        <lr-app-rail label="Main"><a href="#one">A first destination</a><a href="#two">Another destination</a></lr-app-rail>
        <main style="flex: 1; min-inline-size: 0">Content</main>
      </div>
    `);
    const main = page.querySelector('main')!;
    const offset = (): number => Math.round(main.getBoundingClientRect().left - page.getBoundingClientRect().left);
    const measure = async (): Promise<Record<string, number>> => {
      await setViewport({ width: 375, height: 800 });
      await twoFrames();
      const phone = offset();
      await setViewport({ width: 1100, height: 800 });
      await twoFrames();
      return { phone, wide: offset() };
    };
    expect(customElements.get('lr-app-rail') === undefined).to.equal(true);
    const reserved = await measure();
    await import('../components/lr-app-rail.js');
    await customElements.whenDefined('lr-app-rail');
    expect(reserved).to.deep.equal(await measure());
  } finally {
    for (const link of links) link.remove();
    await setViewport(viewport);
  }
});
