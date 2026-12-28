import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-chip.js';
import type { LyraChip } from '../../lr-chip.js';
import { resolved } from '../../../../test/chip-fixtures.js';

it('keeps size="m" pixel-equivalent to the original chip and scales compact tiers', async () => {
  const render = async (size?: string): Promise<LyraChip> =>
    (await fixture(html`
      <lr-chip size=${size ?? 'm'}><svg slot="start" viewBox="0 0 10 10"></svg>Tag</lr-chip>
    `)) as LyraChip;
  const metrics = (el: LyraChip) => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    const icon = getComputedStyle(el.shadowRoot!.querySelector('[part="start"]') as HTMLElement);
    return {
      font: Number.parseFloat(base.fontSize),
      paddingBlock: Number.parseFloat(base.paddingBlockStart),
      paddingInline: Number.parseFloat(base.paddingInlineStart),
      gap: Number.parseFloat(base.gap),
      icon: Number.parseFloat(icon.fontSize),
    };
  };

  const defaultChip = (await fixture(html`
    <lr-chip><svg slot="start" viewBox="0 0 10 10"></svg>Tag</lr-chip>
  `)) as LyraChip;
  const explicitMedium = await render('m');
  expect(metrics(defaultChip)).to.deep.equal(metrics(explicitMedium));
  expect(metrics(defaultChip)).to.deep.equal({ font: 13, paddingBlock: 4, paddingInline: 8, gap: 4, icon: 13 });

  const medium = metrics(explicitMedium);
  for (const size of ['2xs', 'xs', 's']) {
    const compact = metrics(await render(size));
    expect(compact.font, `${size} font`).to.be.lessThan(medium.font);
    expect(compact.paddingBlock, `${size} block padding`).to.be.lessThan(medium.paddingBlock);
    expect(compact.paddingInline, `${size} inline padding`).to.be.lessThan(medium.paddingInline);
    expect(compact.gap, `${size} gap`).to.be.lessThan(medium.gap);
    expect(compact.icon, `${size} icon`).to.be.lessThan(medium.icon);
  }
});

it('accepts the Web Awesome size spellings as exact synonyms of the s/m/l step names', async () => {
  const render = async (size: string): Promise<LyraChip> =>
    (await fixture(html`
      <lr-chip size=${size}><svg slot="start" viewBox="0 0 10 10"></svg>Tag</lr-chip>
    `)) as LyraChip;
  const metrics = (el: LyraChip) => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    const icon = getComputedStyle(el.shadowRoot!.querySelector('[part="start"]') as HTMLElement);
    return {
      font: Number.parseFloat(base.fontSize),
      paddingBlock: Number.parseFloat(base.paddingBlockStart),
      paddingInline: Number.parseFloat(base.paddingInlineStart),
      gap: Number.parseFloat(base.gap),
      icon: Number.parseFloat(icon.fontSize),
    };
  };

  for (const [step, alias] of [['s', 'small'], ['m', 'medium'], ['l', 'large']] as const) {
    const stepped = await render(step);
    const aliased = await render(alias);
    expect(aliased.getAttribute('size'), `${alias} attribute round-trips verbatim`).to.equal(alias);
    expect(metrics(aliased), `${alias} metrics match ${step}`).to.deep.equal(metrics(stepped));
  }
});

it('3xs is smaller than 2xs on every density metric except the shared gap floor', async () => {
  const render = async (size: '2xs' | '3xs'): Promise<LyraChip> =>
    (await fixture(html`
      <lr-chip size=${size}><svg slot="start" viewBox="0 0 10 10"></svg>Tag</lr-chip>
    `)) as LyraChip;
  const metrics = (el: LyraChip) => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    const icon = getComputedStyle(el.shadowRoot!.querySelector('[part="start"]') as HTMLElement);
    return {
      font: Number.parseFloat(base.fontSize),
      paddingBlock: Number.parseFloat(base.paddingBlockStart),
      paddingInline: Number.parseFloat(base.paddingInlineStart),
      icon: Number.parseFloat(icon.fontSize),
    };
  };
  const tiny = metrics(await render('3xs'));
  const floor = metrics(await render('2xs'));
  expect(tiny.font, '3xs font').to.be.lessThan(floor.font);
  expect(tiny.paddingBlock, '3xs block padding').to.equal(0);
  expect(tiny.paddingInline, '3xs inline padding').to.be.lessThan(floor.paddingInline);
  expect(tiny.icon, '3xs icon').to.be.lessThan(floor.icon);
});

it('keeps a removable/toggleable 3xs chip at the WCAG 2.5.8 minimum tap target', async () => {
  const removable = (await fixture(html`
    <lr-chip size="3xs" removable><span slot="start">●</span>Tag</lr-chip>
  `)) as LyraChip;
  const removeButton = removable.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
  expect(Number.parseFloat(getComputedStyle(removeButton).minBlockSize)).to.be.at.least(36);
  await expect(removable).to.be.accessible();

  const toggleable = (await fixture(html`
    <lr-chip size="3xs" toggleable><span slot="start">●</span>Tag</lr-chip>
  `)) as LyraChip;
  const toggleButton = toggleable.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
  expect(Number.parseFloat(getComputedStyle(toggleButton).minBlockSize)).to.be.at.least(36);
  expect(toggleButton.localName).to.equal('button');
  await expect(toggleable).to.be.accessible();
});

it('keeps compact removable and toggleable chips keyboard-accessible with adequate targets', async () => {
  for (const size of ['2xs', 'xs', 's', 'm'] as const) {
    const removable = (await fixture(html`
      <lr-chip size=${size} removable><span slot="start">●</span>Tag</lr-chip>
    `)) as LyraChip;
    const removeButton = removable.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(Number.parseFloat(getComputedStyle(removeButton).minBlockSize), `${size} remove target`).to.be.at.least(36);
    await expect(removable).to.be.accessible();

    const toggleable = (await fixture(html`
      <lr-chip size=${size} toggleable><span slot="start">●</span>Tag</lr-chip>
    `)) as LyraChip;
    const toggleButton = toggleable.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(Number.parseFloat(getComputedStyle(toggleButton).minBlockSize), `${size} toggle target`).to.be.at.least(36);
    expect(toggleButton.localName).to.equal('button');
    await expect(toggleable).to.be.accessible();
  }
});

describe('per-tier min-height and exact-height hatch', () => {
  const base = (el: LyraChip): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('does NOT declare the --lr-chip-height sentinel (guards the lr-select trap)', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Tag</lr-chip>`)) as LyraChip;
    await el.updateComplete;
    expect(getComputedStyle(el).getPropertyValue('--lr-chip-height').trim()).to.equal('');
  });

  it('wires --lr-chip-min-height per tier onto interactive chips (rendered min-block-size)', async () => {
    // Toggle controls all use the shared 36px icon-button target floor.
    const expected: Record<string, string> = {
      '2xs': '36px',
      xs: '36px',
      s: '36px',
      m: '36px',
      l: '36px',
      xl: '36px',
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-chip size=${size} toggleable>Tag</lr-chip>`)) as LyraChip;
      await el.updateComplete;
      expect(getComputedStyle(base(el)).minBlockSize, `size=${size}`).to.equal(px);
    }
  });

  it('keeps every interactive tier at or above the shared 36px target', async () => {
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl'] as const) {
      const el = (await fixture(html`<lr-chip size=${size} toggleable>Tag</lr-chip>`)) as LyraChip;
      await el.updateComplete;
      expect(
        Number.parseFloat(getComputedStyle(base(el)).minBlockSize),
        `size=${size}`,
      ).to.be.at.least(36);
    }
  });

  it('leaves the interactive height content-driven when --lr-chip-height is unset, and pins it when set', async () => {
    const el = (await fixture(html`<lr-chip size="l" toggleable>Tag</lr-chip>`)) as LyraChip;
    await el.updateComplete;
    const b = base(el);
    const natural = getComputedStyle(b).blockSize;
    expect(Number.parseFloat(natural)).to.be.at.least(36);
    el.style.setProperty('--lr-chip-height', '52px');
    await el.updateComplete;
    expect(getComputedStyle(b).blockSize).to.equal('52px');
    expect(getComputedStyle(b).minBlockSize).to.equal('52px');
    el.style.removeProperty('--lr-chip-height');
    await el.updateComplete;
    expect(getComputedStyle(b).blockSize, 'restores byte-identical').to.equal(natural);
  });

  it('pins a non-interactive chip height via --lr-chip-height without adding a floor', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    await el.updateComplete;
    const b = base(el);
    const natural = getComputedStyle(b).blockSize;
    el.style.setProperty('--lr-chip-height', '18px');
    await el.updateComplete;
    expect(getComputedStyle(b).blockSize).to.equal('18px');
    el.style.removeProperty('--lr-chip-height');
    await el.updateComplete;
    expect(getComputedStyle(b).blockSize).to.equal(natural);
  });

  it('exposes --lr-chip-radius, defaulting to the shared rounded-rectangle token on both base and remove-button', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    const baseCs = getComputedStyle(base(el));
    const removeCs = getComputedStyle(
      el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement,
    );
    expect(baseCs.borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius'));
    expect(removeCs.borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius'));
  });

  it('retunes the base and remove-button corner radius together with no ::part() rule', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    el.style.setProperty('--lr-chip-radius', '3px');
    await el.updateComplete;
    const baseCs = getComputedStyle(base(el));
    const removeCs = getComputedStyle(
      el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement,
    );
    expect(baseCs.borderRadius).to.equal('3px');
    expect(removeCs.borderRadius).to.equal('3px');
  });

  it('carries an inherited radius hook to both rendered chip surfaces', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-chip-radius: 7px"><lr-chip removable>Tag</lr-chip></div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-chip') as LyraChip;
    const remove = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;

    expect(getComputedStyle(base(el)).borderRadius).to.equal('7px');
    expect(getComputedStyle(remove).borderRadius).to.equal('7px');
    el.style.setProperty('--lr-chip-radius', '9px');
    await el.updateComplete;
    expect(getComputedStyle(base(el)).borderRadius).to.equal('9px');
    expect(getComputedStyle(remove).borderRadius).to.equal('9px');
  });

  it('honors inherited and direct public chip hooks without shadowing either', async () => {
    const wrapper = await fixture(html`
      <div style="--lr-chip-bg: rgb(1, 2, 3); --lr-chip-radius: 7px">
        <lr-chip>Inherited</lr-chip>
        <lr-chip style="--lr-chip-bg: rgb(4, 5, 6); --lr-chip-radius: 9px">Direct</lr-chip>
      </div>
    `);
    const [inherited, direct] = Array.from(wrapper.querySelectorAll('lr-chip')) as LyraChip[];
    expect(getComputedStyle(base(inherited!)).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(base(inherited!)).borderRadius).to.equal('7px');
    expect(getComputedStyle(base(direct!)).backgroundColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(base(direct!)).borderRadius).to.equal('9px');
  });

  it('lets a consumer raise --lr-chip-min-height so an interactive chip grows past its content', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Tag</lr-chip>`)) as LyraChip;
    await el.updateComplete;
    const b = base(el);
    const natural = Number.parseFloat(getComputedStyle(b).blockSize);
    // 60px is comfortably above the ~27px content height, so the raised floor drives the box.
    el.style.setProperty('--lr-chip-min-height', '60px');
    await el.updateComplete;
    expect(natural).to.be.lessThan(60);
    expect(getComputedStyle(b).blockSize).to.equal('60px');
  });

  it('stays accessible with a pinned exact height', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable style="--lr-chip-height: 30px;">Tag</lr-chip>`,
    )) as LyraChip;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('hides [part="label"] via --lr-chip-label-display: none while keeping default inline unset', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-chip id="plain"><span slot="start" aria-hidden="true">*</span>Filter</lr-chip>
      <lr-chip id="icon-only" toggleable aria-label="Filter" style="--lr-chip-label-display: none">
        <span slot="start" aria-hidden="true">*</span>Filter
      </lr-chip>
    </div>`);
    const plain = wrapper.querySelector<LyraChip>('#plain')!;
    const iconOnly = wrapper.querySelector<LyraChip>('#icon-only')!;
    const labelOf = (el: LyraChip) => el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    expect(getComputedStyle(labelOf(plain)).display).to.not.equal('none');
    expect(labelOf(plain).getBoundingClientRect().width).to.be.greaterThan(0);
    expect(getComputedStyle(labelOf(iconOnly)).display).to.equal('none');
    expect(labelOf(iconOnly).getBoundingClientRect().width).to.equal(0);
    await expect(iconOnly).to.be.accessible();
  });
});

it('keeps the targets of stacked chips apart below the shared target size', async () => {
  for (const [kind, part] of [['toggleable', 'toggle-button'], ['removable', 'remove-button']] as const) {
    const column = await fixture<HTMLElement>(html`
      <div style="display:flex;flex-direction:column;align-items:flex-start;--lr-chip-height:18px;--lr-icon-button-size:36px;--lr-chip-padding-block:0;--lr-chip-border-width:0px">
        <lr-chip>One</lr-chip><lr-chip>Two</lr-chip>
      </div>
    `);
    const chips = Array.from(column.querySelectorAll('lr-chip')) as LyraChip[];
    for (const chip of chips) chip[kind] = true;
    await Promise.all(chips.map(chip => chip.updateComplete));
    const rect = (chip: LyraChip, name: string) => chip.shadowRoot!.querySelector(`[part="${name}"]`)!.getBoundingClientRect();
    const [first, second] = chips.map(chip => rect(chip, part)) as [DOMRect, DOMRect];
    const pill = rect(chips[0]!, 'base');
    expect(pill.height, `${kind} painted height`).to.equal(18);
    expect(first.height, `${kind} target`).to.be.at.least(36);
    expect(first.bottom, `${kind} targets`).to.be.at.most(second.top + 0.5);
    expect(first.top + first.height / 2, `${kind} centre`).to.be.closeTo(pill.top + pill.height / 2, 0.5);
  }
});
