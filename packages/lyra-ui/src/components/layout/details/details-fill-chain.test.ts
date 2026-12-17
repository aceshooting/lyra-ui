import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-details.js';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import type { LyraDetails } from '../../lr-details.js';
import '../../lr-checkbox.js';
import '../../lr-badge.js';

function summaryOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
}

function contentGateOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!.parentElement!;
}

describe("fill chain (block-size)", () => {
  for (const nested of [false, true]) {
    for (const direction of ['ltr', 'rtl']) {
      it(`keeps ${nested ? 'nested' : 'ordinary'} disclosures intrinsically sized in an auto grid row in ${direction}`, async () => {
        const content = () => nested
          ? html`<lr-details summary="Inner" open><div style="block-size: 100px"></div></lr-details>`
          : html`<div style="block-size: 100px"></div>`;
        const wrapper = await fixture<HTMLElement>(html`
          <div dir=${direction} style="inline-size: 400px">
            <div class="grid" style="display: grid">
              <div class="row">
                <div style="block-size: 40px"></div>
                <lr-details class="subject" summary="More" open>${content()}</lr-details>
                <div class="after" style="block-size: 40px"></div>
              </div>
            </div>
            <lr-details class="reference" summary="More" open>${content()}</lr-details>
          </div>
        `);
        const subject = wrapper.querySelector<LyraDetails>('.subject')!;
        const reference = wrapper.querySelector<LyraDetails>('.reference')!;
        await Promise.all([...wrapper.querySelectorAll<LyraDetails>('lr-details')].map(el => el.updateComplete));
        const panel = subject.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
        const referencePanel = reference.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
        expect(subject.getBoundingClientRect().height, 'auto grid row does not stretch its block descendant').to.be.closeTo(reference.getBoundingClientRect().height, 1);
        expect(panel.getBoundingClientRect().height, 'content retains its intrinsic size').to.be.closeTo(referencePanel.getBoundingClientRect().height, 1);
        expect(panel.scrollHeight, 'intrinsic content needs no internal scrollbar').to.be.at.most(panel.clientHeight + 1);
        expect(wrapper.querySelector('.after')!.getBoundingClientRect().bottom, 'following sibling stays within the row').to.be.closeTo(wrapper.querySelector('.row')!.getBoundingClientRect().bottom, 1);
      });
    }
  }

  it('fills a percentage-bounded ancestor without applying its percentage twice', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="block-size: 480px; inline-size: 320px">
        <div class="allocation" style="block-size: 50%">
          <lr-details summary="More" open><div style="block-size: 400px"></div></lr-details>
        </div>
      </div>
    `);
    const el = wrapper.querySelector<LyraDetails>('lr-details')!;
    await el.updateComplete;
    const allocation = wrapper.querySelector<HTMLElement>('.allocation')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(el.getBoundingClientRect().height).to.be.closeTo(allocation.getBoundingClientRect().height, 1);
    expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
    expect(content.getBoundingClientRect().bottom).to.be.at.most(allocation.getBoundingClientRect().bottom + 1);
  });

  for (const layout of ['grid', 'flex']) {
    it(`fills a bounded ${layout} allocation alongside a sibling`, async () => {
      const allocationStyle = layout === 'grid'
        ? 'display:grid;grid-template-rows:minmax(0,1fr) 40px'
        : 'display:flex;flex-direction:column';
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`block-size: 240px; inline-size: 320px;${allocationStyle}`}>
          <div class="allocation" style="min-block-size: 0; flex: 1 1 0">
            <lr-details summary="More" open><div style="block-size: 400px"></div></lr-details>
          </div>
          <div style="block-size: 40px;flex:0 0 40px"></div>
        </div>
      `);
      const el = wrapper.querySelector<LyraDetails>('lr-details')!;
      await el.updateComplete;
      const allocation = wrapper.querySelector<HTMLElement>('.allocation')!;
      const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
      expect(el.getBoundingClientRect().height).to.be.closeTo(200, 1);
      expect(content.scrollHeight).to.be.greaterThan(content.clientHeight);
      expect(content.getBoundingClientRect().bottom).to.be.at.most(allocation.getBoundingClientRect().bottom + 1);
    });
  }

  it('keeps short content natural inside an ordinary bounded block ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <div style="block-size: 240px"><lr-details class="subject" summary="More" open>Panel content</lr-details></div>
        <lr-details class="reference" summary="More" open>Panel content</lr-details>
      </div>
    `);
    const subject = wrapper.querySelector<LyraDetails>('.subject')!;
    const reference = wrapper.querySelector<LyraDetails>('.reference')!;
    await Promise.all([subject.updateComplete, reference.updateComplete]);
    expect(subject.getBoundingClientRect().height).to.be.closeTo(reference.getBoundingClientRect().height, 1);
  });

  for (const allocation of ['pixels', 'grid', 'flex']) {
    it(`fills an explicit ${allocation} host allocation even with short content`, async () => {
      const wrapperStyle = allocation === 'grid'
        ? 'display:grid;grid-template-rows:minmax(0,1fr) 40px;block-size:240px'
        : allocation === 'flex' ? 'display:flex;flex-direction:column;block-size:240px' : '';
      const hostStyle = allocation === 'pixels' ? 'block-size:200px' : 'flex:1 1 0';
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`inline-size:320px;${wrapperStyle}`}>
          <lr-details style=${hostStyle} summary="More" open>Panel content</lr-details>
          <div style="block-size:40px;flex:0 0 40px"></div>
        </div>
      `);
      const el = wrapper.querySelector<LyraDetails>('lr-details')!;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(el.getBoundingClientRect().height).to.be.closeTo(200, 1);
      expect(base.getBoundingClientRect().height).to.be.closeTo(200, 1);
    });
  }

  it("fills an explicitly percentage-sized host through the base and content-gate chain", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 240px; inline-size: 320px">
        <lr-details style="block-size: 100%" summary="More" open>Panel content</lr-details>
      </div>
    `);
    const el = wrapper.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const gate = contentGateOf(el);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    const expected = wrapper.getBoundingClientRect().height;

    expect(el.getBoundingClientRect().height, "host").to.be.closeTo(expected, 1);
    expect(base.getBoundingClientRect().height, "base").to.be.closeTo(expected, 1);
    expect(
      header.getBoundingClientRect().height + gate.getBoundingClientRect().height,
      "header + content gate stay within the host instead of overflowing it"
    ).to.be.closeTo(expected, 2);
    expect(
      content.getBoundingClientRect().height,
      "content fills the gate it sits inside"
    ).to.be.closeTo(gate.getBoundingClientRect().height, 1);
  });

  it("lets long panel content scroll inside the content gate instead of overflowing a bounded host", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="block-size: 160px; inline-size: 320px">
        <lr-details summary="More" open
          >${Array.from({ length: 40 }, (_, i) => html`<p>Line ${i}</p>`)}</lr-details
        >
      </div>
    `);
    const el = wrapper.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(
      content.scrollHeight,
      "content overflows its own bounded box"
    ).to.be.greaterThan(content.clientHeight);
    expect(
      content.getBoundingClientRect().bottom,
      "content stays within the bounded host instead of pushing past it"
    ).to.be.at.most(wrapper.getBoundingClientRect().bottom + 1);
  });

  it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Short content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(
      content.getBoundingClientRect().height,
      "still the intrinsic content height, not stretched to the viewport"
    ).to.be.lessThan(100);
  });

  it("still animates open and closed with the fill chain in place", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    expect(gate.getAttribute("hidden")).to.equal("until-found");

    const openEvents: string[] = [];
    for (const name of ["lr-show", "lr-toggle", "lr-after-show"]) {
      el.addEventListener(name, () => openEvents.push(name));
    }
    await el.show();
    expect(openEvents).to.deep.equal(["lr-show", "lr-toggle", "lr-after-show"]);
    expect(el.open).to.equal(true);
    expect(gate.hasAttribute("hidden")).to.equal(false);

    const closeEvents: string[] = [];
    for (const name of ["lr-hide", "lr-toggle", "lr-after-hide"]) {
      el.addEventListener(name, () => closeEvents.push(name));
    }
    await el.hide();
    expect(closeEvents).to.deep.equal(["lr-hide", "lr-toggle", "lr-after-hide"]);
    expect(el.open).to.equal(false);
    expect(gate.getAttribute("hidden")).to.equal("until-found");
  });
});

describe('empty header-actions wrapper', () => {
  it('takes no layout space so the summary spans the whole header', async () => {
    const el = await fixture<LyraDetails>(
      html`<lr-details summary="More" style="inline-size: 400px">Body</lr-details>`,
    );
    const actions = el.shadowRoot!.querySelector<HTMLElement>('[part~="header-actions"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
    expect(getComputedStyle(actions).display).to.equal('none');
    expect(summary.getBoundingClientRect().width).to.be.closeTo(
      header.getBoundingClientRect().width,
      1,
    );
  });
});

describe('details focus repair and summary transition', () => {
  it('moves focus to the summary when closing hides the focused content', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Advanced" open><button id="apply">Apply</button></lr-details>`);
    el.querySelector<HTMLButtonElement>('#apply')!.focus();
    await el.hide();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('summary');
  });

  it('eases the summary fill on hover and press like its siblings', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Advanced">Body</lr-details>`);
    const style = getComputedStyle(summaryOf(el));
    expect(style.transitionProperty).to.contain('background-color');
    expect(Number.parseFloat(style.transitionDuration)).to.be.greaterThan(0);
  });
});

describe("scrollable content", () => {
  it("gives prose in a size-limited open details a named tab stop only while it overflows", async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div style="display:flex; flex-direction:column; block-size:8rem">
        <lr-details open summary="Notes"><p style="margin:0; block-size:1rem">short</p></lr-details>
      </div>
    `);
    const el = wrap.querySelector("lr-details") as LyraDetails;
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    expect(content.hasAttribute("tabindex")).to.equal(false);
    el.querySelector("p")!.style.blockSize = "30rem";
    await waitUntil(() => content.getAttribute("tabindex") === "0", "overflowing content takes a tab stop");
    expect([content.getAttribute("role"), content.getAttribute("aria-label")]).to.deep.equal(["region", "Notes"]);
    await expect(el).to.be.accessible();
  });
});
