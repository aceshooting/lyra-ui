import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-card.js";
import "../../lr-button.js";
import type { LyraCard } from "../../lr-card.js";
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { base } from '../../../../test/card-fixtures.js';

it('uses an optional inherited container radius while preserving local card radius overrides', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-theme-border-radius-m: 7px">
      <lr-card>Default</lr-card>
      <lr-card href="/details">Linked</lr-card>
      <lr-card style="--border-radius: 11px">Local</lr-card>
    </div>
  `);
  const cards = [...wrapper.querySelectorAll<LyraCard>('lr-card')];
  await Promise.all(cards.map(card => card.updateComplete));
  expect(getComputedStyle(base(cards[0]!)).borderTopLeftRadius).to.equal('7px');
  wrapper.setAttribute('data-lr-theme-scope', '');
  wrapper.style.setProperty('--lr-theme-border-radius-container', '23px');
  expect(getComputedStyle(base(cards[0]!)).borderTopLeftRadius).to.equal('23px');
  expect(getComputedStyle(base(cards[1]!)).borderTopLeftRadius).to.equal('23px');
  expect(getComputedStyle(base(cards[2]!)).borderTopLeftRadius).to.equal('11px');
  wrapper.style.removeProperty('--lr-theme-border-radius-container');
  expect(getComputedStyle(base(cards[0]!)).borderTopLeftRadius).to.equal('7px');
});

describe("lr-card", () => {

  it("accepts the Shoelace border and padding CSS hooks", async () => {
    const el = (await fixture(html`
      <lr-card style="--border-color: rgb(1, 2, 3); --border-radius: 9px; --border-width: 3px; --padding: 13px">
        body
      </lr-card>
    `)) as LyraCard;
    const root = base(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const computed = getComputedStyle(root);
    expect(computed.borderTopColor).to.equal("rgb(1, 2, 3)");
    expect(computed.borderTopWidth).to.equal("3px");
    expect(computed.borderRadius).to.equal("9px");
    expect(getComputedStyle(body).paddingTop).to.equal("13px");
  });
  it("renders as a div by default, an <a> when href is set", async () => {
    const plain = (await fixture(html`<lr-card>body</lr-card>`)) as LyraCard;
    expect(plain.shadowRoot!.querySelector('a[part="base"]') == null).to.be.true;
    expect(plain.shadowRoot!.querySelector('div[part="base"]')).to.exist;

    const linked = (await fixture(
      html`<lr-card href="/x">body</lr-card>`
    )) as LyraCard;
    const anchor = linked.shadowRoot!.querySelector(
      'a[part="base"]'
    ) as HTMLAnchorElement;
    expect(anchor != null).to.equal(true);
    expect(anchor.getAttribute("href")).to.equal("/x");
  });

  it('protects the body and slotted header from wrapping mid-word when squeezed by a sibling, avoiding overflow-wrap: anywhere (same defect class as lr-switch/lr-callout)', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="display: flex; inline-size: 20ch; font: 16px monospace">
        <lr-card style="--spacing: 0; font: inherit">
          <span slot="header">Streaming enabled</span><span>Streaming enabled</span>
        </lr-card>
        <div style="flex: 0 0 9ch">sibling</div>
      </div>
    `);
    const card = wrapper.querySelector<LyraCard>('lr-card')!;
    await card.updateComplete;
    const range = document.createRange();
    const lines = (node: Element): number => {
      range.selectNodeContents(node.firstChild!);
      return range.getClientRects().length;
    };
    const lineCount = lines(card.querySelector('span:not([slot])')!);
    expect(lines(card.querySelector('[slot="header"]')!)).to.equal(2);

    expect(
      lineCount,
      'wraps the body at the space between the two words, not mid-syllable inside one'
    ).to.equal(2);
  });

  it('does not inspect an unavailable render root during the server-side first update', () => {
    const el = document.createElement('lr-card') as LyraCard;
    el.actionable = true;
    const access = el as unknown as { willUpdate(changed: Map<PropertyKey, unknown>): void;
    };

    expect(() => access.willUpdate(new Map([['actionable', false]]))).not.to.throw();
  });

  it("preserves focus across link, activation-button, and passive owner replacements", async () => {
    const el = (await fixture(
      html`<lr-card actionable>body</lr-card>`
    )) as LyraCard;
    (el.shadowRoot!.querySelector('[part="activation-button"]') as HTMLElement).focus();

    el.href = "/reports";
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.tagName).to.equal("A");

    el.href = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('activation-button');

    el.actionable = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.tabIndex).to.equal(-1);
  });

  it("does not move external focus when its semantic owner changes", async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="outside">Outside</button>
        <lr-card actionable>body</lr-card>
      </div>
    `);
    const el = wrapper.querySelector('lr-card') as LyraCard;
    wrapper.querySelector<HTMLElement>('#outside')!.focus();
    el.href = '/reports';
    await el.updateComplete;
    expect(el.ownerDocument.activeElement?.id).to.equal('outside');
  });

  it("defaults appearance to outlined, actionable to false", async () => {
    const el = (await fixture(html`<lr-card>body</lr-card>`)) as LyraCard;
    expect(el.appearance).to.equal("outlined");
    expect(el.actionable).to.be.false;
    expect(el.hasAttribute("actionable")).to.be.false;
  });

  it("rejects executable navigation schemes", async () => {
    const el = (await fixture(
      html`<lr-card href="java	script:alert(1)">body</lr-card>`
    )) as LyraCard;
    expect(el.shadowRoot!.querySelector('a[part="base"]') == null).to.be.true;
  });

  it('derives rel="noopener noreferrer" whenever target is set on a linked card', async () => {
    const el = (await fixture(
      html`<lr-card href="https://example.com" target="_blank">Body</lr-card>`
    )) as LyraCard;
    const anchor = el.shadowRoot!.querySelector(
      'a[part="base"]'
    ) as HTMLAnchorElement;
    expect(anchor.getAttribute("target")).to.equal("_blank");
    expect(anchor.getAttribute("rel")).to.equal("noopener noreferrer");
  });

  it("omits target/rel entirely when target is unset (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-card href="https://example.com">Body</lr-card>`
    )) as LyraCard;
    const anchor = el.shadowRoot!.querySelector(
      'a[part="base"]'
    ) as HTMLAnchorElement;
    expect(anchor.hasAttribute("target")).to.be.false;
    expect(anchor.hasAttribute("rel")).to.be.false;
  });

  it("ignores target on a non-linked card, leaving the div root untouched (unset-regression)", async () => {
    const el = (await fixture(
      html`<lr-card target="_blank">Body</lr-card>`
    )) as LyraCard;
    const root = base(el);
    expect(root.tagName).to.equal("DIV");
    expect(root.hasAttribute("target")).to.be.false;
    expect(root.hasAttribute("rel")).to.be.false;
  });

  it("renders header/media/footer/actions slots only when populated", async () => {
    const el = (await fixture(html`
      <lr-card>
        <span slot="header">Title</span>
        <span slot="media">img</span>
        body
        <span slot="footer">Footer</span>
        <span slot="actions">Actions</span>
      </lr-card>
    `)) as LyraCard;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const media = el.shadowRoot!.querySelector('[part~="media"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector(
      '[part="footer"]'
    ) as HTMLElement;
    expect(header.hasAttribute("hidden")).to.be.false;
    expect(media.hasAttribute("hidden")).to.be.false;
    expect(footer.hasAttribute("hidden")).to.be.false;
  });

  it("hides header/media/footer when nothing is slotted into them (unpopulated default)", async () => {
    const el = (await fixture(html`<lr-card>body only</lr-card>`)) as LyraCard;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const media = el.shadowRoot!.querySelector('[part~="media"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector(
      '[part="footer"]'
    ) as HTMLElement;
    expect(header.hasAttribute("hidden")).to.be.true;
    expect(media.hasAttribute("hidden")).to.be.true;
    expect(footer.hasAttribute("hidden")).to.be.true;
  });

  it("keeps a padded/bordered slotted media child inside the media wrapper's allocation (regression)", async () => {
    const el = (await fixture(html`
      <lr-card style="inline-size: 300px">
        <div slot="media" style="padding: 16px; border: 2px solid">Media</div>
        body
      </lr-card>
    `)) as LyraCard;
    const media = el.shadowRoot!.querySelector('[part~="media"]') as HTMLElement;
    const child = el.querySelector('[slot="media"]') as HTMLElement;
    // box-sizing does not inherit across the slot boundary, so a slotted node keeps the outer
    // tree's value -- the UA's content-box unless the author set otherwise. [part~="media"]
    // ::slotted(*) sets a definite `inline-size: 100%`, which before the fix allocated 100% to
    // the child's CONTENT box and let its own padding/border escape the media wrapper.
    expect(child.getBoundingClientRect().width).to.be.closeTo(media.clientWidth, 0.5);
  });

  it("reflects appearance/actionable as attributes for CSS selectors", async () => {
    const el = (await fixture(
      html`<lr-card appearance="filled" actionable>body</lr-card>`
    )) as LyraCard;
    expect(el.getAttribute("appearance")).to.equal("filled");
    expect(el.hasAttribute("actionable")).to.be.true;
  });

  it("wraps a long header and its actions without overflowing a narrow allocation", async () => {
    const el = (await fixture(html`
      <lr-card style="inline-size: 320px; max-inline-size: 100%;">
        <span slot="header"
          >QuarterlyGenerationForecastWithAnIntentionallyLongUnbrokenTitle</span
        >
        <span slot="actions"
          ><button type="button">Review</button
          ><button type="button">Share</button></span
        >
        Body
      </lr-card>
    `)) as LyraCard;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const title = el.querySelector('[slot="header"]') as HTMLElement;

    expect(getComputedStyle(header).flexWrap).to.equal("wrap");
    expect(getComputedStyle(title).minInlineSize).to.equal("0px");
    expect(header.scrollWidth).to.be.at.most(header.clientWidth);
  });

  it("preserves an intrinsic inline size inside a shrink-to-fit grid parent", async () => {
    const wrapper = (await fixture(html`
      <div style="display: grid; place-items: center; inline-size: 40rem;">
        <lr-card>
          <div style="min-inline-size: 20rem;">Intrinsic card content</div>
        </lr-card>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-card") as LyraCard;
    await el.updateComplete;

    expect(el.getBoundingClientRect().width).to.be.at.least(320);
    expect(base(el).getBoundingClientRect().width).to.be.at.least(320);
    expect(wrapper.scrollWidth).to.equal(wrapper.clientWidth);
  });

  it('stretches [part="base"] to fill a CSS Grid row, matching a taller sibling instead of leaving blank space', async () => {
    const wrapper = (await fixture(html`
      <div
        style="display: grid; grid-template-columns: 1fr 1fr; inline-size: 400px;"
      >
        <lr-card>short</lr-card>
        <lr-card
          >much<br />taller<br />content<br />here<br />than<br />the<br />sibling</lr-card
        >
      </div>
    `)) as HTMLElement;
    const [shortCard, tallCard] = Array.from(
      wrapper.querySelectorAll("lr-card")
    ) as [LyraCard, LyraCard];
    await shortCard.updateComplete;
    await tallCard.updateComplete;

    const shortHostRect = shortCard.getBoundingClientRect();
    const tallHostRect = tallCard.getBoundingClientRect();
    // The grid row stretched both hosts to the same height (default align-items: stretch).
    expect(shortHostRect.height).to.equal(tallHostRect.height);

    const shortBase = base(shortCard).getBoundingClientRect();
    // [part="base"] must fill its own host's full measured height, not shrink-wrap to its own
    // (shorter) content and leave visible blank grid-track space below its border.
    expect(shortBase.height).to.be.closeTo(shortHostRect.height, 1);
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-card href="/x"><span slot="header">Title</span>body</lr-card>`
    )) as LyraCard;
    await expect(el).to.be.accessible();
  });

  describe("upstream layout surface", () => {
    it("defaults to vertical and keeps every SSR presence hint opt-in", async () => {
      const el = (await fixture(html`<lr-card>body</lr-card>`)) as LyraCard;
      expect(el.orientation).to.equal("vertical");
      expect(el.getAttribute("orientation")).to.equal("vertical");
      expect(el.withHeader).to.be.false;
      expect(el.withHeaderActions).to.be.false;
      expect(el.withMedia).to.be.false;
      expect(el.withFooter).to.be.false;
      expect(el.withFooterActions).to.be.false;
    });

    it("accepts Shoelace image as the same rendered media/image wrapper", async () => {
      const el = (await fixture(html`<lr-card>
        <img slot="image" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />
        body
      </lr-card>`)) as LyraCard;
      const media = el.shadowRoot!.querySelector('[part~="media"]') as HTMLElement;
      expect(media.part.contains("image")).to.be.true;
      expect(media.hidden).to.be.false;
      const imageSlot = media.querySelector('slot[name="image"]') as HTMLSlotElement;
      expect(imageSlot.assignedElements()).to.have.length(1);
    });

    it("renders header-actions and footer-actions alongside their sections", async () => {
      const el = (await fixture(html`<lr-card>
        <strong slot="header">Heading</strong>
        <button slot="header-actions">Settings</button>
        body
        <span slot="footer">Updated today</span>
        <button slot="footer-actions">Share</button>
      </lr-card>`)) as LyraCard;
      const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
      const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
      const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
      expect(header.hidden).to.be.false;
      expect(actions.hidden).to.be.false;
      expect(footer.hidden).to.be.false;
      expect(
        (actions.querySelector('slot[name="header-actions"]') as HTMLSlotElement).assignedElements()
      ).to.have.length(1);
      expect(
        (footer.querySelector('slot[name="footer-actions"]') as HTMLSlotElement).assignedElements()
      ).to.have.length(1);
    });

    it("uses with-* hints to render empty section wrappers before slot discovery", async () => {
      const el = (await fixture(html`<lr-card
        with-header
        with-header-actions
        with-media
        with-footer
        with-footer-actions
      >body</lr-card>`)) as LyraCard;
      expect((el.shadowRoot!.querySelector('[part~="media"]') as HTMLElement).hidden).to.be.false;
      expect((el.shadowRoot!.querySelector('[part="header"]') as HTMLElement).hidden).to.be.false;
      expect((el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement).hidden).to.be.false;
      expect((el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement).hidden).to.be.false;
    });

    it("lays out a horizontal card side-by-side, then stacks at a narrow allocation", async () => {
      const wide = (await fixture(html`<lr-card orientation="horizontal" style="inline-size: 40rem">
        <span slot="media">media</span>body<span slot="actions">actions</span>
      </lr-card>`)) as LyraCard;
      expect(getComputedStyle(base(wide)).flexDirection).to.equal("row");

      const narrow = (await fixture(html`<lr-card orientation="horizontal" style="inline-size: 20rem">
        <span slot="media">media</span>body<span slot="actions">actions</span>
      </lr-card>`)) as LyraCard;
      expect(getComputedStyle(base(narrow)).flexDirection).to.equal("column");

      const wideLinked = (await fixture(html`<lr-card href="#details" orientation="horizontal" style="inline-size: 40rem">
        <span slot="media">media</span>body<span slot="actions">actions</span>
      </lr-card>`)) as LyraCard;
      expect(
        getComputedStyle(
          wideLinked.shadowRoot!.querySelector<HTMLElement>(".linked-content")!
        ).flexDirection
      ).to.equal("row");

      const narrowLinked = (await fixture(html`<lr-card href="#details" orientation="horizontal" style="inline-size: 20rem">
        <span slot="media">media</span>body<span slot="actions">actions</span>
      </lr-card>`)) as LyraCard;
      expect(
        getComputedStyle(
          narrowLinked.shadowRoot!.querySelector<HTMLElement>(".linked-content")!
        ).flexDirection
      ).to.equal("column");
    });

    it("consumes --spacing for section rhythm", async () => {
      const el = (await fixture(html`<lr-card style="--spacing: 11px">body</lr-card>`)) as LyraCard;
      const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
      expect(getComputedStyle(body).paddingInlineStart).to.equal("11px");
      expect(getComputedStyle(body).paddingBlockStart).to.equal("11px");
    });

    it("is accessible with every vertical action slot populated", async () => {
      const el = (await fixture(html`<lr-card>
        <strong slot="header">Heading</strong>
        <button slot="header-actions">Settings</button>
        Body
        <span slot="footer">Updated today</span>
        <button slot="footer-actions">Share</button>
      </lr-card>`)) as LyraCard;
      await expect(el).to.be.accessible();
    });
  });

  describe("definite-allocation overflow", () => {
    it("clips body content that outgrows a definite allocation, because base overflow is the media corner clip", async () => {
      const tiles = await fixture<HTMLElement>(html`
        <div style="display: grid; grid-template-rows: 160px; inline-size: 20rem">
          <lr-card>
            <div style="block-size: 600px">tall body</div>
          </lr-card>
        </div>
      `);
      const el = tiles.querySelector<LyraCard>('lr-card')!;
      await el.updateComplete;
      const root = base(el);
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

      expect(root.clientHeight).to.be.at.most(160);
      expect(root.scrollHeight > root.clientHeight).to.be.true;
      expect(
        Math.round(body.getBoundingClientRect().bottom - root.getBoundingClientRect().bottom) > 0
      ).to.be.true;
    });

    it("gives the body its own scroll owner through ::part(body), the documented escape hatch", async () => {
      const tiles = await fixture<HTMLElement>(html`
        <div class="tiles" style="display: grid; grid-template-rows: 160px; inline-size: 20rem">
          <style>
            .tiles lr-card::part(body) {
              overflow: auto;
            }
          </style>
          <lr-card>
            <div style="block-size: 600px">tall body</div>
          </lr-card>
        </div>
      `);
      const el = tiles.querySelector<LyraCard>('lr-card')!;
      await el.updateComplete;
      const root = base(el);
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

      expect(body.scrollHeight > body.clientHeight).to.be.true;
      expect(root.scrollHeight).to.equal(root.clientHeight);
      expect(
        Math.round(body.getBoundingClientRect().bottom - root.getBoundingClientRect().bottom) <= 0
      ).to.be.true;
      body.scrollTop = 200;
      expect(body.scrollTop > 0).to.be.true;
    });

    it("keeps the same ::part(body) escape hatch working inside the linked-content twin", async () => {
      const tiles = await fixture<HTMLElement>(html`
        <div class="linked-tiles" style="display: grid; grid-template-rows: 160px; inline-size: 20rem">
          <style>
            .linked-tiles lr-card::part(body) {
              overflow: auto;
            }
          </style>
          <lr-card href="#details">
            <div style="block-size: 600px">tall body</div>
          </lr-card>
        </div>
      `);
      const el = tiles.querySelector<LyraCard>('lr-card')!;
      await el.updateComplete;
      const shell = el.shadowRoot!.querySelector<HTMLElement>('.linked-content')!;
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

      expect(body.scrollHeight > body.clientHeight).to.be.true;
      expect(shell.scrollHeight).to.equal(shell.clientHeight);
    });
  });});

it("restores the declared appearance and orientation defaults when attributes are removed", async () => {
  const el = (await fixture(
    html`<lr-card appearance="accent" orientation="horizontal"></lr-card>`
  )) as LyraCard;
  el.removeAttribute("appearance");
  el.removeAttribute("orientation");
  await el.updateComplete;
  expect(el.appearance).to.equal("outlined");
  expect(el.orientation).to.equal("vertical");
});

it('retunes the accent leading stripe width from the shared border-width-thick token', async () => {
  const el = (await fixture(
    html`<lr-card data-lr-theme-scope appearance="accent" style="--lr-theme-border-width-thick: 9px">Accent</lr-card>`
  )) as LyraCard;
  expect(getComputedStyle(base(el)).borderInlineStartWidth).to.equal('9px');
});

it('mirrors the accent leading stripe to the physically opposite edge under dir="rtl"', async () => {
  const ltr = (await fixture(
    html`<lr-card appearance="accent">Accent</lr-card>`
  )) as LyraCard;
  const rtl = (await fixture(
    html`<lr-card appearance="accent" dir="rtl">Accent</lr-card>`
  )) as LyraCard;
  const ltrComputed = getComputedStyle(base(ltr));
  const rtlComputed = getComputedStyle(base(rtl));

  // The thick stripe stays on the *logical* start edge -- physically the left in ltr, the right
  // in rtl -- so it swaps sides between the two fixtures, and each fixture's own two physical
  // sides differ from each other.
  expect(ltrComputed.borderLeftWidth).to.equal(rtlComputed.borderRightWidth);
  expect(ltrComputed.borderLeftWidth).to.not.equal(ltrComputed.borderRightWidth);
  expect(rtlComputed.borderLeftWidth).to.not.equal(rtlComputed.borderRightWidth);
});

it('inherits independent appearance and interactive-state paint from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="
      --lr-transition-fast: 0ms;
      --lr-card-filled-bg: rgb(1, 2, 3);
      --lr-card-filled-outlined-bg: rgb(4, 5, 6);
      --lr-card-accent-border-color: rgb(7, 8, 9);
      --lr-card-interactive-hover-border-color: rgb(10, 11, 12);
      --lr-card-interactive-active-border-color: rgb(13, 14, 15);
      --lr-card-interactive-active-overlay: rgb(16, 17, 18);
    ">
      <lr-card appearance="filled">Filled</lr-card>
      <lr-card appearance="filled-outlined">Filled outlined</lr-card>
      <lr-card appearance="accent">Accent</lr-card>
      <lr-card actionable>Interactive</lr-card>
    </div>
  `);
  const cards = wrapper.querySelectorAll<LyraCard>('lr-card');
  expect(getComputedStyle(base(cards[0]!)).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(base(cards[1]!)).backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(base(cards[2]!)).borderInlineStartColor).to.equal('rgb(7, 8, 9)');

  const target = base(cards[3]!);
  cards[3]!.setAttribute('data-lr-theme-scope', '');
  cards[3]!.style.setProperty('--lr-transition-fast', '0ms');
  try {
    await hoverUntilMatched(target, 'the interactive card never reported :hover');
    await waitUntil(
      () => getComputedStyle(target).borderTopColor === 'rgb(10, 11, 12)',
      'target border color never reached its hover value',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(target).borderTopColor === 'rgb(13, 14, 15)',
      'target border color never reached its pressed value',
    );
    const pressed = getComputedStyle(target);
    expect(pressed.backgroundImage).to.include('rgb(16, 17, 18)');
  } finally {
    await resetMouse();
  }
});

it('keeps an actionable or linked card edge on the control-grade border while a passive card uses the subtle tier', async () => {
  // Distinct theme inputs, so the two border tiers stop resolving to the same colour. An
  // actionable or linked card is one whole-card control whose outer edge is its only visible
  // boundary at rest (WCAG 2.2 SC 1.4.11); its header rule is still a decorative divider.
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="
      --lr-transition-fast: 0ms;
      --lr-theme-color-surface-border: rgb(4, 5, 6);
      --lr-theme-color-surface-border-subtle: rgb(1, 2, 3);
    ">
      <lr-card><span slot="header">Passive</span>Passive</lr-card>
      <lr-card actionable><span slot="header">Actionable</span>Actionable</lr-card>
      <lr-card href="/x">Linked</lr-card>
      <lr-card actionable style="--border-color: rgb(7, 8, 9)">Overridden</lr-card>
      <lr-card actionable appearance="filled">Filled</lr-card>
    </div>
  `);
  const cards = [...wrapper.querySelectorAll<LyraCard>('lr-card')];
  await Promise.all(cards.map((card) => card.updateComplete));
  const [passive, actionable, linked, overridden, filled] = cards;
  const header = (card: LyraCard) =>
    card.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;

  expect(getComputedStyle(base(passive!)).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(header(passive!)).borderBottomColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(base(actionable!)).borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(header(actionable!)).borderBottomColor).to.equal('rgb(1, 2, 3)');
  expect(base(linked!).localName).to.equal('a');
  expect(getComputedStyle(base(linked!)).borderTopColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(base(overridden!)).borderTopColor).to.equal('rgb(7, 8, 9)');
  expect(getComputedStyle(base(filled!)).borderTopColor).to.equal('rgba(0, 0, 0, 0)');
});

describe("a slotted [hidden] media child", () => {
  it("is removed from the rendered box, not just from the accessibility tree", async () => {
    const el = (await fixture(html`
      <lr-card>
        <span id="gone" slot="media" hidden>hidden media</span>
        body
      </lr-card>
    `)) as LyraCard;
    await el.updateComplete;
    const gone = el.querySelector<HTMLElement>("#gone")!;
    expect(getComputedStyle(gone).display).to.equal("none");
    expect(gone.getClientRects().length).to.equal(0);
  });

  it("still lets find-in-page reveal a hidden='until-found' media child", async () => {
    const el = (await fixture(html`
      <lr-card>
        <span id="findable" slot="media" hidden="until-found">collapsed media</span>
        body
      </lr-card>
    `)) as LyraCard;
    await el.updateComplete;
    const findable = el.querySelector<HTMLElement>("#findable")!;
    expect(getComputedStyle(findable).display).to.equal("block");
  });

  it('localizes the activation fallback name and honours a .strings override', async () => {
    // `card.class.ts` falls back to localize('open') for an activatable card whose content has no
    // text of its own (an image-only or chart tile), so that the button still has a non-empty
    // accessible name. That fallback must go through the localization layer, not a hard-coded
    // literal -- a literal would defeat registerLyraLocale() permanently.
    const el = await fixture<LyraCard>(html`<lr-card actionable></lr-card>`);
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="activation-button"]') as HTMLElement;
    expect(button.getAttribute('aria-label')).to.equal('Open');

    el.strings = { open: 'Ouvrir' };
    await el.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('Ouvrir');
  });
});

describe('--lr-card-shadow / --lr-card-interactive-hover-shadow', () => {
  it('renders no box-shadow when --lr-card-shadow is unset (regression)', async () => {
    const el = (await fixture(html`<lr-card>Body</lr-card>`)) as LyraCard;
    expect(getComputedStyle(base(el)).boxShadow).to.equal('none');
  });

  it('applies a box-shadow through --lr-card-shadow', async () => {
    const el = (await fixture(
      html`<lr-card style="--lr-card-shadow: 0 4px 8px rgba(0, 0, 0, 0.3)">Body</lr-card>`
    )) as LyraCard;
    const probe = document.createElement('span');
    probe.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.3)';
    document.body.appendChild(probe);
    const expected = getComputedStyle(probe).boxShadow;
    document.body.removeChild(probe);
    expect(getComputedStyle(base(el)).boxShadow).to.equal(expected);
  });

  it('keeps the resting shadow on hover when --lr-card-interactive-hover-shadow is unset (regression)', async () => {
    const el = (await fixture(
      html`<lr-card data-lr-theme-scope
        actionable
        style="--lr-transition-fast: 0ms; --lr-card-shadow: 0 4px 8px rgba(0, 0, 0, 0.3)"
        >Body</lr-card
      >`
    )) as LyraCard;
    const target = base(el);
    const resting = getComputedStyle(target).boxShadow;
    try {
      await hoverUntilMatched(target, 'the actionable card never reported :hover');
      expect(getComputedStyle(target).boxShadow).to.equal(resting);
    } finally {
      await resetMouse();
    }
  });

  it('overrides the hover shadow independently of the resting one', async () => {
    const el = (await fixture(
      html`<lr-card data-lr-theme-scope
        actionable
        style="--lr-transition-fast: 0ms; --lr-card-shadow: none; --lr-card-interactive-hover-shadow: 0 8px 16px rgba(0, 0, 0, 0.4)"
        >Body</lr-card
      >`
    )) as LyraCard;
    const target = base(el);
    expect(getComputedStyle(target).boxShadow).to.equal('none');
    const probe = document.createElement('span');
    probe.style.boxShadow = '0 8px 16px rgba(0, 0, 0, 0.4)';
    document.body.appendChild(probe);
    const expected = getComputedStyle(probe).boxShadow;
    document.body.removeChild(probe);
    try {
      await hoverUntilMatched(target, 'the actionable card never reported :hover');
      await waitUntil(
        () => getComputedStyle(target).boxShadow === expected,
        'hover shadow override never rendered',
      );
      expect(getComputedStyle(target).boxShadow).to.equal(expected);
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-card focus-repair and observer hardening', () => {
  it('does not steal focus back onto the new owner when something else already holds focus inside the shadow root at repair time', async () => {
    const el = (await fixture(html`<lr-card actionable>body</lr-card>`)) as LyraCard;
    (el.shadowRoot!.querySelector('[part="activation-button"]') as HTMLElement).focus();
    expect(el.ownerDocument.activeElement === el, 'sanity: focus starts inside the card shadow tree').to.equal(true);

    const decoy = document.createElement('button');
    Object.defineProperty(el.shadowRoot!, 'activeElement', { configurable: true, get: () => decoy });
    try {
      el.actionable = false;
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(
        el.ownerDocument.activeElement === el,
        'the repair must not re-target the new owner while the decoy fakes ownership of internal focus',
      ).to.equal(false);
    } finally {
      Reflect.deleteProperty(el.shadowRoot!, 'activeElement');
      decoy.remove();
    }
  });

  it('does not arm a content observer for a manually invoked connectedCallback on a detached element', () => {
    const el = document.createElement('lr-card') as LyraCard;
    const access = el as unknown as { connectedCallback(): void };
    expect(() => access.connectedCallback()).not.to.throw();
    expect((el as unknown as { contentObserver?: MutationObserver }).contentObserver).to.equal(undefined);
  });

  it('mounts without a MutationObserver, leaving the initial accessible content sample intact', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    try {
      // @ts-expect-error deliberately removing the global for this assertion
      delete window.MutationObserver;
      const el = (await fixture(html`<lr-card actionable>Report content</lr-card>`)) as LyraCard;
      const activation = el.shadowRoot!.querySelector('[part="activation-button"]') as HTMLElement;
      expect(activation.getAttribute('aria-label')).to.equal('Report content');
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });
});

it("sizes a vertical card by its content in a shrink-to-fit context, containing only the horizontal card", async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="display: inline-block"><lr-card>42</lr-card></div>`);
  const card = wrapper.querySelector("lr-card") as LyraCard;
  await card.updateComplete;
  expect(getComputedStyle(card).containerType).to.equal("normal");
  const probe = document.createElement("div");
  probe.style.inlineSize = "var(--lr-size-20rem)";
  card.shadowRoot!.append(probe);
  const twentyRem = probe.getBoundingClientRect().width;
  probe.remove();
  expect(card.getBoundingClientRect().width).to.be.below(twentyRem / 2);
  card.setAttribute("orientation", "horizontal");
  await card.updateComplete;
  expect(getComputedStyle(card).containerType).to.equal("inline-size");
});

it('renders no empty actions box for vertical-only header actions in a horizontal card', async () => {
  const el = await fixture<LyraCard>(html`<lr-card orientation="horizontal" style="inline-size: 40rem">
    <button slot="header-actions" type="button">Edit</button>Body</lr-card>`);
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  expect(getComputedStyle(actions).display).to.equal('none');
  el.orientation = 'vertical';
  await el.updateComplete;
  expect(getComputedStyle(actions).display).to.not.equal('none');
  expect(actions.getBoundingClientRect().width).to.be.greaterThan(0);
});

it('normalizes invalid appearance and orientation attributes and property writes to their defaults', async () => {
  const el = await fixture<LyraCard>(html`<lr-card appearance="bogus" orientation="diagonal">Body</lr-card>`);
  await el.updateComplete;
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('appearance')).to.equal('outlined');
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');

  el.appearance = 'unknown' as never;
  el.orientation = 'sideways' as never;
  await el.updateComplete;
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('appearance')).to.equal('outlined');
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');
});

it('paints a forced-colors hover outline on actionable and linked cards', async () => {
  const el = await fixture<LyraCard>(html`<lr-card actionable>Actionable</lr-card>`);
  await el.updateComplete;
  const surface = base(el);
  await setForcedColors('active');
  try {
    await hoverUntilMatched(surface, 'actionable card hover');
    expect(getComputedStyle(surface).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
