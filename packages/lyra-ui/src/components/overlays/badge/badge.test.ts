import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-badge.js';
import '../../lr-tag.js';
import type { LyraBadge } from '../../lr-badge.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { captureDevWarnings, expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const UNNAMED_DOT = 'lr-badge:unnamed-dot';

class BadgeStartTextForwarder extends HTMLElement {
  constructor() {
    super();
    const badge = this.ownerDocument.createElement('lr-badge');
    const slot = this.ownerDocument.createElement('slot');
    slot.slot = 'start';
    badge.append(slot, this.ownerDocument.createTextNode('Label'));
    this.attachShadow({ mode: 'open' }).append(badge);
  }
}

class BadgeEndTextForwarder extends HTMLElement {
  constructor() {
    super();
    const badge = this.ownerDocument.createElement('lr-badge');
    const slot = this.ownerDocument.createElement('slot');
    slot.slot = 'end';
    badge.append(this.ownerDocument.createTextNode('Label'), slot);
    this.attachShadow({ mode: 'open' }).append(badge);
  }
}

if (!customElements.get('badge-start-text-forwarder')) {
  customElements.define('badge-start-text-forwarder', BadgeStartTextForwarder);
}
if (!customElements.get('badge-end-text-forwarder')) {
  customElements.define('badge-end-text-forwarder', BadgeEndTextForwarder);
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/** Resolves a `--lr-*` token to the same concrete computed string `getComputedStyle` reports for a
 *  rendered element, by applying it to `property` on a throwaway probe inside the badge's own light
 *  DOM. Custom properties inherit into slotted children, so the probe sees the identical token
 *  cascade the shadow tree does. Reading the custom property directly would not work: an
 *  unregistered custom property computes to its substituted token text (`0.375rem`), never to the
 *  used value the matching layout/paint property reports (`6px`).
 */
function resolved(host: HTMLElement, property: string, token: string): string {
  const probe = document.createElement('span');
  probe.style.setProperty(property, `var(${token})`);
  host.append(probe);
  const value = getComputedStyle(probe).getPropertyValue(property);
  probe.remove();
  return value;
}

const resolvedColor = (host: HTMLElement, property: 'background-color' | 'color', token: string): string =>
  resolved(host, property, token);

function base(el: HTMLElement): HTMLElement {
  return el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
}

it('renders a themed badge and tag alias', async () => {
  const el = await fixture(html`<div><lr-badge variant="success">Ready</lr-badge><lr-tag>Tag</lr-tag></div>`);
  expect(el.querySelector('lr-badge')?.textContent).to.contain('Ready');
  expect(el.querySelectorAll('lr-tag').length).to.equal(1);
  await expect(el.querySelector('lr-badge')!).to.be.accessible();
});

it('keeps static badge text out of a live-region role unless the author opts in', async () => {
  const el = (await fixture(html`<lr-badge>Person</lr-badge>`)) as LyraBadge;
  expect(el.hasAttribute('role')).to.be.false;

  el.textContent = 'Organization';
  await el.updateComplete;
  expect(el.hasAttribute('role')).to.be.false;

  el.setAttribute('role', 'status');
  expect(el.getAttribute('role')).to.equal('status');
});

it('honors inherited and direct public badge hooks without host defaults shadowing them', async () => {
  const wrapper = await fixture(html`
    <div style="--lr-badge-background: rgb(1, 2, 3); --lr-badge-radius: 7px">
      <lr-badge>Inherited</lr-badge>
      <lr-badge style="--lr-badge-background: rgb(4, 5, 6); --lr-badge-radius: 9px">Direct</lr-badge>
    </div>
  `);
  const [inherited, direct] = Array.from(wrapper.querySelectorAll('lr-badge')) as LyraBadge[];
  expect(getComputedStyle(base(inherited!)).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(base(inherited!)).borderRadius).to.equal('7px');
  expect(getComputedStyle(base(direct!)).backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(base(direct!)).borderRadius).to.equal('9px');
});

it('preserves author-owned host semantics without creating a shadow semantic owner', async () => {
  const el = (await fixture(
    html`<lr-badge>Deployment complete</lr-badge>`
  )) as LyraBadge;
  expect(el.hasAttribute('role')).to.be.false;
  expect(base(el).hasAttribute('role')).to.be.false;

  el.setAttribute('role', 'presentation');
  expect(el.getAttribute('role'), 'an authored static role remains authoritative').to.equal(
    'presentation'
  );
  await expect(el).to.be.accessible();
});

it('keeps author-owned semantics on a hydration-shaped mount and reconnect', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-badge') as LyraBadge;
  el.attachShadow({ mode: 'open' });
  el.textContent = 'Server status';
  container.append(el);
  await el.updateComplete;
  expect(el.hasAttribute('role')).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[role="status"]').length).to.equal(0);

  el.setAttribute('role', 'status');
  el.remove();
  container.append(el);
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('status');
});

it("preserves every valid upstream variant and size spelling as the observable public value", async () => {
  const el = (await fixture(html`
    <lr-badge variant="primary" size="small">Migrated badge</lr-badge>
  `)) as LyraBadge;

  expect(el.variant).to.equal("primary");
  expect(el.getAttribute("variant")).to.equal("primary");
  expect(el.matches('[variant="primary"][size="small"]')).to.be.true;
  expect(el.size).to.equal("small");
  expect(el.getAttribute("size")).to.equal("small");
  expect(el.dataset["effectiveVariant"]).to.equal("brand");
  expect(el.dataset["effectiveSize"]).to.equal("s");

  const canonical = (await fixture(html`
    <lr-badge variant="brand" size="s">Canonical badge</lr-badge>
  `)) as LyraBadge;
  expect(getComputedStyle(base(el)).backgroundColor).to.equal(
    getComputedStyle(base(canonical)).backgroundColor
  );
  expect(getComputedStyle(base(el)).fontSize).to.equal(
    getComputedStyle(base(canonical)).fontSize
  );

  const mutations: string[] = [];
  const observer = new MutationObserver((records) => {
    mutations.push(
      ...records.map(
        (record) =>
          (record.target as Element).getAttribute(record.attributeName!) ?? ""
      )
    );
  });
  observer.observe(el, {
    attributes: true,
    attributeFilter: ["variant", "size"],
  });
  el.variant = "primary";
  el.size = "large";
  await el.updateComplete;
  await Promise.resolve();
  observer.disconnect();

  expect(el.variant).to.equal("primary");
  expect(el.size).to.equal("large");
  expect(el.dataset["effectiveSize"]).to.equal("l");
  expect(el.outerHTML).to.contain('variant="primary"');
  expect(el.outerHTML).to.contain('size="large"');
  expect((el.cloneNode(true) as LyraBadge).getAttribute("size")).to.equal(
    "large"
  );
  expect(mutations).to.include("large");
});

it("normalizes unsupported variant and size writes on both attribute and property paths", async () => {
  const el = (await fixture(html`
    <lr-badge variant="unknown" size="huge">Safe badge</lr-badge>
  `)) as LyraBadge;

  expect(el.variant).to.equal("neutral");
  expect(el.getAttribute("variant")).to.equal("neutral");
  expect(el.size).to.equal("m");
  expect(el.getAttribute("size")).to.equal("m");
  expect(el.dataset["effectiveVariant"]).to.equal("neutral");
  expect(el.dataset["effectiveSize"]).to.equal("m");

  el.variant = "bogus" as LyraBadge["variant"];
  el.size = "bogus" as LyraBadge["size"];
  await el.updateComplete;
  expect(el.variant).to.equal("neutral");
  expect(el.getAttribute("variant")).to.equal("neutral");
  expect(el.size).to.equal("m");
  expect(el.getAttribute("size")).to.equal("m");
});

it('recognizes text forwarded through a composed slot in either adornment position', async () => {
  const startWrapper = await fixture<BadgeStartTextForwarder>(html`
    <badge-start-text-forwarder>+</badge-start-text-forwarder>
  `);
  const endWrapper = await fixture<BadgeEndTextForwarder>(html`
    <badge-end-text-forwarder>?</badge-end-text-forwarder>
  `);
  const startBadge = startWrapper.shadowRoot!.querySelector('lr-badge') as LyraBadge;
  const endBadge = endWrapper.shadowRoot!.querySelector('lr-badge') as LyraBadge;
  await Promise.all([startBadge.updateComplete, endBadge.updateComplete]);

  expect(startBadge.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!.hidden).to.equal(false);
  expect(endBadge.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!.hidden).to.equal(false);
});

it('defaults size to "m" and offers the same 2xs-xl scale as its sibling lr-chip', async () => {
  const el = (await fixture(html`<lr-badge>Default</lr-badge>`)) as LyraBadge;
  expect(el.size).to.equal('m');
  expect(getComputedStyle(base(el)).fontSize).to.equal(resolved(el, 'font-size', '--lr-font-size-sm'));
});

it('resizes the badge surface when size is set to a smaller or larger tier', async () => {
  const small = (await fixture(html`<lr-badge size="2xs">S</lr-badge>`)) as LyraBadge;
  const large = (await fixture(html`<lr-badge size="xl">L</lr-badge>`)) as LyraBadge;
  expect(parseFloat(getComputedStyle(base(small)).fontSize)).to.be.lessThan(
    parseFloat(getComputedStyle(base(large)).fontSize),
  );
  expect(parseFloat(getComputedStyle(base(small)).minBlockSize)).to.be.lessThan(
    parseFloat(getComputedStyle(base(large)).minBlockSize),
  );
});

// -- pill / corner radius ----------------------------------------------------

describe('pill', () => {
  it('renders a rounded rectangle by default, not a pill', async () => {
    const el = (await fixture(html`<lr-badge>Go</lr-badge>`)) as LyraBadge;
    expect(el.pill).to.be.false;
    expect(el.hasAttribute('pill')).to.be.false;
    // --lr-radius (the shared rounded-rectangle token) rather than --lr-radius-pill.
    expect(getComputedStyle(base(el)).borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius'));
    expect(getComputedStyle(base(el)).borderRadius).to.not.equal(
      resolved(el, 'border-radius', '--lr-radius-pill'),
    );
  });

  it('renders fully-rounded ends when pill is set, and reflects the attribute', async () => {
    const el = (await fixture(html`<lr-badge pill>Go</lr-badge>`)) as LyraBadge;
    expect(el.pill).to.be.true;
    expect(getComputedStyle(base(el)).borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius-pill'));

    el.pill = false;
    await el.updateComplete;
    expect(el.hasAttribute('pill')).to.be.false;
    expect(getComputedStyle(base(el)).borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius'));
  });

  it('carries pill through to lr-tag', async () => {
    const el = (await fixture(html`<lr-tag pill>Go</lr-tag>`)) as LyraBadge;
    expect(getComputedStyle(base(el)).borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius-pill'));
  });

  it('retunes the corner radius via --lr-badge-radius with no ::part(base) rule', async () => {
    const el = (await fixture(html`<lr-badge pill>Go</lr-badge>`)) as LyraBadge;
    el.style.setProperty('--lr-badge-radius', '3px');
    await el.updateComplete;
    expect(getComputedStyle(base(el)).borderRadius).to.equal('3px');
  });
});

// -- appearance --------------------------------------------------------------

describe('appearance', () => {
  it('defaults to filled-outlined, reproducing the tint/loud-border/loud-text treatment', async () => {
    const el = (await fixture(html`<lr-badge variant="brand">Brand</lr-badge>`)) as LyraBadge;
    expect(el.appearance).to.equal('filled-outlined');
    expect(el.getAttribute('appearance')).to.equal('filled-outlined');
    const surface = getComputedStyle(base(el));
    expect(surface.backgroundColor).to.equal(
      resolvedColor(el, 'background-color', '--lr-color-brand-quiet'),
    );
    expect(surface.borderTopColor).to.equal(resolvedColor(el, 'color', '--lr-color-brand'));
    expect(surface.color).to.equal(resolvedColor(el, 'color', '--lr-color-brand'));
  });

  it('keeps the neutral default on surface/border/text tokens', async () => {
    const el = (await fixture(html`<lr-badge>Neutral</lr-badge>`)) as LyraBadge;
    const surface = getComputedStyle(base(el));
    expect(surface.backgroundColor).to.equal(resolvedColor(el, 'background-color', '--lr-color-surface'));
    expect(surface.borderTopColor).to.equal(resolvedColor(el, 'color', '--lr-color-border-subtle'));
    expect(surface.color).to.equal(resolvedColor(el, 'color', '--lr-color-text'));
  });

  it('draws the neutral edge in the subtle border tier, not the control-grade border', async () => {
    const el = (await fixture(html`<lr-badge data-lr-theme-scope
      style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9);"
    >Neutral</lr-badge>`)) as LyraBadge;
    expect(getComputedStyle(base(el)).borderTopColor).to.equal('rgb(1, 2, 3)');
  });

  it('fills solidly with on-loud text for appearance="accent"', async () => {
    const el = (await fixture(html`<lr-badge variant="brand" appearance="accent">Brand</lr-badge>`)) as LyraBadge;
    const surface = getComputedStyle(base(el));
    expect(surface.backgroundColor).to.equal(resolvedColor(el, 'background-color', '--lr-color-brand'));
    expect(surface.color).to.equal(resolvedColor(el, 'color', '--lr-color-on-brand'));
  });

  it('drops the border for appearance="filled" and the fill for appearance="outlined"', async () => {
    const filled = (await fixture(html`<lr-badge variant="brand" appearance="filled">B</lr-badge>`)) as LyraBadge;
    expect(getComputedStyle(base(filled)).borderTopColor).to.equal(TRANSPARENT);
    expect(getComputedStyle(base(filled)).backgroundColor).to.equal(
      resolvedColor(filled, 'background-color', '--lr-color-brand-quiet'),
    );

    const outlined = (await fixture(html`<lr-badge variant="brand" appearance="outlined">B</lr-badge>`)) as LyraBadge;
    expect(getComputedStyle(base(outlined)).backgroundColor).to.equal(TRANSPARENT);
    expect(getComputedStyle(base(outlined)).borderTopColor).to.equal(
      resolvedColor(outlined, 'color', '--lr-color-brand'),
    );
  });

  it('drops both fill and border for appearance="plain" while keeping the label color', async () => {
    const el = (await fixture(html`<lr-badge variant="danger" appearance="plain">D</lr-badge>`)) as LyraBadge;
    const surface = getComputedStyle(base(el));
    expect(surface.backgroundColor).to.equal(TRANSPARENT);
    expect(surface.borderTopColor).to.equal(TRANSPARENT);
    expect(surface.color).to.equal(resolvedColor(el, 'color', '--lr-color-danger'));
    // The border box is preserved (transparent, not removed) so switching appearance never
    // shifts the badge's layout size.
    expect(parseFloat(surface.borderTopWidth)).to.be.greaterThan(0);
  });

  it('still lets --lr-badge-background/-border/-color override any appearance', async () => {
    const el = (await fixture(html`<lr-badge appearance="accent">Custom</lr-badge>`)) as LyraBadge;
    el.style.setProperty('--lr-badge-background', 'rgb(1, 2, 3)');
    el.style.setProperty('--lr-badge-border', 'rgb(4, 5, 6)');
    el.style.setProperty('--lr-badge-color', 'rgb(7, 8, 9)');
    await el.updateComplete;
    const surface = getComputedStyle(base(el));
    expect(surface.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(surface.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(surface.color).to.equal('rgb(7, 8, 9)');
  });

  it('applies to lr-tag on the same vocabulary', async () => {
    const el = (await fixture(html`<lr-tag variant="success" appearance="accent">T</lr-tag>`)) as LyraBadge;
    expect(getComputedStyle(base(el)).backgroundColor).to.equal(
      resolvedColor(el, 'background-color', '--lr-color-success'),
    );
  });
});

// -- attention ---------------------------------------------------------------

describe('attention', () => {
  const prefersReduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Every `@media (prefers-reduced-motion: reduce)` style rule, from every stylesheet the
   *  component actually adopted, that applies to the rendered element. Reading the live CSSOM
   *  (rather than substring-matching the exported source) proves the rule parsed, that its
   *  selector really matches the element, and that the declaration survived -- an invalid
   *  selector or declaration is dropped by the parser and simply never shows up here. */
  function reducedMotionRulesFor(el: HTMLElement, target: HTMLElement): CSSStyleRule[] {
    const found: CSSStyleRule[] = [];
    for (const sheet of el.shadowRoot!.adoptedStyleSheets) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (!(rule instanceof CSSMediaRule)) continue;
        if (!rule.conditionText.includes('prefers-reduced-motion: reduce')) continue;
        for (const inner of Array.from(rule.cssRules)) {
          if (inner instanceof CSSStyleRule && target.matches(inner.selectorText)) found.push(inner);
        }
      }
    }
    return found;
  }

  it('defaults to "none" and animates nothing', async () => {
    const el = (await fixture(html`<lr-badge>Quiet</lr-badge>`)) as LyraBadge;
    expect(el.attention).to.equal('none');
    expect(getComputedStyle(base(el)).animationName).to.equal('none');
  });

  it('runs an infinite pulse for attention="pulse" (full-motion branch)', async function () {
    if (prefersReduced()) this.skip();
    const el = (await fixture(html`<lr-badge attention="pulse">New</lr-badge>`)) as LyraBadge;
    const animation = getComputedStyle(base(el));
    expect(animation.animationName).to.not.equal('none');
    expect(animation.animationIterationCount).to.equal('infinite');
    expect(animation.animationDuration).to.equal(
      animation.getPropertyValue('--_lr-badge-attention-duration').trim(),
    );
  });

  it('runs an infinite bounce for attention="bounce" (full-motion branch)', async function () {
    if (prefersReduced()) this.skip();
    const el = (await fixture(html`<lr-badge attention="bounce">New</lr-badge>`)) as LyraBadge;
    const animation = getComputedStyle(base(el));
    expect(animation.animationName).to.not.equal('none');
    expect(animation.animationIterationCount).to.equal('infinite');
  });

  it('lets explicit attention="none" suppress the pulse shorthand', async function () {
    if (prefersReduced()) this.skip();
    const el = (await fixture(
      html`<lr-badge pulse attention="none">Quiet</lr-badge>`,
    )) as LyraBadge;

    expect(getComputedStyle(base(el)).animationName).to.equal('none');

    el.removeAttribute('attention');
    await el.updateComplete;
    expect(el.attention).to.equal('none');
    expect(el.hasAttribute('attention')).to.be.false;
    expect(getComputedStyle(base(el)).animationName).to.not.equal('none');
  });

  it('stops the attention animation entirely under prefers-reduced-motion: reduce', async () => {
    const el = (await fixture(html`<lr-badge attention="pulse">New</lr-badge>`)) as LyraBadge;

    if (prefersReduced()) {
      // The runner is already in the reduced branch, so assert the rendered result directly.
      expect(getComputedStyle(base(el)).animationName).to.equal('none');
      return;
    }
    // Otherwise assert the live CSSOM rule that governs the reduced branch: a real, parsed,
    // matching rule that hard-stops the animation. Chromium under @web/test-runner cannot be
    // switched into the reduced branch from inside the page, and this proves more than a
    // stylesheet substring match would.
    const killSwitch = reducedMotionRulesFor(el, base(el)).filter(
      (rule) =>
        rule.style.getPropertyValue('animation-name') === 'none' &&
        rule.style.getPropertyPriority('animation-name') === 'important',
    );
    expect(killSwitch.length, 'a matching reduced-motion rule must set animation: none !important').to.be.greaterThan(0);
  });

  it('carries attention through to lr-tag', async function () {
    if (prefersReduced()) this.skip();
    const el = (await fixture(html`<lr-tag attention="pulse">New</lr-tag>`)) as LyraBadge;
    expect(getComputedStyle(base(el)).animationName).to.not.equal('none');
  });
});

it('supports the mapped pulse boolean and --pulse-color hook', async () => {
  const el = (await fixture(html`
    <lr-badge pulse style="--pulse-color: rgb(1, 2, 3)">New</lr-badge>
  `)) as LyraBadge;
  expect(el.pulse).to.be.true;
  expect(el.hasAttribute('pulse')).to.be.true;
  expect(resolved(el, 'color', '--pulse-color')).to.equal('rgb(1, 2, 3)');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(getComputedStyle(base(el)).animationName).to.equal('lr-badge-pulse');
  }
});

// -- start/end slots ---------------------------------------------------------

describe('start and end slots', () => {
  it('collapses both wrappers when nothing is slotted', async () => {
    const el = (await fixture(html`<lr-badge>Only</lr-badge>`)) as LyraBadge;
    const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(start.hidden).to.be.true;
    expect(end.hidden).to.be.true;
    expect(getComputedStyle(start).display).to.equal('none');
    expect(getComputedStyle(end).display).to.equal('none');
  });

  it('reveals each wrapper as soon as content is assigned to it', async () => {
    const el = (await fixture(html`
      <lr-badge><span slot="start">*</span>Label<span slot="end">!</span></lr-badge>
    `)) as LyraBadge;
    const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(start.hidden).to.be.false;
    expect(end.hidden).to.be.false;
    expect(getComputedStyle(start).display).to.not.equal('none');
  });

  it('updates the wrappers on a later slotchange', async () => {
    const el = (await fixture(html`<lr-badge>Label</lr-badge>`)) as LyraBadge;
    const startHidden = (): boolean =>
      (el.shadowRoot!.querySelector('[part="start"]') as HTMLElement).hidden === true;

    const icon = document.createElement('span');
    icon.slot = 'start';
    icon.textContent = '*';
    el.append(icon);
    // `slotchange` lands on its own microtask checkpoint, which can trail the update this tick
    // already had in flight -- poll the rendered result rather than assuming one await is enough.
    await waitUntil(() => !startHidden(), 'the start wrapper must reveal itself on slotchange');
    expect(startHidden()).to.be.false;

    icon.remove();
    await waitUntil(startHidden, 'the start wrapper must collapse again once emptied');
    expect(startHidden()).to.be.true;
  });

  it('keeps the default slot content inside its own content part', async () => {
    const el = (await fixture(html`<lr-badge>Label</lr-badge>`)) as LyraBadge;
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.querySelectorAll('slot:not([name])').length).to.equal(1);
  });

  it('truncates a long label inside a narrow allocation without overflowing it', async () => {
    const host = (await fixture(html`
      <div style="inline-size: 160px">
        <lr-badge><span slot="start">*</span>A deliberately very long badge label</lr-badge>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector('lr-badge') as LyraBadge;
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.scrollWidth).to.be.greaterThan(content.clientWidth);
    expect(base(el).getBoundingClientRect().width).to.be.at.most(
      host.getBoundingClientRect().width + 1,
    );
    // The start wrapper must survive the squeeze rather than being the thing that collapses.
    expect((el.shadowRoot!.querySelector('[part="start"]') as HTMLElement).getBoundingClientRect().width)
      .to.be.greaterThan(0);
  });

  it('is accessible with start/end content and an attention animation', async () => {
    const el = (await fixture(html`
      <lr-badge variant="warning" attention="pulse" appearance="accent">
        <span slot="start" aria-hidden="true">*</span>3 alerts<span slot="end" aria-hidden="true">!</span>
      </lr-badge>
    `)) as LyraBadge;
    expect((el.shadowRoot!.querySelector('[part="start"]') as HTMLElement).hidden).to.be.false;
    await expect(el).to.be.accessible();
  });
});

// -- unset regression --------------------------------------------------------

it('leaves the committed badge output unchanged when none of the new properties are set', async () => {
  const el = (await fixture(html`<lr-badge variant="success">Ready</lr-badge>`)) as LyraBadge;
  expect(el.pill).to.be.false;
  expect(el.attention).to.equal('none');
  expect(el.appearance).to.equal('filled-outlined');
  expect(el.shadowRoot!.querySelectorAll('[part~="remove-button"]').length).to.equal(0);
  expect((el.shadowRoot!.querySelector('[part="start"]') as HTMLElement).hidden).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="end"]') as HTMLElement).hidden).to.be.true;
  const surface = getComputedStyle(base(el));
  expect(surface.backgroundColor).to.equal(resolvedColor(el, 'background-color', '--lr-color-success-quiet'));
  expect(surface.borderTopColor).to.equal(resolvedColor(el, 'color', '--lr-color-success'));
  expect(surface.color).to.equal(resolvedColor(el, 'color', '--lr-color-success'));
  expect(surface.animationName).to.equal('none');
});

it('never renders a remove button on lr-badge, even with the tag-only attribute present', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  let el: LyraBadge;
  try {
    el = (await fixture(html`<lr-badge with-remove>Ready</lr-badge>`)) as LyraBadge;
  } finally {
    console.warn = originalWarn;
  }
  expect(el.shadowRoot!.querySelectorAll('button').length).to.equal(0);
});

// -- quiet-tier fill across light and dark mode -------------------------------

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

describe('quiet-tier fill in dark mode', () => {
  // The badge never names a variant colour itself: variant="warning" re-points the shared
  // --lr-color-fill-quiet slot, which the semantic grid resolves per mode. Asserting the RENDERED
  // background is what proves the chain has no light-mode literal baked into it anywhere -- reading
  // the stylesheet text would pass just as happily on a hardcoded value.
  const QUIET_VARIANTS = ['brand', 'success', 'warning', 'danger'] as const;

  it('paints a darker quiet fill under data-lr-theme="dark" for every semantic variant', async () => {
    for (const variant of QUIET_VARIANTS) {
      const light = (await fixture(
        html`<lr-badge variant=${variant} appearance="filled">Quiet</lr-badge>`,
      )) as LyraBadge;
      const dark = (await fixture(
        html`<lr-badge variant=${variant} appearance="filled" data-lr-theme="dark">Quiet</lr-badge>`,
      )) as LyraBadge;
      const lightFill = getComputedStyle(base(light)).backgroundColor;
      const darkFill = getComputedStyle(base(dark)).backgroundColor;
      expect(darkFill, `${variant} quiet fill did not move in dark mode`).to.not.equal(lightFill);
      expect(
        relativeLuminance(darkFill),
        `${variant} dark quiet fill (${darkFill}) is not darker than its light value (${lightFill})`,
      ).to.be.lessThan(relativeLuminance(lightFill));
    }
  });

  it('keeps the neutral badge surface mode-aware too, though it reads the ambient surface', async () => {
    // variant="neutral" deliberately keeps the ambient "no signal" surface instead of the grid's
    // grey quiet row, so it needs its own proof that the ambient token is not a light-mode literal.
    const light = (await fixture(
      html`<lr-badge variant="neutral" appearance="filled">Quiet</lr-badge>`,
    )) as LyraBadge;
    const dark = (await fixture(
      html`<lr-badge variant="neutral" appearance="filled" data-lr-theme="dark">Quiet</lr-badge>`,
    )) as LyraBadge;
    const lightFill = getComputedStyle(base(light)).backgroundColor;
    const darkFill = getComputedStyle(base(dark)).backgroundColor;
    expect(darkFill).to.not.equal(lightFill);
    expect(relativeLuminance(darkFill)).to.be.lessThan(relativeLuminance(lightFill));
  });

  it('still resolves the dark quiet fill through its --lr-theme-* input', async () => {
    // A literal in the dark branch would render the same colour whatever the theme input says.
    for (const variant of QUIET_VARIANTS) {
      const el = (await fixture(html`
        <lr-badge
          variant=${variant}
          appearance="filled"
          data-lr-theme="dark"
          style="--lr-theme-color-${variant}-fill-quiet: rgb(3, 5, 7)"
        >Quiet</lr-badge>
      `)) as LyraBadge;
      expect(getComputedStyle(base(el)).backgroundColor, `${variant} ignored its theme input`).to.equal(
        'rgb(3, 5, 7)',
      );
    }
  });
});

describe('a slotted [hidden] adornment', () => {
  it('is removed from the rendered box in both adornment slots', async () => {
    const el = (await fixture(html`
      <lr-badge>
        <span id="gone-start" slot="start" hidden>*</span>
        <span id="shown-start" slot="start">+</span>
        Label
        <span id="gone-end" slot="end" hidden>!</span>
        <span id="shown-end" slot="end">?</span>
      </lr-badge>
    `)) as LyraBadge;
    await el.updateComplete;
    for (const id of ['#gone-start', '#gone-end']) {
      const gone = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(gone).display, id).to.equal('none');
      expect(gone.getClientRects().length, id).to.equal(0);
    }
    // The companions prove the adornment rules are still live, so the assertions above cannot
    // pass merely because the badge failed to style its slotted adornments at all.
    for (const id of ['#shown-start', '#shown-end']) {
      const shown = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(shown).display, id).to.equal('block');
      expect(shown.getClientRects().length, id).to.equal(1);
    }
  });
});

it('hides decorative start content from assistive technology while end stays exposed', async () => {
  for (const tag of ['lr-badge', 'lr-tag'] as const) {
    const host = await fixture<HTMLElement>(tag === 'lr-badge'
      ? html`<lr-badge><svg slot="start" role="img" aria-label="Star"></svg>Label<span slot="end">3</span></lr-badge>`
      : html`<lr-tag><svg slot="start" role="img" aria-label="Star"></svg>Label<span slot="end">3</span></lr-tag>`);
    const start = host.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
    const end = host.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    expect(start.getAttribute('aria-hidden'), tag).to.equal('true');
    expect(start.inert, tag).to.equal(true);
    expect(getComputedStyle(start).display, tag).to.not.equal('none');
    expect(end.hasAttribute('aria-hidden'), tag).to.equal(false);
    expect(end.inert, tag).to.equal(false);
  }
});

// -- wrap and status dot ---------------------------------------------------------------------

const LONG_LABEL = 'A capability label long enough to need several lines in a narrow column';

it('wraps a long label onto several lines only while wrap is set', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 120px">
    <lr-badge>${LONG_LABEL}</lr-badge><lr-badge wrap>${LONG_LABEL}</lr-badge>
  </div>`);
  const [single, wrapped] = [...wrapper.querySelectorAll<LyraBadge>('lr-badge')];
  await Promise.all([single!.updateComplete, wrapped!.updateComplete]);
  const content = (el: LyraBadge) => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  expect(getComputedStyle(content(single!)).textOverflow, 'unset regression').to.equal('ellipsis');
  expect(getComputedStyle(content(wrapped!)).whiteSpace).to.equal('normal');
  expect(wrapped!.getBoundingClientRect().height).to.be.greaterThan(single!.getBoundingClientRect().height * 1.5);
  expect(wrapped!.getBoundingClientRect().width).to.be.at.most(120.5);
  expect(wrapped!.getAttribute('wrap')).to.equal('');
});

it('renders a decorative leading dot in the variant text colour only while dot is set', async () => {
  const el = await fixture<LyraBadge>(html`<lr-badge variant="success">Healthy</lr-badge>`);
  expect(el.shadowRoot!.querySelector('[part="dot"]') === null, 'unset regression').to.equal(true);
  el.dot = true;
  await el.updateComplete;
  const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;
  const paint = getComputedStyle(dot);
  expect(dot.getAttribute('aria-hidden')).to.equal('true');
  expect(paint.backgroundColor).to.equal(getComputedStyle(base(el)).color);
  expect(paint.backgroundColor).to.not.equal(TRANSPARENT);
  expect(dot.getBoundingClientRect().width).to.be.greaterThan(0);
  expect(el.hasAttribute('role'), 'a dot beside text needs no role').to.equal(false);
  el.appearance = 'accent';
  await el.updateComplete;
  expect(getComputedStyle(dot).backgroundColor, 'accent dot stays visible on the solid fill')
    .to.not.equal(getComputedStyle(base(el)).backgroundColor);
  await expect(el).to.be.accessible();
});

it('pulses the dot rather than the surface and stops under reduced motion', async () => {
  const el = await fixture<LyraBadge>(html`<lr-badge dot attention="pulse" variant="danger">Down</lr-badge>`);
  const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;
  expect(getComputedStyle(base(el)).animationName).to.equal('none');
  const pulsing = getComputedStyle(dot).animationName;
  await setReducedMotion('reduce');
  try {
    expect(getComputedStyle(dot).animationName).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
  expect(pulsing).to.not.equal('none');
});

it('names a dot-only badge through role="img" and warns when it has no name', async () => {
  let el!: LyraBadge;
  const warnings = await captureDevWarnings(async () => {
    el = await fixture<LyraBadge>(html`<lr-badge dot variant="warning"></lr-badge>`);
  }, [UNNAMED_DOT]);
  expect(warnings).to.have.length(1);
  expect(warnings[0]).to.include('<lr-badge dot>');
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!.hidden).to.equal(true);
  expect(el.hasAttribute('role')).to.equal(false);

  el.setAttribute('aria-label', 'Degraded');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  await expect(el).to.be.accessible();

  el.textContent = 'Degraded';
  await waitUntil(() => !el.hasAttribute('role'), 'text content releases the managed role');
  el.textContent = '';
  await waitUntil(() => el.getAttribute('role') === 'img');
  expectDevWarning('lr-badge:unnamed-dot');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.hasAttribute('role')).to.equal(false);

  const authored = await fixture<LyraBadge>(html`<lr-badge dot role="status" aria-label="Online"></lr-badge>`);
  expect(authored.getAttribute('role'), 'an authored role is preserved').to.equal('status');
  authored.removeAttribute('aria-label');
  await authored.updateComplete;
  expect(authored.getAttribute('role')).to.equal('status');
});

it('keeps the dot visible under forced colors', async () => {
  const el = await fixture<LyraBadge>(html`<lr-badge dot variant="success">Up</lr-badge>`);
  const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    expect(getComputedStyle(dot).backgroundColor).to.not.equal(TRANSPARENT);
    expect(getComputedStyle(dot).backgroundColor).to.not.equal(getComputedStyle(base(el)).backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

it('applies inherited block padding to wrapped badges and tags with zero padding by default', async () => {
  const parent = await fixture<HTMLElement>(html`<section style="inline-size:100px">
    <lr-badge wrap>${LONG_LABEL}</lr-badge><lr-tag wrap>${LONG_LABEL}</lr-tag>
  </section>`);
  const bases = [...parent.children].map(element => element.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!);
  const heights = bases.map(base => base.getBoundingClientRect().height);
  for (const base of bases) expect(getComputedStyle(base).paddingBlockStart).to.equal('0px');
  parent.style.setProperty('--lr-badge-padding-block', '3px 5px');
  for (const [index, base] of bases.entries()) {
    expect(getComputedStyle(base).paddingBlockStart).to.equal('3px');
    expect(getComputedStyle(base).paddingBlockEnd).to.equal('5px');
    expect(base.getBoundingClientRect().height).to.be.closeTo(heights[index]! + 8, 1);
  }
});

it('derives dot-only semantics from current content, a nonblank name and end content', async () => {
  const late = document.createElement('lr-badge') as LyraBadge;
  late.dot = true;
  late.setAttribute('aria-label', 'Status');
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.append(late);
  late.textContent = 'Healthy';
  await late.updateComplete;
  await late.updateComplete;
  expect(late.hasAttribute('role'), 'text appended before the first render leaves no image role').to.equal(false);

  let blank!: LyraBadge;
  const blankWarnings = await captureDevWarnings(async () => {
    blank = await fixture<LyraBadge>(html`<lr-badge dot aria-label="   "></lr-badge>`);
  }, [UNNAMED_DOT]);
  expect(blank.hasAttribute('role'), 'a blank name stamps no nameless image').to.equal(false);
  expect(blankWarnings).to.have.length(1);
  expect(blankWarnings[0]).to.include('<lr-badge dot>');

  let counted!: LyraBadge;
  const countedWarnings = await captureDevWarnings(async () => {
    counted = await fixture<LyraBadge>(html`<lr-badge dot><span slot="end">3</span></lr-badge>`);
  }, [UNNAMED_DOT]);
  expect(countedWarnings, 'end text is a non-colour cue').to.deep.equal([]);
  counted.setAttribute('aria-label', 'Unread');
  await counted.updateComplete;
  expect(counted.hasAttribute('role'), 'end content stays exposed').to.equal(false);
});

it('binds the end slot wrapper flush under inherited pre-wrap whitespace', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap">
    <lr-badge>Status<span slot="end">3</span></lr-badge>
  </div>`);
  const badge = wrapper.querySelector<LyraBadge>('lr-badge')!;
  await badge.updateComplete;
  expect(renderedTemplateWhitespace(badge.shadowRoot!.querySelector('[part="end"]')!)).to.deep.equal([]);
});

describe('status dot and pulse colours', () => {
  const RED = 'rgb(255, 0, 0)';
  const dotOf = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;

  for (const [name, attributes, part, token] of [
    ['the ink of the surface', '', 'base', '--lr-badge-ink'],
    ['the ink of the dot', '', 'dot', '--lr-badge-ink'],
    ['the on-solid colour of an accent dot', 'appearance="accent"', 'dot', '--lr-badge-on-solid'],
  ] as const) {
    it(`takes ${name} through ::part()`, async () => {
      const root = await fixture<HTMLElement>(html`<div></div>`);
      root.innerHTML = `<style>.themed::part(${part}) { ${token}: ${RED}; }</style><lr-badge class="themed" dot ${attributes}>Live</lr-badge>`;
      const badge = root.querySelector<LyraBadge>('lr-badge')!;
      await badge.updateComplete;
      expect(getComputedStyle(dotOf(badge)).backgroundColor).to.equal(RED);
    });
  }

  it('gives the dot of a text tag the same colour with and without accent', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-tag variant="text" dot>A</lr-tag><lr-tag variant="text" appearance="accent" dot>B</lr-tag></div>`);
    const [plain, accent] = [...root.querySelectorAll('lr-tag')].map((tag) => getComputedStyle(dotOf(tag)).backgroundColor);
    expect(accent).to.equal(plain);
  });

  it('paints the pulse ring with a --pulse-color set through ::part()', async () => {
    await setReducedMotion('no-preference');
    const root = await fixture<HTMLElement>(html`<div></div>`);
    root.innerHTML = `<style>.themed::part(base) { --pulse-color: ${RED}; }</style><lr-badge class="themed" pulse>New</lr-badge>`;
    const badge = root.querySelector<LyraBadge>('lr-badge')!;
    await badge.updateComplete;
    const [pulse] = base(badge).getAnimations();
    pulse!.pause();
    pulse!.currentTime = 0;
    expect(getComputedStyle(base(badge)).boxShadow).to.contain(RED);
  });

  it('counts the text of a badge that becomes a dot later, and text that changes in place', async () => {
    const badge = await fixture<LyraBadge>(html`<lr-badge aria-label="Live">Live</lr-badge>`);
    badge.dot = true;
    await badge.updateComplete;
    expect(badge.getAttribute('role')).to.equal(null);
    const text = [...badge.childNodes].find((node) => node.nodeType === 3 && node.nodeValue!.trim())!;
    text.nodeValue = ' ';
    await waitUntil(() => badge.getAttribute('role') === 'img', 'the dot is alone');
    text.nodeValue = 'Live';
    await waitUntil(() => badge.getAttribute('role') === null, 'the text is back');
  });
});
