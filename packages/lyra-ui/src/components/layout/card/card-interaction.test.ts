import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-card.js';
import type { LyraCard } from '../../lr-card.js';

describe('lr-card host focus() and blur()', () => {
  for (const [name, markup, part] of [
    ['link', html`<lr-card href="/a">Linked</lr-card>`, 'a[part~="base"]'],
    ['activation button', html`<lr-card actionable>Action</lr-card>`, '[part="activation-button"]'],
  ] as const) {
    it(`forwards to the ${name}`, async () => {
      const el = await fixture<LyraCard>(markup);
      const owner = el.shadowRoot!.querySelector<HTMLElement>(part)!;
      el.focus();
      expect(el.shadowRoot!.activeElement === owner).to.equal(true);
      el.blur();
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
    });
  }
});

describe('lr-card interactions', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('draws the activation button focus ring inside the clipping card box', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable>Body</lr-card>`);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="activation-button"]')!;
    await focusByKeyboard(button);
    expect(button.matches(':focus-visible')).to.equal(true);
    expect(parseFloat(getComputedStyle(button).outlineOffset) < 0).to.equal(true);
  });

  it('draws the linked card focus ring inside the clipping shell', async () => {
    const el = await fixture<LyraCard>(html`<lr-card href="/somewhere">Body</lr-card>`);
    const link = el.shadowRoot!.querySelector<HTMLElement>('a[part="base"]')!;
    await focusByKeyboard(link);
    expect(parseFloat(getComputedStyle(link).outlineOffset) < 0).to.equal(true);
  });

  it('keeps a custom accent stripe colour while an actionable card is hovered', async () => {
    const el = await fixture<LyraCard>(html`<lr-card
      actionable
      appearance="accent"
      style="--lr-card-accent-border-color: rgb(1, 2, 3); inline-size: 200px"
      >Body</lr-card
    >`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await hoverUntilMatched(base, 'the card never registered :hover');
    await waitUntil(
      () => getComputedStyle(base).borderTopColor !== 'rgba(0, 0, 0, 0)' && base.matches(':hover'),
      'hover paint must settle',
    );
    expect(getComputedStyle(base).borderInlineStartColor).to.equal('rgb(1, 2, 3)');
  });

  it('does not activate on a click a consumer already cancelled', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable><span id="in">Body</span></lr-card>`);
    let activations = 0;
    el.addEventListener('lr-card-activate', () => (activations += 1));
    el.addEventListener('click', (event) => event.preventDefault(), { capture: true });
    el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.click();
    expect(activations).to.equal(0);
  });

  it('still activates on an uncancelled body click', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable><span>Body</span></lr-card>`);
    let activations = 0;
    el.addEventListener('lr-card-activate', () => (activations += 1));
    el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.click();
    expect(activations).to.equal(1);
  });

  it('does not throw when click() runs before the card renders', () => {
    const el = document.createElement('lr-card');
    expect(() => el.click()).to.not.throw();
  });

  for (const [name, markup] of [
    ['activation button', html`<lr-card actionable aria-describedby="note">Body</lr-card>`],
    ['linked anchor', html`<lr-card href="/x" aria-describedby="note">Body</lr-card>`],
  ] as const) {
    it(`reflects the host aria-describedby onto the ${name}`, async () => {
        const wrapper = await fixture<HTMLElement>(html`<div><p id="note">Details</p>${markup}</div>`);
      const el = wrapper.querySelector<LyraCard>('lr-card')!;
      await el.updateComplete;
      const owner = el.shadowRoot!.querySelector<HTMLElement>('button[part="activation-button"], a[part="base"]')!;
      const described = owner.ariaDescribedByElements ?? [];
      expect(described.length === 1 && described[0] === wrapper.querySelector('#note')).to.equal(true);
      el.setAttribute('aria-describedby', 'missing');
      await el.updateComplete;
      expect((owner.ariaDescribedByElements ?? []).length).to.equal(0);
    });
  }
});

it('respects cancellation of the native activation button click', async () => {
  const el = await fixture<LyraCard>(html`<lr-card actionable>Details</lr-card>`);
  let activations = 0;
  el.addEventListener('lr-card-activate', () => activations++);
  el.addEventListener('click', (event) => event.preventDefault(), { capture: true });
  el.click();
  expect(activations).to.equal(0);
});

describe('lr-card hover motion and fill-body', () => {
  afterEach(async () => {
    await resetMouse();
    await setReducedMotion('no-preference');
  });

  const LIFT = '--lr-card-transition: none; --lr-card-interactive-hover-transform: translateY(-3px)';

  for (const [name, markup, selector] of [
    ['actionable', html`<lr-card actionable style=${LIFT}>Lift</lr-card>`, '[part="base"]'],
    ['linked', html`<lr-card href="#lift" style=${LIFT}>Lift</lr-card>`, '.linked-content'],
  ] as const) {
    it(`lifts the hovered ${name} card and stops under reduced motion`, async () => {
      const el = await fixture<LyraCard>(markup);
      const moving = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
      const hovered = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(moving).transform).to.equal('none');
      await hoverUntilMatched(name === 'linked' ? moving.parentElement! : hovered, 'the card never registered :hover');
      await waitUntil(() => getComputedStyle(moving).transform !== 'none', 'hover transform must apply');
      expect(getComputedStyle(moving).transform).to.equal('matrix(1, 0, 0, 1, 0, -3)');
      await setReducedMotion('reduce');
      await waitUntil(() => getComputedStyle(moving).transform === 'none', 'reduced motion drops the transform');
    });
  }

  it('keeps hover transform none and the default transition when unset', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable>Plain</lr-card>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).transitionProperty).to.equal('border-color, box-shadow, transform');
    await hoverUntilMatched(base, 'the card never registered :hover');
    expect(getComputedStyle(base).transform).to.equal('none');
    expect(el.hasAttribute('fill-body')).to.equal(false);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="body"]')!).display).to.equal('block');
  });

  it('fill-body makes the body a full-height column in an equal-height grid', async () => {
    const grid = await fixture<HTMLElement>(html`<div style="display: grid; grid-template-columns: 1fr 1fr; inline-size: 400px">
      <lr-card fill-body style="--lr-card-body-gap: 6px"><span>Short</span><span id="pin" style="margin-block-start: auto">Pinned</span></lr-card>
      <lr-card><p style="block-size: 200px; margin: 0">Tall</p></lr-card>
    </div>`);
    const [card, tall] = [...grid.querySelectorAll('lr-card')] as [LyraCard, LyraCard];
    await card.updateComplete;
    expect(card.fillBody).to.equal(true);
    const body = card.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const style = getComputedStyle(body);
    expect([style.display, style.flexDirection, style.rowGap]).to.deep.equal(['flex', 'column', '6px']);
    expect(Math.round(card.getBoundingClientRect().height)).to.equal(Math.round(tall.getBoundingClientRect().height));
    const pin = grid.querySelector<HTMLElement>('#pin')!.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    expect(Math.abs(bodyRect.bottom - parseFloat(style.paddingBlockEnd) - pin.bottom)).to.be.below(1.5);
  });
});

describe('lr-card naming and description ownership', () => {
  const ids = (node: Element | null | undefined): string[] =>
    [...((node as HTMLElement | null | undefined)?.ariaDescribedByElements ?? [])].map((element) => element.id);

  it('moves the host description with the semantic owner and follows a late target', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <p id="card-owner-note">Details</p>
      <lr-card aria-describedby="card-owner-note card-owner-late">Body</lr-card>
    </div>`);
    const el = wrapper.querySelector<LyraCard>('lr-card')!;
    const passive = el.shadowRoot!.querySelector<HTMLElement>('div[part="base"]')!;
    expect(ids(passive)).to.deep.equal(['card-owner-note']);
    el.actionable = true;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="activation-button"]')!;
    expect(ids(button)).to.deep.equal(['card-owner-note']);
    expect(ids(passive)).to.deep.equal([]);
    wrapper.append(Object.assign(document.createElement('p'), { id: 'card-owner-late', textContent: 'Late' }));
    await waitUntil(() => ids(button).length === 2, 'a late description target was never resolved');
    expect(ids(button)).to.deep.equal(['card-owner-note', 'card-owner-late']);
    el.removeAttribute('aria-describedby');
    await el.updateComplete;
    expect(ids(button)).to.deep.equal([]);
  });

  for (const [name, markup] of [
    ['activation button', html`<lr-card actionable aria-label="   ">Report</lr-card>`],
    ['linked anchor', html`<lr-card href="/report" aria-label="   ">Report</lr-card>`],
  ] as const) {
    it(`treats a whitespace-only host aria-label as absent on the ${name}`, async () => {
      const el = await fixture<LyraCard>(markup);
      const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="activation-button"], a[part="base"]')!;
      if (owner.localName === 'a') {
        expect(owner.hasAttribute('aria-label')).to.equal(false);
        expect(owner.getAttribute('aria-labelledby')).to.equal('linked-content');
      } else {
        expect(owner.getAttribute('aria-label')).to.equal('Report');
      }
      await expect(el).to.be.accessible();
    });
  }

  it('keeps a linked card named by its content after accessibleLabel is cleared to undefined', async () => {
    const el = await fixture<LyraCard>(html`<lr-card href="/report">Report</lr-card>`);
    Reflect.set(el, 'accessibleLabel', undefined);
    await el.updateComplete;
    const link = el.shadowRoot!.querySelector<HTMLElement>('a[part="base"]')!;
    expect(link.hasAttribute('aria-label')).to.equal(false);
    expect(link.getAttribute('aria-labelledby')).to.equal('linked-content');
  });

  it('refreshes the content-derived activation name when named-slot content changes', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable><span slot="header">Alpha</span>Body</lr-card>`);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="activation-button"]')!;
    expect(button.getAttribute('aria-label')).to.include('Alpha');
    el.querySelector('[slot="header"]')!.textContent = 'Beta';
    await waitUntil(
      () => button.getAttribute('aria-label')?.includes('Beta') === true,
      'a header text change never reached the activation name',
    );
    expect(button.getAttribute('aria-label')).to.not.include('Alpha');
  });

  it("reads a drag selection from the card's own window", async function () {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Card selection realm"></iframe>`);
    const doc = frame.contentDocument!;
    const shadowHost = doc.createElement('div');
    doc.body.append(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: 'open' });
    const card = await fixture<LyraCard>(html`<lr-card actionable>Selectable report</lr-card>`);
    shadow.append(doc.adoptNode(card));
    await card.updateComplete;
    try {
      const selection = frame.contentWindow!.getSelection()!;
      const range = doc.createRange();
      range.selectNodeContents(card.firstChild!);
      selection.removeAllRanges();
      selection.addRange(range);
      if (selection.rangeCount === 0 || selection.isCollapsed) this.skip();
      let activations = 0;
      card.addEventListener('lr-card-activate', () => (activations += 1));
      card.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.click();
      expect(activations).to.equal(0);
      selection.removeAllRanges();
      card.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.click();
      expect(activations).to.equal(1);
    } finally {
      document.adoptNode(card);
    }
  });
});

describe('lr-card motion preferences', () => {
  afterEach(async () => {
    await resetMouse();
    await setReducedMotion('no-preference');
  });

  it('drops the hover lift under data-lr-motion="reduce"', async () => {
    const response = await fetch(new URL('../../../preferences.css', import.meta.url));
    expect(response.ok).to.equal(true);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    const previous = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previous, sheet];
    try {
      const scope = await fixture<HTMLElement>(html`<div data-lr-motion="reduce">
        <lr-card actionable style="--lr-card-transition: none; --lr-card-interactive-hover-transform: translateY(-3px)">Lift</lr-card>
      </div>`);
      const base = scope.querySelector<LyraCard>('lr-card')!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      await hoverUntilMatched(base, 'the card never registered :hover');
      expect(getComputedStyle(base).transform).to.equal('none');
    } finally {
      document.adoptedStyleSheets = previous;
    }
  });

  it('keeps a custom --lr-card-transition from animating under reduced motion', async () => {
    const el = await fixture<LyraCard>(html`<lr-card actionable style="--lr-card-transition: transform 2s, border-color 2s">Slow</lr-card>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).transitionDuration).to.equal('2s, 2s');
    await setReducedMotion('reduce');
    await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches, 'reduce never matched');
    const durations = getComputedStyle(base).transitionDuration.split(',').map(value => Number.parseFloat(value));
    expect(durations.every(value => value <= 0.001), durations.join(',')).to.equal(true);
  });
});

it('activates from the keyboard and click() while text inside the card is selected', async () => {
  const el = await fixture<LyraCard>(html`<lr-card actionable><p id="selectable">Quarterly report</p></lr-card>`);
  let activations = 0;
  el.addEventListener('lr-card-activate', () => activations++);
  const selection = document.getSelection()!;
  try {
    selection.selectAllChildren(el.querySelector('#selectable')!);
    expect(selection.isCollapsed).to.equal(false);
    const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="activation-button"]')!;
    await focusByKeyboard(owner);
    if (selection.isCollapsed) selection.selectAllChildren(el.querySelector('#selectable')!);
    await sendKeys({ press: 'Enter' });
    expect(activations, 'Enter on the activation button').to.equal(1);
    selection.selectAllChildren(el.querySelector('#selectable')!);
    el.click();
    expect(activations, 'host click()').to.equal(2);
  } finally {
    selection.removeAllRanges();
  }
});

describe('lr-card template whitespace', () => {
  for (const [name, markup] of [
    ['actionable', html`<lr-card actionable with-media with-header with-footer with-header-actions with-footer-actions>
      <span slot="header">Title</span><span slot="label-end">New</span><b slot="actions">A</b>
      <span slot="media">M</span>Body<span slot="footer">F</span><i slot="footer-actions">X</i></lr-card>`],
    ['linked', html`<lr-card href="#ws" with-media with-header with-footer with-footer-actions>
      <span slot="header">Title</span><span slot="media">M</span>Body<span slot="footer">F</span><i slot="footer-actions">X</i></lr-card>`],
  ] as const) {
    it(`renders no template whitespace in a populated ${name} card under pre-wrap`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap">${markup}</div>`);
      const card = wrapper.querySelector<LyraCard>('lr-card')!;
      await card.updateComplete;
      expect(renderedTemplateWhitespace(card.shadowRoot!)).to.deep.equal([]);
    });
  }
});
