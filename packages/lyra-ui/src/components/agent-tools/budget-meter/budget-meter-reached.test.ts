import { expect, fixture, html } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-budget-meter.js';
import type { LyraBudgetMeter } from '../../lr-budget-meter.js';

const part = (el: LyraBudgetMeter, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
const states = (el: LyraBudgetMeter): string[] =>
  ['warning', 'reached', 'exceeded'].filter((name) => part(el, name) !== null);
const described = (el: LyraBudgetMeter): string[] =>
  (part(el, 'meter')!.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
    .map((id) => el.shadowRoot!.getElementById(id)?.textContent ?? 'missing');

describe('lr-budget-meter reached-at-limit', () => {
  it('keeps the limit in the warning or normal state while unset', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="100" limit="100"></lr-budget-meter>`);
    expect(el.reachedAtLimit).to.equal(false);
    expect(states(el)).to.deep.equal([]);
    el.warningAt = 0.8;
    await el.updateComplete;
    expect(states(el)).to.deep.equal(['warning']);
    el.warningAt = undefined;
    el.used = 0.1 + 0.2;
    el.limit = 0.3;
    await el.updateComplete;
    expect(states(el)).to.deep.equal(['exceeded']);
    expect(el.hasAttribute('data-reached')).to.equal(false);
  });

  it('shows, colours, describes and localizes the reached state', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="100" limit="100" warning-at="0.8" reached-at-limit
      style="--lr-budget-meter-reached-color: rgb(120, 60, 0)"></lr-budget-meter>`);
    expect(states(el)).to.deep.equal(['reached']);
    expect(part(el, 'reached')!.textContent).to.equal('Budget limit reached');
    expect(described(el)).to.deep.equal(['Budget limit reached']);
    expect([el.hasAttribute('data-reached'), el.hasAttribute('data-warning')]).to.deep.equal([true, false]);
    expect(getComputedStyle(part(el, 'reached')!).color).to.equal('rgb(120, 60, 0)');
    expect(getComputedStyle(part(el, 'fill')!).backgroundColor).to.equal('rgb(120, 60, 0)');
    el.style.removeProperty('--lr-budget-meter-reached-color');
    el.strings = { budgetMeterReached: 'Nothing left' };
    await el.updateComplete;
    expect(part(el, 'reached')!.textContent).to.equal('Nothing left');
    await expect(el).to.be.accessible();
  });

  it('absorbs decimal rounding on both sides but compares whole numbers exactly', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter lang="en" reached-at-limit></lr-budget-meter>`);
    const at = async (used: number, limit: number): Promise<string[]> => {
      el.used = used;
      el.limit = limit;
      await el.updateComplete;
      return states(el);
    };
    for (const [used, limit] of [[0.1 + 0.2, 0.3], [0.7 + 0.1, 0.8]] as const) {
      expect(used === limit, 'the fixture must carry a rounding error').to.equal(false);
      expect(await at(used, limit)).to.deep.equal(['reached']);
      expect(part(el, 'percent')!.textContent).to.equal('100% used');
      expect(part(el, 'meter')!.getAttribute('aria-valuenow')).to.equal(String(limit));
      expect(part(el, 'fill')!.style.inlineSize).to.equal('100%');
    }
    expect(await at(0.3001, 0.3)).to.deep.equal(['exceeded']);
    expect(await at(0.2999, 0.3)).to.deep.equal([]);
    expect(await at(9_000_000_000_000_001, 9_000_000_000_000_000)).to.deep.equal(['exceeded']);
    expect(await at(8_999_999_999_999_999, 9_000_000_000_000_000)).to.deep.equal([]);
    expect(await at(0, 0)).to.deep.equal(['reached']);
    expect(await at(1e-15, 0)).to.deep.equal(['exceeded']);
    expect(await at(0, -1)).to.deep.equal([]);
  });

  it('announces each change between warning, reached and exceeded once', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="100" limit="100" warning-at="0.5" reached-at-limit></lr-budget-meter>`);
    expect(sinkTexts(), 'the initial state is not a change').to.deep.equal([]);
    const heard: string[] = [];
    for (const used of [101, 100, 100 + 1e-13, 90, 100, 10]) {
      const before = sinkTexts().length;
      el.used = used;
      await el.updateComplete;
      heard.push(sinkTexts().slice(before).join('|'));
    }
    expect(heard).to.deep.equal(['Budget exceeded', 'Budget limit reached', '', 'Warning', 'Budget limit reached', '']);
  });

  it('keeps the reached fill visible in forced colors', async () => {
    try {
      await setForcedColors('active');
      const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="1" limit="1" reached-at-limit></lr-budget-meter>`);
      expect(getComputedStyle(part(el, 'fill')!).backgroundColor)
        .to.not.equal(getComputedStyle(part(el, 'track')!).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-budget-meter without-percent and without-value', () => {
  it('leaves both readings out visually and keeps them on the meter', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter lang="en" used="125" limit="100" unit="tokens"></lr-budget-meter>`);
    expect([el.withoutPercent, el.withoutValue]).to.deep.equal([false, false]);
    expect(part(el, 'percent')!.textContent).to.equal('125% used');
    expect(part(el, 'value')!.textContent).to.equal('125 of 100 tokens');
    expect(described(el)).to.deep.equal(['Budget exceeded']);

    el.withoutPercent = true;
    el.withoutValue = true;
    await el.updateComplete;
    expect([part(el, 'percent') === null, part(el, 'value') === null]).to.deep.equal([true, true]);
    expect(part(el, 'base')!.innerText).to.not.match(/125/);
    expect(part(el, 'meter')!.getAttribute('aria-valuetext')).to.equal('125 of 100 tokens');
    expect(described(el)).to.deep.equal(['125% used', 'Budget exceeded']);
    await expect(el).to.be.accessible();
  });
});

describe('lr-budget-meter without-status', () => {
  it('leaves each state text out visually and keeps it in the meter description', async () => {
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter lang="en" used="90" limit="100"
      warning-at="0.8" reached-at-limit></lr-budget-meter>`);
    expect(el.withoutStatus).to.equal(false);
    expect(states(el)).to.deep.equal(['warning']);
    el.withoutStatus = true;
    for (const [used, text, flag] of [[90, 'Warning', 'warning'], [100, 'Budget limit reached', 'reached'], [125, 'Budget exceeded', 'exceeded']] as const) {
      el.used = used;
      await el.updateComplete;
      expect(states(el)).to.deep.equal([]);
      expect(part(el, 'base')!.innerText).to.not.include(text);
      expect(described(el)).to.deep.equal([text]);
      expect(part(el, 'fill')!.hasAttribute(`data-${flag}`)).to.equal(true);
    }
    await expect(el).to.be.accessible();
    el.limit = -1;
    await el.updateComplete;
    expect(part(el, 'unavailable')!.getClientRects().length).to.be.greaterThan(0);
  });
});

it('a plain frame lines the bar up with its container at every size', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter frame="plain" label="" used="1" limit="2"></lr-budget-meter>`);
  for (const size of ['xs', 's', 'm', 'l'] as const) {
    el.size = size;
    await el.updateComplete;
    const [host, track] = [el.getBoundingClientRect(), part(el, 'track')!.getBoundingClientRect()];
    expect([track.left - host.left, host.right - track.right, track.top - host.top], size).to.deep.equal([0, 0, 0]);
  }
});

it('tells large whole numbers apart', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter reached-at-limit used=${2 ** 53 + 2} limit=${2 ** 53}></lr-budget-meter>`);
  expect(states(el)).to.deep.equal(['exceeded']);
});
