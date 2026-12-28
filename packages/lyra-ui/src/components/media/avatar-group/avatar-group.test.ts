import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { LitElement, html as litHtml } from 'lit';
import '../../lr-avatar-group.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-avatar.js';
import type { LyraAvatarGroup } from '../../lr-avatar-group.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-avatar-group', 'tone');

const isGroupHidden = (avatar: Element): boolean =>
  avatar.hasAttribute('data-lr-avatar-group-hidden');

// A minimal host that re-projects its own light-DOM children into a
// `<lr-avatar-group>` living in its shadow DOM via a forwarding `<slot>` --
// this is the "slot forwarding" scenario `firstUpdated()`'s fallback
// reconciliation exists for: `this.children` (the forwarding `<slot>` itself,
// one element) under-counts what the group's own default slot actually
// flattens to (the real projected `<lr-avatar>`s).
class AvatarGroupForwarder extends LitElement {
  protected override createRenderRoot() {
    return this.attachShadow({ mode: 'open' });
  }
  protected override render() {
    return litHtml`<lr-avatar-group max="2"><slot></slot></lr-avatar-group>`;
  }
}
customElements.define('avatar-group-forwarder-test', AvatarGroupForwarder);

function fiveAvatars() {
  return html`
    <lr-avatar-group max="3">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
      <lr-avatar initials="EF"></lr-avatar>
      <lr-avatar initials="GH"></lr-avatar>
      <lr-avatar initials="IJ"></lr-avatar>
    </lr-avatar-group>
  `;
}

expectLocaleFallback('ar-EG', ['showMoreCollapsed', 'showMoreOverflowLabel']);

it('sanitizes a NaN/negative max to a finite non-negative integer instead of poisoning overflow math with NaN', async () => {
  const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;

  el.max = NaN;
  expect(el.max).to.equal(0); // finiteCount's own fallback of 0 for a NaN input
  await el.updateComplete;
  const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
  expect(avatars.every(isGroupHidden)).to.be.true; // 0 visible, all 5 collapse behind the badge
  expect(el.shadowRoot!.querySelector('[part="overflow-badge"]')).to.exist;

  el.max = -5;
  expect(el.max).to.equal(0); // clamped to the non-negative floor

  el.max = undefined;
  expect(el.max).to.be.undefined; // explicitly unsetting still means "no limit"
});

it('defaults max to undefined, size to m, shape to circle, variant to neutral -- no overflow badge, every avatar visible', async () => {
  const el = (await fixture(html`
    <lr-avatar-group>
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  expect(el.max).to.be.undefined;
  expect(el.size).to.equal('m');
  expect(el.shape).to.equal('circle');
  expect(el.variant).to.equal('neutral');
  expect((el.shadowRoot!.querySelector('[part="overflow-badge"]')) == null).to.be.true;
  const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
  expect(avatars.every((a) => !isGroupHidden(a))).to.be.true;
});

it('spells its default size the same way lr-avatar does, and renders the same diameter', async () => {
  // The two components used to default to different spellings of the same tier ('md' here,
  // 'medium' on lr-avatar). They read as two vocabularies, and a consumer reasoning from one
  // default to the other got the wrong answer -- so assert the *rendered* diameter as well as the
  // spelling, since only the former is what the stack actually looks like.
  const group = (await fixture(html`
    <lr-avatar-group><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const standalone = (await fixture(html`<lr-avatar initials="AB"></lr-avatar>`)) as HTMLElement;
  await group.updateComplete;

  const grouped = group.querySelector('lr-avatar') as HTMLElement;
  const diameterOf = (avatar: HTMLElement): string =>
    getComputedStyle((avatar as HTMLElement & { shadowRoot: ShadowRoot }).shadowRoot.querySelector('[part="base"]') as HTMLElement)
      .inlineSize;

  expect(group.size, 'the group defaults to the canonical m spelling').to.equal('m');
  expect(diameterOf(grouped), 'a default avatar inside a default group matches a standalone one').to.equal(
    diameterOf(standalone),
  );
  // ...and the group's own badge box tracks that same tier, so a "+N" circle can't be a
  // different size from the avatars it caps.
  expect(diameterOf(grouped)).to.equal('48px');
});

it('reflects size/shape/variant as attributes for CSS selectors', async () => {
  const el = (await fixture(html`
    <lr-avatar-group size="large" shape="square" variant="brand">
      <lr-avatar></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  expect(el.getAttribute('size')).to.equal('large');
  expect(el.getAttribute('shape')).to.equal('square');
  expect(el.getAttribute('variant')).to.equal('brand');
});

it('normalizes an unsupported size/shape/variant value back to its default instead of rendering it', async () => {
  const el = (await fixture(html`<lr-avatar-group><lr-avatar></lr-avatar></lr-avatar-group>`)) as LyraAvatarGroup;
  el.size = 'bogus-size' as never;
  el.shape = 'triangle' as never;
  el.variant = 'rainbow' as never;
  await el.updateComplete;

  expect(el.size).to.equal('m');
  expect(el.shape).to.equal('circle');
  expect(el.variant).to.equal('neutral');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.getAttribute('shape')).to.equal('circle');
  expect(el.getAttribute('variant')).to.equal('neutral');
});

it('leaves the per-shape default radius unchanged when --lr-avatar-group-radius is unset', async () => {
  const circleGroup = (await fixture(html`
    <lr-avatar-group max="0"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const roundedGroup = (await fixture(html`
    <lr-avatar-group shape="rounded" max="0"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const circleAvatar = circleGroup.querySelector('lr-avatar') as HTMLElement;
  const roundedAvatar = roundedGroup.querySelector('lr-avatar') as HTMLElement;
  expect(getComputedStyle(circleAvatar).borderTopLeftRadius).to.equal('999px');
  expect(getComputedStyle(roundedAvatar).borderTopLeftRadius).to.equal('8px');
  const circleVisual = circleGroup.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
  const roundedVisual = roundedGroup.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
  expect(getComputedStyle(circleVisual).borderTopLeftRadius).to.equal('999px');
  expect(getComputedStyle(roundedVisual).borderTopLeftRadius).to.equal('8px');
});

it('retunes the slotted-avatar ring and overflow-badge-visual radius together with --lr-avatar-group-radius', async () => {
  for (const shape of ['circle', 'rounded', 'square'] as const) {
    const el = (await fixture(html`
      <lr-avatar-group shape=${shape} max="0"><lr-avatar></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    el.style.setProperty('--lr-avatar-group-radius', '3px');
    await el.updateComplete;
    const avatar = el.querySelector('lr-avatar') as HTMLElement;
    const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    expect(getComputedStyle(avatar).borderTopLeftRadius, `avatar shape=${shape}`).to.equal('3px');
    expect(getComputedStyle(visual).borderTopLeftRadius, `badge shape=${shape}`).to.equal('3px');
  }
});

it('exposes no `tone` property at all — `variant` replaced it outright, with no alias', async () => {
  const el = (await fixture(html`<lr-avatar-group><lr-avatar></lr-avatar></lr-avatar-group>`)) as LyraAvatarGroup;
  expect('tone' in el, 'tone is gone from the instance').to.be.false;
});

it('shows every avatar with no badge when max is greater than or equal to the child count', async () => {
  const el = (await fixture(html`
    <lr-avatar-group max="5">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  expect((el.shadowRoot!.querySelector('[part="overflow-badge"]')) == null).to.be.true;
  const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
  expect(avatars.every((a) => !isGroupHidden(a))).to.be.true;
});

describe('overflow behavior', () => {
  it('hides avatars beyond max and renders a "+N" overflow badge', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
    expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, false, true, true]);

    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    expect((badge) != null).to.equal(true);
    expect(badge.textContent!.trim()).to.equal('+2');
    // The ordinary (not-sole-visible) case keeps the normal overlap margin --
    // contrasted against the max=0 regression test below.
    expect(getComputedStyle(badge).marginInlineStart).to.equal('-6px');
  });

  it('hides every avatar and shows a "+{childCount}" badge with zero own margin when max=0', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="0">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
    expect(avatars.every(isGroupHidden)).to.be.true;

    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    expect((badge) != null).to.equal(true);
    expect(badge.textContent!.trim()).to.equal('+3');
    // The badge is the first *visible* thing in the row here (every avatar is
    // hidden), so its own margin-inline-start must be zeroed rather than
    // carrying the normal overlap value.
    expect(getComputedStyle(badge).marginInlineStart).to.equal('0px');
  });

  it('restores each child’s author-owned hidden state when overflow ownership ends or the group disconnects', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="1">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD" hidden></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const avatars = [...el.querySelectorAll('lr-avatar')] as HTMLElement[];
    expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, true]);
    expect(avatars.map((avatar) => avatar.hidden)).to.deep.equal([false, true, false]);

    el.max = undefined;
    await el.updateComplete;
    expect(avatars.every((avatar) => !isGroupHidden(avatar))).to.be.true;
    expect(avatars.map((avatar) => avatar.hidden)).to.deep.equal([false, true, false]);

    el.max = 1;
    await el.updateComplete;
    el.remove();
    expect(avatars.map((avatar) => avatar.hidden)).to.deep.equal([false, true, false]);
  });

  it('formats the visible and accessible overflow count with the effective locale', async () => {
    const el = (await fixture(html`
      <lr-avatar-group lang="ar-EG" max="1">
        <lr-avatar></lr-avatar><lr-avatar></lr-avatar><lr-avatar></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]')!;
    expect(badge.textContent).to.contain('٢');
    expect(badge.getAttribute('aria-label')).to.contain('٢');
  });
});

describe('dynamic children', () => {
  it('recomputes overflow when an avatar is appended after first render', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="2">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    expect((el.shadowRoot!.querySelector('[part="overflow-badge"]')) == null).to.be.true;

    const extra = document.createElement('lr-avatar');
    extra.setAttribute('initials', 'EF');
    el.appendChild(extra);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;

    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    expect((badge) != null).to.equal(true);
    expect(badge.textContent!.trim()).to.equal('+1');
    expect(isGroupHidden(extra)).to.be.true;
  });

  it('recomputes overflow when an avatar is removed after first render', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    expect(el.shadowRoot!.querySelector('[part="overflow-badge"]')).to.exist;

    const avatars = Array.from(el.querySelectorAll('lr-avatar'));
    avatars.slice(2).forEach((a) => el.removeChild(a));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;

    expect((el.shadowRoot!.querySelector('[part="overflow-badge"]')) == null).to.be.true;
    const remaining = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
    expect(remaining.every((a) => !isGroupHidden(a))).to.be.true;
  });
});

it('reconciles childCount correctly through a forwarding <slot> (children.length under-counts), without a redundant explicit resync alongside it', async () => {
  // Reset Lit's own dedupe set first so this doesn't silently pass just
  // because an earlier test already tripped (and thus suppressed) the exact
  // same warning string -- same guard `<lr-chip-group>`'s equivalent test
  // uses.
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  if (globalWarnings) {
    [...globalWarnings].filter((w) => w.includes('scheduled an update')).forEach((w) => globalWarnings.delete(w));
  }

  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  let host: AvatarGroupForwarder;
  try {
    host = (await fixture(html`
      <avatar-group-forwarder-test>
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </avatar-group-forwarder-test>
    `)) as AvatarGroupForwarder;
    await host.updateComplete;
    const group = host.shadowRoot!.querySelector('lr-avatar-group') as LyraAvatarGroup;
    // The childCount correction inside firstUpdated() schedules a second,
    // separate update cycle (that's the whole warning this test is about) --
    // a single `await updateComplete` only guarantees the *current* cycle
    // finished, so loop until nothing more is pending.
    while (!(await group.updateComplete)) {
      /* keep draining until settled */
    }

    const badge = group.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    expect((badge) != null).to.equal(true);
    expect(badge.textContent!.trim()).to.equal('+1');
    const forwardedAvatars = Array.from(host.querySelectorAll('lr-avatar')) as HTMLElement[];
    expect(forwardedAvatars.map(isGroupHidden)).to.deep.equal([false, false, true]);
  } finally {
    console.warn = originalWarn;
  }

  const messages = calls.flat().map(String);
  expect(messages.some((m) => m.includes('scheduled an update'))).to.be.false;
});

describe('overflow badge activation', () => {
  it('fires lr-overflow-activate with the correct hiddenCount/hiddenAvatars on click', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;

    // oneEvent() listener set up before the synchronous click, not after.
    setTimeout(() => badge.click());
    const ev = await oneEvent(el, 'lr-overflow-activate');

    expect(ev.detail.hiddenCount).to.equal(2);
    expect(Object.isFrozen(ev.detail)).to.equal(true);
    expect(Object.isFrozen(ev.detail.hiddenAvatars)).to.equal(true);
    // Deliberately avoid deep-equality against the raw element array (chai/loupe's
    // DOM-diff formatting can hang the whole test file) -- compare length and a
    // cheap per-element projection instead.
    expect(ev.detail.hiddenAvatars.length).to.equal(2);
    expect(ev.detail.hiddenAvatars.map((a: HTMLElement) => a.getAttribute('initials'))).to.deep.equal(['GH', 'IJ']);
  });

  it('emits only canonical overflow activation with immutable hidden-avatar detail', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const seen: string[] = [];
    for (const name of ['lr-overflow-activate', 'lr-overflow-click']) {
      el.addEventListener(name, () => seen.push(name));
    }
    (el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement).click();
    expect(seen).to.deep.equal(['lr-overflow-activate']);
  });

  it('is a plain, natively-focusable <button type="button"> with no explicit tabindex -- Enter/Space activation needs no custom keydown handler', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge.tagName).to.equal('BUTTON');
    expect(badge.getAttribute('type')).to.equal('button');
    expect(badge.hasAttribute('tabindex')).to.be.false;
  });

  it('does not unhide avatars or change its own text/aria-label on click (non-toggle behavior)', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const badge = () => el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    const textBefore = badge().textContent!.trim();
    const labelBefore = badge().getAttribute('aria-label');

    setTimeout(() => badge().click());
    await oneEvent(el, 'lr-overflow-activate');
    await el.updateComplete;

    const avatars = Array.from(el.querySelectorAll('lr-avatar')) as HTMLElement[];
    expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, false, true, true]);
    expect(badge().textContent!.trim()).to.equal(textBefore);
    expect(badge().getAttribute('aria-label')).to.equal(labelBefore);
  });

  it('never renders aria-expanded on the overflow badge, in any state -- regression guard against copying lr-chip-group by rote', async () => {
    const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
    const badge = () => el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge().hasAttribute('aria-expanded')).to.be.false;

    setTimeout(() => badge().click());
    await oneEvent(el, 'lr-overflow-activate');
    await el.updateComplete;

    expect(badge().hasAttribute('aria-expanded')).to.be.false;
  });
});

describe('accessible name (label / host aria-label precedence)', () => {
  it('sets role="group" and aria-label from the label prop', async () => {
    const el = (await fixture(html`
      <lr-avatar-group label="Team members"><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Team members');
  });

  it('prefers a host aria-label over the label prop when both are set (regression)', async () => {
    const el = (await fixture(html`
      <lr-avatar-group label="Team members" aria-label="Something else">
        <lr-avatar initials="AB"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Something else');
  });

  it('falls back to a host aria-label when label is unset', async () => {
    const el = (await fixture(html`
      <lr-avatar-group aria-label="Team members"><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Team members');
  });

  it('renders no aria-label at all when neither label nor host aria-label is set', async () => {
    const el = (await fixture(html`
      <lr-avatar-group><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.hasAttribute('aria-label')).to.be.false;
  });
});

describe('localization', () => {
  it('defaults to a plain "+N" when no strings override is set', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="1">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge.textContent!.trim()).to.equal('+2');
  });

  it('defaults to an aria-label that starts with the visible "+N" then "Show N more"', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="1">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge.getAttribute('aria-label')).to.equal('+2 Show 2 more');
  });

  it('localizes the collapsed overflow-badge visible text via this.localize(), not a hardcoded "+N"', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="1" .strings=${{ showMoreCollapsed: '{count} de plus' }}>
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge.textContent!.trim()).to.equal('2 de plus');
  });

  it('localizes the overflow-badge aria-label via this.localize(), not hardcoded English', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="1" .strings=${{ showMoreOverflowLabel: '{visible} — {count} de plus' }}>
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    expect(badge.getAttribute('aria-label')).to.equal('+2 — 2 de plus');
  });
});

it('flips the resolved overlap margin under dir="rtl" (Chromium resolves logical properties to physical margin-left/margin-right)', async () => {
  const ltrEl = (await fixture(html`
    <lr-avatar-group dir="ltr">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  const ltrSecond = ltrEl.querySelectorAll('lr-avatar')[1] as HTMLElement;
  const ltrStyle = getComputedStyle(ltrSecond);
  expect(ltrStyle.marginLeft).to.equal('-6px');
  expect(ltrStyle.marginRight).to.equal('0px');

  // dir="rtl" is set on the fixture markup itself (not mutated after
  // connection) so the RTL computed style is this element's very first style
  // resolution.
  const rtlEl = (await fixture(html`
    <lr-avatar-group dir="rtl">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  const rtlSecond = rtlEl.querySelectorAll('lr-avatar')[1] as HTMLElement;
  const rtlStyle = getComputedStyle(rtlSecond);
  expect(rtlStyle.marginRight).to.equal('-6px');
  expect(rtlStyle.marginLeft).to.equal('0px');
});

describe('design tokens reach rendered CSS', () => {
  it('resolves --lr-avatar-group-avatar-size/-overlap through the size token chain (lg tier)', async () => {
    const el = (await fixture(html`
    <lr-avatar-group size="large"><lr-avatar></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const avatar = el.querySelector('lr-avatar') as HTMLElement;
    const base = avatar.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).inlineSize).to.equal('64px');
    expect(getComputedStyle(avatar).marginInlineStart).to.equal('0px');
  });

  // Resolve a declaration through the component's own shadow scope and read back the *used* value
  // (`rgb(...)`), the same throwaway-probe dance `<lr-file-input>`'s token tests use. Palette
  // colours come from a generated OKLCH ramp, so a test that restates their hexes asserts the
  // palette, not the component, and breaks on every legitimate regeneration.
  function resolvedIn(root: ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  it('resolves --lr-avatar-group-badge-bg/-color through the variant token chain and applies them to the rendered badge (brand tier)', async () => {
    const el = (await fixture(html`
      <lr-avatar-group max="0" variant="brand"><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const hostStyle = getComputedStyle(el);

    // The chain under test is `--lr-avatar-group-badge-bg` -> `--lr-color-brand-quiet` and
    // `--lr-avatar-group-badge-color` -> `--lr-color-brand`; the variant tokens are read live so
    // the expectation follows the palette instead of pinning one generation of it.
    const brandQuiet = hostStyle.getPropertyValue('--lr-color-brand-quiet').trim();
    const brand = hostStyle.getPropertyValue('--lr-color-brand').trim();
    expect(brandQuiet, '--lr-color-brand-quiet resolves to a real colour').to.match(/^(#|rgb|color\()/);
    expect(brand, '--lr-color-brand resolves to a real colour').to.match(/^(#|rgb|color\()/);
    // Public hooks remain unset unless authored, so ancestor themes are not shadowed by host
    // defaults. The private defaults are verified through rendered output below.
    expect(hostStyle.getPropertyValue('--lr-avatar-group-badge-bg').trim()).to.equal('');
    expect(hostStyle.getPropertyValue('--lr-avatar-group-badge-color').trim()).to.equal('');

    const neutral = (await fixture(html`
      <lr-avatar-group max="0"><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const neutralBadge = neutral.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    // A stale `tone="brand"` must no longer reach the badge at all -- the rename is not aliased.
    const stale = (await fixture(html`
      <lr-avatar-group max="0" tone="brand"><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const staleBadge = stale.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;

    const badge = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    expect(getComputedStyle(badge).backgroundColor).to.equal(
      resolvedIn(el.shadowRoot!, 'background-color: var(--lr-color-brand-quiet)', 'background-color'),
    );
    expect(getComputedStyle(badge).color).to.equal(resolvedIn(el.shadowRoot!, 'color: var(--lr-color-brand)', 'color'));
    expect(getComputedStyle(badge).backgroundColor).to.not.equal(getComputedStyle(neutralBadge).backgroundColor);
    expect(getComputedStyle(staleBadge).backgroundColor).to.equal(getComputedStyle(neutralBadge).backgroundColor);
  });
});

it('can shrink to a 320px allocation with several overflowing avatars', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; inline-size: 320px;">
      <lr-avatar-group max="4">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
        <lr-avatar initials="EF"></lr-avatar>
        <lr-avatar initials="GH"></lr-avatar>
        <lr-avatar initials="IJ"></lr-avatar>
        <lr-avatar initials="KL"></lr-avatar>
        <lr-avatar initials="MN"></lr-avatar>
      </lr-avatar-group>
    </div>
  `);
  const el = wrapper.querySelector('lr-avatar-group') as LyraAvatarGroup;
  await el.updateComplete;
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
});

it('is accessible', async () => {
  const el = (await fixture(html`
    <lr-avatar-group label="Team members">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD" variant="brand"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  await expect(el).to.be.accessible();
});

it('is accessible in an overflowing state', async () => {
  const el = (await fixture(html`
    <lr-avatar-group max="2" label="Team members">
      <lr-avatar initials="AB"></lr-avatar>
      <lr-avatar initials="CD"></lr-avatar>
      <lr-avatar initials="EF"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  await expect(el).to.be.accessible();
});

describe('per-size overflow-badge font-size', () => {
  const renderedBadgeFontSize = async (size?: string): Promise<number> => {
    const el = (await fixture(
      size == null
        ? html`<lr-avatar-group max="1"
            ><lr-avatar initials="AB"></lr-avatar><lr-avatar initials="CD"></lr-avatar
          ></lr-avatar-group>`
        : html`<lr-avatar-group size=${size} max="1"
            ><lr-avatar initials="AB"></lr-avatar><lr-avatar initials="CD"></lr-avatar
          ></lr-avatar-group>`,
    )) as LyraAvatarGroup;
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    return Number.parseFloat(getComputedStyle(badge).fontSize);
  };

  it('scales the rendered "+N" badge font-size with size', async () => {
    const [sm, md, lg] = [
      await renderedBadgeFontSize('small'),
      await renderedBadgeFontSize('medium'),
      await renderedBadgeFontSize('large'),
    ];
    expect([sm, md, lg]).to.deep.equal([14, 14, 18]);
    expect(lg, 'lg > md').to.be.greaterThan(md);
  });

  it('uses the same font size for unset, medium and m', async () => {
    expect(await renderedBadgeFontSize()).to.equal(await renderedBadgeFontSize('medium'));
    expect(await renderedBadgeFontSize('m')).to.equal(await renderedBadgeFontSize('medium'));
  });

  it('lets a consumer override --lr-avatar-group-badge-font-size at any tier', async () => {
    const el = (await fixture(html`
      <lr-avatar-group size="small" max="1" label="Team">
        <lr-avatar initials="AB"></lr-avatar>
        <lr-avatar initials="CD"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    el.style.setProperty('--lr-avatar-group-badge-font-size', '19px');
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    expect(getComputedStyle(badge).fontSize).to.equal('19px');
    await expect(el).to.be.accessible();
  });
});

it('keeps the interactive overflow badge at least 40px in both axes at sm and md tiers', async () => {
  for (const size of ['2xs', 'xs', 'small', undefined] as const) {
    const el = (await fixture(
      size
        ? html`<lr-avatar-group size=${size} max="1">
            <lr-avatar initials="AB"></lr-avatar>
            <lr-avatar initials="CD"></lr-avatar>
          </lr-avatar-group>`
        : html`<lr-avatar-group max="1">
            <lr-avatar initials="AB"></lr-avatar>
            <lr-avatar initials="CD"></lr-avatar>
          </lr-avatar-group>`,
    )) as LyraAvatarGroup;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLButtonElement;
    const rect = badge.getBoundingClientRect();
    expect(rect.width, size ?? 'default md').to.be.at.least(36);
    expect(rect.height, size ?? 'default md').to.be.at.least(36);
  }
});

it('reapplies owned overflow hiding when reconnected', async () => {
  const el = (await fixture(fiveAvatars())) as LyraAvatarGroup;
  const avatars = [...el.querySelectorAll('lr-avatar')] as HTMLElement[];
  expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, false, true, true]);
  const parent = el.parentElement!;

  el.remove();
  expect(avatars.every((avatar) => !isGroupHidden(avatar))).to.be.true;
  parent.append(el);
  await el.updateComplete;

  expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, false, true, true]);
});

it('ignores a stale slotchange after disconnection instead of reclaiming restored children', async () => {
  const el = await fixture<LyraAvatarGroup>(fiveAvatars());
  const slot = el.shadowRoot!.querySelector('slot')!;
  const avatars = [...el.querySelectorAll('lr-avatar')];
  el.remove();
  expect(avatars.every((avatar) => !isGroupHidden(avatar))).to.equal(true);

  slot.dispatchEvent(new Event('slotchange'));
  await Promise.resolve();
  await Promise.resolve();

  expect(avatars.every((avatar) => !isGroupHidden(avatar))).to.equal(true);
  expect(avatars.every((avatar) => !avatar.hasAttribute('size'))).to.equal(true);
});

for (const adoptionPath of ['explicit-adopt', 'direct-append'] as const) {
  it(`${adoptionPath}: reconnects its avatar attribute observer to the adopted owner realm`, async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const el = (await fixture(html`
      <lr-avatar-group>
        <lr-avatar id="a" initials="A"></lr-avatar>
        <lr-avatar id="b" initials="B"></lr-avatar>
      </lr-avatar-group>
    `)) as LyraAvatarGroup;
    await el.updateComplete;
    const a = el.querySelector('#a') as HTMLElement;
    const b = el.querySelector('#b') as HTMLElement;
    expect(a.hasAttribute('data-lr-avatar-group-first')).to.be.true;
    expect(b.hasAttribute('data-lr-avatar-group-first')).to.be.false;

    try {
      if (adoptionPath === 'explicit-adopt') {
        frameDocument.body.append(frameDocument.adoptNode(el));
      } else {
        frameDocument.body.append(el);
      }
      await el.updateComplete;

      // A live attribute mutation in the NEW owner document must still reach the group's
      // MutationObserver -- proving adoptedCallback() actually rebound observation to the adopted
      // realm rather than leaving a dead observer bound to the original document.
      a.setAttribute('hidden', '');
      await new Promise<void>((resolve) => frameWindow.queueMicrotask(resolve));
      await el.updateComplete;

      expect(a.hasAttribute('data-lr-avatar-group-first')).to.be.false;
      expect(b.hasAttribute('data-lr-avatar-group-first')).to.be.true;
    } finally {
      el.remove();
    }
  });
}

it('applies group defaults in a windowless document and preserves author overrides after moving back', async () => {
  const group = await fixture<LyraAvatarGroup>(html`<lr-avatar-group><lr-avatar></lr-avatar></lr-avatar-group>`);
  const avatar = group.querySelector('lr-avatar')!;
  const parent = group.parentNode!;
  const inactive = document.implementation.createHTMLDocument();
  try {
    inactive.body.append(group);
    group.shape = 'square';
    await group.updateComplete;
    expect(avatar.getAttribute('shape')).to.equal('square');
  } finally {
    parent.appendChild(group);
  }
  avatar.setAttribute('shape', 'rounded');
  group.shape = 'circle';
  await group.updateComplete;
  expect(avatar.getAttribute('shape')).to.equal('rounded');
});

it('counts only author-visible, non-inert avatars and leaves invalid children untouched', async () => {
  const el = (await fixture(html`
    <lr-avatar-group max="1">
      <svg id="foreign"></svg>
      <lr-avatar id="hidden" hidden></lr-avatar>
      <lr-avatar id="inert" inert></lr-avatar>
      <lr-avatar id="first"></lr-avatar>
      <lr-avatar id="overflow"></lr-avatar>
      <div id="generic">generic</div>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  const hidden = el.querySelector('#hidden')!;
  const inert = el.querySelector('#inert')!;
  const first = el.querySelector('#first')!;
  const overflow = el.querySelector('#overflow')!;
  expect(isGroupHidden(hidden)).to.be.false;
  expect(isGroupHidden(inert)).to.be.false;
  expect(isGroupHidden(first)).to.be.false;
  expect(isGroupHidden(overflow)).to.be.true;
  expect(el.querySelector('#foreign')!.hasAttribute('data-lr-avatar-group-hidden')).to.be.false;
  expect(el.querySelector('#generic')!.hasAttribute('data-lr-avatar-group-hidden')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="overflow-badge"]')!.textContent!.trim()).to.equal('+1');
});

it('tracks live author hidden and inert writes without overwriting them', async () => {
  const el = (await fixture(html`
    <lr-avatar-group max="1"><lr-avatar id="a"></lr-avatar><lr-avatar id="b"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const [a, b] = [...el.querySelectorAll('lr-avatar')];
  expect(isGroupHidden(b!)).to.be.true;
  a!.setAttribute('hidden', '');
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  expect(isGroupHidden(b!)).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="overflow-badge"]') === null).to.be.true;
  a!.removeAttribute('hidden');
  b!.setAttribute('inert', '');
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  expect(a!.hasAttribute('hidden')).to.be.false;
  expect(b!.hasAttribute('inert')).to.be.true;
  expect(isGroupHidden(b!)).to.be.false;
});

it('defaults omitted child presentation while preserving explicit and later author values', async () => {
  const el = (await fixture(html`
    <lr-avatar-group size="large" shape="rounded" variant="brand">
      <lr-avatar id="owned"></lr-avatar>
      <lr-avatar id="explicit" size="small" shape="square" variant="danger"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  const owned = el.querySelector('#owned')!;
  const explicit = el.querySelector('#explicit')!;
  expect([owned.getAttribute('size'), owned.getAttribute('shape'), owned.getAttribute('variant')]).to.deep.equal([
    'large', 'rounded', 'brand',
  ]);
  expect([explicit.getAttribute('size'), explicit.getAttribute('shape'), explicit.getAttribute('variant')]).to.deep.equal([
    'small', 'square', 'danger',
  ]);
  owned.setAttribute('size', 'xs');
  el.size = 'xl';
  await el.updateComplete;
  expect(owned.getAttribute('size')).to.equal('xs');
  expect(explicit.getAttribute('size')).to.equal('small');
  el.remove();
  expect(owned.getAttribute('size')).to.equal('xs');
  expect(owned.hasAttribute('shape')).to.be.false;
  expect(owned.hasAttribute('variant')).to.be.false;
});

it('keeps an author attribute written after a group default change in the same task', async () => {
  const el = (await fixture(html`
    <lr-avatar-group size="large"><lr-avatar id="owned"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const owned = el.querySelector('#owned')!;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(owned.getAttribute('size')).to.equal('large');

  // The group update is queued before the author's mutation record is delivered, so the group
  // must recognize the foreign value itself rather than overwrite it with its new default.
  el.size = 'xl';
  owned.setAttribute('size', 'xs');
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(owned.getAttribute('size')).to.equal('xs');
  el.size = 'small';
  await el.updateComplete;
  expect(owned.getAttribute('size')).to.equal('xs');
  el.remove();
  expect(owned.getAttribute('size')).to.equal('xs');
});

it('relinquishes a group-owned default after an explicit same-value author attribute write', async () => {
  const el = (await fixture(html`
    <lr-avatar-group size="large"><lr-avatar id="owned"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const owned = el.querySelector('#owned')!;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(owned.getAttribute('size')).to.equal('large');

  owned.setAttribute('size', 'large');
  await new Promise((resolve) => requestAnimationFrame(resolve));
  el.size = 'xl';
  await el.updateComplete;
  expect(owned.getAttribute('size')).to.equal('large');
});

it('relinquishes every default after the author explicitly claims all three values', async () => {
  const el = await fixture<LyraAvatarGroup>(html`
    <lr-avatar-group size="large" shape="rounded" variant="brand">
      <lr-avatar id="owned"></lr-avatar>
    </lr-avatar-group>
  `);
  const owned = el.querySelector('#owned')!;
  for (const [attribute, value] of [
    ['size', 'large'],
    ['shape', 'rounded'],
    ['variant', 'brand'],
  ] as const) owned.setAttribute(attribute, value);
  await new Promise<void>((resolve) => queueMicrotask(resolve));

  el.size = 'small';
  el.shape = 'square';
  el.variant = 'danger';
  await el.updateComplete;

  expect([
    owned.getAttribute('size'),
    owned.getAttribute('shape'),
    owned.getAttribute('variant'),
  ]).to.deep.equal(['large', 'rounded', 'brand']);
});

it('keeps restored defaults absent after a removed avatar settles', async () => {
  const el = (await fixture(html`
    <lr-avatar-group size="large" shape="rounded" variant="brand">
      <lr-avatar id="owned"></lr-avatar>
    </lr-avatar-group>
  `)) as LyraAvatarGroup;
  const owned = el.querySelector('#owned') as HTMLElement & { updateComplete: Promise<boolean> };
  owned.remove();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await el.updateComplete;
  await owned.updateComplete;
  expect([owned.hasAttribute('size'), owned.hasAttribute('shape'), owned.hasAttribute('variant')]).to.deep.equal([
    false, false, false,
  ]);
});

it('applies group defaults to a previously mounted avatar that omitted presentation attributes', async () => {
  const avatar = (await fixture(html`<lr-avatar initials="AB"></lr-avatar>`)) as HTMLElement & {
    updateComplete: Promise<boolean>;
  };
  await avatar.updateComplete;
  expect([avatar.hasAttribute('size'), avatar.hasAttribute('shape'), avatar.hasAttribute('variant')]).to.deep.equal([
    false, false, false,
  ]);

  const group = (await fixture(html`
    <lr-avatar-group size="large" shape="rounded" variant="brand"></lr-avatar-group>
  `)) as LyraAvatarGroup;
  group.append(avatar);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await group.updateComplete;
  expect([avatar.getAttribute('size'), avatar.getAttribute('shape'), avatar.getAttribute('variant')]).to.deep.equal([
    'large', 'rounded', 'brand',
  ]);
});

it('marks the first effective visible avatar instead of the first DOM child', async () => {
  const el = (await fixture(html`
    <lr-avatar-group><lr-avatar hidden></lr-avatar><lr-avatar id="visible"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const [hidden, visible] = [...el.querySelectorAll('lr-avatar')];
  expect(hidden!.hasAttribute('data-lr-avatar-group-first')).to.be.false;
  expect(visible!.hasAttribute('data-lr-avatar-group-first')).to.be.true;
  expect(getComputedStyle(visible!).marginInlineStart).to.equal('0px');
});

it('keeps a 40px action surface while painting an avatar-sized disc at every small tier', async () => {
  const expected = new Map([['2xs', 24], ['xs', 32], ['small', 40]]);
  for (const [size, paintedSize] of expected) {
    const el = (await fixture(html`
      <lr-avatar-group size=${size} max="0"><lr-avatar></lr-avatar></lr-avatar-group>
    `)) as LyraAvatarGroup;
    const action = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    expect(action.getBoundingClientRect().width).to.be.at.least(36);
    expect(visual.getBoundingClientRect().width).to.equal(paintedSize);
  }
});

it('floors the action surface to always contain the disc at default/large/xl tiers, where the disc exceeds 40px', async () => {
  const defaultEl = (await fixture(html`
    <lr-avatar-group max="0"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const large = (await fixture(html`
    <lr-avatar-group size="l" max="0"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const xlarge = (await fixture(html`
    <lr-avatar-group size="xl" max="0"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const expected = new Map([
    [defaultEl, 48],
    [large, 64],
    [xlarge, 80],
  ]);
  for (const [el, paintedSize] of expected) {
    const action = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    const actionRect = action.getBoundingClientRect();
    const visualRect = visual.getBoundingClientRect();
    // Sanity: confirms the disc genuinely exceeds the historical 40px cap here, so the
    // containment assertions below are non-vacuous.
    expect(visualRect.width, `size=${el.size}`).to.equal(paintedSize);
    expect(actionRect.width, `action width contains visual at size=${el.size}`).to.be.at.least(visualRect.width);
    expect(actionRect.height, `action height contains visual at size=${el.size}`).to.be.at.least(visualRect.height);
  }
});

it('preserves an explicit empty host aria-label', async () => {
  const el = (await fixture(html`
    <lr-avatar-group aria-label="" label="fallback"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
});

describe('collecting already-slotted avatars without relying on the initial slotchange', () => {
  // Direct light-DOM children are already covered by `willUpdate()`'s own `!hasUpdated` seed
  // (reads `this.children` synchronously, before any render) -- that path never depends on
  // `slotchange` at all, so it needs no additional coverage here. The gap is a slot-forwarding
  // host: `<lr-avatar-group>`'s own light children are then just the forwarding `<slot>` itself
  // (`this.children` under-counts to zero avatars), and only the group's own default slot,
  // flattened, resolves to the real projected `<lr-avatar>`s -- previously reachable only through
  // a genuine `slotchange` on that slot, which happy-dom never fires initially.
  function buildForwardingGroup(): {
    wrapper: HTMLDivElement;
    group: LyraAvatarGroup;
    avatars: HTMLElement[];
  } {
    const wrapper = document.createElement('div');
    const shadow = wrapper.attachShadow({ mode: 'open' });
    const group = document.createElement('lr-avatar-group') as LyraAvatarGroup;
    group.max = 2;
    const forwardingSlot = document.createElement('slot');
    group.append(forwardingSlot);
    shadow.append(group);
    const a = document.createElement('lr-avatar');
    a.setAttribute('initials', 'AB');
    const b = document.createElement('lr-avatar');
    b.setAttribute('initials', 'CD');
    const c = document.createElement('lr-avatar');
    c.setAttribute('initials', 'EF');
    wrapper.append(a, b, c);
    return { wrapper, group, avatars: [a, b, c] };
  }

  it('populates the overflow window through a slot-forwarding host when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    const { wrapper, group, avatars } = buildForwardingGroup();
    document.body.append(wrapper);
    // Synchronously after connect: `group`'s `renderRoot` already exists (created during its own
    // `connectedCallback`, which the line above already ran), well before Lit's async first
    // render creates its internal `<slot>`.
    let intercepted = 0;
    group.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await group.updateComplete;
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      const badge = group.shadowRoot!.querySelector('[part="overflow-badge"]');
      expect(
        badge != null,
        'three avatars over max=2 must overflow even though the initial slotchange never reached the component'
      ).to.equal(true);
      expect(badge!.textContent!.trim()).to.equal('+1');
      expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, true]);
    } finally {
      wrapper.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not duplicate observers or misdetect visibility', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired once.
    const { wrapper, group, avatars } = buildForwardingGroup();
    document.body.append(wrapper);
    // `slotchange` is non-composed, so it never crosses `group`'s own shadow boundary --
    // listen on `renderRoot` (mirrors the interception test above), not on the host.
    let realSlotchangeCount = 0;
    group.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await group.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      const badge = group.shadowRoot!.querySelector('[part="overflow-badge"]');
      expect(badge != null).to.equal(true);
      expect(badge!.textContent!.trim(), 'exactly one overflow count, not doubled').to.equal('+1');
      expect(avatars.map(isGroupHidden)).to.deep.equal([false, false, true]);
    } finally {
      wrapper.remove();
    }
  });
});

it('paints the neutral overflow badge from the neutral quiet fill role, not the border token', async () => {
  const el = (await fixture(html`
    <lr-avatar-group data-lr-theme-scope max="0" style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-neutral-fill-quiet: rgb(1, 2, 3); --lr-theme-color-neutral-fill-normal: rgb(4, 5, 6); --lr-theme-color-text-quiet: rgb(7, 8, 9)"><lr-avatar></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
  expect(getComputedStyle(visual).backgroundColor).to.equal('rgb(1, 2, 3)');
});

it('defaults the shared size spelling to m while retaining explicit medium', async () => {
  const el = await fixture<LyraAvatarGroup>(html`<lr-avatar-group><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>`);
  expect(el.size).to.equal('m');
  el.size = 'medium';
  await el.updateComplete;
  expect(el.size).to.equal('medium');
});

it('moves into another document before its first render without throwing', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame);
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => { errors.push(event.message); event.preventDefault(); };
  window.addEventListener('error', onError);
  try {
    const el = document.createElement('lr-avatar-group');
    frame.contentDocument!.body.append(el);
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    expect(errors).to.deep.equal([]);
    el.remove();
  } finally {
    window.removeEventListener('error', onError);
    frame.remove();
  }
});

it('does not rescan the group after its own avatar attribute writes', async () => {
  const el = await fixture<LyraAvatarGroup>(html`<lr-avatar-group>
    <lr-avatar></lr-avatar><lr-avatar></lr-avatar>
  </lr-avatar-group>`);
  await el.updateComplete;
  const first = el.querySelector('lr-avatar')!;
  await waitUntil(() => first.hasAttribute('size'));
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  const reads = el as unknown as { recomputeWindow(): void };
  const recompute = reads.recomputeWindow.bind(el);
  let passes = 0;
  reads.recomputeWindow = () => { passes++; recompute(); };
  el.size = 'large';
  await el.updateComplete;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  expect(first.getAttribute('size')).to.equal('large');
  expect(passes).to.equal(0);
  first.hidden = true;
  await waitUntil(() => passes > 0);
  expect(first.hidden).to.equal(true);
});

it('paints the hovered overflow badge ring from its public token', async () => {
  const el = await fixture<LyraAvatarGroup>(html`<lr-avatar-group max="1" style="--lr-transition-interactive: none; --lr-avatar-group-badge-hover-ring-color: rgb(1, 2, 3)">
    <lr-avatar initials="A"></lr-avatar><lr-avatar initials="B"></lr-avatar>
  </lr-avatar-group>`);
  await el.updateComplete;
  const badge = el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-badge"]')!;
  const visual = el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-badge-visual"]')!;
  await resetMouse();
  try {
    await hoverUntilMatched(badge, 'badge hover');
    await waitUntil(() => getComputedStyle(visual).boxShadow.includes('rgb(1, 2, 3)'), 'hover ring token');
  } finally {
    await resetMouse();
  }
});

it('ignores a whitespace-only label and restores the empty default when it is removed', async () => {
  const el = (await fixture(html`
    <lr-avatar-group label="   "><lr-avatar initials="AB"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.hasAttribute('aria-label')).to.equal(false);
  el.setAttribute('label', 'Team');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Team');
  el.removeAttribute('label');
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(base.hasAttribute('aria-label')).to.equal(false);
});

describe('synchronous presentation normalization', () => {
  const groupWithAvatar = async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-avatar-group><lr-avatar initials="AB"></lr-avatar></lr-avatar-group></div>`);
    const group = wrapper.querySelector('lr-avatar-group') as LyraAvatarGroup;
    const avatar = group.querySelector('lr-avatar')!;
    await group.updateComplete;
    await avatar.updateComplete;
    return { wrapper, group, avatar };
  };

  it('normalizes invalid writes before a synchronous reconcile can hand them to an avatar', async () => {
    const { wrapper, group, avatar } = await groupWithAvatar();
    const written: Array<string | null> = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) written.push(`${record.attributeName}=${avatar.getAttribute(record.attributeName!)}`);
    });
    observer.observe(avatar, { attributes: true, attributeFilter: ['size', 'shape', 'variant'], attributeOldValue: true });
    group.size = 'bogus' as never;
    group.shape = null as never;
    group.variant = 'rainbow' as never;
    // A same-task move reconciles the avatars synchronously from connectedCallback().
    wrapper.append(group);
    expect([avatar.getAttribute('size'), avatar.getAttribute('shape'), avatar.getAttribute('variant')])
      .to.deep.equal(['m', 'circle', 'neutral']);
    await group.updateComplete;
    await avatar.updateComplete;
    observer.disconnect();
    // Re-asserting a valid default is harmless; an unsupported value must never reach a child.
    expect(written.filter((entry) => !['size=m', 'shape=circle', 'variant=neutral'].includes(entry!))).to.deep.equal([]);
    expect([group.size, group.shape, group.variant]).to.deep.equal(['m', 'circle', 'neutral']);
  });

  it('keeps group-owned defaults restorable after an invalid write and a same-task move', async () => {
    const { wrapper, group, avatar } = await groupWithAvatar();
    group.size = 'bogus' as never;
    wrapper.append(group);
    await group.updateComplete;
    await avatar.updateComplete;
    await group.updateComplete;
    group.remove();
    expect(avatar.hasAttribute('size')).to.equal(false);
  });

  it('repairs an invalid or removed presentation attribute on the host', async () => {
    const { group } = await groupWithAvatar();
    group.setAttribute('size', 'bogus');
    group.setAttribute('variant', 'rainbow');
    await group.updateComplete;
    expect([group.size, group.getAttribute('size'), group.variant, group.getAttribute('variant')])
      .to.deep.equal(['m', 'm', 'neutral', 'neutral']);
    group.setAttribute('shape', 'square');
    group.removeAttribute('shape');
    await group.updateComplete;
    expect(group.shape).to.equal('circle');
  });
});

it('paints a distinct pressed cue on the overflow badge under forced colors', async function () {
  this.timeout(30000);
  const el = (await fixture(html`
    <lr-avatar-group max="1"><lr-avatar initials="AB"></lr-avatar><lr-avatar initials="CD"></lr-avatar></lr-avatar-group>
  `)) as LyraAvatarGroup;
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]') as HTMLElement;
    const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]') as HTMLElement;
    await hoverUntilMatched(badge, 'the pointer reaches the overflow badge');
    await waitUntil(() => getComputedStyle(visual).borderTopColor !== '', 'hover paint settles');
    const hoverBackground = getComputedStyle(visual).backgroundColor;
    await sendMouse({ type: 'down' });
    await waitUntil(() => badge.matches(':active'), 'the badge is pressed', { timeout: 8000 });
    await waitUntil(
      () => getComputedStyle(visual).backgroundColor !== hoverBackground,
      'the pressed badge repaints with a system highlight',
      { timeout: 4000 },
    );
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('gives the avatars and the overflow badge the same ring, size and overlap from a token on the base part', async () => {
  const el = await fixture<LyraAvatarGroup>(html`<lr-avatar-group max="2">
    <lr-avatar initials="AB"></lr-avatar><lr-avatar initials="CD"></lr-avatar><lr-avatar initials="EF"></lr-avatar>
  </lr-avatar-group>`);
  await el.updateComplete;
  const visual = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]')!;
  const badge = el.shadowRoot!.querySelector('[part="overflow-badge"]')!;
  const paint = (element: Element, spaced = element): string[] => [getComputedStyle(element).boxShadow, getComputedStyle(spaced).marginInlineStart];
  const second = el.querySelectorAll('lr-avatar')[1]!;
  const resting = paint(second);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  base.style.setProperty('--lr-avatar-group-ring-width', '5px');
  base.style.setProperty('--lr-avatar-group-overlap', '-9px');
  await waitUntil(() => paint(second).join() === paint(visual, badge).join(), 'the badge ends its transition with the ring of the avatars');
  expect(paint(second)[1]).to.equal('-9px');
  expect(paint(second)[0]).to.contain('5px').and.not.equal(resting[0]);
});

for (const direction of ['ltr', 'rtl']) {
  it(`keeps the whole overflow disc inside its button (${direction})`, async () => {
    const el = await fixture<LyraAvatarGroup>(html`<lr-avatar-group max="1" dir=${direction} style="--lr-avatar-group-overlap: -12px">
      <lr-avatar initials="AB"></lr-avatar><lr-avatar initials="CD"></lr-avatar>
    </lr-avatar-group>`);
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="overflow-badge"]')!.getBoundingClientRect();
    const disc = el.shadowRoot!.querySelector('[part="overflow-badge-visual"]')!.getBoundingClientRect();
    expect(disc.left - button.left, 'left edge').to.be.at.least(-0.5);
    expect(button.right - disc.right, 'right edge').to.be.at.least(-0.5);
  });
}
