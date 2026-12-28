import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-app-rail-group.js';
import '../../lr-app-rail-item.js';
import '../../lr-app-rail.js';
import type { LyraAppRail } from '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraAppRailGroup } from './app-rail-group.class.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-app-rail-group', 'open');

function populated(): ReturnType<typeof html> {
  return html`
    <lr-app-rail-group heading="Workspaces">
      <lr-app-rail-item href="/one">One</lr-app-rail-item>
      <lr-app-rail-item href="/two">Two</lr-app-rail-item>
    </lr-app-rail-group>
  `;
}

describe('<lr-app-rail-group>', () => {
  it('uses localized toggle names after heading removal and restores the authored heading', async () => {
    const el = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group heading="Workspaces" collapsible
      .strings=${{ appRailGroupToggle: 'Workspaces' }}></lr-app-rail-group>`);
    el.removeAttribute('heading'); await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal('Workspaces');
    expect(el.shadowRoot!.querySelector('[part="heading-text"]')!.textContent?.trim()).to.equal('');
    toggle.click(); await el.updateComplete;
    expect(el.collapsed).to.equal(true);
    expect(toggle.getAttribute('aria-label')).to.equal('Workspaces');
    el.setAttribute('heading', 'Restored workspaces'); await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal(null);
    expect(el.shadowRoot!.querySelector('[part="heading-text"]')!.textContent?.trim()).to.equal('Restored workspaces');
  });

  it('renders its heading as a heading landmark that names the group', async () => {
    const el = (await fixture<LyraAppRailGroup>(populated())) as LyraAppRailGroup;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;

    expect(base.getAttribute('role')).to.equal('group');
    expect(heading.getAttribute('role')).to.equal('heading');
    expect(heading.getAttribute('aria-level')).to.equal('3');
    expect(heading.textContent?.trim()).to.equal('Workspaces');
    expect(base.getAttribute('aria-labelledby')).to.equal(heading.id);
    expect(heading.id.length > 0).to.equal(true);
  });

  it('uses the shared heading vocabulary and supports a semantic opt-out', async () => {
    const el = (await fixture<LyraAppRailGroup>(
      html`<lr-app-rail-group heading="Pinned" heading-level="9"></lr-app-rail-group>`
    )) as LyraAppRailGroup;
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(heading.getAttribute('aria-level')).to.equal('3');

    el.headingLevel = 'none';
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement).getAttribute('aria-level')
    ).to.equal(null);
    expect(heading.hasAttribute('role')).to.equal(false);
    el.headingLevel = '2';
    await el.updateComplete;
    expect(heading.getAttribute('aria-level')).to.equal('2');
    expect(heading.getAttribute('role')).to.equal('heading');
  });

  it('lets the heading slot replace the heading property', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group heading="Fallback">
        <span slot="heading">Slotted</span>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(heading.textContent?.includes('Fallback')).to.equal(false);
    const slot = heading.querySelector('slot[name="heading"]') as HTMLSlotElement;
    expect(slot.assignedElements()[0]?.textContent).to.equal('Slotted');
  });

  it('survives rewriting the heading after mount, with the property still winning', async () => {
    // Regression: the heading slot's fallback content IS `this.heading`, and the slotchange
    // handler read `assignedNodes({ flatten: true })`, which reports fallback as if a consumer had
    // slotted it. Rewriting `heading` then flipped `hasHeadingSlot` on every render, and under
    // WebKit -- which fires `slotchange` for a fallback mutation, unlike Chromium and Firefox --
    // that became an unbreakable microtask loop that hung the whole page.
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const headingText = (): string =>
      (el.shadowRoot!.querySelector('[part="heading-text"]') as HTMLElement).textContent!.trim();
    expect(headingText()).to.equal('Workspaces');

    el.heading = 'Projects';
    await el.updateComplete;
    await nextFrame();
    expect(headingText()).to.equal('Projects');

    el.heading = 'Archive';
    await el.updateComplete;
    await nextFrame();
    expect(headingText()).to.equal('Archive');
  });

  it('still lets a slotted heading win after the heading property is rewritten', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group heading="Workspaces">
        <span slot="heading">Rich heading</span>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    await nextFrame();
    // The slotted node lives in the light DOM, so read it through the slot rather than through the
    // wrapper's textContent -- which only ever holds the fallback the property renders.
    const slot = (): HTMLSlotElement =>
      el.shadowRoot!.querySelector('slot[name="heading"]') as HTMLSlotElement;
    const slottedText = (): string =>
      (slot().assignedElements()[0] as HTMLElement | undefined)?.textContent?.trim() ?? '';
    expect(slottedText()).to.equal('Rich heading');
    expect(slot().textContent!.trim()).to.equal('');

    el.heading = 'Projects';
    await el.updateComplete;
    await nextFrame();
    expect(slottedText()).to.equal('Rich heading');
    // The property must NOT reappear alongside the slotted heading.
    expect(slot().textContent!.trim()).to.equal('');
  });

  it('renders no toggle and shows its content until `collapsible` opts in', async () => {
    const el = (await fixture<LyraAppRailGroup>(populated())) as LyraAppRailGroup;
    await el.updateComplete;
    expect(el.collapsible).to.equal(false);
    expect(el.collapsed).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="toggle"]') === null).to.equal(true);
    const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
    expect(content.hasAttribute('hidden')).to.equal(false);
  });

  it('collapses through the request/commit pair and announces the settled state', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(toggle.getAttribute('aria-controls')).to.equal(
      (el.shadowRoot!.querySelector('[part="content"]') as HTMLElement).id
    );

    const order: string[] = [];
    el.addEventListener('lr-toggle-request', () => order.push('request'));
    el.addEventListener('lr-toggle', () => order.push('toggle'));
    const settled = oneEvent(el, 'lr-toggle');
    toggle.click();
    const event = await settled;
    expect((event as CustomEvent<{ expanded: boolean }>).detail.expanded).to.equal(false);
    expect(order.join()).to.equal('request,toggle');
    await el.updateComplete;
    expect(el.collapsed).to.equal(true);
    expect(el.hasAttribute('collapsed'), 'collapsed reflects').to.equal(true);
    expect(
      (el.shadowRoot!.querySelector('[part="content"]') as HTMLElement).hasAttribute('hidden')
    ).to.equal(true);
    expect(
      (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement).getAttribute('aria-expanded')
    ).to.equal('false');
  });

  it('keeps the group open when the request is vetoed, and emits no settled event', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    let settled = 0;
    el.addEventListener('lr-toggle', () => {
      settled += 1;
    });
    el.addEventListener('lr-toggle-request', (event) => {
      event.preventDefault();
    });
    (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.collapsed).to.equal(false);
    expect(settled).to.equal(0);
  });

  it('lets a listener resolve the toggle itself without the default commit clobbering it', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    // Writes back the value the property already holds: a before/after value compare cannot see
    // this, which is exactly why the pair tracks writes instead.
    el.addEventListener('lr-toggle-request', () => {
      el.collapsed = false;
    });
    let settled = 0;
    el.addEventListener('lr-toggle', () => {
      settled += 1;
    });
    (el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.collapsed).to.equal(false);
    expect(settled).to.equal(0);
  });

  it('accepts collapsed from markup', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces" collapsed>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    expect(el.collapsed).to.equal(true);
    expect(
      (el.shadowRoot!.querySelector('[part="content"]') as HTMLElement).hasAttribute('hidden')
    ).to.equal(true);
  });

  it('toggles from the keyboard when the toggle itself holds focus', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    await focusByKeyboard(toggle);
    expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
    // A real key press, and no programmatic .click(): a synthetic KeyboardEvent never produces a
    // native click, so a dispatch-then-click pair asserts nothing about the keyboard.
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.collapsed === true, 'Enter on the focused toggle collapses the group');
  });

  it('focuses, blurs and activates the collapsible toggle through the host', async () => {
    const el = await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <button slot="header-actions" type="button">Add</button>
      </lr-app-rail-group>
    `);
    const clickTargets: string[] = [];
    el.addEventListener('click', (event) => {
      clickTargets.push((event.composedPath()[0] as HTMLElement).getAttribute('part') ?? '');
    });

    await focusByKeyboard(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    el.addEventListener('lr-toggle-request', (event) => event.preventDefault(), { once: true });
    el.click();
    expect(el.collapsed).to.equal(false);
    el.click();
    await el.updateComplete;
    expect(el.collapsed).to.equal(true);
    expect(clickTargets).to.deep.equal(['toggle', 'toggle']);
  });

  it('preserves native host behavior with a plain heading', async () => {
    const el = await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group heading="Workspaces" tabindex="0">
        <button slot="header-actions" type="button">Add</button>
      </lr-app-rail-group>
    `);
    await focusByKeyboard(el);
    expect(document.activeElement === el).to.equal(true);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.blur();
    expect(document.activeElement === el).to.equal(false);

    const clickTargets: string[] = [];
    el.addEventListener('click', (event) => {
      clickTargets.push((event.composedPath()[0] as HTMLElement).localName);
    });
    el.click();
    expect(el.collapsed).to.equal(false);
    expect(clickTargets).to.deep.equal(['lr-app-rail-group']);
  });

  it('renders header actions as a sibling of the heading control', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <button slot="header-actions" id="group-action">Add</button>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
    expect(heading.contains(actions)).to.equal(false);
    expect(actions.parentNode === heading.parentNode).to.equal(true);
    let toggles = 0;
    el.addEventListener('lr-toggle', () => {
      toggles += 1;
    });
    (el.querySelector('#group-action') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(toggles).to.equal(0);
    expect(el.collapsed).to.equal(false);
  });

  it('hides the header-actions wrapper when nothing is slotted into it', async () => {
    const el = (await fixture<LyraAppRailGroup>(populated())) as LyraAppRailGroup;
    await el.updateComplete;
    const actions = el.shadowRoot!.querySelector('[part="header-actions"]') as HTMLElement;
    expect(actions.hasAttribute('hidden')).to.equal(true);
    expect(getComputedStyle(actions).display).to.equal('none');
  });

  it('points the toggle glyph the opposite way under dir="rtl"', async () => {
    const glyph = (el: LyraAppRailGroup): string =>
      getComputedStyle(el.shadowRoot!.querySelector('[part="toggle-icon"]') as HTMLElement)
        .transform;
    const ltr = (await fixture<LyraAppRailGroup>(
      html`<lr-app-rail-group collapsible heading="A" collapsed></lr-app-rail-group>`
    )) as LyraAppRailGroup;
    const rtl = (await fixture<LyraAppRailGroup>(
      html`<lr-app-rail-group dir="rtl" collapsible heading="A" collapsed></lr-app-rail-group>`
    )) as LyraAppRailGroup;
    await ltr.updateComplete;
    await rtl.updateComplete;
    expect(glyph(rtl)).to.not.equal(glyph(ltr));
  });

  it('forwards icon-only to its own items, including items added later', async () => {
    const el = (await fixture<LyraAppRailGroup>(populated())) as LyraAppRailGroup;
    await el.updateComplete;
    el.setAttribute('icon-only', '');
    await el.updateComplete;
    await waitUntil(
      () =>
        Array.from(el.querySelectorAll('lr-app-rail-item')).every((item) =>
          item.hasAttribute('icon-only')
        ),
      'every slotted item mirrors the group icon-only state'
    );

    const late = document.createElement('lr-app-rail-item');
    el.appendChild(late);
    await waitUntil(() => late.hasAttribute('icon-only'), 'a late item mirrors it too');

    el.removeAttribute('icon-only');
    await el.updateComplete;
    await waitUntil(
      () =>
        Array.from(el.querySelectorAll('lr-app-rail-item')).every(
          (item) => !item.hasAttribute('icon-only')
        ),
      'clearing the group state clears every item'
    );
  });

  it('is marked icon-only by an owning rail that entered icon-only mode', async () => {
    const rail = (await fixture<LyraAppRail>(html`
      <lr-app-rail force-mode="icon-only">
        <lr-app-rail-group heading="Workspaces">
          <lr-app-rail-item href="/one">One</lr-app-rail-item>
        </lr-app-rail-group>
      </lr-app-rail>
    `)) as LyraAppRail;
    await rail.updateComplete;
    const group = rail.querySelector('lr-app-rail-group') as LyraAppRailGroup;
    await waitUntil(
      () => group.hasAttribute('icon-only'),
      'the rail marks a slotted group the same way it marks a slotted item'
    );
    await waitUntil(
      () => (rail.querySelector('lr-app-rail-item') as HTMLElement).hasAttribute('icon-only'),
      'the group then forwards it to the items it owns'
    );

    rail.forceMode = 'full';
    await rail.updateComplete;
    await waitUntil(() => !group.hasAttribute('icon-only'));
    await waitUntil(
      () => !(rail.querySelector('lr-app-rail-item') as HTMLElement).hasAttribute('icon-only')
    );
  });

  it('marks a nested group instead of reaching past it, so an inner re-render cannot unclip deep items', async () => {
    const rail = (await fixture<LyraAppRail>(html`
      <lr-app-rail force-mode="icon-only">
        <lr-app-rail-group heading="Outer">
          <lr-app-rail-item href="/top">Top</lr-app-rail-item>
          <lr-app-rail-group heading="Inner">
            <lr-app-rail-item href="/deep">Deep</lr-app-rail-item>
          </lr-app-rail-group>
        </lr-app-rail-group>
      </lr-app-rail>
    `)) as LyraAppRail;
    await rail.updateComplete;
    const groups = Array.from(rail.querySelectorAll('lr-app-rail-group')) as LyraAppRailGroup[];
    const outer = groups[0]!;
    const inner = groups[1]!;
    const deep = rail.querySelector('lr-app-rail-item[href="/deep"]') as HTMLElement;
    await waitUntil(
      () => inner.hasAttribute('icon-only'),
      'the outer group marks the nested group, not just the items under it'
    );
    await waitUntil(
      () => deep.hasAttribute('icon-only'),
      'the nested group then forwards to the item it owns'
    );

    // The regression this guards: with a single deep query the outer group wrote `icon-only` onto
    // `deep` while never marking `inner`, so the very next inner re-render re-ran the inner sync
    // with `iconOnly === false` and stripped it again.
    inner.heading = 'Inner renamed';
    await inner.updateComplete;
    expect(deep.hasAttribute('icon-only')).to.equal(true);
    expect(inner.hasAttribute('icon-only')).to.equal(true);

    rail.forceMode = 'full';
    await rail.updateComplete;
    await waitUntil(() => !inner.hasAttribute('icon-only'), 'clearing cascades into the nested group');
    await waitUntil(() => !deep.hasAttribute('icon-only'), 'and on to the deep item');
    expect(outer.hasAttribute('icon-only')).to.equal(false);
  });

  it('clips the heading out of layout in icon-only mode whether or not the group is collapsible', async () => {
    for (const collapsible of [false, true]) {
      const el = (await fixture<LyraAppRailGroup>(html`
        <lr-app-rail-group
          ?collapsible=${collapsible}
          heading="A deliberately long workspaces section title"
        ></lr-app-rail-group>
      `)) as LyraAppRailGroup;
      await el.updateComplete;
      const text = el.shadowRoot!.querySelector('[part="heading-text"]') as HTMLElement;
      const label = `collapsible=${String(collapsible)}`;
      expect(text.getBoundingClientRect().width, `${label}: wide before icon-only`).to.be.greaterThan(
        2
      );

      el.setAttribute('icon-only', '');
      await el.updateComplete;
      await waitUntil(
        () => text.getBoundingClientRect().width < 2,
        // The non-collapsible path was the broken one: a plain inline span ignores inline-size,
        // block-size and overflow, so only clip-path applied and the title kept its full width.
        `${label}: the heading text collapses out of layout`
      );
      expect(
        (el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).getAttribute(
          'aria-labelledby'
        ),
        `${label}: still named`
      ).to.equal((el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement).id);
    }
  });

  it('resolves the collapsible toggle to a square instead of stretching the row while icon-only', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible icon-only heading="Workspaces"></lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
    const rect = toggle.getBoundingClientRect();
    expect(rect.width).to.be.above(0);
    expect(Math.abs(rect.width - rect.height)).to.be.below(1);
  });

  it('stops forwarding once it disconnects', async () => {
    const el = (await fixture<LyraAppRailGroup>(populated())) as LyraAppRailGroup;
    await el.updateComplete;
    el.setAttribute('icon-only', '');
    await el.updateComplete;
    await waitUntil(() =>
      Array.from(el.querySelectorAll('lr-app-rail-item')).every((item) =>
        item.hasAttribute('icon-only')
      )
    );
    el.remove();
    const late = document.createElement('lr-app-rail-item');
    el.appendChild(late);
    // wait-reason: negative assertion; a late child of a disconnected group must stay untouched
    await nextFrame();
    expect(late.hasAttribute('icon-only')).to.equal(false);
  });

  it('is accessible populated, and collapsed', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <button slot="header-actions" aria-label="Add workspace">+</button>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
        <lr-app-rail-item href="/two">Two</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    await expect(el).to.be.accessible();

    el.collapsed = true;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('keeps one constant name for an unnamed group toggle in both states', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible></lr-app-rail-group>
    `)) as LyraAppRailGroup;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-label')).to.equal('Navigation group');
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    el.collapsed = true;
    await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal('Navigation group');
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  });
});

describe('collecting already-slotted heading/header-actions content without relying on the initial slotchange', () => {
  function slotted(): { el: LyraAppRailGroup; heading: HTMLSpanElement; actions: HTMLSpanElement } {
    const heading = document.createElement('span');
    heading.slot = 'heading';
    heading.textContent = 'Rich heading';
    const actions = document.createElement('span');
    actions.slot = 'header-actions';
    actions.textContent = 'Actions';
    const el = document.createElement('lr-app-rail-group') as LyraAppRailGroup;
    el.collapsible = true;
    el.append(heading, actions);
    return { el, heading, actions };
  }

  it('populates hasHeadingSlot/hasHeaderActionsSlot when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every such event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to each `<slot>` itself,
    // before that slot's own bubble-phase `@slotchange` binding ever sees it.
    const { el } = slotted();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => intercepted >= 2, 'the initial slotchange events never fired');
      expect(
        intercepted,
        "a real browser does fire each named slot's own initial slotchange -- this test suppresses them to reproduce happy-dom, which never fires either at all"
      ).to.be.greaterThan(0);
      const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
      expect(
        toggle.hasAttribute('aria-label'),
        'firstUpdated() collected the already-slotted rich heading, so the toggle defers its accessible name to that heading text instead of a generic collapse/expand label'
      ).to.equal(false);
      expect(
        el.shadowRoot!.querySelector('[part="header-actions"]')!.hasAttribute('hidden'),
        "firstUpdated() collected the already-slotted header-actions content, with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not change the result', async () => {
    // No interception here -- both firstUpdated()'s own call and the real, un-suppressed initial
    // slotchange events fire for the same batch. The diagnostic listener below proves the real
    // firing actually happened, so this test exercises the double-invocation path it claims to.
    const { el } = slotted();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange events must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
      expect(toggle.hasAttribute('aria-label')).to.equal(false);
      expect(
        el.shadowRoot!.querySelector('[part="header-actions"]')!.hasAttribute('hidden')
      ).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

describe('lr-app-rail-group: the retired open attribute is inert', () => {
  const contentHidden = (el: LyraAppRailGroup): boolean =>
    (el.shadowRoot!.querySelector('[part="content"]') as HTMLElement).hasAttribute('hidden');

  it('ignores open attribute changes after the first render', async () => {
    const el = await fixture<LyraAppRailGroup>(
      html`<lr-app-rail-group collapsible heading="A" open="false"></lr-app-rail-group>`
    );
    await el.updateComplete;
    expect(el.hasAttribute('collapsed')).to.equal(false);
    el.setAttribute('open', 'true');
    await el.updateComplete;
    expect(el.collapsed).to.equal(false);
    expect(el.hasAttribute('collapsed')).to.equal(false);
    expect(contentHidden(el)).to.equal(false);
    el.setAttribute('open', 'false');
    await el.updateComplete;
    expect(el.collapsed).to.equal(false);
  });

  it('reports the proposed and settled state as expanded', async () => {
    const el = await fixture<LyraAppRailGroup>(
      html`<lr-app-rail-group collapsible heading="A"></lr-app-rail-group>`
    );
    await el.updateComplete;
    const details: string[] = [];
    el.addEventListener('lr-toggle-request', (event) => details.push(JSON.stringify(event.detail)));
    el.addEventListener('lr-toggle', (event) => details.push(JSON.stringify(event.detail)));
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    toggle.click();
    await el.updateComplete;
    expect(details).to.deep.equal([
      JSON.stringify({ expanded: false }),
      JSON.stringify({ expanded: false }),
      JSON.stringify({ expanded: true }),
      JSON.stringify({ expanded: true }),
    ]);
  });
});

describe('app-rail-group collapse focus and glass hover', () => {
  it('moves focus to the collapse control when collapsing hides a focused item', async () => {
    const el = (await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group heading="Projects" collapsible>
        <lr-app-rail-item href="/one" id="one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `)) as LyraAppRailGroup;
    const item = el.querySelector('#one') as LyraAppRailItem;
    await item.updateComplete;
    await focusByKeyboard(item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!);
    el.collapsed = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
  });

  it('paints its hover foreground like the items beside it on a glass surface', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="--_lr-glass-foreground-weight: 50%; --lr-theme-transition-fast: 0s">
        <lr-app-rail-group heading="Projects" collapsible><lr-app-rail-item href="/one">One</lr-app-rail-item></lr-app-rail-group>
      </div>
    `);
    const group = wrapper.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    const item = group.querySelector('lr-app-rail-item')!;
    await item.updateComplete;
    const toggle = group.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const hoverColor = async (target: HTMLElement, rest: string): Promise<string> => {
      await hoverUntilMatched(target, 'the control receives the pointer');
      await waitUntil(() => getComputedStyle(target).color !== rest, 'hover repaints the foreground');
      return getComputedStyle(target).color;
    };
    try {
      const itemColor = await hoverColor(base, getComputedStyle(base).color);
      const toggleColor = await hoverColor(toggle, getComputedStyle(toggle).color);
      expect(toggleColor).to.equal(itemColor);
    } finally {
      await resetMouse();
    }
  });
});

it('themes the heading independently of the space between items', async () => {
  const group = await fixture<LyraAppRailGroup>(html`
    <lr-app-rail-group heading="Workspaces" collapsible
      style="--lr-app-rail-group-gap: 7px; --lr-app-rail-group-heading-gap: 13px;
        --lr-app-rail-group-heading-font-weight: 400;">
      <lr-app-rail-item>Atlas</lr-app-rail-item>
      <lr-app-rail-item>Beacon</lr-app-rail-item>
    </lr-app-rail-group>
  `);
  const root = group.shadowRoot!;
  expect(getComputedStyle(root.querySelector('[part="toggle"]')!).fontWeight).to.equal('400');
  expect(getComputedStyle(root.querySelector('[part="base"]')!).rowGap).to.equal('13px');
  expect(getComputedStyle(root.querySelector('[part="content"]')!).rowGap).to.equal('7px');
});

describe('slotted heading semantics', () => {
  const headingPart = (el: LyraAppRailGroup): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;

  it('drops the heading role and level while the heading slot holds a heading element', async () => {
    const el = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group heading-level="2"><h2 slot="heading">Workspaces</h2></lr-app-rail-group>`);
    expect(headingPart(el).hasAttribute('role')).to.equal(false);
    expect(headingPart(el).hasAttribute('aria-level')).to.equal(false);
    const group = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(group.getAttribute('aria-labelledby')).to.equal(headingPart(el).id);
    await expect(el).to.be.accessible();
  });

  it('re-derives the heading semantics when the slotted content is swapped', async () => {
    const el = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group><span slot="heading">Plain</span></lr-app-rail-group>`);
    expect(headingPart(el).getAttribute('role')).to.equal('heading');
    el.querySelector('span')!.remove();
    const heading = document.createElement('div');
    heading.slot = 'heading';
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '4');
    heading.textContent = 'Real';
    el.append(heading);
    await waitUntil(() => !headingPart(el).hasAttribute('role'), 'role dropped for the slotted heading');
    heading.remove();
    const span = document.createElement('span');
    span.slot = 'heading';
    span.textContent = 'Plain again';
    el.append(span);
    await waitUntil(() => headingPart(el).getAttribute('role') === 'heading', 'role restored');
    expect(headingPart(el).getAttribute('aria-level')).to.equal('3');
  });
});

it('removes heading semantics when the visible heading is cleared', async () => {
  const group = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group heading="Workspaces"></lr-app-rail-group>`);
  const heading = group.shadowRoot!.querySelector('[part="heading"]')!;
  expect(heading.getAttribute('role')).to.equal('heading');
  group.removeAttribute('heading');
  await group.updateComplete;
  expect(heading.getAttribute('role')).to.equal(null);
  expect(heading.getAttribute('aria-level')).to.equal(null);
});

if (!customElements.get('app-rail-group-heading-forwarder')) {
  customElements.define('app-rail-group-heading-forwarder', class extends HTMLElement {
    constructor() {
      super();
      const group = document.createElement('lr-app-rail-group');
      group.collapsible = true;
      const slot = document.createElement('slot');
      slot.slot = 'heading';
      group.append(slot);
      this.attachShadow({ mode: 'open' }).append(group);
    }
  });
}

describe('app-rail-group heading and icon-only layout', () => {
  it('keeps a localized toggle name when only whitespace is forwarded into the heading slot', async () => {
    const host = await fixture<HTMLElement>(html`<app-rail-group-heading-forwarder>
      </app-rail-group-heading-forwarder>`);
    const group = host.shadowRoot!.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    await group.updateComplete;
    await nextFrame();
    await group.updateComplete;
    const toggle = group.shadowRoot!.querySelector('[part="toggle"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal('Navigation group');
  });

  it('keeps a heading landmark for a collapsible group whose heading slot holds a heading element', async () => {
    const el = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group collapsible heading-level="2"><h2 slot="heading">Workspaces</h2></lr-app-rail-group>`);
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector('[part="heading"]')!;
    expect(heading.getAttribute('role')).to.equal('heading');
    expect(heading.getAttribute('aria-level')).to.equal('2');
    await expect(el).to.be.accessible();
  });

  it('centres the icon-only collapse control in the header row', async () => {
    const el = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group collapsible icon-only heading="Workspaces" style="inline-size: 200px"></lr-app-rail-group>`);
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]')!.getBoundingClientRect();
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]')!.getBoundingClientRect();
    const offset = (toggle.left + toggle.width / 2) - (header.left + header.width / 2);
    expect(Math.abs(offset)).to.be.below(1);
  });
});

describe('app-rail-group naming, motion and narrow allocation', () => {
  it('lets a host aria-label name the group over its heading, reactively and reversibly', async () => {
    const el = await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible aria-label="Pinned workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Pinned workspaces');
    expect(toggle.getAttribute('aria-label')).to.equal('Pinned workspaces');
    await expect(el).to.be.accessible();

    el.heading = 'Workspaces';
    el.setAttribute('aria-label', 'Starred workspaces');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Starred workspaces');
    expect(base.hasAttribute('aria-labelledby')).to.equal(false);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(false);
    expect(base.getAttribute('aria-labelledby')).to.equal(heading.id);
    expect(toggle.hasAttribute('aria-label')).to.equal(false);
  });

  it('turns the chevron and fades header actions only without a reduced-motion preference', async () => {
    const el = await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces" header-actions-reveal="hover">
        <button slot="header-actions" type="button" aria-label="Add workspace">+</button>
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `);
    await el.updateComplete;
    const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle-icon"]')!;
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    const longest = (value: string): number =>
      Math.max(...value.split(',').map((entry) => Number.parseFloat(entry) || 0));
    try {
      await setReducedMotion('no-preference');
      expect(matchMedia('(prefers-reduced-motion: no-preference)').matches).to.equal(true);
      expect(longest(getComputedStyle(icon).transitionDuration)).to.be.above(0.01);
      expect(longest(getComputedStyle(toggle).transitionDuration)).to.be.above(0.01);

      await setReducedMotion('reduce');
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      expect(longest(getComputedStyle(icon).transitionDuration)).to.be.below(0.01);
      expect(longest(getComputedStyle(toggle).transitionDuration)).to.be.below(0.01);
      // The disclosure itself still works with motion reduced.
      toggle.click();
      await el.updateComplete;
      expect(el.collapsed).to.equal(true);
      expect(getComputedStyle(icon).transform).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`keeps a long heading, its toggle and header actions inside a 320px ${direction} allocation`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px">
          <lr-app-rail-group collapsible heading=${'Quarterly-planning-workspaces-for-every-regional-team'.repeat(3)}>
            <button slot="header-actions" type="button" aria-label="Add workspace">+</button>
            <lr-app-rail-item href="/one">One</lr-app-rail-item>
          </lr-app-rail-group>
        </div>
      `);
      const el = wrapper.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
      await el.updateComplete;
      const bounds = wrapper.getBoundingClientRect();
      const inside = (node: Element): boolean => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.left >= bounds.left - 0.5 && rect.right <= bounds.right + 0.5;
      };
      const header = el.shadowRoot!.querySelector('[part="header"]')!;
      const toggle = el.shadowRoot!.querySelector('[part="toggle"]')!;
      const actions = el.shadowRoot!.querySelector('[part="header-actions"]')!;
      const text = el.shadowRoot!.querySelector<HTMLElement>('[part="heading-text"]')!;
      expect(el.getBoundingClientRect().width).to.be.at.most(320.5);
      expect([inside(header), inside(toggle), inside(actions)]).to.deep.equal([true, true, true]);
      // The heading truncates instead of pushing the actions out of the allocation.
      expect(text.scrollWidth).to.be.above(text.clientWidth);
      expect(getComputedStyle(text).textOverflow).to.equal('ellipsis');
      const actionsRect = actions.getBoundingClientRect();
      const toggleRect = toggle.getBoundingClientRect();
      // Header actions sit at the inline end in either direction.
      expect(direction === 'rtl' ? actionsRect.right <= toggleRect.left + 0.5 : actionsRect.left >= toggleRect.right - 0.5).to.equal(true);
    });
  }

  it('repairs focus to header actions or owning rail when collapsing a non-collapsible group', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail force-mode="full">
        <lr-app-rail-group id="with-actions" heading="Team">
          <button slot="header-actions" id="act" type="button">Toggle</button>
          <lr-app-rail-item id="item-a" href="/a">Item A</lr-app-rail-item>
        </lr-app-rail-group>
        <lr-app-rail-group id="no-actions" heading="Other">
          <lr-app-rail-item id="item-b" href="/b">Item B</lr-app-rail-item>
        </lr-app-rail-group>
      </lr-app-rail>
    `);
    const groupA = rail.querySelector<LyraAppRailGroup>('#with-actions')!;
    const groupB = rail.querySelector<LyraAppRailGroup>('#no-actions')!;
    const act = rail.querySelector<HTMLButtonElement>('#act')!;
    const itemA = rail.querySelector<LyraAppRailItem>('#item-a')!;
    const itemB = rail.querySelector<LyraAppRailItem>('#item-b')!;
    await Promise.all([rail.updateComplete, groupA.updateComplete, groupB.updateComplete, itemA.updateComplete, itemB.updateComplete]);

    itemA.focus();
    expect(document.activeElement === itemA).to.equal(true);
    groupA.collapsed = true;
    await groupA.updateComplete;
    expect(document.activeElement === act).to.equal(true);

    itemB.focus();
    expect(document.activeElement === itemB).to.equal(true);
    groupB.collapsed = true;
    await groupB.updateComplete;
    const railBase = rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(rail.shadowRoot!.activeElement === railBase).to.equal(true);
    expect(document.activeElement === document.body).to.equal(false);
  });

  it('paints forced-colors hover outlines on collapsible group toggle and highlight="header"', async () => {
    const group = await fixture<LyraAppRailGroup>(html`
      <lr-app-rail-group collapsible heading="Workspaces">
        <lr-app-rail-item href="/one">One</lr-app-rail-item>
      </lr-app-rail-group>
    `);
    await group.updateComplete;
    const toggle = group.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    try {
      await setForcedColors('active');
      await resetMouse();
      await hoverUntilMatched(toggle, 'collapsible group toggle hover');
      expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');

      group.highlight = 'header';
      await group.updateComplete;
      const header = group.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
      await resetMouse();
      await hoverUntilMatched(header, 'highlight header hover');
      expect(getComputedStyle(header).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

it('follows items that move in and out of an element that stays in its slot', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-app-rail-group icon-only><div>
    <lr-app-rail-item>One</lr-app-rail-item></div></lr-app-rail-group></div>`);
  const holder = wrapper.querySelector('lr-app-rail-group > div')!;
  const [one] = holder.children as unknown as [HTMLElement];
  await waitUntil(() => one.hasAttribute('icon-only'));
  // The fields shadow the DOM members of the form that carries the new items.
  const added = document.createElement('form');
  added.innerHTML = '<lr-app-rail-item>Two</lr-app-rail-item><lr-app-rail-group></lr-app-rail-group>'
    + '<input name="matches"><input name="querySelector"><input name="nodeType">';
  const items = [...added.children].slice(0, 2);
  holder.append(added);
  await waitUntil(() => items.every(node => node.hasAttribute('icon-only')));
  wrapper.append(one);
  await waitUntil(() => !one.hasAttribute('icon-only'));
  expect(items.every(node => node.hasAttribute('icon-only'))).to.equal(true);
});
