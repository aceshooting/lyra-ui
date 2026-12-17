import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-details.js';
import '../../lr-accordion.js';
import '../../lr-accordion-item.js';
import type { LyraDetails } from '../../lr-details.js';
import '../../lr-checkbox.js';
import '../../lr-badge.js';

function nativeDetailsOf(el: LyraDetails): HTMLDetailsElement {
  return el.shadowRoot!.querySelector<HTMLDetailsElement>('details:not([part])')!;
}

function summaryOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
}

function contentGateOf(el: LyraDetails): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!.parentElement!;
}

function afterMicrotask(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

describe("unified show/hide lifecycle", () => {
  it("emits lr-show, then lr-toggle, then lr-after-show when opening", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const order: string[] = [];
    let openWhenShowFired: boolean | undefined;
    el.addEventListener("lr-show", () => {
      order.push("lr-show");
      openWhenShowFired = el.open;
    });
    el.addEventListener("lr-toggle", () => order.push("lr-toggle"));
    el.addEventListener("lr-after-show", () => order.push("lr-after-show"));

    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    expect(el.open).to.be.true;
    await afterShow;

    expect(order).to.deep.equal(["lr-show", "lr-toggle", "lr-after-show"]);
    expect(openWhenShowFired).to.be.false;
  });

  it("emits lr-hide, then lr-toggle, then lr-after-hide when closing", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const order: string[] = [];
    el.addEventListener("lr-hide", () => order.push("lr-hide"));
    el.addEventListener("lr-toggle", () => order.push("lr-toggle"));
    el.addEventListener("lr-after-hide", () => order.push("lr-after-hide"));

    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    expect(el.open).to.be.false;
    await afterHide;

    expect(order).to.deep.equal(["lr-hide", "lr-toggle", "lr-after-hide"]);
  });

  it("reports whether an accepted toggle came from a user, API call, or named peer", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;

    const userToggle = oneEvent(el, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    summary.click();
    expect((await userToggle).detail).to.deep.equal({
      expanded: true,
      source: "user",
    });

    const apiToggle = oneEvent(el, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    await el.hide();
    expect((await apiToggle).detail).to.deep.equal({
      expanded: false,
      source: "programmatic",
    });

    const pair = await fixture<HTMLElement>(html`
      <div>
        <lr-details name="answers" summary="First" open>First panel</lr-details>
        <lr-details name="answers" summary="Second">Second panel</lr-details>
      </div>
    `);
    const [first, second] = [
      ...pair.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    await Promise.all([first.updateComplete, second.updateComplete]);
    const peerToggle = oneEvent(first, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;
    await second.show();
    expect((await peerToggle).detail).to.deep.equal({
      expanded: false,
      source: "peer",
    });
  });

  it("honours a vetoed lr-show from the summary click, leaving the native details closed", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);
    el.addEventListener("lr-show", (event) =>
      (event as Event).preventDefault()
    );

    summary.click();
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(base.open, "a vetoed open must not leave the native panel expanded")
      .to.be.false;
    expect(el.hasAttribute("open")).to.be.false;
    expect(toggles).to.equal(0);
  });

  it("honours a vetoed lr-hide from the summary click", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    el.addEventListener("lr-hide", (event) =>
      (event as Event).preventDefault()
    );

    summary.click();
    await el.updateComplete;

    expect(el.open).to.be.true;
    expect(base.open).to.be.true;
    expect(el.hasAttribute("open")).to.be.true;
  });

  it("announces nothing after a vetoed lr-hide, and still settles hide()", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    await el.updateComplete;
    const seen: string[] = [];
    for (const name of ["lr-toggle", "lr-after-hide"]) {
      el.addEventListener(name, () => seen.push(name));
    }
    el.addEventListener("lr-hide", (event) =>
      (event as Event).preventDefault()
    );

    // `lr-after-hide` announces a close that happened, so a rejected request must never reach it,
    // and the rejected `hide()` must still resolve rather than hang on a settle that never comes.
    // `hideWithSource()` reads that outcome off a flag its own commit sets, mirroring
    // `beginShow()` -- the only reading that stays correct if this pair ever gains a veto-write
    // guard, where a suppressed commit leaves `defaultPrevented` false.
    await el.hide();
    await el.updateComplete;

    expect(seen, "a vetoed close announces nothing").to.deep.equal([]);
    expect(el.open).to.be.true;
    expect(el.hasAttribute("open")).to.be.true;
    expect(nativeDetailsOf(el).open).to.be.true;
  });

  it("toggles from the summary click through the lifecycle when nothing vetoes", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const base = nativeDetailsOf(el);
    const summary = summaryOf(el);
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);

    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
    expect(base.open).to.be.true;

    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(base.open).to.be.false;
    expect(toggles, "exactly one lr-toggle per real state change").to.equal(2);
  });

  it("assigning open drives the same lifecycle, and initially-open markup emits nothing", async () => {
    let fired = 0;
    const initiallyOpen = (await fixture(
      html`<lr-details summary="More" open>Content</lr-details>`
    )) as LyraDetails;
    for (const name of [
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
      "lr-toggle",
    ]) {
      initiallyOpen.addEventListener(name, () => fired++);
    }
    await initiallyOpen.updateComplete;
    expect(fired).to.equal(0);

    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const shown = oneEvent(el, "lr-show");
    el.open = true;
    await shown;
    expect(el.open).to.be.true;

    const hidden = oneEvent(el, "lr-hide");
    el.open = false;
    await hidden;
    expect(el.open).to.be.false;
  });

  it("lr-after-show and lr-after-hide are not cancelable", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const shown = oneEvent(el, "lr-after-show");
    el.show();
    expect((await shown).cancelable).to.be.false;
    const hidden = oneEvent(el, "lr-after-hide");
    el.hide();
    expect((await hidden).cancelable).to.be.false;
  });

  it("never opens through show() while disabled", async () => {
    const el = (await fixture(
      html`<lr-details summary="More" disabled>Content</lr-details>`
    )) as LyraDetails;
    let fired = 0;
    el.addEventListener("lr-show", () => fired++);
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(fired).to.equal(0);
  });

  it('lets a nested disclosure reach an outer listener, separated only by event.target', async () => {
    const outer = (await fixture(html`<lr-details id="outer-disclosure" summary="Outer">
      Outer content.
      <lr-details id="inner-disclosure" summary="Inner">Inner content.</lr-details>
    </lr-details>`)) as LyraDetails;
    const inner = outer.querySelector('lr-details') as LyraDetails;
    await Promise.all([outer.updateComplete, inner.updateComplete]);

    // Exactly the guard the class JSDoc hands consumers: a disclosure event is scoped by
    // comparing target with currentTarget, never by trusting the event name to be this panel.
    const seen: Array<{ id: string; type: string; scoped: boolean }> = [];
    const record = (event: Event): void => {
      seen.push({
        id: (event.target as Element).id,
        type: event.type,
        scoped: event.target === event.currentTarget,
      });
    };
    for (const type of ['lr-show', 'lr-toggle', 'lr-after-show']) {
      outer.addEventListener(type, record);
    }

    await outer.show();
    await inner.show();

    expect(
      seen.map((entry) => `${entry.type}:${entry.id}`),
      'every nested disclosure event bubbles through the outer panel'
    ).to.deep.equal([
      'lr-show:outer-disclosure',
      'lr-toggle:outer-disclosure',
      'lr-after-show:outer-disclosure',
      'lr-show:inner-disclosure',
      'lr-toggle:inner-disclosure',
      'lr-after-show:inner-disclosure',
    ]);
    expect(
      seen.filter((entry) => entry.scoped).map((entry) => `${entry.type}:${entry.id}`),
      'the documented event.target === event.currentTarget guard keeps exactly the outer panel events'
    ).to.deep.equal([
      'lr-show:outer-disclosure',
      'lr-toggle:outer-disclosure',
      'lr-after-show:outer-disclosure',
    ]);
    expect(inner.open, 'the inner disclosure opened').to.be.true;
    expect(outer.open, 'the outer disclosure stayed open').to.be.true;
    await expect(outer).to.be.accessible();
  });

});

describe('findable closed-content gate', () => {
  it('keeps hostile public content styling inside a private zero-size hidden-until-found gate', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-details::part(content) {
        display: block !important;
        min-block-size: 240px !important;
        margin-block: 48px !important;
        padding-block: 72px !important;
        background: rgb(1, 2, 3) !important;
      }
    `;
    document.head.append(style);
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-details id="empty-details" summary="Projects"></lr-details>
        <lr-details id="guarded-details" summary="Projects">
          <button id="closed-content-target" type="button">Hidden project action</button>
        </lr-details>
      </div>
    `);
    const empty = wrapper.querySelector<LyraDetails>('#empty-details')!;
    const guarded = wrapper.querySelector<LyraDetails>('#guarded-details')!;
    const gate = contentGateOf(guarded);
    const emptyBase = empty.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const guardedBase = guarded.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      const gateStyle = getComputedStyle(gate);
      const gateRect = gate.getBoundingClientRect();
      expect(gate.getAttribute('hidden')).to.equal('until-found');
      expect(gate.hidden).to.equal('until-found');
      expect(gate.hasAttribute('inert')).to.equal(false);
      expect(gate.hasAttribute('aria-hidden')).to.equal(false);
      expect(gate.hasAttribute('part')).to.equal(false);
      expect(gateStyle.display).to.equal('block');
      expect(gateStyle.visibility).to.not.equal('hidden');
      expect(gateRect.height).to.equal(0);
      expect(guardedBase.getBoundingClientRect().height).to.be.closeTo(
        emptyBase.getBoundingClientRect().height,
        1
      );
      expect(
        document.elementFromPoint(gateRect.left + 1, gateRect.top + 1)?.id ?? null
      ).to.not.equal('closed-content-target');
    } finally {
      style.remove();
    }
  });

  it('opens synchronously through beforematch with the existing programmatic lifecycle', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const summary = summaryOf(el);
    const order: string[] = [];
    let toggleDetail: { expanded: boolean; source: string } | undefined;
    el.addEventListener('lr-show', () => order.push('lr-show'));
    el.addEventListener('lr-toggle', (event) => {
      order.push('lr-toggle');
      toggleDetail = (event as CustomEvent<{ expanded: boolean; source: string }>).detail;
    });
    el.addEventListener('lr-after-show', () => order.push('lr-after-show'));
    const afterShow = oneEvent(el, 'lr-after-show');
    const beforematch = new Event('beforematch');

    gate.dispatchEvent(beforematch);

    expect(beforematch.cancelable).to.equal(false);
    expect(el.open).to.equal(true);
    expect(nativeDetailsOf(el).open).to.equal(true);
    expect(gate.hasAttribute('hidden')).to.equal(false);
    expect(summary.getAttribute('aria-expanded')).to.equal('true');
    await afterShow;
    expect(order).to.deep.equal(['lr-show', 'lr-toggle', 'lr-after-show']);
    expect(toggleDetail).to.deep.equal({
      expanded: true,
      source: 'programmatic',
    });
  });

  it('uses an ordinary hidden attribute during a rejected beforematch, then safely rearms until-found', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    el.addEventListener('lr-show', (event) => event.preventDefault());

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(el.open).to.equal(false);
    expect(nativeDetailsOf(el).open).to.equal(false);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('rearms a disabled disclosure after beforematch without emitting its show lifecycle', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects" disabled>Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    let showEvents = 0;
    el.addEventListener('lr-show', () => {
      showEvents += 1;
    });

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(el.open).to.equal(false);
    expect(showEvents).to.equal(0);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('rearms a peer-vetoed beforematch without changing either disclosure', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-details name="projects" summary="Open peer" open>Peer body</lr-details>
        <lr-details name="projects" summary="Candidate">Candidate body</lr-details>
      </div>
    `);
    const [peer, candidate] = [
      ...wrapper.querySelectorAll<LyraDetails>('lr-details'),
    ] as [LyraDetails, LyraDetails];
    const gate = contentGateOf(candidate);
    let candidateToggles = 0;
    peer.addEventListener('lr-hide', (event) => event.preventDefault());
    candidate.addEventListener('lr-toggle', () => {
      candidateToggles += 1;
    });

    gate.dispatchEvent(new Event('beforematch'));

    expect(gate.getAttribute('hidden')).to.equal('');
    expect(peer.open).to.equal(true);
    expect(candidate.open).to.equal(false);
    expect(candidateToggles).to.equal(0);
    await afterMicrotask();
    expect(gate.getAttribute('hidden')).to.equal('until-found');
  });

  it('does not let a stale rejected-beforematch rearm overwrite a later accepted open', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    let veto = true;
    el.addEventListener('lr-show', (event) => {
      if (veto) event.preventDefault();
    });

    gate.dispatchEvent(new Event('beforematch'));
    expect(gate.getAttribute('hidden')).to.equal('');
    veto = false;
    const showing = el.show();
    expect(el.open).to.equal(true);
    expect(gate.hasAttribute('hidden')).to.equal(false);
    await showing;
    await afterMicrotask();

    expect(gate.hasAttribute('hidden')).to.equal(false);
    expect(summaryOf(el).getAttribute('aria-expanded')).to.equal('true');
  });

  it('rearms a rejected beforematch after a disconnect and reconnect before its microtask runs', async () => {
    const staging = document.createElement('div');
    document.body.append(staging);
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const gateId = gate.id;
    try {
      el.addEventListener('lr-show', (event) => event.preventDefault());
      gate.dispatchEvent(new Event('beforematch'));
      expect(gate.getAttribute('hidden')).to.equal('');

      // Move synchronously before the rejected handler's rearm microtask can run.
      staging.append(el);
      await el.updateComplete;
      await afterMicrotask();

      const currentGate = contentGateOf(el);
      expect(currentGate.id).to.equal(gateId);
      expect(currentGate.getAttribute('hidden')).to.equal('until-found');
      expect(el.open).to.equal(false);
    } finally {
      el.remove();
      staging.remove();
    }
  });

  it('delivers toggle and after-events for a same-task move during show or hide', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-details summary="Projects">Project body</lr-details>
      <div id="destination"></div>
    </div>`);
    const el = wrapper.querySelector('lr-details')!;
    const destination = wrapper.querySelector('#destination')!;
    await el.updateComplete;
    const events: string[] = [];
    for (const type of ['lr-show', 'lr-hide', 'lr-toggle', 'lr-after-show', 'lr-after-hide']) {
      wrapper.addEventListener(type, (event) => events.push(event.type));
    }

    const showing = el.show();
    destination.append(el);
    await showing;
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal(['lr-show', 'lr-toggle', 'lr-after-show']);

    const hiding = el.hide();
    wrapper.append(el);
    await hiding;
    expect(el.open).to.equal(false);
    expect(events.slice(3)).to.deep.equal(['lr-hide', 'lr-toggle', 'lr-after-hide']);
  });

  it('suppresses pending toggle and after-events on permanent detach', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Projects">Project body</lr-details>`);
    const events: string[] = [];
    for (const type of ['lr-toggle', 'lr-after-show']) {
      el.addEventListener(type, (event) => events.push(event.type));
    }

    const showing = el.show();
    el.remove();
    await showing;

    expect(el.open).to.equal(true);
    expect(events).to.deep.equal([]);
  });

  it('suppresses an after-event when a toggle listener detaches the panel', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="Projects">Project body</lr-details>`);
    let afterShows = 0;
    el.addEventListener('lr-toggle', () => el.remove(), { once: true });
    el.addEventListener('lr-after-show', () => { afterShows += 1; });

    await el.show();

    expect(el.isConnected).to.equal(false);
    expect(afterShows).to.equal(0);
  });

  it('restores a divergent private native toggle after a veto', async () => {
    const el = (await fixture(
      html`<lr-details summary="Projects">Project body</lr-details>`
    )) as LyraDetails;
    const gate = contentGateOf(el);
    const nativeDetails = nativeDetailsOf(el);
    el.addEventListener('lr-show', (event) => event.preventDefault());

    nativeDetails.open = true;
    await waitUntil(
      () => !nativeDetails.open,
      'a vetoed direct native toggle left the private details element open'
    );
    await afterMicrotask();

    expect(el.open).to.equal(false);
    expect(gate.getAttribute('hidden')).to.equal('until-found');
    expect(summaryOf(el).getAttribute('aria-expanded')).to.equal('false');
  });

  it('uses initial and hashchange fragment targets in default content without double-running after beforematch', async () => {
    const originalUrl = window.location.href;
    const targetId = `details-fragment-${Math.random().toString(36).slice(2)}`;
    try {
      window.history.replaceState(window.history.state, '', `#${targetId}`);
      const el = (await fixture(html`
        <lr-details summary="Projects">
          <p id=${targetId}>Fragment target</p>
        </lr-details>
      `)) as LyraDetails;
      await waitUntil(
        () => el.open,
        'initial fragment navigation did not reveal a default-slot descendant'
      );
      await el.hide();
      let toggles = 0;
      el.addEventListener('lr-toggle', () => {
        toggles += 1;
      });

      window.location.hash = 'different-details-fragment';
      window.location.hash = targetId;
      await waitUntil(
        () => el.open,
        'hashchange navigation did not reveal a default-slot descendant'
      );
      contentGateOf(el).dispatchEvent(new Event('beforematch'));
      await afterMicrotask();

      expect(toggles).to.equal(1);
      expect(el.open).to.equal(true);
    } finally {
      window.history.replaceState(window.history.state, '', originalUrl);
    }
  });
});

// -- size --------------------------------------------------------------------

describe("size", () => {
  const summaryOf = (el: LyraDetails): CSSStyleDeclaration =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement
    );
  const contentOf = (el: LyraDetails): CSSStyleDeclaration =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );

  const render = async (size?: string): Promise<LyraDetails> =>
    (await fixture(
      size === undefined
        ? html`<lr-details summary="More">Content</lr-details>`
        : html`<lr-details summary="More" size=${size}>Content</lr-details>`
    )) as LyraDetails;

  it('defaults to "m", and the unset default renders identically to the explicit tier', async () => {
    const unset = await render();
    const explicit = await render("m");
    expect(unset.size).to.equal("m");
    expect(unset.getAttribute("size")).to.equal("m");
    expect(summaryOf(unset).paddingBlockStart).to.equal(
      summaryOf(explicit).paddingBlockStart
    );
    expect(summaryOf(unset).fontSize).to.equal(summaryOf(explicit).fontSize);
  });

  it("grows the rendered summary rhythm and font size monotonically across the ladder", async () => {
    const measured: { padding: number; font: number; content: number }[] = [];
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = await render(size);
      measured.push({
        padding: Number.parseFloat(summaryOf(el).paddingBlockStart),
        font: Number.parseFloat(summaryOf(el).fontSize),
        content: Number.parseFloat(contentOf(el).paddingBlockEnd),
      });
    }
    for (let i = 1; i < measured.length; i++) {
      expect(measured[i]!.padding, `summary padding tier ${i}`).to.be.at.least(
        measured[i - 1]!.padding
      );
      expect(measured[i]!.font, `summary font tier ${i}`).to.be.at.least(
        measured[i - 1]!.font
      );
      expect(measured[i]!.content, `content padding tier ${i}`).to.be.at.least(
        measured[i - 1]!.content
      );
    }
    expect(measured.at(-1)!.padding, "xl padding beats 2xs").to.be.greaterThan(
      measured[0]!.padding
    );
    expect(measured.at(-1)!.font, "xl font beats 2xs").to.be.greaterThan(
      measured[0]!.font
    );
  });

  it("accepts the Web Awesome size spellings as exact synonyms of the step names", async () => {
    for (const [step, alias] of [
      ["s", "small"],
      ["m", "medium"],
      ["l", "large"],
    ] as const) {
      const stepped = summaryOf(await render(step));
      const aliased = summaryOf(await render(alias));
      expect(aliased.paddingBlockStart, `${alias} padding`).to.equal(
        stepped.paddingBlockStart
      );
      expect(aliased.fontSize, `${alias} font`).to.equal(stepped.fontSize);
    }
  });

  it("stays accessible and keyboard-operable at the smallest tier", async () => {
    const el = await render("2xs");
    await expect(el).to.be.accessible();
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;
    summary.click();
    await el.updateComplete;
    expect(el.open).to.be.true;
  });
});

describe("Web Awesome disclosure surface", () => {
  it("defaults and reflects appearance/icon placement while preserving the Lyra size default", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
    expect(el.iconPlacement).to.equal("end");
    expect(el.getAttribute("icon-placement")).to.equal("end");
    expect(el.size).to.equal("m");
  });

  it("groups same-name details in one root and leaves other names alone", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="faq" summary="One" open>One</lr-details>
      <lr-details name="faq" summary="Two">Two</lr-details>
      <lr-details name="other" summary="Other" open>Other</lr-details>
    </div>`);
    const [one, two, other] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails, LyraDetails];

    await two.show();

    expect(one.open).to.be.false;
    expect(two.open).to.be.true;
    expect(other.open).to.be.true;
    expect(nativeDetailsOf(two).name).to.equal("faq");
  });

  it("reconciles a live name change with changed-disclosure-wins semantics", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details
        id="rename-first"
        name="faq"
        summary="One"
        open
        style="--hide-duration: 1ms"
        >One</lr-details
      >
      <lr-details id="rename-winner" name="other" summary="Two" open
        >Two</lr-details
      >
    </div>`);
    const first = wrapper.querySelector<LyraDetails>("#rename-first")!;
    const winner = wrapper.querySelector<LyraDetails>("#rename-winner")!;
    const peerToggle = oneEvent(first, "lr-toggle") as Promise<
      CustomEvent<{ expanded: boolean; source: string }>
    >;

    winner.name = "faq";
    await winner.updateComplete;

    expect(first.open).to.be.false;
    expect(winner.open).to.be.true;
    expect(winner.name).to.equal("faq");
    expect((await peerToggle).detail).to.deep.equal({
      expanded: false,
      source: "peer",
    });
  });

  it("rejects a live name change when a conflicting peer vetoes its close", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="locked" summary="Locked" open>Locked</lr-details>
      <lr-details name="other" summary="Candidate" open>Candidate</lr-details>
    </div>`);
    const [locked, candidate] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    locked.addEventListener("lr-hide", (event) => event.preventDefault());

    candidate.name = "locked";
    await candidate.updateComplete;

    expect(locked.open).to.be.true;
    expect(candidate.open).to.be.true;
    expect(candidate.name).to.equal("other");
    expect(candidate.getAttribute("name")).to.equal("other");
  });

  it("reconciles open named disclosures after moving into another shadow root", async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <div id="details-root"></div>
      <lr-details id="details-moving" name="faq" summary="Moving" open
        >Moving</lr-details
      >
    </div>`);
    const host = wrapper.querySelector<HTMLElement>("#details-root")!;
    const shadow = host.attachShadow({ mode: "open" });
    const incumbent = document.createElement("lr-details") as LyraDetails;
    incumbent.name = "faq";
    incumbent.summary = "Incumbent";
    incumbent.open = true;
    incumbent.style.setProperty("--hide-duration", "1ms");
    shadow.append(incumbent);
    await incumbent.updateComplete;
    const moving = wrapper.querySelector<LyraDetails>("#details-moving")!;

    shadow.append(moving);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await Promise.all([incumbent.updateComplete, moving.updateComplete]);

    expect(incumbent.open).to.be.false;
    expect(moving.open).to.be.true;
  });

  it("keeps a named group single-open when an existing peer vetoes its hide", async () => {
    const wrapper = await fixture(html`<div>
      <lr-details name="faq" summary="One" open>One</lr-details>
      <lr-details name="faq" summary="Two">Two</lr-details>
    </div>`);
    const [one, two] = [
      ...wrapper.querySelectorAll("lr-details"),
    ] as [LyraDetails, LyraDetails];
    one.addEventListener("lr-hide", (event) => event.preventDefault());

    await two.show();

    expect(one.open).to.be.true;
    expect(two.open).to.be.false;
  });

  it("returns promises from show()/hide() that settle after the matching after-event", async () => {
    const el = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const events: string[] = [];
    el.addEventListener("lr-after-show", () => events.push("show"));
    el.addEventListener("lr-after-hide", () => events.push("hide"));

    const showing = el.show();
    expect(showing).to.be.instanceOf(Promise);
    await showing;
    expect(events).to.deep.equal(["show"]);

    const hiding = el.hide();
    expect(hiding).to.be.instanceOf(Promise);
    await hiding;
    expect(events).to.deep.equal(["show", "hide"]);
  });

  it("exposes header/icon parts and switches between custom expand/collapse icon slots", async () => {
    const el = (await fixture(html`<lr-details summary="More">
      <span slot="expand-icon">plus</span>
      <span slot="collapse-icon">minus</span>
      Content
    </lr-details>`)) as LyraDetails;
    expect(el.shadowRoot!.querySelector('[part="header"]')).to.exist;
    const icon = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
    expect(icon != null).to.equal(true);
    expect(icon.part.contains("summary-icon")).to.be.true;
    expect(el.shadowRoot!.querySelector('slot[name="expand-icon"]')).to.exist;

    await el.show();
    expect(el.shadowRoot!.querySelector('slot[name="collapse-icon"]')).to.exist;
  });

  it("publishes the animating custom state only while a transition is settling", async () => {
    const el = (await fixture(html`<lr-details
      summary="Animation state"
      style="--show-duration: 40ms"
      >Content</lr-details
    >`)) as LyraDetails;

    const showing = el.show();
    await el.updateComplete;
    expect(el.matches(":state(animating)")).to.be.true;
    await showing;
    expect(el.matches(":state(animating)")).to.be.false;
  });

  it("places the icon at logical start and consumes the upstream --spacing hook", async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      icon-placement="start"
      style="--spacing: 13px"
      >Content</lr-details
    >`)) as LyraDetails;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const icon = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
    const summary = el.shadowRoot!.querySelector(
      '[part="summary"]'
    ) as HTMLElement;
    const nativeDetails = nativeDetailsOf(el);
    expect(nativeDetails.parentElement === header).to.equal(true);
    expect(
      summary.firstElementChild ===
        el.shadowRoot!.querySelector(".summary-content")
    ).to.equal(true);
    expect(getComputedStyle(icon).order).to.equal("-1");
    expect(getComputedStyle(summary).paddingInlineStart).to.equal("13px");
  });

  it('tunes summary and content padding independently via the new per-edge hooks, unset by default', async () => {
    const baseline = (await fixture(
      html`<lr-details summary="More">Content</lr-details>`
    )) as LyraDetails;
    const baselineSummary = getComputedStyle(summaryOf(baseline));
    const baselineContent = getComputedStyle(
      baseline.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );

    const summaryBlockOnly = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-summary-padding-block: 30px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const tunedSummary = getComputedStyle(summaryOf(summaryBlockOnly));
    const untouchedContent = getComputedStyle(
      summaryBlockOnly.shadowRoot!.querySelector(
        '[part="content"]'
      ) as HTMLElement
    );
    expect(tunedSummary.paddingBlockStart).to.equal('30px');
    expect(tunedSummary.paddingInlineStart).to.equal(
      baselineSummary.paddingInlineStart
    );
    expect(untouchedContent.paddingBlockEnd).to.equal(
      baselineContent.paddingBlockEnd
    );
    expect(untouchedContent.paddingInlineStart).to.equal(
      baselineContent.paddingInlineStart
    );

    const contentInlineOnly = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-content-padding-inline: 40px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const untouchedSummary = getComputedStyle(summaryOf(contentInlineOnly));
    const tunedContent = getComputedStyle(
      contentInlineOnly.shadowRoot!.querySelector(
        '[part="content"]'
      ) as HTMLElement
    );
    expect(tunedContent.paddingInlineStart).to.equal('40px');
    expect(tunedContent.paddingBlockEnd).to.equal(
      baselineContent.paddingBlockEnd
    );
    expect(untouchedSummary.paddingBlockStart).to.equal(
      baselineSummary.paddingBlockStart
    );
    expect(untouchedSummary.paddingInlineStart).to.equal(
      baselineSummary.paddingInlineStart
    );
  });

  it('still resolves every summary/content padding edge from --lr-details-spacing when the new per-edge hooks are unset', async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      style="--lr-details-spacing: 18px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const summary = getComputedStyle(summaryOf(el));
    const content = getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );
    expect(summary.paddingBlockStart).to.equal('18px');
    expect(summary.paddingInlineStart).to.equal('18px');
    expect(content.paddingBlockEnd).to.equal('18px');
    expect(content.paddingInlineStart).to.equal('18px');
  });

  it('keeps the upstream --spacing hook authoritative over the new per-edge hooks', async () => {
    const el = (await fixture(html`<lr-details
      summary="More"
      style="--spacing: 13px; --lr-details-summary-padding-block: 30px; --lr-details-content-padding-inline: 40px;"
      >Content</lr-details
    >`)) as LyraDetails;
    const summary = getComputedStyle(summaryOf(el));
    const content = getComputedStyle(
      el.shadowRoot!.querySelector('[part="content"]') as HTMLElement
    );
    expect(summary.paddingBlockStart).to.equal('13px');
    expect(summary.paddingInlineStart).to.equal('13px');
    expect(content.paddingBlockEnd).to.equal('13px');
    expect(content.paddingInlineStart).to.equal('13px');
  });

  it("does not toggle when a slotted summary link is activated", async () => {
    const el = (await fixture(html`<lr-details>
      <a slot="summary" href="#details-link-target">Read more</a>
      Content
    </lr-details>`)) as LyraDetails;
    const link = el.querySelector("a")!;
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it("is accessible with custom icons, a sibling header action, grouping, and a populated open panel", async () => {
    const el = (await fixture(html`<lr-details name="faq" summary="Answer" open>
      <span slot="expand-icon" aria-hidden="true">+</span>
      <span slot="collapse-icon" aria-hidden="true">−</span>
      <button slot="header-actions" type="button">Copy answer</button>
      <p>The answer.</p>
    </lr-details>`)) as LyraDetails;
    expect(
      el.shadowRoot!.querySelector('[part="summary"]')?.textContent?.includes('Copy answer') ?? true
    ).to.equal(false);
    await expect(el).to.be.accessible();
  });
});
