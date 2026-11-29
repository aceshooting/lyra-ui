import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-radio-button.js';
import '../../lr-checkbox.js';
import '../../lr-radio.js';
import '../../lr-radio-group.js';
import '../../lr-checkbox-group.js';
import '../../lr-checkbox.js';
import type { LyraRadioButton } from './radio-button.class.js';
import type { LyraRadioGroup } from './radio-group.class.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';

it('keeps a single fixed graphic visible through both compact button authoring paths', async () => {
  for (const markup of [
    html`<lr-radio-button size="2xs" aria-label="Details"
      style="inline-size: 32px; --lr-form-control-padding-inline: 0; --lr-radio-button-gap: 0">
      <svg slot="prefix" width="18" height="18" aria-hidden="true"></svg>
    </lr-radio-button>`,
    html`<lr-radio appearance="button" size="2xs" aria-label="Details" dir="rtl"
      style="inline-size: 32px; --lr-form-control-padding-inline: 0; --lr-radio-button-gap: 0">
      <svg slot="suffix" width="18" height="18" aria-hidden="true"></svg>
    </lr-radio>`,
  ]) {
    const el = await fixture(markup);
    const graphic = el.querySelector('svg')!;
    const wrapper = graphic.assignedSlot!.parentElement!;
    expect(wrapper.getBoundingClientRect().width).to.be.closeTo(18, 0.5);
  }
});

it('themes the button-content gap for both button authoring paths', async () => {
  for (const markup of [
    html`<lr-radio-button style="--lr-radio-button-gap: 13px">Label</lr-radio-button>`,
    html`<lr-radio appearance="button" style="--lr-radio-button-gap: 13px">Label</lr-radio>`,
  ]) {
    const el = await fixture(markup);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(base).columnGap).to.equal('13px');
  }
});

it('projects canonical and Shoelace adornment aliases through shared parts', async () => {
  const el = await fixture(html`
    <lr-radio-button value="a">
      <span id="start" slot="start">Start</span>
      <span id="prefix" slot="prefix">Prefix</span>
      Alpha
      <span id="end" slot="end">End</span>
      <span id="suffix" slot="suffix">Suffix</span>
    </lr-radio-button>
  `);
  const root = el.shadowRoot!;
  const startWrappers = root.querySelectorAll<HTMLElement>('[part~="start"][part~="prefix"]');
  const endWrappers = root.querySelectorAll<HTMLElement>('[part~="end"][part~="suffix"]');

  expect(startWrappers.length).to.equal(1);
  expect(endWrappers.length).to.equal(1);

  const start = startWrappers[0]!;
  const end = endWrappers[0]!;
  const startSlot = start.querySelector<HTMLSlotElement>('slot[name="start"]')!;
  const prefixSlot = start.querySelector<HTMLSlotElement>('slot[name="prefix"]')!;
  const endSlot = end.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  const suffixSlot = end.querySelector<HTMLSlotElement>('slot[name="suffix"]')!;

  expect(startSlot.assignedElements().map((element) => element.id)).to.deep.equal(['start']);
  expect(prefixSlot.assignedElements().map((element) => element.id)).to.deep.equal(['prefix']);
  expect(endSlot.assignedElements().map((element) => element.id)).to.deep.equal(['end']);
  expect(suffixSlot.assignedElements().map((element) => element.id)).to.deep.equal(['suffix']);
  expect(getComputedStyle(start).maxInlineSize).to.equal('40%');
  expect(getComputedStyle(end).maxInlineSize).to.equal('40%');
});

it('collapses empty start, label, and end wrappers on both button authoring paths', async () => {
  for (const markup of [
    html`<lr-radio-button aria-label="Choice"></lr-radio-button>`,
    html`<lr-radio appearance="button" aria-label="Choice"></lr-radio>`,
  ]) {
    const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(markup);
    const root = el.shadowRoot!;
    const wrappers = (): HTMLElement[] => [
      root.querySelector<HTMLElement>('[part~="start"]')!,
      root.querySelector<HTMLElement>('[part="label"]')!,
      root.querySelector<HTMLElement>('[part~="end"]')!,
    ];

    expect(root.querySelectorAll('[part~="start"]').length, el.localName).to.equal(1);
    expect(root.querySelectorAll('[part="label"]').length, el.localName).to.equal(1);
    expect(root.querySelectorAll('[part~="end"]').length, el.localName).to.equal(1);
    expect(wrappers().map((wrapper) => getComputedStyle(wrapper).display)).to.deep.equal([
      'none',
      'none',
      'none',
    ]);

    const start = document.createElement('span');
    start.slot = 'prefix';
    start.textContent = 'Leading';
    const label = document.createTextNode('Label');
    const end = document.createElement('span');
    end.slot = 'suffix';
    end.textContent = 'Trailing';

    el.append(label);
    await waitUntil(() => wrappers().map((wrapper) => wrapper.hidden).join() === 'true,false,true');

    label.remove();
    el.append(start);
    await waitUntil(() => wrappers().map((wrapper) => wrapper.hidden).join() === 'false,true,true');

    start.remove();
    el.append(end);
    await waitUntil(() => wrappers().map((wrapper) => wrapper.hidden).join() === 'true,true,false');

    el.append(start, label);
    await waitUntil(() => wrappers().every((wrapper) => getComputedStyle(wrapper).display !== 'none'));

    start.remove();
    label.remove();
    end.remove();
    await waitUntil(() => wrappers().every((wrapper) => getComputedStyle(wrapper).display === 'none'));
  }
});

it('tracks in-place text mutations through a forwarded button adornment slot', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const text = wrapper.ownerDocument.createTextNode(' ');
  wrapper.append(text);

  const root = wrapper.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <lr-radio appearance="button" aria-label="Choice">
      <slot slot="prefix"></slot>
    </lr-radio>
  `;
  const el = root.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('lr-radio')!;
  await el.updateComplete;
  const start = el.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;

  await waitUntil(() => start.hidden);
  text.data = 'Forwarded prefix';
  await waitUntil(() => !start.hidden);
  text.data = ' ';
  await waitUntil(() => start.hidden);
});

it('preserves all button adornment slots when lr-radio leaves and re-enters button appearance', async () => {
  const el = await fixture<HTMLElement & {
    appearance: 'default' | 'button';
    updateComplete: Promise<unknown>;
  }>(html`
    <lr-radio appearance="button" value="a">
      <span id="start" slot="start">Start</span>
      <span id="prefix" slot="prefix">Prefix</span>
      Alpha
      <span id="end" slot="end">End</span>
      <span id="suffix" slot="suffix">Suffix</span>
    </lr-radio>
  `);
  const assignedIds = (): string[][] => [
    ...el.shadowRoot!.querySelectorAll<HTMLSlotElement>(
      'slot[name="start"], slot[name="prefix"], slot[name="end"], slot[name="suffix"]',
    ),
  ].map((slot) => slot.assignedElements().map((element) => element.id));

  expect(assignedIds()).to.deep.equal([['start'], ['prefix'], ['end'], ['suffix']]);

  el.appearance = 'default';
  await el.updateComplete;
  expect(el.querySelectorAll('[slot="start"], [slot="prefix"], [slot="end"], [slot="suffix"]').length)
    .to.equal(4);

  el.appearance = 'button';
  await el.updateComplete;
  expect(assignedIds()).to.deep.equal([['start'], ['prefix'], ['end'], ['suffix']]);
});

it('contains a standalone unbroken button label at 320px in LTR and RTL', async () => {
  const label = 'InternationalizedStandaloneRadioButtonLabelWithoutAnyNaturalBreakOpportunity';
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 320px">
        <lr-radio-button value="choice">${label}</lr-radio-button>
      </div>
    `);
    const radio = wrapper.querySelector('lr-radio-button')!;
    expect(wrapper.scrollWidth, `dir=${direction} wrapper`).to.be.at.most(wrapper.clientWidth);
    expect(radio.getBoundingClientRect().width, `dir=${direction} host`).to.be.at.most(
      wrapper.getBoundingClientRect().width,
    );
  }
});

it('renders button chrome with the radio role and encodes checked state in the part name', async () => {
  const el = await fixture(html`<lr-radio-button value="a" checked>Alpha</lr-radio-button>`);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute('role')).to.equal('radio');
  expect(base.getAttribute('aria-checked')).to.equal('true');
  // `::part(base)[aria-checked]` never matches, so state has to live in the part name itself.
  expect(base.getAttribute('part')!.split(/\s+/)).to.include('checked');
  expect(base.getAttribute('part')!.split(/\s+/)).to.include.members(['button', 'button--checked']);
  await expect(el).to.be.accessible();
});

it('renders aria-checked="false" rather than omitting it when unchecked', async () => {
  const el = await fixture(html`<lr-radio-button value="a">Alpha</lr-radio-button>`);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute('aria-checked')).to.equal('false');
  expect(base.getAttribute('part')!.split(/\s+/)).to.not.include('checked');
});

it('preserves an explicitly empty host aria-label on the internal radio owner', async () => {
  const el = await fixture(html`<lr-radio-button aria-label="">Visible label</lr-radio-button>`);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.hasAttribute('aria-label')).to.equal(true);
  expect(base.getAttribute('aria-label')).to.equal('');
});

it('participates in a radio group alongside a plain radio', async () => {
  const group = await fixture<LyraRadioGroup>(html`
    <lr-radio-group name="plan" label="Plan" orientation="horizontal">
      <lr-radio-button value="free">Free</lr-radio-button>
      <lr-radio-button value="pro">Pro</lr-radio-button>
      <lr-radio value="team">Team</lr-radio>
    </lr-radio-group>
  `);
  await group.updateComplete;
  const pro = group.querySelector<LyraRadioButton>('lr-radio-button[value="pro"]');
  if (!pro) throw new Error('The Pro radio button was not rendered.');
  const listener = oneEvent(group, 'lr-change');
  pro.click();
  const event = await listener;
  expect(event.detail.value).to.equal('pro');
  expect(pro.checked).to.equal(true);
  // Selecting one clears the rest, including the plain `<lr-radio>` sharing the group.
  const others = [...group.querySelectorAll('lr-radio-button, lr-radio')]
    .filter((radio) => radio !== pro) as (Element & { checked: boolean })[];
  expect(others.every((radio) => radio.checked === false)).to.equal(true);
});

it('submits its value through the ancestor form', async () => {
  const form = await fixture(html`
    <form>
      <lr-radio-group name="plan" label="Plan">
        <lr-radio-button value="free">Free</lr-radio-button>
        <lr-radio-button value="pro" checked>Pro</lr-radio-button>
      </lr-radio-group>
    </form>
  `) as HTMLFormElement;
  await (form.querySelector('lr-radio-group') as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  expect(new FormData(form).get('plan')).to.equal('pro');
});

it('selects on Space from the keyboard', async () => {
  const el = await fixture(html`<lr-radio-button value="a">Alpha</lr-radio-button>`) as HTMLElement & { checked: boolean };
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const changed = oneEvent(el, 'change');
  base.focus();
  base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true, cancelable: true }));
  await changed;
  expect(el.checked).to.equal(true);
});

it('moves selection with the arrow keys inside a group', async () => {
  const group = await fixture<LyraRadioGroup>(html`
    <lr-radio-group name="plan" label="Plan" orientation="horizontal">
      <lr-radio-button value="free" checked>Free</lr-radio-button>
      <lr-radio-button value="pro">Pro</lr-radio-button>
    </lr-radio-group>
  `);
  await group.updateComplete;
  const free = group.querySelector('lr-radio-button[value="free"]') as HTMLElement;
  const pro = group.querySelector('lr-radio-button[value="pro"]') as HTMLElement & { checked: boolean };
  const changed = oneEvent(group, 'lr-change');
  free.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  await changed;
  expect(pro.checked).to.equal(true);
});

it('ignores Space while disabled', async () => {
  const el = await fixture<LyraRadioButton>(
    html`<lr-radio-button value="a" disabled>Alpha</lr-radio-button>`,
  );
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true, cancelable: true }));
  await el.updateComplete;
  expect(el.checked).to.equal(false);
});

it('is not a keyboard stop while disabled', async () => {
  const el = await fixture(html`<lr-radio-button value="a" disabled>Alpha</lr-radio-button>`);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute('tabindex')).to.equal('-1');
  expect(base.getAttribute('part')!.split(/\s+/)).to.include('disabled');
});

describe('size and pill', () => {
  async function baseOf(markup: unknown): Promise<HTMLElement> {
    const el = (await fixture(markup as never)) as HTMLElement & { updateComplete: Promise<unknown> };
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  }

  it('grows the rendered button from size="s" to size="l"', async () => {
    const small = (await baseOf(html`<lr-radio-button size="s" value="a">Alpha</lr-radio-button>`)).getBoundingClientRect();
    const large = (await baseOf(html`<lr-radio-button size="l" value="a">Alpha</lr-radio-button>`)).getBoundingClientRect();
    expect(large.height).to.be.greaterThan(small.height);
    expect(large.width).to.be.greaterThan(small.width);
  });

  it('accepts the Web Awesome size spellings', async () => {
    const s = (await baseOf(html`<lr-radio-button size="s" value="a">Alpha</lr-radio-button>`)).getBoundingClientRect();
    const small = (await baseOf(html`<lr-radio-button size="small" value="a">Alpha</lr-radio-button>`)).getBoundingClientRect();
    expect(small.height).to.be.closeTo(s.height, 0.5);
  });

  it('keeps every tier at or above the WCAG 2.5.8 24px target floor in both axes', async () => {
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl'] as const) {
      const base = await baseOf(html`<lr-radio-button size=${size} value="a"></lr-radio-button>`);
      const rect = base.getBoundingClientRect();
      expect(rect.width, `${size} width`).to.be.at.least(24);
      expect(rect.height, `${size} height`).to.be.at.least(24);
    }
  });

  it('rounds the outer corners into a pill when pill is set', async () => {
    const plain = await baseOf(html`<lr-radio-button value="a">Alpha</lr-radio-button>`);
    const pill = await baseOf(html`<lr-radio-button pill value="a">Alpha</lr-radio-button>`);
    const plainRadius = Number.parseFloat(getComputedStyle(plain).borderStartStartRadius);
    const pillRadius = Number.parseFloat(getComputedStyle(pill).borderStartStartRadius);
    expect(pillRadius).to.be.greaterThan(plainRadius);
    expect(pillRadius).to.be.at.least(pill.getBoundingClientRect().height / 2);
  });

  it('is accessible as a pill at a non-default tier', async () => {
    const el = await fixture(html`<lr-radio-button pill size="l" value="a">Alpha</lr-radio-button>`);
    await expect(el).to.be.accessible();
  });
});

describe('lr-radio-button hover and press feedback', () => {
  // Both pairs shipped with an :active rule byte-identical to their :hover one, which is a pressed
  // state only on paper. Rendered results, because identical rules read identically in the source.
  // --lr-transition-fast is zeroed on each fixture: the base transitions its background, so reading
  // getComputedStyle one frame after the pointer arrives would otherwise catch the INTERPOLATED
  // colour -- still the resting one at t=0 -- and report "hover does nothing" for a working hover.
  for (const [label, markup] of [
    ['unchecked', html`<lr-radio-button data-lr-theme-scope value="a" style="--lr-transition-fast: 0s">Alpha</lr-radio-button>`],
    ['checked', html`<lr-radio-button data-lr-theme-scope value="a" checked style="--lr-transition-fast: 0s">Alpha</lr-radio-button>`],
  ] as const) {
    it(`presses a ${label} segment to a background different from its hover`, async () => {
      const el = await fixture(markup);
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      const resting = getComputedStyle(base).backgroundColor;
      try {
        await hoverUntilMatched(base, `${label} segment never received the pointer hover state`);
        await waitUntil(() => getComputedStyle(base).backgroundColor !== resting, `${label} hover vs resting`);
        const hovered = getComputedStyle(base).backgroundColor;
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(base).backgroundColor !== hovered, `${label} pressed vs hovered`);
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    });
  }

  it('keeps group-disabled plain and button radios visually inert at rest, hover, and press', async () => {
    const group = await fixture(html`
      <lr-radio-group disabled orientation="horizontal">
        <lr-radio data-lr-theme-scope value="plain" style="--lr-transition-fast: 0s">Plain</lr-radio>
        <lr-radio-button data-lr-theme-scope value="button" style="--lr-transition-fast: 0s">Button</lr-radio-button>
        <lr-radio data-lr-theme-scope appearance="button" value="appearance" style="--lr-transition-fast: 0s">
          Appearance
        </lr-radio>
      </lr-radio-group>
    `);
    const radios = [...group.querySelectorAll('lr-radio, lr-radio-button')];
    await Promise.all(radios.map((radio) => (radio as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));

    for (const radio of radios) {
      const base = radio.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const painted = radio.localName === 'lr-radio' && !(radio as HTMLElement).hasAttribute('appearance')
        ? radio.shadowRoot!.querySelector<HTMLElement>('[part~="circle"]')!
        : base;
      const restingBackground = getComputedStyle(painted).backgroundColor;
      const restingBorder = getComputedStyle(painted).borderTopColor;
      expect(base.getAttribute('part')!.split(/\s+/), `${radio.localName} effective part state`).to.include('disabled');
      expect(getComputedStyle(base).cursor, `${radio.localName} cursor`).to.equal('not-allowed');
      expect(getComputedStyle(base).opacity, `${radio.localName} opacity`).to.equal('0.5');
      try {
        // Landing the hover rather than dispatching one move to a rect read beforehand:
        // sendMouse resolves when the synthesized command completes, not when the browser has
        // processed the resulting pointer event, and a late layout settle can move the target out
        // from under the dispatched position -- either way the inertness assertion below would
        // pass with the pointer never on this radio.
        await hoverUntilMatched(
          base,
          `${radio.localName} (${radio.getAttribute('value')}) never received the pointer hover state`,
        );
        // A hover that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(painted).backgroundColor, `${radio.localName} hover background`).to.equal(restingBackground);
        expect(getComputedStyle(painted).borderTopColor, `${radio.localName} hover border`).to.equal(restingBorder);
        await sendMouse({ type: 'down' });
        // A press that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(painted).backgroundColor, `${radio.localName} active background`).to.equal(restingBackground);
        expect(getComputedStyle(painted).borderTopColor, `${radio.localName} active border`).to.equal(restingBorder);
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });

  // A disabled segment renders through a plain <span role="radio"> that can never match
  // :disabled, so the hover/active tint rules need an explicit :host(:not(:disabled)) guard --
  // without it a disabled segment still visibly tints under the pointer even though it can't
  // be activated, contradicting its own not-allowed cursor and opacity.
  for (const [label, markup] of [
    ['unchecked', html`<lr-radio-button data-lr-theme-scope value="a" disabled style="--lr-transition-fast: 0s">Alpha</lr-radio-button>`],
    ['checked', html`<lr-radio-button data-lr-theme-scope value="a" checked disabled style="--lr-transition-fast: 0s">Alpha</lr-radio-button>`],
  ] as const) {
    it(`does not tint a disabled ${label} segment on hover or press`, async () => {
      const el = await fixture(markup);
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      const resting = getComputedStyle(base).backgroundColor;
      try {
        // Land the hover instead of dispatching a single move: a move whose native pointer event
        // the browser has not processed yet is indistinguishable from a segment that correctly
        // refused to tint, so the assertion below would pass vacuously.
        await hoverUntilMatched(base, `disabled ${label} segment never received the pointer hover state`);
        // A hover that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(base).backgroundColor, `disabled ${label} hover vs resting`).to.equal(
          resting,
        );
        await sendMouse({ type: 'down' });
        // A press that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(base).backgroundColor, `disabled ${label} press vs resting`).to.equal(
          resting,
        );
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    });
  }

  it('themes unchecked and checked pointer-state longhands independently', async () => {
    const unchecked = await fixture(html`
      <lr-radio-button data-lr-theme-scope
        style="
          --lr-transition-fast: 0s;
          --lr-radio-button-hover-bg: rgb(1, 2, 3);
          --lr-radio-button-hover-border-color: rgb(4, 5, 6);
          --lr-radio-button-active-bg: rgb(7, 8, 9);
          --lr-radio-button-active-border-color: rgb(10, 11, 12);
        "
      >Unchecked</lr-radio-button>
    `);
    const uncheckedBase = unchecked.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(uncheckedBase, 'uncheckedBase never received the pointer hover state');
      await waitUntil(
        () => getComputedStyle(uncheckedBase).backgroundColor === 'rgb(1, 2, 3)',
        'uncheckedBase background color never reached rgb(1, 2, 3)',
      );
      expect(getComputedStyle(uncheckedBase).borderTopColor).to.equal('rgb(4, 5, 6)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(uncheckedBase).backgroundColor === 'rgb(7, 8, 9)', 'uncheckedBase background color never reached rgb(7, 8, 9)');
      expect(getComputedStyle(uncheckedBase).borderTopColor).to.equal('rgb(10, 11, 12)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }

    const checked = await fixture(html`
      <lr-radio-button data-lr-theme-scope
        checked
        style="
          --lr-transition-fast: 0s;
          --lr-radio-button-checked-bg: rgb(13, 14, 15);
          --lr-radio-button-checked-border-color: rgb(16, 17, 18);
          --lr-radio-button-checked-color: rgb(19, 20, 21);
          --lr-radio-button-checked-hover-bg: rgb(22, 23, 24);
          --lr-radio-button-checked-active-bg: rgb(25, 26, 27);
        "
      >Checked</lr-radio-button>
    `);
    const checkedBase = checked.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(checkedBase).backgroundColor).to.equal('rgb(13, 14, 15)');
    expect(getComputedStyle(checkedBase).borderTopColor).to.equal('rgb(16, 17, 18)');
    expect(getComputedStyle(checkedBase).color).to.equal('rgb(19, 20, 21)');
    try {
      await hoverUntilMatched(checkedBase, 'checkedBase never received the pointer hover state');
      await waitUntil(
        () => getComputedStyle(checkedBase).backgroundColor === 'rgb(22, 23, 24)',
        'checkedBase background color never reached rgb(22, 23, 24)',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(checkedBase).backgroundColor === 'rgb(25, 26, 27)', 'checkedBase background color never reached rgb(25, 26, 27)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

describe('lr-radio-button contiguous run geometry', () => {
  const settle = async (group: Element): Promise<void> => {
    await (group as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await Promise.all(
      [...group.querySelectorAll('lr-radio, lr-radio-button')].map(
        (radio) => (radio as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete,
      ),
    );
  };
  const base = (radio: Element): HTMLElement => radio.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const radii = (radio: Element): number[] => {
    const style = getComputedStyle(base(radio));
    return [
      style.borderStartStartRadius,
      style.borderStartEndRadius,
      style.borderEndStartRadius,
      style.borderEndEndRadius,
    ].map(Number.parseFloat);
  };

  it('keeps separated, mixed, vertical, and wrapped buttons fully rounded', async () => {
    for (const markup of [
      html`<lr-radio-group orientation="horizontal">
        <lr-radio-button>A</lr-radio-button><lr-radio-button>B</lr-radio-button>
      </lr-radio-group>`,
      html`<lr-radio-group orientation="horizontal" style="--lr-radio-group-option-gap: 0">
        <lr-radio-button>A</lr-radio-button><lr-radio>Plain</lr-radio><lr-radio-button>B</lr-radio-button>
      </lr-radio-group>`,
      html`<lr-radio-group style="--lr-radio-group-option-gap: 0">
        <lr-radio-button>A</lr-radio-button><lr-radio-button>B</lr-radio-button>
      </lr-radio-group>`,
      html`<lr-radio-group orientation="horizontal" style="--lr-radio-group-option-gap: 0; inline-size: 4rem">
        <lr-radio-button>Alpha</lr-radio-button><lr-radio-button>Beta</lr-radio-button>
      </lr-radio-group>`,
    ]) {
      const group = await fixture(markup);
      await settle(group);
      for (const radio of group.querySelectorAll('lr-radio-button')) {
        expect(radii(radio).every((radius) => radius > 0), group.outerHTML).to.equal(true);
        expect(Number.parseFloat(getComputedStyle(base(radio)).marginInlineStart) || 0).to.equal(0);
      }
    }
  });

  it('collapses only an actually adjacent horizontal run and reconciles live order in LTR and RTL', async () => {
    for (const direction of ['ltr', 'rtl'] as const) {
      const group = await fixture(html`
        <lr-radio-group dir=${direction} orientation="horizontal" style="--lr-radio-group-option-gap: 0">
          <lr-radio-button id="a">A</lr-radio-button>
          <lr-radio-button id="b">B</lr-radio-button>
          <lr-radio-button id="c">C</lr-radio-button>
        </lr-radio-group>
      `);
      await settle(group);
      const [a, b, c] = [...group.querySelectorAll('lr-radio-button')];
      const aRadii = radii(a!);
      expect(aRadii[0]).to.be.greaterThan(0);
      expect(aRadii[1]).to.equal(0);
      expect(aRadii[2]).to.be.greaterThan(0);
      expect(aRadii[3]).to.equal(0);
      expect(radii(b!)).to.deep.equal([0, 0, 0, 0]);
      const cRadii = radii(c!);
      expect(cRadii[0]).to.equal(0);
      expect(cRadii[1]).to.be.greaterThan(0);
      expect(cRadii[2]).to.equal(0);
      expect(cRadii[3]).to.be.greaterThan(0);
      expect(Number.parseFloat(getComputedStyle(base(b!)).marginInlineStart)).to.be.below(0);

      b!.remove();
      group.append(b!);
      await settle(group);
      expect(radii(c!)).to.deep.equal([0, 0, 0, 0]);
      expect(radii(b!)[1]).to.be.greaterThan(0);
      c!.remove();
      await settle(group);
      expect(radii(a!)[0]).to.be.greaterThan(0);
      expect(radii(a!)[1]).to.equal(0);
      expect(radii(b!)[0]).to.equal(0);
      expect(radii(b!)[1]).to.be.greaterThan(0);
    }
  });
});

it('paints the resting checkbox box, radio circle and radio button from public tokens', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div
    style="--lr-checkbox-bg: rgb(1, 2, 3); --lr-checkbox-border-color: rgb(4, 5, 6); --lr-radio-bg: rgb(7, 8, 9); --lr-radio-border-color: rgb(10, 11, 12); --lr-radio-button-bg: rgb(13, 14, 15); --lr-radio-button-border-color: rgb(16, 17, 18)"
  >
    <lr-checkbox>Box</lr-checkbox>
    <lr-radio value="a">Circle</lr-radio>
    <lr-radio-button value="b">Button</lr-radio-button>
  </div>`);
  const paint = (tag: string, part: string) => {
    const host = wrapper.querySelector(tag)!;
    const cs = getComputedStyle(host.shadowRoot!.querySelector(`[part~="${part}"]`)!);
    return `${cs.backgroundColor} ${cs.borderTopColor}`;
  };
  expect(paint('lr-checkbox', 'box')).to.equal('rgb(1, 2, 3) rgb(4, 5, 6)');
  expect(paint('lr-radio', 'circle')).to.equal('rgb(7, 8, 9) rgb(10, 11, 12)');
  expect(paint('lr-radio-button', 'button')).to.equal('rgb(13, 14, 15) rgb(16, 17, 18)');
});

describe('lr-radio-group and lr-checkbox-group spacing parity', () => {
  it('uses the same label-to-options and option-to-option gaps as the checkbox group', async () => {
    const wrap = await fixture(html`<div>
      <lr-radio-group label="R"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group>
      <lr-checkbox-group label="C"><lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>
    </div>`);
    const radio = wrap.querySelector('lr-radio-group') as HTMLElement & { updateComplete: Promise<unknown> };
    const check = wrap.querySelector('lr-checkbox-group') as HTMLElement & { updateComplete: Promise<unknown> };
    await Promise.all([radio.updateComplete, check.updateComplete]);
    const gaps = (el: HTMLElement, part: string) => [
      getComputedStyle(el.shadowRoot!.querySelector('[part="form-control"]')!).rowGap,
      getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).rowGap,
    ];
    expect(gaps(radio, 'radios')).to.deep.equal(gaps(check, 'options'));
  });
});
