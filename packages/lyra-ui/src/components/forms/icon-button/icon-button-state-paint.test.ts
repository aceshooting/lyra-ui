import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-icon-button.js';
import '../../lr-flag.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-icon-button', 'type');

it('honours --lr-icon-button-border on the native button', async () => {
  const el = await fixture(html`
    <lr-icon-button
      icon="close"
      aria-label="Dismiss"
      style="--lr-icon-button-border: 2px solid rgb(10, 20, 30);"
    ></lr-icon-button>
  `);
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  expect(cs.borderTopWidth).to.equal('2px');
  expect(cs.borderTopStyle).to.equal('solid');
  expect(cs.borderTopColor).to.equal('rgb(10, 20, 30)');
});

// :hover and :active DO have scriptable state here -- the runner drives a real pointer through
// test/wtr-mouse.ts -- so these assert what the button actually paints. They used to match the
// stylesheet text instead, which is precisely why the hover fallback could resolve to
// var(--lr-color-surface), i.e. the page background, and read as "no hover at all" on a default
// page for two majors with a green test.
/** The page surface, painted onto a throwaway node inside the button's own shadow root so it comes
 *  back as a normalised colour string comparable to a computed background-color. Never hardcode the
 *  hex: the palette is generated. */
function surfaceColor(el: Element): string {
  const probe = document.createElement('div');
  probe.style.background = 'var(--lr-color-surface)';
  el.shadowRoot!.appendChild(probe);
  const painted = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return painted;
}

/** Polls until `read()` returns something other than `from`, then returns it. `sendMouse` resolves
 *  when the synthesized command completes, which is NOT when the browser has processed the
 *  resulting pointer event -- and the button eases its background over --lr-transition-fast on top
 *  of that, so a synchronous read can catch either the resting colour or an intermediate blend.
 *  WebKit reported both the hovered and the pressed background as fully transparent here. */
async function settledBackground(button: HTMLElement, from: string, message: string): Promise<string> {
  let current = from;
  await waitUntil(() => {
    const next = getComputedStyle(button).backgroundColor;
    if (next === from) return false;
    const stable = next === current;
    current = next;
    return stable;
  }, message);
  return current;
}

it('declares a non-zero transition on the button paint so hover/press ease rather than snap', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const computed = getComputedStyle(button);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
  expect(computed.transitionProperty).to.include('border-color');
  expect(computed.transitionProperty).to.include('color');
});

it('leaves the resting button background transparent (unset-regression)', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  expect(getComputedStyle(button).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
});

it('hovers to a background that is visibly not the page surface it sits on', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const surface = surfaceColor(el);
  const resting = getComputedStyle(button).backgroundColor;
  try {
    await hoverUntilMatched(button, 'the icon button is hovered');
    const hovered = await settledBackground(button, resting, 'the hover background settles');
    expect(hovered, 'hover vs page surface').to.not.equal(surface);
    expect(hovered, 'hover vs resting').to.not.equal(resting);
  } finally {
    await resetMouse();
  }
});

it('presses to a background stronger than -- and different from -- its hover', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const button = el.shadowRoot!.querySelector('button')!;
  const resting = getComputedStyle(button).backgroundColor;
  try {
    await hoverUntilMatched(button, 'the icon button is hovered before the press');
    const hovered = await settledBackground(button, resting, 'the hover background settles');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'), 'the physical pointer activates the button');
    const pressed = await settledBackground(button, hovered, 'the pressed background settles');
    expect(pressed, 'pressed vs hovered').to.not.equal(hovered);
    expect(pressed, 'pressed vs page surface').to.not.equal(surfaceColor(el));
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

for (const [name, backgrounds] of [
  ['canonical', '--lr-icon-button-hover-bg: rgb(1, 2, 3); --lr-icon-button-active-bg: rgb(10, 11, 12);'],
  [
    'deprecated',
    '--lr-icon-button-background-hover: rgb(1, 2, 3); --lr-icon-button-background-active: rgb(10, 11, 12);',
  ],
  [
    'canonical over deprecated',
    '--lr-icon-button-hover-bg: rgb(1, 2, 3); --lr-icon-button-active-bg: rgb(10, 11, 12); --lr-icon-button-background-hover: rgb(9, 9, 9); --lr-icon-button-background-active: rgb(8, 8, 8);',
  ],
] as const) {
  it(`honours the ${name} hover and press override tokens on the rendered button`, async () => {
    const el = await fixture(html`
      <lr-icon-button data-lr-theme-scope
        icon="close"
        aria-label="Dismiss"
        style=${`--lr-transition-fast: 0s; ${backgrounds} --lr-icon-button-hover-color: rgb(4, 5, 6); --lr-icon-button-hover-border: 2px solid rgb(7, 8, 9); --lr-icon-button-active-color: rgb(13, 14, 15); --lr-icon-button-active-border: 2px solid rgb(16, 17, 18);`}
      ></lr-icon-button>
    `);
    const button = el.shadowRoot!.querySelector('button')!;
    try {
      await hoverUntilMatched(button, 'icon button never received the pointer hover state');
      await waitUntil(
        () => (getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)') === !name.startsWith('deprecated'),
        'hover background override never rendered',
      );
      const hovered = getComputedStyle(button);
      expect(hovered.backgroundColor === 'rgb(1, 2, 3)').to.equal(!name.startsWith('deprecated'));
      expect(hovered.color).to.equal('rgb(4, 5, 6)');
      expect(hovered.borderTopColor).to.equal('rgb(7, 8, 9)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => button.matches(':active'), 'icon button is pressed');
      await waitUntil(
        () => (getComputedStyle(button).backgroundColor === 'rgb(10, 11, 12)') === !name.startsWith('deprecated'),
        'press background override never rendered',
      );
      const pressed = getComputedStyle(button);
      expect(pressed.backgroundColor === 'rgb(10, 11, 12)').to.equal(!name.startsWith('deprecated'));
      expect(pressed.color).to.equal('rgb(13, 14, 15)');
      expect(pressed.borderTopColor).to.equal('rgb(16, 17, 18)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
}

it('falls the press tokens through to the hover ones when only those are set', async () => {
  const el = await fixture(html`
    <lr-icon-button data-lr-theme-scope
      icon="close"
      aria-label="Dismiss"
      style="--lr-transition-fast: 0s; --lr-icon-button-hover-color: rgb(4, 5, 6); --lr-icon-button-hover-border: 2px solid rgb(7, 8, 9);"
    ></lr-icon-button>
  `);
  const button = el.shadowRoot!.querySelector('button')!;
  try {
    await hoverUntilMatched(button, 'icon button never received the pointer hover state');
    await sendMouse({ type: 'down' });
    // Wait for :active itself, not just for the colour. The press is asserted to FALL BACK to the
    // hover overrides, so every value polled below is already rendered by the hover state -- a
    // colour-only poll passes the instant the pointer lands and never proves the press was
    // processed at all, let alone that it kept those values.
    await waitUntil(() => button.matches(':active'), 'the physical pointer activates the icon button');
    await waitUntil(
      () => getComputedStyle(button).color === 'rgb(4, 5, 6)',
      'press colour fallback to the hover override never rendered',
    );
    const pressed = getComputedStyle(button);
    expect(pressed.color).to.equal('rgb(4, 5, 6)');
    expect(pressed.borderTopColor).to.equal('rgb(7, 8, 9)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('renders unset background/color exactly as before (unset-regression)', async () => {
  const el = await fixture(html`<lr-icon-button icon="close" aria-label="Dismiss"></lr-icon-button>`);
  const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!);
  // With every new tint token unset, the button keeps today's transparent background and no
  // rendered border -- the additive guarantee 6.2.0 rests on.
  expect(cs.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(cs.borderStyle).to.equal('none');
});
