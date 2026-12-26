import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-description-list.js';
import type { LyraDescriptionList } from '../../lr-description-list.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

it('renders native description pairs and aligns localized numeric values', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list lang="fr" dir="rtl" .items=${[
      { label: 'Site', value: 'Harbor' },
      { label: 'Area', value: 12.5 },
      { label: 'Reference', value: 'A-024', align: 'end' },
    ]}>
    </lr-description-list>
  `);
  const root = list.shadowRoot!;
  const terms = [...root.querySelectorAll('dl dt[part="label"]')];
  const values = [...root.querySelectorAll<HTMLElement>('dl dd[part="value"]')];
  expect(terms.map((term) => term.textContent)).to.deep.equal(['Site', 'Area', 'Reference']);
  expect(values.map((value) => value.textContent)).to.deep.equal(['Harbor', '12,5', 'A-024']);
  expect(values.map((value) => value.dataset['align'])).to.deep.equal([undefined, 'end', 'end']);
  expect(getComputedStyle(values[1]!).fontVariantNumeric).to.equal('tabular-nums');
  expect(getComputedStyle(values[1]!).textAlign).to.equal('end');
  await expect(list).to.be.accessible();
});

it('stacks pairs in a narrow allocation and supports explicit columns and density', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list .items=${[{ label: 'Long field name', value: 'Value' }]}
      style="inline-size: 15rem"></lr-description-list>
  `);
  const base = list.shadowRoot!.querySelector('dl')!;
  const columns = () => getComputedStyle(base).gridTemplateColumns.split(' ').length;
  expect(columns()).to.equal(1);
  list.style.inlineSize = '25rem';
  expect(columns()).to.equal(2);
  list.columns = '1';
  await list.updateComplete;
  expect(columns()).to.equal(1);
  list.style.inlineSize = '12rem';
  list.columns = '2';
  await list.updateComplete;
  expect(columns()).to.equal(2);

  list.style.setProperty('--lr-space-2xs', '3px');
  list.style.setProperty('--lr-space-s', '9px');
  list.size = 's';
  await list.updateComplete;
  expect(getComputedStyle(base).rowGap).to.equal('3px');
  list.size = 'l';
  await list.updateComplete;
  expect(getComputedStyle(base).rowGap).to.equal('9px');
  list.style.setProperty('--lr-description-list-row-gap', '11px');
  expect(getComputedStyle(base).rowGap).to.equal('11px');
});

it('accepts native slotted terms and rich descriptions instead of the item fallback', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list .items=${[{ label: 'Fallback', value: 1 }]}>
      <dt>Status</dt>
      <dd><strong>Available</strong></dd>
      <dt>Count</dt>
      <dd data-align="end">42</dd>
    </lr-description-list>
  `);
  const slot = list.shadowRoot!.querySelector<HTMLSlotElement>('dl slot')!;
  expect(slot.assignedElements().map((entry) => entry.textContent)).to.deep.equal(['Status', 'Available', 'Count', '42']);
  expect(list.shadowRoot!.querySelectorAll('[part="label"]')).to.have.length(0);
  expect(getComputedStyle(list.querySelector('dd[data-align="end"]')!).textAlign).to.equal('end');
  await expect(list).to.be.accessible();
});

it('renders a decorative leading icon or swatch before a generated label', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list dir="rtl" .items=${[
      { label: 'Power', value: 3, icon: 'bolt' },
      { label: 'Grid', value: 4, swatch: 'rgb(255, 0, 0)' },
      { label: 'Bad', value: 5, swatch: 'not-a-color' },
      { label: 'Plain', value: 6 },
    ]}></lr-description-list>
  `);
  const terms = [...list.shadowRoot!.querySelectorAll<HTMLElement>('dt[part="label"]')];
  expect(terms.map((term) => term.textContent!.trim())).to.deep.equal(['Power', 'Grid', 'Bad', 'Plain']);
  const icon = terms[0]!.querySelector('lr-icon')!;
  expect(icon.getAttribute('name')).to.equal('bolt');
  expect(icon.getAttribute('aria-hidden')).to.equal('true');
  const chip = terms[1]!.querySelector<HTMLElement>('[part~="swatch"]')!;
  expect(chip.getAttribute('aria-hidden')).to.equal('true');
  expect(getComputedStyle(chip).backgroundColor).to.equal('rgb(255, 0, 0)');
  expect(chip.getBoundingClientRect().width).to.be.greaterThan(0);
  // Logical order: in RTL the lead sits to the right of the label text.
  expect(chip.getBoundingClientRect().left).to.be.greaterThan(terms[1]!.getBoundingClientRect().left);
  expect(terms[2]!.hasAttribute('data-lead')).to.equal(false);
  expect(terms[3]!.hasAttribute('data-lead')).to.equal(false);
  await expect(list).to.be.accessible();
});

it('renders only safe items: no fetching swatch, no accessor reads, no blank icon', async () => {
  let reads = 0;
  const hostile = { value: 1, get label(): string { reads += 1; throw new Error('getter'); } };
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list .items=${[
      { label: 'Leak', value: 1, swatch: 'var(--missing, url(https://example.invalid/leak))' },
      { label: 'Set', value: 2, swatch: 'var(--missing, image-set("https://example.invalid/a.png" 1x))' },
      hostile,
      { label: 'Blank', value: 3, icon: '   ' },
    ]}></lr-description-list>
  `);
  const terms = [...list.shadowRoot!.querySelectorAll('dt[part="label"]')];
  expect(terms.map((term) => term.textContent!.trim())).to.deep.equal(['Leak', 'Set', 'Blank']);
  expect(list.shadowRoot!.querySelectorAll('[part~="lead"]').length).to.equal(0);
  expect(reads).to.equal(0);
});

it('keeps a swatch colour and edge under forced colours', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const list = await fixture<LyraDescriptionList>(html`
      <lr-description-list .items=${[{ label: 'Grid', value: 4, swatch: 'rgb(255, 0, 0)' }]}></lr-description-list>
    `);
    const chip = getComputedStyle(list.shadowRoot!.querySelector('[part~="swatch"]')!);
    expect(chip.backgroundColor).to.equal('rgb(255, 0, 0)');
    expect(chip.borderTopStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('eagerly snapshots and freezes items on assignment even before render or while slotted', async () => {
  const source = [{ label: 'Host', value: 'edge-1' }];
  const list = document.createElement('lr-description-list') as LyraDescriptionList;
  list.items = source;
  source[0]!.label = 'Mutated';
  source.push({ label: 'Extra', value: 'edge-2' });
  expect(Object.isFrozen(list.items)).to.equal(true);
  expect(Object.isFrozen(list.items[0])).to.equal(true);
  expect(list.items).to.deep.equal([{ label: 'Host', value: 'edge-1' }]);
  document.body.append(list);
  try {
    await list.updateComplete;
    const terms = [...list.shadowRoot!.querySelectorAll('dt[part="label"]')];
    expect(terms.map(term => term.textContent)).to.deep.equal(['Host']);
  } finally {
    list.remove();
  }
});

it('normalizes invalid columns and size attributes and property writes to their defaults', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list columns="3" size="xxl" .items=${[{ label: 'Key', value: 'Val' }]}></lr-description-list>
  `);
  expect([list.columns, list.getAttribute('columns')]).to.deep.equal(['auto', 'auto']);
  expect([list.size, list.getAttribute('size')]).to.deep.equal(['m', 'm']);
  Reflect.set(list, 'columns', 'invalid');
  Reflect.set(list, 'size', 'huge');
  await list.updateComplete;
  expect([list.columns, list.getAttribute('columns')]).to.deep.equal(['auto', 'auto']);
  expect([list.size, list.getAttribute('size')]).to.deep.equal(['m', 'm']);
});

describe('lr-description-list value hint and value tokens', () => {
  const ITEMS = [
    { label: 'Energy', value: '1.2 GWh', hint: '1,234,567 kWh' },
    { label: 'Site', value: 'Harbor' },
    { label: 'Blank', value: 'X', hint: '   ' },
  ];
  const shown = (dd: HTMLElement): string => {
    const copy = dd.cloneNode(true) as HTMLElement;
    copy.querySelector('span[hidden]')?.remove();
    return copy.textContent ?? '';
  };
  const values = (list: LyraDescriptionList) => [...list.shadowRoot!.querySelectorAll<HTMLElement>('dd[part="value"]')];

  it('gives a hinted value a native title and an accessible description, and leaves others alone', async () => {
    const list = await fixture<LyraDescriptionList>(html`<lr-description-list .items=${ITEMS}></lr-description-list>`);
    const [hinted, plain, blank] = values(list);
    expect(hinted!.title).to.equal('1,234,567 kWh');
    const describedBy = hinted!.getAttribute('aria-describedby');
    expect(describedBy).to.be.a('string');
    const target = list.shadowRoot!.getElementById(describedBy!);
    expect(target?.textContent).to.equal('1,234,567 kWh');
    expect(shown(hinted!), 'visible value text stays the value').to.equal('1.2 GWh');
    expect(getComputedStyle(target!).display, 'the description text is not painted').to.equal('none');
    for (const dd of [plain!, blank!]) {
      expect(dd.hasAttribute('title')).to.equal(false);
      expect(dd.hasAttribute('aria-describedby')).to.equal(false);
      expect(dd.querySelector('span[hidden]') === null).to.equal(true);
    }
    expect(plain!.textContent).to.equal('Harbor');
    await expect(list).to.be.accessible();
  });

  it('does not change the numeric rendering and ignores a non-string hint', async () => {
    const list = await fixture<LyraDescriptionList>(html`<lr-description-list .items=${[
      { label: 'Area', value: 12.5, hint: '12.5001' },
      { label: 'Bad', value: 'v', hint: 5 },
    ]}></lr-description-list>`);
    const [num, bad] = values(list);
    expect(shown(num!)).to.equal('12.5');
    expect(num!.getAttribute('data-align')).to.equal('end');
    expect(bad!.hasAttribute('title')).to.equal(false);
  });

  it('unset value tokens keep the inherited colour, weight and family', async () => {
    const list = await fixture<LyraDescriptionList>(html`<lr-description-list
      style="color: rgb(1, 2, 3); font-weight: 300; font-family: monospace" .items=${ITEMS}></lr-description-list>`);
    const style = getComputedStyle(values(list)[1]!);
    expect([style.color, style.fontWeight, style.fontFamily]).to.deep.equal(['rgb(1, 2, 3)', '300', 'monospace']);
  });

  it('value tokens restyle generated and slotted descriptions but not terms', async () => {
    const tokens = '--lr-description-list-value-color: rgb(9, 8, 7); --lr-description-list-value-font-weight: 700; --lr-description-list-value-font-family: serif';
    const list = await fixture<LyraDescriptionList>(html`<lr-description-list style=${tokens} .items=${ITEMS}></lr-description-list>`);
    const style = getComputedStyle(values(list)[1]!);
    expect([style.color, style.fontWeight, style.fontFamily]).to.deep.equal(['rgb(9, 8, 7)', '700', 'serif']);
    expect(getComputedStyle(list.shadowRoot!.querySelector('dt')!).color).to.not.equal('rgb(9, 8, 7)');
    const slotted = await fixture<LyraDescriptionList>(html`<lr-description-list style=${tokens}><dt>A</dt><dd>B</dd></lr-description-list>`);
    expect(getComputedStyle(slotted.querySelector('dd')!).color).to.equal('rgb(9, 8, 7)');
  });
});

it('normalizes negative zero numeric values to zero', async () => {
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list lang="en" .items=${[
      { label: 'Delta', value: -0 },
      { label: 'Loss', value: -1.5 },
    ]}></lr-description-list>
  `);
  const values = [...list.shadowRoot!.querySelectorAll<HTMLElement>('dd[part="value"]')].map((dd) => dd.textContent);
  expect(values).to.deep.equal(['0', '-1.5']);
});

it('keeps the replacement items when a proxy replaces items reentrantly during assignment', async () => {
  const list = await fixture<LyraDescriptionList>(html`<lr-description-list></lr-description-list>`);
  const replacement = [{ label: 'Fresh', value: 'current' }];
  const reentrant = new Proxy([{ label: 'Stale', value: 'old' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') list.items = replacement;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  list.items = reentrant;
  await list.updateComplete;
  expect(list.items).to.deep.equal([{ label: 'Fresh', value: 'current' }]);
  const terms = [...list.shadowRoot!.querySelectorAll('dt[part="label"]')].map((dt) => dt.textContent);
  expect(terms).to.deep.equal(['Fresh']);
});

describe('lead and swatch tokens', () => {
  it('customizes lead inline-size, lead color, and swatch radius while preserving defaults when unset', async () => {
    const items = [
      { label: 'Health', value: 'OK', icon: 'check' },
      { label: 'Series', value: '42', swatch: 'rgb(20, 40, 60)' },
    ];
    const baseline = await fixture<LyraDescriptionList>(html`
      <lr-description-list .items=${items}></lr-description-list>
    `);
    const baseLabel = baseline.shadowRoot!.querySelector<HTMLElement>('dt[part="label"]')!;
    const baseIcon = baseline.shadowRoot!.querySelector<HTMLElement>('lr-icon[part~="lead"]')!;
    const baseSwatch = baseline.shadowRoot!.querySelector<HTMLElement>('[part~="swatch"]')!;
    const baseIconWidth = getComputedStyle(baseIcon).inlineSize;
    expect(Number.parseFloat(baseIconWidth)).to.be.greaterThan(0);
    expect(getComputedStyle(baseIcon).color).to.equal(getComputedStyle(baseLabel).color);
    expect(getComputedStyle(baseSwatch).borderTopLeftRadius).to.not.equal('999px');

    const themed = await fixture<LyraDescriptionList>(html`
      <lr-description-list
        style="--lr-description-list-lead-inline-size: 28px; --lr-description-list-lead-color: rgb(11, 22, 33); --lr-description-list-swatch-radius: 999px"
        .items=${items}
      ></lr-description-list>
    `);
    const themedIcon = themed.shadowRoot!.querySelector<HTMLElement>('lr-icon[part~="lead"]')!;
    const themedSwatch = themed.shadowRoot!.querySelector<HTMLElement>('[part~="swatch"]')!;
    const baseSwatchWidth = getComputedStyle(baseSwatch).inlineSize;
    expect(getComputedStyle(themedIcon).inlineSize).to.equal('28px');
    expect(getComputedStyle(themedIcon).color).to.equal('rgb(11, 22, 33)');
    expect(getComputedStyle(themedSwatch).inlineSize).to.equal(baseSwatchWidth);
    expect(getComputedStyle(themedSwatch).borderTopLeftRadius).to.equal('999px');
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`centers swatch chips within --lr-description-list-lead-inline-size alongside icon rows in ${dir}`, async () => {
      const list = await fixture<LyraDescriptionList>(html`
        <lr-description-list
          dir=${dir}
          style="--lr-description-list-lead-inline-size: 24px; --lr-description-list-swatch-size: 10px"
          .items=${[
            { label: 'Icon row', value: '1', icon: 'check' },
            { label: 'Swatch row', value: '2', swatch: 'rgb(20, 40, 60)' },
          ]}
        ></lr-description-list>
      `);
      const icon = list.shadowRoot!.querySelector<HTMLElement>('lr-icon[part~="lead"]')!;
      const swatch = list.shadowRoot!.querySelector<HTMLElement>('[part~="swatch"]')!;
      const iconBox = icon.getBoundingClientRect();
      const swatchBox = swatch.getBoundingClientRect();
      expect(swatchBox.width).to.be.closeTo(10, 0.5);
      expect(iconBox.width).to.be.closeTo(24, 0.5);
      expect(swatchBox.left + swatchBox.width / 2).to.be.closeTo(iconBox.left + iconBox.width / 2, 1);

      const [iconDt, swatchDt] = [...list.shadowRoot!.querySelectorAll<HTMLElement>('dt[part="label"]')];
      const textStart = (el: HTMLElement) => {
        const bdiRect = el.querySelector('bdi')!.getBoundingClientRect();
        return dir === 'ltr' ? bdiRect.left : bdiRect.right;
      };
      expect(textStart(swatchDt!)).to.be.closeTo(textStart(iconDt!), 1);
    });
  }
});

it('forwards host aria-label to dl part="base" and forwards locale and strings to generated lr-icon children', async () => {
  const strings = { iconLoadError: 'Glyph unavailable' };
  const list = await fixture<LyraDescriptionList>(html`
    <lr-description-list
      aria-label="System metadata"
      locale="fr"
      .strings=${strings}
      .items=${[{ label: 'Status', value: 'Online', icon: 'check' }]}
    ></lr-description-list>
  `);
  const dl = list.shadowRoot!.querySelector('dl[part="base"]')!;
  expect(dl.getAttribute('aria-label')).to.equal('System metadata');
  const icon = list.shadowRoot!.querySelector<HTMLElement & { locale?: string; strings?: Record<string, unknown> }>('lr-icon[part~="lead"]')!;
  expect(icon.locale).to.equal('fr');
  expect(icon.strings).to.deep.equal(strings);
  await expect(list).to.be.accessible();

  list.setAttribute('aria-label', '   ');
  await list.updateComplete;
  expect(dl.hasAttribute('aria-label')).to.equal(false);

  list.setAttribute('aria-label', 'Updated facts');
  await list.updateComplete;
  expect(dl.getAttribute('aria-label')).to.equal('Updated facts');
});
