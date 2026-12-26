import { fixture, expect, html } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-typing-indicator.js';
import type { LyraTypingIndicator } from '../../lr-typing-indicator.js';

it('defaults to the dots shape, m size, an empty localized-label override, and label-placement none', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  expect(el.shape).to.equal('dots');
  expect(el.size).to.equal('m');
  expect(el.label).to.equal('');
  expect(el.labelPlacement).to.equal('none');
});

it('reflects label-placement onto the host attribute', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator label-placement="after"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.labelPlacement).to.equal('after');
  expect(el.getAttribute('label-placement')).to.equal('after');

  el.labelPlacement = 'none';
  await el.updateComplete;
  expect(el.getAttribute('label-placement')).to.equal('none');
});

it('reflects shape and size onto the host attributes', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator shape="pulse" size="s"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.getAttribute('shape')).to.equal('pulse');
  expect(el.getAttribute('size')).to.equal('s');

  el.shape = 'cursor';
  el.size = 'm';
  await el.updateComplete;
  expect(el.getAttribute('shape')).to.equal('cursor');
  expect(el.getAttribute('size')).to.equal('m');
});

describe('shared size ladder', () => {
  const dotDiameter = async (size?: string): Promise<number> => {
    const el = (await fixture(
      size == null
        ? html`<lr-typing-indicator></lr-typing-indicator>`
        : html`<lr-typing-indicator size=${size}></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    await el.updateComplete;
    const dot = el.shadowRoot!.querySelector('[part="dot"]') as HTMLElement;
    return Number.parseFloat(getComputedStyle(dot).inlineSize);
  };

  it('renders three tiers across the ladder, with the unset default on the middle one', async () => {
    const compact = await dotDiameter('s');
    const middle = await dotDiameter('m');
    const roomy = await dotDiameter('l');
    expect(compact, 's < m').to.be.lessThan(middle);
    expect(roomy, 'l > m').to.be.greaterThan(middle);
    expect(await dotDiameter(), 'the unset default is the middle tier').to.equal(middle);
  });

  it('matches a rule for every step of the ladder, in both spellings', async () => {
    // A step the type accepts and no selector matches would silently render at the default tier.
    const compact = await dotDiameter('s');
    const roomy = await dotDiameter('l');
    for (const size of ['2xs', 'xs', 's', 'small'] as const) {
      expect(await dotDiameter(size), `${size} is the compact tier`).to.equal(compact);
    }
    for (const size of ['l', 'large', 'xl'] as const) {
      expect(await dotDiameter(size), `${size} is the roomy tier`).to.equal(roomy);
    }
    expect(await dotDiameter('medium'), 'medium is the default tier').to.equal(await dotDiameter('m'));
  });

  it('no longer answers to the retired sm/md spellings', async () => {
    // `sm`/`md` were this component's own private scale; they are not part of LyraSize, and the
    // rename is not aliased, so they fall through to the default tier rather than half-working.
    const middle = await dotDiameter('m');
    expect(await dotDiameter('sm'), 'sm is inert').to.equal(middle);
    expect(await dotDiameter('md'), 'md is inert').to.equal(middle);
  });
});

it('exposes role="status" and aria-label derived from label on the host', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  expect(el.getAttribute('role')).to.equal('status');
  expect(el.getAttribute('aria-label')).to.equal('Thinking…');

  el.label = 'Generating response…';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Generating response…');
});

it('preserves an explicit host aria-label instead of clobbering it with the label-derived default on first render', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator aria-label="Generating response"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.getAttribute('aria-label')).to.equal('Generating response');
  expect(el.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('Generating response');

  // A later `label` update must not override the host's own explicit choice.
  el.label = 'Thinking harder…';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Generating response');
});

it('preserves an explicitly empty host aria-label by attribute presence', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator aria-label="" label="Visible caller label"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(el.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('');
});

it('falls back to the default accessible name when label is empty or whitespace-only', async () => {
  const empty = (await fixture(html`<lr-typing-indicator label=""></lr-typing-indicator>`)) as LyraTypingIndicator;
  expect(empty.getAttribute('aria-label')).to.equal('Thinking…');
  expect(empty.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('Thinking…');

  const whitespace = (await fixture(
    html`<lr-typing-indicator label="   "></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(whitespace.getAttribute('aria-label')).to.equal('Thinking…');
  expect(whitespace.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('Thinking…');
});

it('resolves the accessible name through a .strings override for thinking when label is empty', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator .strings=${{ thinking: 'Réflexion…' }}></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.getAttribute('aria-label')).to.equal('Réflexion…');
  expect(el.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('Réflexion…');
});

it('treats every non-empty label, including the English fallback text, as caller-owned', async () => {
  const el = (await fixture(html`
    <lr-typing-indicator label="Thinking…" .strings=${{ thinking: 'Réflexion…' }}></lr-typing-indicator>
  `)) as LyraTypingIndicator;
  expect(el.getAttribute('aria-label')).to.equal('Thinking…');
  expect(el.shadowRoot!.querySelector('.sr-only')!.textContent).to.equal('Thinking…');
});

it('renders a visually-hidden text node carrying the label, independent of aria-label', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator label="Working on it…"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  const srText = el.shadowRoot!.querySelector('.sr-only');
  expect((srText) != null).to.equal(true);
  expect(srText!.textContent).to.equal('Working on it…');
});

describe('labelPlacement', () => {
  it('keeps the default ("none") rendering byte-identical to before this property existed: sr-only text, no [part="label"]', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator label="Working on it…"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(el.shadowRoot!.querySelector('[part="label"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('.sr-only').length).to.equal(1);
    const srText = el.shadowRoot!.querySelector('.sr-only');
    expect(srText).to.not.equal(null);
    expect(srText!.textContent).to.equal('Working on it…');
    // Exactly the two top-level nodes rendered before this property existed: the decorative
    // shape wrapper and the sr-only text, nothing else added to the default branch's output.
    const topLevelElements = [...el.shadowRoot!.children];
    expect(topLevelElements.map((node) => node.getAttribute('part') ?? node.className)).to.deep.equal(
      ['base', 'sr-only'],
    );
  });

  it('renders the label visibly next to the shape when label-placement="after", without a duplicate sr-only node', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator
        label-placement="after"
        label="Working on it…"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const visibleLabel = el.shadowRoot!.querySelector('[part="label"]');
    expect(visibleLabel).to.not.equal(null);
    expect(visibleLabel!.textContent).to.equal('Working on it…');
    expect(el.shadowRoot!.querySelector('.sr-only') === null).to.be.true;
    // The accessible name still comes from the host aria-label, set independently of this
    // visible text node (see willUpdate()).
    expect(el.getAttribute('aria-label')).to.equal('Working on it…');
  });

  it('marks the visible label aria-hidden, since the host aria-label already carries the same text as the accessible name', async () => {
    // Mirrors <lr-gauge>'s own [part="label"]: the host aria-label is the one accessible-name
    // source, so the adjacent visible copy of the same string must not also be exposed as its own
    // accessibility-tree node, or the name would be reachable twice for the same content.
    const el = (await fixture(
      html`<lr-typing-indicator
        label-placement="after"
        label="Working on it…"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const visibleLabel = el.shadowRoot!.querySelector('[part="label"]');
    expect(visibleLabel!.getAttribute('aria-hidden')).to.equal('true');
  });

  it('falls back to the localized "Thinking…" text when visible and label is empty', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator label-placement="after"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(
      el.shadowRoot!.querySelector('[part="label"]')!.textContent,
    ).to.equal('Thinking…');
  });

  it('swaps the rendered label node when label-placement changes on an already-mounted instance', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator label="Working on it…"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(el.shadowRoot!.querySelector('[part="label"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('.sr-only')).to.not.equal(null);

    el.labelPlacement = 'after';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label"]')).to.not.equal(null);
    expect(el.shadowRoot!.querySelector('.sr-only') === null).to.be.true;

    el.labelPlacement = 'none';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="label"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('.sr-only')).to.not.equal(null);
  });

  it('is accessible with a visible label', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator
        label-placement="after"
        label="Working on it…"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    await expect(el).to.be.accessible();
  });
});

it('marks the decorative shape aria-hidden and renders three dots for the dots variant', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  const base = el.shadowRoot!.querySelector('[part="base"]');
  expect((base) != null).to.equal(true);
  expect(base!.getAttribute('aria-hidden')).to.equal('true');
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(3);
  expect((el.shadowRoot!.querySelector('[part="pulse"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="cursor"]')) == null).to.be.true;
});

it('renders a single pulse element for the pulse shape', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator shape="pulse"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="pulse"]')).to.exist;
  expect((el.shadowRoot!.querySelector('[part="cursor"]')) == null).to.be.true;
});

it('renders a single cursor element for the cursor shape', async () => {
  const el = (await fixture(
    html`<lr-typing-indicator shape="cursor"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(0);
  expect((el.shadowRoot!.querySelector('[part="pulse"]')) == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="cursor"]')).to.exist;
});

it('inherits shared inline-cursor geometry from an ancestor', async () => {
  const wrapper = await fixture(html`
    <div style="--lr-inline-cursor-width: 6px; --lr-inline-cursor-height: 18px;">
      <lr-typing-indicator shape="cursor"></lr-typing-indicator>
    </div>
  `);
  const el = wrapper.querySelector('lr-typing-indicator') as LyraTypingIndicator;
  const cursor = el.shadowRoot!.querySelector('[part="cursor"]') as HTMLElement;
  expect(getComputedStyle(cursor).inlineSize).to.equal('6px');
  expect(getComputedStyle(cursor).blockSize).to.equal('18px');
});

it('swaps the rendered shape when shape changes on an already-mounted instance', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(3);
  expect((el.shadowRoot!.querySelector('[part="pulse"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="cursor"]')) == null).to.be.true;

  el.shape = 'pulse';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="pulse"]')).to.exist;
  expect((el.shadowRoot!.querySelector('[part="cursor"]')) == null).to.be.true;

  el.shape = 'cursor';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="dot"]').length).to.equal(0);
  expect((el.shadowRoot!.querySelector('[part="pulse"]')) == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="cursor"]')).to.exist;
});

it('gives every variant a looping animation that is disabled under reduced motion', async () => {
  await setReducedMotion('no-preference');
  try {
    const variants = [
      ['dots', 'dot', 'lr-typing-dot-bounce'],
      ['pulse', 'pulse', 'lr-typing-pulse'],
      ['cursor', 'cursor', 'lr-typing-cursor-blink'],
    ] as const;
    const shapes: HTMLElement[] = [];
    for (const [variant, part, animationName] of variants) {
      const el = (await fixture(
        html`<lr-typing-indicator shape=${variant}></lr-typing-indicator>`,
      )) as LyraTypingIndicator;
      const shape = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      shapes.push(shape);
      const fullMotion = getComputedStyle(shape);
      expect(fullMotion.animationName, variant).to.equal(animationName);
      expect(fullMotion.animationIterationCount, variant).to.equal('infinite');
    }

    await setReducedMotion('reduce');
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    for (const shape of shapes) {
      const reducedMotion = getComputedStyle(shape);
      expect(reducedMotion.animationName).to.equal('none');
      expect(reducedMotion.opacity).to.equal('1');
      expect(reducedMotion.transform).to.equal('none');
    }
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('does not dispatch any lr-* events (purely presentational)', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  let sawEvent = false;
  el.addEventListener('lr-typing-indicator-change', () => (sawEvent = true));
  el.shape = 'pulse';
  await el.updateComplete;
  el.size = 's';
  await el.updateComplete;
  expect(sawEvent).to.be.false;
});

it('is accessible in the default (dots) state', async () => {
  const el = (await fixture(html`<lr-typing-indicator></lr-typing-indicator>`)) as LyraTypingIndicator;
  await expect(el).to.be.accessible();
});

it('is accessible in the pulse and cursor states', async () => {
  const pulse = (await fixture(
    html`<lr-typing-indicator shape="pulse" label="Generating response…"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  await expect(pulse).to.be.accessible();

  const cursor = (await fixture(
    html`<lr-typing-indicator shape="cursor" size="s"></lr-typing-indicator>`,
  )) as LyraTypingIndicator;
  await expect(cursor).to.be.accessible();
});

describe('ambient transition token', () => {
  it('dots variant bounce animation uses the ambient token, with staggered delays scaled to it', async () => {
    const el = (await fixture(html`<lr-typing-indicator shape="dots"></lr-typing-indicator>`)) as LyraTypingIndicator;
    const dots = el.shadowRoot!.querySelectorAll('[part="dot"]');
    expect(getComputedStyle(dots[0]!).animationDuration).to.equal('1.8s');
    expect(getComputedStyle(dots[1]!).animationDelay).to.equal('0.6s');
    expect(getComputedStyle(dots[2]!).animationDelay).to.equal('1.2s');
  });

  it('pulse variant uses the ambient token', async () => {
    const el = (await fixture(html`<lr-typing-indicator shape="pulse"></lr-typing-indicator>`)) as LyraTypingIndicator;
    const pulse = el.shadowRoot!.querySelector('[part="pulse"]') as HTMLElement;
    expect(getComputedStyle(pulse).animationDuration).to.equal('1.8s');
  });

  it('cursor variant uses the ambient token', async () => {
    const el = (await fixture(html`<lr-typing-indicator shape="cursor"></lr-typing-indicator>`)) as LyraTypingIndicator;
    const cursor = el.shadowRoot!.querySelector('[part="cursor"]') as HTMLElement;
    expect(getComputedStyle(cursor).animationDuration).to.equal('1.8s');
  });
});

describe('dedicated duration token', () => {
  it('defaults --lr-typing-indicator-duration through the --lr-transition-ambient alias to 1.8s (unset regression)', async () => {
    const el = (await fixture(html`<lr-typing-indicator shape="dots"></lr-typing-indicator>`)) as LyraTypingIndicator;
    const dots = el.shadowRoot!.querySelectorAll('[part="dot"]');
    expect(getComputedStyle(dots[0]!).animationDuration).to.equal('1.8s');
  });

  it('honors a --lr-typing-indicator-duration override on the host for every variant', async () => {
    const dots = (await fixture(
      html`<lr-typing-indicator shape="dots" style="--lr-typing-indicator-duration: 0.9s ease-in-out;"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(getComputedStyle(dots.shadowRoot!.querySelector('[part="dot"]')!).animationDuration).to.equal('0.9s');

    const pulse = (await fixture(
      html`<lr-typing-indicator shape="pulse" style="--lr-typing-indicator-duration: 0.9s ease-in-out;"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(getComputedStyle(pulse.shadowRoot!.querySelector('[part="pulse"]')!).animationDuration).to.equal('0.9s');

    const cursor = (await fixture(
      html`<lr-typing-indicator shape="cursor" style="--lr-typing-indicator-duration: 0.9s ease-in-out;"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    expect(getComputedStyle(cursor.shadowRoot!.querySelector('[part="cursor"]')!).animationDuration).to.equal('0.9s');
  });

  it('still honors a --lr-transition-ambient override on the host (the alias source, not severed)', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator shape="dots" style="--lr-transition-ambient: 3s ease-in-out;"></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const dot = el.shadowRoot!.querySelector('[part="dot"]') as HTMLElement;
    expect(getComputedStyle(dot).animationDuration).to.equal('3s');
  });

  it('keeps a direct duration override from bypassing reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = (await fixture(
        html`<lr-typing-indicator
          shape="dots"
          style="--lr-typing-indicator-duration: 0.9s ease-in-out;"
        ></lr-typing-indicator>`,
      )) as LyraTypingIndicator;
      const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;
      expect(getComputedStyle(dot).animationName).to.equal('lr-typing-dot-bounce');

      await setReducedMotion('reduce');
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(dot).animationName).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe('retired custom-property aliases', () => {
  it('ignores the retired --lr-typing-* spellings', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator
        shape="dots"
        style="--lr-typing-duration: 0.9s ease-in-out; --lr-typing-dot-stagger-1: 300ms; --lr-typing-dot-stagger-2: 500ms; --lr-typing-dot-size: 13px; --lr-typing-gap: 7px;"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const dots = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="dot"]');
    expect(getComputedStyle(dots[0]!).animationDuration).to.not.equal('0.9s');
    expect(getComputedStyle(dots[1]!).animationDelay).to.not.equal('0.3s');
    expect(getComputedStyle(dots[2]!).animationDelay).to.not.equal('0.5s');
    expect(getComputedStyle(dots[0]!).inlineSize).to.not.equal('13px');
    expect(getComputedStyle(base).columnGap).to.not.equal('7px');
  });

  it('lets the namespaced names win over their deprecated aliases', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator
        shape="dots"
        style="--lr-typing-dot-size: 13px; --lr-typing-indicator-dot-size: 11px; --lr-typing-gap: 7px; --lr-typing-indicator-gap: 5px; --lr-typing-duration: 3s ease-in-out; --lr-typing-indicator-duration: 0.9s ease-in-out;"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const dot = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"]')!;
    expect(getComputedStyle(dot).inlineSize).to.equal('11px');
    expect(getComputedStyle(base).columnGap).to.equal('5px');
    expect(getComputedStyle(dot).animationDuration).to.equal('0.9s');
  });
});

describe('themeable stagger delays', () => {
  it('defaults dot stagger delays to 600ms/1200ms', async () => {
    const el = (await fixture(html`<lr-typing-indicator shape="dots"></lr-typing-indicator>`)) as LyraTypingIndicator;
    const dots = el.shadowRoot!.querySelectorAll('[part="dot"]');
    expect(getComputedStyle(dots[1]!).animationDelay).to.equal('0.6s');
    expect(getComputedStyle(dots[2]!).animationDelay).to.equal('1.2s');
  });

  it('honors --lr-typing-indicator-dot-stagger-1/-2 overrides', async () => {
    const el = (await fixture(
      html`<lr-typing-indicator
        shape="dots"
        style="--lr-typing-indicator-dot-stagger-1: 300ms; --lr-typing-indicator-dot-stagger-2: 600ms;"
      ></lr-typing-indicator>`,
    )) as LyraTypingIndicator;
    const dots = el.shadowRoot!.querySelectorAll('[part="dot"]');
    expect(getComputedStyle(dots[1]!).animationDelay).to.equal('0.3s');
    expect(getComputedStyle(dots[2]!).animationDelay).to.equal('0.6s');
  });
});

it('does not re-announce an unchanged label when reparented', async () => {
  const wrapper = (await fixture(html`<div><lr-typing-indicator label="Assistant typing"></lr-typing-indicator></div>`)) as HTMLElement;
  const el = wrapper.querySelector('lr-typing-indicator') as LyraTypingIndicator;
  await el.updateComplete;
  const seen: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) seen.push(node.textContent ?? '');
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  wrapper.removeChild(el);
  wrapper.appendChild(el);
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  observer.disconnect();
  expect(seen.filter((text) => text === 'Assistant typing')).to.deep.equal([]);
});

it('uses the localized or supplied label when a host name contains only whitespace', async () => {
  const el = await fixture<LyraTypingIndicator>(html`<lr-typing-indicator aria-label="   "
    .strings=${{ thinking: 'Preparing response' }}></lr-typing-indicator>`);
  expect(el.getAttribute('aria-label')).to.equal('Preparing response');
  el.label = 'Checking history';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Checking history');
});

it('announces once after unhiding an indicator that mounted hidden, via update or reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div><lr-typing-indicator hidden label="Drafting"></lr-typing-indicator></div>`,
  );
  const el = wrapper.querySelector<LyraTypingIndicator>('lr-typing-indicator')!;
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Drafting')).to.deep.equal([]);

  el.hidden = false;
  el.requestUpdate();
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Drafting')).to.deep.equal(['Drafting']);

  // Once announced while visible, later updates and reparenting must not announce it again.
  el.requestUpdate();
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Drafting')).to.deep.equal(['Drafting']);
  wrapper.removeChild(el);
  wrapper.appendChild(el);
  await el.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Drafting')).to.deep.equal([]);

  // Reconnecting an unhidden indicator whose mount was hidden delivers the default localized label.
  const secondWrapper = await fixture<HTMLDivElement>(
    html`<div><lr-typing-indicator hidden></lr-typing-indicator></div>`,
  );
  const second = secondWrapper.querySelector<LyraTypingIndicator>('lr-typing-indicator')!;
  await second.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Thinking…')).to.deep.equal([]);

  second.hidden = false;
  secondWrapper.removeChild(second);
  secondWrapper.appendChild(second);
  await second.updateComplete;
  expect(sinkTexts('polite').filter((text) => text === 'Thinking…')).to.deep.equal(['Thinking…']);
});

it('normalizes invalid or removed reflected shape, size, and label-placement attributes', async () => {
  const el = await fixture<LyraTypingIndicator>(html`
    <lr-typing-indicator shape="bogus" size="bogus" label-placement="bogus"></lr-typing-indicator>
  `);
  expect(el.shape).to.equal('dots');
  expect(el.getAttribute('shape')).to.equal('dots');
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.labelPlacement).to.equal('none');
  expect(el.getAttribute('label-placement')).to.equal('none');

  el.shape = 'pulse';
  el.size = 'l';
  el.labelPlacement = 'after';
  await el.updateComplete;
  el.removeAttribute('shape');
  el.removeAttribute('size');
  el.removeAttribute('label-placement');
  await el.updateComplete;
  expect(el.shape).to.equal('dots');
  expect(el.size).to.equal('m');
  expect(el.labelPlacement).to.equal('none');
});

it('batches live-region visibility checks ahead of DOM appends when mounting multiple indicators', async () => {
  const order: Array<'read' | 'write'> = [];
  const origGetComputedStyle = window.getComputedStyle;
  const origAppendChild = Node.prototype.appendChild;
  const hostSet = new Set<Element>();
  try {
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      if (hostSet.has(el)) order.push('read');
      return origGetComputedStyle.call(window, el, pseudo);
    }) as typeof window.getComputedStyle;
    Node.prototype.appendChild = function <T extends Node>(this: Node, child: T): T {
      if (this instanceof HTMLElement && this.hasAttribute(ANNOUNCEMENT_SINK_ATTRIBUTE)) {
        order.push('write');
      }
      return origAppendChild.call(this, child) as T;
    };
    const wrapper = await fixture<HTMLDetailsElement>(html`
      <details open>
        <summary>Indicators</summary>
        ${Array.from({ length: 5 }, (_, index) => html`
          <lr-typing-indicator label="Agent ${index} typing"></lr-typing-indicator>
        `)}
      </details>
    `);
    const indicators = Array.from(wrapper.querySelectorAll<LyraTypingIndicator>('lr-typing-indicator'));
    for (const indicator of indicators) hostSet.add(indicator);
    order.length = 0;
    for (const [index, indicator] of indicators.entries()) {
      indicator.label = `Agent ${index} drafting`;
    }
    await Promise.all(indicators.map((indicator) => indicator.updateComplete));
    const announced = sinkTexts('polite');
    for (let index = 0; index < indicators.length; index += 1) {
      expect(announced).to.include(`Agent ${index} drafting`);
    }
    expect(order.filter((step) => step === 'read').length).to.be.at.least(indicators.length);
    expect(order.filter((step) => step === 'write').length).to.be.at.least(indicators.length);
    expect(order.lastIndexOf('read')).to.be.lessThan(order.indexOf('write'));
  } finally {
    window.getComputedStyle = origGetComputedStyle;
    Node.prototype.appendChild = origAppendChild;
  }
});
