import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-stat.js';
import type { LyraStat, StatRow } from '../../lr-stat.js';

expectLocaleFallback('de-DE', ['statTrendAnnouncement', 'statTrendGood', 'statTrendIncreased']);

describe('trend pill tint decoupled from the headline value tint', () => {
  it("defaults the 'good' trend pill's color to the same shared --lr-color-success token the headline value's variant=\"success\" tint reads, byte-identical to before", async () => {
    const el = (await fixture(html`<lr-stat label="x" value="1" delta-percent="5" variant="success"></lr-stat>`)) as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal(getComputedStyle(value).color);
  });

  it('lets --lr-stat-trend-good-color/-bg retint just the trend pill without touching the headline value\'s variant="success" color', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-stat-trend-good-color: rgb(1, 2, 3); --lr-stat-trend-good-bg: rgb(4, 5, 6);">
        <lr-stat label="x" value="1" delta-percent="5" variant="success"></lr-stat>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-stat') as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(trend).backgroundColor).to.equal('rgb(4, 5, 6)');
    // The headline value's status tint is untouched by the trend-pill-scoped override.
    expect(getComputedStyle(value).color).to.not.equal('rgb(1, 2, 3)');
  });

  it("lets --lr-stat-trend-bad-color/-bg retint just the 'bad' trend pill without touching the headline value's variant=\"danger\" color", async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-stat-trend-bad-color: rgb(7, 8, 9); --lr-stat-trend-bad-bg: rgb(11, 12, 13);">
        <lr-stat label="x" value="1" delta-percent="-5" variant="danger"></lr-stat>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-stat') as LyraStat;
    const trend = el.shadowRoot!.querySelector('[part="trend"]') as HTMLElement;
    const value = el.shadowRoot!.querySelector('[part="value"]') as HTMLElement;
    expect(getComputedStyle(trend).color).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(trend).backgroundColor).to.equal('rgb(11, 12, 13)');
    expect(getComputedStyle(value).color).to.not.equal('rgb(7, 8, 9)');
  });
});

describe('--lr-stat-padding / --lr-stat-gap cssprops', () => {
  it('keeps the pre-existing card, compact-density, and plain padding/gap when unset', async () => {
    const card = (await fixture(
      html`<lr-stat label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const compact = (await fixture(
      html`<lr-stat size="s" label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const plain = (await fixture(
      html`<lr-stat frame="plain" label="Revenue" value="12.4"></lr-stat>`
    )) as LyraStat;
    const cardBase = getComputedStyle(
      card.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const compactBase = getComputedStyle(
      compact.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const plainBase = getComputedStyle(
      plain.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );

    expect(cardBase.paddingTop).to.equal('12px'); // --lr-space-m
    expect(cardBase.rowGap).to.equal('4px'); // --lr-space-xs
    expect(compactBase.paddingTop).to.equal('8px'); // --lr-space-s
    expect(compactBase.rowGap).to.equal('2px'); // --lr-size-0-125rem
    expect(plainBase.paddingTop).to.equal('0px');
  });

  it('reaches both the unlinked base and the linked-card content wrapper identically', async () => {
    const unlinked = (await fixture(html`
      <lr-stat
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const linked = (await fixture(html`
      <lr-stat
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
        href="/revenue"
      ></lr-stat>
    `)) as LyraStat;
    const unlinkedBase = getComputedStyle(
      unlinked.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const linkedContent = getComputedStyle(
      linked.shadowRoot!.querySelector('.linked-content') as HTMLElement
    );

    expect(unlinkedBase.paddingTop).to.equal('20px');
    expect(unlinkedBase.rowGap).to.equal('6px');
    expect(linkedContent.paddingTop).to.equal('20px');
    expect(linkedContent.rowGap).to.equal('6px');
  });

  it('overrides compact-density and plain padding/gap through the same property', async () => {
    const compact = (await fixture(html`
      <lr-stat
        size="s"
        style="--lr-stat-padding: 20px; --lr-stat-gap: 6px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const plain = (await fixture(html`
      <lr-stat
        frame="plain"
        style="--lr-stat-padding: 20px;"
        label="Revenue"
        value="12.4"
      ></lr-stat>
    `)) as LyraStat;
    const compactBase = getComputedStyle(
      compact.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    const plainBase = getComputedStyle(
      plain.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );

    expect(compactBase.paddingTop).to.equal('20px');
    expect(compactBase.rowGap).to.equal('6px');
    expect(plainBase.paddingTop).to.equal('20px');
  });
});

describe('size density', () => {
  const chrome = (el: LyraStat): string[] => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    return [base.paddingTop, base.paddingLeft, base.rowGap];
  };

  it('treats the smaller size steps and the small alias as the small size density, and m and above as the default', async () => {
    for (const size of ['2xs', 'xs', 's', 'small']) {
      const el = (await fixture(html`<lr-stat size=${size} value="1"></lr-stat>`)) as LyraStat;
      expect(chrome(el)[0], size).to.equal('8px');
    }
    for (const size of ['m', 'medium', 'l', 'xl']) {
      const el = (await fixture(html`<lr-stat size=${size} value="1"></lr-stat>`)) as LyraStat;
      expect(chrome(el)[0], size).to.equal('12px');
    }
  });

  it('preserves plain-frame padding and horizontal column gap at small size', async () => {
    const columnGap = (el: LyraStat): string =>
      getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).columnGap;
    const plain = await fixture<LyraStat>(html`<lr-stat size="s" frame="plain" value="1"></lr-stat>`);
    const row = await fixture<LyraStat>(html`<lr-stat size="s" orientation="horizontal" value="1"></lr-stat>`);
    expect(chrome(plain)[0]).to.equal('0px');
    expect(columnGap(row)).to.equal('8px');
  });

  it('writes no compact attribute when size changes', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat size="xs" value="1"></lr-stat>`);
    el.size = 'l';
    await el.updateComplete;
    expect(el.hasAttribute('compact')).to.be.false;
  });
});

describe('.strings overrides (every localize() key)', () => {
  // `<lr-stat>` localizes 7 keys; each marker must reach the trend announcement or the limit notice.
  const markers = {
    statTrendAnnouncement: 'ST-ANNOUNCE {trend} / {polarity}',
    statTrendIncreased: 'ST-UP {value}',
    statTrendDecreased: 'ST-DOWN {value}',
    statTrendGood: 'ST-GOOD',
    statTrendBad: 'ST-BAD',
    trendUnchanged: 'ST-FLAT',
    statRowsInputLimit: 'ST-LIMIT {count}/{total}',
  };
  const announced = (el: LyraStat) => el.shadowRoot!.querySelector('[part="trend"] .sr-only')!.textContent!.trim();

  it('routes every trend key, with its placeholders, into the announced trend text', async () => {
    const el = await fixture<LyraStat>(
      html`<lr-stat label="x" value="1" delta-percent="12" .strings=${markers}></lr-stat>`,
    );
    expect(announced(el)).to.equal('ST-ANNOUNCE ST-UP 12% / ST-GOOD');
    el.deltaPercent = -12;
    await el.updateComplete;
    expect(announced(el)).to.equal('ST-ANNOUNCE ST-DOWN 12% / ST-BAD');
    el.deltaPercent = 0;
    await el.updateComplete;
    expect(announced(el)).to.equal('ST-FLAT');
  });

  it('routes statRowsInputLimit, with {count}/{total}, into the limit notice', async () => {
    expectDevWarning('lyra-collection-truncated:lr-stat:rows');
    const el = await fixture<LyraStat>(html`<lr-stat value="1" .strings=${markers}></lr-stat>`);
    el.rows = Array.from({ length: 10_001 }, (_, index) => ({ label: String(index), value: '1' }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent!.trim()).to.equal('ST-LIMIT 10,000/10,001');
  });
});

describe('icon chip box, value letter-spacing and rows gap tokens', () => {
  const glyph = html`<span slot="start" style="display:inline-block;inline-size:16px;block-size:16px"></span>`;
  const rows = [{ label: 'North', value: '1' }, { label: 'South', value: '2' }];

  it('sizes the icon chip box from --lr-stat-icon-box-size and centers the glyph in it', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Load" value="12"
      style="--lr-stat-icon-box-size: 40px; --lr-stat-icon-padding: 4px">${glyph}</lr-stat>`);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!.getBoundingClientRect();
    const inner = el.querySelector<HTMLElement>('[slot="start"]')!.getBoundingClientRect();
    expect([chip.width, chip.height]).to.deep.equal([40, 40]);
    expect(Math.abs(inner.left + inner.width / 2 - (chip.left + chip.width / 2))).to.be.below(1);
    // The glyph's line box is what centres, so an inline glyph sits on its baseline inside it.
    expect(inner.top).to.be.at.least(chip.top);
    expect(inner.bottom).to.be.at.most(chip.bottom);
    expect(Math.abs(inner.top + inner.height / 2 - (chip.top + chip.height / 2))).to.be.below(5);
  });

  it('leaves the icon chip hugging its glyph while --lr-stat-icon-box-size is unset', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Load" value="12">${glyph}</lr-stat>`);
    const chip = el.shadowRoot!.querySelector<HTMLElement>('[part="icon"]')!;
    expect(chip.getBoundingClientRect().width).to.equal(16);
  });

  it('applies --lr-stat-value-letter-spacing to the headline value, normal while unset', async () => {
    const plain = await fixture<LyraStat>(html`<lr-stat label="Load" value="12"></lr-stat>`);
    const value = (el: LyraStat) => getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!).letterSpacing;
    expect(value(plain)).to.equal('normal');
    const spaced = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" style="--lr-stat-value-letter-spacing: 2px"></lr-stat>`);
    expect(value(spaced)).to.equal('2px');
  });

  it('spaces breakdown rows by --lr-stat-rows-gap, 0.125rem while unset', async () => {
    const gap = (el: LyraStat) => getComputedStyle(el.shadowRoot!.querySelector('[part="rows"]')!).rowGap;
    const plain = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" .rows=${rows}></lr-stat>`);
    expect(gap(plain)).to.equal('2px');
    const spaced = await fixture<LyraStat>(html`<lr-stat label="Load" value="12" .rows=${rows} style="--lr-stat-rows-gap: 10px"></lr-stat>`);
    expect(gap(spaced)).to.equal('10px');
  });
});

describe('closed-set normalization', () => {
  it('keeps a positive trend good when good-direction is removed or set to an unsupported value', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="12" delta-percent="12" good-direction="down"></lr-stat>`);
    const trend = () => el.shadowRoot!.querySelector('[part="trend"]')!;
    expect(trend().getAttribute('data-polarity')).to.equal('bad');
    el.removeAttribute('good-direction');
    await el.updateComplete;
    expect(el.goodDirection).to.equal('up');
    expect(trend().getAttribute('data-polarity')).to.equal('good');
    el.goodDirection = 'sideways' as never;
    await el.updateComplete;
    expect(el.goodDirection).to.equal('up');
    expect(trend().getAttribute('data-polarity')).to.equal('good');
  });

  it('normalizes null and unsupported variant, frame and orientation writes to their defaults', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" variant="danger" frame="plain" orientation="horizontal"></lr-stat>`);
    el.variant = null as never;
    el.frame = 'boxed' as never;
    el.orientation = undefined as never;
    await el.updateComplete;
    expect([el.variant, el.frame, el.orientation]).to.deep.equal(['neutral', 'card', 'vertical']);
    expect([el.getAttribute('variant'), el.getAttribute('frame'), el.getAttribute('orientation')])
      .to.deep.equal(['neutral', 'card', 'vertical']);
  });

  it('normalizes a direct write synchronously', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    el.variant = 'loud' as never;
    el.frame = null as never;
    el.orientation = 'diagonal' as never;
    el.goodDirection = 'sideways' as never;
    expect([el.variant, el.frame, el.orientation, el.goodDirection]).to.deep.equal(['neutral', 'card', 'vertical', 'up']);
  });

  it('repairs an unsupported authored attribute, at first render and from the default', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" variant="loud" frame="boxed" orientation="diagonal"></lr-stat>`);
    const attributes = () => ['variant', 'frame', 'orientation'].map(name => el.getAttribute(name));
    expect(attributes()).to.deep.equal(['neutral', 'card', 'vertical']);
    el.setAttribute('variant', 'loud');
    el.setAttribute('frame', 'boxed');
    el.setAttribute('orientation', 'diagonal');
    await el.updateComplete;
    expect(attributes()).to.deep.equal(['neutral', 'card', 'vertical']);
  });

  it('keeps the emphasis tint when the variant attribute is removed', async () => {
    const reference = await fixture<LyraStat>(html`<lr-stat emphasis value="1"></lr-stat>`);
    const el = await fixture<LyraStat>(html`<lr-stat emphasis variant="danger" value="1"></lr-stat>`);
    const color = (stat: LyraStat) => getComputedStyle(stat.shadowRoot!.querySelector('[part="value"]')!).color;
    el.removeAttribute('variant');
    await el.updateComplete;
    expect(el.variant).to.equal('neutral');
    expect(color(el)).to.equal(color(reference));
  });
});

describe('prose unit exposure', () => {
  it('does not expose the hidden unit in the value relationship or role', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat prose value="Awaiting data" unit="%"></lr-stat>`);
    const value = el.shadowRoot!.querySelector('[part="value"]')!;
    expect(value.hasAttribute('role')).to.equal(false);
    expect(value.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('omits the hidden unit from the linked anchor name', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat href="#stat" prose label="Rate" value="Awaiting data" unit="%"></lr-stat>`);
    expect(el.shadowRoot!.querySelector('[part="base"] .sr-only')!.textContent).to.equal('Rate Awaiting data');
  });
});

describe('linked anchor naming', () => {
  for (const blank of ['', '   ']) {
    it(`keeps the natural anchor name for a ${blank ? 'whitespace-only' : 'empty'} aria-label`, async () => {
      const el = await fixture<LyraStat>(html`<lr-stat href="#stat" label="Revenue" value="1" aria-label=${blank}></lr-stat>`);
      expect(el.shadowRoot!.querySelector('a[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
    });
  }
});

describe('rows admission', () => {
  const rowLabels = (el: LyraStat) => [...el.shadowRoot!.querySelectorAll('[part="row-label"]')].map(node => node.textContent);

  it('starts with a frozen empty rows collection', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    expect(Object.isFrozen(el.rows)).to.equal(true);
  });

  it('never reads an inherited prototype value through a hole', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    // A scoped prototype, so no other array on the page sees the inherited index.
    // eslint-disable-next-line no-sparse-arrays
    const rows = [{ label: 'A', value: '1' }, , { label: 'B', value: '2' }];
    Object.setPrototypeOf(rows, Object.create(Array.prototype, { 1: { value: { label: 'Inherited', value: 'x' } } }));
    el.rows = rows as never;
    await el.updateComplete;
    expect(rowLabels(el)).to.not.include('Inherited');
  });

  it('skips holes but keeps an explicit null entry as a blank row', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    const rows = new Array(1000) as StatRow[];
    rows[0] = { label: 'A', value: '1' };
    rows[500] = null as never;
    rows[999] = { label: 'B', value: '2' };
    el.rows = rows;
    await el.updateComplete;
    expect(el.rows.map(row => row.label)).to.deep.equal(['A', '', 'B']);
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(3);
  });

  it('keeps the newest reentrant assignment even when it restores the starting rows', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let fired = false;
    el.rows = [new Proxy({ label: 'Older', value: '1' }, {
      getOwnPropertyDescriptor(target, key) {
        if (!fired) { fired = true; el.rows = [{ label: 'Newer', value: '9' }]; el.rows = []; }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    })];
    await el.updateComplete;
    expect(rowLabels(el)).to.deep.equal([]);
  });

  it('never invokes row accessors and skips a record that has one', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let reads = 0;
    const row = { value: '1' } as Record<string, unknown>;
    Object.defineProperty(row, 'label', { enumerable: true, get() { reads++; return 'Accessor'; } });
    el.rows = [{ label: 'A', value: '0' }, row as never];
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect(rowLabels(el)).to.deep.equal(['A']);
  });

  it('keeps a newer rows assignment made while an earlier one is read', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1"></lr-stat>`);
    let fired = false;
    const reenter = () => {
      if (fired) return;
      fired = true;
      el.rows = [{ label: 'Newer', value: '9' }];
    };
    const hostile = new Proxy({ label: 'Older', value: '1' }, {
      get(target, key, receiver) { reenter(); return Reflect.get(target, key, receiver) as unknown; },
      getOwnPropertyDescriptor(target, key) { reenter(); return Reflect.getOwnPropertyDescriptor(target, key); },
    });
    el.rows = [hostile];
    await el.updateComplete;
    expect(rowLabels(el)).to.deep.equal(['Newer']);
  });
});
