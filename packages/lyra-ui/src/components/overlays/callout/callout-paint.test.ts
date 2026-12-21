import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-callout.js';
import type { LyraCallout } from '../../lr-callout.js';
import { contrastRatio, resolvedColorToken, toRgba } from '../../../../test/color-contrast.js';
import { closeControl } from '../../../../test/callout-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-callout', 'accessible-label');

afterEach(() => {
  document.querySelectorAll('lr-callout').forEach((callout) => callout.remove());
});

// -- size --------------------------------------------------------------------

describe('size', () => {
  const panel = (el: LyraCallout): CSSStyleDeclaration =>
    getComputedStyle(el);

  const render = async (size?: string): Promise<LyraCallout> =>
    (await fixture(
      size === undefined
        ? html`<lr-callout>Message</lr-callout>`
        : html`<lr-callout size=${size}>Message</lr-callout>`,
    )) as LyraCallout;

  it('defaults to "m", and the unset default renders identically to the explicit tier', async () => {
    const unset = await render();
    const explicit = await render('m');
    expect(unset.size).to.equal('m');
    expect(unset.hasAttribute('size')).to.equal(false);
    expect(panel(unset).paddingBlockStart).to.equal(panel(explicit).paddingBlockStart);
    expect(panel(unset).fontSize).to.equal(panel(explicit).fontSize);
  });

  it('grows the rendered panel padding and font size monotonically across the ladder', async () => {
    const measured: { padding: number; font: number }[] = [];
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl'] as const) {
      const style = panel(await render(size));
      measured.push({
        padding: Number.parseFloat(style.paddingBlockStart),
        font: Number.parseFloat(style.fontSize),
      });
    }
    for (let i = 1; i < measured.length; i++) {
      expect(measured[i]!.padding, `padding tier ${i} >= ${i - 1}`).to.be.at.least(measured[i - 1]!.padding);
      expect(measured[i]!.font, `font tier ${i} >= ${i - 1}`).to.be.at.least(measured[i - 1]!.font);
    }
    expect(measured.at(-1)!.padding, 'xl padding beats 2xs').to.be.greaterThan(measured[0]!.padding);
    expect(measured.at(-1)!.font, 'xl font beats 2xs').to.be.greaterThan(measured[0]!.font);
  });

  it('accepts the Web Awesome size spellings as exact synonyms of the step names', async () => {
    for (const [step, alias] of [['s', 'small'], ['m', 'medium'], ['l', 'large']] as const) {
      const stepped = panel(await render(step));
      const aliased = panel(await render(alias));
      expect(aliased.paddingBlockStart, `${alias} padding`).to.equal(stepped.paddingBlockStart);
      expect(aliased.fontSize, `${alias} font`).to.equal(stepped.fontSize);
    }
  });

  it('keeps the compact inline treatment padding-free at every tier', async () => {
    const el = (await fixture(html`<lr-callout inline size="xl">Message</lr-callout>`)) as LyraCallout;
    expect(panel(el).paddingBlockStart).to.equal('0px');
    expect(panel(el).paddingInlineStart).to.equal('0px');
  });

  it('stays accessible at the smallest tier with a close action', async () => {
    const el = (await fixture(html`<lr-callout size="2xs" closable>Message</lr-callout>`)) as LyraCallout;
    await expect(el).to.be.accessible();
  });
});

it('inherits contextual variant and size only while their attributes are unset', async () => {
  const outer = (await fixture(html`
    <lr-callout data-lr-theme-scope
      variant="danger"
      size="xl"
      style="
        --lr-theme-color-danger-fill-quiet: rgb(10, 20, 30);
        --lr-theme-color-danger-fill-loud: rgb(40, 50, 60);
        --lr-theme-color-brand-fill-quiet: rgb(70, 80, 90);
        --lr-theme-color-brand-fill-loud: rgb(100, 110, 120);
        --lr-theme-color-success-fill-quiet: rgb(130, 140, 150);
        --lr-theme-color-success-fill-loud: rgb(160, 170, 180);
        --lr-theme-font-size-xl: 30px;
        --lr-theme-font-size-m: 18px;
        --lr-theme-font-size-sm: 14px;
        --lr-theme-space-l: 20px;
        --lr-theme-space-m: 12px;
        --lr-theme-space-s: 8px;
      "
    ><lr-callout id="inner">Nested</lr-callout></lr-callout>
  `)) as LyraCallout;
  const inner = outer.querySelector('#inner') as LyraCallout;
  await inner.updateComplete;
  const rendered = () => getComputedStyle(inner);

  expect(inner.variant).to.equal('brand');
  expect(inner.size).to.equal('m');
  expect(inner.hasAttribute('variant')).to.equal(false);
  expect(inner.hasAttribute('size')).to.equal(false);
  expect(rendered().backgroundColor).to.equal('rgb(10, 20, 30)');
  expect(rendered().borderColor).to.equal('rgb(40, 50, 60)');
  expect(rendered().fontSize).to.equal('30px');
  expect(rendered().paddingBlockStart).to.equal('20px');

  inner.variant = 'brand';
  inner.size = 'm';
  await inner.updateComplete;
  expect(inner.getAttribute('variant')).to.equal('brand');
  expect(inner.getAttribute('size')).to.equal('m');
  expect(rendered().backgroundColor).to.equal('rgb(70, 80, 90)');
  expect(rendered().borderColor).to.equal('rgb(100, 110, 120)');
  expect(rendered().fontSize).to.equal('18px');
  expect(rendered().paddingBlockStart).to.equal('12px');

  inner.removeAttribute('variant');
  inner.removeAttribute('size');
  await inner.updateComplete;
  expect(rendered().backgroundColor).to.equal('rgb(10, 20, 30)');
  expect(rendered().fontSize).to.equal('30px');

  outer.variant = 'success';
  outer.size = 's';
  await outer.updateComplete;
  expect(rendered().backgroundColor).to.equal('rgb(130, 140, 150)');
  expect(rendered().borderColor).to.equal('rgb(160, 170, 180)');
  expect(rendered().fontSize).to.equal('14px');
  expect(rendered().paddingBlockStart).to.equal('8px');
});

it('maps explicit neutral to its quiet fill, normal border and body text, never its loud tier', async () => {
  const el = (await fixture(html`
    <lr-callout data-lr-theme-scope
      variant="neutral"
      style="
        --lr-color-neutral-fill-quiet: rgb(11, 22, 33);
        --lr-color-neutral-fill-loud: rgb(44, 55, 66);
        --lr-color-neutral-border-normal: rgb(77, 88, 99);
        --lr-color-text: rgb(200, 201, 202);
      "
    >Neutral</lr-callout>
  `)) as LyraCallout;
  const rendered = getComputedStyle(el);
  expect(rendered.backgroundColor).to.equal('rgb(11, 22, 33)');
  expect(rendered.borderColor).to.equal('rgb(77, 88, 99)');
  expect(rendered.color).to.equal('rgb(200, 201, 202)');
});

it('gives close-button a rendered hover state', async () => {
  const el = (await fixture(html`<lr-callout closable>Message</lr-callout>`)) as LyraCallout;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;
  // The pointer lands on the part node, but the fill is painted by the composed control inside it.
  const control = closeControl(el);
  const resting = getComputedStyle(control).backgroundColor;
  try {
    // The pointer has to actually land (a synthesized move resolving is not the browser having
    // processed it) and the fill eases out of `transparent`, so both halves are polled rather
    // than read once straight after the move.
    await hoverUntilMatched(button, 'the close button receives the pointer');
    await waitUntil(
      () => getComputedStyle(control).backgroundColor !== resting,
      'the close button paints a hover background',
    );
  } finally {
    await resetMouse();
  }
});

it('decouples the close-button hover fill from --lr-callout-bg so a brand-variant panel is not the sole override hook', async () => {
  const el = (await fixture(
    html`<lr-callout variant="brand" closable>Message</lr-callout>`,
  )) as LyraCallout;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLElement;

  // Overriding the hover-fill token alone must not move the panel background.
  const panelBefore = getComputedStyle(el).backgroundColor;
  el.style.setProperty('--lr-callout-close-hover-bg', 'rgb(1, 2, 3)');
  await el.updateComplete;
  expect(getComputedStyle(el).backgroundColor).to.equal(panelBefore);

  // The dedicated token is reachable at all -- proof it is not just a bare literal.
  expect(getComputedStyle(button).getPropertyValue('--lr-callout-close-hover-bg').trim()).to.equal(
    'rgb(1, 2, 3)',
  );
});

// -- quiet-tier background across light and dark mode -------------------------

/** WCAG relative luminance of a computed `rgb()`/`rgba()` string, so "is this actually the dark
 *  tier?" is asserted on the rendered colour rather than on a memorised hex value that a legitimate
 *  ramp regeneration would churn. */
function relativeLuminance(color: string): number {
  const channels = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/u.exec(color);
  if (!channels) throw new Error(`unparseable computed colour: ${color}`);
  const linearChannel = (index: number): number => {
    const rawChannel = channels[index];
    if (rawChannel === undefined) throw new Error(`missing computed colour channel: ${color}`);
    const channel = Number(rawChannel) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [linearChannel(1), linearChannel(2), linearChannel(3)];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('quiet-tier background in dark mode', () => {
  const VARIANTS = ['brand', 'neutral', 'success', 'warning', 'danger'] as const;

  it('darkens the standalone fallback background, the arm an unset variant actually renders', async () => {
    // An unset variant matches none of the contextual variant rules, so --lr-color-fill-quiet is
    // undefined on the host and the SECOND arm of --lr-callout-bg is what paints the panel.
    // That fallback arm is the one place a light-mode literal could hide, so it gets its own case.
    const light = (await fixture(html`<lr-callout>Message</lr-callout>`)) as LyraCallout;
    const dark = (await fixture(html`<lr-callout data-lr-theme="dark">Message</lr-callout>`)) as LyraCallout;
    expect(light.hasAttribute('variant'), 'fixture no longer exercises the fallback arm').to.equal(false);
    expect(dark.hasAttribute('variant'), 'fixture no longer exercises the fallback arm').to.equal(false);
    const lightFill = getComputedStyle(light).backgroundColor;
    const darkFill = getComputedStyle(dark).backgroundColor;
    expect(darkFill, 'the unset-variant fallback background did not move in dark mode').to.not.equal(
      lightFill,
    );
    expect(
      relativeLuminance(darkFill),
      `dark fallback background (${darkFill}) is not darker than its light value (${lightFill})`,
    ).to.be.lessThan(relativeLuminance(lightFill));
  });

  it('darkens the quiet background of every explicit variant', async () => {
    for (const variant of VARIANTS) {
      const light = (await fixture(html`<lr-callout variant=${variant}>Message</lr-callout>`)) as LyraCallout;
      const dark = (await fixture(
        html`<lr-callout variant=${variant} data-lr-theme="dark">Message</lr-callout>`,
      )) as LyraCallout;
      const lightFill = getComputedStyle(light).backgroundColor;
      const darkFill = getComputedStyle(dark).backgroundColor;
      expect(darkFill, `${variant} quiet background did not move in dark mode`).to.not.equal(lightFill);
      expect(
        relativeLuminance(darkFill),
        `${variant} dark quiet background (${darkFill}) is not darker than its light value (${lightFill})`,
      ).to.be.lessThan(relativeLuminance(lightFill));
    }
  });

  it('still resolves the dark background through its --lr-theme-* input, on the fallback arm too', async () => {
    // A literal in the dark branch would render the same colour whatever the theme input says.
    const fallback = (await fixture(html`
      <lr-callout data-lr-theme="dark" style="--lr-theme-color-brand-fill-quiet: rgb(3, 5, 7)"
        >Message</lr-callout
      >
    `)) as LyraCallout;
    expect(getComputedStyle(fallback).backgroundColor).to.equal('rgb(3, 5, 7)');

    for (const variant of VARIANTS) {
      const el = (await fixture(html`
        <lr-callout
          variant=${variant}
          data-lr-theme="dark"
          style="--lr-theme-color-${variant}-fill-quiet: rgb(9, 11, 13)"
        >Message</lr-callout>
      `)) as LyraCallout;
      expect(getComputedStyle(el).backgroundColor, `${variant} ignored its theme input`).to.equal(
        'rgb(9, 11, 13)',
      );
    }
  });
});

describe('neutral variant palette', () => {
  const appearances = [undefined, 'filled', 'outlined', 'accent', 'plain', 'filled-outlined'] as const;

  for (const mode of ['lr-light', 'lr-dark'] as const) {
    it(`keeps neutral text and border off the brand colour with readable text (${mode})`, async () => {
      const wrapper = await fixture(html`
        <div class=${mode}>
          <lr-callout variant="neutral">Neutral note</lr-callout>
          <lr-callout variant="success">Success note</lr-callout>
        </div>
      `);
      const [neutral, success] = Array.from(wrapper.querySelectorAll('lr-callout')) as LyraCallout[];
      const brand = toRgba(resolvedColorToken(wrapper, '--lr-color-brand-fill-loud')).join();
      const surface = resolvedColorToken(wrapper, '--lr-color-surface');

      for (const appearance of appearances) {
        if (appearance) neutral!.appearance = appearance;
        await neutral!.updateComplete;
        const style = getComputedStyle(neutral!);
        const label = `${mode} ${appearance ?? 'default'}`;
        expect(toRgba(style.color).join(), `${label} text`).to.not.equal(brand);
        if (toRgba(style.borderTopColor)[3] !== 0) {
          expect(toRgba(style.borderTopColor).join(), `${label} border`).to.not.equal(brand);
        }
        const background = toRgba(style.backgroundColor)[3] === 0 ? surface : style.backgroundColor;
        expect(contrastRatio(style.color, background), `${label} contrast`).to.be.at.least(4.5);
      }

      // Every other variant still paints from its own loud fill.
      const successLoud = resolvedColorToken(wrapper, '--lr-color-success-fill-loud');
      expect(getComputedStyle(success!).color).to.equal(successLoud);
      expect(getComputedStyle(success!).borderTopColor).to.equal(successLoud);
    });
  }
});
