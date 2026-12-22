import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-budget-meter.js';
import type { LyraBudgetMeter } from './budget-meter.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';

describe('lr-budget-meter', () => {
  it('shows actual formatted values while clamping the visual meter and marking excess', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="125" limit="100" unit="tokens"></lr-budget-meter>`);
    const meter = el.shadowRoot!.querySelector('[part="meter"]')!;
    expect(meter.getAttribute('aria-valuenow')).to.equal('100');
    expect(meter.getAttribute('aria-valuemax')).to.equal('100');
    expect(el.shadowRoot!.querySelector('[part="fill"]')?.getAttribute('aria-valuenow')).to.equal(null);
    expect(el.shadowRoot!.querySelector('[part="value"]')?.textContent).to.contain('125');
    expect(el.shadowRoot!.querySelector('[part="value"]')?.textContent).to.contain('100');
    expect(el.shadowRoot!.querySelector('[part="exceeded"]')?.textContent).to.contain('Budget exceeded');
    expect((el.shadowRoot!.querySelector('[part="fill"]') as HTMLElement).style.inlineSize).to.equal('100%');
  });

  it('joins the unit with one space and no trailing space when the unit is empty', async () => {
    const withUnit = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="5" limit="10" unit="tokens"></lr-budget-meter>`);
    expect(withUnit.shadowRoot!.querySelector('[part="meter"]')?.getAttribute('aria-valuetext')).to.equal('5 of 10 tokens');
    const bare = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="5" limit="10"></lr-budget-meter>`);
    expect(bare.shadowRoot!.querySelector('[part="value"]')?.textContent).to.equal('5 of 10');
  });

  it('treats limit=0 as a valid zero budget while negative, missing, and nonfinite limits remain unavailable', async () => {
    const zeroFull = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="0" limit="0"></lr-budget-meter>`);
    const zeroMeter = zeroFull.shadowRoot!.querySelector('[part="meter"]')!;
    expect(zeroMeter != null).to.equal(true);
    expect(zeroMeter.getAttribute('aria-valuemax')).to.equal('0');
    expect(zeroMeter.getAttribute('aria-valuenow')).to.equal('0');
    expect(zeroFull.shadowRoot!.querySelector('[part="percent"]')?.textContent?.trim()).to.equal('100% used');
    expect((zeroFull.shadowRoot!.querySelector('[part="fill"]') as HTMLElement).style.inlineSize).to.equal('100%');
    expect(zeroFull.shadowRoot!.querySelector('[part="exceeded"]') === null).to.equal(true);
    expect(zeroFull.shadowRoot!.querySelector('[part="unavailable"]') === null).to.equal(true);

    const zeroExceeded = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="12" limit="0"></lr-budget-meter>`);
    expect(zeroExceeded.shadowRoot!.querySelector('[part="meter"]') != null).to.equal(true);
    expect(zeroExceeded.shadowRoot!.querySelector('[part="percent"]')?.textContent).to.contain('∞');
    expect(zeroExceeded.shadowRoot!.querySelector('[part="exceeded"]')?.textContent).to.contain('Budget exceeded');
    expect(zeroExceeded.shadowRoot!.querySelector('[part="unavailable"]') === null).to.equal(true);

    const invalid = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="12" limit="-5"></lr-budget-meter>`);
    expect(invalid.shadowRoot!.querySelector('[part="meter"]') === null).to.equal(true);
    expect(invalid.shadowRoot!.querySelector('[part="unavailable"]')?.textContent).to.contain('Budget unavailable');

    for (const badLimit of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.01, null, undefined]) {
      invalid.used = Number.POSITIVE_INFINITY;
      invalid.limit = badLimit as unknown as number;
      await invalid.updateComplete;
      expect(invalid.shadowRoot!.querySelector('[part="meter"]') === null).to.equal(true);
      expect(invalid.shadowRoot!.querySelector('[part="unavailable"]') != null).to.equal(true);
      expect(invalid.shadowRoot!.textContent).not.to.contain('NaN');
      expect(invalid.shadowRoot!.textContent).not.to.contain('Infinity');
    }
  });

  it('localizes the semantic name and visible values through strings and the host aria-label', async () => {
    const el = await fixture<LyraBudgetMeter>(html`
      <lr-budget-meter aria-label="Session quota" used="20" limit="50"
        .strings=${{ budgetMeterLabel: 'Run allowance', budgetMeterValue: '{used} / {limit}{unit}' }}></lr-budget-meter>
    `);
    expect(el.shadowRoot!.querySelector('[part="meter"]')?.getAttribute('aria-label')).to.equal('Session quota');
    expect(el.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('Run allowance');
    expect(el.shadowRoot!.querySelector('[part="value"]')?.textContent).to.contain('20 / 50');
  });

  it('restores the localized visible label when the label attribute is removed', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter label="Custom allowance"></lr-budget-meter>`);
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('Budget');
  });

  it('is accessible and stays within a narrow RTL allocation with a long unit', async () => {
    const el = await fixture<LyraBudgetMeter>(html`
      <lr-budget-meter dir="rtl" style="inline-size: 320px" used="23" limit="80" .unit=${'وحدة قياس طويلة للغاية '.repeat(8)}></lr-budget-meter>
    `);
    await expect(el).to.be.accessible();
    const host = el.getBoundingClientRect();
    const base = el.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect();
    const value = el.shadowRoot!.querySelector('[part="value"]')!.getBoundingClientRect();
    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
    expect(base.left).to.be.at.least(host.left - 1);
    expect(base.right).to.be.at.most(host.right + 1);
    expect(value.left).to.be.at.least(host.left - 1);
    expect(value.right).to.be.at.most(host.right + 1);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="value"]')!).direction).to.equal('rtl');
  });
});

describe('lr-budget-meter heading', () => {
  it('follows heading-level, drops heading semantics for none, and renders nothing for an empty label', async () => {
    const heading = (el: LyraBudgetMeter): Element | null => el.shadowRoot!.querySelector('[part="label"]');
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="1" limit="2" heading-level="4"></lr-budget-meter>`);
    expect([heading(el)!.getAttribute('role'), heading(el)!.getAttribute('aria-level')]).to.deep.equal(['heading', '4']);
    el.removeAttribute('heading-level');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label"]')!.getAttribute('aria-level')).to.equal('2');
    el.headingLevel = 'none';
    await el.updateComplete;
    expect(heading(el)!.getAttribute('role')).to.equal(null);
    el.label = '';
    await el.updateComplete;
    expect(heading(el) === null).to.equal(true);
  });
});

it('keeps sub-cent amounts distinct in the visible total and accessible meter', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter
    lang="en-US" used="0.001" limit="0.004" unit="USD"
  ></lr-budget-meter>`);
  const root = el.shadowRoot!;
  const value = root.querySelector('[part="value"]')!;
  const meter = root.querySelector('[part="meter"]')!;
  expect(value.textContent).to.equal('0.001 of 0.004 USD');
  expect(meter.getAttribute('aria-valuetext')).to.equal(value.textContent);
  expect(meter.getAttribute('aria-valuenow')).to.equal('0.001');
  expect(meter.getAttribute('aria-valuemax')).to.equal('0.004');
  expect(root.querySelector('[part="percent"]')?.textContent).to.contain('25%');

  el.used = 0;
  await el.updateComplete;
  expect(value.textContent).to.equal('0 of 0.004 USD');
  expect(meter.getAttribute('aria-valuetext')).to.equal(value.textContent);

  el.used = 0.125;
  el.limit = 1;
  await el.updateComplete;
  expect(value.textContent).to.equal('0.13 of 1 USD');
  expect(meter.getAttribute('aria-valuetext')).to.equal(value.textContent);
});

it('reports the actual percentage used past the limit while the fill clamps', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="125" limit="100"></lr-budget-meter>`);
  expect(el.shadowRoot!.querySelector('[part="percent"]')?.textContent?.trim()).to.equal('125% used');
  expect((el.shadowRoot!.querySelector('[part="fill"]') as HTMLElement).style.inlineSize).to.equal('100%');
  el.used = 99.95;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="percent"]')?.textContent?.trim()).to.equal('99.95% used');
  el.used = 100.4;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="percent"]')?.textContent?.trim()).to.equal('100.4% used');
  expect(el.shadowRoot!.querySelector('[part="exceeded"]') !== null).to.equal(true);
});

it('does not read as 100% used when the usage ratio overflows', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="1e308" limit="1e-10"></lr-budget-meter>`);
  const percent = el.shadowRoot!.querySelector('[part="percent"]')?.textContent?.trim() ?? '';
  expect(percent).to.not.equal('100% used');
  expect(percent).to.contain('∞');
  expect(el.shadowRoot!.querySelector('[part="exceeded"]') !== null).to.equal(true);
});

it('keeps a borderless Highlight fill and inset CanvasText track outline in forced-colors mode', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const empty = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="0" limit="100"></lr-budget-meter>`);
    const emptyFill = empty.shadowRoot!.querySelector<HTMLElement>('[part="fill"]')!;
    const emptyFillStyle = getComputedStyle(emptyFill);
    expect(emptyFillStyle.boxSizing).to.equal('border-box');
    expect(emptyFillStyle.borderTopWidth).to.equal('0px');
    expect(emptyFill.getBoundingClientRect().width).to.equal(0);

    const filled = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="50" limit="100"></lr-budget-meter>`);
    const track = filled.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
    const fill = filled.shadowRoot!.querySelector<HTMLElement>('[part="fill"]')!;
    const trackStyle = getComputedStyle(track);
    const fillStyle = getComputedStyle(fill);
    expect(trackStyle.outlineStyle).to.equal('solid');
    expect(trackStyle.outlineColor).to.equal(resolvedInShadow(filled, 'outline-color: CanvasText', 'outline-color'));
    expect(parseFloat(trackStyle.outlineOffset)).to.be.lessThan(0);
    expect(fillStyle.borderTopWidth).to.equal('0px');
    expect(fillStyle.backgroundColor).to.equal(
      resolvedInShadow(filled, 'forced-color-adjust: none; background-color: Highlight', 'background-color'),
    );
    if (CSS.supports('forced-color-adjust', 'none')) {
      expect(fillStyle.getPropertyValue('forced-color-adjust')).to.equal('none');
    }
  } finally {
    await setForcedColors('none');
  }
});

describe('lr-budget-meter warning-at threshold', () => {
  it('activates warning state at warning-at without affecting unset default, supports custom color, strings, and polite announcements', async () => {
    const beforeNodes = new Set(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`));
    const latestAnnouncement = (): string =>
      [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)]
        .filter((node) => !beforeNodes.has(node))
        .at(-1)?.textContent ?? '';

    // Unset warning-at keeps default behavior (no warning part or data-warning).
    const plain = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="90" limit="100"></lr-budget-meter>`);
    expect(plain.hasAttribute('data-warning')).to.equal(false);
    expect(plain.shadowRoot!.querySelector('[part="warning"]') === null).to.equal(true);

    // Out-of-range warning-at values (0, 1, negative) stay inactive.
    for (const ignored of ['0', '1', '-0.2', '1.5', '']) {
      plain.setAttribute('warning-at', ignored);
      await plain.updateComplete;
      expect(plain.hasAttribute('data-warning')).to.equal(false);
      expect(plain.shadowRoot!.querySelector('[part="warning"]') === null).to.equal(true);
    }

    const el = await fixture<LyraBudgetMeter>(html`
      <lr-budget-meter
        used="79"
        limit="100"
        warning-at="0.8"
        style="--lr-budget-meter-warning-color: rgb(160, 90, 0);"
        .strings=${{ timelineItemVariantWarning: 'Approaching budget limit' }}
      ></lr-budget-meter>
    `);
    expect(el.hasAttribute('data-warning')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="warning"]') === null).to.equal(true);
    expect(latestAnnouncement()).to.equal('');

    el.used = 80;
    await el.updateComplete;
    const warningPart = el.shadowRoot!.querySelector<HTMLElement>('[part="warning"]')!;
    const fill = el.shadowRoot!.querySelector<HTMLElement>('[part="fill"]')!;
    const meterEl = el.shadowRoot!.querySelector<HTMLElement>('[part="meter"]')!;
    expect(el.hasAttribute('data-warning')).to.equal(true);
    expect(fill.hasAttribute('data-warning')).to.equal(true);
    expect(warningPart.textContent).to.equal('Approaching budget limit');
    expect(meterEl.getAttribute('aria-describedby')).to.equal(warningPart.id);
    expect(getComputedStyle(fill).backgroundColor).to.equal('rgb(160, 90, 0)');
    expect(getComputedStyle(warningPart).color).to.equal('rgb(160, 90, 0)');
    expect(latestAnnouncement()).to.equal('Approaching budget limit');
    await expect(el).to.be.accessible();

    // At 100% still warning (not exceeded); at 101% exceeded supersedes warning and announces exceeded.
    el.used = 100;
    await el.updateComplete;
    expect(el.hasAttribute('data-warning')).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="exceeded"]') === null).to.equal(true);

    el.used = 101;
    await el.updateComplete;
    expect(el.hasAttribute('data-warning')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="warning"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="exceeded"]') != null).to.equal(true);
    expect(latestAnnouncement()).to.equal('Budget exceeded');

    // Cross-document adoption resets the announcer cleanly without throwing.
    const foreignDoc = document.implementation.createHTMLDocument('foreign');
    foreignDoc.adoptNode(el);
    expect(el.ownerDocument === foreignDoc).to.equal(true);
  });
});
