import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html, oneEvent, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-icon-button.js';
import '../../lr-flag.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { TEST_FLAG_SRC } from '../../../../test/icon-button-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-icon-button', 'type');

it('inherits its public radius from an ancestor theme wrapper', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-radius: 17px">
      <lr-icon-button name="close" label="Close"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const button = el.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('17px');
});

it('forwards host aria-pressed and aria-current reactively to the internal control', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="star" aria-label="Favorite" aria-pressed="true" aria-current="page"></lr-icon-button>`
  );
  const control = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
  expect(control().getAttribute('aria-pressed')).to.equal('true');
  expect(control().getAttribute('aria-current')).to.equal('page');

  el.setAttribute('aria-pressed', 'false');
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('false');

  el.removeAttribute('aria-pressed');
  el.removeAttribute('aria-current');
  await el.updateComplete;
  expect(control().hasAttribute('aria-pressed')).to.equal(false);
  expect(control().hasAttribute('aria-current')).to.equal(false);
});

it('forwards its accessible label and click event', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Dismiss');
  const event = oneEvent(el, 'click');
  el.shadowRoot!.querySelector('button')!.click();
  expect((await event).bubbles).to.be.true;
});

it('relays exactly one native focus/blur pair, and never lr-focus/lr-blur', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button></div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  wrapper.addEventListener('focus', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('blur', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  wrapper.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  el.focus();
  el.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it('keeps the visual glyph independent from the icon button hit target', async () => {
  const el = await fixture(html`<lr-icon-button icon="search" aria-label="Search"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon')!;
  const button = el.shadowRoot!.querySelector('button')!;

  // --lr-icon-button-size is a tappable-target *floor*, not a fixed size: a small glyph pads
  // out to it on both axes.
  expect(button.getBoundingClientRect().width).to.equal(36);
  expect(button.getBoundingClientRect().height).to.equal(36);
  expect(getComputedStyle(icon).inlineSize).to.equal('20px');
});

it('grows the rendered hit target to the platform touch-target floor under a coarse pointer', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="search" aria-label="Search"></lr-icon-button>`,
  );
  const button = el.shadowRoot!.querySelector('button')!;
  const restore = forceCoarsePointer(el);
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(button.getBoundingClientRect().width).to.equal(44);
    expect(button.getBoundingClientRect().height).to.equal(44);
  } finally {
    restore();
  }
});

it('grows a dense row deliberately shrunk below the floor back up under a coarse pointer', async () => {
  // The documented dense-row opt-out (icon-button.class.ts's own doc block, and
  // copy-button/message-actions's size-ladder gotchas): an ancestor lowers
  // --lr-theme-icon-button-size below the ordinary 2.5rem/40px floor for a fine-pointer layout.
  // The coarse-pointer safety net must still win once the pointer is a finger.
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-icon-button-size: 1.5rem">
      <lr-icon-button icon="search" aria-label="Search"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector('lr-icon-button') as LyraIconButton;
  const button = el.shadowRoot!.querySelector('button')!;
  expect(button.getBoundingClientRect().width, 'shrunk on a fine pointer').to.equal(24);
  const restore = forceCoarsePointer(el);
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(button.getBoundingClientRect().width, 'grown back under a coarse pointer').to.equal(44);
    expect(button.getBoundingClientRect().height, 'grown back under a coarse pointer').to.equal(44);
  } finally {
    restore();
  }
});

it('renders exactly one resolved lr-icon and no stray slot wrapper for a named glyph', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const icons = el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>('lr-icon');
  expect(icons.length).to.equal(1);
  const icon = icons[0];
  if (!icon) throw new Error('The resolved icon was not rendered.');
  expect(icon.getAttribute('name')).to.equal('close');
  await icon.updateComplete;
  expect(icon.shadowRoot!.querySelector('path')!.getAttribute('d')).to.equal('m6 6 12 12M18 6 6 18');
  // The glyph is not wrapped around the default slot, so slotted content is a sibling of it.
  // (Assertions stay on counts/strings -- a failed DOM-element `equal` hangs the whole file.)
  expect(icon.querySelectorAll('slot').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('slot').length).to.equal(1);
});

it('exposes --lr-icon-button-radius, defaulting to the shared token default', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  );
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderRadius).to.equal('8px');
});

it('defaults --lr-icon-button-padding-inline to 0, keeping an icon-only button at its hit-area floor', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const cs = getComputedStyle(button);
  expect(cs.paddingInlineStart).to.equal('0px');
  expect(cs.paddingInlineEnd).to.equal('0px');
  expect(cs.minInlineSize).to.equal('36px');
  const box = button.getBoundingClientRect();
  expect(box.width).to.equal(36);
  expect(box.height).to.equal(36);
});

it('pads a text label through --lr-icon-button-padding-inline, logically and without dropping the floor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-icon-button aria-label="Currency"><span>€ EUR</span></lr-icon-button>
      <lr-icon-button aria-label="Currency" style="--lr-icon-button-padding-inline: 12px"><span>€ EUR</span></lr-icon-button>
      <lr-icon-button icon="close" aria-label="Dismiss" style="--lr-icon-button-padding-inline: 2px"></lr-icon-button>
    </div>
  `);
  const [plain, padded, icon] = [...wrapper.querySelectorAll<LyraIconButton>('lr-icon-button')];
  const control = (host: LyraIconButton) => host.shadowRoot!.querySelector('button')!;
  const paddedStyle = getComputedStyle(control(padded!));
  expect(paddedStyle.paddingInlineStart).to.equal('12px');
  expect(paddedStyle.paddingInlineEnd).to.equal('12px');
  expect(paddedStyle.paddingBlockStart, 'block padding is untouched').to.equal('0px');
  expect(paddedStyle.minInlineSize, 'the hit-area rule still applies').to.equal('36px');
  expect(control(padded!).getBoundingClientRect().width - control(plain!).getBoundingClientRect().width).to.be.closeTo(24, 0.5);
  expect(control(icon!).getBoundingClientRect().width, 'small padding stays inside the floor').to.equal(36);

  padded!.setAttribute('dir', 'rtl');
  padded!.style.setProperty('--lr-icon-button-padding-inline', '4px');
  const rtl = getComputedStyle(control(padded!));
  expect(rtl.paddingLeft).to.equal('4px');
  expect(rtl.paddingRight).to.equal('4px');
});

it('inherits --lr-icon-button-padding-inline from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-padding-inline: 6px"><lr-icon-button aria-label="Unit"><span>km</span></lr-icon-button></div>
  `);
  const button = wrapper.querySelector('lr-icon-button')!.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).paddingInlineStart).to.equal('6px');
});

it('retunes the corner radius via --lr-icon-button-radius with no element-selector override', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  (el as HTMLElement).style.setProperty('--lr-icon-button-radius', '3px');
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderRadius).to.equal('3px');
});

it('keeps the public radius inheritable and consumes a private host fallback', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-icon-button-radius: 17px">
      <lr-icon-button data-lr-theme-scope label="Close" style="--_lr-icon-button-radius-default: 11px; --lr-radius: 13px"></lr-icon-button>
    </div>
  `);
  const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('17px');
  wrapper.style.removeProperty('--lr-icon-button-radius');
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('11px');
  el.style.removeProperty('--_lr-icon-button-radius-default');
  expect(getComputedStyle(button).borderTopLeftRadius).to.equal('13px');
});

it('names the button from aria-label, then label, then the localized fallback', async () => {
  const both = await fixture(
    html`<lr-icon-button icon="close" aria-label="Dismiss" label="Close"></lr-icon-button>`,
  );
  expect(both.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Dismiss');

  const labelOnly = await fixture(html`<lr-icon-button icon="close" label="Close"></lr-icon-button>`);
  expect(labelOnly.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Close');

  const bare = await fixture(html`<lr-icon-button icon="close"></lr-icon-button>`);
  expect(bare.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Button');

  const slottedOnly = await fixture(html`
    <lr-icon-button label="Français"><lr-flag src=${TEST_FLAG_SRC} label="Français"></lr-flag></lr-icon-button>
  `);
  expect(slottedOnly.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Français');
});

it('localizes the fallback accessible name via .strings', async () => {
  const el = await fixture(html`<lr-icon-button icon="close"></lr-icon-button>`);
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Button');
  (el as unknown as { strings: Record<string, string> }).strings = { iconButtonLabel: 'Bouton' };
  await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-label')).to.equal('Bouton');
});

it('forwards host click() to the internal native button, not just a bare host-level click event', async () => {
  // HTMLElement.click() already dispatches a bubbling click event on the host with no override at
  // all -- that alone doesn't prove the internal <button part="button"> was actually activated, so
  // this asserts the internal button's own click handler ran instead of the host's generic default.
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  );
  let internalClicks = 0;
  el.shadowRoot!.querySelector('button')!.addEventListener('click', () => internalClicks++);
  el.click();
  expect(internalClicks).to.equal(1);
});

it('reflects disabled synchronously on assignment, with no await', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  expect(el.hasAttribute('disabled')).to.be.false;
  // No `await`: the `disabled` setter must synchronously reflect the host attribute before any
  // same-tick native form API (e.g. a `<fieldset>` toggle) runs -- mirrors `<lr-button>`'s
  // identical test.
  (el as unknown as { disabled: boolean }).disabled = true;
  expect(el.hasAttribute('disabled'), 'the host attribute must be set synchronously').to.be.true;
  (el as unknown as { disabled: boolean }).disabled = false;
  expect(el.hasAttribute('disabled')).to.be.false;
});

it('never forwards host click() while disabled (native disabled button semantics)', async () => {
  const el = await fixture<LyraIconButton>(
    html`<lr-icon-button icon="close" aria-label="Dismiss" disabled></lr-icon-button>`,
  );
  let calls = 0;
  el.addEventListener('click', () => calls++);
  el.click();
  expect(calls).to.equal(0);
});

it('paints both native button and anchor modes as disabled', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-icon-button icon="close" label="Dismiss" disabled></lr-icon-button>
      <lr-icon-button icon="close" label="Open" href="https://example.com" disabled></lr-icon-button>
    </div>
  `);
  const [buttonHost, anchorHost] = [...wrapper.querySelectorAll('lr-icon-button')] as LyraIconButton[];
  if (!buttonHost || !anchorHost) throw new Error('Both icon-button render modes were not rendered.');
  const expectedOpacity = getComputedStyle(buttonHost).getPropertyValue('--lr-opacity-disabled').trim();
  const buttonStyle = getComputedStyle(buttonHost.shadowRoot!.querySelector('button')!);
  const anchorStyle = getComputedStyle(anchorHost.shadowRoot!.querySelector('a')!);

  expect(buttonStyle.opacity).to.equal(expectedOpacity);
  expect(buttonStyle.cursor).to.equal('not-allowed');
  expect(anchorStyle.opacity).to.equal(expectedOpacity);
  expect(anchorStyle.cursor).to.equal('not-allowed');
});

it('is a pure icon action/link rather than a partial form submitter', async () => {
  const form = (await fixture(html`
    <form><lr-icon-button icon="close" aria-label="Dismiss" type="submit"></lr-icon-button></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-icon-button') as LyraIconButton;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits++;
  });

  expect(Array.from(form.elements)).to.not.include(el);
  expect((el as unknown as { type?: unknown }).type).to.be.undefined;
  el.click();
  expect(submits).to.equal(0);
});

for (const [name, style] of [
  ['canonical --lr-icon-button-bg', '--lr-icon-button-bg: rgb(1, 2, 3);'],
  ['deprecated --lr-icon-button-background', '--lr-icon-button-background: rgb(1, 2, 3);'],
  ['canonical over deprecated', '--lr-icon-button-bg: rgb(1, 2, 3); --lr-icon-button-background: rgb(9, 9, 9);'],
] as const) {
  it(`checks ${name} and --lr-icon-button-color on the native button`, async () => {
    const el = await fixture(html`
      <lr-icon-button
        icon="close"
        aria-label="Dismiss"
        style=${`${style} --lr-icon-button-color: rgb(7, 8, 9);`}
      ></lr-icon-button>
    `);
    const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
    expect(cs.backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('deprecated'));
    expect(cs.color).to.equal('rgb(7, 8, 9)');
  });
}

it('is accessible', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  await expect(el).to.be.accessible();
});

it('is accessible while disabled', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss" disabled></lr-icon-button>`);
  await expect(el).to.be.accessible();
});

it('is accessible with slotted content instead of a named glyph', async () => {
  const el = await fixture(html`
    <lr-icon-button aria-label="Français"><lr-flag src=${TEST_FLAG_SRC} label=""></lr-flag></lr-icon-button>
  `);
  expect(el.querySelector('lr-flag')!.shadowRoot!.querySelectorAll('img').length).to.equal(1);
  await expect(el).to.be.accessible();
});

it('blur() releases the native button it focused', async () => {
  const el = (await fixture(
    html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`,
  )) as LyraIconButton;
  await el.updateComplete;
  el.focus();
  expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('button'))).to.equal(true);
  el.blur();
  expect((el.shadowRoot!.activeElement) === null).to.equal(true);
});

it('forwards host aria-keyshortcuts through button/link changes and removal', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-keyshortcuts="Control+B" label="Toggle">Toggle</lr-icon-button>`);
  const control = () => el.shadowRoot!.querySelector('button, a')!;
  expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = '/settings'; await el.updateComplete;
  expect(control().localName).to.equal('a'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.href = ''; await el.updateComplete;
  expect(control().localName).to.equal('button'); expect(control().getAttribute('aria-keyshortcuts')).to.equal('Control+B');
  el.removeAttribute('aria-keyshortcuts'); await el.updateComplete;
  expect(control().hasAttribute('aria-keyshortcuts')).to.equal(false);
});

it('lets slotted content that carries a name name the button, falling back only when it carries none', async () => {
  const named = await fixture<LyraIconButton>(html`<lr-icon-button><span>Close dialog</span></lr-icon-button>`);
  expect(named.control!.hasAttribute('aria-label')).to.equal(false);
  const labelled = await fixture<LyraIconButton>(
    html`<lr-icon-button><svg role="img" aria-label="Close" viewBox="0 0 1 1"></svg></lr-icon-button>`,
  );
  expect(labelled.control!.hasAttribute('aria-label')).to.equal(false);
  for (const content of [
    html`<svg aria-hidden="true" viewBox="0 0 1 1"></svg>`,
    html`<span hidden>Close</span>`,
  ]) {
    const unnamed = await fixture<LyraIconButton>(html`<lr-icon-button>${content}</lr-icon-button>`);
    expect(unnamed.control!.getAttribute('aria-label')).to.equal('Button');
  }
  const late = await fixture<LyraIconButton>(html`<lr-icon-button></lr-icon-button>`);
  expect(late.control!.getAttribute('aria-label')).to.equal('Button');
  const text = document.createElement('span');
  text.textContent = 'Later name';
  late.append(text);
  await waitUntil(() => !late.control!.hasAttribute('aria-label'), 'slotted text never named the button');
});

it('ignores unrendered style text and reads text a slotted shadow host renders when naming from content', async () => {
  if (!customElements.get('icon-button-name-chip')) {
    customElements.define('icon-button-name-chip', class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<span><slot></slot></span><span aria-hidden="true"><slot name="hidden"></slot></span>';
      }
    });
  }
  const styled = await fixture<LyraIconButton>(html`<lr-icon-button><svg viewBox="0 0 24 24"><style>.a { fill: currentColor; }</style><path class="a" d="M4 4h16v16H4z"></path></svg></lr-icon-button>`);
  expect(styled.control!.getAttribute('aria-label')).to.equal('Button');
  const chip = await fixture<LyraIconButton>(html`<lr-icon-button><icon-button-name-chip>New</icon-button-name-chip></lr-icon-button>`);
  expect(chip.control!.hasAttribute('aria-label')).to.equal(false);
  const hiddenChip = await fixture<LyraIconButton>(html`<lr-icon-button><icon-button-name-chip><span slot="hidden">New</span></icon-button-name-chip></lr-icon-button>`);
  expect(hiddenChip.control!.getAttribute('aria-label')).to.equal('Button');
});

it('keeps an explicitly empty host aria-label rather than replacing it with the fallback', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button aria-label="" label="Close"><span>Close dialog</span></lr-icon-button>`);
  expect(el.control!.getAttribute('aria-label')).to.equal('');
});

it('renders the pressed property on the internal button, over a host aria-pressed attribute', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button icon="star" aria-label="Favorite" aria-pressed="false"></lr-icon-button>`);
  const control = () => el.shadowRoot!.querySelector('button')!;
  expect(el.pressed).to.equal(null);
  expect(control().getAttribute('aria-pressed')).to.equal('false');
  el.pressed = true;
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('true');
  expect(el.getAttribute('aria-pressed')).to.equal('false');
  el.pressed = 'mixed';
  await el.updateComplete;
  expect(control().getAttribute('aria-pressed')).to.equal('mixed');
  el.pressed = null;
  el.removeAttribute('aria-pressed');
  await el.updateComplete;
  expect(control().hasAttribute('aria-pressed')).to.equal(false);
});

it('renders an exact square at --lr-icon-button-size when the glyph fits, with no part rule', async () => {
  const el = await fixture<LyraIconButton>(html`
    <lr-icon-button label="Details" style="--lr-icon-button-size: 2rem"><span style="display:block;inline-size:12px;block-size:12px"></span></lr-icon-button>
  `);
  const rect = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.getBoundingClientRect();
  expect([rect.width, rect.height]).to.deep.equal([32, 32]);
});

it('keeps the exact square when a wrapped inline glyph sits under a tall inherited line-height at 200% root size', async () => {
  const root = document.documentElement;
  const previous = root.style.fontSize;
  root.style.fontSize = '200%';
  try {
    const wrapper = await fixture<HTMLElement>(html`<div style="line-height: 1.6">
      <lr-icon-button label="Details" style="--lr-icon-button-size: 44px"><span><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2 2h8v8H2z"></path></svg></span></lr-icon-button>
    </div>`);
    const el = wrapper.querySelector('lr-icon-button')!;
    const rect = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.getBoundingClientRect();
    expect([rect.width, rect.height]).to.deep.equal([44, 44]);
  } finally {
    root.style.fontSize = previous;
  }
});

it('forwards flip and rotate to the nested lr-icon and leaves both unset by default', async () => {
  const plain = await fixture<LyraIconButton>(html`<lr-icon-button name="chevron-right" label="Next"></lr-icon-button>`);
  const plainIcon = plain.shadowRoot!.querySelector('lr-icon')!;
  expect([plainIcon.hasAttribute('flip'), plainIcon.hasAttribute('rotate')]).to.deep.equal([false, false]);
  const el = await fixture<LyraIconButton>(html`<lr-icon-button name="chevron-right" label="Next" flip="rtl" rotate="90"></lr-icon-button>`);
  const icon = el.shadowRoot!.querySelector('lr-icon') as HTMLElement & { flip?: string; rotate: number; updateComplete: Promise<unknown> };
  expect([icon.flip, icon.rotate]).to.deep.equal(['rtl', 90]);
  el.flip = 'x';
  el.rotate = 0;
  await el.updateComplete;
  await icon.updateComplete;
  expect([icon.flip, icon.rotate, icon.hasAttribute('rotate')]).to.deep.equal(['x', 0, false]);
});

it('mirrors a flip="rtl" chevron only under a right-to-left direction', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-icon-button name="chevron-right" label="Next" flip="rtl"></lr-icon-button>
    <div dir="rtl"><lr-icon-button name="chevron-right" label="Next" flip="rtl"></lr-icon-button></div>
  </div>`);
  const [ltr, rtl] = [...wrapper.querySelectorAll<LyraIconButton>('lr-icon-button')];
  const scale = async (button: LyraIconButton) => {
    const icon = button.shadowRoot!.querySelector('lr-icon') as HTMLElement & { updateComplete: Promise<unknown> };
    await icon.updateComplete;
    return new DOMMatrix(getComputedStyle(icon).transform === 'none' ? undefined : getComputedStyle(icon).transform).a;
  };
  expect(await scale(ltr!)).to.equal(1);
  expect(await scale(rtl!)).to.equal(-1);
});

describe('flip and rotate on slotted icon content', () => {
  const glyph = html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>`;
  const wrapperOf = (button: LyraIconButton) => button.shadowRoot!.querySelector<HTMLElement>('.custom')!;
  const matrix = (node: Element) => {
    const transform = getComputedStyle(node).transform;
    const m = new DOMMatrix(transform === 'none' ? undefined : transform);
    return [m.a, m.b, m.c, m.d].map((value) => Math.round(value) + 0);
  };

  it('mirrors a slotted svg for flip="rtl" only under a right-to-left direction, following live changes', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-icon-button label="Next" flip="rtl">${glyph}</lr-icon-button>
      <div dir="rtl"><lr-icon-button label="Next" flip="rtl">${glyph}</lr-icon-button></div>
    </div>`);
    const [ltr, rtl] = [...root.querySelectorAll<LyraIconButton>('lr-icon-button')];
    expect(matrix(wrapperOf(ltr!))).to.deep.equal([1, 0, 0, 1]);
    expect(matrix(wrapperOf(rtl!))).to.deep.equal([-1, 0, 0, 1]);
    // The slotted node itself carries no transform: the wrapping element mirrors it.
    expect(getComputedStyle(rtl!.querySelector('svg')!).transform).to.equal('none');
    root.setAttribute('dir', 'rtl');
    expect(matrix(wrapperOf(ltr!))).to.deep.equal([-1, 0, 0, 1]);
  });

  it('applies physical flips and rotation to a slotted lr-icon and to bare geometry', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl">
      <lr-icon-button label="Up" flip="x" rotate="90"><lr-icon name="chevron-right"></lr-icon></lr-icon-button>
      <lr-icon-button label="Down" flip="y"><path d="M9 6l6 6-6 6"></path></lr-icon-button>
    </div>`);
    const [slottedIcon, bare] = [...root.querySelectorAll<LyraIconButton>('lr-icon-button')];
    // rotate(90deg) then scale(-1, 1).
    expect(matrix(wrapperOf(slottedIcon!))).to.deep.equal([0, -1, -1, 0]);
    expect(matrix(slottedIcon!.querySelector('lr-icon')!)).to.deep.equal([1, 0, 0, 1]);
    await waitUntil(() => bare!.shadowRoot!.querySelector('[part="fallback"] path') !== null);
    const fallback = bare!.shadowRoot!.querySelector('[part="fallback"]')!;
    expect(fallback.parentNode === wrapperOf(bare!)).to.equal(true);
    expect(matrix(wrapperOf(bare!))).to.deep.equal([1, 0, 0, -1]);
    slottedIcon!.flip = undefined;
    slottedIcon!.rotate = 0;
    await slottedIcon!.updateComplete;
    expect([getComputedStyle(wrapperOf(slottedIcon!)).display, getComputedStyle(wrapperOf(slottedIcon!)).transform])
      .to.deep.equal(['contents', 'none']);
  });

  it('transforms a name-based glyph exactly once', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl">
      <lr-icon-button name="chevron-right" label="Next" flip="rtl" rotate="180"></lr-icon-button>
    </div>`);
    const button = root.querySelector<LyraIconButton>('lr-icon-button')!;
    const icon = button.shadowRoot!.querySelector('lr-icon') as HTMLElement & { updateComplete: Promise<unknown> };
    await icon.updateComplete;
    expect(icon.closest('.custom') === null).to.equal(true);
    // rotate(180deg) then scale(-1, 1), applied by lr-icon alone.
    expect(matrix(icon)).to.deep.equal([1, 0, 0, -1]);
    let ancestor: Node | null = icon.parentNode;
    while (ancestor && ancestor !== button.shadowRoot) {
      expect(getComputedStyle(ancestor as Element).transform).to.equal('none');
      ancestor = ancestor.parentNode;
    }
  });

  it('leaves slotted content untransformed and box-less when flip and rotate are unset', async () => {
    const root = await fixture<HTMLElement>(html`<div dir="rtl"><lr-icon-button label="Next">${glyph}</lr-icon-button></div>`);
    const button = root.querySelector<LyraIconButton>('lr-icon-button')!;
    const wrapper = wrapperOf(button);
    expect([wrapper.hasAttribute('data-flip'), wrapper.hasAttribute('data-rotate')]).to.deep.equal([false, false]);
    expect([getComputedStyle(wrapper).display, getComputedStyle(wrapper).transform]).to.deep.equal(['contents', 'none']);
    expect(getComputedStyle(button.querySelector('svg')!).transform).to.equal('none');
  });

  it('inherits a composing parent --_lr-icon-button-radius-default and skips disconnected initial slot collection', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="--_lr-icon-button-radius-default: 12px">
      <lr-icon-button label="Close" icon="close"></lr-icon-button>
    </div>`);
    const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
    await el.updateComplete;
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(getComputedStyle(control).borderTopLeftRadius).to.equal('12px');

    const transient = document.createElement('lr-icon-button') as LyraIconButton;
    transient.label = 'Transient';
    transient.innerHTML = '<path d="M0 0h24v24"></path>';
    const seam = transient as unknown as { onSlotChangeFromSlot(slot: HTMLSlotElement): void };
    const original = seam.onSlotChangeFromSlot;
    let callsAfterDisconnect = 0;
    let disconnected = false;
    seam.onSlotChangeFromSlot = function (slot: HTMLSlotElement) {
      if (disconnected) callsAfterDisconnect += 1;
      return original.call(this, slot);
    };
    document.body.append(transient);
    await transient.updateComplete;
    disconnected = true;
    transient.remove();
    await Promise.resolve();
    expect(callsAfterDisconnect).to.equal(0);
  });
});

for (const href of [undefined, '#target']) {
  it(`relays no focus from a rendered ${href ? 'link' : 'button'} disabled in the same task`, async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Close" .href=${href}></lr-icon-button>`);
    await el.updateComplete;
    let focuses = 0;
    el.addEventListener('focus', () => focuses++);
    await focusByKeyboard(el.control!);
    expect(focuses, 'enabled').to.equal(1);
    el.control!.blur();
    el.disabled = true;
    el.control!.focus();
    expect(el.shadowRoot!.activeElement === el.control, 'the control is still focusable').to.equal(true);
    expect(focuses).to.equal(1);
  });
}

describe('slotted content naming stays bounded and clobber-proof', () => {
  const name = (el: LyraIconButton) => el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label');

  it('survives 20,000 nested groups without a stack overflow and still falls back to the localized name', async function () {
    // Building 20,000 levels takes about 1.5 s in WebKit alone; leave room for a loaded runner.
    this.timeout(20_000);
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => { errors.push(event.error); event.preventDefault(); };
    window.addEventListener('error', onError);
    try {
      // Unrendered, so the browser lays none of it out: only the name walk visits every level.
      const outer = document.createElement('span');
      outer.style.display = 'none';
      let parent: Element = outer;
      for (let level = 0; level < 20_000; level++) {
        const child = document.createElement('span');
        parent.append(child);
        parent = child;
      }
      parent.textContent = 'Deep name';
      const el = await fixture<LyraIconButton>(html`<lr-icon-button></lr-icon-button>`);
      el.append(outer);
      await waitUntil(() => el.shadowRoot!.querySelector('[part~="base"]') !== null);
      await aTimeout(0);
      await el.updateComplete;
      expect(errors.map(String)).to.deep.equal([]);
      // Text past the walk's depth bound never counts, so the control keeps a real name.
      expect(name(el)).to.equal('Button');
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it('reads a slotted form whose controls shadow DOM properties without throwing', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button><form>
      <input name="getAttribute"><input name="localName"><input name="childNodes"><input name="hasAttribute">
      <input name="shadowRoot"><input name="nodeType"><input name="firstChild"><span>Save</span></form></lr-icon-button>`);
    await el.updateComplete;
    // The form's visible text names the control, so no generic fallback is added.
    expect(name(el)).to.equal(null);
  });

  it('reads past a slot element outside the HTML namespace to a later label', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button><svg><slot></slot></svg><span>Save</span></lr-icon-button>`);
    await el.updateComplete;
    expect(name(el)).to.equal(null);
  });
});

it('repaints bare SVG geometry that is replaced by other geometry', async () => {
  const el = await fixture<LyraIconButton>(html`<lr-icon-button label="Shape"></lr-icon-button>`);
  const shapes = () => [...el.shadowRoot!.querySelectorAll('[part="fallback"] > *')].map((node) => node.localName).join();
  for (const name of ['path', 'circle']) {
    el.replaceChildren(document.createElement(name));
    await waitUntil(() => shapes() === name, `${name} never painted`);
  }
});

it('names itself from slotted text only when that text is exposed', async () => {
  for (const [content, named] of [
    [html`<span inert>Text</span>`, false],
    [html`<span style="display: none">Text</span>`, false],
    [html`<span style="visibility: hidden">Text</span>`, false],
    [html`<span style="visibility: hidden"><b style="visibility: visible">Text</b></span>`, true],
    [html`<span style="display: none"><i aria-label="Text"></i></span>`, false],
  ] as const) {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button><i aria-hidden="true">x</i>${content}</lr-icon-button>`);
    await aTimeout(0);
    await el.updateComplete;
    expect(el.control!.hasAttribute('aria-label')).to.equal(!named);
  }
  // Content hidden together with the button names it once both show.
  const hidden = await fixture<HTMLElement>(html`<div style="visibility: hidden"><lr-icon-button><span>Text</span></lr-icon-button></div>`);
  await aTimeout(0);
  expect(hidden.querySelector<LyraIconButton>('lr-icon-button')!.control!.hasAttribute('aria-label')).to.equal(false);
});
