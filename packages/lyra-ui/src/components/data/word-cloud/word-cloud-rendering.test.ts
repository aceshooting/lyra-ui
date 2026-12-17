import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-word-cloud.js';
import type { LyraWordCloud } from '../../lr-word-cloud.js';
import { MAX_FONT_SIZE_PX, MIN_SANE_FONT_SIZE } from './word-cloud-layout.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { mountWordCloud, WORDS } from '../../../../test/word-cloud-fixtures.js';

it('checks typography tokens after an out-of-band theme invalidation', async () => {
  const el = await mountWordCloud();
  let refreshes = 0;
  const originalRefresh = el.refreshTheme;
  el.refreshTheme = () => {
    refreshes += 1;
  };
  try {
    el.style.setProperty('--lr-font', 'monospace');
    invalidateLyraTheme(el);
    await aTimeout(0);
    expect(refreshes).to.equal(1);
  } finally {
    el.refreshTheme = originalRefresh;
  }
});

it('renders named color overrides in an optional legend', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud
    with-legend
    .words=${[{ text: 'alpha', weight: 1, color: 'rgb(1, 2, 3)' }]}
    .legend=${[{ label: 'Important', color: 'rgb(1, 2, 3)' }]}
  ></lr-word-cloud>`);
  await el.updateComplete;
  const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
  expect(legend.querySelector('[part="legend-label"]')!.textContent).to.equal('Important');
  expect(legend.querySelector('[part="legend-swatch"]')!.getAttribute('style')).to.contain('rgb(1, 2, 3)');
});

it('derives legend entries for grouped and explicitly colored words', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud
    with-legend
    .words=${[
      { text: 'alpha', weight: 2, group: 'Group A' },
      { text: 'beta', weight: 1, group: 'Group A' },
      { text: 'gamma', weight: 1, color: 'rgb(4, 5, 6)' },
    ]}
  ></lr-word-cloud>`);
  await el.updateComplete;
  expect(
    Array.from(el.shadowRoot!.querySelectorAll('[part="legend-label"]')).map((node) => node.textContent)
  ).to.deep.equal(['Group A', 'gamma']);
});

it('sizes the heaviest word larger than the lightest', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${WORDS} min-font-size="10" max-font-size="40"></lr-word-cloud>`
  );
  await el.updateComplete;
  const nodes = Array.from(el.shadowRoot!.querySelectorAll('[part="word"]'));
  const alpha = nodes.find((n) => n.textContent === 'alpha')!;
  const gamma = nodes.find((n) => n.textContent === 'gamma')!;
  expect(Number(alpha.getAttribute('font-size'))).to.be.greaterThan(Number(gamma.getAttribute('font-size')));
});

it('uses an explicit weight domain so comparable clouds share one input scale', async () => {
  const sharedDomain: [number, number] = [0, 200];
  const first = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      min-font-size="10"
      max-font-size="40"
      .domain=${sharedDomain}
      .words=${[
        { text: 'low-a', weight: 0 },
        { text: 'shared-a', weight: 50 },
        { text: 'high-a', weight: 100 },
      ]}
    ></lr-word-cloud>
  `);
  const second = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      min-font-size="10"
      max-font-size="40"
      .domain=${sharedDomain}
      .words=${[
        { text: 'low-b', weight: 0 },
        { text: 'shared-b', weight: 50 },
        { text: 'high-b', weight: 200 },
      ]}
    ></lr-word-cloud>
  `);
  const fontSize = (el: LyraWordCloud, text: string): number =>
    Number(
      Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find(
        (node) => node.textContent === text,
      )!.getAttribute('font-size'),
    );

  expect(fontSize(first, 'shared-a')).to.equal(fontSize(second, 'shared-b'));
});

it('leaves the weight domain unset by default and keeps data-derived scaling', async () => {
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      min-font-size="10"
      max-font-size="40"
      .words=${[
        { text: 'low', weight: 0 },
        { text: 'middle', weight: 50 },
        { text: 'high', weight: 100 },
      ]}
    ></lr-word-cloud>
  `);
  const middleSize = (): number =>
    Number(
      Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find(
        (node) => node.textContent === 'middle',
      )!.getAttribute('font-size'),
    );

  expect(el.domain).to.equal(undefined);
  expect(middleSize()).to.equal(25);

  el.domain = [0, 200];
  await el.updateComplete;
  expect(middleSize()).to.equal(17.5);

  el.domain = undefined;
  await el.updateComplete;
  expect(middleSize(), 'unsetting the opt-in restores data-derived scaling').to.equal(25);
});

it('reads the font-family/font-weight tokens once per relayout, not once per word', async () => {
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      style="inline-size: 80rem; block-size: 40rem"
      min-font-size="4"
      max-font-size="4"
    ></lr-word-cloud>
  `);
  const words = Array.from({ length: 20 }, (_, i) => ({ text: `w${i}`, weight: i + 1 }));

  const original = window.getComputedStyle;
  let calls = 0;
  window.getComputedStyle = ((...args: Parameters<typeof original>) => {
    calls++;
    return original(...args);
  }) as typeof window.getComputedStyle;
  try {
    el.words = words;
    await el.updateComplete;
  } finally {
    window.getComputedStyle = original;
  }

  // Regression: before caching, measureText() re-read both tokens per word
  // (up to 2 * 20 = 40 calls here); a fixed per-relayout cost stays a small
  // constant regardless of word count.
  expect(calls).to.be.lessThan(words.length);
  expect(el.shadowRoot!.querySelectorAll('[part="word"]')).to.have.lengthOf(words.length);
});

it('bounds huge finite font-size attributes before rendering', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud
      .words=${[{ text: 'bounded', weight: 1 }]}
      min-font-size="1e100"
      max-font-size="1e100"
    ></lr-word-cloud>`
  );
  await el.updateComplete;

  const word = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(Number(word.getAttribute('font-size'))).to.equal(MAX_FONT_SIZE_PX);
});

it('bounds huge finite font sizes assigned directly as properties', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = [{ text: 'bounded', weight: 1 }];
  el.minFontSize = Number.MAX_VALUE;
  el.maxFontSize = Number.MAX_VALUE;
  await el.updateComplete;

  const word = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(Number(word.getAttribute('font-size'))).to.equal(MAX_FONT_SIZE_PX);
});

it('clamps a negative/zero minFontSize to the minimum sane font size instead of NaN/non-positive output', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = [{ text: 'bounded', weight: 1 }];
  el.minFontSize = -5;
  await el.updateComplete;
  let word = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(Number(word.getAttribute('font-size'))).to.equal(MIN_SANE_FONT_SIZE);

  el.minFontSize = 0;
  await el.updateComplete;
  word = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(Number(word.getAttribute('font-size'))).to.equal(MIN_SANE_FONT_SIZE);
});

it('falls back to the default maxFontSize for a non-finite (NaN/Infinity) value instead of NaN output', async () => {
  // A single word always gets t=0 (weight === the only weight present), so its font-size reflects
  // minFontSize regardless of maxFontSize -- two differently-weighted words are needed so the
  // heaviest one (t=1) actually exercises the guarded maxFontSize value.
  const words = [
    { text: 'alpha', weight: 10 },
    { text: 'gamma', weight: 1 },
  ];
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = words;
  el.maxFontSize = Number.NaN;
  await el.updateComplete;
  let alpha = Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find((n) => n.textContent === 'alpha')!;
  expect(Number(alpha.getAttribute('font-size'))).to.equal(48); // DEFAULT_MAX_FONT_SIZE

  el.maxFontSize = Number.POSITIVE_INFINITY;
  await el.updateComplete;
  alpha = Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find((n) => n.textContent === 'alpha')!;
  expect(Number(alpha.getAttribute('font-size'))).to.equal(48);
});

it('renders every word with a finite, positive, in-range font-size for a reversed or all-invalid min/max pair', async () => {
  const words = [
    { text: 'alpha', weight: 10 },
    { text: 'beta', weight: 5 },
    { text: 'gamma', weight: 1 },
  ];

  for (const [minFontSize, maxFontSize] of [
    [40, 10], // reversed (min > max)
    [Number.NaN, Number.NaN],
    [-100, -1],
  ] as const) {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
    el.words = words;
    el.minFontSize = minFontSize;
    el.maxFontSize = maxFontSize;
    await el.updateComplete;

    const rendered = el.shadowRoot!.querySelectorAll('[part="word"]');
    expect(rendered.length).to.equal(3);
    for (const node of rendered) {
      const size = Number(node.getAttribute('font-size'));
      expect(Number.isFinite(size)).to.be.true;
      expect(size).to.be.greaterThan(0);
      expect(size).to.be.at.most(MAX_FONT_SIZE_PX);
      expect(node.getAttribute('font-size')).to.not.contain('NaN');
    }
  }
});

it('does not render a legend when with-legend is left at its default (unset regression)', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  expect(el.withLegend).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="legend"]')) == null).to.be.true;
});

it('colors words sharing a group the same, and differently from an ungrouped word', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud
      .words=${[
        { text: 'a', weight: 1, group: 'x' },
        { text: 'b', weight: 1, group: 'x' },
        { text: 'c', weight: 1 },
      ]}
    ></lr-word-cloud>`
  );
  await el.updateComplete;
  const nodes = Array.from(el.shadowRoot!.querySelectorAll('[part="word"]'));
  const a = nodes.find((n) => n.textContent === 'a')!;
  const b = nodes.find((n) => n.textContent === 'b')!;
  const c = nodes.find((n) => n.textContent === 'c')!;
  expect(a.getAttribute('fill')).to.equal(b.getAttribute('fill'));
  expect(a.getAttribute('fill')).to.not.equal(c.getAttribute('fill'));
});

it('honors an explicit per-word color over the palette', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'a', weight: 1, color: 'rgb(1, 2, 3)' }]}></lr-word-cloud>`
  );
  await el.updateComplete;
  const node = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(node.getAttribute('fill')).to.equal('rgb(1, 2, 3)');
});

it('never sets a rotate transform with the default no-rotation mode', async () => {
  const words = Array.from({ length: 10 }, (_, i) => ({ text: `w${i}`, weight: i + 1 }));
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      min-font-size="4"
      max-font-size="4"
      .words=${words}
    ></lr-word-cloud>
  `);
  await el.updateComplete;
  const rendered = el.shadowRoot!.querySelectorAll('[part="word"]');
  for (const node of rendered) {
    expect(node.getAttribute('transform')).to.be.null;
  }
});

it('renders a rotate transform when wordRotation is "mixed" and the word was placed rotated', async () => {
  const originalRandom = Math.random;
  try {
    Math.random = () => 0; // clears ROTATE_PROBABILITY's threshold every time -- forces rotated=true
    const el = await fixture<LyraWordCloud>(
      html`<lr-word-cloud word-rotation="mixed" .words=${[{ text: 'spin', weight: 1 }]}></lr-word-cloud>`
    );
    await el.updateComplete;
    const node = el.shadowRoot!.querySelector('[part="word"]')!;
    expect(node.getAttribute('transform')).to.match(/^rotate\(-90, [\d.]+, [\d.]+\)$/);
  } finally {
    Math.random = originalRandom;
  }
});

it('constrains its rendered SVG to a host-assigned height instead of overflowing', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud
    style="height: 128px; display: block;"
    .words=${[
      { text: 'alpha', weight: 10 },
      { text: 'beta', weight: 5 },
    ]}
  ></lr-word-cloud>`);
  await el.updateComplete;
  const hostRect = el.getBoundingClientRect();
  const svg = el.shadowRoot!.querySelector('svg') as SVGSVGElement;
  const svgRect = svg.getBoundingClientRect();
  expect(Math.round(svgRect.height)).to.equal(Math.round(hostRect.height));
});

it('contains long unbroken legend labels at a 320px allocation', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud
    style="inline-size: 320px;"
    with-legend
    .words=${[{ text: 'alpha', weight: 1, color: 'rgb(1, 2, 3)' }]}
    .legend=${[
      {
        label: 'ExtremelyLongUnbrokenLegendLabelThatMustRemainInsideTheAllocatedComponentWidth',
        color: 'rgb(1, 2, 3)',
      },
    ]}
  ></lr-word-cloud>`);
  await el.updateComplete;

  const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector('[part="legend-label"]') as HTMLElement;
  expect(legend.scrollWidth).to.be.at.most(legend.clientWidth);
  expect(label.getBoundingClientRect().right).to.be.at.most(legend.getBoundingClientRect().right);
});

it('relays out when the font-family theme token changes', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud
      .words=${[
        { text: 'alpha', weight: 5 },
        { text: 'beta', weight: 1 },
      ]}
    ></lr-word-cloud>`
  );
  await el.updateComplete;
  const before = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
  el.style.setProperty('--lr-font', 'monospace');
  el.words = [...el.words];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).to.not.equal(before);
});

it('calls refreshTheme() alone to re-measure and re-layout for font-family change', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud
      .words=${[
        { text: 'alpha', weight: 5 },
        { text: 'beta', weight: 1 },
      ]}
    ></lr-word-cloud>`
  );
  await el.updateComplete;
  const before = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
  el.style.setProperty('--lr-font', 'monospace');
  el.refreshTheme();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).to.not.equal(before);
});

it('keeps the palette on theme tokens so explicit dark themes are not overridden by the OS preference', async () => {
  const el = await mountWordCloud();
  el.style.setProperty('--lr-word-cloud-color-1', 'rgb(1, 2, 3)');
  el.refreshTheme();
  await el.updateComplete;
  const word = el.shadowRoot!.querySelector('[part="word"]') as SVGTextElement;
  expect(word.getAttribute('fill')).to.equal('rgb(1, 2, 3)');
});

it('inherits categorical palette hooks from an ancestor while direct host values still win', async () => {
  const wrapper = await fixture(html`
    <div style="--lr-word-cloud-color-1:rgb(4, 5, 6)">
      <lr-word-cloud .words=${WORDS}></lr-word-cloud>
    </div>
  `);
  const el = wrapper.querySelector('lr-word-cloud') as LyraWordCloud;
  await el.updateComplete;
  let word = el.shadowRoot!.querySelector('[part="word"]') as SVGTextElement;
  expect(word.getAttribute('fill')).to.equal('rgb(4, 5, 6)');

  el.style.setProperty('--lr-word-cloud-color-1', 'rgb(7, 8, 9)');
  el.refreshTheme();
  await el.updateComplete;
  word = el.shadowRoot!.querySelector('[part="word"]') as SVGTextElement;
  expect(word.getAttribute('fill')).to.equal('rgb(7, 8, 9)');
});

it('requests an update (not a relayout) for a palette-only theme invalidation', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  const viewBoxBefore = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
  let refreshes = 0;
  const originalRefresh = el.refreshTheme.bind(el);
  el.refreshTheme = () => {
    refreshes += 1;
    originalRefresh();
  };
  try {
    el.style.setProperty('--lr-word-cloud-color-1', 'rgb(9, 9, 9)');
    invalidateLyraTheme(el);
    await aTimeout(0);
    await el.updateComplete;
    expect(refreshes).to.equal(0);
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).to.equal(viewBoxBefore);
    const word = el.shadowRoot!.querySelector('[part="word"]') as SVGTextElement;
    expect(word.getAttribute('fill')).to.equal('rgb(9, 9, 9)');
  } finally {
    el.refreshTheme = originalRefresh;
  }
});

it('relayouts when scale changes on a mounted element without reassigning words', async () => {
  const words = [
    { text: 'alpha', weight: 100 },
    { text: 'mid', weight: 50 },
    { text: 'gamma', weight: 1 },
  ];
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${words} min-font-size="10" max-font-size="40"></lr-word-cloud>`
  );
  await el.updateComplete;
  const midNode = () =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).find((n) => n.textContent === 'mid')!;
  const linearSize = Number(midNode().getAttribute('font-size'));

  el.scale = 'sqrt';
  await el.updateComplete;
  expect(el.scale).to.equal('sqrt');
  const sqrtSize = Number(midNode().getAttribute('font-size'));
  expect(sqrtSize).to.not.equal(linearSize);
});

it('repairs unsupported scale and word-rotation attributes to the values in effect', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud scale="bogus" word-rotation="bogus" .words=${WORDS}></lr-word-cloud>`);
  await el.updateComplete;
  const state = () => [el.scale, el.getAttribute('scale'), el.wordRotation, el.getAttribute('word-rotation')];
  expect(state()).to.deep.equal(['linear', 'linear', 'none', 'none']);

  el.scale = 'sqrt';
  el.wordRotation = 'mixed';
  await el.updateComplete;
  expect(state()).to.deep.equal(['sqrt', 'sqrt', 'mixed', 'mixed']);

  el.setAttribute('scale', 'bogus');
  el.setAttribute('word-rotation', 'bogus');
  await el.updateComplete;
  expect(state()).to.deep.equal(['linear', 'linear', 'none', 'none']);

  el.scale = 'sqrt';
  el.scale = 'bogus' as never;
  el.wordRotation = 'bogus' as never;
  await el.updateComplete;
  expect(state()).to.deep.equal(['linear', 'linear', 'none', 'none']);
});

it('measures text and reads tokens through its owner document after adoption into an iframe', async () => {
  const el = await mountWordCloud();
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const used = { canvases: 0, styleReads: 0 };
  const createElement = frameDocument.createElement;
  frameDocument.createElement = function (this: Document, ...args: Parameters<Document['createElement']>) {
    if (args[0] === 'canvas') used.canvases++;
    return Reflect.apply(createElement, this, args);
  } as Document['createElement'];
  const getComputedStyle = frameWindow.getComputedStyle;
  frameWindow.getComputedStyle = ((...args: Parameters<Window['getComputedStyle']>) => {
    used.styleReads++;
    return Reflect.apply(getComputedStyle, frameWindow, args);
  }) as Window['getComputedStyle'];
  try {
    frameDocument.body.append(el);
    el.words = [...WORDS];
    await el.updateComplete;
    expect({ canvas: used.canvases > 0, styleReads: used.styleReads > 0 }).to.deep.equal({ canvas: true, styleReads: true });
  } finally {
    el.remove();
    iframe.remove();
  }
});

describe('legibility floor in a narrow host', () => {
  const MANY = Array.from({ length: 24 }, (_, index) => ({ text: `entry${index}`, weight: 24 - index }));

  async function narrow(style: string): Promise<{ el: LyraWordCloud; svg: SVGSVGElement; natural: number; smallest: number }> {
    const holder = await fixture<HTMLDivElement>(
      html`<div style="inline-size:120px"><lr-word-cloud style=${style} .words=${MANY} min-font-size="12" max-font-size="40"></lr-word-cloud></div>`
    );
    const el = holder.querySelector('lr-word-cloud') as LyraWordCloud;
    await el.updateComplete;
    const svg = el.shadowRoot!.querySelector('svg')!;
    const natural = svg.viewBox.baseVal.width;
    const smallest = Math.min(...Array.from(el.shadowRoot!.querySelectorAll('[part="word"]')).map((node) => Number(node.getAttribute('font-size'))));
    return { el, svg, natural, smallest };
  }

  it('keeps the smallest word near its configured size and scrolls instead of shrinking the cloud', async () => {
    const { el, svg, natural, smallest } = await narrow('');
    expect(natural, 'the natural layout is wider than the host').to.be.greaterThan(120);
    const rendered = svg.getBoundingClientRect().width;
    // Default floor: no word renders below 10px (or its own configured size when that is smaller).
    expect(smallest * (rendered / natural)).to.be.at.least(Math.min(10, smallest) - 0.5);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
  });

  it('lets the floor token disable the guarantee', async () => {
    const { svg, natural, smallest } = await narrow('--lr-word-cloud-legible-font-size: 0px');
    const rendered = svg.getBoundingClientRect().width;
    expect(rendered).to.be.at.most(121);
    expect(smallest * (rendered / natural)).to.be.lessThan(10);
  });

  it('does not constrain a host that already fits the natural layout', async () => {
    const holder = await fixture<HTMLDivElement>(
      html`<div style="inline-size:2000px"><lr-word-cloud .words=${MANY}></lr-word-cloud></div>`
    );
    const el = holder.querySelector('lr-word-cloud') as LyraWordCloud;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth);
  });
});
