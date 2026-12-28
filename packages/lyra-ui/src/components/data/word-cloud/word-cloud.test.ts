import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html } from '@open-wc/testing';
import { render, type TemplateResult } from 'lit';
import '../../lr-word-cloud.js';
import type { LyraWordCloud } from '../../lr-word-cloud.js';
import { MAX_WORDS } from './word-cloud-layout.js';
import { keydown, mountWordCloud, svgEl, WORDS } from '../../../../test/word-cloud-fixtures.js';

async function captureWarnings(work: () => Promise<void>): Promise<string[]> {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
  try {
    await work();
  } finally {
    console.warn = originalWarn;
  }
  return warnings;
}

it('rejects url and declaration-breaking word and legend paint values', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend></lr-word-cloud>`);
  el.words = [{ text: 'unsafe', weight: 1, color: 'url("data:image/svg+xml,<svg/>")' }];
  el.legend = [{ label: 'Unsafe', color: 'red;position:fixed' }];
  await el.updateComplete;
  const word = el.shadowRoot!.querySelector('[part="word"]')!;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  expect(word.getAttribute('fill')).to.not.contain('url(');
  expect(swatch.style.position).to.equal('');
  expect(swatch.style.backgroundColor).to.equal('transparent');

  el.words = [{ text: 'safe', weight: 1, color: 'var(--lr-color-brand)' }];
  el.legend = [{ label: 'Safe', color: '#123456' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="word"]')!.getAttribute('fill')).to.equal('var(--lr-color-brand)');
});

it('renders one labeled [part="word"] per word, as a single tab stop on [part="svg"]', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = WORDS;
  await el.updateComplete;

  const rendered = el.shadowRoot!.querySelectorAll('[part="word"]');
  expect(rendered).to.have.length(3);
  const texts = Array.from(rendered).map((n) => n.textContent);
  expect(texts).to.have.members(['alpha', 'beta', 'gamma']);
  for (const node of rendered) {
    expect(node.getAttribute('tabindex')).to.be.null;
  }
  expect(svgEl(el).getAttribute('tabindex')).to.equal('0');
  expect(svgEl(el).getAttribute('role')).to.equal('application');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Word cloud of 3 words');
  expect(svgEl(el).getAttribute('aria-describedby')).to.equal(null);
  expect(el.getAttribute('role')).to.be.null;
  expect(el.getAttribute('aria-label')).to.be.null;
});

it('resolves a host-authored aria-describedby onto the svg role owner (regression)', async () => {
  const wrapper = (await fixture(html`
    <div>
      <span id="external-word-cloud-note">External note</span>
      <lr-word-cloud aria-describedby="external-word-cloud-note" .words=${WORDS}></lr-word-cloud>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-word-cloud') as LyraWordCloud;
  await el.updateComplete;
  const external = wrapper.querySelector('#external-word-cloud-note')!;
  const svg = svgEl(el) as SVGSVGElement & { ariaDescribedByElements?: Element[] | null };
  if (Reflect.has(svg, 'ariaDescribedByElements')) {
    const ids = (svg.ariaDescribedByElements ?? []).map((element) => element.id);
    expect(ids).to.include('external-word-cloud-note');
    expect(svg.ariaDescribedByElements?.includes(external)).to.equal(true);
  } else {
    expect(svg.getAttribute('aria-describedby') ?? '').to.contain('external-word-cloud-note');
  }
});

it('shows a "No data" placeholder and no word nodes when words is empty', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="word"]')).to.have.length(0);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('puts the composite role and generated word count on the focusable SVG only', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  expect(el.getAttribute('role')).to.be.null;
  expect(el.getAttribute('aria-label')).to.be.null;
  expect(svgEl(el).getAttribute('role')).to.equal('application');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Word cloud of 3 words');
});

it('forwards an authored host aria-label to the focusable SVG semantic owner', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud role="img" aria-label="Custom" .words=${WORDS}></lr-word-cloud>`
  );
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-label')).to.equal('Custom');
  expect(svgEl(el).getAttribute('role')).to.equal('application');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Custom');

  el.words = [{ text: 'fresh', weight: 1 }];
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-label')).to.equal('Custom');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Custom');
  await expect(el).to.be.accessible();
});

it('uses host aria-label presence, including empty, and restores the localized generated name on removal', async () => {
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud
      .strings=${{
        wordCloud: { one: 'Nuage de {count} mot', other: 'Nuage de {count} mots' },
      }}
      .words=${WORDS}
    ></lr-word-cloud>
  `);
  await el.updateComplete;
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Nuage de 3 mots');

  el.setAttribute('aria-label', 'Late custom');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Late custom');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Late custom');

  el.setAttribute('aria-label', 'Changed custom');
  await el.updateComplete;
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Changed custom');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(svgEl(el).getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.be.null;
  expect(svgEl(el).getAttribute('role')).to.equal('application');
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Nuage de 3 mots');
});

it('singularizes the aria-label for exactly one word', async () => {
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'solo', weight: 1 }]}></lr-word-cloud>`
  );
  await el.updateComplete;
  expect(svgEl(el).getAttribute('aria-label')).to.equal('Word cloud of 1 word');
});

it('renders at most MAX_WORDS words even when given more', async () => {
  const words = Array.from({ length: MAX_WORDS + 10 }, (_, i) => ({ text: `w${i}`, weight: i }));
  let el!: LyraWordCloud;
  const warnings = await captureWarnings(async () => {
    el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${words}></lr-word-cloud>`);
    await el.updateComplete;
  });
  expect(warnings.join('\n')).to.include('10 word(s)');
  expect(el.shadowRoot!.querySelectorAll('[part="word"]')).to.have.length(MAX_WORDS);
});

it('clone-owns and freezes readonly word, palette and legend snapshots', async () => {
  const sourceWord = { text: 'original', weight: 3, group: 'group' };
  const sourceWords = [sourceWord];
  const sourcePalette = ['rgb(1, 2, 3)'];
  const sourceLegend = [{ label: 'Original legend', color: 'rgb(1, 2, 3)' }];
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = sourceWords;
  el.palette = sourcePalette;
  el.legend = sourceLegend;

  sourceWord.text = 'mutated';
  sourceWords.push({ text: 'late', weight: 1, group: 'group' });
  sourcePalette[0] = 'red';
  sourceLegend[0]!.label = 'mutated';
  await el.updateComplete;

  expect(el.words.map((word) => word.text)).to.deep.equal(['original']);
  expect(el.palette).to.deep.equal(['rgb(1, 2, 3)']);
  expect(el.legend.map((item) => item.label)).to.deep.equal(['Original legend']);
  expect(Object.isFrozen(el.words)).to.be.true;
  expect(Object.isFrozen(el.words[0]!)).to.be.true;
  expect(Object.isFrozen(el.palette!)).to.be.true;
  expect(Object.isFrozen(el.legend)).to.be.true;
  expect(Object.isFrozen(el.legend[0]!)).to.be.true;
});

it('retains valid partial data while rejecting malformed records and hostile getters', async () => {
  const hostileWord = { text: 'hostile' } as { text: string; weight?: number };
  Object.defineProperty(hostileWord, 'weight', { get: () => { throw new Error('hostile weight'); } });
  const hostileLegend = { label: 'hostile' } as { label: string; color?: string };
  Object.defineProperty(hostileLegend, 'color', { get: () => { throw new Error('hostile color'); } });
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend></lr-word-cloud>`);

  const warnings = await captureWarnings(async () => {
    el.words = [null, 'not-a-record', hostileWord, { text: 'valid', weight: 2 }, { text: 'finite', weight: Infinity }] as never;
    el.legend = [null, hostileLegend, { label: 'Valid legend', color: '#123456' }] as never;
    await el.updateComplete;
  });
  expect(warnings).to.deep.equal([
    '<lr-word-cloud> could not place 3 word(s) (blank text, over the 150-word cap, or the layout search was exhausted) -- they were dropped, not rendered.',
  ]);

  expect(el.words.map((word) => word.text)).to.deep.equal(['valid', 'finite']);
  expect(el.words.map((word) => word.weight)).to.deep.equal([2, 0]);
  expect(el.legend.map((item) => item.label)).to.deep.equal(['Valid legend']);
  expect(el.shadowRoot!.querySelector('[part="word"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="legend-label"]')!.textContent).to.equal('Valid legend');

  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  el.words = proxy as never;
  el.legend = { length: 1 } as never;
  await el.updateComplete;
  expect(el.words).to.deep.equal([]);
  expect(el.legend).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('bounds per-item text and explicit legend nodes with visible localized disclosures', async () => {
  const hugeText = 'x'.repeat(1_000_000);
  const legend = Array.from({ length: 10_000 }, (_, index) => ({
    label: `${index}-${'l'.repeat(400)}`,
    color: '#123456',
  }));
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend></lr-word-cloud>`);
  el.words = [{ text: hugeText, weight: 1 }];
  el.legend = legend;
  await el.updateComplete;

  const wordText = el.shadowRoot!.querySelector('[part="word"]')!.textContent!;
  expect(wordText.length).to.be.at.most(256);
  expect(wordText.endsWith('…')).to.be.true;
  const legendLabels = [...el.shadowRoot!.querySelectorAll('[part="legend-label"]')];
  expect(legendLabels.length).to.be.at.most(100);
  expect(legendLabels.every((label) => (label.textContent?.length ?? 0) <= 256)).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="limit"]')).to.exist;
  expect(svgEl(el).getAttribute('aria-describedby')).to.equal('word-limit');
  const legendLimit = el.shadowRoot!.querySelector('[part="legend-limit"]')!;
  expect(legendLimit.textContent).to.include('10,000');
  expect(el.shadowRoot!.querySelector('[part="legend"]')!.getAttribute('aria-describedby')).to.equal('legend-limit');
});

it('is accessible with words rendered', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${WORDS}></lr-word-cloud>`);
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible with no data', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('announces the count of words actually rendered, not the raw input count', async () => {
  let el!: LyraWordCloud;
  const warnings = await captureWarnings(async () => {
    el = await fixture<LyraWordCloud>(
      html`<lr-word-cloud
        .words=${[
          { text: '', weight: 1 },
          { text: 'ok', weight: 2 },
        ]}
      ></lr-word-cloud>`
    );
    await el.updateComplete;
  });
  expect(warnings.join('\n')).to.include('1 word(s)');
  expect(svgEl(el).getAttribute('aria-label')).to.include('1 word');
  expect(svgEl(el).getAttribute('aria-describedby')).to.equal('word-limit');
});

it('warns only once when the same omitted-word count recurs on one instance', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  const warnings = await captureWarnings(async () => {
    el.words = [{ text: '', weight: 1 }, { text: 'kept', weight: 2 }];
    await el.updateComplete;
    el.words = [{ text: '   ', weight: 3 }, { text: 'fresh', weight: 4 }];
    await el.updateComplete;
  });

  expect(warnings.filter((warning) => warning.includes('1 word(s)'))).to.have.length(1);
});

it("selects the wordCloud aria-label's plural form from the locale's category for the word count", async () => {
  const strings = { wordCloud: { one: 'one {count}', few: 'few {count}', many: 'many {count}', other: 'other {count}' } };
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud locale="ru" .strings=${strings} .words=${WORDS}></lr-word-cloud>`);
  await el.updateComplete;
  expect(WORDS.length).to.equal(3);
  expect(svgEl(el).getAttribute('aria-label')).to.equal('few 3');
});

it('defaults to English "word"/"words" when no strings override is set', async () => {
  const el = await mountWordCloud();
  await el.updateComplete;
  expect(svgEl(el).getAttribute('aria-label')).to.equal(`Word cloud of ${WORDS.length} words`);
});

it('drops a word record whose text field is not a string, keeping valid neighbors', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  const warnings = await captureWarnings(async () => {
    el.words = [{ text: 123, weight: 1 }, { text: 'valid', weight: 2 }] as never;
    await el.updateComplete;
  });
  expect(warnings).to.deep.equal([
    '<lr-word-cloud> could not place 1 word(s) (blank text, over the 150-word cap, or the layout search was exhausted) -- they were dropped, not rendered.',
  ]);
  expect(el.words.map((w) => w.text)).to.deep.equal(['valid']);
});

it('normalizes an omitted runtime weight to zero', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = [{ text: 'weightless' }] as never;
  await el.updateComplete;
  expect(el.words[0]!.weight).to.equal(0);
});

it('normalizes non-array runtime collections without retaining stale words or legend entries', async () => {
  const el = await fixture<LyraWordCloud>(html`
    <lr-word-cloud with-legend .words=${WORDS}></lr-word-cloud>
  `);
  el.legend = [{ label: 'Existing', color: '#123456' }];
  el.palette = ['#654321'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="svg"]')).to.exist;

  el.words = null as never;
  el.legend = { stale: true } as never;
  el.palette = 'not-a-palette' as never;
  await el.updateComplete;

  expect(el.words).to.deep.equal([]);
  expect(el.legend).to.deep.equal([]);
  expect(el.palette).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('bounds oversized optional word metadata and reports the truncated record', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = [
    {
      text: 'bounded',
      weight: 1,
      color: 'x'.repeat(300),
      group: 'y'.repeat(300),
    },
  ];
  await el.updateComplete;

  expect(el.words[0]!.color!.length).to.equal(256);
  expect(el.words[0]!.group!.length).to.equal(256);
  expect(el.words[0]!.color!.endsWith('…')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="limit"]')).to.exist;
});

it('fails closed when collection length accessors throw after passing the array check', async () => {
  const hostileWords = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('hostile word length');
      return Reflect.get(target, key, receiver);
    },
  });
  const hostileLegend = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('hostile legend length');
      return Reflect.get(target, key, receiver);
    },
  });
  const hostilePalette = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('hostile palette length');
      return Reflect.get(target, key, receiver);
    },
  });
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);

  el.words = hostileWords;
  el.legend = hostileLegend;
  el.palette = hostilePalette;
  await el.updateComplete;

  expect(el.words).to.deep.equal([]);
  expect(el.legend).to.deep.equal([]);
  expect(el.palette).to.equal(undefined);
});

it('renders an omission disclosure even when every supplied word is blank', async () => {
  const warnings = await captureWarnings(async () => {
    const el = await fixture<LyraWordCloud>(html`
      <lr-word-cloud .words=${[{ text: '   ', weight: 1 }]}></lr-word-cloud>
    `);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No data');
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.contain('1 word');
  });
  expect(warnings.join('\n')).to.contain('1 word(s)');
});

it('drops a legend entry whose label is blank/whitespace-only, keeping valid neighbors', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend></lr-word-cloud>`);
  el.legend = [{ label: '   ', color: '#123456' }, { label: 'Valid', color: '#654321' }];
  await el.updateComplete;
  expect(el.legend.map((item) => item.label)).to.deep.equal(['Valid']);
});

it('drops entirely any word once the aggregate word-text character budget is exhausted', async () => {
  const words = Array.from({ length: 100 }, (_, i) => ({ text: 'x'.repeat(256), weight: i + 1 }));
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  const warnings = await captureWarnings(async () => {
    el.words = words;
    await el.updateComplete;
  });
  // MAX_TOTAL_WORD_TEXT (16,384) / 256 chars per word caps well below the 100 supplied.
  expect(el.words.length).to.be.lessThan(100);
  expect(el.words.length).to.be.at.most(64);
  expect(warnings).to.deep.equal([
    '<lr-word-cloud> could not place 36 word(s) (blank text, over the 150-word cap, or the layout search was exhausted) -- they were dropped, not rendered.',
  ]);
});

it('drops (not truncates) an optional color field once the aggregate word-text budget hits exactly zero', async () => {
  const MAX_TOTAL_WORD_TEXT = 16_384; // mirrors the internal budget in word-cloud.class.ts
  const fillerCount = Math.floor((MAX_TOTAL_WORD_TEXT - 2) / 256);
  const remainderLen = MAX_TOTAL_WORD_TEXT - 2 - fillerCount * 256;
  const words: { text: string; weight: number; color?: string }[] = Array.from(
    { length: fillerCount },
    (_, i) => ({ text: 'x'.repeat(256), weight: i + 1 })
  );
  if (remainderLen > 0) words.push({ text: 'y'.repeat(remainderLen), weight: 999 });
  words.push({ text: 'ab', weight: 1000, color: 'blue' });

  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.words = words;
  await el.updateComplete;

  const last = el.words[el.words.length - 1]!;
  expect(last.text).to.equal('ab');
  expect(last.color).to.equal(undefined);
  expect(el.shadowRoot!.querySelector('[part="limit"]')).to.exist;
});

it('retains later valid palette entries when a hostile indexed getter throws', async () => {
  const hostilePalette: unknown[] = ['rgb(1, 2, 3)', undefined, 'rgb(4, 5, 6)'];
  Object.defineProperty(hostilePalette, '1', {
    get: () => {
      throw new Error('hostile palette entry');
    },
  });
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  el.palette = hostilePalette as never;
  await el.updateComplete;
  expect(el.palette).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
});

it('falls back to the default palette tokens when palette is assigned a revoked proxy', async () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  const el = await fixture<LyraWordCloud>(
    html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud>`
  );
  el.palette = proxy as never;
  await el.updateComplete;
  expect(el.palette).to.equal(undefined);
  const word = el.shadowRoot!.querySelector('[part="word"]')!;
  expect(word.getAttribute('fill')).to.not.equal(null);
});

it('shows only a legend-limit disclosure (no legend list) when every explicit legend entry is invalid', async () => {
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend .words=${WORDS}></lr-word-cloud>`);
  el.legend = [null, 'not-a-record', { label: 123 }] as never;
  await el.updateComplete;
  expect(el.legend).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="legend"]') == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="legend-limit"]')?.textContent?.trim()).to.equal('No data');
});

describe('lr-word-cloud parent re-render with unchanged bindings', () => {
  const PALETTE = ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'];
  const LEGEND = [{ label: 'Key', color: 'rgb(1, 2, 3)' }];
  const plain = () => html`<lr-word-cloud .words=${WORDS}></lr-word-cloud>`;

  async function mount(template: () => TemplateResult): Promise<LyraWordCloud> {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    render(template(), host);
    const el = host.querySelector('lr-word-cloud') as LyraWordCloud;
    await el.updateComplete;
    return el;
  }
  function rerender(el: LyraWordCloud, template: () => TemplateResult): void {
    render(template(), el.parentNode as HTMLElement);
  }

  for (const [name, template] of [
    ['words', plain],
    ['palette', () => html`<lr-word-cloud .palette=${PALETTE}></lr-word-cloud>`],
    ['legend', () => html`<lr-word-cloud .legend=${LEGEND}></lr-word-cloud>`],
    ['an inline domain literal', () => html`<lr-word-cloud .domain=${[0, 100]}></lr-word-cloud>`],
  ] as const) {
    it(`requests no update when ${name} is rebound unchanged`, async () => {
      const el = await mount(template);
      rerender(el, template);
      expect(el.isUpdatePending).to.equal(false);
    });
  }

  it('keeps the keyboard cursor', async () => {
    const el = await mount(plain);
    keydown(el, 'ArrowRight');
    keydown(el, 'ArrowRight');
    await el.updateComplete;
    rerender(el, plain);
    await el.updateComplete;

    const activated: string[] = [];
    el.addEventListener('lr-word-activate', (event) => activated.push(event.detail.text));
    keydown(el, 'Enter');
    expect(activated).to.deep.equal(['beta']);
  });

  it('keeps the rotations of a mixed cloud', async () => {
    const originalRandom = Math.random;
    let draws = 0;
    Math.random = () => (draws++ % 2 ? 0.99 : 0);
    try {
      const mixed = () => html`<lr-word-cloud word-rotation="mixed" .words=${WORDS}></lr-word-cloud>`;
      const el = await mount(mixed);
      const rotations = () =>
        Array.from(el.shadowRoot!.querySelectorAll('[part="word"]'), (node) => node.getAttribute('transform'));
      const before = rotations();
      rerender(el, mixed);
      await el.updateComplete;
      expect(rotations()).to.deep.equal(before);
    } finally {
      Math.random = originalRandom;
    }
  });
});

describe('lr-word-cloud legend input', () => {
  it('treats a legend that is not a list as an empty legend', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend .words=${WORDS}
      .legend=${[{ label: 'Kept', color: 'red' }]}></lr-word-cloud>`);
    expect(el.shadowRoot!.querySelectorAll('[part="legend-label"]').length).to.equal(1);
    for (const value of [null, undefined, 'Kept', { length: 1, 0: { label: 'Kept', color: 'red' } }, 7]) {
      el.legend = [{ label: 'Kept', color: 'red' }];
      await el.updateComplete;
      el.legend = value as unknown as LyraWordCloud['legend'];
      await el.updateComplete;
      expect(el.legend.length, String(value)).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="legend-label"]').length, String(value)).to.equal(0);
    }
  });
});

describe('.strings overrides (every localize() key)', () => {
  // Every key `<lr-word-cloud>` localizes, each proven to reach the rendered DOM through a
  // `.strings` override. Markers are distinctive (not the production English) so a dropped
  // override fails.
  const strings = {
    wordCloud: { one: 'CLOUD-MARKER {count} WORD-MARKER', other: 'CLOUD-MARKER {count} WORDS-MARKER' },
    wordCloudWordLimit: { one: 'LIMIT-MARKER {start}-{end}/{total} WORD-MARKER', other: 'LIMIT-MARKER {start}-{end}/{total} WORDS-MARKER' },
    wordCloudLegend: 'LEGEND-MARKER',
    wordCloudWordAnnouncement: 'ANNOUNCE-MARKER {text} {weight}',
    paginationSummary: 'PAGE-MARKER {start}-{end}/{total} {itemLabel}',
    items: 'ITEMS-MARKER',
    noData: 'EMPTY-MARKER',
    wordCloudPreparedSummary: 'PREPARED-MARKER {retainedCount} {validCount} {invalidCount} {retainedWeight} {totalWeight}',
    wordCloudPreparedUnavailable: 'UNAVAILABLE-MARKER',
  };
  const text = (el: LyraWordCloud, selector: string) => el.shadowRoot!.querySelector(selector)?.textContent?.trim() ?? '';

  it('routes the cloud name, legend, legend limit and focused-word announcement to the DOM', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend .strings=${strings}
      .words=${[{ text: 'solo', weight: 1 }]} .legend=${[{ label: 'L', color: '#123456' }, { label: 123 }] as never}></lr-word-cloud>`);
    expect(svgEl(el).getAttribute('aria-label')).to.equal('CLOUD-MARKER 1 WORD-MARKER');
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.getAttribute('aria-label')).to.equal('LEGEND-MARKER');
    expect(text(el, '[part="legend-limit"]')).to.equal('PAGE-MARKER 1-1/2 ITEMS-MARKER');
    keydown(el, 'ArrowRight');
    await el.updateComplete;
    expect(text(el, '[part="live-region"]')).to.equal('ANNOUNCE-MARKER solo 1');
    expect(sinkTexts()).to.include('ANNOUNCE-MARKER solo 1');
  });

  it('routes noData and the word-limit summary to the DOM', async () => {
    let el!: LyraWordCloud;
    await captureWarnings(async () => {
      el = await fixture<LyraWordCloud>(html`<lr-word-cloud .strings=${strings} .words=${[{ text: '   ', weight: 1 }]}></lr-word-cloud>`);
    });
    expect(text(el, '[part="empty"]')).to.equal('EMPTY-MARKER');
    expect(text(el, '[part="limit"]')).to.equal('LIMIT-MARKER 0-0/1 WORD-MARKER');
  });

  it('routes the prepared summary and the prepared-unavailable error to the DOM', async () => {
    const prepared = { revision: 'one', counts: { sourceCount: 100, validCount: 99, invalidCount: 1 }, totalWeight: 200,
      retainedWeight: 12, words: [{ id: 'first', text: 'same', weight: 9 }, { id: 'second', text: 'other', weight: 3 }] };
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .strings=${strings} .preparedWords=${prepared}></lr-word-cloud>`);
    expect(text(el, '[part="summary"]')).to.equal('PREPARED-MARKER 2 99 1 12 200');
    el.preparedWords = { ...prepared, totalWeight: 9 };
    await el.updateComplete;
    expect(text(el, '[part="error"]')).to.equal('UNAVAILABLE-MARKER');
  });
});

it('ignores empty sparse arrays without logging an unbounded skipped word count', async () => {
  let probes = 0;
  const sparse = new Proxy(new Array(1e7), {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^(?:0|[1-9]\d*)$/.test(prop)) probes += 1;
      return Reflect.get(target, prop, receiver);
    },
    getOwnPropertyDescriptor(target, prop) {
      if (typeof prop === 'string' && /^(?:0|[1-9]\d*)$/.test(prop)) probes += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
  const warnings = await captureWarnings(async () => {
    el.words = sparse as unknown as LyraWordCloud['words'];
    await el.updateComplete;
  });
  expect(probes).to.be.at.most(25_000);
  expect(warnings).to.deep.equal([]);
  expect(el.words).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('says that words were omitted when a sparse list goes past what is read', async () => {
  const words = new Array<{ text: string; weight: number }>(10_001);
  words[0] = { text: 'first', weight: 2 };
  words[10_000] = { text: 'late', weight: 1 };
  const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${words}></lr-word-cloud>`);
  expect(el.shadowRoot!.querySelectorAll('[part="word"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.include('input limit was reached');
  el.words = [{ text: 'first', weight: 2 }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('lays words out by estimate when no 2D context exists and ignores unreadable entries', async () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
  try {
    const words = [{ text: 'estimate', weight: 3 }, { text: 'second', weight: 1 }];
    Object.defineProperty(words, 2, { enumerable: true, get: () => ({ text: 'unsafe', weight: 2 }) });
    let painted = '';
    const warnings = await captureWarnings(async () => {
      const el = await fixture<LyraWordCloud>(html`<lr-word-cloud style="inline-size:300px;block-size:200px" .words=${words}></lr-word-cloud>`);
      await el.updateComplete;
      painted = el.shadowRoot!.textContent ?? '';
    });
    expect(warnings.length).to.be.at.most(1);
    expect(painted).to.include('estimate');
    expect(painted).to.not.include('unsafe');
  } finally {
    HTMLCanvasElement.prototype.getContext = original;
  }
});
