import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-citation-badge.js';
import type { LyraCitationBadge } from '../../lr-citation-badge.js';

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-EG', [
  'citation',
]);
it('defaults to index=1, status="default", empty source-id/href/label', async () => {
  const el = (await fixture(html`<lr-citation-badge></lr-citation-badge>`)) as LyraCitationBadge;
  expect(el.index).to.equal(1);
  expect(el.status).to.equal('default');
  expect(el.getAttribute('status')).to.equal('default');
  expect(el.sourceId).to.equal('');
  expect(el.href).to.equal('');
  expect(el.label).to.equal('');
});

it('keeps a normal button tab stop when rovingTabIndex is unset and forwards opt-in values', async () => {
  const el = (await fixture(html`<lr-citation-badge></lr-citation-badge>`)) as LyraCitationBadge;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
  expect(el.rovingTabIndex).to.equal(undefined);
  expect(button.tabIndex).to.equal(0);
  el.rovingTabIndex = -1;
  await el.updateComplete;
  expect(button.tabIndex).to.equal(-1);
  el.rovingTabIndex = undefined;
  await el.updateComplete;
  expect(button.tabIndex).to.equal(0);
});

it('keeps the compact citation target at the live hit-area token override', async () => {
  const el = (await fixture(
    html`<lr-citation-badge style="--lr-icon-button-size:52px"></lr-citation-badge>`,
  )) as LyraCitationBadge;
  const bounds = (el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).getBoundingClientRect();
  expect(bounds.width).to.be.at.least(52);
  expect(bounds.height).to.be.at.least(52);
});

it('sanitizes a NaN/non-integer/non-positive index to a finite, 1-indexed integer instead of rendering "[NaN]"', async () => {
  const el = (await fixture(html`<lr-citation-badge></lr-citation-badge>`)) as LyraCitationBadge;

  el.index = NaN;
  expect(el.index).to.equal(1); // falls back to the documented default, not NaN
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="index"]')!.textContent).to.equal('1');

  el.index = -5;
  expect(el.index).to.equal(1); // clamped to the 1-indexed floor

  el.index = 3.7;
  expect(el.index).to.equal(3); // truncated, not rounded
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="index"]')!.textContent).to.equal('3');
});

it('renders [index] as its visible content', async () => {
  const el = (await fixture(html`<lr-citation-badge index="3"></lr-citation-badge>`)) as LyraCitationBadge;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.textContent?.replace(/\s+/g, '')).to.equal('[3]');
  expect(el.shadowRoot!.querySelector('[part="index"]')!.textContent).to.equal('3');
});

it('is a real <button type="button"> — Enter activation is native, no custom keydown handler needed', async () => {
  const el = (await fixture(html`<lr-citation-badge index="3"></lr-citation-badge>`)) as LyraCitationBadge;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  expect(base.tagName).to.equal('BUTTON');
  expect(base.type).to.equal('button');
});

it('opens and dismisses the keyboard preview through host focus and blur', async () => {
  const el = await fixture<LyraCitationBadge>(html`
    <lr-citation-badge index="3">Annual report</lr-citation-badge>
  `);
  const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
  await focusByKeyboard(el);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  await el.updateComplete;
  expect(preview.hidden).to.equal(false);

  el.blur();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(preview.hidden).to.equal(true);
});

it('activates the citation once through a host click', async () => {
  const el = await fixture<LyraCitationBadge>(html`
    <lr-citation-badge index="3" source-id="annual-report"></lr-citation-badge>
  `);
  const activations: Array<{ sourceId: string; index: number }> = [];
  let opened = 0;
  el.addEventListener('lr-citation-activate', (event) => activations.push(event.detail));
  el.addEventListener('lr-citation-open', () => opened++);

  el.click();
  expect(activations).to.deep.equal([{ sourceId: 'annual-report', index: 3 }]);
  expect(opened).to.equal(0);
});

it('maps the source-id attribute onto the sourceId property', async () => {
  const el = (await fixture(
    html`<lr-citation-badge index="1" source-id="doc-42"></lr-citation-badge>`,
  )) as LyraCitationBadge;
  expect(el.sourceId).to.equal('doc-42');
});

it('reflects status changes onto the host attribute', async () => {
  const el = (await fixture(html`<lr-citation-badge></lr-citation-badge>`)) as LyraCitationBadge;
  el.status = 'verified';
  await el.updateComplete;
  expect(el.getAttribute('status')).to.equal('verified');
});

describe('accessible name', () => {
  it('combines index and status when both are present', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="3" status="verified"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Citation 3, Verified');
  });

  it('omits the status clause for status="default"', async () => {
    const el = (await fixture(html`<lr-citation-badge index="5"></lr-citation-badge>`)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Citation 5');
  });

  it('produces a distinct visible status word per non-default status', async () => {
    const statuses = ['high', 'medium', 'low', 'verified', 'unverified'] as const;
    const labels = ['High confidence', 'Medium confidence', 'Low confidence', 'Verified', 'Unverified'];
    for (let i = 0; i < statuses.length; i++) {
      const el = (await fixture(
        html`<lr-citation-badge index="1" status=${statuses[i]}></lr-citation-badge>`,
      )) as LyraCitationBadge;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.getAttribute('aria-label')).to.equal(`Citation 1, ${labels[i]}`);
    }
  });

  it('localizes each status word via this.localize() when .strings overrides the citation* keys', async () => {
    const el = (await fixture(html`
      <lr-citation-badge
        index="1"
        status="verified"
        .strings=${{ citationVerified: 'Vérifié', citationUnverified: 'Non vérifié' }}
      ></lr-citation-badge>
    `)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Citation 1, Vérifié');

    el.status = 'unverified';
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Citation 1, Non vérifié');
  });

  it('localizes the complete citation-with-status message so translators control its order and punctuation', async () => {
    const el = (await fixture(html`
      <lr-citation-badge
        index="3"
        status="verified"
        .strings=${{
          citationVerified: 'Vérifiée',
          citationWithStatus: '{status} — référence {index}',
        }}
      ></lr-citation-badge>
    `)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Vérifiée — référence 3');
  });

  it('localizes the "Citation {index}" clause itself via this.localize() when .strings overrides the citation key', async () => {
    const el = (await fixture(html`
      <lr-citation-badge index="3" .strings=${{ citation: 'Référence {index}' }}></lr-citation-badge>
    `)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Référence 3');
  });

  it('keeps the visible citation index in the accessible name when label supplies source context', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="3" status="verified" label="Source: report.pdf, page 4"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('Citation 3, Source: report.pdf, page 4');
  });

  it('localizes the complete citation-with-custom-label message so translators control its order', async () => {
    const el = (await fixture(html`
      <lr-citation-badge
        index="3"
        label="rapport.pdf"
        .strings=${{ citationWithCustomLabel: '{label} — référence {index}' }}
      ></lr-citation-badge>
    `)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('aria-label')).to.equal('rapport.pdf — référence 3');
  });

  it('keeps host naming distinct from the citation button across explicit-empty and dynamic changes', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="3" label="ignored" aria-label="Custom"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(el.getAttribute('aria-label')).to.equal('Custom');
    expect(base.getAttribute('aria-label')).to.equal('Citation 3, ignored');
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(base.getAttribute('aria-label')).to.equal('Citation 3, ignored');
    el.setAttribute('aria-label', 'Revised');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Revised');
    expect(base.getAttribute('aria-label')).to.equal('Citation 3, ignored');
  });
});

describe('lr-citation-activate', () => {
  it('fires on click with { sourceId, index }', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="4" source-id="doc-9"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;

    setTimeout(() => base.click());
    const ev = await oneEvent(el, 'lr-citation-activate');
    expect(ev.detail).to.deep.equal({ sourceId: 'doc-9', index: 4 });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });
});

describe('lr-citation-open', () => {
  it('fires on dblclick with { sourceId, index, href }', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="4" source-id="doc-9" href="https://example.com/doc.pdf"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;

    setTimeout(() => base.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    const ev = await oneEvent(el, 'lr-citation-open');
    expect(ev.detail).to.deep.equal({ sourceId: 'doc-9', index: 4, href: 'https://example.com/doc.pdf' });
  });

  it('carries href: undefined when the href prop is unset', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="4" source-id="doc-9"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;

    setTimeout(() => base.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    const ev = await oneEvent(el, 'lr-citation-open');
    expect(ev.detail.sourceId).to.equal('doc-9');
    expect(ev.detail.index).to.equal(4);
    expect(ev.detail.href).to.be.undefined;
  });

  it('fires on Space while focused, pre-empting the native click that would otherwise fire lr-citation-activate instead', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="2" source-id="doc-1"></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    base.focus();

    let activateCount = 0;
    el.addEventListener('lr-citation-activate', () => activateCount++);

    setTimeout(() =>
      base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })),
    );
    const ev = await oneEvent(el, 'lr-citation-open');
    expect(ev.detail).to.deep.equal({ sourceId: 'doc-1', index: 2, href: undefined });
    expect(activateCount, 'Space should not also fire lr-citation-activate').to.equal(0);
  });

  it('preventDefaults the Space keydown so no native click is synthesized', async () => {
    const el = (await fixture(html`<lr-citation-badge index="2"></lr-citation-badge>`)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    base.focus();

    const keyEvent = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    base.dispatchEvent(keyEvent);
    expect(keyEvent.defaultPrevented).to.be.true;
  });
});

describe('hover/focus preview popover', () => {
  it('never shows when the default slot is empty', async () => {
    const el = (await fixture(html`<lr-citation-badge index="1"></lr-citation-badge>`)) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.hidden).to.be.true;

    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden).to.be.true;
  });

  it('shows on pointerenter and hides (after the grace period) on pointerleave when preview content is slotted', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>report.pdf, page 4</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.hidden).to.be.true;

    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    wrapper.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden, 'should still be visible immediately after leave -- grace period').to.be.false;

    await waitUntil(() => popover.hidden, 'popover hidden once the grace period elapses', { timeout: 2000 });
    expect(popover.hidden, 'should be hidden once the grace period elapses').to.be.true;
  });

  it('cancels a pending hide when hover returns before the grace period elapses', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    wrapper.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    await el.updateComplete;

    // Re-enter well within the 200ms grace period -- this must cancel the
    // scheduled hide outright, not just leave the popover open transiently
    // until the stale timer catches up with it.
    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    // Wait past when the original hide timer would have fired. If it wasn't
    // actually cancelled, the popover silently closes here despite hover
    // having returned.
    // wait-reason: negative assertion, a cancelled hide timer must not fire after hover returned
    await aTimeout(300);
    expect(popover.hidden, 'the stale hide timer must not fire after hover returned').to.be.false;
  });

  it('shows on focusin and hides immediately (no grace period) on focusout when preview content is slotted', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>report.pdf, page 4</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    base.blur();
    await el.updateComplete;
    expect(popover.hidden, 'a deliberate blur should close it at once, unlike pointerleave').to.be.true;
  });

  it('stays open on pointerleave while focus still holds it open', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    await focusByKeyboard(base);
    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    wrapper.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    // wait-reason: negative assertion, focus must hold the popover open past the grace period
    await aTimeout(300);
    expect(popover.hidden, 'focus should still hold the popover open').to.be.false;
  });

  it('keeps the tooltip associated via aria-describedby whenever preview content exists', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(base.getAttribute('aria-describedby')).to.equal(popover.id);

    base.focus();
    await el.updateComplete;
    expect(base.getAttribute('aria-describedby')).to.equal(popover.id);

    base.blur();
    await el.updateComplete;
    expect(base.getAttribute('aria-describedby')).to.equal(popover.id);
  });

  it('closes immediately on Escape while focus is within the badge', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(popover.hidden).to.be.true;
  });

  it('lets Escape reach an application listener while it closes the preview', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    await focusByKeyboard(base);
    await el.updateComplete;
    let seen = 0;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') seen += 1;
    };
    window.addEventListener('keydown', onKeyDown);
    try {
      await sendKeys({ press: 'Escape' });
    } finally {
      window.removeEventListener('keydown', onKeyDown);
    }
    expect(seen).to.equal(1);
  });

  it('does not trap Tab focus — no tabindex/focus-trap wiring on the popover itself', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.hasAttribute('tabindex')).to.be.false;
  });

  it('shows the popover for preview content that is plain text with no wrapping element', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="5">No source has confirmed this yet.</lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(popover.hidden).to.be.true;

    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden, 'bare slotted text should count as real preview content').to.be.false;
  });

  it('force-closes an already-open popover when its preview content is removed from the slot', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(popover.hidden).to.be.false;

    el.querySelector('p')!.remove();
    // slotchange fires asynchronously after the light-DOM mutation.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;

    expect(popover.hidden, 'popover must close once its preview content is emptied out from under it').to.be.true;
  });

  it('resets the open preview popover on disconnect, instead of leaving it visually open with a torn-down positioner', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(popover.hidden, 'precondition: popover is open').to.be.false;

    const container = document.createElement('div');
    document.body.appendChild(container);
    container.appendChild(el); // disconnect + reconnect synchronously, same instance
    await el.updateComplete;

    const reconnectedPopover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;
    expect(reconnectedPopover.hidden, 'a reconnect must not leave a stale popover rendered open').to.be.true;

    container.remove();
  });
});

it('is accessible in the default (empty, no preview) state', async () => {
  const el = (await fixture(html`<lr-citation-badge index="1"></lr-citation-badge>`)) as LyraCitationBadge;
  await expect(el).to.be.accessible();
});

it('is accessible in a populated state with status, href, and an open preview popover', async () => {
  const el = (await fixture(html`
    <lr-citation-badge index="3" status="verified" source-id="doc-1" href="https://example.com/doc.pdf">
      <strong>report.pdf</strong>, p. 4 — "annual generation increased 12%"
    </lr-citation-badge>
  `)) as LyraCitationBadge;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  await focusByKeyboard(base);
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('clamps its focused floating surface width through the shared popover-viewport-clamp token', async () => {
  const el = (await fixture(html`
    <lr-citation-badge style="--lr-popover-viewport-clamp: 10px">
      <span>Preview</span>
    </lr-citation-badge>
  `)) as LyraCitationBadge;
  const base = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
  const popover = el.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
  await focusByKeyboard(base);
  await waitUntil(
    () => !popover.hidden,
    'the focused citation badge did not open its preview'
  );

  expect(getComputedStyle(popover).maxInlineSize).to.equal('10px');
});

it('keeps rich tooltip content non-interactive', async () => {
  const el = (await fixture(
    html`<lr-citation-badge index="1"><button>Unexpected action</button></lr-citation-badge>`,
  )) as LyraCitationBadge;
  expect((el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement).inert).to.be.true;
});

it('formats the visible and accessible citation index with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-citation-badge lang="ar-EG" index="3"></lr-citation-badge>`,
  )) as LyraCitationBadge;
  const formatted = new Intl.NumberFormat('ar-EG').format(3);
  expect(el.shadowRoot!.querySelector('[part="index"]')!.textContent).to.equal(formatted);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.include(formatted);
});

describe('keyboard-only preview focus', () => {
  it('opens and holds on keyboard focus, but not on pointer-then-script focus', async () => {
    const el = (await fixture(
      html`<lr-citation-badge index="1"><p>preview</p></lr-citation-badge>`,
    )) as LyraCitationBadge;
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const popover = el.shadowRoot!.querySelector('[part="popover"]') as HTMLElement;

    await focusByKeyboard(base);
    wrapper.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    wrapper.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    // wait-reason: negative assertion, keyboard focus must hold the popover open past the grace period
    await aTimeout(400);
    expect(popover.hidden, 'keyboard focus holds it after pointer leave').to.equal(false);
    base.blur();
    await el.updateComplete;
    expect(popover.hidden).to.equal(true);

    await focusAfterPointer(base);
    await el.updateComplete;
    expect(popover.hidden, 'pointer-then-script focus opens nothing').to.equal(true);
    base.blur();
  });
});

it('gives each status tier its own border style under forced colors', async () => {
  const styles: Record<string, string> = {};
  try {
    await setForcedColors('active');
    for (const status of ['default', 'verified', 'medium', 'unverified']) {
      const el = (await fixture(html`<lr-citation-badge status=${status} index="1"></lr-citation-badge>`)) as LyraCitationBadge;
      styles[status] = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).borderStyle;
    }
  } finally {
    await setForcedColors('none');
  }
  expect(styles['verified']).to.equal('solid');
  expect(styles['medium']).to.equal('dashed');
  expect(styles['unverified']).to.equal('double');
  expect(styles['default']).to.not.equal('dashed');
});

describe('modified Space keydown', () => {
  it('leaves modified and composing Space keydowns to the browser', async () => {
    const el = (await fixture(html`<lr-citation-badge index="2" source-id="d"></lr-citation-badge>`)) as LyraCitationBadge;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    let opened = 0;
    el.addEventListener('lr-citation-open', () => opened++);
    for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
      const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true, ...init });
      base.dispatchEvent(ev);
      expect(ev.defaultPrevented, JSON.stringify(init)).to.be.false;
    }
    expect(opened).to.equal(0);
  });
});

it('keeps the surrounding line box at the prose line height while the target stays full size', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="font-size: 16px; line-height: 24px">
    <p data-plain style="margin: 0">Plain line of text</p>
    <p data-cited style="margin: 0">Cited line <lr-citation-badge .index=${1}></lr-citation-badge> of text</p>
  </div>`);
  const badge = wrapper.querySelector('lr-citation-badge') as LyraCitationBadge;
  await badge.updateComplete;
  const plain = wrapper.querySelector<HTMLElement>('[data-plain]')!.getBoundingClientRect().height;
  const cited = wrapper.querySelector<HTMLElement>('[data-cited]')!.getBoundingClientRect().height;
  expect(Math.abs(cited - plain) <= 1).to.equal(true);
  expect(badge.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.getBoundingClientRect().height >= 36).to.equal(true);
});

it('normalizes invalid and removed status values back to default', async () => {
  const el = await fixture<LyraCitationBadge>(html`<lr-citation-badge status="verified"></lr-citation-badge>`);
  el.removeAttribute('status');
  await el.updateComplete;
  expect(el.status).to.equal('default');
  el.setAttribute('status', 'bogus');
  await el.updateComplete;
  expect(el.status).to.equal('default');
  expect(el.getAttribute('status')).to.equal('default');
  (el as unknown as { status: string }).status = 'invalid';
  await el.updateComplete;
  expect(el.status).to.equal('default');
  expect(el.getAttribute('status')).to.equal('default');
});
