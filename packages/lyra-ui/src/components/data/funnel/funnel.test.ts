import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { expect, fixture, html } from '@open-wc/testing';
import type { LyraFunnel, LyraFunnelStage } from './funnel.class.js';
import '../../lr-funnel.js';

const SIGNUP_FUNNEL: LyraFunnelStage[] = [
  { label: 'Visited', value: 12_000 },
  { label: 'Signed up', value: 4800 },
  { label: 'Activated', value: 1200 },
];

function part(el: LyraFunnel, name: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
}

function parts(el: LyraFunnel, name: string): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
}

// Locale-aware formatters use narrow/non-breaking spaces (German percent, French grouping);
// normalize them so assertions read as plain text.
function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ').trim();
}

expectLocaleFallback('de-DE', ['chart', 'comparePanel', 'funnelDropoffDecreased']);

describe('<lr-funnel>', () => {
  it('renders one stage per entry with both the absolute value and the share of the FIRST stage, and stays accessible', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel label="Signup funnel" .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    await el.updateComplete;

    expect(parts(el, 'stage').length).to.equal(3);
    expect(parts(el, 'stage-label').map(text)).to.deep.equal([
      'Visited',
      'Signed up',
      'Activated',
    ]);
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['12,000', '4,800', '1,200']);
    // Normalized to the first stage (12,000), never to the data maximum.
    expect(parts(el, 'stage-share').map(text)).to.deep.equal(['100%', '40%', '10%']);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal([
      '100%',
      '40%',
      '10%',
    ]);
    await expect(el).to.be.accessible();
  });

  it('formats stage values through valueFormatter, falling back when it throws, and leaves shares alone', async () => {
    const formatter = (value: number) => {
      if (value === 1200) throw new Error('formatter failed');
      return `${value / 1000}K users`;
    };
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${SIGNUP_FUNNEL} .valueFormatter=${formatter}></lr-funnel>`);
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['12K users', '4.8K users', '1,200']);
    expect(parts(el, 'stage-share').map(text)).to.deep.equal(['100%', '40%', '10%']);
    el.valueFormatter = undefined;
    await el.updateComplete;
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['12,000', '4,800', '1,200']);
  });

  it('names the stage list from label, and lets a host aria-label win', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel label="Signup funnel" .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    expect(part(el, 'stages')?.getAttribute('aria-label')).to.equal('Signup funnel');

    el.setAttribute('aria-label', 'Q3 cohort');
    await el.updateComplete;
    expect(part(el, 'stages')?.getAttribute('aria-label')).to.equal('Q3 cohort');
  });

  it('announces drop-off between consecutive stages and can switch it off', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${SIGNUP_FUNNEL}></lr-funnel>`);
    // No drop-off row above the first stage; one above each later stage.
    expect(parts(el, 'dropoff').map(text)).to.deep.equal(['decreased 60%', 'decreased 75%']);

    el.withoutDropoff = true;
    await el.updateComplete;
    expect(parts(el, 'dropoff').length).to.equal(0);
  });

  it('omits the drop-off rows with the plain-HTML without-dropoff attribute', async () => {
    const el = (await fixture(
      html`<lr-funnel without-dropoff .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    )) as LyraFunnel;
    expect(el.withoutDropoff).to.be.true;
    await el.updateComplete;
    expect(parts(el, 'dropoff').length).to.equal(0);
  });

  it('reports a re-entry stage above 100% in text while clamping its bar', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        .stages=${[
          { label: 'Trial', value: 100 },
          { label: 'Re-engaged', value: 150 },
        ]}
      ></lr-funnel>`,
    );
    expect(parts(el, 'stage-share').map(text)).to.deep.equal(['100%', '150%']);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['100%', '100%']);
    expect(parts(el, 'bar-overflow').length).to.equal(1);
    expect(parts(el, 'dropoff').map(text)).to.deep.equal(['increased 50%']);
    // The clamped bar cannot show that it ran past the end, so the end cap does.
    const [normal, overflowed] = parts(el, 'bar');
    expect(getComputedStyle(normal!).borderInlineEndWidth).to.equal('0px');
    expect(getComputedStyle(overflowed!).borderInlineEndWidth).to.not.equal('0px');
    // The extra part token must not cost the bar its own styling: an exact [part='bar'] selector
    // silently stops matching part="bar bar-overflow", and nothing but a rendered check sees it.
    const overflowStyle = getComputedStyle(overflowed!);
    const normalStyle = getComputedStyle(normal!);
    expect(overflowStyle.position).to.equal('absolute');
    expect(overflowStyle.backgroundColor).to.equal(normalStyle.backgroundColor);
    expect(parts(el, 'bar')[1]!.getBoundingClientRect().height).to.be.greaterThan(0);
  });

  it('suppresses shares when the first stage is zero, keeping the values readable', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        .stages=${[
          { label: 'Visited', value: 0 },
          { label: 'Signed up', value: 40 },
        ]}
      ></lr-funnel>`,
    );
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['0', '40']);
    expect(parts(el, 'stage-share').length).to.equal(0);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['0%', '0%']);
    // A drop-off from a zero baseline is undefined, so nothing is claimed about it.
    expect(parts(el, 'dropoff').length).to.equal(0);
  });

  it('renders a single stage without any drop-off row', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel .stages=${[{ label: 'Visited', value: 9 }]}></lr-funnel>`,
    );
    expect(parts(el, 'stage').length).to.equal(1);
    expect(parts(el, 'dropoff').length).to.equal(0);
    expect(text(part(el, 'stage-share'))).to.equal('100%');
  });

  it('renders a localized empty state instead of a list when there are no stages', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel></lr-funnel>`);
    expect(text(part(el, 'empty'))).to.equal('No data');
    expect(parts(el, 'stages').length).to.equal(0);
    await expect(el).to.be.accessible();
  });

  it('normalizes the comparison series to its OWN first stage and pairs it by index', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        .stages=${SIGNUP_FUNNEL}
        .comparison=${[
          { label: 'Visited', value: 50 },
          { label: 'Signed up', value: 30 },
        ]}
        comparison-label="Peer group"
      ></lr-funnel>`,
    );
    // 50 -> 100%, 30 -> 60%; the third stage has no counterpart at all.
    expect(parts(el, 'comparison-bar').map((bar) => bar.style.inlineSize)).to.deep.equal([
      '100%',
      '60%',
    ]);
    expect(parts(el, 'comparison-value').map(text)).to.deep.equal([
      'Peer group: 100%',
      'Peer group: 60%',
    ]);
    // A bar with an outline behind it is inset so the outline stays visible; the unpaired third
    // stage keeps a full-height bar.
    const bars = parts(el, 'bar');
    const paired = bars[0]!.getBoundingClientRect();
    const unpaired = bars[2]!.getBoundingClientRect();
    expect(paired.height).to.be.lessThan(unpaired.height);
    await expect(el).to.be.accessible();
  });

  it('ignores comparison entries beyond the stage count', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        .stages=${[{ label: 'Visited', value: 10 }]}
        .comparison=${[
          { label: 'a', value: 4 },
          { label: 'b', value: 2 },
          { label: 'c', value: 1 },
        ]}
      ></lr-funnel>`,
    );
    expect(parts(el, 'comparison-bar').length).to.equal(1);
    expect(text(part(el, 'comparison-value'))).to.equal('Comparison: 100%');
  });

  it('treats non-finite stage values as no data rather than producing NaN geometry', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        .stages=${[
          { label: 'Visited', value: 200 },
          { label: 'Broken', value: Number.NaN },
          { label: 'Infinite', value: Number.POSITIVE_INFINITY },
        ]}
      ></lr-funnel>`,
    );
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['200', 'No data', 'No data']);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['100%', '0%', '0%']);
  });

  it('omits malformed stage records while retaining valid neighbors in both series', async () => {
    const stages = [
      { label: 'Visited', value: 200 },
      null,
      { label: 'Converted', value: 50 },
    ] as unknown as LyraFunnelStage[];
    const comparison = [
      { label: 'Visited', value: 100 },
      null,
      { label: 'Converted', value: 40 },
    ] as unknown as LyraFunnelStage[];
    const el = await fixture<LyraFunnel>(html`
      <lr-funnel .stages=${stages} .comparison=${comparison}></lr-funnel>
    `);
    await el.updateComplete;

    // Both series are owned: the public getters expose detached, frozen snapshots.
    expect([el.stages === stages, Object.isFrozen(el.stages)]).to.deep.equal([false, true]);
    expect([el.comparison === comparison, Object.isFrozen(el.comparison)]).to.deep.equal([false, true]);
    expect(parts(el, 'stage-label').map(text)).to.deep.equal(['Visited', 'Converted']);
    expect(parts(el, 'comparison-value').map(text)).to.deep.equal(['Comparison: 100%', 'Comparison: 40%']);
  });

  it('keeps valid stages when the comparison array has been revoked', async () => {
    const revoked = Proxy.revocable<LyraFunnelStage[]>([], {});
    revoked.revoke();
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${[{ label: 'Visited', value: 200 }]}></lr-funnel>`);
    el.comparison = revoked.proxy;
    await el.updateComplete;
    expect(parts(el, 'stage-label').map(text)).to.deep.equal(['Visited']);
    expect(parts(el, 'comparison-bar').length).to.equal(0);
  });

  it('uses the array length descriptor without calling a length getter', async () => {
    let lengthReads = 0;
    const stages = new Proxy([{ label: 'Visited', value: 200 }], {
      get(target, key, receiver) {
        if (key === 'length') {
          lengthReads++;
          throw new Error('Length access rejected');
        }
        return Reflect.get(target, key, receiver);
      },
    });
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${stages}></lr-funnel>`);
    expect(parts(el, 'stage-label').map(text)).to.deep.equal(['Visited']);
    expect(lengthReads).to.equal(0);
    el.stages = new Proxy(stages, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('Length reflection rejected');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    await el.updateComplete;
    expect(parts(el, 'stage-label').length).to.equal(0);
  });

  it('formats values and shares through the effective locale, never a hardcoded English one', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        locale="de-DE"
        share-precision="1"
        .stages=${[
          { label: 'Besucht', value: 12_000 },
          { label: 'Registriert', value: 4800 },
        ]}
      ></lr-funnel>`,
    );
    expect(parts(el, 'stage-value').map(text)).to.deep.equal(['12.000', '4.800']);
    expect(parts(el, 'stage-share').map(text)).to.deep.equal(['100,0 %', '40,0 %']);
  });

  it('lets a strings override reach the DOM for every localized message', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel></lr-funnel>`);
    expect(text(part(el, 'empty'))).to.equal('No data');

    el.strings = { noData: 'Nothing yet' };
    await el.updateComplete;
    expect(text(part(el, 'empty'))).to.equal('Nothing yet');
  });

  it('uses funnel-specific overrides for comparison and drop-off text', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel
      .stages=${[{ label: 'Start', value: 10 }, { label: 'End', value: 5 }]}
      .comparison=${[{ label: 'Start', value: 10 }, { label: 'End', value: 8 }]}
    ></lr-funnel>`);
    el.strings = {
      funnelComparisonShare: 'Peer {label} has {value}',
      funnelDropoffDecreased: 'Lost {value}',
    };
    await el.updateComplete;
    expect(text(parts(el, 'comparison-value')[1])).to.equal('Peer Comparison has 80%');
    expect(text(part(el, 'dropoff'))).to.equal('Lost 50%');
  });

  it('grows every bar from the inline-start edge in both directions', async () => {
    const rtl = await fixture<LyraFunnel>(
      html`<lr-funnel
        dir="rtl"
        .stages=${SIGNUP_FUNNEL}
        .comparison=${SIGNUP_FUNNEL}
      ></lr-funnel>`,
    );
    const rtlTrack = parts(rtl, 'track')[1]!.getBoundingClientRect();
    const rtlBar = parts(rtl, 'bar')[1]!.getBoundingClientRect();
    const rtlGhost = parts(rtl, 'comparison-bar')[1]!.getBoundingClientRect();
    // A 40% bar hugs the right edge under rtl and leaves the left edge clear.
    expect(Math.round(rtlBar.right)).to.equal(Math.round(rtlTrack.right));
    expect(rtlBar.left).to.be.greaterThan(rtlTrack.left);
    expect(Math.round(rtlGhost.right)).to.equal(Math.round(rtlTrack.right));
    // The component never sets its own direction; it reads the inherited one.
    expect(rtl.getAttribute('dir')).to.equal('rtl');

    const ltr = await fixture<LyraFunnel>(
      html`<lr-funnel .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    const ltrTrack = parts(ltr, 'track')[1]!.getBoundingClientRect();
    const ltrBar = parts(ltr, 'bar')[1]!.getBoundingClientRect();
    expect(Math.round(ltrBar.left)).to.equal(Math.round(ltrTrack.left));
    expect(ltrBar.right).to.be.lessThan(ltrTrack.right);
  });

  it('stops bar motion under prefers-reduced-motion', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${SIGNUP_FUNNEL}></lr-funnel>`);
    const bar = part(el, 'bar')!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      expect(getComputedStyle(bar).transitionProperty).to.equal('none');
      return;
    }
    expect(getComputedStyle(bar).transitionProperty).to.equal('inline-size');

    const reducedRule = el.shadowRoot!.adoptedStyleSheets
      .flatMap((sheet) => [...sheet.cssRules])
      .find(
        (rule): rule is CSSMediaRule =>
          rule instanceof CSSMediaRule &&
          rule.conditionText === '(prefers-reduced-motion: reduce)' &&
          [...rule.cssRules].some(
            (nested) => nested instanceof CSSStyleRule && nested.selectorText.includes('bar'),
          ),
      );
    expect(reducedRule !== undefined).to.equal(true);
    const originalCondition = reducedRule!.media.mediaText;
    try {
      reducedRule!.media.mediaText = 'all';
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(bar).transitionProperty).to.equal('none');
    } finally {
      reducedRule!.media.mediaText = originalCondition;
    }
  });

  it('fits a 320px allocation with unbreakable long labels without overflowing', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel
        style="inline-size: 320px"
        .stages=${[
          { label: 'reached-the-pricing-page-from-paid-search-campaign-42', value: 12_000 },
          { label: 'started-a-trial-after-reading-the-pricing-page-twice', value: 800 },
        ]}
      ></lr-funnel>`,
    );
    await el.updateComplete;
    const base = part(el, 'base')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('gives the stage name its own line once the container query fires, not the viewport', async () => {
    const wide = await fixture<LyraFunnel>(
      html`<lr-funnel style="inline-size: 640px" .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    const narrow = await fixture<LyraFunnel>(
      html`<lr-funnel style="inline-size: 240px" .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    await Promise.all([wide.updateComplete, narrow.updateComplete]);

    const wideLabel = part(wide, 'stage-label')!.getBoundingClientRect();
    const wideValue = part(wide, 'stage-value')!.getBoundingClientRect();
    expect(Math.round(wideLabel.top)).to.equal(Math.round(wideValue.top));

    const narrowLabel = part(narrow, 'stage-label')!.getBoundingClientRect();
    const narrowValue = part(narrow, 'stage-value')!.getBoundingClientRect();
    expect(narrowValue.top).to.be.greaterThan(narrowLabel.top);
  });
});

describe('<lr-funnel> render cap', () => {
  it('caps rendered stage bars at 500 and shows a localized truncation notice', async () => {
    const manyStages: LyraFunnelStage[] = Array.from({ length: 520 }, (_unused, index) => ({
      label: `Stage ${index}`,
      value: 520 - index,
    }));
    const el = await fixture<LyraFunnel>(html`<lr-funnel .stages=${manyStages}></lr-funnel>`);
    await el.updateComplete;

    expect(parts(el, 'stage').length, 'the stage-list projection stays capped').to.equal(500);
    const limit = part(el, 'limit');
    expect(limit, 'a localized truncation notice is shown').to.exist;
    expect(text(limit)).to.contain('500');
    // Every surviving stage's share is still measured against the TRUE first stage (520), not
    // recomputed against whatever happens to be the last rendered stage.
    expect(parts(el, 'stage-share').map(text)[0]).to.equal('100%');
  });

  it('renders no truncation notice at or under the render cap', async () => {
    const el = await fixture<LyraFunnel>(
      html`<lr-funnel .stages=${SIGNUP_FUNNEL}></lr-funnel>`,
    );
    await el.updateComplete;
    expect(part(el, 'limit') === null).to.equal(true);
  });
});

describe('<lr-funnel> grid/flex stretch', () => {
  it('stretches [part="base"] to fill a CSS Grid row, matching a taller sibling instead of leaving blank space', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="display: grid; grid-template-columns: 1fr 1fr; inline-size: 600px;">
        <lr-funnel .stages=${SIGNUP_FUNNEL.slice(0, 1)}></lr-funnel>
        <div style="block-size: 400px;">tall sibling</div>
      </div>
    `);
    const funnel = wrapper.querySelector('lr-funnel') as LyraFunnel;
    await funnel.updateComplete;

    const hostRect = funnel.getBoundingClientRect();
    // The grid row stretched the host to match the taller sibling (default align-items: stretch).
    expect(hostRect.height).to.be.greaterThan(100);

    const baseRect = part(funnel, 'base')!.getBoundingClientRect();
    // [part="base"] must fill its own host's full measured height, not shrink-wrap to its own
    // (shorter) content and leave visible blank grid-track space below the host.
    expect(baseRect.height).to.be.closeTo(hostRect.height, 1);
  });
});

it('uses the localized default name for a whitespace-only label', async () => {
  const el = await fixture<LyraFunnel>(html`<lr-funnel label="   " .stages=${SIGNUP_FUNNEL}></lr-funnel>`);
  const reference = await fixture<LyraFunnel>(html`<lr-funnel .stages=${SIGNUP_FUNNEL}></lr-funnel>`);
  expect(part(el, 'stages')!.getAttribute('aria-label')!.trim()).to.not.equal('');
  expect(part(el, 'stages')!.getAttribute('aria-label')).to.equal(part(reference, 'stages')!.getAttribute('aria-label'));
});

describe('.strings overrides (every localize() key)', () => {
  // Every key `<lr-funnel>` localizes, each proven to reach the rendered DOM through a `.strings`
  // override. Markers are distinctive (not the production English) so a dropped override fails.
  const strings = {
    chart: 'CHART-MARKER',
    comparePanel: 'COMPARE-MARKER',
    funnelComparisonShare: 'SHARE-MARKER {label} {value}',
    noData: 'EMPTY-MARKER',
    trendUnchanged: 'UNCHANGED-MARKER',
    funnelDropoffIncreased: 'UP-MARKER {value}',
    funnelDropoffDecreased: 'DOWN-MARKER {value}',
    funnelStagesLimit: 'CAP-MARKER {count}',
    funnelStagesInputLimit: 'ADMIT-MARKER {count}/{total}',
  };
  const stages = [100, 50, 50, 80].map((value, index) => ({ label: `S${index}`, value }));

  it('routes the list name, drop-off and comparison keys to the DOM', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel .strings=${strings} .stages=${stages} .comparison=${stages}></lr-funnel>`);
    expect(part(el, 'stages')!.getAttribute('aria-label')).to.equal('CHART-MARKER');
    expect(parts(el, 'dropoff').map(text)).to.deep.equal(['DOWN-MARKER 50%', 'UNCHANGED-MARKER', 'UP-MARKER 60%']);
    expect(text(part(el, 'comparison-value'))).to.equal('SHARE-MARKER COMPARE-MARKER 100%');
  });

  it('routes noData, funnelStagesLimit and funnelStagesInputLimit to the DOM', async () => {
    const el = await fixture<LyraFunnel>(html`<lr-funnel .strings=${strings}></lr-funnel>`);
    expect(text(part(el, 'empty'))).to.equal('EMPTY-MARKER');
    el.stages = Array.from({ length: 501 }, (_unused, index) => ({ label: `S${index}`, value: 501 - index }));
    await el.updateComplete;
    expect(text(part(el, 'limit'))).to.match(/^CAP-MARKER \S+$/);
    const { expectDevWarning } = await import('../../../../test/expected-dev-warnings.js');
    expectDevWarning('lyra-collection-truncated:lr-funnel:stages');
    el.stages = Array.from({ length: 10_001 }, (_unused, index) => (index === 0 ? { label: 'Head', value: 1 } : null)) as never;
    await el.updateComplete;
    expect(text(part(el, 'limit'))).to.match(/^ADMIT-MARKER \S+\/\S+$/);
  });
});

it('isolates caller stage labels under an RTL host', async () => {
  const el = (await fixture(html`<lr-funnel dir="rtl" label="Funnel" .stages=${[{ label: '(draft)', value: 10 }]}></lr-funnel>`)) as LyraFunnel;
  const node = el.shadowRoot!.querySelector('[part="stage-label"] > bdi');
  expect(node ? `${node.getAttribute('dir')}:${node.textContent}` : null).to.equal('auto:(draft)');
});

it('normalizes negative zero and sub-precision negative shares to unsigned zero in stages and comparison', async () => {
  const series: LyraFunnelStage[] = [
    { label: 'Start', value: 100 },
    { label: 'Negative zero', value: -0 },
    { label: 'Sub-precision negative', value: -1e-25 },
  ];
  const el = await fixture<LyraFunnel>(
    html`<lr-funnel .stages=${series} .comparison=${series}></lr-funnel>`,
  );
  expect(parts(el, 'stage-share').map(text)).to.deep.equal(['100%', '0%', '0%']);
  expect(parts(el, 'comparison-value').map(text)).to.deep.equal([
    'Comparison: 100%',
    'Comparison: 0%',
    'Comparison: 0%',
  ]);
});

it('renders no template whitespace inside funnel track or base under white-space: pre', async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div><lr-funnel .stages=${SIGNUP_FUNNEL} .comparison=${SIGNUP_FUNNEL}></lr-funnel></div>`,
  );
  wrapper.style.whiteSpace = 'pre';
  const el = wrapper.querySelector<LyraFunnel>('lr-funnel')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
});
