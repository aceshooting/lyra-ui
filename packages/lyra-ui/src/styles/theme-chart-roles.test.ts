import { expect, fixture, html } from '@open-wc/testing';

import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import type { LyraLiteChart } from '../components/lr-lite-chart.js';

const links: HTMLLinkElement[] = [];
let probe: HTMLSpanElement;

/** The colour a value resolves to in light DOM. */
function paint(value: string): string {
  probe.style.color = value;
  return getComputedStyle(probe).color;
}

const rootRole = (name: string) => paint(`var(${name}, rgb(1, 2, 3))`);

before(async () => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../theme.css', import.meta.url).href;
  await new Promise<void>((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => reject(new Error('theme.css failed to load')), { once: true });
    document.head.append(link);
  });
  links.push(link);
  // Register after the stylesheet applies, so the runtime adopts no layer copy of its own.
  await import('../components/lr-lite-chart.js');
  probe = document.createElement('span');
  document.body.append(probe);
});

after(() => {
  for (const link of links) link.remove();
  probe.remove();
  document.documentElement.removeAttribute('data-lr-mode');
});

describe('chart colour roles at document scope', () => {
  it('declares every chart role on the root, matching what a chart host resolves', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>`);
    for (const name of ['--lr-color-chart-1', '--lr-color-chart-2', '--lr-color-chart-8', '--lr-color-chart-sequential-1', '--lr-color-chart-diverging-3']) {
      expect(getComputedStyle(document.documentElement).getPropertyValue(name).trim(), name).not.to.equal('');
      expect(rootRole(name), name).not.to.equal('rgb(1, 2, 3)');
      expect(rootRole(name), name).to.equal(paint(getComputedStyle(chart).getPropertyValue(name)));
    }
  });

  it('follows dark mode and forced colours', async () => {
    document.documentElement.setAttribute('data-lr-mode', 'light');
    const light = rootRole('--lr-color-chart-2');
    document.documentElement.setAttribute('data-lr-mode', 'dark');
    const dark = rootRole('--lr-color-chart-2');
    expect(dark).not.to.equal('rgb(1, 2, 3)');
    expect(dark).not.to.equal(light);
    document.documentElement.removeAttribute('data-lr-mode');

    if (!(await enterForcedColors())) return;
    try {
      expect(rootRole('--lr-color-chart-2')).to.equal(paint('LinkText'));
    } finally {
      await setForcedColors('none');
    }
  });
});
